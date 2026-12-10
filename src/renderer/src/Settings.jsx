import React, { useEffect, useState } from 'react'
import { api } from './util.js'
import { Switch, Modal, Confirm, LanguagePicker } from './components.jsx'
import { THEMES, applyTheme } from './themes.js'
import { useT, keyLabel } from './i18n.jsx'

const DEFAULT_KEY = 'CommandOrControl+Shift+H'
const OPT_ROWS = ['enabled', 'killBackground', 'forceKill', 'powerPlan', 'memory', 'trimApps', 'cleanTemp', 'flushDns', 'nvidiaGpu']

/** 一行带分段按钮的设置 */
function SegRow({ label, desc, value, options, onChange, dim, disabled }) {
  return (
    <div className={`switch-row ${dim ? 'dim' : ''}`}>
      <span>
        {label}
        {desc && <small>{desc}</small>}
      </span>
      <span className="seg" role="radiogroup" aria-label={label}>
        {options.map(([k, text]) => (
          <button key={String(k)} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} disabled={disabled} onClick={() => onChange(k)}>
            {text}
          </button>
        ))}
      </span>
    </div>
  )
}

/** 小窗快捷键：点一下再按组合键；可以关掉 */
function KeyCapture({ value, onChange, disabled }) {
  const t = useT()
  const [rec, setRec] = useState(false)
  const [err, setErr] = useState('')
  const onKey = async (e) => {
    if (!rec) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return setRec(false)
    const mods = []
    if (e.ctrlKey) mods.push('CommandOrControl')
    if (e.altKey) mods.push('Alt')
    if (e.shiftKey) mods.push('Shift')
    const code = e.code || ''
    let key = null
    if (/^Key[A-Z]$/.test(code)) key = code.slice(3)
    else if (/^Digit[0-9]$/.test(code)) key = code.slice(5)
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code
    if (!key) return // 只按了 Ctrl / Alt / Shift：继续等
    if (!mods.length && !key.startsWith('F')) return setErr(t('key.invalid'))
    const accel = [...mods, key].join('+')
    const r = await api.hud.testKey(accel)
    setRec(false)
    if (!r.valid) return setErr(t('key.invalid'))
    setErr(r.free ? '' : t('key.inUse'))
    onChange(accel)
  }
  return (
    <span className="key-capture">
      <button
        className={`key-box ${rec ? 'rec' : ''}`}
        disabled={disabled}
        aria-label={`${t('perf.key')}: ${value ? keyLabel(value) : t('key.off')}`}
        onClick={() => {
          setErr('')
          setRec(true)
        }}
        onKeyDown={onKey}
        onBlur={() => setRec(false)}
      >
        {rec ? t('key.press') : value ? keyLabel(value) : t('key.off')}
      </button>
      <button className="btn small ghost" disabled={disabled || !value} onClick={() => onChange('')}>
        {t('key.off')}
      </button>
      <button className="btn small ghost" disabled={disabled || value === DEFAULT_KEY} onClick={() => onChange(DEFAULT_KEY)}>
        {t('key.reset')}
      </button>
      {err && (
        <small className="key-err" role="alert">
          {err}
        </small>
      )}
    </span>
  )
}

