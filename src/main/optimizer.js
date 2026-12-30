// 启动游戏前的“刷新电脑”优化，以及游戏结束后的恢复
// 每一步的结果用 { k, p } 形式的消息（语言文件里的 key + 参数）返回，界面按用户选的语言显示。
import fsp from 'fs/promises'
import os from 'os'
import path from 'path'
import { run, ps, psValue, isWin, sleep, isAdmin, inStore, openOutside, regImportOutside } from './sys.js'
import { stateStore } from './store.js'

const HIGH_PERF = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
const ULTIMATE = 'e9a42b02-d5df-448d-aa00-03f14749eb61'
const OVERLAY_BEST_PERF = 'ded574b5-45a0-4f42-8737-46345c09c238'
const OVERLAY_BALANCED = '00000000-0000-0000-0000-000000000000'
const GUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const GPU_KEY = 'Software\\Microsoft\\DirectX\\UserGpuPreferences'
const GPU_HIGH = 'GpuPreference=2;'
const hasHigh = (v) => /(^|;)GpuPreference=2;/.test(v || '')

const msg = (k, p) => ({ k, p })

/** 绝不结束的进程（系统关键 / 游戏平台 / 显卡驱动 / 本程序） */
export const PROTECTED = new Set(
  [
    'system', 'idle', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'svchost', 'dwm', 'explorer',
    'fontdrvhost', 'sihost', 'ctfmon', 'audiodg', 'conhost', 'runtimebroker', 'searchhost', 'startmenuexperiencehost',
    'shellexperiencehost', 'textinputhost', 'taskhostw', 'securityhealthservice', 'msmpeng', 'memory compression',
    'registry', 'spoolsv', 'wudfhost', 'dllhost', 'lsaiso', 'powershell', 'cmd',
    'steam', 'steamwebhelper', 'steamservice', 'epicgameslauncher', 'epicwebhelper', 'hoyoplay', 'launcher',
    'nvcontainer', 'nvdisplay.container', 'nvidia web helper', 'nvidia share', 'nvidia overlay', 'nvidia app',
    'radeonsoftware', 'amdrsserv', 'atiesrxx', 'atieclxx', 'omencommandcenter', 'hpomen',
    'levlo boost', 'levloboost', 'levlo play', 'levloplay', 'flowplay', 'electron'
  ].map((s) => s.toLowerCase())
)

export const procKey = (name) => String(name).replace(/\.exe$/i, '').toLowerCase()
export const isProtected = (name) => PROTECTED.has(procKey(name))

/** 正在运行的程序：名字（小写）→ 程序路径（拿不到路径时为空字符串） */
async function runningProcs() {
  const r = await ps('Get-Process | ForEach-Object { "$($_.ProcessName)|$($_.Path)" }')
  const map = new Map()
  for (const l of r.stdout.split(/\r?\n/)) {
    const i = l.indexOf('|')
    if (i <= 0) continue
    const name = l.slice(0, i).trim().toLowerCase()
    const p = l.slice(i + 1).trim()
    if (!map.has(name) || (!map.get(name) && p)) map.set(name, p)
  }
  return map
}

