// LB-32 / LB-33: what kind of PC this is, which tweaks suit it, and problems worth a tip.
// The scan is one PowerShell call (no admin needed); its result is kept in state.json and refreshed at every start.
import os from 'os'
import { powerMonitor, screen } from 'electron'
import { psJson, isWin } from './sys.js'
import { stateStore } from './store.js'

const GB = 1024 ** 3
const msg = (k, p) => ({ k, p })

// Win32_SystemEnclosure.ChassisTypes that mean a portable PC (laptop, notebook, tablet, convertible…)
const LAPTOP_CHASSIS = new Set([8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32])

/** The keys Levlo may set by itself. Closing apps is never switched on without the user asking. */
export const AUTO_KEYS = ['memory', 'trimApps', 'nvidiaGpu']

const SCAN_PS = [
  '$o=@{};',
  '$o.chassis=@(Get-CimInstance Win32_SystemEnclosure | ForEach-Object { $_.ChassisTypes });',
  '$o.battery=[bool](Get-CimInstance Win32_Battery);',
  '$o.cores=[int](Get-CimInstance Win32_Processor | Measure-Object NumberOfCores -Sum).Sum;',
  // installed RAM (the memory sticks): Windows reports less when built-in graphics reserves some (24 GB shows as 23)
  '$o.ramBytes=[double](Get-CimInstance Win32_PhysicalMemory | Measure-Object Capacity -Sum).Sum;',
  '$o.gpus=@(Get-CimInstance Win32_VideoController | ForEach-Object { [string]$_.Name });',
  // highest refresh rate each monitor supports (may be empty without the right driver)
  "$o.maxHz=@(Get-CimInstance -Namespace 'root/wmi' -ClassName WmiMonitorListedSupportedSourceModes | Where-Object { $_.Active -ne $false } | ForEach-Object {",
  ' ($_.MonitorSourceModes | Where-Object { $_.VerticalRefreshRateDenominator } | ForEach-Object { [math]::Round($_.VerticalRefreshRateNumerator / $_.VerticalRefreshRateDenominator) } | Measure-Object -Maximum).Maximum });',
  // SSD or hard drive behind each drive letter
  '$disks=@(Get-PhysicalDisk);',
  '$o.drives=@(Get-Partition | Where-Object { $_.DriveLetter } | ForEach-Object { $p=$_;',
  ' $d=$disks | Where-Object { $_.DeviceId -eq [string]$p.DiskNumber } | Select-Object -First 1;',
  ' @{ letter=[string]$p.DriveLetter; media=[string]$d.MediaType } });',
  '$o | ConvertTo-Json -Compress -Depth 4'
].join(' ')

export const scanScript = () => SCAN_PS

/** Rough kind of a graphics adapter, from its name */
export function gpuKind(name) {
  const n = String(name || '')
  if (!n.trim()) return 'virtual'
  if (/microsoft basic|remote|virtual|parsec|citrix|vmware|hyper-v|indirect display|spacedesk|duet|todesk|sunlogin|oray|iddsample/i.test(n)) return 'virtual'
  if (/nvidia|geforce|quadro|tesla/i.test(n)) return 'dedicated'
  if (/intel.*arc.*\b[ab]\d{3}/i.test(n)) return 'dedicated' // Arc A770 / B580; plain "Arc Graphics" is built in
  if (/radeon.*\b(rx|pro|r9|r7|vii)\b|radeon\s*hd\s*[5-8]\d{3}/i.test(n)) return 'dedicated'
  if (/intel|radeon|vega|amd|adreno|qualcomm/i.test(n)) return 'integrated'
  return 'dedicated'
}

/**
 * Turns the raw scan (plus what Node and Electron know) into a summary.
 * env: { totalmem, cpuModel, logical, displayCount }
 */
