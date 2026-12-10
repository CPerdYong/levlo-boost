import fs from 'fs'
import path from 'path'
import { isDir, exists, findExes, exeBase } from './util.js'

export function epicManifestDir() {
  return path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
}

export async function scanEpic(opts = {}) {
  const dir = opts.manifestDir || epicManifestDir()
  if (!isDir(dir)) return []
  const games = []
  for (const f of fs.readdirSync(dir).filter((x) => /\.item$/i.test(x))) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      if (m.bIsIncompleteInstall) continue
      const cats = m.AppCategories || []
      if (cats.length && !cats.includes('games')) continue
      if (!m.InstallLocation || !m.AppName) continue
      const mainExe = m.LaunchExecutable ? path.join(m.InstallLocation, m.LaunchExecutable) : null
      const exePaths = []
      if (mainExe && exists(mainExe)) exePaths.push(mainExe)
      for (const e of isDir(m.InstallLocation) ? await findExes(m.InstallLocation, 4, 6) : []) {
        if (!exePaths.includes(e)) exePaths.push(e)
      }
      const id = `${m.CatalogNamespace}:${m.CatalogItemId}:${m.AppName}`
      games.push({
        id: `epic:${m.AppName}`,
        source: 'epic',
        name: m.DisplayName || m.AppName,
        installDir: m.InstallLocation,
        exePaths,
        processNames: exePaths.map(exeBase),
        launch: {
          type: 'uri',
          uri: `com.epicgames.launcher://apps/${encodeURIComponent(id)}?action=launch&silent=true`
        },
        art: { cover: [], hero: [], logo: [] }
      })
    } catch {}
  }
  return games
}
