// 一次游戏会话：优化 → 启动 → 等游戏进程出现 → 等它退出 → 恢复设置 + 记录时长
import { app, shell } from 'electron'
import { ps, psValue, run, isWin, sleep, inStore, openOutside } from './sys.js'
import { optimize, restorePower, restorePowerIfOurs, setGpuPreference, reopenApps } from './optimizer.js'
import { onBatteryNow } from './specs.js'
import { patchMeta } from './library.js'
import { libraryStore, stateStore } from './store.js'
import { broadDirs, gameFolders, inFolders } from './dirs.js'

let current = null
let recovering = null

const msg = (k, p) => ({ k, p })
const HOUR = 3600 * 1000
const ASK_GRACE = 15 * 60 * 1000 // 问“还在玩吗？”之后，等多久没回应就自动结束
const UNKNOWN_POLL = 20 * 1000 // 检测不到游戏时，继续每 20 秒找一次（大更新、排队登录都可能超过 3 分钟）
const RECOVER_MAX_AGE = 12 * HOUR // 崩溃记录超过这个时间：不再重新打开当时关掉的程序（LB-25）

export function getSession() {
  if (!current) return null
  return {
    gameId: current.game.id,
    phase: current.phase,
    startedAt: current.startedAt,
    runningSince: current.runningSince || null,
    ask: current.ask ? { autoEndAt: current.ask.autoEndAt } : null
  }
}

// ---------- 崩溃保护：优化前把原来的设置写到磁盘 ----------
function savePending(patch) {
  stateStore.update((d) => {
    d.pendingRestore = { ...(d.pendingRestore || {}), ...patch, at: Date.now() }
  })
}
function clearPending() {
  stateStore.update((d) => {
    delete d.pendingRestore
  })
}

/**
 * 程序启动时调用：上次会话没有正常结束（程序被关掉、崩溃或电脑重启）→ 恢复电源计划、重新打开关掉的程序。
 * LB-25：可能是好几天以后才打开 Levlo，所以
 *   - 电源计划：只有现在用的还是 Levlo 切换过去的那个，才改回去（用户自己换过就不动）
 *   - 关掉的程序：记录超过 12 小时就不再打开（不会突然弹出几天前的 Chrome / Spotify）
 * 返回 null 表示没有需要恢复的。
 */
export function recoverStaleSession(settings) {
  recovering = (async () => {
    const st = stateStore.get().pendingRestore
    if (!st || current) return null
    clearPending()
    const fresh = Date.now() - (Number(st.at) || 0) < RECOVER_MAX_AGE
    let restored = false
    let reopened = 0
    if (settings.restoreAfter && st.restore) {
      try {
        const ours = await restorePowerIfOurs(st.restore)
        if (ours === null) {
          // 旧版本留下的记录，不知道切换到了哪个计划：只在最近的记录上恢复
          if (fresh) {
            await restorePower(st.restore)
            restored = true
          }
        } else restored = ours
      } catch {}
    }
    if (settings.reopenApps !== false && st.closed?.length && fresh) {
      try {
        reopened = await reopenApps(st.closed)
      } catch {}
    }
    return restored || reopened ? { restored, reopened, gameId: st.gameId || null } : null
  })()
  return recovering
}

async function launchGame(game) {
  const l = game.launch
  if (l.type === 'uri') {
    if (/^(file|javascript|vbscript|data|ms-msdt|search-ms|ms-officecmd|ms-appinstaller|http|https):/i.test(l.uri)) {
      throw Object.assign(new Error('unsafe uri'), { code: 'err.unsafeUri' })
    }
    await shell.openExternal(l.uri)
    return
  }
  if (!isWin) return
  const args = { file: l.path, args: l.args || '', cwd: l.cwd || '' }
  // Store 版：交给容器外的资源管理器打开，游戏不会算进 Levlo 的 MSIX 包
  if (inStore && (await openOutside(args))) return
  // Start-Process 走 ShellExecute：需要管理员的游戏（如原神）会正常弹出 UAC
  const r = await ps(
    `$a=${psValue(args)};` +
      `$p=@{ FilePath=$a.file };` +
      `if($a.args){ $p.ArgumentList=$a.args };` +
      `if($a.cwd -and (Test-Path -LiteralPath $a.cwd)){ $p.WorkingDirectory=$a.cwd };` +
      `try { Start-Process @p -ErrorAction Stop; 'ok' } catch { $_.Exception.Message }`
  )
  if (!/^ok/m.test(r.stdout)) {
    const err = await shell.openPath(l.path)
    if (err) throw new Error(err)
  }
}