export function parseSpecs(raw, env) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const chassis = [].concat(r.chassis ?? []).map(Number)
  const gpus = [].concat(r.gpus ?? [])
    .map((n) => ({ name: String(n || '').replace(/\s+/g, ' ').trim(), kind: gpuKind(n) }))
    .filter((g) => g.kind !== 'virtual')
  const maxList = [].concat(r.maxHz ?? []).map(Number).filter((n) => n > 0)
  const drives = {}
  for (const d of [].concat(r.drives ?? [])) {
    const L = String(d?.letter || '').toUpperCase()
    if (!/^[A-Z]$/.test(L)) continue
    const m = String(d?.media || '').toUpperCase()
    drives[L] = m === 'HDD' ? 'HDD' : m === 'SSD' || m === 'SCM' ? 'SSD' : ''
  }
  // installed RAM if the scan read it; else what Windows can use (a little less with built-in graphics)
  const installed = Number(r.ramBytes) > 0 && Number(r.ramBytes) >= (env.totalmem || 0) * 0.9 ? Number(r.ramBytes) : env.totalmem || 0
  const ramGb = Math.max(1, Math.round(installed / GB))
  const cores = Number(r.cores) > 0 ? Number(r.cores) : Math.max(1, Math.round((env.logical || 2) / 2))
  const specs = {
    laptop: !!r.battery || chassis.some((c) => LAPTOP_CHASSIS.has(c)),
    cpu: { model: String(env.cpuModel || '').replace(/\s+/g, ' ').trim(), cores, threads: env.logical || cores },
    ramGb,
    gpus,
    gpu: {
      dedicated: gpus.filter((g) => g.kind === 'dedicated').length,
      integrated: gpus.filter((g) => g.kind === 'integrated').length
    },
    // only trusted when there is exactly one screen, so the number belongs to the screen in use
    maxHz: env.displayCount === 1 && maxList.length === 1 ? maxList[0] : null,
    drives,
    scannedAt: Date.now()
  }
  specs.fingerprint = [specs.cpu.model, specs.ramGb, gpus.map((g) => g.name).sort().join(','), specs.laptop].join('|')
  return specs
}

/**
 * What suits this PC, for each tweak: { on, why: { k, p }, auto }.
 * auto = Levlo may set it by itself; the others are only suggested.
 */
export function recommend(sp) {
  if (!sp) return {}
  const out = {}
  const gb = sp.ramGb
  out.memory = { on: gb <= 16, why: msg(gb <= 16 ? 'why.memory.on' : 'why.memory.off', { gb }) }
  out.trimApps = { on: gb <= 8, why: msg(gb <= 8 ? 'why.trim.on' : 'why.trim.off', { gb }) }
  const total = sp.gpu.dedicated + sp.gpu.integrated
  if (total > 0) {
    const hybrid = sp.gpu.dedicated > 0 && sp.gpu.integrated > 0
    out.nvidiaGpu = { on: hybrid, why: msg(hybrid ? 'why.gpu.on' : total === 1 ? 'why.gpu.one' : 'why.gpu.same') }
  }
  const weak = sp.cpu.cores <= 4 || gb <= 8
  out.killBackground = { on: weak, why: msg(weak ? 'why.kill.on' : 'why.kill.off', { cores: sp.cpu.cores, gb }) }
  out.powerPlan = { on: true, why: msg(sp.laptop ? 'why.power.laptop' : 'why.power.desktop') }
  for (const k of Object.keys(out)) out[k].auto = AUTO_KEYS.includes(k)
  return out
}

/**
 * Applies the recommendations to the settings.
 *  - all = false: only the AUTO_KEYS; the first time, only those still at the default value
 *    (so a choice the user made in an older version stays); later, only those Levlo set itself
 *  - all = true: every recommendation (the user pressed "Use recommended settings")
 * Returns { settings, changed: [{ key, on }] }
 */
export function tune(settings, defaults, sp, { all = false } = {}) {
  const rec = recommend(sp)
  const tuning = settings.tuning || {}
  const auto = new Set(tuning.auto || [])
  const optimize = { ...settings.optimize }
  const changed = []
  for (const [k, r] of Object.entries(rec)) {
    const mayChange = all || (r.auto && (tuning.applied ? auto.has(k) : optimize[k] === defaults.optimize[k]))
    if (!mayChange) continue
    if (optimize[k] !== r.on) {
      optimize[k] = r.on
      changed.push({ key: k, on: r.on })
    }
    auto.add(k)
  }
  return {
    settings: { ...settings, optimize, tuning: { applied: true, auto: [...auto], fingerprint: sp.fingerprint } },
    changed
  }
}

