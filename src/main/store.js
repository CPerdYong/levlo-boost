// 简单的 JSON 持久化：settings.json + library.json 存在 %APPDATA%/Levlo Boost（旧版 Levlo Play / FlowPlay 的数据会自动搬过来）
import fs from 'fs'
import path from 'path'
import { app } from 'electron'

export const DEFAULT_SETTINGS = {
  optimize: {
    enabled: true,
    killBackground: false, // 别人的电脑：默认不关任何程序，用户自己打开
    forceKill: false,
    powerPlan: true,
    memory: true, // 清空待机内存（需要管理员）
    trimApps: false, // 压缩后台程序的内存：可能让程序切回来时短暂卡顿，默认关闭
    cleanTemp: false,
    flushDns: true,
    nvidiaGpu: true
  },
  killList: [
    { name: 'OneDrive.exe', on: true },
    { name: 'ms-teams.exe', on: true },
    { name: 'Teams.exe', on: true },
    { name: 'Widgets.exe', on: true },
    { name: 'PhoneExperienceHost.exe', on: true },
    { name: 'GoogleDriveFS.exe', on: false },
    { name: 'Dropbox.exe', on: false },
    { name: 'Spotify.exe', on: false },
    { name: 'chrome.exe', on: false },
    { name: 'msedge.exe', on: false }
  ],
  welcomeSeen: false,
  tutorialDone: false, // 新手教程看过或跳过了（设置里可以再看一次）
  splash: true, // 启动动画
  language: 'auto', // auto = 跟随 Windows 显示语言；或 zh / en / ms
  restoreAfter: true,
  reopenApps: true, // 游戏结束后重新打开之前为游戏关闭的程序
  minimizeOnLaunch: true,
  closeAction: 'quit', // 点窗口的 ✕：quit = 退出（游戏进行中会先问）；tray = 留在托盘
  unknownTimeoutHours: 3, // 检测不到游戏进程时，多久后问“还在玩吗？”（0 = 不问）
  theme: 'night', // 界面主题，见 renderer/src/themes.js
  metrics: { enabled: true }, // 游戏运行时显示实时性能数据
  hud: { enabled: true, position: 'top-right', shortcut: 'CommandOrControl+Shift+H' }, // 游戏内置顶小窗；shortcut 为空 = 不注册快捷键
  sources: { steam: true, epic: true, hoyo: true, shortcuts: true },
  autoCategory: true // 自动分类：发行商 + Steam 商店的游戏类型（会向 Steam 商店查询游戏资料）
}

function file(name) {
  return path.join(app.getPath('userData'), name)
}

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(name, data) {
  const p = file(name)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = p + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, p)
}

function deepMerge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base
  if (base && typeof base === 'object') {
    const out = { ...base }
    for (const k of Object.keys(over || {})) out[k] = deepMerge(base[k], over[k])
    return out
  }
  return over === undefined ? base : over
}

export const settingsStore = {
  get() {
    return deepMerge(DEFAULT_SETTINGS, readJson('settings.json', {}))
  },
  set(next) {
    const merged = deepMerge(DEFAULT_SETTINGS, next)
    writeJson('settings.json', merged)
    return merged
  }
}

/**
 * state.json：需要在程序崩溃 / 电脑重启后仍然记得的东西
 *   pendingRestore: { restore, closedApps, gameId, at }  优化后、恢复前写入；正常结束会话时删除
 *   gpuAdded: [exe 路径]  Levlo 写进 Windows 图形设置的程序（“撤销显卡设置”只删这些）
 *   trayHintShown: 第一次关到托盘时提示过
 */
export const stateStore = {
  get() {
    const d = readJson('state.json', {})
    return d && typeof d === 'object' ? d : {}
  },
  update(fn) {
    const d = this.get()
    fn(d)
    writeJson('state.json', d)
    return d
  }
}

/**
 * library.json 结构：
 * { meta: { [gameId]: { name?, coverPath?, hidden?, skipOptimize?, playtimeSec, lastPlayed } },
 *   manual: [ game... ],      // 手动添加 / 从快捷方式挑选的游戏
 *   cache:  [ game... ] }     // 最近一次扫描结果（启动时先显示，后台再扫描）
 */
export const libraryStore = {
  get() {
    const d = readJson('library.json', {})
    return { meta: d.meta || {}, manual: d.manual || [], cache: d.cache || [], kept: d.kept || [], auto: d.auto || {} }
  },
  save(d) {
    writeJson('library.json', d)
  },
  update(fn) {
    const d = this.get()
    fn(d)
    this.save(d)
    return d
  }
}
