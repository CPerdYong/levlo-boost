// 系统命令工具：统一封装 execFile / PowerShell（UTF-8 输出，避免中文路径乱码）
import { execFile, spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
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
 * Store 版专用：让 Windows 资源管理器（在 Levlo 的 MSIX 容器外面）去打开程序。
 * 这样游戏和重新打开的后台程序不会算进 Levlo 的包里：Levlo 更新或卸载时不会被一起关掉，
 * 反作弊程序看到的也是普通启动。参数和工作文件夹放进一个临时快捷方式（.lnk），再让资源管理器打开它；
 * 需要管理员的游戏照常弹出 UAC。成功交给资源管理器就返回 true（资源管理器本身不回报结果）。
 */
export async function openOutside({ file, args = '', cwd = '' }) {
  if (!isWin || !file) return false
  const dir = path.join(os.tmpdir(), 'Levlo Boost')
  try {
    fs.mkdirSync(dir, { recursive: true })
    // 清掉之前留下的快捷方式（超过 10 分钟的）
    for (const f of fs.readdirSync(dir)) {
      if (!/^open-\d+\.lnk$/.test(f)) continue
      const p = path.join(dir, f)
      if (Date.now() - fs.statSync(p).mtimeMs > 10 * 60 * 1000) fs.rmSync(p, { force: true })
    }
  } catch {}
  const lnk = path.join(dir, `open-${Date.now()}.lnk`)
  const r = await ps(
    `$a=${psValue({ lnk, file, args, cwd })};` +
      `$s=(New-Object -ComObject WScript.Shell).CreateShortcut($a.lnk);` +
      `$s.TargetPath=$a.file;` +
      `if($a.args){ $s.Arguments=$a.args };` +
      `if($a.cwd -and (Test-Path -LiteralPath $a.cwd)){ $s.WorkingDirectory=$a.cwd } else { $s.WorkingDirectory=(Split-Path -Parent $a.file) };` +
      `$s.Save();if(Test-Path -LiteralPath $a.lnk){ 'ok' }`
  )
  if (!/ok/.test(r.stdout)) return false
  await run('explorer.exe', [lnk], { timeout: 8000 })
  return true
}
