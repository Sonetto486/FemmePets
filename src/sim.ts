import {centered,zoomRange} from './framing.ts'
import {Hats} from './hats.ts'
import {behavior} from './behavior.ts'
import {Stack} from './stack.ts'
import {Jealousy} from './jealousy.ts'
import {EventDirector} from './events.ts'
import {Life} from './life.ts'
import {Encounters} from './encounter.ts'
export const fallLevels=[[0,"关闭"],[5,"偶尔"],[15,"正常"],[35,"频繁"]] as const
export const frameLimits=[0,30,60,120]
export const effectiveFps=(cfg:Config)=>cfg.frameLimit||cfg.fps
// Pointer-driven poses may change between fixed simulation ticks.
export function paintLimit(w:World){
 const cap=effectiveFps(w.cfg)
 if(w.drag>=0||w.pending>=0||w.cfg.mouse)return cap
 if(w.life.resting&&w.life.pets.every((p,i)=>!w.visible(i)||p.kind==='休息'))return Math.min(cap,24)
 return Math.min(cap,Math.max(24,w.cfg.rate/step))
}
export const rates=[.1,.25,.5,1,2,5,10]
import {Motion} from './motion.ts'
import {Routes} from './routes.ts'
import {edge,step,wrap} from './geometry.ts'
export * from './geometry.ts'
export type Actor = {body:Motion,name:string,d:number,dir:number,frozen:boolean,next:number,phase:number,turn:number,trail:{x:number,y:number}[],sample:number}
export type Point={x:number,y:number}
export type Ledge={id:string,l:number,r:number,y:number,origin:number,width:number,height?:number,
 riseAt?:number,lift?:{time:number,speed:number,drift:number}}
