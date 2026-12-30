// Read only visibility and geometry. Do not enumerate titles, read window contents or install input hooks.
const koffi=require('koffi')
const {classify}=require('./policy.cjs')
const user=koffi.load('user32.dll'),dwm=koffi.load('dwmapi.dll')
const first=user.func('uint64_t GetTopWindow(uint64_t)')
const foreground=user.func('uint64_t GetForegroundWindow()')
const next=user.func('uint64_t GetWindow(uint64_t, uint32_t)')
const visible=user.func('int IsWindowVisible(uint64_t)')
const iconic=user.func('int IsIconic(uint64_t)')
const zoomed=user.func('int IsZoomed(uint64_t)')
const pid=user.func('uint32_t GetWindowThreadProcessId(uint64_t, void *)')
const style=user.func('int GetWindowLongW(uint64_t,int)')
const name=user.func('int GetClassNameW(uint64_t,void *,int)')
const attribute=dwm.func('int DwmGetWindowAttribute(uint64_t,uint32_t,void *,uint32_t)')
const rect=user.func('int GetWindowRect(uint64_t, void *)')
const client=user.func('int GetClientRect(uint64_t, void *)')
const toScreen=user.func('int ClientToScreen(uint64_t,void *)')
const monitorAt=user.func('uint64_t MonitorFromRect(void *, uint32_t)')
const monitorInfo=user.func('int GetMonitorInfoW(uint64_t, void *)')
// DIP rounding (e.g. 2560 px at 150%) can otherwise add a pixel to the
// reported resolution and misclassify a borderless maximized window.
function nativeBounds(bounds){
  const info=Buffer.alloc(40)
  const {x,y,width,height}=bounds
  const h=monitorAt(new Int32Array([x,y,x+width,y+height]),0)
  info.writeUInt32LE(40)
  if(!h||!monitorInfo(h,info))return null
  const read=k=>{
    const x=info.readInt32LE(k),y=info.readInt32LE(k+4)
    return {x,y,width:info.readInt32LE(k+8)-x,height:info.readInt32LE(k+12)-y}
  }
  return {bounds:read(4),work:read(20)}
}
const shell=new Set(['Progman','WorkerW','Shell_TrayWnd','Shell_SecondaryTrayWnd','Windows.UI.Core.CoreWindow','#32768','tooltips_class32','Windows.UI.Input.InputSite.WindowClass'])
const buf=Buffer.alloc(512)
function readRect(){return {left:buf.readInt32LE(),top:buf.readInt32LE(4),right:buf.readInt32LE(8),bottom:buf.readInt32LE(12)}}
function sample(bounds,debug=false,collect=true,testHandle=null,panelHandle=null){
  return sampleMany([bounds],debug,collect,testHandle,panelHandle)[0]
}
// Enumerate the native Z-order once per scan, even with several pet windows.
function sampleMany(screens,debug=false,collect=true,testHandle=null,panelHandle=null){
  const states=screens.map(()=>({max:false,full:false,frames:[]}))
  const visited=new Set()
  for(let h=first(0);h&&!visited.has(h)&&visited.size<1024;h=next(h,2)){
    visited.add(h)
    if(!visible(h)||iconic(h)||!pid(h,buf))continue
    if(testHandle!==null?String(h)!==testHandle:buf.readUInt32LE()===process.pid&&String(h)!==panelHandle)continue
    const ex=style(h,-20)
    if(ex & (0x80|0x08000000))continue // tool and no-activate windows
    if(!attribute(h,14,buf,4)&&buf.readUInt32LE())continue // cloaked on other desktops
    const n=name(h,buf,256)
    const cls=buf.toString('utf16le',0,n*2)
    if(!n||shell.has(cls))continue
    if(attribute(h,9,buf,16)!==0&&!rect(h,buf))continue
    const frame=readRect()
    let area=null,isMax
    for(let i=0;i<screens.length;i++){
      const bounds=screens[i],state=states[i]
      if(frame.right<=bounds.x||frame.bottom<=bounds.y||frame.top>=bounds.y+bounds.height||frame.left>=bounds.x+bounds.width)continue
      const large=frame.right-frame.left>=bounds.width*.5&&frame.bottom-frame.top>=bounds.height*.5
      if(!collect&&!large)continue
      if(large&&!area&&client(h,buf)&&toScreen(h,buf)){
        area=readRect();area.right+=area.left;area.bottom+=area.top
      }
      isMax??=!!zoomed(h)
      const kind=large?classify(bounds,frame,area,isMax):null
      if(collect)state.frames.push({...frame,id:String(h),normal:!kind&&!isMax})
      if(debug&&kind)console.log(kind,cls,frame,area,isMax)
      if(kind)state[kind]=true
    }
  }
  return states
}
// Between full Z-order scans, only refresh an already known foreground
// window. Never infer a new support from an unclassified HWND.
function probeFrame(frames,h=foreground()){
  if(!h)return false
  const id=String(h),f=frames.find(frame=>frame.id===id&&frame.normal)
  if(!f||attribute(h,9,buf,16)!==0)return false
  const box=readRect()
  if(box.left===f.left&&box.top===f.top&&box.right===f.right&&box.bottom===f.bottom)return false
  if(iconic(h)||zoomed(h)||!visible(h))return false
  Object.assign(f,box)
  return true
}
module.exports={nativeBounds,sampleMany,sample,probeFrame}
