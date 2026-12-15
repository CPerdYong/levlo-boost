import fs from 'fs'
import path from 'path'
import { parseVdf, getCI, exists, isDir, findExes, exeBase } from './util.js'
import { ps, isWin } from '../sys.js'

export const SKIP_APPIDS = new Set(['228980', '1070560', '1391110', '1628350', '1493710', '1826330', '250820', '431960'])
export const SKIP_NAME = /wallpaper engine|redistributable|steamworks|proton|steam linux runtime|steamvr|soundtrack|dedicated server|sdk$/i

const CDN = [
  (id, f) => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/${f}`,
  (id, f) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/${f}`
]

export async function getSteamPath() {
  if (isWin) {
    const r = await ps("(Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath")
    const p = r.stdout.trim().replace(/\//g, '\\')
    if (p && isDir(p)) return p
  }
  for (const p of ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam', 'D:\\Steam']) {
    if (isDir(p)) return p
  }
  return null
}

/** 本地 Steam 图片缓存（新旧两种目录结构都找） */
function localArt(steamPath, appid, file) {
  const base = path.join(steamPath, 'appcache', 'librarycache')
  const old = path.join(base, `${appid}_${file}`)
  if (exists(old)) return old
  const dir = path.join(base, String(appid))
  const direct = path.join(dir, file)
  if (exists(direct)) return direct
  if (isDir(dir)) {
    try {
      for (const sub of fs.readdirSync(dir)) {
        const p = path.join(dir, sub, file)
        if (exists(p)) return p
      }
    } catch {}
  }
  return null
}

function art(steamPath, appid, file) {
  const out = []
  const local = localArt(steamPath, appid, file)
  if (local) out.push({ local })
  for (const f of CDN) out.push({ url: f(appid, file) })
  return out
}

export async function scanSteam(opts = {}) {
  const steamPath = opts.steamPath || (await getSteamPath())
  if (!steamPath) return []

  const libs = new Set([steamPath])
  try {
    const vdf = parseVdf(fs.readFileSync(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'), 'utf8'))
    const root = getCI(vdf, 'libraryfolders') || {}
    for (const v of Object.values(root)) {
      const p = typeof v === 'string' ? v : getCI(v, 'path')
      if (p && isDir(p)) libs.add(p)
    }
  } catch {}

  const games = []
  const seen = new Set()
  for (const lib of libs) {
    const appsDir = path.join(lib, 'steamapps')
    let files = []
    try {
      files = fs.readdirSync(appsDir).filter((f) => /^appmanifest_\d+\.acf$/i.test(f))
    } catch {
      continue
    }
    for (const f of files) {
      try {
        const acf = getCI(parseVdf(fs.readFileSync(path.join(appsDir, f), 'utf8')), 'AppState') || {}
        const appid = String(getCI(acf, 'appid') || '')
        const name = getCI(acf, 'name') || ''
        const installdir = getCI(acf, 'installdir') || ''
        const flags = parseInt(getCI(acf, 'StateFlags') || '4', 10)
        if (!appid || seen.has(appid) || SKIP_APPIDS.has(appid) || SKIP_NAME.test(name)) continue
        if (!(flags & 4)) continue // 未完整安装
        seen.add(appid)
        const installDir = path.join(appsDir, 'common', installdir)
        const exePaths = isDir(installDir) ? await findExes(installDir) : []
        games.push({
          id: `steam:${appid}`,
          source: 'steam',
          name,
          appId: appid,
          installDir,
          exePaths,
          processNames: exePaths.map(exeBase),
          launch: { type: 'uri', uri: `steam://rungameid/${appid}` },
          art: {
            cover: art(steamPath, appid, 'library_600x900.jpg'),
            hero: art(steamPath, appid, 'library_hero.jpg'),
            logo: art(steamPath, appid, 'logo.png')
          }
        })
      } catch {}
    }
  }
  return games
}
