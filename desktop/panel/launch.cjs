// Windows owns this optional setting. It must never be restored from a preset.
const {win32}=require('node:path')
const name='FemmePets'
const canonical=p=>win32.normalize(p).toLowerCase()
module.exports=function login(app,testing=false,executable=process.execPath){
  const item={path:executable,args:['--background']}
  let simulated=false
  function read(){
    if(testing)return simulated
    if(!app.isPackaged)return false
    const state=app.getLoginItemSettings(item)
    // Electron can omit --background from launchItems.args on Windows.
    // Only this user's named entry for this exact portable copy counts.
    if(!Array.isArray(state.launchItems))return state.openAtLogin
    return state.launchItems.some(entry=>entry.name===name&&entry.scope==='user'&&
      entry.enabled===true&&canonical(entry.path)===canonical(item.path))
  }
  return {
    read,
    write(value){
      if(typeof value!=='boolean')return
      if(testing){simulated=value;return}
      if(!app.isPackaged)throw Error('开机自启仅适用于免安装版。')
      app.setLoginItemSettings({...item,name,openAtLogin:value,enabled:value})
      if(read()!==value)throw Error(value?'未确认开启，请检查 Windows 设置 → 应用 → 启动。':'未确认关闭，请检查 Windows 设置 → 应用 → 启动。')
    }
  }
}
