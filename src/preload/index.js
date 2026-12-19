import { contextBridge, ipcRenderer } from 'electron'

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a)

contextBridge.exposeInMainWorld('api', {
  win: {
    minimize: () => invoke('win:minimize'),
    maximize: () => invoke('win:maximize'),
    close: () => invoke('win:close')
  },
  lib: {
    cached: () => invoke('lib:cached'),
    scan: () => invoke('lib:scan'),
    patch: (id, patch) => invoke('lib:patch', id, patch),
    remove: (id) => invoke('lib:remove', id),
    graphics: (id) => invoke('lib:graphics', id),
    addDialog: () => invoke('lib:addDialog'),
    addPaths: (files) => invoke('lib:addPaths', files),
    desktopShortcuts: () => invoke('lib:desktopShortcuts'),
    pickImage: () => invoke('lib:pickImage'),
    pickExe: (id) => invoke('lib:pickExe', id),
    findExes: (id) => invoke('lib:findExes', id),
    scanFolder: () => invoke('lib:scanFolder'),
    openFolder: (id) => invoke('lib:openFolder', id),
    icon: (id) => invoke('game:icon', id),
    onChange: (cb) => {
      const h = (_e, list) => cb(list)
      ipcRenderer.on('lib:changed', h)
      return () => ipcRenderer.removeListener('lib:changed', h)
    }
  },
  settings: {
    get: () => invoke('settings:get'),
    set: (s) => invoke('settings:set', s),
    onChange: (cb) => {
      const h = (_e, s) => cb(s)
      ipcRenderer.on('settings:changed', h)
      return () => ipcRenderer.removeListener('settings:changed', h)
    }
  },
  metrics: {
    last: () => invoke('metrics:last'),
    onSample: (cb) => {
      const h = (_e, s) => cb(s)
      ipcRenderer.on('metrics:sample', h)
      return () => ipcRenderer.removeListener('metrics:sample', h)
    }
  },
  hud: {
    toggle: () => invoke('hud:toggle'),
    testKey: (k) => invoke('hud:testKey', k),
    onState: (cb) => {
      const h = (_e, s) => cb(s)
      ipcRenderer.on('hud:state', h)
      return () => ipcRenderer.removeListener('hud:state', h)
    }
  },
  gpu: {
    count: () => invoke('gpu:list'),
    undo: () => invoke('gpu:undo')
  },
  share: {
    copyImage: (dataUrl) => invoke('share:copyImage', dataUrl),
    saveImage: (dataUrl, name) => invoke('share:saveImage', dataUrl, name)
  },
  sys: {
    info: () => invoke('sys:info'),
    topProcesses: () => invoke('sys:topProcesses'),
    relaunchAdmin: () => invoke('sys:relaunchAdmin'),
    openDisplaySettings: () => invoke('sys:openDisplaySettings'),
    openNvidiaApp: () => invoke('sys:openNvidiaApp'),
    openGraphicsSettings: () => invoke('sys:openGraphicsSettings'),
    displays: () => invoke('sys:displays')
  },
  specs: {
    get: () => invoke('specs:get'),
    scan: () => invoke('specs:scan'),
    apply: () => invoke('specs:apply')
  },
  launch: {
    start: (id) => invoke('launch:start', id),
    end: () => invoke('launch:end'),
    keepPlaying: () => invoke('launch:keepPlaying'),
    session: () => invoke('launch:session'),
    onEvent: (cb) => {
      const h = (_e, ev) => cb(ev)
      ipcRenderer.on('launch:event', h)
      return () => ipcRenderer.removeListener('launch:event', h)
    }
  }
})
