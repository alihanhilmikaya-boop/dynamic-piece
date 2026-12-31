const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('dp', {
  on: (ch, fn) => { ipcRenderer.on(ch, (_, ...a) => fn(...a)); },
  send: (ch, ...a) => ipcRenderer.send(ch, ...a),
  invoke: (ch, ...a) => ipcRenderer.invoke(ch, ...a),
  pathOf: f => { try { return webUtils.getPathForFile(f); } catch { return ''; } }
});
