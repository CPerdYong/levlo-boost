// Rules for the in-game overlay shortcut, shared by the main process and the Settings screen (LB-28).
// The shortcut is registered for the whole system during a game, so it must not swallow keys people type or
// shortcuts Windows and overlays rely on.

export const DEFAULT_HUD_KEY = 'CommandOrControl+Shift+H'

const FORMAT_RE = /^((CommandOrControl|Control|Alt|Shift)\+)*([A-Z0-9]|F([1-9]|1[0-9]|2[0-4]))$/

// Alt+F4 closes windows; Alt+F1 / F9 / F10 are the NVIDIA overlay's screenshot, record and instant replay
const RESERVED = new Set(['Alt+F4', 'Alt+F1', 'Alt+F9', 'Alt+F10'])

/**
 * Checks a shortcut such as "CommandOrControl+Shift+H".
 * Returns { ok: true } or { ok: false, reason } where reason is
 *   'format'      not a letter, number or F-key with modifiers
 *   'needCtrlAlt' no Ctrl or Alt (Shift+H would eat capital H in game chat; a bare F-key is a game key)
 *   'needTwo'     a letter or number with only one modifier (Ctrl+C, Alt+F… belong to other apps)
 *   'reserved'    used by Windows or a common overlay
 */
export function checkHotkey(accel) {
  if (typeof accel !== 'string' || !FORMAT_RE.test(accel)) return { ok: false, reason: 'format' }
  const parts = accel.split('+')
  const key = parts.pop()
  const mods = parts.map((m) => (m === 'Control' ? 'CommandOrControl' : m))
  if (new Set(mods).size !== mods.length) return { ok: false, reason: 'format' }
  const ctrl = mods.includes('CommandOrControl')
  const alt = mods.includes('Alt')
  const shift = mods.includes('Shift')
  if (!ctrl && !alt) return { ok: false, reason: 'needCtrlAlt' }
  const fKey = /^F\d+$/.test(key)
  if (!fKey && mods.length < 2) return { ok: false, reason: 'needTwo' }
  const plain = [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', key].filter(Boolean).join('+')
  if (RESERVED.has(plain)) return { ok: false, reason: 'reserved' }
  return { ok: true }
}

export const isValidHotkey = (k) => checkHotkey(k).ok
