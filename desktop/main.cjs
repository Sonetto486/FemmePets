const {app,BrowserWindow,screen,ipcMain,Tray,Menu,nativeImage,powerMonitor,dialog}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const {displayPlan,reason,sanitize,defaults,modes,choices,ledges}=require('./policy.cjs')
const {nativeBounds,sampleMany,sample,probeFrame}=require('./windows.cjs')
const smoke=process.argv.includes('--smoke-test')
const panelTest=process.argv.includes('--panel-check')&&fs.existsSync(path.join(__dirname,'panel/check.cjs'))
const multiCheck=!app.isPackaged&&process.argv.includes('--multi-check')
const split=multiCheck||!app.isPackaged&&process.argv.includes('--split-preview')
const checking=multiCheck||smoke||panelTest||process.argv.includes('--pet-check')&&fs.existsSync(path.join(__dirname,'check.cjs'))
const home=path.join(app.getPath('appData'),multiCheck?'FemmePets-MultiCheck':split?'FemmePets-SplitPreview':smoke?'FemmePets-Smoke':panelTest?'FemmePets-PanelTest':checking?'FemmePets-Test':'FemmePets')
let panel,showOnStart=!checking&&!process.argv.includes('--background')
app.setPath('userData',home)
const file=path.join(home,'settings.json')
let settings=sanitize(null),tray,monitor,manual=false,locked=false,sleeping=false,hidden='启动中'
if(split)settings=sanitize({displayIds:[101,102],hideMax:false,hideFull:false})
if(!checking)try{settings=sanitize(JSON.parse(fs.readFileSync(file,'utf8')))}catch{}
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',(_,argv)=>{
    if(checking||argv.includes('--background'))return
    if(panel)panel.open()
    else showOnStart=true
  })
  app.whenReady().then(start).catch(fail)
}
function fail(err){
  if(checking)console.error(err)
  else dialog.showErrorBox('02 × Femme',String(err.message||err))
  app.exit(1)
}
const pets=new Map()
let plan,quitting=false,scanAt=0,topologyTimer
const active=()=>[...pets.values()].filter(p=>p.ready&&!p.win.isDestroyed())
function capture(p,value){
  if(p.interactive===value)return
  p.interactive=value
  p.win.setIgnoreMouseEvents(!value,{forward:!value&&!checking})
}
function send(p){
  if(p.ready)p.wc.send('state',{paused:!!p.hidden,props:settings})
}
function publish(p,force){
  const stamp=performance.timeOrigin+performance.now()
  const spans=ledges(p.frames,p.work,p.display.scaleFactor)
  const key=JSON.stringify(spans)
  if(!force&&key===p.lastSpans)return
  if(!force)p.trackUntil=performance.now()+120
  p.wc.send('ledges',spans,stamp)
  p.lastSpans=key
}
function update(force=false,scan=sampleMany){
  const list=active()
  const paused=locked||sleeping||manual
  const states=paused?[]:scan(list.map(p=>p.bounds),false,settings.windowWalk,null,panel?.handle)
  scanAt=performance.now()+60
  let changed=force
  for(const [i,p] of list.entries()){
    const state=states[i]
    const why=reason({...state,manual,locked:locked||sleeping},settings)
    p.frames=!why&&settings.windowWalk?state.frames:[]
    if(!why)publish(p,force||!!p.hidden)
    if(!force&&why===p.hidden&&(why||p.win.isVisible()))continue
    changed=true
    p.hidden=why
    if(why){
      capture(p,false)
      p.wc.setAudioMuted(true)
      send(p)
      p.win.hide()
    }else{
      p.win.setBounds(p.display.workArea)
      if(!p.win.isVisible())p.win.showInactive()
      p.wc.setAudioMuted(checking)
      send(p)
    }
  }
  if(changed){
    hidden=list.find(p=>!p.hidden)?'':list[0]?.hidden||'启动中'
    panel.sync()
    tray.setToolTip((split?'双屏模拟 · ':'02 × Femme · ')+(hidden?'已隐藏 · '+hidden:'正在活动')+'\n右键设置或退出')
  }
}
function poll(){
  if(quitting)return
  const now=performance.now()
  if(now>=scanAt)update()
  let delay=300
  for(const p of active()){
    if(p.hidden||!settings.windowWalk)continue
    if(p.frames.length&&now<scanAt&&probeFrame(p.frames))publish(p,false)
    delay=Math.min(delay,!p.frames.length?60:now<p.trackUntil?8:16)
  }
  monitor=setTimeout(poll,delay)
}
function chooseDisplay(id){
  if(id===null)return change({displayIds:[]})
  if(!plan.items.some(d=>d.id===id))return
  const ids=new Set(plan.fallback||!settings.displayIds.length?plan.targets.map(d=>d.id):settings.displayIds)
  if(ids.has(id)){
    if(plan.targets.length===1)return panel.sync()
    ids.delete(id)
  }else ids.add(id)
  change({displayIds:[...ids]})
}
function reconcile(){
  if(quitting)return
  const primary=screen.getPrimaryDisplay()
  const displays=split?require('../tools/split-preview.cjs').displays(primary):screen.getAllDisplays()
  const geometry=new Map()
  for(const d of displays){
    const bounds=screen.dipToScreenRect(null,d.bounds)
    geometry.set(d.id,(!split&&nativeBounds(bounds))||{bounds,work:screen.dipToScreenRect(null,d.workArea)})
  }
  plan=displayPlan(displays,split?displays[0]:primary,settings.displayIds)
  for(const item of plan.items){
    const rect=geometry.get(item.id)?.bounds
    if(rect){item.width=rect.width;item.height=rect.height}
  }
  // Create before closing so the last-window event never quits on a switch.
  for(const display of plan.targets){
    const p=pets.get(display.id)||createPet(display)
    p.display=display
    const physical=geometry.get(display.id)
    p.bounds=physical?.bounds||screen.dipToScreenRect(null,display.bounds)
    p.work=physical?.work||screen.dipToScreenRect(null,display.workArea)
  }
  for(const [id,p] of pets)if(!plan.targets.some(d=>d.id===id)){
    pets.delete(id)
    clearTimeout(p.watchdog)
    p.win.destroy()
  }
  if(!checking||multiCheck)update(true)
  else panel.sync()
}
let saveTimer
function persist(){
  if(checking)return
  if(!saveTimer)return
  clearTimeout(saveTimer);saveTimer=null
  try{
    fs.writeFileSync(file+'.tmp',JSON.stringify(settings,null,2),'utf8')
    fs.renameSync(file+'.tmp',file)
  }catch{dialog.showErrorBox('02 × Femme','本次设置已生效，但无法保存到本机。')}
}
function change(patch){
  settings=sanitize({...settings,...patch})
  if(!checking){
    clearTimeout(saveTimer)
    saveTimer=setTimeout(persist,180)
  }
  if('displayIds' in patch)reconcile()
  else if(checking&&!multiCheck){panel.sync();active().forEach(send)}
  else if('hideMax' in patch||'hideFull' in patch||'windowWalk' in patch)update(true)
  else {active().forEach(send);panel.sync()}
}
function menu(){
  const toggle=(key,label)=>({label,type:'checkbox',checked:settings[key],click:()=>change({[key]:!settings[key]})})
  const select=(key,label,format=v=>v+'%')=>({label,submenu:[...new Set([...choices[key],settings[key]])].sort((a,b)=>a-b).map(value=>({
    label:format(value),type:'radio',checked:settings[key]===value,click:()=>change({[key]:value})
  }))})
  const sep={type:'separator'}
  return Menu.buildFromTemplate([
    {label:'02 × Femme    '+(hidden?'已隐藏 · '+hidden:'正在活动'),enabled:false},
    {label:'打开设置',click:()=>panel.open()},
    {label:manual?'继续活动':'暂时隐藏',click:()=>{manual=!manual;update(true)}},sep,
    select('voiceMode','声音模式 · '+modes[settings.voiceMode],i=>modes[i]),
    select('voiceVolume','音量'),toggle('party','一起狂欢！'),sep,
    {label:'恢复默认设置',click:()=>change(defaults)},
    {label:split?'退出双屏模拟':'退出桌宠',click:()=>app.quit()}
  ])
}
function createPet(display){
  const area=display.workArea
  const win=new BrowserWindow({...area,title:'02 × Femme',show:false,frame:false,transparent:true,
    backgroundColor:'#00000000',hasShadow:false,focusable:false,skipTaskbar:true,alwaysOnTop:true,
    resizable:false,minimizable:false,maximizable:false,fullscreenable:false,movable:false,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,
      contextIsolation:true,sandbox:true,devTools:false,autoplayPolicy:'no-user-gesture-required'}})
  // The invisible check sends its own mouse events. Physical moves carry
  // buttons=0 and would cancel its synthetic held drag.
  win.setIgnoreMouseEvents(true,{forward:!checking})
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  if(checking){
    wc.setAudioMuted(true)
    win.setOpacity(0)
    wc.on('console-message',e=>console.log(e.message))
  }
  const p={win,wc,display,ready:false,interactive:false,hidden:'启动中',frames:[],trackUntil:0}
  pets.set(display.id,p)
  wc.on('render-process-gone',(_,details)=>{
    if(!quitting&&pets.get(display.id)===p&&details.reason!=='clean-exit')fail(Error('角色画面意外退出，已关闭桌宠。'))
  })
  p.watchdog=setTimeout(()=>fail(Error('无法载入桌宠，请检查程序目录是否完整。')),20000)
  win.on('closed',()=>{
    clearTimeout(p.watchdog)
    if(!quitting&&pets.get(display.id)===p)app.quit()
  })
  win.loadFile(path.join(__dirname,'web/index.html')).catch(err=>{
    if(!quitting&&pets.get(display.id)===p)fail(err)
  })
  return p
}
async function start(){
  const session=require('electron').session.defaultSession
  session.setPermissionRequestHandler((_,__,cb)=>cb(false))
  session.setPermissionCheckHandler(()=>false)
  session.on('will-download',e=>e.preventDefault())
  session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_,cb)=>cb({cancel:true}))
  const icon=nativeImage.createFromPath(path.join(__dirname,'web/sprites/Femme-hat.png')).resize({width:32})
  if(icon.isEmpty())throw Error('无法读取托盘头像')
  tray=new Tray(icon)
  panel=require('./panel/host.cjs')({
    testing:checking,split,change,chooseDisplay,getState:()=>({settings,hidden,manual,split,displays:plan?.items||[],fallback:plan?.fallback}),
    preview:i=>{
      if(!hidden&&settings.voiceMode&&settings.voiceVolume&&!settings.restLock&&settings['show'+i])
        active().find(p=>!p.hidden)?.wc.send('preview',i)
    },
    manual:()=>{manual=!manual;if(checking){hidden=manual?'手动暂停':'';panel.sync()}else update(true)},quit:()=>app.quit()
  })
  tray.setToolTip('02 × Femme · 正在启动')
  const popup=()=>tray.popUpContextMenu(menu())
  tray.on('right-click',popup)
  if(!checking){
    tray.on('click',panel.open)
    tray.on('double-click',panel.open)
  }
  const owner=e=>[...pets.values()].find(p=>p.wc===e.sender)
  ipcMain.on('hit',(e,on)=>{
    const p=owner(e)
    if(p?.ready&&!p.hidden&&typeof on==='boolean'&&!checking)capture(p,on)
  })
  let launched=false
  ipcMain.on('ready',e=>{
    const p=owner(e)
    if(!p||p.ready||quitting)return
    clearTimeout(p.watchdog);p.ready=true
    if(multiCheck||!checking)update(true)
    if(launched)return
    launched=true
    if(multiCheck){
      require('../tools/multi-check.cjs')({pets,panel,change,read:()=>settings,reconcile,update,screen})
        .then(()=>app.exit(0)).catch(fail)
      return
    }
    const win=p.win
    if(checking){
      if(smoke){
        const p=panel.open()
        const timeout=setTimeout(()=>fail(Error('设置页启动超时')),15000)
        p.webContents.once('did-finish-load',async()=>{
          try{
            await p.webContents.executeJavaScript(`new Promise(resolve=>{
              const check=()=>document.querySelector('#voiceVolume')?resolve(true):setTimeout(check,50)
              check()
            })`)
              // Allow the first compositor frame to finish before the smoke test quits.
              const frame=await p.webContents.capturePage()
              if(frame.isEmpty())throw Error('设置窗口未绘制')
              clearTimeout(timeout)
            console.log('PASS packaged pet, panel and settings bridge',app.getVersion())
              p.close()
              setTimeout(()=>app.quit(),300)
          }catch(err){fail(err)}
        })
        return
      }
      if(panelTest)hidden=''
      const selfTest=panelTest?'./panel/check.cjs':'./check.cjs'
      Promise.resolve().then(()=>require(selfTest)({win,ipcMain,screen,sample,settings,capture:v=>capture(p,v),menu,panel,change,read:()=>settings})).then(()=>app.exit(0)).catch(fail)
      return
    }
    if(showOnStart)panel.open()
    monitor=setTimeout(poll,16)
  })
  if(!checking){
    for(const event of ['display-metrics-changed','display-added','display-removed'])screen.on(event,()=>{
      clearTimeout(topologyTimer)
      topologyTimer=setTimeout(reconcile,120)
    })
    powerMonitor.on('lock-screen',()=>{locked=true;update()})
    powerMonitor.on('unlock-screen',()=>{locked=false;reconcile()})
    powerMonitor.on('suspend',()=>{sleeping=true;update()})
    powerMonitor.on('resume',()=>{sleeping=false;reconcile()})
  }
  reconcile()
}
app.on('before-quit',()=>{quitting=true;persist();clearTimeout(topologyTimer);clearTimeout(monitor);tray?.destroy()})
