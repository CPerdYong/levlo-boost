// 系统命令工具：统一封装 execFile / PowerShell（UTF-8 输出，避免中文路径乱码）
import { execFile, spawn } from 'child_process'
import fs from 'fs'
import path from 'path'

export const isWin = process.platform === 'win32'
// Microsoft Store 版（MSIX 包）：Electron 会把 process.windowsStore 设成 true
export const inStore = isWin && !!process.windowsStore

export function run(cmd, args = [], opts = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      cmd,
      args,
      {
        windowsHide: true,
        timeout: opts.timeout || 20000,
        maxBuffer: 32 * 1024 * 1024,
        encoding: 'utf8'
      },
      (err, stdout, stderr) =>
        resolve({
          ok: !err,
          code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          stdout: stdout || '',
          stderr: stderr || ''
        })
    )
    if (opts.input != null) {
      child.stdin.on('error', () => {})
      child.stdin.end(opts.input)
    } else child.stdin?.end()
  })
}

/** 把 JS 值安全地传给 PowerShell：base64(JSON) → 在脚本里解码，杜绝注入与转义问题（也让脚本本身保持纯 ASCII） */
export function psValue(value) {
  const b64 = Buffer.from(JSON.stringify(value), 'utf8').toString('base64')
  return `([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')) | ConvertFrom-Json)`
}

const PS_PREFIX = "$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;"
// 脚本从标准输入传给 PowerShell（-Command -）：不写临时 .ps1、不用 -ExecutionPolicy Bypass、也不用 -EncodedCommand，
// 这几种写法都是杀毒软件常见的可疑特征。
export const PS_ARGS = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '-']

/**
 * 整理成一行：从标准输入读取时 PowerShell 按行执行，多行语句容易被拆开。
 * 所有脚本都用 ; 分隔语句；动态内容一律经过 psValue，所以脚本只含 ASCII（标准输入用的是系统代码页）。
 */
export function psLine(script) {
  const line = (PS_PREFIX + script).replace(/\s*\r?\n\s*/g, ' ').trim()
  if (/[^\x00-\x7f]/.test(line)) throw new Error('PowerShell script must be ASCII; pass values through psValue()')
  return line + '\n'
}

export function ps(script, timeout = 30000) {
  if (!isWin) return Promise.resolve({ ok: false, code: 1, stdout: '', stderr: 'not windows' })
  let input
  try {
    input = psLine(script)
  } catch (e) {
    return Promise.resolve({ ok: false, code: 1, stdout: '', stderr: String(e.message || e) })
  }
  return run('powershell.exe', PS_ARGS, { timeout, input })
}

/** 常驻的 PowerShell（性能数据采集用）：同样从标准输入读取脚本 */
export function psSpawn(script) {
  const child = spawn('powershell.exe', PS_ARGS, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
  child.stdin.on('error', () => {})
  child.stdin.end(psLine(script))
  return child
}

export async function psJson(script, timeout) {
  const r = await ps(script, timeout)
  const t = r.stdout.trim()
  if (!t) return null
  try {
    return JSON.parse(t)
  } catch {
    return null
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let adminCache = null
export async function isAdmin() {
  if (!isWin) return false
  if (adminCache !== null) return adminCache
  const r = await ps(
    '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
  )
  adminCache = /true/i.test(r.stdout)
  return adminCache
}

/**
 * Store 版：放给资源管理器打开的快捷方式和注册表文件的文件夹（C:\ProgramData\Levlo Boost）。
 * 不能放在 AppData（包括 %TEMP%）：MSIX 会把包新写进 AppData 的文件藏到包自己的私有文件夹，
 * 资源管理器在真正的位置找不到它们。AppData 以外、用户有权限写的地方不受影响。
 */
export function outsideDir() {
  return path.join(process.env.ProgramData || process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'Levlo Boost')
}

const OUTSIDE_FILE = /^(open|reg)-\d+-\d+\.(lnk|reg)$/
let outsideSeq = 0

/** 建好文件夹，并清掉之前留下的（超过 10 分钟的）快捷方式和注册表文件 */
function prepOutsideDir() {
  const dir = outsideDir()
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) {
    if (!OUTSIDE_FILE.test(f)) continue
    const p = path.join(dir, f)
    try {
      if (Date.now() - fs.statSync(p).mtimeMs > 10 * 60 * 1000) fs.rmSync(p, { force: true })
    } catch {}
  }
  return dir
}

const outsideName = (kind, ext) => `${kind}-${Date.now()}-${++outsideSeq}.${ext}`

/**
 * Store 版专用：让 Windows 资源管理器（在 Levlo 的 MSIX 容器外面）去打开程序。
 * 这样游戏和重新打开的后台程序不会算进 Levlo 的包里：Levlo 更新或卸载时不会被一起关掉，
 * 反作弊程序看到的也是普通启动。参数和工作文件夹放进一个快捷方式（.lnk），再让资源管理器打开它；
 * 需要管理员的游戏照常弹出 UAC。minimized：窗口最小化启动（给 reg.exe 这种一闪而过的命令行程序用）。
 * 成功交给资源管理器就返回 true（资源管理器本身不回报结果）。
 */
export async function openOutside({ file, args = '', cwd = '', minimized = false }) {
  if (!isWin || !file) return false
  let dir
  try {
    dir = prepOutsideDir()
  } catch {
    return false
  }
  const lnk = path.join(dir, outsideName('open', 'lnk'))
  const r = await ps(
    `$a=${psValue({ lnk, file, args, cwd, min: !!minimized })};` +
      `$s=(New-Object -ComObject WScript.Shell).CreateShortcut($a.lnk);` +
      `$s.TargetPath=$a.file;` +
      `if($a.args){ $s.Arguments=$a.args };` +
      `if($a.cwd -and (Test-Path -LiteralPath $a.cwd)){ $s.WorkingDirectory=$a.cwd } else { $s.WorkingDirectory=(Split-Path -Parent $a.file) };` +
      `if($a.min){ $s.WindowStyle=7 };` +
      `$s.Save();if(Test-Path -LiteralPath $a.lnk){ 'ok' }`
  )
  if (!/ok/.test(r.stdout)) return false
  await run('explorer.exe', [lnk], { timeout: 8000 })
  return true
}

/** .reg 文件里字符串的写法：反斜杠和引号前面加反斜杠 */
export const regText = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')

/**
 * Store 版专用：在容器外面改 HKEY_CURRENT_USER 下的值。
 * 包里直接写 HKCU 会被 MSIX 写进包自己的私有副本，Windows 和游戏都读不到；
 * 所以写一个 .reg 文件，让资源管理器（容器外）用 reg.exe import 导入。
 * values：[{ name, data }]，data 为 null 表示删掉这个值。只是交出去，不等结果：调用的地方自己再读一次确认。
 */
export async function regImportOutside(key, values) {
  if (!isWin || !values?.length) return false
  let file
  try {
    file = path.join(prepOutsideDir(), outsideName('reg', 'reg'))
    const lines = ['Windows Registry Editor Version 5.00', '', `[HKEY_CURRENT_USER\\${key}]`]
    for (const v of values) lines.push(`"${regText(v.name)}"=${v.data == null ? '-' : `"${regText(v.data)}"`}`)
    fs.writeFileSync(file, '\ufeff' + lines.join('\r\n') + '\r\n', 'utf16le')
  } catch {
    return false
  }
  const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
  return openOutside({ file: reg, args: `import "${file}"`, minimized: true })
}
