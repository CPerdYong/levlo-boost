// 判断“这个进程是不是在游戏文件夹里”用的文件夹清单（纯函数，方便测试）
import path from 'path'

const win = path.win32

/** 统一成小写、反斜杠、以 \ 结尾，这样 D:\Games\Foo\ 不会匹配到 D:\Games\FooBar\ */
export function dirKey(dir) {
  if (!dir) return ''
  let d = win.normalize(String(dir).replace(/\//g, '\\'))
  if (!d.endsWith('\\')) d += '\\'
  return d.toLowerCase()
}

/** 系统里“太宽泛”的文件夹：桌面、下载、文档、用户目录、Program Files、盘符根目录等 */
export function broadDirs(env = process.env, extra = []) {
  const home = env.USERPROFILE || env.HOME || ''
  const list = [
    home,
    home && win.join(home, 'Desktop'),
    home && win.join(home, 'Downloads'),
    home && win.join(home, 'Documents'),
    home && win.join(home, 'OneDrive'),
    home && win.join(home, 'OneDrive', 'Desktop'),
    home && win.join(home, 'OneDrive', 'Documents'),
    env.PUBLIC && win.join(env.PUBLIC, 'Desktop'),
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
    env.ProgramData,
    env.SystemRoot,
    env.LOCALAPPDATA,
    env.APPDATA,
    env.LOCALAPPDATA && win.join(env.LOCALAPPDATA, 'Programs'),
    env.TEMP,
    ...extra
  ]
  return new Set(list.filter(Boolean).map(dirKey))
}

export function isBroadDir(dir, broad) {
  const k = dirKey(dir)
  if (!k) return true
  // 盘符根目录（C:\）和共享根目录（\\server\share\）
  if (/^[a-z]:\\$/.test(k) || /^\\\\[^\\]+\\[^\\]+\\$/.test(k)) return true
  return broad.has(k)
}

/**
 * 游戏的文件夹（安装目录 + 各个主程序所在目录），去掉太宽泛的文件夹。
 * 例：从桌面添加的 game.exe 不会让“桌面上的任何程序”都被当成这个游戏。
 */
export function gameFolders(game, broad) {
  const raw = [game.installDir, ...(game.exePaths || []).map((p) => win.dirname(String(p).replace(/\//g, '\\')))]
  const keys = [...new Set(raw.filter(Boolean).map(dirKey))]
  return keys.filter((k) => !isBroadDir(k, broad))
}

/** 进程路径是否在这些文件夹里（folders 已经是 dirKey 格式） */
export function inFolders(procPath, folders) {
  if (!procPath) return false
  const p = String(procPath).replace(/\//g, '\\').toLowerCase()
  return folders.some((f) => p.startsWith(f))
}