// ---------- 1. 结束后台程序 ----------
async function killBackground(settings, game) {
  const gameProcs = new Set((game.processNames || []).map(procKey))
  const targets = settings.killList
    .filter((k) => k.on && !isProtected(k.name) && !gameProcs.has(procKey(k.name)))
    .map((k) => procKey(k.name))
  if (!targets.length) return { status: 'skip', detail: msg('opt.kill.emptyList') }
  const running = await runningProcs()
  const hit = targets.filter((t) => running.has(t))
  if (!hit.length) return { status: 'done', detail: msg('opt.kill.noneRunning') }

  for (const t of hit) await run('taskkill', ['/IM', `${t}.exe`, '/T'], { timeout: 8000 })
  await sleep(1500)
  let still = await runningProcs()
  if (settings.optimize.forceKill) {
    for (const t of hit.filter((x) => still.has(x))) await run('taskkill', ['/IM', `${t}.exe`, '/T', '/F'], { timeout: 8000 })
    await sleep(500)
    still = await runningProcs()
  }
  // 记下关掉的程序在哪里，游戏结束后可以重新打开
  const closed = hit.filter((t) => !still.has(t)).map((t) => ({ name: t, path: running.get(t) || null }))
  // 商店（打包）应用：记下它的应用 ID，之后像开始菜单一样打开它（直接运行 WindowsApps 里的 exe 不行）
  const ids = await packagedIds(closed.filter((a) => isPackaged(a.path)).map((a) => a.path))
  for (const a of closed) {
    const fam = packageFamily(a.path)
    if (fam && ids.has(fam.toLowerCase())) a.aumid = ids.get(fam.toLowerCase())
  }
  const failed = hit.filter((t) => still.has(t))
  return {
    status: closed.length ? 'done' : 'fail',
    detail: [msg('opt.kill.closed', { n: closed.length }), failed.length ? msg('opt.kill.failed', { n: failed.length }) : null],
    closed
  }
}

// ---------- 重新打开关掉的程序 ----------
/** Windows 需要时会自己重新启动的程序：不用（也不该）由 Levlo 打开，否则可能把“手机连接”弹到最前面 */
const SELF_RESTARTING = new Set(['widgets', 'phoneexperiencehost', 'widgetservice', 'searchapp'])
const isPackaged = (p) => /\\windowsapps\\/i.test(p || '')
const AUMID_RE = /^[A-Za-z0-9.-]+_[a-z0-9]+![A-Za-z0-9.-]+$/

/** C:\Program Files\WindowsApps\MSTeams_24335.206_x64__8wekyb3d8bbwe\ms-teams.exe → MSTeams_8wekyb3d8bbwe */
export function packageFamily(p) {
  const m = String(p || '').match(/\\WindowsApps\\([^\\]+)\\/i)
  if (!m) return null
  const parts = m[1].split('_')
  if (parts.length < 5 || !parts[0] || !parts[parts.length - 1]) return null
  return `${parts[0]}_${parts[parts.length - 1]}`
}

/** 包系列名（小写）→ 开始菜单里的应用 ID（AUMID） */
async function packagedIds(paths) {
  const fams = [...new Set(paths.map(packageFamily).filter(Boolean))]
  const out = new Map()
  if (!fams.length || !isWin) return out
  const r = await ps(
    `$f=@(${psValue(fams)});Get-StartApps | ForEach-Object { $id=[string]$_.AppID;` +
      ` foreach($x in $f){ if($id.StartsWith($x + '!', [StringComparison]::OrdinalIgnoreCase)){ "$x|$id" } } }`
  )
  for (const l of r.stdout.split(/\r?\n/)) {
    const [fam, id] = l.trim().split('|')
    if (fam && id && AUMID_RE.test(id) && !out.has(fam.toLowerCase())) out.set(fam.toLowerCase(), id)
  }
  return out
}

/**
 * 游戏结束后重新打开之前关掉的程序：只打开现在没在运行、还找得到的。
 * 返回真正重新运行起来的数量（LB-26：不是“试过的”数量）。
 */
