import React, { useEffect, useId, useState } from 'react'
import { api, coverSources, gameGradient, fmtPlaytime, initials, gameSource, categoryLabel, categoryValue } from './util.js'
import { XpBar } from './brand.jsx'
import { useMetrics, MetricsGrid, SessionSummary, fmtClock } from './metrics.jsx'
import { useT, keyLabel } from './i18n.jsx'
import { LANGS } from '../../shared/i18n.js'

/** 依次尝试多个图片地址，全部失败就显示 fallback */
export function Art({ sources, className, fallback, alt = '' }) {
  const [i, setI] = useState(0)
  const key = sources.join('|')
  useEffect(() => setI(0), [key])
  if (i >= sources.length) return fallback || null
  return <img className={className} src={sources[i]} alt={alt} draggable={false} onError={() => setI((x) => x + 1)} />
}

export function useGameIcon(g) {
  const [icon, setIcon] = useState(null)
  useEffect(() => {
    let alive = true
    api.lib.icon(g.id).then((u) => alive && setIcon(u))
    return () => {
      alive = false
    }
  }, [g.id])
  return icon
}

/** 没有封面的游戏（例如 Epic：清单里没有图片）：用游戏的代表色 + 大号首字母 + 程序图标 + 名字做一张封面 */
function FallbackCover({ game }) {
  const t = useT()
  const icon = useGameIcon(game)
  return (
    <div className="fallback-cover" style={{ background: gameGradient(game) }}>
      <span className="fc-source">{gameSource(game, t)}</span>
      <span className="fc-initials" aria-hidden="true">{initials(game.displayName)}</span>
      {icon && <img src={icon} alt="" className="fallback-icon" />}
      <span className="fc-name">{game.displayName}</span>
    </div>
  )
}

export function Cover({ game, className = 'cover-img' }) {
  return <Art sources={coverSources(game)} className={className} fallback={<FallbackCover game={game} />} />
}

export function Tile({ game, selected, onClick, onDoubleClick, innerRef, label }) {
  return (
    <button
      ref={innerRef}
      className={`tile ${selected ? 'selected' : ''}`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={game.displayName}
      aria-label={label || game.displayName}
      aria-current={selected ? 'true' : undefined}
    >
      <div className="tile-art" aria-hidden="true">
        <Cover game={game} />
      </div>
      {selected && (
        <div className="tile-label" aria-hidden="true">
          {game.displayName}
        </div>
      )}
    </button>
  )
}

export function TitleBar() {
  const t = useT()
  return (
    <div className="winctl">
      <button onClick={() => api.win.minimize()} aria-label={t('win.minimize')} title={t('win.minimize')}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>
      </button>
      <button onClick={() => api.win.maximize()} aria-label={t('win.maximize')} title={t('win.maximize')}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="2.5" width="7" height="7" /></svg>
      </button>
      <button className="close" onClick={() => api.win.close()} aria-label={t('win.close')} title={t('win.close')}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
      </button>
    </div>
  )
}

export function Clock() {
  const t = useT()
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(id)
  }, [])
  return <span className="clock">{now.toLocaleTimeString(t.tag, { hour: '2-digit', minute: '2-digit' })}</span>
}

