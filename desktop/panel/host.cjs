const {app,screen,BrowserWindow,ipcMain,Menu}=require('electron')
const path=require('node:path')
const {defaults,choices,modes,sanitize}=require('../policy.cjs')

module.exports=function createPanel({testing,split,change,chooseDisplay,getState,preview,manual,quit}){
  let panel,handle=null,login=false,notice=''
  const launch=require('./launch.cjs')(app,testing||split)
  function refresh(){
    try{login=launch.read()}catch{notice='无法读取 Windows 启动设置。'}
  }
  function sync(){
    if(panel&&!panel.isDestroyed())panel.webContents.send('panel-state',{
      ...getState(),login,notice,version:app.getVersion(),choices,modes
    })
  }
  ipcMain.on('panel-action',(event,cmd,key,value)=>{
    if(!panel||event.sender!==panel.webContents||event.senderFrame!==panel.webContents.mainFrame)return
    switch(cmd){
      case 'read':refresh();sync();break
      case 'display':chooseDisplay(key);break
      case 'set':
        if(typeof key==='string'&&Object.hasOwn(defaults,key)&&sanitize({[key]:value})[key]===value)
          change({[key]:value})
        break
      case 'login':
        notice=''
        try{launch.write(key)}catch(err){notice=err.message}
        refresh();sync();break
      case 'reset':change(defaults);break
      case 'manual':manual();break
      case 'voice':if(key===0||key===1)preview(key);break
      case 'minimize':panel.minimize();break
      case 'close':panel.close();break
      case 'exit':quit();break
    }
  })
  function open(){
    if(panel&&!panel.isDestroyed()){
      if(panel.isMinimized())panel.restore()
      if(!testing)panel.focus()
      return panel
    }
    const area=screen.getPrimaryDisplay().workArea
    const width=Math.min(842,area.width),height=Math.min(646,area.height)
    const top=Math.min(Math.max(0,area.height-height),Math.max(180,(area.height-height)*.5))
    const p=panel=new BrowserWindow({title:'02 × Femme · 桌宠设置',show:false,frame:false,
      width,height,x:area.x+Math.round((area.width-width)/2),y:area.y+Math.round(top),
      resizable:false,maximizable:false,fullscreenable:false,autoHideMenuBar:true,
      backgroundColor:'#fffaf6',icon:path.join(__dirname,'../web/sprites/Femme-hat.png'),
      skipTaskbar:testing,opacity:testing?0:1,
      webPreferences:{preload:path.join(__dirname,'bridge.cjs'),sandbox:true,contextIsolation:true,
        nodeIntegration:false,devTools:false,backgroundThrottling:!testing}})
    if(testing)p.setIgnoreMouseEvents(true)
    handle=String(p.getNativeWindowHandle().readBigUInt64LE())
    p.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    p.webContents.on('context-menu',(_,info)=>{
      if(info.isEditable||info.selectionText){
        const items=info.isEditable?['cut','copy','paste','selectAll']:['copy']
        Menu.buildFromTemplate(items.map(role=>({role}))).popup({window:p})
      }
    })
    p.webContents.on('will-navigate',e=>e.preventDefault())
    p.on('focus',()=>{refresh();sync()})
    p.on('closed',()=>{if(p===panel){panel=null;handle=null}})
    p.once('ready-to-show',()=>{if(!p.isDestroyed())testing?p.showInactive():p.show()})
    p.loadFile(path.join(__dirname,'index.html')).catch(err=>{if(!p.isDestroyed())console.error(err)})
    return p
  }
  return {sync,open,get handle(){return handle}}
}