export async function reopenApps(closed, { waitMs = 6000 } = {}) {
  if (!isWin || !closed?.length) return 0
  const running = await runningProcs()
  const todo = []
  for (const app of closed) {
    const key = procKey(app?.name || '')
    if (!key || running.has(key) || SELF_RESTARTING.has(key)) continue
    if (app.aumid && AUMID_RE.test(app.aumid)) {
      todo.push({ key, aumid: app.aumid })
      continue
    }
    // 商店应用却没有应用 ID：直接运行它的 exe 多半会失败，不试
    if (!app.path || isPackaged(app.path)) continue
    try {
      await fsp.access(app.path)
    } catch {
      continue
    }
    todo.push({ key, path: app.path })
  }
  if (!todo.length) return 0
  const admin = await isAdmin()
  for (const it of todo) {
    if (it.aumid) {
      await run('explorer.exe', [`shell:AppsFolder\\${it.aumid}`], { timeout: 8000 })
    } else if (admin) {
      // 以管理员运行时，通过资源管理器打开 → 程序以普通权限运行，和用户自己打开时一样
      await run('explorer.exe', [it.path], { timeout: 8000 })
    } else if (inStore) {
      // Store 版：同样交给容器外的资源管理器，重新打开的程序不会算进 Levlo 的包
      await openOutside({ file: it.path, args: it.key === 'onedrive' ? '/background' : '' })
    } else {
      const args = it.key === 'onedrive' ? '/background' : ''
      await ps(
        `$a=${psValue({ file: it.path, args })};$p=@{ FilePath=$a.file };if($a.args){ $p.ArgumentList=$a.args };` +
          `try { Start-Process @p -ErrorAction Stop; 'ok' } catch { 'fail' }`
      )
    }
  }
  // 数一数哪些真的在运行了（程序启动需要一点时间，最多等 waitMs）
  const want = new Set(todo.map((x) => x.key))
  let n = 0
  const until = Date.now() + waitMs
  do {
    await sleep(1500)
    const now = await runningProcs()
    n = [...want].filter((k) => now.has(k)).length
  } while (n < want.size && Date.now() < until)
  return n
}

// ---------- 2. 电源计划 ----------
async function readOverlay() {
  const r = await ps(
    "(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes').ActiveOverlayAcPowerScheme"
  )
  const m = r.stdout.match(GUID_RE)
  return m ? m[0] : OVERLAY_BALANCED
}

async function boostPower(onRestore, { onBattery = false } = {}) {
  // 笔记本用电池时：高性能计划主要是更热、更耗电，Windows 也会限速 → 跳过，并提示插上电源
  if (onBattery) return { status: 'skip', detail: msg('opt.power.battery') }
  const cur = (await run('powercfg', ['/getactivescheme'])).stdout.match(GUID_RE)?.[0]
  const restore = { scheme: cur || null, overlay: await readOverlay() }
  // 先把原来的设置存到磁盘，再切换：就算之后程序或电脑崩溃，下次打开也能恢复
  onRestore?.(restore)
  const list = (await run('powercfg', ['/list'])).stdout
  const lines = list.split(/\r?\n/)
  const find = (re) => lines.find((l) => re.test(l))?.match(GUID_RE)?.[0]
  let target =
    find(new RegExp(ULTIMATE, 'i')) ||
    find(/卓越性能|ultimate performance|prestasi muktamad/i) ||
    find(new RegExp(HIGH_PERF, 'i')) ||
    find(/高性能|high performance|prestasi tinggi/i)

  if (!target) {
    // 很多笔记本默认只显示“平衡”，尝试把“高性能”计划复制出来
    const dup = await run('powercfg', ['-duplicatescheme', HIGH_PERF])
    target = dup.stdout.match(GUID_RE)?.[0]
  }

  let schemeOk = false
  let switched = false
  if (target && target.toLowerCase() !== (cur || '').toLowerCase()) {
    schemeOk = switched = (await run('powercfg', ['/setactive', target])).ok
  } else if (target) schemeOk = true

  // Windows 11 “电源模式 → 最佳性能”（现代待机机型上唯一有效的开关）
  const overlayWas = restore.overlay.toLowerCase() === OVERLAY_BEST_PERF
  const overlayOk = (await run('powercfg', ['/overlaysetactive', OVERLAY_BEST_PERF])).ok

  // 再存一次：记下 Levlo 切换到了哪个计划。崩溃后只在“现在用的还是这个计划”时才改回去（LB-25）
  restore.boosted = { scheme: switched ? target : null, overlay: overlayOk && !overlayWas ? OVERLAY_BEST_PERF : null }
  onRestore?.(restore)

  if (!schemeOk && !overlayOk) return { status: 'fail', detail: msg('opt.power.fail'), restore }
  return {
    status: 'done',
    detail: msg(schemeOk && overlayOk ? 'opt.power.both' : schemeOk ? 'opt.power.plan' : 'opt.power.mode'),
    restore
  }
}

