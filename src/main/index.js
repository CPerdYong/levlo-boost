import {
  app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Tray, Menu, nativeImage, screen, globalShortcut, Notification, clipboard,
  ClipboardItem
} from 'electron'
import path from 'path'
import fs from 'fs'
import { pathToFileURL } from 'url'
import { settingsStore, stateStore, DEFAULT_SETTINGS } from './store.js'
import { scanAll, decorate, cachedGames, addManualFromPath, patchMeta, removeGame, findGame, nameIn, cleanCategory, allowedImagePaths } from './library.js'
import { listDesktopShortcuts } from './scanners/shortcuts.js'
import { normPath, findExesDetailed, exeBase } from './scanners/util.js'
import { findGameExes } from './exefinder.js'
import { startSession, endSession, getSession, keepPlaying, recoverStaleSession } from './session.js'
import { topProcesses, isProtected, listGpuEntries, undoGpuPreference } from './optimizer.js'
import { resolveLang, translate, translateMsg } from '../shared/i18n.js'
import { isAdmin, isWin, inStore, ps, psValue } from './sys.js'
import { metrics } from './metrics.js'
import { DEFAULT_HUD_KEY, checkHotkey, isValidHotkey } from '../shared/hotkey.js'
import { graphicsInfo, dlssTips, withLaunchOptions, withMonitor, cleanLaunchArgs } from './graphics.js'
import { listDisplays, cleanScreen, findDisplay, unityMonitor, placeWindow } from './screens.js'
import { autoCategorize } from './autocat.js'
import { scanSpecs, cachedSpecs, recommend, tune, releaseChanged, checks, onBatteryNow, displayNow } from './specs.js'

// Microsoft Store 版用自己的数据文件夹：MSIX 会把包写进 AppData 的新文件放到包的私有位置，
// 和 GitHub 安装版共用一个文件夹会变成一半真文件、一半私有副本。第一次打开时从安装版复制游戏库和设置（见 migrateOldData）。
if (inStore) app.setPath('userData', path.join(app.getPath('appData'), 'Levlo Boost Store'))

// 只允许运行一个 Levlo Boost：第二个实例立即退出（app.exit 不会再往下执行任何初始化，也不会多出一个托盘图标）
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.exit(0)

