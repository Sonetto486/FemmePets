const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('petHost',{
  ready(receive,surfaces){
    ipcRenderer.on('ledges',(_,items,time)=>surfaces(items,time))
    ipcRenderer.on('state',(_,state)=>receive(state))
    ipcRenderer.send('ready')
  },
  preview(fn){ipcRenderer.on('preview',(_,i)=>fn(i))},
  hit(value){ipcRenderer.send('hit',!!value)}
})