export async function restorePower(restore) {
  if (!isWin || !restore) return
  if (restore.scheme) await run('powercfg', ['/setactive', restore.scheme])
  await run('powercfg', ['/overlaysetactive', restore.overlay || OVERLAY_BALANCED])
}

/**
 * 崩溃恢复用（LB-25）：只改回 Levlo 自己切换的、而且现在仍在使用的设置。
 * 用户之后自己换了电源计划或电源模式 → 不动。
 * 返回 true / false；记录里没有“切换到了哪个”（旧版本留下的）→ 返回 null，由调用方决定。
 */
export async function restorePowerIfOurs(restore) {
  if (!isWin || !restore) return false
  const b = restore.boosted
  if (!b) return null
  let changed = false
  if (b.scheme && restore.scheme) {
    const cur = (await run('powercfg', ['/getactivescheme'])).stdout.match(GUID_RE)?.[0]
    if (cur && cur.toLowerCase() === String(b.scheme).toLowerCase()) {
      changed = (await run('powercfg', ['/setactive', restore.scheme])).ok || changed
    }
  }
  if (b.overlay) {
    const ov = await readOverlay()
    if (ov.toLowerCase() === String(b.overlay).toLowerCase()) {
      changed = (await run('powercfg', ['/overlaysetactive', restore.overlay || OVERLAY_BALANCED])).ok || changed
    }
  }
  return changed
}

// ---------- 3. 内存 ----------
// C# 写在一行单引号字符串里（PowerShell 从标准输入按行读取）；只有真的要清理内存时才编译
const MEM_CS =
  'using System; using System.Diagnostics; using System.Runtime.InteropServices; ' +
  'public static class LevloMem { ' +
  '[DllImport("psapi.dll")] static extern bool EmptyWorkingSet(IntPtr h); ' +
  '[DllImport("ntdll.dll")] static extern uint NtSetSystemInformation(int cls, ref int info, int len); ' +
  '[DllImport("advapi32.dll", SetLastError=true)] static extern bool OpenProcessToken(IntPtr h, uint acc, out IntPtr tok); ' +
  '[DllImport("advapi32.dll", SetLastError=true)] static extern bool LookupPrivilegeValue(string sys, string name, out long luid); ' +
  '[StructLayout(LayoutKind.Sequential, Pack=1)] struct TP { public int Count; public long Luid; public int Attr; } ' +
  '[DllImport("advapi32.dll", SetLastError=true)] static extern bool AdjustTokenPrivileges(IntPtr tok, bool dis, ref TP n, int len, IntPtr p, IntPtr r); ' +
  'static bool Enable(string name) { IntPtr tok; if (!OpenProcessToken(Process.GetCurrentProcess().Handle, 0x28, out tok)) return false; ' +
  'TP tp = new TP(); tp.Count = 1; tp.Attr = 2; if (!LookupPrivilegeValue(null, name, out tp.Luid)) return false; ' +
  'if (!AdjustTokenPrivileges(tok, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero)) return false; return Marshal.GetLastWin32Error() == 0; } ' +
  'public static int Trim(int[] ids) { int n = 0; foreach (int id in ids) { try { using (Process p = Process.GetProcessById(id)) { if (EmptyWorkingSet(p.Handle)) n++; } } catch {} } return n; } ' +
  'public static bool PurgeStandby() { if (!Enable("SeProfileSingleProcessPrivilege")) return false; int cmd = 4; return NtSetSystemInformation(80, ref cmd, 4) == 0; } ' +
  '}'

/**
 * 清空待机内存（管理员）+ 可选：压缩后台程序的内存。
 * 压缩只针对用户自己会话里、占用 64MB 以上、不在保护名单里、也不是这个游戏的程序。
 */