protocol.registerSchemesAsPrivileged([
  { scheme: 'levlo', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

// 从旧名字 Levlo Play / FlowPlay 升级：第一次打开时把游戏库和设置搬过来（先找最新的）。
// Store 版还会先从 GitHub 安装版（Levlo Boost）复制。
const OLD_DATA = ['Levlo Play', 'levlo-play', 'FlowPlay', 'flowplay']
function migrateOldData() {
  try {
    const dest = app.getPath('userData')
    for (const old of inStore ? ['Levlo Boost', ...OLD_DATA] : OLD_DATA) {
      const src = path.join(app.getPath('appData'), old)
      if (!fs.existsSync(src) || path.resolve(src) === path.resolve(dest)) continue
      fs.mkdirSync(dest, { recursive: true })
      for (const f of ['settings.json', 'library.json']) {
        const a = path.join(src, f), b = path.join(dest, f)
        if (fs.existsSync(a) && !fs.existsSync(b)) fs.copyFileSync(a, b)
      }
    }
  } catch {}
}
if (gotLock) migrateOldData()

let win = null
let hud = null
let tray = null
let quitting = false
let trayNoticeShown = false

// ---------- 语言 ----------
const lang = () => resolveLang(settingsStore.get().language, app.getLocale())
const t = (k, p) => translate(lang(), k, p)
const tm = (m) => translateMsg(lang(), m)

function notify(title, body, onClick) {
  try {
    if (!Notification.isSupported()) return
    const ic = iconPath()
    const n = new Notification({ title, body, icon: ic ? nativeImage.createFromPath(ic) : undefined })
    n.on('click', () => {
      showWindow()
      onClick?.()
    })
    n.show()
  } catch {}
}

// ---------- 游戏内小窗快捷键：可以改，也可以关掉（只在游戏会话进行中注册） ----------
// 规则见 shared/hotkey.js（LB-28）：必须有 Ctrl 或 Alt；字母 / 数字要两个修饰键；Alt+F4 等保留组合不行
const validKey = isValidHotkey
let registeredKey = null

function hudKey(st = settingsStore.get()) {
  const k = st.hud?.shortcut
  if (k === '' || k === null) return ''
  return validKey(k) ? k : DEFAULT_HUD_KEY
}
/** 显示给用户看的样子：CommandOrControl+Shift+H → Ctrl+Shift+H */
const keyLabel = (k) => (k || '').replace('CommandOrControl', 'Ctrl').replace('Control', 'Ctrl')

function registerHudKey() {
  const k = hudKey()
  if (registeredKey === k) return true
  unregisterHudKey()
  if (!k) return true
  try {
    if (globalShortcut.register(k, () => toggleHud())) {
      registeredKey = k
      return true
    }
  } catch {}
  return false
}
function unregisterHudKey() {
  if (!registeredKey) return
  try {
    globalShortcut.unregister(registeredKey)
  } catch {}
  registeredKey = null
}

if (gotLock) app.on('second-instance', () => showWindow())

function resPath(name) {
  const candidates = [path.join(process.resourcesPath || '', name), path.join(app.getAppPath(), 'resources', name)]
  return candidates.find((p) => fs.existsSync(p))
}
const iconPath = () => resPath('icon.png')

function showWindow() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** 在后台给游戏自动分类（不挡界面）；有变化再把新列表发给窗口 */
function runAutoCategory(games) {
  if (settingsStore.get().autoCategory === false) return
  autoCategorize(games, { fetcher: (url, opts) => net.fetch(url, opts) })
    .then((changed) => changed && send('lib:changed', decorate(cachedGames())))
    .catch(() => {})
}

function loadRenderer(w, hash) {
  if (process.env.ELECTRON_RENDERER_URL) w.loadURL(process.env.ELECTRON_RENDERER_URL + (hash ? `#${hash}` : ''))
  else w.loadFile(path.join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

function lockDown(w) {
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL
    if (!(dev && url.startsWith(dev))) e.preventDefault()
  })
}

// ---------- 游戏内小窗（HUD）：置顶、透明、鼠标可穿透，只显示数字 ----------
const HUD_SIZE = { width: 252, height: 196 }

function positionHud() {
  if (!hud || hud.isDestroyed()) return
  const pos = settingsStore.get().hud?.position || 'top-right'
  const { workArea } = screen.getPrimaryDisplay()
  const m = 14
  const x = pos.endsWith('left') ? workArea.x + m : workArea.x + workArea.width - HUD_SIZE.width - m
  const y = pos.startsWith('top') ? workArea.y + m : workArea.y + workArea.height - HUD_SIZE.height - m
  hud.setBounds({ x, y, ...HUD_SIZE })
}

function showHud() {
  const st = settingsStore.get()
  if (!st.hud?.enabled || st.metrics?.enabled === false || !metrics.running) return
  if (!hud || hud.isDestroyed()) {
    hud = new BrowserWindow({
      ...HUD_SIZE,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    })
    hud.setAlwaysOnTop(true, 'screen-saver')
    hud.setIgnoreMouseEvents(true)
    lockDown(hud)
    loadRenderer(hud, 'hud')
    hud.once('ready-to-show', () => hud && !hud.isDestroyed() && hud.showInactive())
    hud.on('closed', () => (hud = null))
  } else if (!hud.isVisible()) hud.showInactive()
  positionHud()
}

function hideHud() {
  if (hud && !hud.isDestroyed()) hud.close()
  hud = null
}

function toggleHud() {
  const s = settingsStore.get()
  const enabled = !s.hud?.enabled
  settingsStore.set({ ...s, hud: { ...s.hud, enabled } })
  if (enabled && getSession()) showHud()
  else hideHud()
  send('hud:state', { enabled })
  return enabled
}

metrics.on((sample) => {
  send('metrics:sample', sample)
  if (hud && !hud.isDestroyed()) hud.webContents.send('metrics:sample', sample)
})

function createWindow() {
  const ic = iconPath()
  win = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1000,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#05070c',
    icon: ic,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })
  win.on('close', (e) => {
    if (quitting) return
    const st = settingsStore.get()
    const session = getSession()
    // 设置为“留在托盘”：每次都一样，关窗口 = 隐藏到托盘
    if (st.closeAction === 'tray') {
      e.preventDefault()
      win.hide()
      trayNotice(!!session)
      return
    }
    // 设置为“退出”，但游戏还在进行：先问（游戏结束时还要恢复设置）
    if (session) {
      e.preventDefault()
      dialog
        .showMessageBox(win, {
          type: 'question',
          buttons: [t('dlg.keepTray'), t('dlg.endQuit'), t('dlg.cancel')],
          defaultId: 0,
          cancelId: 2,
          noLink: true,
          title: 'Levlo Boost',
          message: t('dlg.closeTitle'),
          detail: t('dlg.closeDetail')
        })
        .then(async ({ response }) => {
          if (response === 0) {
            win.hide()
            trayNotice(true)
          } else if (response === 1) {
            await endSession()
            quitting = true
            app.quit()
          }
        })
    }
  })
  win.on('maximize', () => send('win:state', { maximized: true }))
  win.on('unmaximize', () => send('win:state', { maximized: false }))
  // 只允许用浏览器打开 https 链接；界面本身不允许跳转到任何外部页面
  lockDown(win)
  loadRenderer(win)
}

/** 第一次关到托盘时告诉用户程序还在（游戏进行中则说明为什么留着） */
function trayNotice(gameRunning) {
  if (trayNoticeShown) return
  trayNoticeShown = true
  const st = stateStore.get()
  if (!gameRunning && st.trayHintShown) return
  if (!gameRunning) stateStore.update((d) => (d.trayHintShown = true))
  notify(t('note.tray.title'), t(gameRunning ? 'note.trayGame.body' : 'note.tray.body'))
}

function buildTrayMenu() {
  if (!tray) return
  const k = hudKey()
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('tray.open'), click: showWindow },
      { label: k ? t('tray.hud', { key: keyLabel(k) }) : t('tray.hudNoKey'), click: () => toggleHud() },
      { label: t('tray.end'), click: () => endSession() },
      { type: 'separator' },
      {
        label: t('tray.quit'),
        click: async () => {
          await endSession()
          quitting = true
          app.quit()
        }
      }
    ])
  )
}

