// 游戏运行时的实时性能数据。设计原则：尽量不抢游戏的资源。
//  - CPU / 内存：直接用 Node 的 os 模块计算，不启动任何进程
//  - 显卡：有 NVIDIA 显卡时启动一个常驻的 nvidia-smi（每 2 秒输出一行），否则用同一个常驻 PowerShell 每 6 秒读一次 Windows 的 GPU 计数器
//  - 游戏进程占用：同一个常驻 PowerShell 每 2 秒读一次 Get-Process
// 整个会话只有 1~2 个后台进程，游戏结束时全部关闭。
import os from 'os'
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { isWin, psValue, psSpawn } from './sys.js'

const INTERVAL = 2000
const KEEP = 90 // 图表保留最近 90 个点（3 分钟）

function findNvidiaSmi() {
  if (!isWin) return null
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  return [path.join(sys, 'System32', 'nvidia-smi.exe'), path.join(pf, 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe')].find((p) =>
    fs.existsSync(p)
  ) || null
}

function cpuTimes() {
  let idle = 0
  let total = 0
  for (const c of os.cpus()) {
    for (const v of Object.values(c.times)) total += v
    idle += c.times.idle
  }
  return { idle, total }
}

// 常驻 PowerShell：每 2 秒读取游戏进程的内存 / CPU 时间；没有 nvidia-smi 时每 6 秒读一次 GPU 3D 引擎占用
// （WMI 的 GPU 计数器查询比较重，没必要和其他数据一样频繁）
export const GPU_EVERY = 3
export function psLoopScript(names, wantGpu) {
  return (
    `$q=${psValue({ names })};$gpu=${wantGpu ? '$true' : '$false'};$i=0;$g=-1;` +
    `while($true){` +
    `$p=@(Get-Process -Name $q.names -ErrorAction SilentlyContinue);` +
    `$ws=0;$ms=0;foreach($x in $p){$ws+=$x.WorkingSet64;try{$ms+=$x.TotalProcessorTime.TotalMilliseconds}catch{}};` +
    // WMI 类名不随系统语言变化（Get-Counter 的计数器名在中文 Windows 上是中文，容易失败）
    `if($gpu -and ($i % ${GPU_EVERY}) -eq 0){try{$s=Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop | Where-Object { $_.Name -like '*engtype_3D' };` +
    `$by=@{};foreach($c in $s){$k=($c.Name -replace '.*(luid_0x[0-9a-fA-F]+_0x[0-9a-fA-F]+).*','$1');$by[$k]=[double]$by[$k]+[double]$c.UtilizationPercentage};` +
    `$g=[math]::Min(100,[math]::Round((($by.Values|Measure-Object -Maximum).Maximum),1))}catch{$g=-1}};$i++;` +
    // 用固定的数字格式输出 JSON（有些系统语言把小数点写成逗号）
    `[Console]::Out.WriteLine([string]::Format([Globalization.CultureInfo]::InvariantCulture,'{{"n":{0},"ws":{1},"ms":{2},"gpu":{3}}}',$p.Count,$ws,[math]::Round($ms),$g));` +
    `[Console]::Out.Flush();Start-Sleep -Milliseconds ${INTERVAL}}`
  )
}

function psLoop(names, wantGpu) {
  return psSpawn(psLoopScript(names, wantGpu))
}

function lines(stream, onLine) {
  let buf = ''
  stream.setEncoding('utf8')
  stream.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (l) onLine(l)
    }
  })
}

class Metrics {
  constructor() {
    this.listeners = new Set()
    this.timer = null
    this.children = []
    this.reset()
  }

  reset() {
    this.names = []
    this.gpu = null // { util, temp, memUsed, memTotal, power, name }
    this.game = null // { n, ws, cpu }
    this.lastGameMs = null
    this.history = { cpu: [], gpu: [], ram: [], game: [] }
    this.summary = { samples: 0, cpuSum: 0, gpuSum: 0, gpuN: 0, peakTemp: 0, peakGameMem: 0, peakRam: 0 }
    this.prevCpu = null
    this.startedAt = 0
  }

