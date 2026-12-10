// 游戏运行时的实时性能数据：启动面板里的大卡片，以及游戏内小窗（HUD）
import React, { useEffect, useState } from 'react'
import { api, gameColors, fmtPlaytime } from './util.js'
import { applyTheme } from './themes.js'
import { LevloMark, L, ARROW, E, V } from './brand.jsx'
import { useT, makeT } from './i18n.jsx'

export function useMetrics(active = true) {
  const [m, setM] = useState(null)
  useEffect(() => {
    if (!active) return
    let alive = true
    api.metrics.last().then((s) => alive && s && setM(s))
    const off = api.metrics.onSample((s) => alive && setM(s))
    return () => {
      alive = false
      off()
    }
  }, [active])
  return m
}

const gb = (bytes) => (bytes == null ? null : bytes / 1073741824)
const f1 = (n) => (n == null ? '—' : n >= 10 ? Math.round(n) : n.toFixed(1))
export function fmtClock(s) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const p = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`
}

/** 0~100 的占比 → 等级：正常 / 偏高 / 过高 */
function level(pct, warn = 85, hot = 95) {
  if (pct == null) return 'idle'
  return pct >= hot ? 'hot' : pct >= warn ? 'warn' : ''
}

export function Meter({ pct, n = 10 }) {
  const on = pct == null ? 0 : Math.round((Math.max(0, Math.min(100, pct)) / 100) * n)
  return (
    <span className="meter" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <b key={i} className={i < on ? 'on' : ''} />
      ))}
    </span>
  )
}

export function Sparkline({ data, max = 100 }) {
  const pts = (data || []).map((v, i) => [i, v]).filter(([, v]) => v != null)
  if (pts.length < 2) return <svg className="spark" aria-hidden="true" />
  const n = Math.max(30, data.length - 1)
  const top = Math.max(max, ...pts.map(([, v]) => v))
  const xy = pts.map(([i, v]) => `${((i + (n - (data.length - 1))) / n) * 100},${30 - (v / top) * 28}`)
  const first = xy[0].split(',')[0]
  const last = xy[xy.length - 1].split(',')[0]
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`${first},32 ${xy.join(' ')} ${last},32`} />
      <polyline points={xy.join(' ')} />
    </svg>
  )
}

function Card({ label, right, value, unit, sub, lvl = '', spark, sparkMax, meter }) {
  return (
    <div className={`metric ${lvl}`} role="group" aria-label={`${label}: ${value}${value !== '—' && unit ? unit : ''}`}>
      <div className="metric-label">
        <span>{label}</span>
        {right && <span>{right}</span>}
      </div>
      <div className="metric-value">
        {value}
        {unit && value !== '—' && <small>{unit}</small>}
      </div>
      <div className="metric-sub">{sub}</div>
      {spark ? <Sparkline data={spark} max={sparkMax} /> : <Meter pct={meter} />}
    </div>
  )
}

/** 启动面板里的六张性能卡片 */
export function MetricsGrid({ m }) {
  const t = useT()
  if (!m)
    return (
      <div className="metrics">
        <div className="metric idle">
          <div className="metric-label">{t('m.loading')}</div>
        </div>
      </div>
    )
  const g = m.gpu
  const vramPct = g?.memUsed != null && g?.memTotal ? Math.round((g.memUsed / g.memTotal) * 100) : null
  const gameGb = gb(m.game?.mem)
  return (
    <div className="metrics">
      <Card
        label={t('m.cpu')}
        right={t('m.threads', { n: m.cores })}
        value={m.cpu}
        unit="%"
        sub={m.cpuModel || ''}
        lvl={level(m.cpu)}
        spark={m.history?.cpu}
      />
      <Card
        label={t('m.gpu')}
        value={g?.util ?? '—'}
        unit="%"
        sub={g?.name || (g ? t('m.gpuUsage') : t('m.gpuNA'))}
        lvl={level(g?.util, 97, 101)}
        spark={m.history?.gpu}
      />
      <Card
        label={t('m.temp')}
        right={g?.power ? `${Math.round(g.power)} W` : ''}
        value={g?.temp ?? '—'}
        unit="°C"
        sub={g?.temp != null ? (g.temp >= 87 ? t('m.hot') : t('m.tempOk')) : t('m.needNvidia')}
        lvl={g?.temp == null ? 'idle' : level(g.temp, 80, 87)}
        meter={g?.temp != null ? Math.min(100, g.temp) : null}
      />
      <Card
        label={t('m.ram')}
        value={m.ram.pct}
        unit="%"
        sub={`${f1(gb(m.ram.used))} / ${f1(gb(m.ram.total))} GB`}
        lvl={level(m.ram.pct, 85, 94)}
        spark={m.history?.ram}
      />
      <Card
        label={t('m.vram')}
        value={g?.memUsed != null ? f1(g.memUsed / 1024) : '—'}
        unit="GB"
        sub={g?.memTotal ? t('m.vramOf', { total: f1(g.memTotal / 1024), pct: vramPct }) : t('m.needNvidia')}
        lvl={vramPct == null ? 'idle' : level(vramPct, 90, 97)}
        meter={vramPct}
      />
      <Card
        label={t('m.game')}
        right={m.game?.cpu != null ? `CPU ${m.game.cpu}%` : ''}
        value={gameGb != null ? f1(gameGb) : '—'}
        unit="GB"
        sub={m.game ? t('m.gameMem', { exe: m.names?.[0] || '' }) : t('m.waitGame')}
        lvl={m.game ? '' : 'idle'}
        spark={m.history?.game}
        sparkMax={Math.max(1024, ...(m.history?.game || []).filter((v) => v != null))}
      />
    </div>
  )
}

function summaryItems(summary, t) {
  return [
    [t('sum.avgCpu'), summary.avgCpu != null ? `${summary.avgCpu}%` : '—'],
    [t('sum.avgGpu'), summary.avgGpu != null ? `${summary.avgGpu}%` : '—'],
    [t('sum.peakTemp'), summary.peakTemp ? `${summary.peakTemp}°C` : '—'],
    [t('sum.peakGame'), summary.peakGameMem ? `${f1(gb(summary.peakGameMem))} GB` : '—']
  ]
}

/** 游戏结束后的本次概况，可以复制 / 保存成图片分享 */
export function SessionSummary({ summary, game, playedSec }) {
  const t = useT()
  const [note, setNote] = useState('')
  if (!summary) return null
  const items = summaryItems(summary, t)
  const share = async (how) => {
    try {
      const url = await renderShareImage({ game, playedSec, summary, t })
      const ok = how === 'copy' ? await api.share.copyImage(url) : await api.share.saveImage(url, `${game.displayName} - Levlo Boost`)
      if (ok) setNote(t(how === 'copy' ? 'share.copied' : 'share.saved'))
    } catch {
      setNote(t('share.failed'))
    }
  }
  return (
    <>
      <div className="summary">
        {items.map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      {game && (
        <div className="share-row">
          <button className="btn small" onClick={() => share('copy')}>
            {t('share.copy')}
          </button>
          <button className="btn small ghost" onClick={() => share('save')}>
            {t('share.save')}
          </button>
          <span className="share-note" role="status" aria-live="polite">
            {note}
          </span>
        </div>
      )}
    </>
  )
}

// ---------- 分享图片：1200×630，品牌标志 + 游戏名 + 时长 + 四项数据 + XP 条 ----------
function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}
function rgba(hex, a) {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  const n = parseInt(full, 16)
  if (Number.isNaN(n)) return `rgba(255,255,255,${a})`
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1)
  return s + '…'
}

export async function renderShareImage({ game, playedSec, summary, t }) {
  const W = 1200
  const H = 630
  try {
    await Promise.all([document.fonts.load('48px Bungee'), document.fonts.ready])
  } catch {}
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const bg = cssVar('--bg', '#05070c')
  const fg = cssVar('--fg', '#f4f6fb')
  const spark = cssVar('--spark', '#22d3ee')
  const glow = cssVar('--glow', '#1b2440')
  const brandL = cssVar('--brand-l', '#3d8bff')
  const brandEv = cssVar('--brand-ev', '#ffffff')
  const font = cssVar('--font', 'system-ui, sans-serif')
  const display = `Bungee, ${font}`

  // 背景 + 右上角光晕
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  const rg = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.75)
  rg.addColorStop(0, glow)
  rg.addColorStop(1, rgba(bg, 0))
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
  // 左边一条游戏代表色
  const [ca, cb] = gameColors(game)
  const lg = ctx.createLinearGradient(0, 0, 0, H)
  lg.addColorStop(0, ca)
  lg.addColorStop(1, cb)
  ctx.fillStyle = lg
  ctx.fillRect(0, 0, 16, H)

  const X = 80
  // 品牌标志
  const markH = 44
  const s = markH / 927
  ctx.save()
  ctx.translate(X - 8 * s, 64 - 13 * s)
  ctx.scale(s, s)
  ctx.fillStyle = brandL
  ctx.fill(new Path2D(L))
  ctx.lineJoin = 'round'
  ctx.lineWidth = 44
  ctx.strokeStyle = brandL
  const arrow = new Path2D(ARROW)
  ctx.fill(arrow)
  ctx.stroke(arrow)
  ctx.fillStyle = brandEv
  ctx.fill(new Path2D(E))
  ctx.fill(new Path2D(V))
  ctx.restore()
  ctx.textBaseline = 'alphabetic'
  ctx.font = `28px ${display}`
  ctx.fillStyle = fg
  ctx.fillText('LEVLO', X + 64, 102)
  const lw = ctx.measureText('LEVLO ').width
  ctx.fillStyle = rgba(fg, 0.55)
  ctx.fillText('BOOST', X + 64 + lw, 102)
  // 日期
  ctx.font = `500 22px ${font}`
  ctx.textAlign = 'right'
  ctx.fillText(new Date().toLocaleDateString(t.tag, { year: 'numeric', month: 'short', day: 'numeric' }), W - X, 98)
  ctx.textAlign = 'left'

  // 游戏名 + 时长
  ctx.fillStyle = fg
  ctx.font = `700 64px ${font}`
  ctx.fillText(fit(ctx, game.displayName, W - X * 2), X, 220)
  if (playedSec) {
    ctx.font = `600 28px ${font}`
    ctx.fillStyle = spark
    ctx.fillText(`${t('share.played')} ${fmtPlaytime(playedSec, t)}`, X, 268)
  }

  // 四项数据
  const items = summaryItems(summary, t)
  const gap = 20
  const tw = (W - X * 2 - gap * 3) / 4
  items.forEach(([label, value], i) => {
    const x = X + i * (tw + gap)
    const y = 320
    ctx.fillStyle = rgba(fg, 0.07)
    ctx.beginPath()
    ctx.roundRect(x, y, tw, 150, 18)
    ctx.fill()
    ctx.fillStyle = rgba(fg, 0.62)
    // 标签太长（例如马来语）时先缩小字号，实在放不下才省略
    let size = 21
    ctx.font = `500 ${size}px ${font}`
    while (size > 15 && ctx.measureText(label).width > tw - 48) ctx.font = `500 ${--size}px ${font}`
    ctx.fillText(fit(ctx, label, tw - 48), x + 24, y + 46)
    ctx.fillStyle = fg
    ctx.font = `46px ${display}`
    ctx.fillText(fit(ctx, value, tw - 48), x + 24, y + 112)
  })

  // XP 条 + 口号
  const by = 548
  ctx.fillStyle = spark
  ctx.fillRect(X, by + 8, 5, 5)
  ctx.fillRect(X + 10, by + 2, 7, 7)
  ctx.fillRect(X + 22, by - 2, 9, 9)
  for (let i = 0; i < 5; i++) ctx.fillRect(X + 40 + i * 44, by - 4, 38, 13)
  ctx.font = `22px ${display}`
  ctx.fillStyle = rgba(fg, 0.62)
  ctx.fillText('LEVEL UP YOUR SETUP', X + 40 + 5 * 44 + 18, by + 9)
  return c.toDataURL('image/png')
}

function HudRow({ label, value, unit, pct, lvl = '' }) {
  return (
    <div className={`hud-row ${lvl}`}>
      <span>{label}</span>
      <strong>
        {value}
        {unit && value !== '—' && <small>{unit}</small>}
      </strong>
      <Meter pct={pct} />
    </div>
  )
}

/** 游戏内小窗：置顶、透明、鼠标可以穿透 */
export function Hud() {
  const m = useMetrics(true)
  const [lang, setLang] = useState('auto')
  useEffect(() => {
    document.body.classList.add('hud-body')
    const apply = (s) => {
      applyTheme(s.theme)
      setLang(s.language || 'auto')
    }
    api.settings.get().then(apply)
    return api.settings.onChange(apply)
  }, [])
  const t = makeT(lang)
  const g = m?.gpu
  const gameGb = gb(m?.game?.mem)
  return (
    <div className="hud" lang={t.tag}>
      <div className="hud-head">
        <LevloMark size={14} /> BOOST
        <span className="time">{m ? fmtClock(m.elapsed) : '--:--'}</span>
      </div>
      <div className="hud-rows">
        <HudRow label="CPU" value={m ? m.cpu : '—'} unit="%" pct={m?.cpu} lvl={level(m?.cpu)} />
        <HudRow label="GPU" value={g?.util ?? '—'} unit="%" pct={g?.util} lvl={level(g?.util, 97, 101)} />
        <HudRow label={t('hud.temp')} value={g?.temp ?? '—'} unit="°C" pct={g?.temp} lvl={g?.temp == null ? '' : level(g.temp, 80, 87)} />
        <HudRow label={t('hud.ram')} value={m ? m.ram.pct : '—'} unit="%" pct={m?.ram.pct} lvl={level(m?.ram.pct, 85, 94)} />
        <HudRow
          label={t('hud.game')}
          value={gameGb != null ? f1(gameGb) : '—'}
          unit="GB"
          pct={gameGb != null && m?.ram.total ? (m.game.mem / m.ram.total) * 100 : null}
        />
        <HudRow label={t('hud.vram')} value={g?.memUsed != null ? f1(g.memUsed / 1024) : '—'} unit="GB" pct={g?.memTotal ? (g.memUsed / g.memTotal) * 100 : null} />
      </div>
    </div>
  )
}
