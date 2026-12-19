import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  api, heroSources, coverSources, logoSources, gameGradient, fmtPlaytime, fmtLastPlayed,
  gameSource, filtersFor, categoriesIn, matchFilter, OPT_STEPS
} from './util.js'
import { Art, Tile, TitleBar, Clock, LaunchOverlay, DesktopPicker, GameMenu, FolderScan, Welcome } from './components.jsx'
import { Tour } from './tour.jsx'
import { Splash, splashWanted, rememberSplash } from './splash.jsx'
import Settings from './Settings.jsx'
import { LevloMark } from './brand.jsx'
import { applyTheme } from './themes.js'
import { I18nProvider, makeT } from './i18n.jsx'
import { nameIn, searchText } from '../../shared/names.js'

const EMPTY_LAUNCH = { phase: null, steps: [] }

export default function App() {
  const [rawGames, setGames] = useState([])
  // 启动动画：游戏库第一次读出来之前一直在（最多 1.8 秒）
  const [splash, setSplash] = useState(splashWanted)
  const [libReady, setLibReady] = useState(false)
  const [settings, setSettings] = useState(null)
  // 从设置里点“再看一次教程”
  const [tourAgain, setTourAgain] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [selId, setSelId] = useState(null)
  const [view, setView] = useState('home')
  const [menuFor, setMenuFor] = useState(null)
  const [addOpen, setAddOpen] = useState(false)
  const [picker, setPicker] = useState(false)
  const [folderScan, setFolderScan] = useState(false)
  const [launch, setLaunch] = useState(EMPTY_LAUNCH)
  const [launchGameId, setLaunchGameId] = useState(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const tileRefs = useRef({})
  const t = useMemo(() => makeT(settings?.language), [settings?.language])
  // 已知游戏按界面语言显示名字（LB-31）；搜索时任何一种名字都能找到
  const games = useMemo(
    () => rawGames.map((g) => ({ ...g, displayName: nameIn(g, t.lang), search: searchText(g) })),
    [rawGames, t.lang]
  )

  // ---------- 数据 ----------
  const rescan = useCallback(async () => {
    setScanning(true)
    try {
      setGames(await api.lib.scan())
    } finally {
      setScanning(false)
    }
  }, [])

  useEffect(() => {
    api.lib
      .cached()
      .then((g) => setGames(g))
      .finally(() => setLibReady(true))
    // 自动分类在后台完成后，游戏列表会更新
    const offLib = api.lib.onChange?.((list) => setGames(list))
    api.settings.get().then((s) => {
      applyTheme(s.theme)
      setSettings(s)
      // 设置里关掉了启动动画（以前就关了，或者别的电脑同步来的）
      if (s.splash === false) setSplash(false)
    })
    rescan()
    api.launch.session().then((s) => {
      if (s) {
        setLaunchGameId(s.gameId)
        setLaunch({ phase: s.phase, steps: [], runningSince: s.runningSince || s.startedAt, ask: s.ask })
      }
    })
    return () => offLib?.()
  }, [rescan])

  useEffect(() => {
    if (view === 'home') api.settings.get().then(setSettings)
  }, [view])

  // 设置里换了主题 / 语言：立即应用
  useEffect(
    () =>
      api.settings.onChange((s) => {
        applyTheme(s.theme)
        setSettings(s)
      }),
    []
  )

  useEffect(
    () =>
      api.launch.onEvent((ev) => {
        setLaunch((prev) => {
          const next = { ...prev, phase: ev.phase }
          if (ev.tips) next.tips = ev.tips
          if (ev.step) {
            const steps = prev.steps.filter((s) => s.key !== ev.step.key)
            const idx = prev.steps.findIndex((s) => s.key === ev.step.key)
            if (idx >= 0) steps.splice(idx, 0, ev.step)
            else steps.push(ev.step)
            next.steps = steps
          }
          if (ev.phase === 'running' || ev.phase === 'unknown') next.runningSince = prev.runningSince || Date.now()
          if (ev.phase === 'unknown') next.ask = ev.ask ? { autoEndAt: ev.autoEndAt } : ev.ask === false ? null : prev.ask
          if (ev.phase === 'running') next.ask = null
          if (ev.phase === 'ended') {
            next.playedSec = ev.playedSec
            next.restored = ev.restored
            next.reopened = ev.reopened
            next.reason = ev.reason
            next.summary = ev.summary
            next.runningSince = null
            next.ask = null
            api.lib.cached().then(setGames)
          }
          if (ev.phase === 'error') next.message = ev.message
          if (ev.phase === 'running') {
            next.process = ev.process
            next.isLauncher = ev.isLauncher
            next.learned = ev.learned || prev.learned
          }
          return next
        })
        if (ev.phase === 'ended' || ev.phase === 'error' || (ev.phase === 'unknown' && ev.ask)) setOverlayOpen(true)
      }),
    []
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return games
      .filter((g) => !g.hidden && matchFilter(g, filter))
      .filter((g) => !q || g.displayName.toLowerCase().includes(q) || g.search.includes(q))
      .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || a.displayName.localeCompare(b.displayName, t.tag))
  }, [games, filter, query, t])
  // 选中的类别没有游戏了（类别被改掉或清空）→ 回到“全部”
  useEffect(() => {
    if (filter !== 'all' && !games.some((g) => !g.hidden && matchFilter(g, filter))) setFilter('all')
  }, [games, filter])

  const selected = visible.find((g) => g.id === selId) || visible[0] || null

  // 下次启动一开始就要知道要不要播启动动画（设置是异步读的）
  useEffect(() => {
    if (settings) rememberSplash(settings.splash)
  }, [settings?.splash])

  // 新手教程：欢迎页之后第一次回到游戏库时出现一次（设置里可以再看）；有别的窗口开着时先不出现
  const tourOpen =
    !splash &&
    !!settings &&
    settings.welcomeSeen &&
    (tourAgain || !settings.tutorialDone) &&
    view === 'home' &&
    !overlayOpen &&
    !menuFor &&
    !picker &&
    !addOpen &&
    !folderScan

  // 鼠标滚轮上下滚 → 游戏列左右移动（这一列没有滚动条，游戏多时鼠标也要能翻到后面）
  const wheelRow = (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
    e.currentTarget.scrollLeft += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY
  }
  const selIndex = selected ? visible.indexOf(selected) : -1
  const sessionActive = launch.phase && !['ended', 'error'].includes(launch.phase)
  const launchGame = games.find((g) => g.id === launchGameId)

  useEffect(() => {
    if (selected) tileRefs.current[selected.id]?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [selected?.id])

  // ---------- 动作 ----------
  const move = useCallback(
    (d) => {
      if (!visible.length) return
      const i = Math.min(visible.length - 1, Math.max(0, (selIndex < 0 ? 0 : selIndex) + d))
      setSelId(visible[i].id)
    },
    [visible, selIndex]
  )

  const start = useCallback(
    async (g) => {
      if (!g) return
      if (sessionActive) {
        setOverlayOpen(true)
        return
      }
      setLaunchGameId(g.id)
      setLaunch({ phase: 'optimizing', steps: [] })
      setOverlayOpen(true)
      try {
        const r = await api.launch.start(g.id)
        if (r && r.ok === false) setLaunch((p) => ({ ...p, phase: 'error', message: r.message }))
      } catch (e) {
        setLaunch((p) => ({ ...p, phase: 'error', message: String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }))
      }
    },
    [sessionActive]
  )

  // ---------- 键盘 ----------
  useEffect(() => {
    const h = (e) => {
      if (view !== 'home' || menuFor || picker || addOpen || folderScan || tourOpen) return
      if (e.target.tagName === 'INPUT') {
        if (e.key === 'Escape') {
          setQuery('')
          setShowSearch(false)
        }
        return
      }
      if (overlayOpen) {
        if (e.key === 'Escape') setOverlayOpen(false)
        return
      }
      if (e.key === 'ArrowRight') move(1)
      else if (e.key === 'ArrowLeft') move(-1)
      else if (e.key === 'Enter') start(selected)
      else if (e.key === 'Home') visible[0] && setSelId(visible[0].id)
      else if (e.key === 'End') visible.length && setSelId(visible[visible.length - 1].id)
      else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 这个键已经作为搜索的第一个字；不拦下的话，搜索框获得焦点后会再输入一次（"zen" 变成 "zzen"）
        e.preventDefault()
        setShowSearch(true)
        setQuery(e.key)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [view, menuFor, picker, addOpen, folderScan, overlayOpen, tourOpen, move, start, selected, visible])

  // ---------- 手柄：任何一个已连接的标准手柄都可以操作 ----------
  const padRef = useRef({ move, start, selected, view, overlayOpen })
  padRef.current = { move, start, selected, view, overlayOpen }
  useEffect(() => {
    let raf
    let last = 0
    let prevBtns = []
    const loop = (time) => {
      // LB-30：只读标准布局的手柄（Xbox / PlayStation 等）。方向盘、飞行摇杆、踏板的轴常停在 -1，
      // 按键编号也不一样，读它们会让游戏库一直往左滚
      const pads = [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected !== false && p.mapping === 'standard')
      if (pads.length) {
        // 合并所有手柄：任意一个按下就算按下；摇杆取偏得最多的那个
        const n = Math.max(...pads.map((p) => p.buttons.length))
        const b = Array.from({ length: n }, (_, i) => pads.some((p) => p.buttons[i]?.pressed))
        const ax = pads.map((p) => p.axes[0] || 0).reduce((a, v) => (Math.abs(v) > Math.abs(a) ? v : a), 0)
        const pressed = (i) => b[i] && !prevBtns[i]
        const r = padRef.current
        if (time - last > 170) {
          if (b[15] || ax > 0.6) {
            r.view === 'home' && !r.overlayOpen && r.move(1)
            last = time
          } else if (b[14] || ax < -0.6) {
            r.view === 'home' && !r.overlayOpen && r.move(-1)
            last = time
          }
        }
        if (pressed(0)) {
          if (r.overlayOpen) setOverlayOpen(false)
          else if (r.view === 'home') r.start(r.selected)
        }
        if (pressed(1)) {
          if (r.overlayOpen) setOverlayOpen(false)
          else setView('home')
        }
        if (pressed(9)) setView((v) => (v === 'home' ? 'settings' : 'home'))
        prevBtns = b
      } else prevBtns = []
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // ---------- 渲染 ----------
  const optOn = settings?.optimize
  return (
    <I18nProvider pref={settings?.language}>
      <div className="app">
        <Backdrop game={view === 'home' ? selected : null} />

        <header className="topbar">
          <div className="brand">
            <LevloMark size={22} /> LEVLO <span className="brand-sub">BOOST</span>
          </div>
          <nav className="tabs">
            <button className={view === 'home' ? 'active' : ''} aria-current={view === 'home' ? 'page' : undefined} onClick={() => setView('home')}>
              {t('nav.library')}
            </button>
            <button
              data-tour="settings"
              className={view === 'settings' ? 'active' : ''}
              aria-current={view === 'settings' ? 'page' : undefined}
              onClick={() => setView('settings')}
            >
              {t('nav.settings')}
            </button>
          </nav>
          <div className="drag-fill" />
          <div className="top-actions">
            {sessionActive && launchGame && (
              <button className="session-pill" onClick={() => setOverlayOpen(true)}>
                <span className="live-dot" /> {launchGame.displayName}
              </button>
            )}
            {showSearch ? (
              <input
                className="search"
                autoFocus
                placeholder={t('search.placeholder')}
                aria-label={t('search.placeholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => !query && setShowSearch(false)}
              />
            ) : (
              <button
                data-tour="search"
                className="icon-btn"
                title={t('search.title')}
                aria-label={t('search.title')}
                onClick={() => {
                  setView('home')
                  setShowSearch(true)
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
              </button>
            )}
            <button
              className={`icon-btn ${scanning ? 'spinning' : ''}`}
              title={t('action.rescan')}
              aria-label={t('action.rescan')}
              aria-busy={scanning}
              onClick={rescan}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
            </button>
            <div className="add-wrap">
              <button
                className="icon-btn"
                title={t('action.add')}
                aria-label={t('action.add')}
                aria-haspopup="menu"
                aria-expanded={addOpen}
                onClick={() => setAddOpen((v) => !v)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
              {addOpen && (
                <div className="dropdown" role="menu" onMouseLeave={() => setAddOpen(false)}>
                  <button
                    role="menuitem"
                    onClick={async () => {
                      setAddOpen(false)
                      const g = await api.lib.addDialog()
                      if (g) setGames(g)
                    }}
                  >
                    {t('add.exe')}
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAddOpen(false)
                      setPicker(true)
                    }}
                  >
                    {t('add.desktop')}
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAddOpen(false)
                      setFolderScan(true)
                    }}
                  >
                    {t('add.folder')}
                  </button>
                </div>
              )}
            </div>
            <Clock />
          </div>
          <TitleBar />
        </header>

        {view === 'home' && (
          <main className="home">
            <div className="filters-bar">
              <div className="filters" data-tour="filters" role="group" aria-label={t('filter.aria')}>
                {filtersFor(games).map((f) => {
                  const n = games.filter((g) => !g.hidden && matchFilter(g, f.key)).length
                  if (f.key !== 'all' && !n) return null
                  return (
                    <button key={f.key} className={filter === f.key ? 'active' : ''} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                      {f.label(t)} <span>{n}</span>
                    </button>
                  )
                })}
              </div>
              {!showSearch && games.length > 0 && (
                <span className="type-hint" aria-hidden="true">
                  <kbd>A–Z</kbd> {t('search.hint')}
                </span>
              )}
            </div>

            <div className="row-wrap">
              <div className="tile-row" data-tour="library" onWheel={wheelRow}>
                {visible.map((g) => (
                  <Tile
                    key={g.id}
                    game={g}
                    selected={selected?.id === g.id}
                    label={t('tile.aria', { name: g.displayName, source: gameSource(g, t) })}
                    innerRef={(el) => (tileRefs.current[g.id] = el)}
                    onClick={() => setSelId(g.id)}
                    onDoubleClick={() => start(g)}
                  />
                ))}
                {!visible.length && (
                  <div className="empty" role="status">
                    {scanning ? t('empty.scanning') : query ? t('empty.noMatch', { q: query }) : t('empty.none')}
                  </div>
                )}
              </div>
            </div>

            {selected && (
              <section className="detail" key={selected.id} aria-label={selected.displayName}>
                <div className="detail-left">
                  <Art
                    sources={logoSources(selected)}
                    className="game-logo"
                    alt={selected.displayName}
                    fallback={<h1 className="game-title">{selected.displayName}</h1>}
                  />
                  <div className="meta">
                    <span>{gameSource(selected, t)}</span>
                    <span>{t('detail.lastPlayed', { when: fmtLastPlayed(selected.lastPlayed, t) })}</span>
                    <span>{t('detail.playtime', { time: fmtPlaytime(selected.playtimeSec, t) })}</span>
                  </div>
                  <div className="actions">
                    <button className="play-btn" data-tour="play" onClick={() => start(selected)}>
                      {sessionActive && launchGameId === selected.id ? t('detail.viewSession') : t('detail.play')}
                    </button>
                    <button className="more-btn" data-tour="more" onClick={() => setMenuFor(selected.id)} aria-label={t('detail.more')} title={t('detail.more')}>
                      ···
                    </button>
                  </div>
                </div>

                <div className="detail-cards">
                  <div className="info-card">
                    <h4>{t('card.optimize')}</h4>
                    {selected.skipOptimize || !optOn?.enabled ? (
                      <p className="muted">{selected.skipOptimize ? t('card.skip') : t('card.optOff')}</p>
                    ) : (
                      <ul className="opt-chips">
                        {OPT_STEPS.map((o) => {
                          const on = !!(optOn?.[o.key] || (o.also && optOn?.[o.also]))
                          return (
                            <li key={o.key} className={on ? 'on' : 'off'}>
                              <span aria-hidden="true">{on ? '✓' : '–'}</span> {t(`step.${o.step}`)}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                  <div className="info-card">
                    <h4>{t('card.location')}</h4>
                    <p className="path" title={selected.installDir || selected.launch?.uri}>
                      {selected.installDir || selected.launch?.uri || '—'}
                    </p>
                    {selected.installDir && (
                      <button className="link" onClick={() => api.lib.openFolder(selected.id)}>
                        {t('card.openFolder')}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </main>
        )}

        {view === 'settings' && (
          <Settings
            games={games}
            onGamesChange={setGames}
            onRescan={rescan}
            scanning={scanning}
            onTutorial={() => {
              setView('home')
              setTourAgain(true)
            }}
          />
        )}

        {overlayOpen && launchGame && launch.phase && (
          <LaunchOverlay
            game={launchGame}
            state={launch}
            onClose={() => {
              setOverlayOpen(false)
              if (!sessionActive) setLaunch(EMPTY_LAUNCH)
            }}
            onEnd={() => api.launch.end()}
            onKeepPlaying={() => api.launch.keepPlaying()}
            settings={settings}
          />
        )}
        {picker && <DesktopPicker onClose={() => setPicker(false)} onAdded={setGames} />}
        {!splash && settings && !settings.welcomeSeen && (
          <Welcome
            language={settings.language || 'auto'}
            onLanguage={async (language) => setSettings(await api.settings.set({ ...settings, language }))}
            onDone={async () => setSettings(await api.settings.set({ ...settings, welcomeSeen: true }))}
            onSettings={async () => {
              setSettings(await api.settings.set({ ...settings, welcomeSeen: true }))
              setView('settings')
            }}
          />
        )}
        {folderScan && <FolderScan onClose={() => setFolderScan(false)} onAdded={setGames} />}
        {splash && <Splash ready={libReady && !!settings} onDone={() => setSplash(false)} />}
        {tourOpen && (
          <Tour
            hudKey={settings?.hud?.shortcut}
            onDone={async () => {
              setTourAgain(false)
              if (!settings?.tutorialDone) setSettings(await api.settings.set({ ...settings, tutorialDone: true }))
            }}
          />
        )}
        {menuFor && games.find((g) => g.id === menuFor) && (
          <GameMenu game={games.find((g) => g.id === menuFor)} categories={categoriesIn(games)} onClose={() => setMenuFor(null)} onChange={setGames} />
        )}
      </div>
    </I18nProvider>
  )
}

function Backdrop({ game }) {
  if (!game) return <div className="backdrop plain" />
  const hero = heroSources(game)
  const cover = coverSources(game)
  return (
    <div className="backdrop" key={game.id} aria-hidden="true">
      <div className="backdrop-base" style={{ background: gameGradient(game) }} />
      <Art sources={hero} className="backdrop-img" fallback={<Art sources={cover} className="backdrop-img blurred" />} />
      <div className="backdrop-shade" />
    </div>
  )
}
