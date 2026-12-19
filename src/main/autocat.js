// 自动分类：给还没有类别的游戏找一个类别，并认出它的启动器
//  1. 游戏 .exe 里写的发行商（本机读取，不联网）：米哈游 / 库洛 / 鹰角这类 → 抽卡游戏，并显示对应的启动器
//  2. Steam 商店的游戏类型：Steam 游戏直接用它的编号；其他游戏先用名字在 Steam 商店里找同一款
// 用户自己选的类别永远优先（library.js 的 decorate）。查询只带游戏编号或游戏名，结果存在 library.json 的 auto 里，不会重复查。
import { libraryStore } from './store.js'
import { psJson, psValue, isWin, sleep } from './sys.js'

/** Steam 类型编号（各种语言都一样）→ Levlo 的类别代号；一款游戏有好几个类型时取排在前面的（越具体越靠前）。
 *  没列出的编号（独立、免费开玩、抢先体验…）不算类型，直接忽略。 */
export const GENRE_PRIORITY = [
  ['9', 'racing'],
  ['18', 'sports'],
  ['3', 'rpg'],
  ['28', 'simulation'],
  ['2', 'strategy'],
  ['1', 'action'],
  ['25', 'adventure'],
  ['4', 'casual'],
  ['29', 'mmo']
]
export const GENRE_CODES = GENRE_PRIORITY.map(([, c]) => c)

/** 做抽卡游戏的发行商 */
export const GACHA_PUBLISHERS = /mihoyo|cognosphere|hoyoverse|kuro ?games|kurogame|hypergryph|gryphline|yostar/i

/** 发行商 → 游戏角上显示的启动器 */
export const PUBLISHER_LAUNCHER = [
  [/mihoyo|cognosphere|hoyoverse/i, 'HoYoPlay'],
  [/kuro ?games|kurogame/i, 'Kuro Games'],
  [/hypergryph|gryphline/i, 'GRYPHLINK']
]

// 没找到类别的游戏，过 30 天再查一次（比如后来上了 Steam）
const RETRY_MS = 30 * 86400000
// Steam 商店每次查询之间等一下，别查得太快
const GAP_MS = 700

export function pickGenre(genres) {
  const ids = new Set((genres || []).map((g) => String(g?.id)))
  return GENRE_PRIORITY.find(([id]) => ids.has(id))?.[1] || ''
}

export function categoryFrom({ genres = [], publishers = [] } = {}) {
  if (publishers.some((p) => GACHA_PUBLISHERS.test(p || ''))) return 'gacha'
  return pickGenre(genres)
}

export function launcherFromPublisher(pub) {
  return PUBLISHER_LAUNCHER.find(([re]) => re.test(pub || ''))?.[1] || null
}

// ™ ® © 要在 NFKC 之前去掉：NFKC 会把 ™ 变成字母 "TM"
const norm = (s) =>
  String(s || '')
    .replace(/[™®©]/g, ' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[:：\-–—'’.!,·・]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** 名字是不是同一款游戏（忽略大小写、™ ® 和标点） */
export function sameName(a, b) {
  return !!norm(a) && norm(a) === norm(b)
}