// 启动器 / 平台进程：检测到它们不代表游戏已经开始
const LAUNCHER_RE = /launcher|gryphlink|hoyoplay|epicgames|^steam|riotclient|wegame|ubisoftconnect|eadesktop|galaxyclient|crashpad|webhelper|cefsub/i

const HEAVY = 300 * 1024 * 1024 // 真正的游戏通常占用 300MB 以上内存；启动器的小助手进程一般很小

function broad() {
  const extra = []
  for (const k of ['home', 'desktop', 'downloads', 'documents']) {
    try {
      extra.push(app.getPath(k))
    } catch {}
  }
  return broadDirs(process.env, extra)
}

/**
 * 找正在运行的游戏进程，并给每个候选打分：
 *   3 = 名字是已知的游戏进程（内置清单 / 手动指定 / 之前学到的）
 *   2 = 在游戏文件夹里、不是启动器、占用内存大
 *   1 = 在游戏文件夹里、不是启动器、占用内存小（多半是辅助进程）
 *   0 = 启动器
 * 游戏文件夹以 \ 结尾比较（D:\Games\Foo 不会匹配 D:\Games\FooBar），桌面、下载等宽泛的文件夹不算游戏文件夹。
 */
async function detect(game) {
  if (!isWin) return null
  const folders = gameFolders(game, broad())
  const names = game.processNames || []
  const q = { names, dirs: folders }
  const r = await ps(
    `$q=${psValue(q)};` +
      `Get-Process | Where-Object { $p=$_; ($q.names -contains $p.ProcessName) -or ($p.Path -and ($q.dirs | Where-Object { $p.Path.ToLowerInvariant().StartsWith($_, [StringComparison]::Ordinal) })) } | Sort-Object WorkingSet64 -Descending | Select-Object -First 8 | ForEach-Object { "$($_.Id)|$($_.WorkingSet64)|$($_.ProcessName)|$($_.Path)" }`
  )
  const lower = new Set(names.map((n) => n.toLowerCase()))
  const fixed = new Set([...(game.mainExe ? [game.mainExe] : []), ...(game.exePaths || []).filter((p) => !(game.learnedExes || []).includes(p))].map((p) => p.split(/[\\/]/).pop().replace(/\.exe$/i, '').toLowerCase()))
  const learnedSet = new Set((game.learnedNames || []).map((n) => n.toLowerCase()).filter((n) => !fixed.has(n)))
  const list = r.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [pid, mem, name, ...rest] = l.split('|')
      const procPath = rest.join('|') || null
      const isLauncher = LAUNCHER_RE.test(name)
      const heavy = Number(mem) >= HEAVY
      // 自动学到的名字只有在“占用内存大”时才算数，防止之前误记的小助手进程（如 Games.exe）被当成游戏
      const learnedOnly = learnedSet.has(name.toLowerCase())
      const known = lower.has(name.toLowerCase()) && !isLauncher && (!learnedOnly || heavy)
      const inGame = known || inFolders(procPath, folders)
      const score = isLauncher ? 0 : known ? 3 : heavy ? 2 : 1
      return { pid: Number(pid), mem: Number(mem), name, path: procPath, isLauncher, known, heavy, score, inGame }
    })
    .filter((p) => p.inGame || lower.has(p.name.toLowerCase()))
  if (!list.length) return null
  list.sort((x, y) => y.score - x.score || y.mem - x.mem)
  return list[0]
}

