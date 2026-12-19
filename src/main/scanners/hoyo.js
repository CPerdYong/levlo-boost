// HoYoPlay（原神 / 星铁 / 绝区零 / 崩3）+ 鸣潮 等“非平台”游戏：按已知主程序名在常见目录里查找
import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { isDir, exists, driveRoots, normPath } from './util.js'
import { ps, isWin } from '../sys.js'

// names: 每种界面语言用的名字（LB-31）；马来文界面用英文名
// launcher: 游戏角上显示的启动器；category: 默认类别（用户可以在游戏选项里改）
export const KNOWN_GAMES = [
  { key: 'genshin', names: { en: 'Genshin Impact', zh: '原神' }, exes: ['GenshinImpact.exe', 'YuanShen.exe'], color: ['#3b5ba5', '#c9a66b'], launcher: 'HoYoPlay', category: 'gacha' },
  { key: 'starrail', names: { en: 'Honkai: Star Rail', zh: '崩坏：星穹铁道' }, exes: ['StarRail.exe'], color: ['#1f2a5a', '#9b7ad8'], launcher: 'HoYoPlay', category: 'gacha' },
  { key: 'zzz', names: { en: 'Zenless Zone Zero', zh: '绝区零' }, exes: ['ZenlessZoneZero.exe'], color: ['#111111', '#d7f205'], launcher: 'HoYoPlay', category: 'gacha' },
  { key: 'honkai3', names: { en: 'Honkai Impact 3rd', zh: '崩坏3' }, exes: ['BH3.exe'], color: ['#2b1d4a', '#e05a8a'], launcher: 'HoYoPlay', category: 'gacha' },
  {
    key: 'wuwa',
    names: { en: 'Wuthering Waves', zh: '鸣潮' },
    exes: ['Wuthering Waves.exe'],
    extra: ['Client\\Binaries\\Win64\\Client-Win64-Shipping.exe'],
    processNames: ['Client-Win64-Shipping'],
    color: ['#0e1b2b', '#d9c48a'],
    launcher: 'Kuro Games',
    category: 'gacha'
  }
]

const PUBLISHERS = /mihoyo|cognosphere|hoyoverse|kuro|上海米哈游|库洛/i

/**
 * 通过启动器（GRYPHLINK、HoYoPlay、TLauncher…）打开的游戏：
 * 按游戏名补上“真正的游戏进程名”，这样 FlowPlay 等的是游戏本体而不是启动器。
 */
export const PROCESS_HINTS = [
  { match: /终末地|endfield/i, names: ['Endfield'] },
  { match: /原神|genshin/i, names: ['GenshinImpact', 'YuanShen'] },
  { match: /星穹铁道|star ?rail/i, names: ['StarRail'] },
  { match: /绝区零|zenless/i, names: ['ZenlessZoneZero'] },
  { match: /鸣潮|wuthering/i, names: ['Client-Win64-Shipping', 'Wuthering Waves'] },
  { match: /崩坏3|honkai impact 3/i, names: ['BH3'] },
  { match: /tlauncher|minecraft/i, names: ['javaw', 'Minecraft.Windows'] },
  { match: /valorant/i, names: ['VALORANT-Win64-Shipping'] },
  { match: /league of legends|英雄联盟/i, names: ['League of Legends'] }
]

/** 已知游戏的各语言名字（按游戏 id，旧版本缓存里的游戏也能用） */
function knownGame(id) {
  const m = /^hoyo:(.+)$/.exec(String(id || ''))
  return (m && KNOWN_GAMES.find((g) => g.key === m[1])) || null
}
export function knownNames(id) {
  return knownGame(id)?.names || null
}
/** 启动器和默认类别；以前扫描缓存里没有这两项的游戏也能补上 */
export function knownInfo(id) {
  const g = knownGame(id)
  return g ? { launcher: g.launcher || null, category: g.category || '' } : null
}

async function uninstallLocations() {
  if (!isWin) return []
  const r = await ps(
    `$keys='HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*';` +
      `Get-ItemProperty $keys | Where-Object { $_.InstallLocation -or $_.DisplayIcon } | Select-Object DisplayName,Publisher,InstallLocation,DisplayIcon | ConvertTo-Json -Compress`
  )
  let list = []
  try {
    list = JSON.parse(r.stdout.trim() || '[]')
  } catch {}
  if (!Array.isArray(list)) list = [list]
  const out = []
  for (const e of list) {
    const hay = `${e.DisplayName || ''} ${e.Publisher || ''}`
    if (!PUBLISHERS.test(hay) && !/hoyoplay|wuthering|genshin|star rail|zenless|原神|鸣潮|星穹|绝区零/i.test(hay)) continue
    let loc = e.InstallLocation
    if (!loc && e.DisplayIcon) loc = path.dirname(String(e.DisplayIcon).replace(/"/g, '').split(',')[0])
    if (loc) {
      out.push(loc)
      if (/hoyoplay/i.test(hay)) out.push(path.join(loc, 'games'))
    }
  }
  return out
}

function candidateRoots(extra) {
  const roots = [...extra]
  for (const d of driveRoots()) {
    roots.push(
      path.join(d, 'Program Files', 'HoYoPlay', 'games'),
      path.join(d, 'HoYoPlay', 'games'),
      path.join(d, 'Program Files', 'Genshin Impact'),
      path.join(d, 'Program Files', 'Star Rail'),
      path.join(d, 'Program Files', 'Wuthering Waves'),
      path.join(d, 'Wuthering Waves'),
      path.join(d, 'Games')
    )
  }
  const seen = new Set()
  return roots.filter((r) => {
    const k = normPath(r)
    if (seen.has(k) || !isDir(r)) return false
    seen.add(k)
    return true
  })
}

async function searchExe(root, names, maxDepth = 3) {
  const wanted = new Set(names.map((n) => n.toLowerCase()))
  let visited = 0
  let hit = null
  async function walk(dir, depth) {
    if (hit || depth > maxDepth || visited > 600) return
    visited++
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.isFile() && wanted.has(e.name.toLowerCase())) {
        hit = path.join(dir, e.name)
        return
      }
    }
    for (const e of entries) if (e.isDirectory()) await walk(path.join(dir, e.name), depth + 1)
  }
  await walk(root, 0)
  return hit
}

export async function scanKnown(opts = {}) {
  const roots = opts.roots || candidateRoots(await uninstallLocations())
  const games = []
  for (const g of KNOWN_GAMES) {
    let exe = null
    for (const r of roots) {
      exe = await searchExe(r, g.exes)
      if (exe) break
    }
    if (!exe) continue
    const installDir = path.dirname(exe)
    const exePaths = [exe]
    for (const rel of g.extra || []) {
      const p = path.join(installDir, ...rel.split(/[\\/]/))
      if (exists(p)) exePaths.push(p)
    }
    games.push({
      id: `hoyo:${g.key}`,
      source: 'hoyo',
      name: g.names.en,
      names: g.names,
      installDir,
      exePaths,
      processNames: [...g.exes.map((e) => e.replace(/\.exe$/i, '')), ...(g.processNames || [])],
      launch: { type: 'exe', path: exe, cwd: installDir },
      art: { cover: [], hero: [], logo: [] },
      color: g.color,
      launcher: g.launcher || null,
      category: g.category || ''
    })
  }
  return games
}
