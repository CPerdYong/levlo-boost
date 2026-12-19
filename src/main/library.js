// 游戏库：合并各来源扫描结果 + 用户自定义（改名/封面/隐藏/时长）
import path from 'path'
import { scanSteam } from './scanners/steam.js'
import { scanEpic } from './scanners/epic.js'
import { scanKnown, PROCESS_HINTS, knownNames, knownInfo } from './scanners/hoyo.js'
import { scanShortcuts, readShortcut, shortcutToGame } from './scanners/shortcuts.js'
import { normPath, exeBase, exists } from './scanners/util.js'
import { libraryStore, settingsStore } from './store.js'

/** 合并去重：同 id，或主程序路径相同，都算同一款游戏（先到的优先） */
export function mergeGames(lists) {
  const byId = new Map()
  const exeOwner = new Map()
  for (const list of lists) {
    for (const g of list) {
      if (byId.has(g.id)) continue
      const exes = (g.exePaths || []).map(normPath)
      const dup = exes.find((e) => exeOwner.has(e))
      if (dup) continue
      // 快捷方式指向某个已识别游戏的安装目录 → 视为重复
      if (g.source === 'shortcut' && g.installDir) {
        const d = normPath(g.installDir)
        const owner = [...byId.values()].find(
          (o) => o.installDir && (d === normPath(o.installDir) || d.startsWith(normPath(o.installDir) + path.sep))
        )
        if (owner) continue
      }
      byId.set(g.id, g)
      exes.forEach((e) => exeOwner.set(e, g.id))
    }
  }
  return [...byId.values()]
}

export async function scanAll(sources) {
  const jobs = [
    sources.steam ? scanSteam().catch(() => []) : [],
    sources.epic ? scanEpic().catch(() => []) : [],
    sources.hoyo ? scanKnown().catch(() => []) : [],
    sources.shortcuts ? scanShortcuts().catch(() => []) : []
  ]
  const [steam, epic, hoyo, shortcuts] = await Promise.all(jobs)
  const { manual, kept } = libraryStore.get()
  // 以前通过快捷方式找到的游戏：就算你把桌面快捷方式删掉/藏起来，只要游戏本体还在就继续保留
  const stillThere = kept.filter((g) => g.launch?.type !== 'exe' || exists(g.launch.path))
  const merged = mergeGames([steam, epic, hoyo, manual, shortcuts, stillThere])
  libraryStore.update((d) => {
    d.cache = merged.filter((g) => g.source !== 'manual')
    const byId = new Map(stillThere.map((g) => [g.id, g]))
    for (const g of shortcuts) byId.set(g.id, g)
    d.kept = [...byId.values()]
  })
  return merged
}

// 游戏在某种界面语言里的名字（LB-31）：decorate 会加上 names / renamed
export { nameIn } from '../shared/names.js'

/** 带上用户自定义后的列表（给界面用） */
export function decorate(games) {
  const { meta, auto } = libraryStore.get()
  const useAuto = settingsStore.get().autoCategory !== false
  return games.map((g) => {
    const m = meta[g.id] || {}
    const a = (useAuto && auto[g.id]) || {}
    const hintNames = PROCESS_HINTS.filter((h) => h.match.test(`${g.name} ${m.name || ''}`)).flatMap((h) => h.names)
    const mainExe = m.mainExe ? [m.mainExe] : []
    const exePaths = [...new Set([...mainExe, ...(g.exePaths || []), ...(m.learnedExes || [])])]
    const processNames = [
      ...new Set([...mainExe.map(exeBase), ...(g.processNames || []), ...hintNames, ...(m.learnedNames || [])])
    ]
    return {
      ...g,
      exePaths,
      processNames,
      mainExe: m.mainExe || null,
      learnedExes: m.learnedExes || [],
      learnedNames: m.learnedNames || [],
      displayName: m.name || g.name,
      names: g.names || knownNames(g.id),
      renamed: !!m.name,
      coverPath: m.coverPath || null,
      heroPath: m.heroPath || null,
      hidden: !!m.hidden,
      skipOptimize: !!m.skipOptimize,
      dx12: !!m.dx12,
      launchArgs: m.launchArgs || '',
      screen: m.screen || null,
      launcher: g.launcher || knownInfo(g.id)?.launcher || a.launcher || null,
      // 类别：你自己选的 > 自动分类 > 扫描器自带的默认值
      category: typeof m.category === 'string' ? m.category : a.category || g.category || knownInfo(g.id)?.category || '',
      playtimeSec: m.playtimeSec || 0,
      lastPlayed: m.lastPlayed || 0
    }
  })
}

export function cachedGames() {
  const { cache, manual } = libraryStore.get()
  return mergeGames([cache, manual])
}

export function addManualFromPath(item) {
  const file = typeof item === 'string' ? item : item.path
  const customName = typeof item === 'string' ? null : item.name
  let game
  if (/\.(lnk|url)$/i.test(file)) {
    const sc = readShortcut(file)
    if (!sc) return null
    game = shortcutToGame(sc)
  } else {
    game = {
      id: `exe:${normPath(file)}`,
      name: path.basename(file).replace(/\.exe$/i, ''),
      installDir: path.dirname(file),
      exePaths: [file],
      processNames: [exeBase(file)],
      launch: { type: 'exe', path: file, cwd: path.dirname(file) },
      art: { cover: [], hero: [], logo: [] }
    }
  }
  game.source = game.source === 'steam' ? 'steam' : 'manual'
  if (customName) game.name = customName
  libraryStore.update((d) => {
    if (!d.manual.find((x) => x.id === game.id)) d.manual.push(game)
    if (d.meta[game.id]) d.meta[game.id].hidden = false
  })
  return game
}

/**
 * 本地图片协议（levlo://img）可以打开的图片：只有游戏库里出现的——Steam 扫描找到的封面，
 * 和用户在游戏选项里自己选的封面 / 背景图。别的路径一律打不开。
 */
export function allowedImagePaths() {
  const { meta, cache } = libraryStore.get()
  const out = new Set()
  const add = (p) => typeof p === 'string' && p && out.add(normPath(p))
  for (const m of Object.values(meta)) {
    add(m?.coverPath)
    add(m?.heroPath)
  }
  for (const g of cache) for (const kind of ['cover', 'hero', 'logo']) for (const a of g?.art?.[kind] || []) add(a?.local)
  return out
}

/** 用户输入的类别：一行、去掉多余空格、最多 24 个字；空 = 不分类 */
export function cleanCategory(v) {
  return String(v ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
}

export function patchMeta(id, patch) {
  libraryStore.update((d) => {
    d.meta[id] = { ...(d.meta[id] || {}), ...patch }
  })
}

export function removeGame(id) {
  libraryStore.update((d) => {
    const before = d.manual.length
    d.manual = d.manual.filter((g) => g.id !== id)
    // 扫描到的游戏无法真正删除（下次还会扫到），改为隐藏
    if (d.manual.length === before) d.meta[id] = { ...(d.meta[id] || {}), hidden: true }
  })
}

export function findGame(id) {
  return cachedGames().find((g) => g.id === id)
}
