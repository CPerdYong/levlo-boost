// Per-game graphics: does the game ship DLSS, what this PC's card supports, and DirectX 12 / launch options.
// Levlo can't switch DLSS on inside a game (each game keeps that in its own settings), but it can
//  - tell which games have DLSS (from NVIDIA's DLSS files in the game folder),
//  - start games that need DirectX 12 for DLSS (like Zenless Zone Zero) in DirectX 12,
//  - make sure the game runs on the NVIDIA card (the dedicated-GPU tweak).
import fs from 'fs'
import path from 'path'
import { normPath } from './scanners/util.js'
import { run, isWin } from './sys.js'

const fsp = fs.promises

// NVIDIA's DLSS libraries, as games ship them
const DLSS_FILES = {
  'nvngx_dlss.dll': 'dlss', // Super Resolution
  'nvngx_dlssg.dll': 'frameGen', // Frame Generation
  'sl.dlss_g.dll': 'frameGen', // Frame Generation through NVIDIA Streamline
  'nvngx_dlssd.dll': 'rayRecon' // Ray Reconstruction
}

/**
 * Games whose DirectX 12 switch is known.
 *  dx12: the launch option, or null when the game has no use for one (it picks DirectX 12 itself, or has none)
 *  dlssNeedsDx12: DLSS only shows in the game's settings in DirectX 12
 */
const KNOWN = {
  'hoyo:zzz': { dx12: '-use-d3d12', dlssNeedsDx12: true },
  'hoyo:genshin': { dx12: null },
  'hoyo:starrail': { dx12: null },
  'hoyo:honkai3': { dx12: null },
  'hoyo:wuwa': { dx12: null }
}

// Other games: the engine's own switch
const ENGINE_DX12 = { unity: '-force-d3d12', unreal: '-dx12' }

const LAUNCH_ARGS_MAX = 300
const SCAN_MAX_DEPTH = 10
const SCAN_MAX_ENTRIES = 25000
const CACHE_MS = 10 * 60 * 1000

/** Launch options as typed by the user: one line, limited length */
export function cleanLaunchArgs(s) {
  return String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, LAUNCH_ARGS_MAX)
}

const cache = new Map()

/**
 * Looks through a game folder for DLSS files and engine markers.
 * Returns { dlss, frameGen, rayRecon, engine: 'unity' | 'unreal' | null, scanned }
 */