/** 是否可以确定这就是游戏本体 */
const confident = (p) => p && !p.isLauncher && (p.known || p.heavy)

/** 记住真正的游戏主程序：只记“确定是游戏本体”的进程，避免误记启动器的小助手 */
async function learn(game, proc) {
  if (!confident(proc)) return false
  const meta = libraryStore.get().meta[game.id] || {}
  const names = new Set(meta.learnedNames || [])
  const exes = new Set(meta.learnedExes || [])
  const known = new Set([...(game.exePaths || [])].map((p) => p.toLowerCase()))
  let changed = false
  if (!(game.processNames || []).includes(proc.name) && !names.has(proc.name)) {
    names.add(proc.name)
    changed = true
  }
  if (proc.path && !known.has(proc.path.toLowerCase()) && !exes.has(proc.path)) {
    exes.add(proc.path)
    changed = true
    if (wantsGpu(game)) await setGpuPreference([proc.path])
  }
  if (changed) patchMeta(game.id, { learnedNames: [...names], learnedExes: [...exes] })
  return changed
}
function wantsGpu(game) {
  return current && current.settings.optimize.enabled && current.settings.optimize.nvidiaGpu && !game.skipOptimize
}

async function alive(name) {
  const r = await run('tasklist', ['/FI', `IMAGENAME eq ${name}.exe`, '/NH'])
  return r.stdout.toLowerCase().includes(`${name.toLowerCase()}.exe`)
}

/** 结束会话：恢复电源计划、重新打开关掉的程序、记录时长。endAt = 计到哪个时间点（超时结束时只算到提问那一刻） */
async function finish(reason, endAt) {
  if (!current) return
  const s = current
  current = null
  s.phase = 'ended'
  let restored = false
  if (s.settings.restoreAfter && s.restore) {
    try {
      await restorePower(s.restore)
      restored = true
    } catch {}
  }
  let reopened = 0
  if (s.settings.reopenApps !== false && s.closed?.length) {
    try {
      reopened = await reopenApps(s.closed)
    } catch {}
  }
  clearPending()
  let playedSec = 0
  if (s.runningSince) {
    playedSec = Math.max(0, Math.round(((endAt || Date.now()) - s.runningSince) / 1000))
    const prev = libraryStore.get().meta[s.game.id]?.playtimeSec || 0
    patchMeta(s.game.id, { playtimeSec: prev + playedSec })
  }
  s.emit({ phase: 'ended', reason, playedSec, restored, reopened })
}

export async function startSession(game, settings, emit) {
  if (current) throw Object.assign(new Error('busy'), { code: 'err.busy' })
  if (recovering) await recovering.catch(() => {})
  current = {
    game, settings, emit, phase: 'optimizing', startedAt: Date.now(),
    restore: null, closed: [], runningSince: 0, cancelled: false, ask: null, askAt: 0
  }
  const s = current
  emit({ phase: 'optimizing' })

  const res = await optimize(game, settings, (step) => emit({ phase: 'optimizing', step }), {
    onBattery: onBatteryNow(),
    onRestore: (restore) => {
      s.restore = restore
      savePending({ restore, gameId: game.id })
    },
    onClosed: (closed) => {
      s.closed = closed
      savePending({ closed, gameId: game.id })
    }
  })
  s.restore = res.restore || s.restore
  s.closed = res.closed?.length ? res.closed : s.closed
  if (s.cancelled) {
    // 优化进行中就结束了会话（托盘菜单）：优化可能在恢复之后才切换电源计划，这里再恢复一次
    if (settings.restoreAfter && s.restore) await restorePower(s.restore).catch(() => {})
    if (settings.reopenApps !== false && s.closed.length) await reopenApps(s.closed).catch(() => {})
    clearPending()
    return
  }

  s.phase = 'launching'
  emit({ phase: 'launching' })
  try {
    await launchGame(game)
  } catch (e) {
    emit({ phase: 'error', message: e.code ? msg(e.code) : msg('err.launch', { reason: String(e.message || e) }) })
    await finish('error')
    return
  }
  patchMeta(game.id, { lastPlayed: Date.now() })

  // 等待游戏进程出现（平台启动、更新、UAC 都可能比较慢）
  s.phase = 'waiting'
  emit({ phase: 'waiting' })
  let proc = null
  let candidate = null
  const deadline = Date.now() + 3 * 60 * 1000
  while (Date.now() < deadline && !s.cancelled) {
    await sleep(3000)
    const found = await detect(game)
    if (confident(found)) {
      proc = found
      break
    }
    // 只看到启动器或小助手进程 → 继续等游戏本体
    if (found && (!candidate || found.score >= candidate.score)) candidate = found
  }
  if (s.cancelled) return
  if (!proc) proc = (await detect(game)) || candidate
  if (!proc) {
    proc = await watchUnknown(s)
    if (!proc) return
  }
  await watchRunning(s, proc)
}

