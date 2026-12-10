// Shared by the main process and the interface: language files + a tiny translate function.
// Messages from the main process travel as { k: 'key', p: { params } } and are translated where they're shown.
import en from './locales/en.js'
import zh from './locales/zh.js'
import ms from './locales/ms.js'

export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'ms', name: 'Bahasa Melayu' },
  { id: 'zh', name: '中文' }
]

const DICTS = { en, zh, ms }

/** Locale tags for dates, times and sorting */
export const LOCALE_TAG = { en: 'en-US', zh: 'zh-CN', ms: 'ms-MY' }

/** 'auto' follows the Windows display language; anything we don't have falls back to English */
export function resolveLang(pref, systemLocale) {
  if (pref && pref !== 'auto' && DICTS[pref]) return pref
  const l = String(systemLocale || '').toLowerCase()
  if (l.startsWith('zh')) return 'zh'
  if (l.startsWith('ms')) return 'ms'
  return 'en'
}

/** For English-speaking regions keep the system's own date format (en-MY, en-GB…) */
export function localeTag(lang, systemLocale) {
  const sys = String(systemLocale || '')
  if (sys.toLowerCase().startsWith(lang)) return sys
  return LOCALE_TAG[lang] || 'en-US'
}

export function translate(lang, key, params) {
  const d = DICTS[lang] || en
  const one = !!params && params.n === 1
  // Singular form ("1 app") only exists where the language needs it (English); Chinese and Malay don't
  let s = one ? d[`${key}_one`] : undefined
  if (s == null) s = d[key]
  if (s == null && one && d === en) s = en[`${key}_one`]
  if (s == null) s = en[key]
  if (s == null) return key
  if (!params) return s
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] == null ? m : String(params[k])))
}

/**
 * Translate a message from the main process: a plain string, { k, p }, or a list of those.
 * Params that are themselves messages are translated too.
 */
export function translateMsg(lang, m) {
  if (m == null || m === false) return ''
  if (typeof m === 'string') return m
  if (Array.isArray(m)) {
    return m
      .map((x) => translateMsg(lang, x))
      .filter(Boolean)
      .join(translate(lang, 'list.join'))
  }
  if (typeof m === 'object' && m.k) {
    const p = m.p ? Object.fromEntries(Object.entries(m.p).map(([k, v]) => [k, v && typeof v === 'object' ? translateMsg(lang, v) : v])) : undefined
    return translate(lang, m.k, p)
  }
  return String(m)
}

/** Every key in every language file (for the check script) */
export function allKeys() {
  return { en: Object.keys(en), zh: Object.keys(zh), ms: Object.keys(ms) }
}
