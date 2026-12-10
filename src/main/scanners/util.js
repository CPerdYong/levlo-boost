import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'

/** Valve KeyValues（.vdf / .acf）文本解析 */
export function parseVdf(text) {
  const tokens = []
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (c === '"') {
      let s = ''
      i++
      while (i < n && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < n) {
          const nx = text[i + 1]
          s += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx
          i += 2
          continue
        }
        s += text[i++]
      }
      i++
      tokens.push({ t: 's', v: s })
    } else if (c === '{' || c === '}') {
      tokens.push({ t: c })
      i++
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++
    } else if (/\s/.test(c)) {
      i++
    } else {
      let s = ''
      while (i < n && !/[\s{}"]/.test(text[i])) s += text[i++]
      tokens.push({ t: 's', v: s })
    }
  }
  let p = 0
  function obj() {
    const o = {}
    while (p < tokens.length) {
      const tk = tokens[p]
      if (tk.t === '}') {
        p++
        return o
      }
      if (tk.t !== 's') {
        p++
        continue
      }
      const key = tk.v
      p++
      const nx = tokens[p]
      if (!nx) break
      if (nx.t === '{') {
        p++
        o[key] = obj()
      } else if (nx.t === 's') {
        o[key] = nx.v
        p++
      } else p++
    }
    return o
  }
  return obj()
}

/** 不区分大小写地取对象的 key */
export function getCI(obj, key) {
  if (!obj) return undefined
  const k = Object.keys(obj).find((x) => x.toLowerCase() === key.toLowerCase())
  return k === undefined ? undefined : obj[k]
}

export function exists(p) {
  try {
    fs.accessSync(p)
    return true
  } catch {
    return false
  }
}

export function isDir(p) {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

const EXE_EXCLUDE =
  /(unins|uninst|crash|redist|vc_?redist|dxsetup|directx|setup|install|updater|update|report|helper|easyanticheat|eac_|beservice|battleye|cefsharp|cef|ue4prereq|ueprereq|dotnet|vcredist|physx|launcherpatcher|qtwebengine|7z|python|java)/i

const SKIP_DIR = /^(_commonredist|redist|redistributables|directx|support|prereq|__installer|engine\\extras|crashreport)/i

// 扫描结果缓存：同一个文件夹（修改时间没变）不重复遍历；重新扫描游戏库时会快很多
const exeCache = new Map()

/**
 * 在游戏目录里找可能的主程序 exe（最多 maxDepth 层），按大小排序，带上文件大小。
 * 全部用异步文件操作：扫描大型游戏库时界面不会卡住。
 * opts.minSize（默认 300KB）、opts.maxDirs（默认 400）
 */
export async function findExesDetailed(root, maxDepth = 3, limit = 8, opts = {}) {
  const minSize = opts.minSize ?? 300 * 1024
  const maxDirs = opts.maxDirs || 400
  const key = `${normPath(root)}|${maxDepth}|${limit}|${minSize}|${maxDirs}`
  let sig = null
  try {
    sig = (await fsp.stat(root)).mtimeMs
  } catch {
    return []
  }
  const hit = exeCache.get(key)
  if (hit && hit.sig === sig && !opts.fresh) {
    const still = []
    for (const f of hit.result) {
      try {
        await fsp.access(f.path)
        still.push(f)
      } catch {}
    }
    if (still.length === hit.result.length) return still.map((f) => ({ ...f }))
  }

  const found = []
  let visited = 0
  async function walk(dir, depth) {
    if (depth > maxDepth || visited > maxDirs) return
    visited++
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    const subdirs = []
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIR.test(e.name)) subdirs.push(full)
      } else if (e.isFile() && /\.exe$/i.test(e.name) && !EXE_EXCLUDE.test(e.name)) {
        let size = 0
        try {
          size = (await fsp.stat(full)).size
        } catch {}
        if (size > minSize) found.push({ path: full, size })
      }
    }
    for (const d of subdirs) await walk(d, depth + 1)
  }
  await walk(root, 0)
  const result = found.sort((a, b) => b.size - a.size).slice(0, limit)
  exeCache.set(key, { sig, result })
  return result.map((f) => ({ ...f }))
}

/** 同 findExesDetailed，只要路径。用于：NVIDIA 独显设置、进程检测 */
export async function findExes(root, maxDepth = 3, limit = 8) {
  return (await findExesDetailed(root, maxDepth, limit)).map((f) => f.path)
}

export function exeBase(p) {
  return path.basename(p).replace(/\.exe$/i, '')
}

export function normPath(p) {
  return path.normalize(p || '').replace(/[\\/]+$/, '').toLowerCase()
}

/** Windows 上存在的盘符根目录 */
export function driveRoots() {
  if (process.platform !== 'win32') return []
  const roots = []
  for (let c = 67; c <= 90; c++) {
    const r = String.fromCharCode(c) + ':\\'
    if (exists(r)) roots.push(r)
  }
  return roots
}