/** After the user flips a switch themselves, Levlo stops managing that one */
export function releaseChanged(prev, next) {
  if (!next?.optimize || !prev?.optimize) return next
  const auto = (next.tuning?.auto ?? prev.tuning?.auto ?? []).filter((k) => next.optimize[k] === prev.optimize[k])
  return { ...next, tuning: { ...(prev.tuning || {}), ...(next.tuning || {}), auto } }
}

// ---------- live state ----------
export function onBatteryNow() {
  try {
    return !!powerMonitor?.isOnBatteryPower?.()
  } catch {
    return false
  }
}

export function displayNow() {
  try {
    const all = screen?.getAllDisplays?.() || []
    const primary = screen?.getPrimaryDisplay?.()
    return { count: all.length, hz: Math.round(Number(primary?.displayFrequency) || 0) }
  } catch {
    return { count: 0, hz: 0 }
  }
}

/** Drive letter of a game: from its install folder or its program */
export function gameDrive(game) {
  const p = game?.installDir || game?.exePaths?.[0] || (game?.launch?.type === 'exe' ? game.launch.path : '')
  const m = String(p || '').match(/^([a-z]):[\\/]/i)
  return m ? m[1].toUpperCase() : null
}

/**
 * Problems worth a tip (LB-33). Levlo only points them out; it never changes them.
 *  - game: checks the drive that game is on
 *  - games: (Settings) lists hard drives that hold games
 * Each tip: { id, k, p, action? }
 */
export function checks(sp, { battery = false, display = { count: 0, hz: 0 }, game = null, games = null } = {}) {
  const out = []
  if (!sp) return out
  if (sp.laptop && battery) out.push({ id: 'battery', k: 'tip.battery' })
  if (sp.maxHz && display.count === 1 && display.hz > 0 && display.hz < sp.maxHz - 1) {
    out.push({ id: 'refresh', k: 'tip.refresh', p: { cur: display.hz, max: sp.maxHz }, action: 'display' })
  }
  // a second screen: videos or streams on it use the same graphics card as the game
  // 还没选屏幕的游戏：顺便告诉你可以选在哪个屏幕玩
  if (game && display.count > 1) out.push({ id: 'screens', k: game.screen ? 'tip.screens' : 'tip.screens.pick' })
  if (game) {
    const L = gameDrive(game)
    if (L && sp.drives?.[L] === 'HDD') out.push({ id: 'hdd', k: 'tip.hdd', p: { drive: `${L}:` } })
  }
  if (games) {
    const onHdd = {}
    for (const g of games) {
      const L = gameDrive(g)
      if (L && sp.drives?.[L] === 'HDD') onHdd[L] = (onHdd[L] || 0) + 1
    }
    for (const [L, n] of Object.entries(onHdd)) out.push({ id: `hdd-${L}`, k: 'tip.hddGames', p: { drive: `${L}:`, n } })
  }
  return out
}

// ---------- scan ----------
let scanning = null

export function cachedSpecs() {
  const s = stateStore.get().specs
  return s && typeof s === 'object' && s.fingerprint ? s : null
}

/** Scans the PC (one at a time) and remembers the result. Returns null where it can't (not Windows, scan failed). */
export function scanSpecs() {
  if (!isWin) return Promise.resolve(null)
  if (scanning) return scanning
  scanning = (async () => {
    try {
      const raw = await psJson(SCAN_PS, 45000)
      if (!raw) return cachedSpecs()
      const cpus = os.cpus() || []
      const sp = parseSpecs(raw, {
        totalmem: os.totalmem(),
        cpuModel: cpus[0]?.model || '',
        logical: cpus.length,
        displayCount: displayNow().count
      })
      stateStore.update((d) => (d.specs = sp))
      return sp
    } finally {
      scanning = null
    }
  })()
  return scanning
}