function createTray() {
  const ic = resPath('tray.png') || iconPath()
  const img = ic ? nativeImage.createFromPath(ic).resize({ width: 16, height: 16, quality: 'best' }) : nativeImage.createEmpty()
  tray = new Tray(img)
  tray.setToolTip('Levlo Boost')
  buildTrayMenu()
  tray.on('click', showWindow)
}

// ---------- 本地图片协议：levlo://img/?p=<路径> ----------
function registerImageProtocol() {
  protocol.handle('levlo', (req) => {
    const u = new URL(req.url)
    const p = u.searchParams.get('p') || ''
    // 只开游戏库里的封面图（Steam 的封面、你自己选的封面 / 背景），不是任何图片都能开
    if (!/\.(png|jpe?g|webp|gif|bmp|ico)$/i.test(p) || !allowedImagePaths().has(normPath(p)) || !fs.existsSync(p)) {
      return new Response('not found', { status: 404 })
    }
    return net.fetch(pathToFileURL(p).toString())
  })
}

// ---------- 设置 ----------
/** 给界面看的设置：旧版本存下的、现在不允许的快捷键（如 Shift+H、F9）显示成实际会用的默认键 */
function cleanSettings(s) {
  const k = s.hud?.shortcut
  if (k !== '' && k != null && !validKey(k)) return { ...s, hud: { ...s.hud, shortcut: DEFAULT_HUD_KEY } }
  return s
}

/** 设置存好以后：小窗、快捷键、托盘菜单跟着变，并通知所有窗口 */
function applySettings(saved) {
  if (!saved.hud?.enabled) hideHud()
  else if (getSession()?.phase === 'running' || getSession()?.phase === 'unknown') showHud()
  positionHud()
  // 快捷键改了：游戏进行中立即换成新的
  if (getSession() && registeredKey !== hudKey(saved)) registerHudKey()
  buildTrayMenu()
  const view = cleanSettings(saved)
  for (const w of [win, hud]) if (w && !w.isDestroyed()) w.webContents.send('settings:changed', view)
  return view
}

// ---------- 这台电脑：配置、推荐设置、问题提示（LB-32 / LB-33） ----------
/**
 * 扫描电脑；第一次扫描，或者硬件变了（换了显卡、加了内存）→ 按配置调整 Levlo 自己管理的那几项设置。
 * 老用户（看过欢迎页）会收到一条通知，说明改了什么。
 */
