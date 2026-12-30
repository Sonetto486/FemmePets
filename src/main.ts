import './style.css'
import {Background} from './background.ts'
import {VoicePlayer} from './voice.ts'
const voices=new VoicePlayer()
import {PointerHistory} from './motion.ts'
const history=new PointerHistory()
import {World,step,clamp,rates,frameLimits,effectiveFps,paintLimit,fallLevels,defaults,readConfig,type Point} from './sim.ts'
import {Paint,assets,icons} from './paint.ts'
import {RailView} from './railView.ts'
import {WindowLifts} from './railInertia.ts'
const lifts=__PET__?new WindowLifts():null
import {Smiles} from './smiles.ts'
let followUntil=0
import {layout,init,initRuns,status,$,icon} from './panel.ts'
declare const __WE__:boolean
declare const __PET__:boolean
declare const petHost:{
 preview:(fn:(i:number)=>void)=>void
 hit:(value:boolean)=>void
 ready:(receive:(state:{paused:boolean,props:Record<string,unknown>})=>void,surfaces:(items:World['ledges'],time?:number)=>void)=>void
}
const we=__WE__,cfg=defaults()
// A renderer owns one pair. Equal-sized screens must not replay the same event sequence.
if(__PET__)cfg.seed=crypto.getRandomValues(new Uint32Array(1))[0]||1
const world=new World(cfg)
// Only the web wallpaper receives a host FPS. Preview and standalone default to 60.
if(__PET__){
 cfg.snow=false
 document.documentElement.classList.add('pet')
}else if(we)cfg.fps=30
let paused=false,hostPause=false,probe=false,dirty=true,acc=0,last=0,deadline=0,draws=0,fps=0,report=0,paintTime=0,logic=0
let start:Point|null=null,selected=-1,origin={x:0,y:0},paint:Paint,sync=()=>{},lastMove=0
const log:string[]=[]
// Use elapsed wall time and client pixels, independent of playback speed and preview scale.
const HOLD_MS=200, MOVE_PX=4
let timer=0,pressedAt=0,moved=false,reportedLeft=false,hatPress=false
// A moving pet can enter or leave a stationary pointer. Hold the hit region
// through the whole gesture, including a press on a detachable hat.
let capturing=false
function updateHit(){
 if(!__PET__||!paint)return
 const active=!hostPause&&!document.hidden&&!cfg.restLock&&(!!start||paint.hit(paint.pointer)>=0)
 if(active!==capturing){capturing=active;petHost.hit(active)}
}
function lift(){
 if(cfg.restLock||!start||selected<0||world.drag>=0||world.hats.carrying)return
 clearTimeout(timer)
 if(hatPress){
   if(world.hats.take(world,selected,origin,paint.poses[selected])){
     canvas.style.cursor='grabbing';dirty=true;record('hat')
   }
   return
 }
 world.actors[selected].body.lift(world,selected,origin,paint.poses[selected])
 world.drag=selected;world.pending=-1
 canvas.style.cursor='grabbing';dirty=true
 if(!paused){
   paint.reactions?.touch(world,selected,'lift',performance.now())
   voices.interact(world,selected,'提起')
 }
 record(moved?'drag':'hold')
}
document.body.classList.toggle('wall',we)
$('app').innerHTML=we?'<div id="view"><div id="stage"><canvas></canvas></div></div><pre id="probe" hidden></pre>':layout()
const canvas=document.querySelector('canvas')!,stage=$('stage'),view=$('view')
const background=new Background(stage,cfg,(name,failed)=>{
 if(paint)paint.customBackground=background.custom
 dirty=true
 if(!we){
   $('pictureName').textContent=failed?'图片读取失败，背景未变':name||'默认雪夜'
   $('pictureName').title=name
   $('clearPicture').hidden=$('reframe').hidden=!name
 }
})
function syncAudio(){
 voices.syncOutput(world,hostPause||document.hidden||paused)
}
function visibilityChanged(){
 release()
 paint?.reactions?.clear()
 world.visibilityChanged()
 voices.reset(world)
 dirty=true
}
function restChanged(){
 release()
 paint?.reactions?.clear()
 world.syncRest()
 voices.reset(world)
 if(paint)paint.pointer={x:-1,y:-1}
 dirty=true;deadline=0;last=0;acc=0
}
let fittedDensity=0,lastDensityCheck=-Infinity
function fit(){
 const W=view.clientWidth,H=view.clientHeight
 // Minimize and display transitions can briefly report a zero-sized viewport.
 if(!W||!H)return
 const val=we?'':$<HTMLSelectElement>('size').value
 const [w,h]=val.includes('×')?val.split('×').map(Number):[W,H]
 const s=Math.min(W/w,H/h)
 stage.style.width=w*s+'px';stage.style.height=h*s+'px'
 fittedDensity=devicePixelRatio
 const ratio=val.includes('×')?1:Math.min(fittedDensity,2)
 const width=Math.round(w*ratio),height=Math.round(h*ratio)
 if(canvas.width!==width)canvas.width=width
 if(canvas.height!==height)canvas.height=height
 canvas.getContext('2d')!.imageSmoothingQuality='high'
 if(w!==world.w||h!==world.h){
   release();world.resize(w,h)
   paint.pointer={x:-1,y:-1}
 }
 background.layout();dirty=true;deadline=0
 // The backing store may have been cleared. Refresh hit poses before the next input.
 if(!hostPause&&!document.hidden)paint.draw()
 if(!we)$('dims').textContent=canvas.width+' × '+canvas.height+'  ·  '+ratio.toFixed(2)+' DPR'
}
function light(){
 if(!__PET__)background.light(cfg.light)
}
function action(k:string,v?:boolean|number){
 if(cfg.restLock&&/^(case|hatSteal|hatSwap|hatFlight|jumpCase|stackCase|force|life|skipWait|listen|soundTest|reverse|freeze|random|demo)/.test(k))return
 if(v!==undefined)Object.assign(cfg,{[k]:v})
 if(k==='restLock')restChanged()
 if(cfg.restLock&&(k==='size0'||k==='size1'))world.life.resizeRest(world)
 const i=+k.slice(-1),a=world.actors[i]
 if(k==='fps')cfg.frameLimit=0
 if(k==='show0'||k==='show1')visibilityChanged()
 if(k==='reset')background.clear()
 if(!world.dual&&/^(case|hatSteal|hatSwap|hatFlight|jumpCase|stackCase|force|life|skipWait)/.test(k))return
 if(k==='passChance')cfg.clashChance=Math.min(cfg.clashChance,100-cfg.passChance)
 if(k==='clashChance')cfg.passChance=Math.min(cfg.passChance,100-cfg.clashChance)
 if(k==='voiceMode'||k==='quietSeconds')voices.reset(world)
 if(['show0','show1','restLock','voiceVolume','voiceMode'].includes(k))syncAudio()
 if(k.startsWith('listen'))voices.play(world,i,k.includes('Hot'))
 if(k==='simulate')$('distribution').textContent=voices.simulate(world)
 if(k.startsWith('soundTest'))voices.interact(world,i===2?2:0,['单击','投掷','高速命中'][i])
 if(k==='start')paused=!paused
 if(k==='step'){paused=true;world.tick()}
 if(k==='start'||k==='step')syncAudio()
 if(k==='clear')log.length=0
 if(k==='reset')Object.assign(cfg,defaults())
 if(k==='seed'&&v===undefined)cfg.seed=crypto.getRandomValues(new Uint32Array(1))[0]||1
 if(['reset','seed','restart'].includes(k)){
  release();world.reset();voices.reset(world);paused=false;syncAudio();acc=0;log.length=0
 }
 if(k==='forceManualHat'){
   world.events.forceManualHat=!world.events.forceManualHat
   if(world.events.forceManualHat){cfg.autonomy=true;cfg.collisions=true}
 }
 if(k==='hatSwap'||k.startsWith('hatSteal')){
   const swap=k==='hatSwap'
   if((swap?!(cfg.hat0&&cfg.hat1):!(i?cfg.hat0:cfg.hat1))||!cfg.speed0||!cfg.speed1)return
   release();voices.reset(world);cfg.autonomy=true;cfg.collisions=true
   world.pair.demo(world,swap?2:i?7:0,true)
 }
 if(k==='hatFlight'){
   release();voices.reset(world);cfg.collisions=true
   world.pair.demo(world,2)
 }
 if(k==='hat0'||k==='hat1')world.hats.reconcile(world)
 if((!cfg.hat0&&!cfg.hat1)||!cfg.speed0||!cfg.speed1||!cfg.collisions||!cfg.autonomy)world.events.forceManualHat=false
 if(k==='forceStack'){
   world.stack.forceNext=!world.stack.forceNext
   if(world.stack.forceNext){cfg.autonomy=true;cfg.collisions=true}
 }
 if(k.startsWith('stackCase')){
   release();voices.reset(world);cfg.autonomy=true;cfg.collisions=true
   if(i<2)world.stack.demo(world,i)
   else world.jealousy.demo(world,i-2,true,true)
 }
 if(k==='forceJump'){
   world.jealousy.forceNext=!world.jealousy.forceNext
   if(world.jealousy.forceNext)cfg.autonomy=true
 }
 if(k.startsWith('jumpCase')){
   release();voices.reset(world);cfg.autonomy=true;cfg.collisions=true
   world.jealousy.demo(world,i%2,i<2)
 }
 if(k==='skipWait')world.events.skip(world)
 if(k==='endEvent')world.events.finish(world,'手动结束')
 if(k.startsWith('life')){
   release();cfg.autonomy=true
   const scene=Number(k.slice(4))
   if(scene===9||scene===10)cfg.collisions=true
   world.life.demo(world,scene)
 }
 if(!cfg.restLock&&['autonomy','rest','peek'].includes(k))world.life.cancel(world)
 if(k==='special'||k==='party'||k==='voiceMode')world.events.syncProfile(world)
 if(['freeze','reverse','random','demo'].some(prefix=>k.startsWith(prefix))){
   world.events.finish(world,'调试接管')
   if(world.life.resting)world.life.cancel(world)
   else world.life.interrupt(i)
 }
 if(k.startsWith('life')||k.startsWith('demo')||k.startsWith('case')||k.startsWith('random'))voices.reset(world)
 // A manual preview launches between ticks. Observe before Life clears its single-step cue.
 if(!paused&&k.startsWith('life')&&world.life.call?.kind==='自然掉落')voices.observe(world)
 if(k.startsWith('case')){
   release();cfg.collisions=true
   if(i===8||i===9)cfg.autonomy=true
   world.pair.demo(world,i)
 }
 if(k==='collisions'||k.startsWith('demo')||k.startsWith('random')||k.startsWith('reverse'))world.pair.clear()
 if(k.startsWith('reverse'))world.reverse(i)
 if(k.startsWith('freeze'))a.frozen=!a.frozen
 if(k.startsWith('demo')){
   const b=a,toss=k.startsWith('demoThrow')
   const dir=i?-1:1,u=world.unit
   b.frozen=false;b.trail=[]
   b.body.launch(world,i,world.w*(toss?(i?.8:.2):(i?.65:.35)),world.h*(toss?.55:.23),
     toss?dir*1360*u*cfg.throwPower/100:0,toss?-865*u*cfg.throwPower/100:0)
 }
 if(k.startsWith('random')){a.body.mode='edge';a.d=world.random()*world.length;a.trail=[]}
 if(k==='trails')for(const actor of world.actors)actor.trail=[]
 if(k==='light'||k==='reset'||k==='restart'){light();background.layout()}
 if(!we){
  $('start').innerHTML=icon(paused?'play':'pause')
  $('running').textContent=paused?'已暂停':'运行中';$('running').classList.toggle('off',paused)
 }
 dirty=true;deadline=0;last=0
}
function record(name:string,i=selected){
 if(!cfg.log&&!probe)return
 if(name==='move'&&performance.now()-lastMove<140)return
 lastMove=performance.now()
 const p=paint.pointer
 log.unshift((performance.now()/1000).toFixed(2)+'  '+name+'  '+(icons[i]||'—')+'  '+Math.round(p.x)+','+Math.round(p.y))
 if(log.length>8)log.pop()
}
function release(p?:Point){
 clearTimeout(timer);world.pending=-1
 if(world.hats.carrying){
   const owner=world.hats.drop(world,moved?p:undefined)
   if(owner>=0&&!paused)voices.hatGift(world,owner)
   record(owner>=0?'gift':'return')
 }
 if(world.drag>=0){
   const a=world.actors[world.drag]
   a.body.release(world,world.drag,p&&moved?history.velocity():{x:0,y:0},moved)
   if(p&&!paused){
     if(a.body.mode==='air'&&Math.hypot(a.body.vx,a.body.vy)>740*world.unit)
       paint.reactions?.touch(world,world.drag,'throw',performance.now())
     voices.release(world,world.drag)
   }
   else voices.stop(world)
   record('drop')
 }
 if(world.jealousy.actor>=0)world.events.finish(world,'松手')
 selected=-1;world.drag=-1;start=null;moved=reportedLeft=hatPress=false;dirty=true
 canvas.style.cursor='default'
}
function input(e:MouseEvent){
 if(!paint||cfg.restLock||hostPause||document.hidden||background.editing)return
 // Some wallpaper hosts omit button masks altogether. Only trust a transition
 // after observing a held left button on a move in this gesture.
 if(start&&e.type==='mousemove'){
   if(e.buttons&1)reportedLeft=true
   else if(reportedLeft){release();return}
 }
 const box=canvas.getBoundingClientRect()
 if(!box.width||!box.height){
   if(start&&e.type==='mouseup'&&e.button===0)release()
   return
 }
 const p=paint.pointer={x:(e.clientX-box.left)*world.w/box.width,y:(e.clientY-box.top)*world.h/box.height}
 if(e.target===canvas||we){
   if(world.life.resting){dirty=true;deadline=0}
   world.life.pointer(world,p)
 }
 const hit=e.target===canvas||we?paint.hit(p):-1
 function advancePress(){
   if(!start)return
   history.push(p,e.timeStamp)
   if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>=MOVE_PX)moved=true
   if(moved||performance.now()-pressedAt>=HOLD_MS)lift()
   if(world.hats.carrying&&moved){
     world.hats.move(p);dirty=true
   }else if(world.drag>=0&&moved){
     world.actors[selected].body.move(world,selected,p);dirty=true
   }
 }
 if(e.type==='mousedown'&&e.button===0){
   release();selected=hit;record('down')
   if(!paused&&hit<0&&cfg.voiceMode>=2)voices.unlock(world)
   if(hit>=0){
    hatPress=paint.handle(p,hit)
    if(!paused)voices.prepare(world,hit,hatPress)
    start={x:e.clientX,y:e.clientY};world.pending=hit
    pressedAt=performance.now();timer=window.setTimeout(lift,HOLD_MS)
    origin=p;history.samples.length=0;history.push(p,e.timeStamp)
    if(!we)e.preventDefault()
   }
 }else if(e.type==='mousemove'){
   advancePress()
   if(cfg.mouse||probe)dirty=true
   record('move',selected<0?hit:selected)
 }else if(e.type==='mouseup'&&e.button===0){
   advancePress();record('up',selected)
   if(start&&world.drag<0&&!world.hats.carrying){
     record('click')
     if(!paused){
       paint.reactions?.touch(world,selected,'click',performance.now())
       voices.interact(world,selected,'单击')
     }
   }
   release(p)
 }
 canvas.style.cursor=world.drag>=0||world.hats.carrying?'grabbing':hit>=0?paint.handle(p,hit)?'move':'grab':'default'
 if(__PET__)updateHit()
}
function stats(){
 const {x,y}=paint.pointer
 const mouse='X '+x.toFixed(0)+'   Y '+y.toFixed(0)+'   '+(world.drag>=0?(moved?'拖动':'提起'):selected>=0?'按下':'松开')+'   '+(icons[world.drag]||icons[paint.hit({x,y})]||'—')
 if(we){
   if(probe)$('probe').textContent='DARLING  /  TEST    '+fps.toFixed(1)+' / '+effectiveFps(cfg)+' FPS   '+cfg.rate+'×\n'+mouse+'\n'+log.slice(0,5).join('\n')
   return
 }
 status(world)
 const timer=voices.clock
 $('voiceInfo').textContent=voices.message
 $('voiceTimer').textContent=cfg.voiceMode===2?'已蠕动 '+Math.floor(timer.elapsed)+' 秒   当前概率 '+timer.probability(world)+'%':cfg.voiceMode===3?'热闹 · 待接话 '+timer.waiting+' 声':cfg.voiceMode===1?'仅响应鼠标操作':'已静音'
 const playing=voices.audio,pan=Math.round((playing?.position||0)*100)
 $('voiceLog').textContent=voices.log.join('\n')||'等待播放…'
 $('soundPan').textContent=pan?(pan<0?'左 ':'右 ')+Math.abs(pan)+'%':'居中'
 $('soundBar').style.width=voices.progress*100+'%'
 $('soundCache').textContent='缓存 '+voices.cached+' / 12'
 $('voiceHint').textContent=['停止播放所有声音。','点击、提起和投掷时回应。自然相遇保持安静。','偶尔主动呼唤和接话。躲猫猫探头时有 50% 概率叫一声，发呆时有 30%。碰撞时合声。','频繁轮流呼唤和抢话。每次躲猫猫探头、发呆都叫一声，碰撞时合声。'][cfg.voiceMode]
 $('voiceSource').textContent=voices.preview?'单声已审 · 合声试听':'已审核声音库'
 $('fps').textContent=fps.toFixed(1)+' FPS'
 $('time').textContent=world.time.toFixed(1)+' s'
 $('perf').textContent='帧间隔   '+(fps?1000/fps:0).toFixed(1)+' ms\n逻辑     '+logic.toFixed(2)+' ms\n绘制提交 '+paintTime.toFixed(2)+' ms\n'+world.actors.map((a,i)=>a.name.padEnd(8)+(!world.visible(i)||!paint.poses[i]?'已隐藏':Math.round(paint.poses[i].x)+', '+Math.round(paint.poses[i].y))).join('\n')+'\n'+mouse
 $('events').textContent=cfg.log?(log.join('\n')||'等待输入…'):'记录未开启'
 if(cfg.mouse)$('tip').textContent=mouse
 else if(!$('tip').querySelector('svg'))$('tip').innerHTML=icon('cursor')+'按住提起 · 快甩投掷 · 靠边松手吸附'
}
function driveWindow(now:number,time?:number){
 const a=world.actors[0].body,b=world.actors[1].body
 const stacked=world.stack.top>=0
 const first=a.rail?a.windowInput(world,0,now,time):undefined
 const second=b.rail?b.windowInput(world,1,now,time):undefined
 if(stacked&&world.stack.top<0&&(first||second))voices.windowCalls(world,first??second,first??second)
 else if(first||second)voices.windowCalls(world,first,second)
}
function animate(now:number){
 requestAnimationFrame(animate)
 if(hostPause||document.hidden){deadline=0;last=0;return}
 // Some hosts change the backing density without a CSS resize or media event.
 if(now-lastDensityCheck>=500){
   lastDensityCheck=now
   if(devicePixelRatio!==fittedDensity)fit()
 }
 if(we&&!dirty&&!cfg.show0&&!cfg.show1&&(__PET__||background.custom)){deadline=0;last=0;return}
 if(now<deadline-.6)return
 const following=__PET__&&now<followUntil
 const dt=1000/(following?effectiveFps(cfg):paintLimit(world))
 deadline=deadline&&now-deadline<dt?deadline+dt:now+dt
 const elapsed=last?Math.min(1,(now-last)/1000):0
 if(!paused)world.life.clock(world,elapsed)
 // Allow an intentionally low frame cap, but do not replay a long stall at once.
 if(!paused)acc+=Math.min(Math.max(.12,dt*.00115),elapsed)*cfg.rate
 last=now
 const begin=performance.now()
 if(__PET__&&!paused)driveWindow(performance.timeOrigin+begin)
 // Match the scheduler's 0.6 ms early-frame tolerance. Carry the small negative
 // remainder into the next frame so a slightly early callback cannot speed up time.
 while(!paused&&acc+.0006>=step){
   world.tick()
   if(__PET__&&(world.actors[0].body.rail?.lift||world.actors[1].body.rail?.lift))
     driveWindow(performance.timeOrigin+begin)
   paint.reactions?.observe(world,begin);voices.observe(world,history);acc-=step
 }
 if(!paused&&(cfg.show0||cfg.show1))voices.update(world,elapsed)
 const render=performance.now()
 if(dirty||following||!paused&&(cfg.rate>=.4||world.time!==lastDrawTime)){
   lastDrawTime=world.time
   paint.draw();dirty=false;draws++
   if(__PET__)updateHit()
   logic=logic*.9+.1*(render-begin);paintTime=paintTime*.9+.1*(performance.now()-render)
 }
 if(!report)report=now
 if(now-report>=500){
   fps=draws*1000/(now-report);draws=0;report=now
 }
 if(!(we&&!probe)&&now-lastStats>=128){lastStats=now;stats()}
}
let lastStats=-500,lastDrawTime=-1
const wallpaperPropertyListener={
 applyGeneralProperties(p:any){
   if(Number.isFinite(p.fps))cfg.fps=clamp(p.fps,1,360)
   deadline=0
 },
 applyUserProperties(p:any){
   if(!we)return
   const enabled=cfg.voiceMode,interval=cfg.quietSeconds
   const adjust='imageZoom' in p||'imageX' in p||'imageY' in p
   const {rest,restLock,show0,show1,size0,size1}=cfg
   for(const [key,prop] of Object.entries(p) as [string,{value:any}][]){
    if(key==='frameLimit'){
      const limit=Number(prop.value)
      if(frameLimits.includes(limit)){cfg.frameLimit=limit;deadline=0}
      continue
    }
    if(key==='rate'){
      const rate=Number(prop.value)
      if(rates.includes(rate))cfg.rate=rate
      continue
    }
    if(key==='fallChance'){
      const level=fallLevels.find(([n])=>String(n)===String(prop.value))
      if(level)cfg.fallChance=level[0]
      continue
    }
    if(key==='specialFrequency'){
      const n=Number(prop.value)
      if(Number.isInteger(n)&&n>=0&&n<=2)cfg.specialFrequency=n
      continue
    }
    if(key==='voiceMode'){
      const n=Number(prop.value)
      if(Number.isInteger(n)&&n>=0&&n<=3)cfg.voiceMode=n
      continue
    }
    if(key==='autoVoice'&&!('voiceMode' in p)){cfg.voiceMode=prop.value?2:1;continue}
    if(key==='probe'){probe=!!prop.value;$('probe').hidden=!probe;continue}
    if(!['show0','show1','party','restLock','light','imageZoom','imageX','imageY','size0','size1','speed0','speed1','hat0','hat1','collisions','interest','rest','restSeconds','special','voiceVolume'].includes(key))continue
    try{const v=readConfig({[key]:prop.value});Object.assign(cfg,{[key]:v[key as keyof typeof cfg]})}catch{}
   }
   if(typeof p.background?.value==='string')background.host(p.background.value)
   if(adjust)background.layout()
   if(show0!==cfg.show0||show1!==cfg.show1)visibilityChanged()
   if('light' in p)light()
   if(restLock!==cfg.restLock)restChanged()
   else if(cfg.restLock&&(size0!==cfg.size0||size1!==cfg.size1))world.life.resizeRest(world)
   else if(!cfg.restLock&&rest!==cfg.rest)world.life.cancel(world)
   world.events.syncProfile(world)
   world.hats.reconcile(world)
   if(enabled!==cfg.voiceMode||interval!==cfg.quietSeconds)voices.reset(world)
   syncAudio()
   dirty=true
 },
 setPaused(v:boolean){hostPause=v;syncPlayback()}
}
Object.assign(window,{wallpaperPropertyListener})
function syncPlayback(){
 world.ledgeHistory.length=0
 lifts?.reset()
 if(__PET__)for(const a of world.actors)a.body.resetWindowMotion()
 if(hostPause||document.hidden)release()
 if(__PET__)updateHit()
 syncAudio()
 last=0;deadline=0;acc=0;dirty=true
}
async function boot(){
 paint=new Paint(canvas,world,await assets())
 paint.reactions=new Smiles()
 paint.customBackground=background.custom
 if(!we){
   sync=init(world,action)
   const file=$<HTMLInputElement>('pictureFile')
   $('choosePicture').onclick=()=>file.click()
   file.onchange=()=>{
     if(file.files?.[0])background.select(file.files[0])
     file.value=''
   }
   $('reframe').onclick=()=>background.reframe()
   $('clearPicture').onclick=()=>background.clear()
   initRuns(world,voices)
   $<HTMLSelectElement>('size').onchange=fit
   action('ready')
 }
 fit();light();stats()
 new ResizeObserver(fit).observe(view)
 for(const event of ['mousedown','mouseup','mousemove'] as const)window.addEventListener(event,input)
 window.addEventListener('blur',()=>release())
 window.addEventListener('pointercancel',()=>{if(start)release()})
 document.addEventListener('visibilitychange',syncPlayback)
 syncAudio()
 if(__PET__){
   paint.railView=new RailView()
   petHost.preview(i=>{
     if(!hostPause&&!paused&&!document.hidden&&!cfg.restLock&&world.visible(i))
       voices.interact(world,i,'单击')
   })
 }
 if(__PET__)petHost.ready(({paused,props})=>{
   if(paused){paint.railView?.reset();followUntil=0}
   if(paused&&!hostPause)wallpaperPropertyListener.setPaused(true)
   wallpaperPropertyListener.applyUserProperties(Object.fromEntries(Object.entries(props).map(([key,value])=>[key,{value}])))
   if(!paused&&hostPause)wallpaperPropertyListener.setPaused(false)
   updateHit()
 },(items,time)=>{
   if(time===undefined||paused||hostPause||document.hidden||cfg.restLock||
      Math.abs(performance.timeOrigin+performance.now()-time)>80)lifts?.reset()
   else lifts?.record(items,time,world.unit)
   if(time===undefined||hostPause||document.hidden)paint.railView?.reset()
   else paint.railView?.record(items,time)
   const supported=world.actors.some(a=>a.body.rail)
   world.ledges=items
   if(time===undefined||hostPause||paused||document.hidden){
     for(const a of world.actors)if(a.body.rail)a.body.resetWindowMotion()
   }else driveWindow(performance.timeOrigin+performance.now(),time)
   if(hostPause||document.hidden)world.ledgeHistory.length=0
   if(supported){
     const now=performance.now()
     if(now>=followUntil)deadline=0
     dirty=true;followUntil=now+85
   }
 })
 if(!we)Object.assign(window,{darling:{world,paint,action,sync,voices}})
 requestAnimationFrame(animate)
}
boot().catch(err=>{console.error(err);$('app').textContent='壁纸载入失败，请检查 sprites 目录。'})
