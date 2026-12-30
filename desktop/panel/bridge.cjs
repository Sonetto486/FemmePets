const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('settingsHost',{
  subscribe:fn=>ipcRenderer.on('panel-state',(_,data)=>fn(data)),
  action:(cmd,key,value)=>ipcRenderer.send('panel-action',cmd,key,value)
})
