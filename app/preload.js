const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deskmaid', {
  /** true = 忽略鼠标（点击穿透），false = 接收鼠标事件 */
  setIgnore: (ignore) => ipcRenderer.send('ignore', !!ignore),
});
