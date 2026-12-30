const modes=['静音','仅互动','陪伴','热闹']
const defaults={
  displayIds:[],hideMax:true,hideFull:true,windowWalk:true,voiceMode:1,voiceVolume:45,restLock:false,party:false,
  show0:true,show1:true,hat0:true,hat1:true,size0:75,size1:75,speed0:90,speed1:110,
  rate:1,collisions:true,rest:true,special:true,interest:65,frameLimit:60,
  fallChance:15,restSeconds:180,specialFrequency:1
}
const choices={
  voiceMode:[0,1,2,3],voiceVolume:[0,15,30,45,60,80,100],rate:[.25,.5,1,2],
  size0:[40,55,75,100,125,150,180],speed0:[0,50,75,90,100,110,125,150,200,300],
  interest:[0,35,65,100],frameLimit:[30,60,120],
  fallChance:[0,5,15,35],restSeconds:[30,60,120,180,300,600],specialFrequency:[0,1,2]
}
choices.size1=choices.size0
choices.speed1=choices.speed0
const percents=new Set(['size0','size1','speed0','speed1','voiceVolume','interest'])
function sanitize(raw){
  const result={...defaults}
  for(const [k,v] of Object.entries(defaults)){
    const n=raw?.[k],list=choices[k]
    if(k==='displayIds'){
      // Empty means follow the current Windows primary. Never retain transient pseudo-IDs.
      if(Array.isArray(n)&&n.length<=128&&n.every(id=>Number.isSafeInteger(id)&&id!==-1))
        result[k]=[...new Set(n)]
      continue
    }
    if(percents.has(k)?Number.isInteger(n)&&n>=list[0]&&n<=list.at(-1):
      list?list.includes(n):typeof n===typeof v)result[k]=n
  }
  return result
}
// All coordinates here are physical pixels. Prefer the client rectangle for
// fullscreen so a borderless F11 window may be distinguished from maximized chrome.
function classify(bounds,frame,client,zoomed){
  const {x,y,width,height}=bounds
  const covers=r=>r&&r.left<=x+2&&r.top<=y+2&&r.right>=x+width-2&&r.bottom>=y+height-2
  // Auto-hidden taskbars may reserve just two pixels for maximized windows.
  // Do not treat a maximized Chromium client ending there as exclusive fullscreen.
  if(client&&client.left===x&&client.top===y&&client.right===x+width&&client.bottom===y+height)return 'full'
  if(zoomed&&frame.left<=x+width/2&&frame.right>x+width/2&&frame.top<=y+height/2&&frame.bottom>y+height/2)return 'max'
  return !zoomed&&covers(frame)?'full':null
}
function reason({locked,manual,full,max},cfg){
  if(locked)return '已锁屏'
  if(manual)return '手动暂停'
  if(full&&cfg.hideFull)return '全屏应用'
  if(max&&cfg.hideMax)return '窗口最大化'
  return ''
}
// Frames arrive front to back in physical pixels. Only a visible section
// of an actual top border may provide support. A cut never creates a new floor.
function ledges(frames,work,scale){
  const spans=[],front=[]
  const right=work.x+work.width,bottom=work.y+work.height
  for(const f of frames){
    const l=Math.max(f.left,work.x),r=Math.min(f.right,right),y=f.top
    if(l>=r||f.bottom<=work.y||y>=bottom)continue
    if(f.normal&&y>work.y&&f.bottom-y>=40*scale){
      let parts=[[l,r]]
      for(const block of front){
        if(block.top>y||block.bottom<=y)continue
        const next=[]
        for(const [a,b] of parts){
          if(block.left>a)next.push([a,Math.min(b,block.left)])
          if(block.right<b)next.push([Math.max(a,block.right),b])
        }
        parts=next
        if(!parts.length)break
      }
      for(const [a,b] of parts)if(b-a>=48*scale)spans.push({
        id:f.id,l:(a-work.x)/scale,r:(b-work.x)/scale,y:(y-work.y)/scale,
        // Clipping and overlapping windows change l/r without moving the frame.
        origin:(f.left-work.x)/scale,width:(f.right-f.left)/scale,height:(f.bottom-f.top)/scale
      })
    }
    front.push(f)
  }
  return spans.sort((a,b)=>a.y-b.y||a.l-b.l)
}
function displayPlan(all,primary,ids){
  const displays=all.length?all:[primary]
  const selected=displays.filter(d=>ids.includes(d.id))
  const fallback=ids.length>0&&!selected.length
  const targets=selected.length?selected:[displays.find(d=>d.id===primary.id)||displays[0]]
  return {targets,fallback,items:displays.map(d=>({
    id:d.id,label:d.label||'',primary:d.id===primary.id,active:targets.includes(d),
    width:Math.round(d.bounds.width*d.scaleFactor),height:Math.round(d.bounds.height*d.scaleFactor)
  }))}
}
module.exports={displayPlan,defaults,choices,modes,sanitize,classify,reason,ledges}