async function freeMemory(settings, game) {
  const admin = await isAdmin()
  const trim = !!settings.optimize.trimApps
  if (!admin && !trim) return { status: 'skip', detail: msg('opt.mem.needAdmin') }
  const exclude = [...PROTECTED, ...(game.processNames || []).map(procKey)]
  const before = os.freemem()
  const r = await ps(
    `Add-Type -TypeDefinition '${MEM_CS}';` +
      `$t=0;if(${trim ? '$true' : '$false'}){$ex=${psValue(exclude)};` +
      `$ids=[int[]]@(Get-Process | Where-Object { $_.SessionId -ne 0 -and $_.Id -ne $PID -and $_.WorkingSet64 -gt 64MB -and ($ex -notcontains $_.ProcessName.ToLower()) } | ForEach-Object { $_.Id });` +
      `$t=[LevloMem]::Trim($ids)};` +
      `$p=$false;if(${admin ? '$true' : '$false'}){$p=[LevloMem]::PurgeStandby()};Write-Output "$t|$p"`,
    60000
  )
  await sleep(800)
  const freed = Math.max(0, os.freemem() - before)
  const [trimmed, purged] = r.stdout.trim().split('|')
  const parts = [msg('opt.mem.freed', { gb: (freed / 1024 ** 3).toFixed(2) })]
  if (trim) parts.push(msg('opt.mem.trimmed', { n: Number(trimmed) || 0 }))
  if (!admin) parts.push(msg('opt.mem.standbyNeedsAdmin'))
  else if (purged !== 'True') parts.push(msg('opt.mem.standbyFail'))
  return { status: r.ok || freed > 0 ? 'done' : 'fail', detail: parts }
}

// ---------- 4. 临时文件 ----------
const DAY = 24 * 3600 * 1000
const stamp = (st) => Math.max(st.mtimeMs || 0, st.birthtimeMs || 0, st.ctimeMs || 0)

/**
 * 文件夹里最新的文件时间（创建 / 修改时间取较新的那个：安装程序解压出来的文件常保留旧的修改时间）。
 * 文件太多、太深或读不了 → 返回 Infinity（= 不确定，不删）。
 */
async function newestInside(dir, budget) {
  let newest = 0
  const stack = [[dir, 0]]
  while (stack.length) {
    const [d, depth] = stack.pop()
    let entries
    try {
      entries = await fsp.readdir(d, { withFileTypes: true })
    } catch {
      return Infinity
    }
    for (const e of entries) {
      if (--budget.left < 0 || Date.now() > budget.until) return Infinity
      const p = path.join(d, e.name)
      let st
      try {
        st = await fsp.lstat(p)
      } catch {
        return Infinity
      }
      newest = Math.max(newest, stamp(st))
      if (e.isDirectory()) {
        if (depth >= 6) return Infinity
        stack.push([p, depth + 1])
      }
    }
  }
  return newest
}

export async function cleanTemp({ dir = os.tmpdir(), now = Date.now(), maxMs = 6000 } = {}) {
  const cutoff = now - DAY
  const until = Date.now() + maxMs
  let count = 0
  let bytes = 0
  let skipped = 0
  let entries = []
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true })
  } catch {
    return { count, bytes, skipped }
  }
  for (const e of entries) {
    if (Date.now() > until) break
    const p = path.join(dir, e.name)
    try {
      const st = await fsp.lstat(p)
      if (stamp(st) > cutoff) continue
      if (e.isDirectory()) {
        // 文件夹：里面任何一个文件是最近 24 小时内的（例如正在运行的安装程序），整个文件夹都不动
        const newest = await newestInside(p, { left: 3000, until })
        if (newest > cutoff) {
          skipped++
          continue
        }
      }
      await fsp.rm(p, { recursive: true, force: true, maxRetries: 0 })
      count++
      if (st.isFile()) bytes += st.size
    } catch {}
  }
  return { count, bytes, skipped }
}