async function refreshSpecs() {
  const sp = await scanSpecs().catch(() => null)
  if (!sp) return cachedSpecs()
  const st = settingsStore.get()
  if (!st.tuning?.applied || st.tuning.fingerprint !== sp.fingerprint) {
    const { settings, changed } = tune(st, DEFAULT_SETTINGS, sp)
    applySettings(settingsStore.set(settings))
    if (changed.length && st.welcomeSeen) {
      const list = changed
        .map((c) => t('tuned.item', { name: t(`opt.row.${c.key}`), state: t(c.on ? 'tuned.on' : 'tuned.off') }))
        .join(t('list.sep'))
      notify(t('note.tuned.title'), t('note.tuned.body', { list }))
    }
  }
  return sp
}

/** NVIDIA app（选择 DLSS 版本和模式的地方）；没装就返回 null */
function nvidiaAppPath() {
  if (!isWin) return null
  const p = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVIDIA app', 'CEF', 'NVIDIA app.exe')
  return fs.existsSync(p) ? p : null
}

function specsView(sp) {
  const games = decorate(cachedGames()).filter((g) => !g.hidden)
  const display = displayNow()
  const battery = onBatteryNow()
  return {
    supported: isWin,
    specs: sp || null,
    rec: recommend(sp),
    tuning: settingsStore.get().tuning || null,
    display,
    battery,
    checks: checks(sp, { battery, display, games })
  }
}

// ---------- IPC ----------
const iconCache = new Map()

