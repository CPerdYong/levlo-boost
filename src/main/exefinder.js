// “查找游戏本体程序”：在游戏所在文件夹里找 .exe，并列出正在运行的大程序
import path from 'path'
import { findExesDetailed, isDir, exeBase, normPath } from './scanners/util.js'
import { ps, isWin } from './sys.js'
import { PROTECTED } from './optimizer.js'
import { broadDirs, isBroadDir } from './dirs.js'

const LAUNCHER = /launcher|gryphlink|hoyoplay|epicgames|^steam|riotclient|wegame|ubisoftconnect|eadesktop|galaxyclient|crashpad|webhelper|unitycrash|uninst/i
const NOT_GAME_PROC = /^(levlo boost|levloboost|levlo play|levloplay|flowplay|electron|chrome|msedge|msedgewebview2|opera|opera_gx|firefox|brave|code|claude|discord|slack|teams|ms-teams|spotify|msmpeng|vmmem.*|explorer|searchhost|dwm|obs64|photoshop|wallpaper32|wallpaper64)$/i

/** 要搜索的文件夹：游戏目录、快捷方式目标所在目录，以及它们的上一层（启动器常把游戏装在兄弟文件夹） */
export function searchDirs(game, broad = broadDirs()) {
  const dirs = []
  // 桌面、下载、用户目录、Program Files 这类宽泛的文件夹不搜（那等于扫一大堆无关程序）
  const add = (d) => d && isDir(d) && !isBroadDir(d, broad) && dirs.push(path.normalize(d))
  add(game.installDir)
  if (game.launch?.path) add(path.dirname(game.launch.path))
  for (const p of game.exePaths || []) add(path.dirname(p))
  for (const d of [...dirs]) {
    const parent = path.dirname(d)
    // 不往上找到盘符根目录（那等于扫整个硬盘）
    if (parent && parent !== d && path.parse(parent).root !== parent) add(parent)
  }
  const uniq = [...new Set(dirs)]
  return uniq.filter((d) => !uniq.some((o) => o !== d && normPath(d).startsWith(normPath(o) + path.sep)))
}

export async function findGameExes(game) {
  const hints = new Set((game.processNames || []).map((n) => n.toLowerCase()))
  const dirs = searchDirs(game)
  const files = []
  const seen = new Set()
  for (const dir of dirs) {
    for (const f of await findExesDetailed(dir, 5, 60, { minSize: 1024 * 1024, maxDirs: 2000 })) {
      const k = normPath(f.path)
      if (seen.has(k)) continue
      seen.add(k)
      const name = exeBase(f.path)
      files.push({
        path: f.path,
        name,
        mb: Math.round(f.size / 1048576),
        launcher: LAUNCHER.test(name),
        hint: hints.has(name.toLowerCase()) && !LAUNCHER.test(name)
      })
    }
  }
  // 已知游戏名最优先，启动器排最后，其余按文件大小（游戏本体通常最大）
  const score = (f) => (f.hint ? 1000 : 0) - (f.launcher ? 500 : 0) + Math.min(f.mb, 400)
  files.sort((a, b) => score(b) - score(a))

  let running = []
  if (isWin) {
    const r = await ps(
      'Get-Process | Where-Object { $_.Path -and $_.WorkingSet64 -gt 300MB } | Sort-Object WorkingSet64 -Descending | Select-Object -First 20 | ForEach-Object { "$($_.WorkingSet64)|$($_.ProcessName)|$($_.Path)" }'
    )
    running = r.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [m, n, ...p] = l.split('|')
        return { name: n, path: p.join('|'), mb: Math.round(Number(m) / 1048576) }
      })
      .filter(
        (p) => p.name && !PROTECTED.has(p.name.toLowerCase()) && !LAUNCHER.test(p.name) && !NOT_GAME_PROC.test(p.name)
      )
      .map((p) => ({ ...p, hint: hints.has(p.name.toLowerCase()) }))
      .slice(0, 8)
  }

  return { dirs, files: files.slice(0, 15), running }
}