async function tempStep() {
  const r = await cleanTemp()
  return {
    status: 'done',
    detail: r.count ? msg('opt.temp.done', { n: r.count, mb: Math.round(r.bytes / 1048576) }) : msg('opt.temp.none')
  }
}

// ---------- 5. DNS ----------
async function flushDns() {
  const r = await run('ipconfig', ['/flushdns'])
  return { status: r.ok ? 'done' : 'fail', detail: msg(r.ok ? 'opt.dns.done' : 'opt.dns.fail') }
}

// ---------- 6. 独立显卡 ----------
/** Levlo 写进 Windows 图形设置的程序：path（小写）→ { path, prev }，prev 是原来的值（没有则为 null） */
function trackedGpu() {
  const list = stateStore.get().gpuAdded
  return Array.isArray(list) ? list : []
}

/** 记下 Levlo 改过的程序和原来的值，“撤销显卡设置”时用 */
function recordGpuAdded(changed) {
  if (!changed.length) return
  stateStore.update((d) => {
    const list = Array.isArray(d.gpuAdded) ? d.gpuAdded : []
    const have = new Set(list.map((e) => e.path.toLowerCase()))
    for (const c of changed) if (!have.has(c.path.toLowerCase())) list.push(c)
    d.gpuAdded = list
  })
}

/** 加上 GpuPreference=2;（和下面 PowerShell 里的写法一样：已有 GpuPreference=N; 就替换，没有就接在后面） */
export const withHighGpu = (cur) =>
  /GpuPreference=\d;/.test(cur) ? cur.replace(/GpuPreference=\d;/g, GPU_HIGH) : (cur.replace(/;+$/, '') + ';' + GPU_HIGH).replace(/^;+/, '')

/** 这些程序现在的显卡设置：Map(小写路径 → 值)，没有设置就是 '' */
async function readGpuValues(paths) {
  const r = await ps(
    `$rk=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${GPU_KEY}');` +
      `foreach($p in ${psValue(paths)}){ $v=''; if($rk){ $v=[string]$rk.GetValue($p) }; "$v\`t$p" };if($rk){ $rk.Close() }`
  )
  const out = new Map()
  for (const l of r.stdout.split(/\r?\n/)) {
    const i = l.indexOf('\t')
    if (i < 0) continue
    out.set(l.slice(i + 1).trim().toLowerCase(), l.slice(0, i).trim())
  }
  return out
}

/** Store 版：reg.exe 在容器外面写，写完要一会儿。最多等 waitMs，返回已经变成想要的值的那些 */
async function waitGpuValues(want, waitMs = 6000) {
  const until = Date.now() + waitMs
  for (;;) {
    const now = await readGpuValues(want.map((w) => w.name))
    const done = want.filter((w) => (now.get(w.name.toLowerCase()) || '') === (w.data ?? ''))
    if (done.length === want.length || Date.now() >= until) return done
    await sleep(400)
  }
}

/** Store 版的 setGpuPreference：先读出原来的值，算好新值，交给容器外的 reg.exe 写，再读一次确认 */
async function setGpuPreferenceStore(paths, waitMs) {
  const cur = await readGpuValues(paths)
  const want = []
  for (const p of paths) {
    const c = cur.get(p.toLowerCase()) || ''
    const n = withHighGpu(c)
    if (n !== c) want.push({ name: p, data: n, prev: c || null })
  }
  if (want.length) {
    if (!(await regImportOutside(GPU_KEY, want))) return { status: 'fail', detail: msg('opt.gpu.fail') }
    const done = await waitGpuValues(want, waitMs)
    recordGpuAdded(done.map((w) => ({ path: w.name, prev: w.prev })))
    if (!done.length) return { status: 'fail', detail: msg('opt.gpu.fail') }
  }
  return { status: 'done', detail: msg('opt.gpu.done', { n: paths.length }) }
}