function registerIpc() {
  ipcMain.handle('win:minimize', () => win.minimize())
  ipcMain.handle('win:maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()))
  ipcMain.handle('win:close', () => win.close())

  ipcMain.handle('lib:cached', () => decorate(cachedGames()))
  ipcMain.handle('lib:scan', async () => {
    const games = decorate(await scanAll(settingsStore.get().sources))
    runAutoCategory(games)
    return games
  })
  ipcMain.handle('lib:patch', (_e, id, patch) => {
    const allowed = ['name', 'coverPath', 'heroPath', 'hidden', 'skipOptimize', 'mainExe', 'learnedNames', 'learnedExes', 'dx12', 'launchArgs', 'category', 'screen']
    if (patch?.mainExe && !/\.exe$/i.test(patch.mainExe)) delete patch.mainExe
    if (patch && 'dx12' in patch) patch.dx12 = !!patch.dx12
    if (patch && 'launchArgs' in patch) patch.launchArgs = cleanLaunchArgs(patch.launchArgs)
    if (patch && 'category' in patch) patch.category = cleanCategory(patch.category)
    if (patch && 'screen' in patch) patch.screen = cleanScreen(patch.screen)
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => allowed.includes(k)))
    patchMeta(id, clean)
    return decorate(cachedGames())
  })
  /** 游戏的“图形”部分：有没有 DLSS、显卡支持什么、DirectX 12 / 启动参数 */
  ipcMain.handle('lib:graphics', async (_e, id) => {
    const g = decorate(cachedGames()).find((x) => x.id === id)
    if (!g) return null
    const info = await graphicsInfo(g, { specs: cachedSpecs(), optimize: settingsStore.get().optimize })
    return { ...info, nvidiaApp: !!nvidiaAppPath() }
  })
  ipcMain.handle('lib:remove', (_e, id) => {
    removeGame(id)
    return decorate(cachedGames())
  })
  ipcMain.handle('lib:addDialog', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: t('dlg.addGame'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: t('dlg.addGameFilter'), extensions: ['exe', 'lnk', 'url'] }]
    })
    if (r.canceled) return null
    r.filePaths.forEach(addManualFromPath)
    return decorate(cachedGames())
  })
  ipcMain.handle('lib:addPaths', (_e, files) => {
    ;(files || []).forEach(addManualFromPath)
    return decorate(cachedGames())
  })
  ipcMain.handle('lib:desktopShortcuts', () => {
    const have = new Set(cachedGames().map((g) => g.id))
    return listDesktopShortcuts().map((s) => ({
      ...s,
      added: s.kind === 'exe' ? have.has(`exe:${normPath(s.target)}`) : false
    }))
  })
  ipcMain.handle('lib:pickImage', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: t('dlg.pickImage'),
      properties: ['openFile'],
      filters: [{ name: t('dlg.images'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('lib:findExes', async (_e, id) => {
    const g = decorate(cachedGames()).find((x) => x.id === id)
    return g ? findGameExes(g) : { dirs: [], files: [], running: [] }
  })
  ipcMain.handle('lib:scanFolder', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: t('dlg.scanFolder'),
      properties: ['openDirectory']
    })
    if (r.canceled) return null
    const root = r.filePaths[0]
    const have = new Set(cachedGames().flatMap((g) => (g.exePaths || []).map(normPath)))
    const LAUNCHERISH = /launcher|uninst|setup|crash|helper|update/i
    const subs = [root]
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory()) subs.push(path.join(root, e.name))
    } catch {}
    const out = []
    for (const dir of subs) {
      const depth = dir === root ? 0 : 4
      const exes = await findExesDetailed(dir, depth, 10, { minSize: 5 * 1024 * 1024, maxDirs: 800 })
      const best = exes.find((f) => !LAUNCHERISH.test(exeBase(f.path))) || exes[0]
      if (!best) continue
      if (dir === root && subs.length > 1) continue
      out.push({
        name: dir === root ? exeBase(best.path) : path.basename(dir),
        path: best.path,
        mb: Math.round(best.size / 1048576),
        added: have.has(normPath(best.path))
      })
    }
    return { root, items: out }
  })
  ipcMain.handle('lib:pickExe', async (_e, id) => {
    const g = id ? findGame(id) : null
    const start = g?.installDir || (g?.exePaths?.[0] && path.dirname(g.exePaths[0])) || (g?.launch?.path && path.dirname(g.launch.path))
    const r = await dialog.showOpenDialog(win, {
      defaultPath: start && fs.existsSync(start) ? start : undefined,
      title: t('dlg.pickExe'),
      properties: ['openFile'],
      filters: [{ name: t('dlg.programs'), extensions: ['exe'] }]
    })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('lib:openFolder', (_e, id) => {
    const g = findGame(id)
    const dir = g?.installDir || (g?.exePaths?.[0] && path.dirname(g.exePaths[0]))
    if (dir) shell.openPath(dir)
  })
  ipcMain.handle('game:icon', async (_e, id) => {
    if (iconCache.has(id)) return iconCache.get(id)
    const g = findGame(id)
    const src = g?.exePaths?.[0] || g?.iconFrom
    let url = null
    if (src && fs.existsSync(src)) {
      try {
        url = (await app.getFileIcon(src, { size: 'large' })).toDataURL()
      } catch {}
    }
    iconCache.set(id, url)
    return url
  })

  ipcMain.handle('settings:get', () => cleanSettings(settingsStore.get()))
  ipcMain.handle('settings:set', (_e, next) => {
    if (next?.killList) next.killList = next.killList.filter((k) => k?.name && !isProtected(k.name))
    if (next?.hud && next.hud.shortcut !== '' && !validKey(next.hud.shortcut)) next.hud.shortcut = DEFAULT_HUD_KEY
    if (next && !['auto', 'en', 'zh', 'ms'].includes(next.language)) next.language = 'auto'
    // 用户自己拨过的开关，Levlo 以后不再按电脑配置去改它（LB-32）
    const before = settingsStore.get()
    const saved = settingsStore.set(releaseChanged(before, next))
    // 自动分类刚打开 → 马上分一次；打开或关掉都要刷新游戏列表
    if (before.autoCategory !== saved.autoCategory) {
      send('lib:changed', decorate(cachedGames()))
      if (saved.autoCategory) runAutoCategory(decorate(cachedGames()))
    }
    return applySettings(saved)
  })
  ipcMain.handle('hud:toggle', () => toggleHud())
  /** 检查快捷键能不能用：规则（LB-28）+ 有没有被别的软件注册成全局快捷键（LB-29：只能查到全局快捷键） */
  ipcMain.handle('hud:testKey', (_e, k) => {
    if (k === '') return { valid: true, free: true }
    const c = checkHotkey(k)
    if (!c.ok) return { valid: false, free: false, reason: c.reason }
    if (k === registeredKey) return { valid: true, free: true }
    let free = false
    try {
      free = globalShortcut.register(k, () => {})
      if (free) globalShortcut.unregister(k)
    } catch {}
    return { valid: true, free }
  })

  // ---------- 这台电脑（LB-32 / LB-33） ----------
  ipcMain.handle('specs:get', async () => specsView(cachedSpecs() || (await refreshSpecs())))
  ipcMain.handle('specs:scan', async () => specsView(await refreshSpecs()))
  ipcMain.handle('specs:apply', async () => {
    const sp = cachedSpecs() || (await refreshSpecs())
    if (!sp) return { changed: 0, view: specsView(null) }
    const { settings, changed } = tune(settingsStore.get(), DEFAULT_SETTINGS, sp, { all: true })
    applySettings(settingsStore.set(settings))
    return { changed: changed.length, view: specsView(sp) }
  })
  ipcMain.handle('sys:openDisplaySettings', () => (isWin ? shell.openExternal('ms-settings:display-advanced') : null))
  ipcMain.handle('sys:displays', () => listDisplays())
  ipcMain.handle('sys:openGraphicsSettings', () => (isWin ? shell.openExternal('ms-settings:display-advancedgraphics') : null))
  ipcMain.handle('sys:openNvidiaApp', async () => {
    const p = nvidiaAppPath()
    return p ? !(await shell.openPath(p)) : false
  })
  ipcMain.handle('metrics:last', () => metrics.last || null)

  // ---------- 撤销显卡设置 ----------
  const libraryExes = () => decorate(cachedGames()).flatMap((g) => g.exePaths || [])
  ipcMain.handle('gpu:list', async () => (await listGpuEntries(libraryExes())).length)
  ipcMain.handle('gpu:undo', async () => undoGpuPreference(await listGpuEntries(libraryExes())))

  // ---------- 分享本次概况的图片 ----------
  const pngFromDataUrl = (url) =>
    typeof url === 'string' && url.startsWith('data:image/png;base64,') ? nativeImage.createFromDataURL(url) : null
  ipcMain.handle('share:copyImage', async (_e, url) => {
    const img = pngFromDataUrl(url)
    if (!img || img.isEmpty()) return false
    try {
      // Electron 44 起没有 clipboard.writeImage 了：改用 clipboard.write + ClipboardItem（异步）
      if (typeof ClipboardItem === 'function') {
        const png = new Uint8Array(img.toPNG())
        await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })])
      } else {
        clipboard.writeImage(img)
      }
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('share:saveImage', async (_e, url, name) => {
    const img = pngFromDataUrl(url)
    if (!img || img.isEmpty()) return false
    const safe = String(name || 'Levlo Boost').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Levlo Boost'
    const r = await dialog.showSaveDialog(win, {
      title: t('dlg.saveImage'),
      defaultPath: path.join(app.getPath('pictures'), `${safe}.png`),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (r.canceled || !r.filePath) return false
    fs.writeFileSync(r.filePath, img.toPNG())
    return true
  })

  ipcMain.handle('sys:info', async () => ({
    platform: process.platform,
    isWindows: isWin,
    admin: await isAdmin(),
    packaged: app.isPackaged,
    store: inStore,
    version: app.getVersion(),
    locale: app.getLocale()
  }))
  ipcMain.handle('sys:topProcesses', () => topProcesses())
  ipcMain.handle('sys:relaunchAdmin', async () => {
    // Store 版（MSIX）不能自己以管理员身份重新启动，一直用普通权限运行
    if (!isWin || !app.isPackaged || inStore) return false
    // 便携版：process.execPath 是解压到临时文件夹的副本，原程序退出时会被删掉 → 要重新启动便携版本身
    const target = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
    const r = await ps(`try { Start-Process -FilePath ${psValue(target)} -Verb RunAs -ErrorAction Stop; 'ok' } catch { 'no' }`)
    if (/ok/.test(r.stdout)) {
      quitting = true
      app.quit()
      return true
    }
    return false
  })

  ipcMain.handle('launch:start', async (_e, id) => {
    const g = decorate(cachedGames()).find((x) => x.id === id)
    if (!g) return { ok: false, message: { k: 'err.notFound' } }
    const settings = settingsStore.get()
    const gameName = nameIn(g, lang())
    let unknownNoticed = false
    // 开始前的提示（LB-33）：笔记本没插电、屏幕刷新率没开满、游戏装在机械硬盘上。只提示，不改任何东西
    const tips = checks(cachedSpecs(), { battery: onBatteryNow(), display: displayNow(), game: g })
    // DLSS：游戏会跑在核显上、或者 ZZZ 这类要 DirectX 12 才有 DLSS 的游戏没开 DirectX 12
    try {
      tips.push(...dlssTips(g, await graphicsInfo(g, { specs: cachedSpecs(), optimize: settings.optimize })))
    } catch {}
    // 在哪个屏幕玩：接了多个屏幕、这个游戏选过屏幕时才管
    const displays = listDisplays()
    const target = g.screen && displays.length > 1 ? findDisplay(g.screen, displays) : null
    if (g.screen && displays.length > 1 && !target) tips.push({ id: 'screenMissing', k: 'tip.screenMissing' })
    if (tips.length) send('launch:event', { gameId: id, phase: 'optimizing', tips })
    // 用户为这个游戏选的 DirectX 12 / 启动参数（只对 Levlo 自己启动的程序有效）
    let toLaunch = await withLaunchOptions(g).catch(() => g)
    if (target) toLaunch = await withMonitor(toLaunch, unityMonitor(target, displays)).catch(() => toLaunch)
    let placing = false
    const onEvent = (ev) => {
      // 实时性能数据：启动时先看整机，检测到游戏进程后再加上游戏本身的占用
      if (ev.phase === 'launching' && settings.metrics?.enabled !== false) metrics.start([])
      if (ev.phase === 'running' && ev.process) metrics.setTarget([ev.process])
      // 游戏开起来后，窗口不在选的屏幕上就移过去（在后台做，不挡别的）
      if (ev.phase === 'running' && target && !placing) {
        placing = true
        placeWindow(g.processNames, target).catch(() => {})
      }
      if (ev.phase === 'running' || ev.phase === 'unknown') {
        showHud()
        registerHudKey()
      }
      // 检测不到游戏：通知一次；到时间问“还在玩吗？”
      if (ev.phase === 'unknown' && !ev.ask && ev.ask !== false && !unknownNoticed) {
        unknownNoticed = true
        notify(t('note.unknown.title', { game: gameName }), t('note.unknown.body'))
      }
      if (ev.phase === 'unknown' && ev.ask) {
        notify(t('note.ask.title', { game: gameName }), t('note.ask.body'))
        try {
          win?.flashFrame(true)
        } catch {}
      }
      if (ev.phase === 'ended' || ev.phase === 'error') {
        const summary = metrics.stop()
        if (summary) ev = { ...ev, summary }
        hideHud()
        unregisterHudKey()
      }
      send('launch:event', { gameId: id, ...ev })
      if (ev.phase === 'running' && settings.minimizeOnLaunch) win?.minimize()
      if (ev.phase === 'ended') {
        if (settings.minimizeOnLaunch) showWindow()
      }
    }
    startSession(toLaunch, settings, onEvent).catch((err) =>
      onEvent({ phase: 'error', message: err.code ? { k: err.code } : String(err.message || err) })
    )
    return { ok: true }
  })
  ipcMain.handle('launch:end', () => endSession())
  ipcMain.handle('launch:keepPlaying', () => {
    try {
      win?.flashFrame(false)
    } catch {}
    return keepPlaying()
  })
  ipcMain.handle('launch:session', () => getSession())
}

if (gotLock) {
  app.whenReady().then(() => {
    if (isWin) app.setAppUserModelId('com.cperdyong.levloboost')
    registerImageProtocol()
    registerIpc()
    createWindow()
    createTray()
    // 上次没有正常结束会话（程序被关掉 / 崩溃 / 电脑重启）→ 恢复电源计划等
    recoverStaleSession(settingsStore.get())
      .then((r) => {
        if (!r) return
        const key = r.restored && r.reopened ? 'note.recovered.both' : r.restored ? 'note.recovered.power' : 'note.recovered.apps'
        notify(t('note.recovered.title'), t(key, { n: r.reopened }))
      })
      .catch(() => {})
    // 扫描这台电脑（几秒钟，后台进行；不跟游戏库扫描抢在同一刻）
    setTimeout(() => refreshSpecs().catch(() => {}), 4000)
  })

  app.on('before-quit', () => {
    quitting = true
    metrics.stop()
    hideHud()
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())

  app.on('window-all-closed', () => {
    if (!getSession()) app.quit()
  })
}