export function Modal({ title, onClose, children, wide }) {
  const t = useT()
  const id = useId()
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="modal-head">
          <h3 id={id}>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

/** 确认对话框：危险操作前先说明后果 */
export function Confirm({ title, body, confirmLabel, onConfirm, onCancel, danger }) {
  const t = useT()
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="muted">{body}</p>
      <div className="modal-actions confirm">
        <button className="btn ghost" onClick={onCancel} autoFocus>
          {t('btn.cancel')}
        </button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

const STEP_ICON = { run: <span className="spin" />, done: '✓', skip: '–', fail: '!' }

export function LaunchOverlay({ game, state, onClose, onEnd, onKeepPlaying, settings }) {
  const t = useT()
  const [elapsed, setElapsed] = useState(0)
  const [hudOn, setHudOn] = useState(settings?.hud?.enabled !== false)
  useEffect(() => {
    if (!state.runningSince) return
    const tick = () => setElapsed(Math.floor((Date.now() - state.runningSince) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [state.runningSince])
  useEffect(() => api.hud.onState((s) => setHudOn(s.enabled)), [])

  const live = state.phase === 'running' || state.phase === 'unknown'
  const showMetrics = live && settings?.metrics?.enabled !== false
  const m = useMetrics(showMetrics)
  const key = settings?.hud?.shortcut === '' ? '' : keyLabel(settings?.hud?.shortcut || 'CommandOrControl+Shift+H')

  const phaseText = {
    optimizing: t('phase.optimizing'),
    launching: t('phase.launching'),
    waiting: t('phase.waiting'),
    running: state.process
      ? t('phase.runningProc', { time: fmtClock(elapsed), proc: state.process })
      : t('phase.running', { time: fmtClock(elapsed) }),
    unknown: t('phase.unknown', { time: fmtClock(elapsed) }),
    ended: state.playedSec ? t('phase.ended', { time: fmtPlaytime(state.playedSec, t) }) : t('phase.endedNoTime'),
    error: t.msg(state.message) || t('phase.error')
  }[state.phase]

  const active = ['optimizing', 'launching', 'waiting', 'running', 'unknown'].includes(state.phase)
  // XP 条 = 优化进度：完成的步骤按比例点亮 5 格
  const doneSteps = state.steps.filter((s) => s.status === 'done' || s.status === 'skip' || s.status === 'fail').length
  const totalSteps = Math.max(state.steps.length, 6)
  const xp = state.phase === 'optimizing' ? Math.min(5, Math.round((doneSteps / totalSteps) * 5)) : 5
  const wide = showMetrics || (state.phase === 'ended' && state.summary)
  const eyebrow = active ? (live ? t('eyebrow.live') : t('eyebrow.starting')) : state.phase === 'error' ? t('eyebrow.failed') : t('eyebrow.ended')

  return (
    <div className="launch-overlay" role="dialog" aria-modal="true" aria-label={`${eyebrow} · ${game.displayName}`}>
      <div className={`launch-card ${wide ? 'wide' : ''}`}>
        <div className="launch-cover" aria-hidden="true">
          <Cover game={game} />
        </div>
        <div className="launch-main">
          <div className="launch-top">
            <div className="launch-eyebrow">{eyebrow}</div>
            <XpBar filled={xp} />
            {live && (
              <button className="btn small hud-toggle" aria-pressed={hudOn} onClick={async () => setHudOn(await api.hud.toggle())}>
                {hudOn ? t('hud.hide') : t('hud.show')}
              </button>
            )}
          </div>
          <h2>{game.displayName}</h2>
          {state.ask && (
            <div className="ask-card" role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-body">
              <div>
                <strong id="ask-title">{t('ask.title')}</strong>
                <p id="ask-body">
                  {t('ask.body', {
                    time: new Date(state.ask.autoEndAt).toLocaleTimeString(t.tag, { hour: '2-digit', minute: '2-digit' })
                  })}
                </p>
              </div>
              <div className="ask-actions">
                <button className="btn primary" onClick={onKeepPlaying} autoFocus>
                  {t('ask.yes')}
                </button>
                <button className="btn" onClick={onEnd}>
                  {t('ask.no')}
                </button>
              </div>
            </div>
          )}
          {active && !live && state.tips?.length > 0 && (
            <ul className="tips" aria-label={t('tips.title')}>
              {state.tips.map((tip) => (
                <li key={tip.id} className="tip">
                  <span className="tip-ic" aria-hidden="true">!</span>
                  <span className="tip-text">{t(tip.k, tip.p)}</span>
                  {tip.action === 'display' && (
                    <button className="btn small ghost" onClick={() => api.sys.openDisplaySettings()}>
                      {t('tip.openDisplay')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <ul className={`steps ${wide ? 'compact' : ''}`}>
            {state.steps.map((s) => {
              const detail = t.msg(s.detail)
              return (
                <li key={s.key} className={`step ${s.status}`} title={detail}>
                  <span className="step-ic" aria-hidden="true">{STEP_ICON[s.status]}</span>
                  <span className="step-label">{t(`step.${s.key}`)}</span>
                  <span className="step-detail">{detail}</span>
                </li>
              )
            })}
          </ul>
          <div className={`phase ${state.phase}`} role="status" aria-live="polite">
            {active && !live && <span className="spin" />}
            {state.phase === 'running' && <span className="live-dot" />}
            {phaseText}
          </div>
          {showMetrics && <MetricsGrid m={m} />}
          {state.phase === 'ended' && <SessionSummary summary={state.summary} game={game} playedSec={state.playedSec} />}
          {state.phase === 'running' && state.isLauncher && <div className="hint">{t('hint.launcherOnly')}</div>}
          {state.phase === 'running' && state.learned && <div className="hint">{t('hint.learned')}</div>}
          {live && hudOn && <div className="hint">{key ? t('hint.hud', { key }) : t('hint.hudNoKey')}</div>}
          {state.phase === 'ended' && state.reason === 'timeout' && <div className="hint">{t('hint.timeout')}</div>}
          {state.phase === 'ended' && state.restored && <div className="hint">{t('hint.restored')}</div>}
          {state.phase === 'ended' && state.reopened > 0 && <div className="hint">{t('hint.reopened', { n: state.reopened })}</div>}
          {state.phase === 'unknown' && !state.ask && <div className="hint">{t('hint.unknown')}</div>}
          <div className="launch-actions">
            {active && state.phase !== 'optimizing' && (
              <button className="btn" onClick={onEnd}>
                {t('btn.endSession')}
              </button>
            )}
            {!active && (
              <button className="btn primary" onClick={onClose} autoFocus>
                {t('btn.ok')}
              </button>
            )}
            {active && (
              <button className="btn ghost" onClick={onClose}>
                {t('btn.background')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function DesktopPicker({ onClose, onAdded }) {
  const t = useT()
  const [list, setList] = useState(null)
  const [sel, setSel] = useState(new Set())
  useEffect(() => {
    api.lib.desktopShortcuts().then((l) => {
      setList(l)
      setSel(new Set(l.filter((x) => x.likelyGame && !x.added).map((x) => x.file)))
    })
  }, [])
  const toggle = (f) =>
    setSel((s) => {
      const n = new Set(s)
      n.has(f) ? n.delete(f) : n.add(f)
      return n
    })
  return (
    <Modal title={t('picker.title')} onClose={onClose} wide>
      {!list && <div className="muted">{t('picker.loading')}</div>}
      {list && list.length === 0 && <div className="muted">{t('picker.none')}</div>}
      {list && list.length > 0 && (
        <>
          <p className="muted">{t('picker.hint')}</p>
          <div className="pick-list">
            {list.map((s) => (
              <label key={s.file} className={`pick ${s.added ? 'disabled' : ''}`}>
                <input type="checkbox" disabled={s.added} checked={sel.has(s.file)} onChange={() => toggle(s.file)} />
                <span className="pick-name">{s.name}</span>
                <span className="pick-target">{s.added ? t('picker.inLibrary') : s.target}</span>
              </label>
            ))}
          </div>
          <div className="modal-actions">
            <button className="btn ghost" onClick={onClose}>
              {t('btn.cancel')}
            </button>
            <button
              className="btn primary"
              disabled={!sel.size}
              onClick={async () => {
                const games = await api.lib.addPaths([...sel])
                onAdded(games)
                onClose()
              }}
            >
              {t('btn.addN', { n: sel.size })}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

/** 游戏的“图形”部分：有没有 DLSS、显卡支持什么、DirectX 12、启动参数 */
// 屏幕的显示名：屏幕 2 · DELL U2720Q · 2560×1440 · 60 Hz · 主屏幕
function screenName(d, t) {
  return [
    t('screen.n', { n: d.index + 1 }),
    d.internal ? t('screen.builtin') : d.label,
    d.w && d.h ? `${d.w}×${d.h}` : '',
    d.hz ? `${d.hz} Hz` : '',
    d.primary ? t('screen.main') : ''
  ]
    .filter(Boolean)
    .join(' · ')
}

/** 在哪个屏幕玩：接了多个屏幕时才出现（或者以前选过） */
function ScreenPicker({ game, patch }) {
  const t = useT()
  const [displays, setDisplays] = useState(null)
  useEffect(() => {
    let live = true
    api.sys
      .displays?.()
      .then((d) => live && setDisplays(d || []))
      .catch(() => live && setDisplays([]))
    return () => {
      live = false
    }
  }, [game.id])
  if (!displays || (displays.length < 2 && !game.screen)) return null
  const s = game.screen
  // 选过的屏幕现在是哪一个（和主程序 screens.js 的 findDisplay 一样的规则）
  const same = s ? displays.filter((d) => d.w === s.w && d.h === s.h && d.primary === s.primary) : []
  const chosen = !s
    ? null
    : same.length === 1
      ? same[0]
      : same.find((d) => s.label && d.label === s.label) ||
        (displays[s.index]?.w === s.w && displays[s.index]?.h === s.h ? displays[s.index] : same[0] || null)
  return (
    <div className="field screen-field">
      <label id="screen-title">{t('screen.title')}</label>
      <div className="screens" role="radiogroup" aria-labelledby="screen-title">
        <button role="radio" aria-checked={!s} className={!s ? 'on' : ''} onClick={() => patch({ screen: null })}>
          {t('screen.default')}
        </button>
        {displays.map((d) => {
          const on = !!chosen && chosen.index === d.index
          return (
            <button key={d.index} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => patch({ screen: d })}>
              {screenName(d, t)}
            </button>
          )
        })}
      </div>
      {s && !chosen && <p className="gfx-warn">{t('screen.missing')}</p>}
      <p className="muted small">{t('screen.desc')}</p>
    </div>
  )
}

function GraphicsSection({ game, patch }) {
  const t = useT()
  const [info, setInfo] = useState(null)
  const [args, setArgs] = useState(game.launchArgs || '')
  useEffect(() => {
    let live = true
    api.lib
      .graphics(game.id)
      .then((i) => live && setInfo(i || false))
      .catch(() => live && setInfo(false))
    return () => {
      live = false
    }
  }, [game.id])
  const f = info?.folder
  return (
    <section className="gfx" aria-labelledby="gfx-title">
      <h3 id="gfx-title">{t('gfx.title')}</h3>
      <ScreenPicker game={game} patch={patch} />
      {info === null && <p className="muted small">{t('gfx.checking')}</p>}
      {info && (
        <>
          <p className="gfx-line">
            <span className={`gfx-chip ${f?.dlss ? 'on' : ''}`}>DLSS</span>
            <span>{f?.dlss ? t(f.frameGen ? 'gfx.dlssFg' : 'gfx.dlssYes') : t(f?.scanned ? 'gfx.dlssNo' : 'gfx.dlssUnknown')}</span>
          </p>
          {f?.dlss && (
            <p className="muted small">
              {info.card
                ? [t(info.card.frameGen ? 'gfx.card.full' : 'gfx.card.noFg', { gpu: info.card.name }), t('gfx.inGame')].join(t.lang === 'zh' ? '' : ' ')
                : t('gfx.card.none')}
            </p>
          )}
          {f?.dlss && info.card && <p className="muted small">{t('gfx.dlssOff')}</p>}
          {info.gpuPrefOff && <p className="gfx-warn">{t('tip.dlssGpu')}</p>}
          {f?.frameGen && info.hags === 'off' && (
            <div className="gfx-warn">
              <p>{t('gfx.hags')}</p>
              <button className="btn small ghost" onClick={() => api.sys.openGraphicsSettings()}>
                {t('gfx.openGraphics')}
              </button>
            </div>
          )}
          {info.canArgs && info.dx12Arg && (
            <label className="switch-row">
              <span>
                {t('gfx.dx12')}
                <small>{t(info.dlssNeedsDx12 ? 'gfx.dx12.descDlss' : 'gfx.dx12.desc', { arg: info.dx12Arg })}</small>
              </span>
              <Switch checked={game.dx12} onChange={(v) => patch({ dx12: v })} label={t('gfx.dx12')} />
            </label>
          )}
          {info.canArgs ? (
            <div className="field">
              <label htmlFor="gfx-args">{t('gfx.args')}</label>
              <div className="row">
                <input
                  id="gfx-args"
                  value={args}
                  placeholder="-windowed"
                  spellCheck={false}
                  maxLength={300}
                  onChange={(e) => setArgs(e.target.value)}
                />
                <button className="btn" disabled={args.trim() === (game.launchArgs || '')} onClick={() => patch({ launchArgs: args })}>
                  {t('btn.save')}
                </button>
              </div>
              <p className="muted small">{t('gfx.args.desc')}</p>
            </div>
          ) : (
            <p className="muted small">{t(game.source === 'steam' ? 'gfx.steam' : 'gfx.platform')}</p>
          )}
          {f?.dlss && info.card && info.nvidiaApp && (
            <button className="btn small ghost" onClick={() => api.sys.openNvidiaApp()}>
              {t('gfx.openNvidia')}
            </button>
          )}
        </>
      )}
    </section>
  )
}

export function GameMenu({ game, categories = [], onClose, onChange }) {
  const t = useT()
  const [name, setName] = useState(game.displayName)
  const [cat, setCat] = useState(categoryLabel(game.category || '', t))
  const [finder, setFinder] = useState(false)
  const patch = async (p) => onChange(await api.lib.patch(game.id, p))
  if (finder) {
    return (
      <ExeFinder
        game={game}
        onClose={() => setFinder(false)}
        onPick={async (p) => {
          await patch({ mainExe: p })
          setFinder(false)
        }}
      />
    )
  }
  const learned = [...new Set([...(game.learnedNames || []), ...(game.learnedExes || []).map((p) => p.split(/[\\/]/).pop().replace(/\.exe$/i, ''))])]
  return (
    <Modal title={t('menu.title')} onClose={onClose}>
      <div className="field">
        <label htmlFor="game-name">{t('menu.name')}</label>
        <div className="row">
          <input id="game-name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" onClick={() => patch({ name: name.trim() || null })}>
            {t('btn.save')}
          </button>
        </div>
      </div>
      <div className="field">
        <label htmlFor="game-cat">{t('menu.category')}</label>
        <div className="row">
          <input
            id="game-cat"
            list="game-cat-list"
            value={cat}
            maxLength={24}
            placeholder={t('menu.category.ph')}
            onChange={(e) => setCat(e.target.value)}
          />
          <datalist id="game-cat-list">
            {[...new Set(['gacha', ...categories])].map((c) => (
              <option key={c} value={categoryLabel(c, t)} />
            ))}
          </datalist>
          <button className="btn" disabled={categoryValue(cat, t) === (game.category || '')} onClick={() => patch({ category: categoryValue(cat, t) })}>
            {t('btn.save')}
          </button>
        </div>
        <p className="muted small">{t('menu.category.desc')}</p>
      </div>
      <div className="menu-grid">
        <button
          className="btn"
          onClick={async () => {
            const p = await api.lib.pickImage()
            if (p) patch({ coverPath: p })
          }}
        >
          {t('menu.cover')}
        </button>
        <button
          className="btn"
          onClick={async () => {
            const p = await api.lib.pickImage()
            if (p) patch({ heroPath: p })
          }}
        >
          {t('menu.hero')}
        </button>
        {(game.coverPath || game.heroPath) && (
          <button className="btn" onClick={() => patch({ coverPath: null, heroPath: null })}>
            {t('menu.resetArt')}
          </button>
        )}
        <button className="btn" onClick={() => api.lib.openFolder(game.id)}>
          {t('menu.openFolder')}
        </button>
      </div>
      <div className="field main-exe">
        <label>{t('menu.mainExe')}</label>
        <p className="muted">{game.mainExe ? game.mainExe : t('menu.mainExeHint')}</p>
        <div className="row">
          <button className="btn primary" onClick={() => setFinder(true)}>
            {t('menu.autoFind')}
          </button>
          <button
            className="btn"
            onClick={async () => {
              const p = await api.lib.pickExe(game.id)
              if (p) patch({ mainExe: p })
            }}
          >
            {t('menu.pickManually')}
          </button>
          {game.mainExe && (
            <button className="btn ghost" onClick={() => patch({ mainExe: null })}>
              {t('btn.clear')}
            </button>
          )}
        </div>
        {learned.length > 0 && (
          <div className="learned">
            <p className="muted small">{t('menu.learned', { list: t.list(learned) })}</p>
            <button className="btn small ghost" onClick={() => patch({ learnedNames: null, learnedExes: null })}>
              {t('menu.learnedClear')}
            </button>
          </div>
        )}
        {game.processNames?.length > 0 && <p className="muted small">{t('menu.watched', { list: t.list(game.processNames.slice(0, 6)) })}</p>}
      </div>
      <GraphicsSection game={game} patch={patch} />
      <label className="switch-row">
        <span>
          {t('menu.skipOpt')}
          <small>{t('menu.skipOptDesc')}</small>
        </span>
        <Switch checked={game.skipOptimize} onChange={(v) => patch({ skipOptimize: v })} />
      </label>
      <div className="modal-actions">
        <button
          className="btn danger"
          onClick={async () => {
            onChange(await api.lib.remove(game.id))
            onClose()
          }}
        >
          {game.source === 'manual' ? t('menu.remove') : t('menu.hide')}
        </button>
        <button className="btn primary" onClick={onClose}>
          {t('btn.done')}
        </button>
      </div>
    </Modal>
  )
}

export function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={(e) => {
        e.preventDefault()
        onChange(!checked)
      }}
    >
      <span />
    </button>
  )
}

/** 自动查找游戏本体：正在运行的大程序 + 游戏文件夹里的 .exe */
export function ExeFinder({ game, onClose, onPick }) {
  const t = useT()
  const [res, setRes] = useState(null)
  const load = () => {
    setRes(null)
    api.lib.findExes(game.id).then(setRes)
  }
  useEffect(load, [game.id])
  const Row = ({ item, tag }) => (
    <button className="exe-row" onClick={() => onPick(item.path)} title={item.path}>
      <span className="exe-name">
        {item.name}.exe
        {item.hint && <em className="tag good">{t('tag.likely')}</em>}
        {item.launcher && <em className="tag">{t('tag.launcher')}</em>}
        {tag && <em className="tag live">{tag}</em>}
      </span>
      <span className="exe-path">{item.path}</span>
      <span className="exe-size">{item.mb} MB</span>
    </button>
  )
  return (
    <Modal title={t('finder.title', { name: game.displayName })} onClose={onClose} wide>
      {!res && <div className="muted">{t('finder.searching')}</div>}
      {res && (
        <>
          {res.running.length > 0 && (
            <>
              <h4 className="sect">{t('finder.running')}</h4>
              <div className="exe-list">
                {res.running.map((r) => (
                  <Row key={r.path} item={r} tag={t('tag.running')} />
                ))}
              </div>
            </>
          )}
          <h4 className="sect">{t('finder.inFolder')}</h4>
          {res.files.length === 0 ? (
            <p className="muted">{t('finder.none')}</p>
          ) : (
            <div className="exe-list">
              {res.files.map((f) => (
                <Row key={f.path} item={f} />
              ))}
            </div>
          )}
          {res.dirs.length > 0 && <p className="muted small">{t('finder.scope', { list: res.dirs.join('; ') })}</p>}
          <p className="muted small">{t('finder.tip')}</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={onClose}>
              {t('btn.back')}
            </button>
            <button className="btn" onClick={load}>
              {t('finder.again')}
            </button>
            <button
              className="btn"
              onClick={async () => {
                const p = await api.lib.pickExe(game.id)
                if (p) onPick(p)
              }}
            >
              {t('menu.pickManually')}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

/** 选一个文件夹，把里面每个子文件夹当成一个游戏 */
export function FolderScan({ onClose, onAdded }) {
  const t = useT()
  const [res, setRes] = useState(undefined)
  const [sel, setSel] = useState(new Set())
  const pick = async () => {
    const r = await api.lib.scanFolder()
    if (!r) {
      if (res === undefined) onClose()
      return
    }
    setRes(r)
    setSel(new Set(r.items.filter((i) => !i.added).map((i) => i.path)))
  }
  useEffect(() => {
    pick()
  }, [])
  const toggle = (p) =>
    setSel((s) => {
      const n = new Set(s)
      n.has(p) ? n.delete(p) : n.add(p)
      return n
    })
  if (!res) return null
  return (
    <Modal title={t('folder.title')} onClose={onClose} wide>
      <p className="muted">{t('folder.found', { n: res.items.length, root: res.root })}</p>
      <div className="pick-list">
        {res.items.map((i) => (
          <label key={i.path} className={`pick ${i.added ? 'disabled' : ''}`}>
            <input type="checkbox" disabled={i.added} checked={sel.has(i.path)} onChange={() => toggle(i.path)} />
            <span className="pick-name">{i.name}</span>
            <span className="pick-target">{i.added ? t('picker.inLibrary') : `${i.path} · ${i.mb} MB`}</span>
          </label>
        ))}
      </div>
      <div className="modal-actions">
        <button className="btn ghost" onClick={pick}>
          {t('folder.other')}
        </button>
        <button
          className="btn primary"
          disabled={!sel.size}
          onClick={async () => {
            const items = res.items.filter((i) => sel.has(i.path)).map((i) => ({ path: i.path, name: i.name }))
            onAdded(await api.lib.addPaths(items))
            onClose()
          }}
        >
          {t('btn.addN', { n: sel.size })}
        </button>
      </div>
    </Modal>
  )
}

/** 语言选择：自动 / English / Bahasa Melayu / 中文 */
export function LanguagePicker({ value, onChange }) {
  const t = useT()
  return (
    <span className="seg" role="radiogroup" aria-label={t('lang.title')}>
      {[{ id: 'auto', name: t('lang.auto') }, ...LANGS].map((l) => (
        <button
          key={l.id}
          role="radio"
          aria-checked={(value || 'auto') === l.id}
          className={(value || 'auto') === l.id ? 'on' : ''}
          lang={l.id === 'auto' ? undefined : l.id}
          onClick={() => onChange(l.id)}
        >
          {l.name}
        </button>
      ))}
    </span>
  )
}

/** 第一次打开时说明 Levlo Boost 会对电脑做什么 */
export function Welcome({ language, onLanguage, onDone, onSettings }) {
  const t = useT()
  const [store, setStore] = useState(false)
  useEffect(() => {
    api.sys
      .info()
      .then((i) => setStore(!!i?.store))
      .catch(() => {})
  }, [])
  const items = [
    ['step.power', 'welcome.power', true],
    ['step.memory', 'welcome.memory', true],
    ['step.dns', 'welcome.dns', true],
    ['step.gpu', 'welcome.gpu', true],
    ['step.kill', 'welcome.kill', false],
    // Microsoft Store 版不清理临时文件
    ...(store ? [] : [['step.temp', 'welcome.temp', false]])
  ]
  return (
    <Modal title={t('welcome.title')} onClose={onDone} wide>
      <div className="welcome-lang">
        <LanguagePicker value={language} onChange={onLanguage} />
      </div>
      <p className="muted">{t('welcome.intro')}</p>
      <ul className="welcome-list">
        {items.map(([k, d, on]) => (
          <li key={k}>
            <span className={`tag ${on ? 'good' : ''}`}>{on ? t('tag.defaultOn') : t('tag.defaultOff')}</span>
            <div>
              <b>{t(k)}</b>
              <p className="muted">{t(d)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">{t('welcome.privacy')}</p>
      <div className="modal-actions">
        <button className="btn" onClick={onSettings}>
          {t('welcome.settings')}
        </button>
        <button className="btn primary" onClick={onDone} autoFocus>
          {t('welcome.start')}
        </button>
      </div>
    </Modal>
  )
}