export default function Settings({ games, onGamesChange, onRescan, scanning }) {
  const t = useT()
  const [s, setS] = useState(null)
  const [info, setInfo] = useState(null)
  const [newProc, setNewProc] = useState('')
  const [showTop, setShowTop] = useState(false)
  const [confirmForce, setConfirmForce] = useState(false)
  const [gpuN, setGpuN] = useState(null)
  const [gpuMsg, setGpuMsg] = useState('')

  useEffect(() => {
    api.settings.get().then(setS)
    api.sys.info().then((i) => {
      setInfo(i)
      if (i?.isWindows) api.gpu.count().then(setGpuN).catch(() => setGpuN(0))
      else setGpuN(0)
    })
  }, [])

  if (!s) return <div className="settings" />

  const save = async (next) => setS(await api.settings.set(next))
  const setOpt = (k, v) => {
    // 强制结束可能丢失没保存的内容：打开前先说明
    if (k === 'forceKill' && v) return setConfirmForce(true)
    save({ ...s, optimize: { ...s.optimize, [k]: v } })
  }
  const setSrc = (k, v) => save({ ...s, sources: { ...s.sources, [k]: v } })
  const addProc = (name) => {
    const n = name.trim().replace(/\.exe$/i, '') + '.exe'
    if (n === '.exe' || s.killList.some((k) => k.name.toLowerCase() === n.toLowerCase())) return
    save({ ...s, killList: [...s.killList, { name: n, on: true }] })
  }
  const hidden = games.filter((g) => g.hidden)
  const hudKey = s.hud?.shortcut === '' ? '' : s.hud?.shortcut || DEFAULT_KEY

  return (
    <div className="settings">
      <div className="settings-inner">
        <h1>{t('settings.title')}</h1>

        {info && info.isWindows && (
          <section className={`card admin ${info.admin ? 'ok' : ''}`}>
            <div>
              <h3>{info.admin ? t('admin.yes') : t('admin.no')}</h3>
              <p className="muted">{info.admin ? t('admin.yesDesc') : t('admin.noDesc')}</p>
            </div>
            {!info.admin && (
              <div className="admin-cta">
                <button
                  className="btn"
                  disabled={!info.packaged}
                  title={info.packaged ? '' : t('admin.devOnly')}
                  aria-describedby="admin-hint"
                  onClick={() => api.sys.relaunchAdmin()}
                >
                  {t('admin.btn')}
                </button>
                <small id="admin-hint">{t('admin.btnHint')}</small>
              </div>
            )}
          </section>
        )}
        {info && !info.isWindows && (
          <section className="card admin">
            <p className="muted">{t('notWindows')}</p>
          </section>
        )}

        <section className="card">
          <div className="card-head">
            <h2>{t('lang.title')}</h2>
            <LanguagePicker value={s.language || 'auto'} onChange={(language) => save({ ...s, language })} />
          </div>
        </section>

        <section className="card">
          <h2>{t('look.title')}</h2>
          <p className="muted">{t('look.desc')}</p>
          <div className="theme-grid" role="radiogroup" aria-label={t('look.title')}>
            {THEMES.map((th) => {
              const on = (s.theme || 'night') === th.id
              return (
                <button
                  key={th.id}
                  role="radio"
                  aria-checked={on}
                  className={`theme-opt ${on ? 'on' : ''}`}
                  onClick={() => {
                    applyTheme(th.id)
                    save({ ...s, theme: th.id })
                  }}
                >
                  <span className="theme-prev" aria-hidden="true" style={{ background: `radial-gradient(circle at 80% 0%, ${th.glow}, ${th.bg} 70%)` }}>
                    <i style={{ background: th.fg }} />
                    <i style={{ background: th.fg }} />
                    <u style={{ background: th.spark }} />
                    <em style={{ background: th.accent }} />
                  </span>
                  <span className="theme-meta">
                    <strong>{t(`theme.${th.id}`)}</strong>
                    <small>{t(`theme.${th.id}.desc`)}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="card">
          <h2>{t('perf.title')}</h2>
          <label className="switch-row">
            <span>
              {t('perf.metrics')}
              <small>{t('perf.metricsDesc')}</small>
            </span>
            <Switch checked={s.metrics?.enabled !== false} onChange={(v) => save({ ...s, metrics: { ...s.metrics, enabled: v } })} />
          </label>
          <label className="switch-row">
            <span>
              {t('perf.hud')}
              <small>{t('perf.hudDesc')}</small>
            </span>
            <Switch checked={!!s.hud?.enabled} onChange={(v) => save({ ...s, hud: { ...s.hud, enabled: v } })} />
          </label>
          <SegRow
            label={t('perf.pos')}
            desc={t('perf.posDesc')}
            dim={!s.hud?.enabled}
            disabled={!s.hud?.enabled}
            value={s.hud?.position || 'top-right'}
            options={[
              ['top-left', t('pos.tl')],
              ['top-right', t('pos.tr')],
              ['bottom-left', t('pos.bl')],
              ['bottom-right', t('pos.br')]
            ]}
            onChange={(k) => save({ ...s, hud: { ...s.hud, position: k } })}
          />
          <div className={`switch-row ${s.hud?.enabled ? '' : 'dim'}`}>
            <span>
              {t('perf.key')}
              <small>{t('perf.keyDesc')}</small>
            </span>
            <KeyCapture value={hudKey} disabled={!s.hud?.enabled} onChange={(k) => save({ ...s, hud: { ...s.hud, shortcut: k } })} />
          </div>
        </section>

        <section className="card">
          <h2>{t('opt.title')}</h2>
          {OPT_ROWS.map((k) => (
            <label key={k} className={`switch-row ${k !== 'enabled' && !s.optimize.enabled ? 'dim' : ''}`}>
              <span>
                {t(`opt.row.${k}`)}
                <small>{t(`opt.row.${k}.desc`)}</small>
              </span>
              <Switch checked={!!s.optimize[k]} onChange={(v) => setOpt(k, v)} />
            </label>
          ))}
          {info?.isWindows && (
            <div className="switch-row">
              <span>
                {t('gpu.title')}
                <small>
                  {gpuMsg || (gpuN == null ? t('gpu.checking') : gpuN ? t('gpu.desc', { n: gpuN }) : t('gpu.none'))}
                  {gpuMsg && ` ${t('gpu.note')}`}
                </small>
              </span>
              <button
                className="btn small"
                disabled={!gpuN}
                onClick={async () => {
                  const n = await api.gpu.undo()
                  setGpuMsg(t('gpu.undone', { n }))
                  setGpuN(await api.gpu.count())
                }}
              >
                {t('gpu.undo')}
              </button>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>{t('kill.title')}</h2>
            <button className="btn small" onClick={() => setShowTop(true)}>
              {t('kill.fromRunning')}
            </button>
          </div>
          <p className="muted">{t('kill.desc')}</p>
          <div className="kill-list">
            {s.killList.map((k, i) => (
              <div className="kill-item" key={k.name}>
                <Switch
                  checked={k.on}
                  label={t('kill.toggleAria', { name: k.name })}
                  onChange={(v) => save({ ...s, killList: s.killList.map((x, j) => (j === i ? { ...x, on: v } : x)) })}
                />
                <span className="mono">{k.name}</span>
                <button
                  className="icon-btn"
                  aria-label={t('kill.removeAria', { name: k.name })}
                  title={t('btn.delete')}
                  onClick={() => save({ ...s, killList: s.killList.filter((_, j) => j !== i) })}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              addProc(newProc)
              setNewProc('')
            }}
          >
            <input
              placeholder={t('kill.placeholder')}
              aria-label={t('kill.placeholder')}
              value={newProc}
              onChange={(e) => setNewProc(e.target.value)}
            />
            <button className="btn">{t('btn.add')}</button>
          </form>
        </section>

        <section className="card">
          <h2>{t('after.title')}</h2>
          <label className="switch-row">
            <span>
              {t('after.restore')}
              <small>{t('after.restore.desc')}</small>
            </span>
            <Switch checked={s.restoreAfter} onChange={(v) => save({ ...s, restoreAfter: v })} />
          </label>
          <label className={`switch-row ${s.optimize.killBackground ? '' : 'dim'}`}>
            <span>
              {t('after.reopen')}
              <small>{t('after.reopen.desc')}</small>
            </span>
            <Switch checked={s.reopenApps !== false} onChange={(v) => save({ ...s, reopenApps: v })} />
          </label>
          <label className="switch-row">
            <span>
              {t('after.minimize')}
              <small>{t('after.minimize.desc')}</small>
            </span>
            <Switch checked={s.minimizeOnLaunch} onChange={(v) => save({ ...s, minimizeOnLaunch: v })} />
          </label>
          <SegRow
            label={t('after.unknown')}
            desc={t('after.unknown.desc')}
            value={Number(s.unknownTimeoutHours ?? 3)}
            options={[
              [1, t('unknown.h', { n: 1 })],
              [2, t('unknown.h', { n: 2 })],
              [3, t('unknown.h', { n: 3 })],
              [5, t('unknown.h', { n: 5 })],
              [0, t('unknown.never')]
            ]}
            onChange={(h) => save({ ...s, unknownTimeoutHours: h })}
          />
        </section>

        <section className="card">
          <h2>{t('window.title')}</h2>
          <SegRow
            label={t('window.close')}
            desc={t('window.close.desc')}
            value={s.closeAction === 'tray' ? 'tray' : 'quit'}
            options={[
              ['quit', t('close.quit')],
              ['tray', t('close.tray')]
            ]}
            onChange={(v) => save({ ...s, closeAction: v })}
          />
        </section>

        <section className="card">
          <div className="card-head">
            <h2>{t('sources.title')}</h2>
            <button className="btn small" onClick={onRescan} disabled={scanning}>
              {scanning ? t('sources.scanning') : t('sources.rescan')}
            </button>
          </div>
          {[
            ['steam', 'Steam', t('sources.steam.desc')],
            ['epic', 'Epic Games', t('sources.epic.desc')],
            ['hoyo', t('sources.hoyo'), t('sources.hoyo.desc')],
            ['shortcuts', t('sources.shortcuts'), t('sources.shortcuts.desc')]
          ].map(([k, label, desc]) => (
            <label key={k} className="switch-row">
              <span>
                {label}
                <small>{desc}</small>
              </span>
              <Switch checked={s.sources[k]} onChange={(v) => setSrc(k, v)} />
            </label>
          ))}
        </section>

        {hidden.length > 0 && (
          <section className="card">
            <h2>{t('hidden.title')}</h2>
            {hidden.map((g) => (
              <div className="kill-item" key={g.id}>
                <span>{g.displayName}</span>
                <button className="btn small" onClick={async () => onGamesChange(await api.lib.patch(g.id, { hidden: false }))}>
                  {t('hidden.show')}
                </button>
              </div>
            ))}
          </section>
        )}

        <p className="muted foot">{t('foot', { v: info?.version || '' })}</p>
      </div>

      {showTop && <TopProcesses onClose={() => setShowTop(false)} onPick={(n) => addProc(n)} existing={s.killList} />}
      {confirmForce && (
        <Confirm
          title={t('force.title')}
          body={t('force.body')}
          confirmLabel={t('force.yes')}
          danger
          onCancel={() => setConfirmForce(false)}
          onConfirm={() => {
            setConfirmForce(false)
            save({ ...s, optimize: { ...s.optimize, forceKill: true } })
          }}
        />
      )}
    </div>
  )
}

function TopProcesses({ onClose, onPick, existing }) {
  const t = useT()
  const [list, setList] = useState(null)
  useEffect(() => {
    api.sys.topProcesses().then(setList)
  }, [])
  const has = (n) => existing.some((k) => k.name.toLowerCase() === n.toLowerCase())
  return (
    <Modal title={t('top.title')} onClose={onClose}>
      {!list && <div className="muted">{t('top.loading')}</div>}
      {list && list.length === 0 && <div className="muted">{t('top.none')}</div>}
      <div className="pick-list">
        {(list || []).map((p) => (
          <div className="pick" key={p.name}>
            <span className="pick-name mono">{p.name}</span>
            <span className="pick-target">{p.mb} MB</span>
            <button className="btn small" disabled={has(p.name)} onClick={() => onPick(p.name)}>
              {has(p.name) ? t('top.added') : t('btn.add')}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  )
}
