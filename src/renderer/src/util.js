export const api = window.api

export function imgSrc(s) {
  if (!s) return null
  if (typeof s === 'string') return s
  if (s.local) return `levlo://img/?p=${encodeURIComponent(s.local)}`
  return s.url || null
}

export function coverSources(g) {
  const list = []
  if (g.coverPath) list.push(imgSrc({ local: g.coverPath }))
  for (const s of g.art?.cover || []) list.push(imgSrc(s))
  return list.filter(Boolean)
}

export function heroSources(g) {
  const list = []
  if (g.heroPath) list.push(imgSrc({ local: g.heroPath }))
  for (const s of g.art?.hero || []) list.push(imgSrc(s))
  return list.filter(Boolean)
}

export function logoSources(g) {
  return (g.art?.logo || []).map(imgSrc).filter(Boolean)
}

function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}

/** 游戏的两种代表色（有官方配色就用官方的，否则按 id 生成）：封面占位图、分享图片都用它 */
export function gameColors(g) {
  if (g.color) return [g.color[0], g.color[1]]
  const h = hash(g.id) % 360
  return [`hsl(${h} 55% 22%)`, `hsl(${(h + 50) % 360} 65% 42%)`]
}

export function gameGradient(g) {
  const [a, b] = gameColors(g)
  return `linear-gradient(145deg, ${a}, ${b})`
}

/** 首字母：没有封面时显示在占位图上（中文名取第一个字） */
export function initials(name) {
  const clean = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim()
  if (!clean) return '?'
  if (/^\p{Script=Han}/u.test(clean)) return clean[0]
  const words = clean.split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

export function fmtPlaytime(sec, t) {
  if (!sec) return t('time.notPlayed')
  const h = Math.floor(sec / 3600)
  const m = Math.round((sec % 3600) / 60)
  if (h === 0) return t('time.min', { m })
  return m ? t('time.hm', { h, m }) : t('time.h', { h })
}

export function fmtLastPlayed(ts, t) {
  if (!ts) return t('time.never')
  const d = Date.now() - ts
  const day = 86400000
  if (d < 3600000) return t('time.justNow')
  if (d < day) return t('time.hoursAgo', { n: Math.floor(d / 3600000) })
  if (d < 2 * day) return t('time.yesterday')
  if (d < 30 * day) return t('time.daysAgo', { n: Math.floor(d / day) })
  return new Date(ts).toLocaleDateString(t.tag)
}

const SOURCE_LABEL = { steam: 'Steam', epic: 'Epic Games' }
export function sourceLabel(src, t) {
  return SOURCE_LABEL[src] || (['hoyo', 'shortcut', 'manual'].includes(src) ? t(`source.${src}`) : src)
}

/** 一个游戏从哪里来：扫描时带上的启动器（HoYoPlay、Kuro Games…），没有就按来源（Steam / Epic Games / 快捷方式…） */
export function gameSource(g, t) {
  return g?.launcher || sourceLabel(g?.source, t)
}

// 自带的类别存成一个代号，按界面语言显示；用户自己输入的类别原样显示
// gacha + 自动分类用的 Steam 类型（main/autocat.js 的 GENRE_PRIORITY）
const BUILTIN_CATEGORIES = ['gacha', 'racing', 'sports', 'rpg', 'simulation', 'strategy', 'action', 'adventure', 'casual', 'mmo']
export function categoryLabel(cat, t) {
  return BUILTIN_CATEGORIES.includes(cat) ? t(`cat.${cat}`) : cat
}
/** 用户输入的文字 → 要保存的类别（输入的是自带类别的名字时存代号） */
export function categoryValue(text, t) {
  const s = String(text || '').trim()
  const hit = BUILTIN_CATEGORIES.find((c) => s.toLowerCase() === c || s.toLowerCase() === t(`cat.${c}`).toLowerCase())
  return hit || s
}
/** 库里现在有的类别，按游戏数从多到少 */
export function categoriesIn(games) {
  const n = new Map()
  for (const g of games) if (!g.hidden && g.category) n.set(g.category, (n.get(g.category) || 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
}

/** 顶部筛选按钮：全部 / Steam / Epic / 库里有的每个类别 / 其他（没有游戏的按钮不显示） */
export function filtersFor(games) {
  return [
    { key: 'all', label: (t) => t('filter.all') },
    { key: 'steam', label: () => 'Steam' },
    { key: 'epic', label: () => 'Epic' },
    ...categoriesIn(games).map((c) => ({ key: `cat:${c}`, label: (t) => categoryLabel(c, t) })),
    { key: 'other', label: (t) => t('filter.other') }
  ]
}

export function matchFilter(g, f) {
  if (f === 'all') return true
  if (f.startsWith('cat:')) return g.category === f.slice(4)
  // 其他：不在 Steam / Epic、也没有类别的游戏
  if (f === 'other') return g.source !== 'steam' && g.source !== 'epic' && !g.category
  return g.source === f
}

/** 首页“启动前优化”小标签：设置项 → 优化步骤 */
export const OPT_STEPS = [
  { key: 'killBackground', step: 'kill' },
  { key: 'powerPlan', step: 'power' },
  { key: 'memory', step: 'memory', also: 'trimApps' },
  { key: 'cleanTemp', step: 'temp' },
  { key: 'flushDns', step: 'dns' },
  { key: 'nvidiaGpu', step: 'gpu' }
]