  on(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  get running() {
    return !!this.timer
  }

  start(names = []) {
    if (this.timer) return this.setTarget(names)
    this.reset()
    this.startedAt = Date.now()
    this.names = names
    this.prevCpu = cpuTimes()
    this.smi = findNvidiaSmi()
    if (this.smi) this.startSmi()
    this.startPs()
    this.timer = setInterval(() => this.tick(), INTERVAL)
    this.tick()
  }

  setTarget(names = []) {
    const clean = [...new Set(names.filter(Boolean).map((n) => n.replace(/\.exe$/i, '')))]
    if (clean.join('|') === this.names.join('|')) return
    this.names = clean
    if (!this.timer) return // 没在采集（例如在设置里关掉了性能数据）：只记下名字
    this.lastGameMs = null
    // 进程名变了：重启读取游戏进程的 PowerShell
    this.killChild('ps')
    this.startPs()
  }

  startSmi() {
    try {
      const c = spawn(
        this.smi,
        ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,name', '--format=csv,noheader,nounits', `-lms`, String(INTERVAL)],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      )
      c.kind = 'smi'
      c.on('error', () => (this.smi = null))
      lines(c.stdout, (l) => {
        const [util, temp, used, total, power, ...name] = l.split(',').map((x) => x.trim())
        const num = (x) => (Number.isFinite(+x) ? +x : null)
        if (num(util) == null) return
        this.gpu = { util: num(util), temp: num(temp), memUsed: num(used), memTotal: num(total), power: num(power), name: name.join(',') }
      })
      this.children.push(c)
    } catch {
      this.smi = null
    }
  }

  startPs() {
    if (!isWin) return
    try {
      const c = psLoop(this.names.length ? this.names : ['__none__'], !this.smi)
      c.kind = 'ps'
      lines(c.stdout, (l) => {
        let d
        try {
          d = JSON.parse(l)
        } catch {
          return
        }
        const now = Date.now()
        let cpu = null
        if (this.lastGameMs && d.n > 0) {
          const dt = now - this.lastGameMs.t
          if (dt > 0) cpu = Math.max(0, Math.min(100, ((d.ms - this.lastGameMs.ms) / (dt * os.cpus().length)) * 100))
        }
        this.lastGameMs = d.n > 0 ? { t: now, ms: d.ms } : null
        this.game = d.n > 0 ? { n: d.n, mem: d.ws, cpu } : null
        if (!this.smi && d.gpu >= 0) this.gpu = { ...(this.gpu || {}), util: d.gpu }
      })
      this.children.push(c)
    } catch {}
  }

  killChild(kind) {
    this.children = this.children.filter((c) => {
      if (kind && c.kind !== kind) return true
      try {
        c.kill()
      } catch {}
      return false
    })
  }

  tick() {
    const now = cpuTimes()
    const p = this.prevCpu
    this.prevCpu = now
    const dTotal = now.total - p.total
    const cpu = dTotal > 0 ? Math.max(0, Math.min(100, (1 - (now.idle - p.idle) / dTotal) * 100)) : 0
    const total = os.totalmem()
    const used = total - os.freemem()
    const sample = {
      t: Date.now(),
      elapsed: Math.round((Date.now() - this.startedAt) / 1000),
      cpu: Math.round(cpu),
      cpuModel: os.cpus()[0]?.model?.replace(/\s+/g, ' ').trim(),
      cores: os.cpus().length,
      ram: { used, total, pct: Math.round((used / total) * 100) },
      gpu: this.gpu ? { ...this.gpu } : null,
      game: this.game ? { ...this.game, cpu: this.game.cpu == null ? null : Math.round(this.game.cpu) } : null,
      names: this.names
    }
    const h = this.history
    const push = (k, v) => {
      h[k].push(v)
      if (h[k].length > KEEP) h[k].shift()
    }
    push('cpu', sample.cpu)
    push('gpu', sample.gpu?.util ?? null)
    push('ram', sample.ram.pct)
    push('game', sample.game ? Math.round(sample.game.mem / 1048576) : null)
    sample.history = { cpu: [...h.cpu], gpu: [...h.gpu], ram: [...h.ram], game: [...h.game] }

    const s = this.summary
    s.samples++
    s.cpuSum += sample.cpu
    if (sample.gpu?.util != null) {
      s.gpuSum += sample.gpu.util
      s.gpuN++
    }
    if (sample.gpu?.temp) s.peakTemp = Math.max(s.peakTemp, sample.gpu.temp)
    if (sample.game?.mem) s.peakGameMem = Math.max(s.peakGameMem, sample.game.mem)
    s.peakRam = Math.max(s.peakRam, sample.ram.pct)

    this.last = sample
    for (const fn of this.listeners) {
      try {
        fn(sample)
      } catch {}
    }
  }

  /** 停止并返回本次会话的概况 */
  stop() {
    if (!this.timer) {
      this.killChild()
      return null
    }
    clearInterval(this.timer)
    this.timer = null
    this.killChild()
    const s = this.summary
    const out = s.samples
      ? {
          avgCpu: Math.round(s.cpuSum / s.samples),
          avgGpu: s.gpuN ? Math.round(s.gpuSum / s.gpuN) : null,
          peakTemp: s.peakTemp || null,
          peakGameMem: s.peakGameMem || null,
          peakRam: s.peakRam || null
        }
      : null
    this.last = null
    return out
  }
}

export const metrics = new Metrics()