export async function scanGameFolder(dir) {
  const empty = { dlss: false, frameGen: false, rayRecon: false, engine: null, scanned: false }
  if (!dir) return empty
  const key = normPath(dir)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value
  try {
    if (!(await fsp.stat(dir)).isDirectory()) return empty
  } catch {
    return empty
  }
  const found = { dlss: false, frameGen: false, rayRecon: false, engine: null, scanned: true }
  let seen = 0
  // breadth first: engine markers sit near the top, DLSS files can be deep (Unreal: Engine\Plugins\…\Win64)
  let level = [dir]
  for (let depth = 0; depth <= SCAN_MAX_DEPTH && level.length && seen < SCAN_MAX_ENTRIES; depth++) {
    const next = []
    for (const d of level) {
      let entries
      try {
        entries = await fsp.readdir(d, { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of entries) {
        if (++seen > SCAN_MAX_ENTRIES) break
        const name = e.name.toLowerCase()
        if (e.isDirectory()) {
          if (name === 'engine' && depth === 0) found.engine ||= 'unreal'
          next.push(path.join(d, e.name))
          continue
        }
        const kind = DLSS_FILES[name]
        if (kind) found[kind] = true
        if (name === 'unityplayer.dll') found.engine ||= 'unity'
        if (/-win64-shipping\.exe$/.test(name)) found.engine ||= 'unreal'
      }
    }
    level = next
  }
  if (found.frameGen || found.rayRecon) found.dlss = true
  cache.set(key, { at: Date.now(), value: found })
  return found
}

/** The DirectX 12 launch option for a game, or null where Levlo shouldn't offer one */
export function dx12ArgFor(game, folder) {
  if (Object.hasOwn(KNOWN, game?.id)) return KNOWN[game.id].dx12
  return ENGINE_DX12[folder?.engine] || null
}

export const dlssNeedsDx12 = (game) => !!KNOWN[game?.id]?.dlssNeedsDx12

/** Levlo can only pass options to games it starts itself (a program), not ones Steam / Epic start */
export const canPassArgs = (game) => game?.launch?.type === 'exe'

/** The program's arguments with the user's DirectX 12 choice and launch options added */
export function launchArgs(game, folder) {
  if (!canPassArgs(game)) return game?.launch?.args || ''
  const parts = [game.launch.args || '']
  const dx = game.dx12 ? dx12ArgFor(game, folder) : null
  if (dx && !` ${parts.join(' ')} ${game.launchArgs || ''} `.toLowerCase().includes(` ${dx.toLowerCase()} `)) parts.push(dx)
  parts.push(cleanLaunchArgs(game.launchArgs))
  return parts.filter(Boolean).join(' ')
}

/** The game with its launch arguments filled in, ready for the session */
export async function withLaunchOptions(game) {
  if (!canPassArgs(game) || (!game.dx12 && !game.launchArgs)) return game
  const folder = game.dx12 ? await scanGameFolder(game.installDir || game.launch.cwd) : null
  return { ...game, launch: { ...game.launch, args: launchArgs(game, folder) } }
}

/** Unity games started by Levlo: add Unity's -monitor N so the game opens on the chosen screen */
export async function withMonitor(game, n) {
  if (!n || !canPassArgs(game)) return game
  const cur = game.launch.args || ''
  if (/(^|\s)-monitor\s/i.test(` ${cur} `)) return game
  const folder = await scanGameFolder(game.installDir || game.launch.cwd)
  if (folder.engine !== 'unity') return game
  return { ...game, launch: { ...game.launch, args: [cur, `-monitor ${n}`].filter(Boolean).join(' ') } }
}

/**
 * What this PC's NVIDIA card can use, from the PC scan.
 * { name, dlss, frameGen, multiFrameGen } or null without an NVIDIA RTX card.
 * Officially: DLSS Super Resolution on RTX 20 and newer, Frame Generation on RTX 40, Multi Frame Generation on RTX 50.
 */
export function cardDlss(specs) {
  const g = (specs?.gpus || []).find((x) => /nvidia|geforce/i.test(x.name) && /\brtx\b/i.test(x.name))
  if (!g) return null
  const m = /\brtx\s*(\d{2})\d{2}\b/i.exec(g.name)
  const series = m ? Number(m[1]) : 0
  return {
    name: g.name.replace(/^nvidia\s+/i, '').replace(/^geforce\s+/i, ''),
    dlss: true,
    frameGen: series >= 40,
    multiFrameGen: series >= 50
  }
}

/**
 * Windows' Hardware-accelerated GPU scheduling. Frame Generation in games like Zenless Zone Zero needs it.
 * Registry HwSchMode: 2 = on, 1 = off. Missing or anything else: unknown (null), so Levlo says nothing.
 */
export function parseHags(out) {
  const m = /HwSchMode\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(out || ''))
  if (!m) return null
  const v = parseInt(m[1], 16)
  return v === 2 ? 'on' : v === 1 ? 'off' : null
}

let hagsCache = null
export async function readHags() {
  if (!isWin) return null
  if (hagsCache && Date.now() - hagsCache.at < 60 * 1000) return hagsCache.value
  const r = await run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', '/v', 'HwSchMode'], { timeout: 5000 })
  const value = r.ok ? parseHags(r.stdout) : null
  hagsCache = { at: Date.now(), value }
  return value
}

/** Everything the game's Graphics section and the start-of-game tips need */
export async function graphicsInfo(game, { specs = null, optimize = {} } = {}) {
  const folder = await scanGameFolder(game?.installDir || game?.launch?.cwd)
  const card = cardDlss(specs)
  const hybrid = !!specs && specs.gpu?.dedicated > 0 && specs.gpu?.integrated > 0
  return {
    folder,
    card,
    canArgs: canPassArgs(game),
    dx12Arg: canPassArgs(game) ? dx12ArgFor(game, folder) : null,
    dlssNeedsDx12: dlssNeedsDx12(game),
    // DLSS can't work if the game would run on the built-in graphics
    gpuPrefOff: hybrid && !!card && folder.dlss && optimize.enabled !== false && !optimize.nvidiaGpu,
    // only looked up for games with Frame Generation
    hags: folder.frameGen ? await readHags() : null
  }
}

/** Start-of-game tips about DLSS (added to the LB-33 tips) */
export function dlssTips(game, info) {
  const out = []
  if (!info?.card || !info.folder?.dlss) return out
  if (info.gpuPrefOff) out.push({ id: 'dlssGpu', k: 'tip.dlssGpu' })
  if (info.dlssNeedsDx12 && info.canArgs && info.dx12Arg && !game.dx12) out.push({ id: 'dx12', k: 'tip.dx12' })
  return out
}
