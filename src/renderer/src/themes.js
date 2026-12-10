// 界面主题（名字和说明在语言文件里：theme.<id> / theme.<id>.desc）：每个主题只定义几个基础颜色，其余（半透明面板、分隔线、阴影…）在 styles.css 里用 color-mix 自动算出来
export const THEMES = [
  {
    id: 'night',
    bg: '#05070c', fg: '#f4f6fb', accent: '#3d8bff', spark: '#22d3ee', panel: '#0d111b', glow: '#1b2440'
  },
  {
    id: 'violet',
    bg: '#07050e', fg: '#f5f3ff', accent: '#8b6cff', spark: '#c4b5fd', panel: '#120e20', glow: '#2a1d4d'
  },
  {
    id: 'teal',
    bg: '#030b0b', fg: '#effcfa', accent: '#14b8a6', spark: '#5eead4', panel: '#0a1716', glow: '#0f3330'
  },
  {
    id: 'ember',
    bg: '#0a0604', fg: '#fff7ed', accent: '#f97316', spark: '#fbbf24', panel: '#190f09', glow: '#3d1d0c'
  },
  {
    id: 'oled',
    bg: '#000000', fg: '#ffffff', accent: '#3d8bff', spark: '#22d3ee', panel: '#0b0b0b', glow: '#000000'
  },
  {
    id: 'day',
    light: true,
    bg: '#eef1f6', fg: '#0b1a3a', accent: '#2563eb', spark: '#0e7490', panel: '#ffffff', glow: '#cfdcf5'
  }
]

export function themeById(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0]
}

/** 把主题写到 <html> 上：CSS 变量 + 浅色/深色标记 */
export function applyTheme(id) {
  const t = themeById(id)
  const r = document.documentElement
  r.dataset.theme = t.id
  r.style.colorScheme = t.light ? 'light' : 'dark'
  const vars = {
    '--bg': t.bg,
    '--fg': t.fg,
    '--accent': t.accent,
    '--spark': t.spark,
    '--panel-solid': t.panel,
    '--glow': t.glow,
    '--brand-l': t.light ? '#3d8bff' : '#3d8bff',
    '--brand-ev': t.light ? '#0b1a3a' : '#ffffff'
  }
  for (const [k, v] of Object.entries(vars)) r.style.setProperty(k, v)
  return t
}