/**
 * 检测不到游戏进程：
 *  - 继续每 20 秒找一次，找到了就转为正常的“游戏中”
 *  - 过了设定的时间（默认 3 小时）问“还在玩吗？”，15 分钟没回应就自动结束并恢复设置
 */
async function watchUnknown(s) {
  s.phase = 'unknown'
  s.runningSince = Date.now()
  const hours = Number(s.settings.unknownTimeoutHours) || 0
  s.askAt = hours > 0 ? Date.now() + hours * HOUR : 0
  s.emit({ phase: 'unknown' })
  while (!s.cancelled) {
    await sleep(UNKNOWN_POLL)
    if (s.cancelled || current !== s) return null
    const found = await detect(s.game)
    if (confident(found)) {
      s.ask = null
      return found
    }
    const now = Date.now()
    if (s.askAt && now >= s.askAt && !s.ask) {
      s.ask = { at: now, autoEndAt: now + ASK_GRACE }
      s.emit({ phase: 'unknown', ask: true, autoEndAt: s.ask.autoEndAt })
    }
    if (s.ask && now >= s.ask.autoEndAt) {
      s.cancelled = true
      await finish('timeout', s.ask.at)
      return null
    }
  }
  return null
}

async function watchRunning(s, first) {
  let proc = first
  let learned = await learn(s.game, proc)
  s.phase = 'running'
  if (!s.runningSince) s.runningSince = Date.now()
  const report = (p) => s.emit({ phase: 'running', process: p.name, isLauncher: !confident(p), learned })
  report(proc)

  let misses = 0
  let tick = 0
  while (!s.cancelled) {
    await sleep(5000)
    if (s.cancelled) break
    tick++
    const sure = confident(proc)
    if (await alive(proc.name)) {
      misses = 0
      // 还没确定是游戏本体：每 5 秒重新找；确定后每 30 秒确认一次有没有更合适的进程
      if (!sure || tick % 6 === 0) {
        const best = await detect(s.game)
        if (best && best.name !== proc.name && best.score > proc.score) {
          proc = best
          if (await learn(s.game, proc)) learned = true
          report(proc)
        } else if (best && best.name === proc.name && !sure && confident(best)) {
          proc = best
          if (await learn(s.game, proc)) learned = true
          report(proc)
        }
      }
      continue
    }
    // 进程不见了：可能是“启动器 → 游戏本体”切换，重新找
    const again = await detect(s.game)
    if (again) {
      proc = again
      misses = 0
      if (await learn(s.game, proc)) learned = true
      report(proc)
      continue
    }
    if (++misses >= 2) break
  }
  if (!s.cancelled) await finish('exited')
}

/** “还在玩”：1 小时后再问 */
export function keepPlaying() {
  if (!current || current.phase !== 'unknown') return false
  current.ask = null
  current.askAt = Date.now() + HOUR
  current.emit({ phase: 'unknown', ask: false })
  return true
}

/** 用户手动结束会话（检测不到进程时，或想提前恢复设置） */
export async function endSession() {
  if (!current) return
  current.cancelled = true
  await finish('manual')
}