async function getJson(url, fetcher) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 10000)
  try {
    const r = await fetcher(url, { signal: ctl.signal })
    if (!r?.ok) return null
    return await r.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Steam 商店里一款游戏的类型和发行商；查不到 → null */
export async function steamDetails(appid, fetcher) {
  const id = String(appid).replace(/\D/g, '')
  if (!id) return null
  const j = await getJson(`https://store.steampowered.com/api/appdetails?appids=${id}&filters=genres,publishers`, fetcher)
  const d = j?.[id]
  if (!d?.success) return null
  const data = d.data && !Array.isArray(d.data) ? d.data : {}
  return {
    genres: Array.isArray(data.genres) ? data.genres : [],
    publishers: Array.isArray(data.publishers) ? data.publishers.map(String) : []
  }
}

/** 按名字在 Steam 商店里找同一款游戏，只接受名字完全一样的；返回 Steam 编号或 null */
export async function steamSearch(name, fetcher) {
  const term = String(name || '').trim()
  if (!term) return null
  const lang = /[\u3400-\u9fff]/.test(term) ? 'schinese' : 'english'
  const j = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=${lang}&cc=US`, fetcher)
  const hit = (j?.items || []).find((it) => it?.type === 'app' && sameName(it.name, term))
  return hit ? String(hit.id) : null
}

/** 游戏本体的 .exe（读发行商用） */
export function exeOf(g) {
  return g.mainExe || g.exePaths?.[0] || (g.launch?.type === 'exe' ? g.launch.path : null) || null
}

/** 一批 .exe 的发行商（文件属性里的“公司”），顺序和 paths 一样；读不到的是 '' */
export async function exePublishers(paths) {
  if (!isWin || !paths.length) return paths.map(() => '')
  const r = await psJson(
    `$p=${psValue(paths)};
     $o=@($p | ForEach-Object { $c=''; try { $c=[string](Get-Item -LiteralPath $_ -ErrorAction Stop).VersionInfo.CompanyName } catch {}; $c });
     ConvertTo-Json -InputObject $o -Compress`,
    30000
  )
  const list = Array.isArray(r) ? r : typeof r === 'string' ? [r] : []
  return paths.map((_, i) => String(list[i] || '').trim())
}

/** 这次要查哪些游戏：没被用户定过类别、没隐藏、以前没查到过（或没查到、已过 30 天） */
export function needsLookup(g, meta, auto, now = Date.now()) {
  if (typeof meta[g.id]?.category === 'string' || meta[g.id]?.hidden || g.hidden) return false
  const a = auto[g.id]
  if (!a) return true
  if (a.category || a.launcher) return false
  return now - (a.at || 0) > RETRY_MS
}

let running = null

/**
 * 给需要的游戏自动分类。同一时间只跑一次。
 * fetcher：联网用的 fetch（主程序里是 Electron 的 net.fetch）；gap：两次查询之间等多久（测试里设 0）
 * 返回 true = 有游戏多了类别或启动器，界面需要刷新
 */
export function autoCategorize(games, { fetcher, gap = GAP_MS } = {}) {
  if (running) return running
  running = lookup(games, fetcher, gap).finally(() => {
    running = null
  })
  return running
}

async function lookup(games, fetcher, gap) {
  const { meta, auto } = libraryStore.get()
  const todo = games.filter((g) => needsLookup(g, meta, auto))
  if (!todo.length) return false

  // 1. 不是 Steam 的游戏：先在本机读 .exe 的发行商
  const local = todo.filter((g) => g.source !== 'steam' && exeOf(g))
  const pubs = await exePublishers(local.map(exeOf)).catch(() => local.map(() => ''))
  const pubOf = new Map(local.map((g, i) => [g.id, pubs[i]]))

  let changed = false
  for (const g of todo) {
    const r = { at: Date.now(), category: '', launcher: null }
    const pub = pubOf.get(g.id) || ''
    if (pub) {
      r.publisher = pub
      r.launcher = launcherFromPublisher(pub)
      if (GACHA_PUBLISHERS.test(pub)) r.category = 'gacha'
    }
    // 2. 还没有类别：问 Steam 商店
    if (!r.category && fetcher) {
      const appid =
        g.source === 'steam' ? String(g.id).replace(/^steam:/, '') : await steamSearch(g.names?.en || g.name || g.displayName, fetcher)
      if (appid) {
        r.appid = appid
        if (g.source !== 'steam' && gap) await sleep(gap)
        const d = await steamDetails(appid, fetcher)
        if (d) r.category = categoryFrom(d)
      }
      if (gap) await sleep(gap)
    }
    if (r.category || r.launcher) changed = true
    // 每查完一款就存一次：中途关掉 Levlo 也不会白查
    libraryStore.update((d) => {
      d.auto[g.id] = r
    })
  }
  return changed
}