export async function setGpuPreference(exePaths, { waitMs } = {}) {
  const paths = [...new Set((exePaths || []).filter(Boolean))]
  if (!paths.length) return { status: 'skip', detail: msg('opt.gpu.noExe') }
  if (inStore) return setGpuPreferenceStore(paths, waitMs)
  // 用 .NET 的注册表接口：路径里的 [ ] 不会被当成通配符。
  // Windows 11 把多个设置写在同一个值里（如 "SwapEffectUpgradeEnable=1;GpuPreference=1;"），只改 GpuPreference 那一段。
  const r = await ps(
    `$rk=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('${GPU_KEY}');$n=0;` +
      `foreach($p in ${psValue(paths)}){ $cur=[string]$rk.GetValue($p); $n++;` +
      ` if($cur -match 'GpuPreference=\\d;'){ $new=$cur -replace 'GpuPreference=\\d;','${GPU_HIGH}' } else { $new=($cur.TrimEnd(';') + ';${GPU_HIGH}').TrimStart(';') };` +
      ` if($new -ne $cur){ $rk.SetValue($p,$new); "SET\`t$cur\`t$p" } };` +
      `$rk.Close();"COUNT\`t$n"`
  )
  const out = r.stdout.split(/\r?\n/).map((l) => l.split('\t'))
  const n = Number(out.find((x) => x[0] === 'COUNT')?.[1]) || 0
  const changed = out.filter((x) => x[0] === 'SET' && x[2]).map((x) => ({ path: x.slice(2).join('\t').trim(), prev: x[1] || null }))
  recordGpuAdded(changed)
  return { status: n ? 'done' : 'fail', detail: n ? msg('opt.gpu.done', { n }) : msg('opt.gpu.fail') }
}

/**
 * “撤销显卡设置”会处理的项目：Levlo 记录过的，加上游戏库里的程序被设成“高性能”的（旧版本没有记录）。
 * 返回 [{ path, prev }]
 */
export async function listGpuEntries(libraryExes = []) {
  if (!isWin) return []
  const r = await ps(
    `$rk=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${GPU_KEY}');` +
      `if($rk){ foreach($n in $rk.GetValueNames()){ "$($rk.GetValue($n))\`t$n" }; $rk.Close() }`
  )
  const values = new Map()
  for (const l of r.stdout.split(/\r?\n/)) {
    const i = l.indexOf('\t')
    if (i < 0) continue
    values.set(l.slice(i + 1).trim().toLowerCase(), { path: l.slice(i + 1).trim(), value: l.slice(0, i).trim() })
  }
  const out = new Map()
  for (const t of trackedGpu()) {
    const v = values.get(t.path.toLowerCase())
    if (v && hasHigh(v.value)) out.set(t.path.toLowerCase(), { path: v.path, prev: t.prev || null })
  }
  for (const p of libraryExes) {
    const v = p && values.get(String(p).toLowerCase())
    if (v && hasHigh(v.value) && !out.has(v.path.toLowerCase())) out.set(v.path.toLowerCase(), { path: v.path, prev: null })
  }
  return [...out.values()]
}

/** 撤销：改回原来的值；原来没有就只去掉 GpuPreference=2;（保留 Windows 的其他设置），并清空记录 */
/** Store 版的撤销：算好每个程序要改回的值（或删掉），交给容器外的 reg.exe，再读一次确认 */
async function undoGpuStore(entries, waitMs) {
  const cur = await readGpuValues(entries.map((e) => e.path))
  const want = []
  for (const e of entries) {
    const v = cur.get(e.path.toLowerCase()) || ''
    if (!hasHigh(v)) continue
    if (e.prev) want.push({ name: e.path, data: String(e.prev) })
    else {
      const rest = v.replace(/GpuPreference=2;/g, '')
      want.push({ name: e.path, data: rest.replace(/^;+|;+$/g, '') ? rest : null })
    }
  }
  if (!want.length || !(await regImportOutside(GPU_KEY, want))) return 0
  return (await waitGpuValues(want, waitMs)).length
}