export const defaults=()=>({
 ...centered,seed:20261225, fps:60, frameLimit:0, rate:1, snow:true,flakes:72,wind:100,light:100, turn:10,
 show0:true,show1:true,size0:100,size1:100,speed0:90,speed1:110,hat0:true,hat1:true,
 gravity:100,bounce:43,throwPower:100,swing:100,snap:24,
 collisions:true,clashChance:60,passChance:20,voiceMode:1,voiceMemory:true,voiceVolume:45,quietSeconds:30,knockback:100,sparks:true,contacts:false,
 autonomy:true,interest:65,fallChance:15,peek:true,rest:true,restSeconds:180,restLock:false,special:true,specialFrequency:1,party:false,
 bounds:false,trails:false,arrows:false,mouse:false,log:false
})
export type Config=ReturnType<typeof defaults>
export const limits:Record<string,[number,number]>={
 imageZoom:[...zoomRange],imageX:[0,100],imageY:[0,100],seed:[1,4294967295],fps:[10,360],frameLimit:[0,120],rate:[.1,10],flakes:[0,200],wind:[0,250],light:[10,150],
 gravity:[40,200],bounce:[0,75],throwPower:[0,180],swing:[0,180],snap:[0,60],
 clashChance:[0,100],passChance:[0,100],voiceMode:[0,3],voiceVolume:[0,100],quietSeconds:[10,120],knockback:[50,145],
 interest:[0,100],fallChance:[0,60],restSeconds:[30,600],specialFrequency:[0,2],
 turn:[0,100],size0:[40,180],size1:[40,180],speed0:[0,300],speed1:[0,300]
}
export function readConfig(input:any){
 const cfg=defaults()
 if(!input || typeof input!=='object') throw Error('配置格式有误')
 for(const key of Object.keys(cfg) as (keyof Config)[]){
   const val=input[key]
   if(val===undefined)continue
   if(typeof cfg[key]!==typeof val)throw Error('请检查 '+key)
   if(typeof val==='number'){
     const [min,max]=limits[key]
     if(!Number.isFinite(val)||val<min||val>max||key!=='rate'&&key!=='imageX'&&key!=='imageY'&&!Number.isInteger(val))throw Error(key+' 超出范围')
   }
   Object.assign(cfg,{[key]:val})
 }
 if(!frameLimits.includes(cfg.frameLimit))throw Error('帧率上限无效')
 if(input.voiceMode===undefined&&typeof input.autoVoice==='boolean')cfg.voiceMode=input.autoVoice?2:1
 if(input.passChance===undefined&&input.clashChance!==undefined)cfg.passChance=0
 cfg.clashChance=Math.min(cfg.clashChance,100-cfg.passChance)
 return cfg
}
export class World{
 routes=new Routes()
 private surfaces:Ledge[]=[]
 // Consume all motion samples once per simulation step. Both actors see
 // the same path, including multiple window moves at low playback speeds.
 ledgeHistory:Ledge[][]=[]
 get ledges(){return this.surfaces}
 set ledges(next:Ledge[]){
   this.routes.update(this.surfaces,next,this.time)
   if(this.actors.some(a=>a.body.mode==='air')){
     if(this.ledgeHistory.length>=24)this.ledgeHistory.shift()
     this.ledgeHistory.push(this.surfaces)
   }
   this.surfaces=next
   for(const [i,a] of this.actors.entries()){
     if(a.body.rail)a.body.followWindow(this,i)
     else if(a.body.mode==='air')a.body.followStroke(this,i)
     else if(a.body.mode==='link')a.body.checkLink(this,i)
   }
 }
 hats=new Hats()
 stack!:Stack
 jealousy!:Jealousy
 events!:EventDirector
 life=new Life()
 pair=new Encounters()
 w=1920;h=1080;time=0;seed=1;actors:Actor[]=[];drag=-1;pending=-1;cfg:Config
 constructor(cfg:Config){this.cfg=cfg;this.reset()}
 get unit(){return Math.min(this.w/1920,this.h/1080)}
 get length(){return 2*(this.w+this.h)}
 random(){
   this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
   return this.seed/4294967296
 }
 reset(){
   this.routes=new Routes()
   this.ledgeHistory.length=0
   this.hats.reset()
   this.stack=new Stack(this.cfg.seed)
   this.jealousy=new Jealousy(this.cfg.seed)
   this.events=new EventDirector(this.cfg.seed)
   this.life=new Life()
   this.pair=new Encounters()
   this.time=0;this.pending=-1;this.drag=-1;this.seed=this.cfg.seed
   this.actors=['02','Femme'].map((name,i)=>({name,body:new Motion(),d:this.w*(i?.76:.24),dir:this.random()<.5?-1:1,frozen:false,
     next:2+2*this.random(),phase:i*.93,turn:0,trail:[],sample:0}))
   if(this.cfg.restLock)this.syncRest()
 }
 // Manual rest is independent of idle sleep and keeps the user's settings.
 syncRest(){
   this.ledgeHistory.length=0
   this.life.cancel(this)
   if(!this.cfg.restLock)return
   this.drag=this.pending=-1
   this.pair.clear();this.hats.clear()
   this.jealousy=new Jealousy(this.cfg.seed)
   this.stack=new Stack(this.cfg.seed)
   this.events.forceManualHat=false
   for(const a of this.actors){
     a.body=new Motion();a.trail=[];a.turn=0;a.next=3;a.frozen=false
   }
   this.life.stayAsleep(this)
 }
 resize(w:number,h:number){
   if(!(w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h))||w===this.w&&h===this.h)return
   this.ledgeHistory.length=0
   this.hats.clear()
   if(!this.life.resting)this.life.cancel(this)
   this.pair.clear()
   for(const a of this.actors){
     const e=edge(a.d,this.w,this.h)
     const u=e.x/this.w,v=e.y/this.h
     if(!a.body.rail)a.d=[u*w,w+(1-v)*h,2*w+h-u*w,2*w+h+v*h][e.i]
     a.body.resize(w/this.w,h/this.h,Math.min(w/1920,h/1080)/this.unit)
     a.trail=[]
   }
   this.w=w;this.h=h
   if(this.life.resting)this.life.resizeRest(this)
 }
 visible(i:number){return i===0?this.cfg.show0:i===1?this.cfg.show1:this.dual}
 get dual(){return this.cfg.show0&&this.cfg.show1}
 // Rail references identify a single visible segment, not just a window.
 get sharedRail(){
   const a=this.actors[0].body,b=this.actors[1].body
   return a.mode==='ledge'&&b.mode==='ledge'&&!!a.rail&&a.rail===b.rail
 }
 get together(){return this.sharedRail||this.actors.every(a=>a.body.mode==='edge')}
 get anyVisible(){return this.cfg.show0||this.cfg.show1}
 get behavior(){return behavior(this.cfg)}
 get clashChance(){return this.cfg.party?80:this.cfg.clashChance}
 get passChance(){return this.cfg.party?10:this.cfg.passChance}
 // Keep the remaining pet's trajectory, the ambient wait and both profiles.
 visibilityChanged(){
   this.ledgeHistory.length=0
   if(this.cfg.restLock){this.syncRest();return}
   this.life.cancel(this)
   this.pair.clear();this.hats.reset()
   this.jealousy=new Jealousy(this.cfg.seed)
   this.stack=new Stack(this.cfg.seed)
   this.events.forceManualHat=false
   for(const [i,a] of this.actors.entries()){
     if(!this.visible(i)){
       a.body=new Motion();a.trail=[];a.turn=0;a.frozen=false
     }
   }
 }
 speed(i:number){return this.unit*156*(i?this.cfg.speed1:this.cfg.speed0)/100}
 reverse(i:number){
   const a=this.actors[i];a.dir*=-1;a.turn=.24;a.next=5+this.random()*2
 }
 tick(){
   this.time+=step
   if(this.cfg.restLock){
     if(!this.life.resting)this.syncRest()
     if(this.anyVisible)this.life.tick(this)
     return
   }
   if(!this.anyVisible)return // Snow keeps moving without ticking hidden actors.
   if(this.hats.active||this.hats.swapped)this.hats.reconcile(this)
   this.events.tick(this)
   this.life.tick(this)
   if(this.life.resting)return
   for(let i=0;i<2;i++){
     const a=this.actors[i]
     if(!this.visible(i)||i===this.stack.top||this.stack.top>=0&&this.pending>=0||i===this.pending||a.frozen&&i!==this.drag)continue
     if(a.body.mode!=='edge'){a.body.tick(this,i);continue}
     if(i===this.drag||this.hats.carrying&&this.hats.target(this)===i)continue
     a.turn=Math.max(0,a.turn-step)
     const mood=this.life.pets[i]
     if(this.events.duet.hold[i]||mood.kind||this.jealousy.actor===i||this.stack.hovering(this,this.drag))continue
     const v=this.hats.chase?this.hats.chase.speed(this,i):this.life.sync?this.events.duet.boost[i]*(this.speed(0)+this.speed(1))/2:this.pair.speed(this,i)*(mood.look>0?1.24:1)
     if(!v)continue
     if(!this.hats.chase&&this.stack.top<0&&!this.life.sync&&!this.pair.passing&&!this.pair.plan&&(a.next-=step)<=0){
       if(this.random()<(this.cfg.party?.15:this.cfg.turn/100))this.reverse(i)
       else a.next=2+this.random()*2
     }
     a.phase+=step*(this.life.sync?13:i?13.45:12.63)*Math.min(1.6,v/(this.unit*140))
     if(this.surfaces.length&&v>0&&a.body.tryWall(this,i,step*v))continue
     a.d=wrap(a.d+step*v*a.dir,this.length)
   }
   this.ledgeHistory.length=0
   if(!this.dual)return
   this.stack.follow(this)
   this.pair.tick(this)
   this.hats.chase?.track(this)
 }
}
