// 桌面 + 开始菜单快捷方式（.lnk / .url）
import fs from 'fs'
import path from 'path'
import { app, shell } from 'electron'
import { exists, exeBase, normPath } from './util.js'
import { SKIP_APPIDS, SKIP_NAME } from './steam.js'

const GAME_PATH = /steamapps|epic games|hoyoplay|riot games|ubisoft|gog galaxy[\\/]games|ea games|origin games|xboxgames|wuthering|genshin|star ?rail|zenless|tencent|wegame|garena|[\\/]games?[\\/]/i
const NOT_GAME = /unins|uninstall|setup|readme|manual|help|website|support|launcher\.exe$|updater|config|settings|卸载/i
const PLATFORM_EXE = /(steam|epicgameslauncher|hoyoplay|launcher|riotclientservices|ubisoftconnect|galaxyclient|eadesktop|wegame)\.exe$/i

export function shortcutDirs() {
  const appData = process.env.APPDATA || ''
  const programData = process.env.ProgramData || 'C:\\ProgramData'
  const pub = process.env.PUBLIC || 'C:\\Users\\Public'
  return {
    desktop: [app.getPath('desktop'), path.join(pub, 'Desktop')],
    startMenu: [
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    ]
  }
}

function listFiles(dir, depth) {
  const out = []
  function walk(d, lvl) {
    let entries
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const full = path.join(d, e.name)
      if (e.isDirectory() && lvl < depth) walk(full, lvl + 1)
      else if (e.isFile() && /\.(lnk|url)$/i.test(e.name)) out.push(full)
    }
  }
  walk(dir, 0)
  return out
}

/** 解析单个快捷方式 → { name, file, kind:'exe'|'uri', target, args, cwd } */
export function readShortcut(file) {
  const name = path.basename(file).replace(/\.(lnk|url)$/i, '')
  try {
    if (/\.url$/i.test(file)) {
      const m = fs.readFileSync(file, 'utf8').match(/^URL=(.+)$/im)
      if (!m) return null
      const url = m[1].trim()
      if (/^https?:/i.test(url)) return null
      return { name, file, kind: 'uri', target: url }
    }
    const s = shell.readShortcutLink(file)
    if (!s.target || !/\.exe$/i.test(s.target)) return null
    return { name, file, kind: 'exe', target: s.target, args: s.args || '', cwd: s.cwd || path.dirname(s.target) }
  } catch {
    return null
  }
}

/** 把快捷方式转成游戏对象 */
export function shortcutToGame(sc) {
  if (sc.kind === 'uri') {
    const steam = sc.target.match(/^steam:\/\/rungameid\/(\d+)/i)
    if (steam) {
      return {
        id: `steam:${steam[1]}`,
        source: 'steam',
        name: sc.name,
        appId: steam[1],
        exePaths: [],
        processNames: [],
        launch: { type: 'uri', uri: sc.target },
        art: {
          cover: [{ url: `https://cdn.cloudflare.steamstatic.com/steam/apps/${steam[1]}/library_600x900.jpg` }],
          hero: [{ url: `https://cdn.cloudflare.steamstatic.com/steam/apps/${steam[1]}/library_hero.jpg` }],
          logo: [{ url: `https://cdn.cloudflare.steamstatic.com/steam/apps/${steam[1]}/logo.png` }]
        }
      }
    }
    return {
      id: `uri:${sc.target.toLowerCase()}`,
      source: 'shortcut',
      name: sc.name,
      exePaths: [],
      processNames: [],
      launch: { type: 'uri', uri: sc.target },
      art: { cover: [], hero: [], logo: [] }
    }
  }
  return {
    id: `exe:${normPath(sc.target)}`,
    source: 'shortcut',
    name: sc.name,
    installDir: sc.cwd || path.dirname(sc.target),
    exePaths: [sc.target],
    processNames: [exeBase(sc.target)],
    launch: { type: 'exe', path: sc.target, args: sc.args, cwd: sc.cwd },
    iconFrom: sc.file,
    art: { cover: [], hero: [], logo: [] }
  }
}

export function looksLikeGame(sc) {
  if (NOT_GAME.test(sc.name)) return false
  if (sc.kind === 'uri') {
    // Steam 工具（Wallpaper Engine、SteamVR…）不是游戏：和 Steam 扫描用同一份名单
    const steam = sc.target.match(/^steam:\/\/rungameid\/(\d+)/i)
    if (steam && (SKIP_APPIDS.has(steam[1]) || SKIP_NAME.test(sc.name))) return false
    return /^(steam:\/\/rungameid|com\.epicgames\.launcher:\/\/apps)/i.test(sc.target)
  }
  if (PLATFORM_EXE.test(sc.target)) return false
  if (NOT_GAME.test(path.basename(sc.target))) return false
  return GAME_PATH.test(sc.target)
}

/** 自动识别为游戏的快捷方式 */
export async function scanShortcuts() {
  if (process.platform !== 'win32') return []
  const { desktop, startMenu } = shortcutDirs()
  const files = [...desktop.flatMap((d) => listFiles(d, 1)), ...startMenu.flatMap((d) => listFiles(d, 3))]
  const out = []
  for (const f of files) {
    const sc = readShortcut(f)
    if (sc && looksLikeGame(sc)) out.push(shortcutToGame(sc))
  }
  return out
}

/** 桌面上所有快捷方式（给“从桌面添加”挑选用） */
export function listDesktopShortcuts() {
  if (process.platform !== 'win32') return []
  const out = []
  for (const f of shortcutDirs().desktop.flatMap((d) => listFiles(d, 1))) {
    const sc = readShortcut(f)
    if (sc && (sc.kind === 'uri' || exists(sc.target))) out.push({ ...sc, likelyGame: looksLikeGame(sc) })
  }
  return out.sort((a, b) => Number(b.likelyGame) - Number(a.likelyGame) || a.name.localeCompare(b.name))
}