export async function undoGpuPreference(entries, { waitMs } = {}) {
  if (!isWin || !entries?.length) return 0
  if (inStore) {
    const n = await undoGpuStore(entries, waitMs)
    const done = new Set(entries.map((e) => e.path.toLowerCase()))
    stateStore.update((d) => {
      d.gpuAdded = (Array.isArray(d.gpuAdded) ? d.gpuAdded : []).filter((e) => !done.has(e.path.toLowerCase()))
    })
    return n
  }
  const r = await ps(
    `$rk=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${GPU_KEY}',$true);$n=0;` +
      `if($rk){ foreach($e in ${psValue(entries)}){ $v=[string]$rk.GetValue($e.path); if($v -match '(^|;)GpuPreference=2;'){` +
      ` if($e.prev){ $rk.SetValue($e.path,[string]$e.prev) } else { $rest=$v -replace 'GpuPreference=2;','';` +
      ` if($rest.Trim(';')){ $rk.SetValue($e.path,$rest) } else { $rk.DeleteValue($e.path,$false) } }; $n++ } }; $rk.Close() };Write-Output $n`
  )
  const done = new Set(entries.map((e) => e.path.toLowerCase()))
  stateStore.update((d) => {
    d.gpuAdded = (Array.isArray(d.gpuAdded) ? d.gpuAdded : []).filter((e) => !done.has(e.path.toLowerCase()))
  })
  return parseInt(r.stdout.trim(), 10) || 0
}

/**
 * 依次执行优化，每一步通过 onStep 回传进度：{ key, status, detail }
 * hooks.onRestore(restore)：拿到原来的电源设置时立即调用（用于存盘）
 * hooks.onClosed(apps)：关掉了哪些程序
 */
export async function optimize(game, settings, onStep, hooks = {}) {
  const o = settings.optimize
  const steps = [
    { key: 'kill', on: o.killBackground, fn: () => killBackground(settings, game) },
    { key: 'power', on: o.powerPlan, fn: () => boostPower(hooks.onRestore, { onBattery: !!hooks.onBattery }) },
    { key: 'memory', on: o.memory || o.trimApps, fn: () => freeMemory(settings, game) },
    // Store 版不清理临时文件：MSIX 包里删 AppData 的文件，可能只是在包自己的视图里删掉，真正的文件还在
    { key: 'temp', on: o.cleanTemp && !inStore, fn: tempStep },
    { key: 'dns', on: o.flushDns, fn: flushDns },
    { key: 'gpu', on: o.nvidiaGpu, fn: () => setGpuPreference(game.exePaths) }
  ]
  const result = { restore: null, closed: [] }
  for (const s of steps) {
    if (!s.on || !o.enabled || game.skipOptimize) {
      onStep({ key: s.key, status: 'skip', detail: msg('opt.off') })
      continue
    }
    onStep({ key: s.key, status: 'run' })
    if (!isWin) {
      await sleep(400)
      onStep({ key: s.key, status: 'done', detail: msg('opt.demo') })
      continue
    }
    try {
      const r = await s.fn()
      if (s.key === 'power') result.restore = r.restore
      if (s.key === 'kill' && r.closed?.length) {
        result.closed = r.closed
        hooks.onClosed?.(r.closed)
      }
      onStep({ key: s.key, status: r.status, detail: r.detail })
    } catch (e) {
      onStep({ key: s.key, status: 'fail', detail: String(e.message || e) })
    }
  }
  return result
}

/** 当前占用内存最多的程序（设置页“从运行中添加”） */
export async function topProcesses() {
  const r = await ps(
    'Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ n = $_.Name; m = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum } } | Sort-Object m -Descending | Select-Object -First 40 | ConvertTo-Json -Compress'
  )
  let list = []
  try {
    list = JSON.parse(r.stdout.trim() || '[]')
  } catch {}
  if (!Array.isArray(list)) list = [list]
  return list
    .filter((p) => p && p.n && !isProtected(p.n))
    .slice(0, 25)
    .map((p) => ({ name: `${p.n}.exe`, mb: Math.round((p.m || 0) / 1024 / 1024) }))
}
