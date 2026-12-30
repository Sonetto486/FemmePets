import type {Point,World} from './sim.ts'
import {step,edge,nearest,wrap,clamp} from './geometry.ts'
import {Motion} from './motion.ts'

export const behaviors=['发呆','藏猫猫','左墙滑落','右墙滑落','倒挂掉落','双双掉落','同步蠕动','一起休息']
const {abs,min,max,sign,cos,sin,PI}=Math
const smooth=(x:number)=>.5-.5*cos(PI*clamp(x,0,1))
const delta=(d:number,w:World)=>wrap(d+w.length/2,w.length)-w.length/2
const state=()=>({kind:'',age:0,until:0,depth:0,lean:0,wait:0,relocated:false,look:0})
export class Life{
 pets=[state(),state()]
 call:{role:number,kind:'发呆'|'藏猫猫'|'自然掉落'}|null=null
 quiet=0
 resting=false
 sync=0
 last='等待第一次自主行为'
 private target=[0,0]
 private cursor:Point|null=null
 private recent=0
 private next=8
 private check=0
 private seed=0
 private random(w:World){
   this.seed=(Math.imul(this.seed||w.cfg.seed,22695477)+1)>>>0
   return this.seed/4294967296
 }
 // Only active, visible seconds count towards sleep. No OS-wide input hooks.
 clock(w:World,seconds:number){
   if(w.cfg.restLock||!w.anyVisible)return
   w.events.clock(w,seconds)
   if(w.drag>=0||w.pending>=0)this.quiet=0
   else if(w.cfg.rest)this.quiet+=seconds
   this.recent=max(0,this.recent-seconds)
 }
 pointer(w:World,p:Point){
   if(w.cfg.restLock)return
   this.quiet=0;this.recent=3;this.cursor=p
   if(this.resting){
     this.resting=false;this.last='醒来'
     for(const [i,a] of w.actors.entries()){
       a.next=3;a.turn=.22;a.dir=i?1:-1
       this.pets[i].kind='';this.pets[i].wait=2
     }
     w.pair.clear()
   }
 }
 cancel(w:World){
   w.events.finish(w)
   this.call=null
   this.pets=[state(),state()];this.resting=false;this.quiet=this.sync=this.recent=0
   this.next=w.time+8;this.check=w.time+1
 }
 interrupt(i:number){
   this.pets[i]=state();this.sync=0
 }
 get isolated(){return this.resting||this.pets.some(p=>p.kind==='藏猫猫')}
 // Only solo slips announce themselves. Paired drops use their own collision sound.
 private slip(w:World,i:number){
   if(this.fall(w,i))this.call={role:i,kind:'自然掉落'}
 }
 fall(w:World,i:number){
   const a=w.actors[i],b=a.body,p=b.pose(w,i),s=edge(a.d,w.w,w.h).i
   if(!s)return
   const half=p.sy*(p.image<2?230:185),u=w.unit
   const x=p.x+sin(p.angle)*half,y=p.y-cos(p.angle)*half
   const side=s===1?-1:s===3?1:0
   const vx=side?(s===1?-350:245)*u:-a.dir*135*u
   b.launch(w,i,x,y,vx,(side?120:45)*u,p.angle)
   b.spin=side?side*(s===1?8.2:5.8):a.dir*3.9
   this.interrupt(i);a.turn=0;a.next=3
   this.pets[i].wait=9
   this.last=a.name+' · '+['','右墙滑落','倒挂掉落','左墙滑落'][s]
   return true
 }
 disappointed(w:World,i:number){
   this.begin(w,i,'发呆')
   this.pets[i].until=1.2
 }
 private begin(w:World,i:number,kind:string){
   const p=this.pets[i]
   p.kind=kind;p.age=0;p.until=kind==='藏猫猫'?3.35:1.2+this.random(w)*1.45
   p.relocated=false;this.last=w.actors[i].name+' · '+kind
 }
 private targetCorner(w:World){
   const [a,b]=w.actors,u=w.unit
   const l=193*u*w.cfg.size0/100,r=193*u*w.cfg.size1/100
   const gap=1.23*u*(w.cfg.size0+w.cfg.size1)
   const left=[l,w.dual?l+gap:r],right=[w.dual?w.w-r-gap:w.w-l,w.w-r]
   const cost=(v:number[])=>Number(w.visible(0))*abs(delta(v[0]-a.d,w))+Number(w.visible(1))*abs(delta(v[1]-b.d,w))
   this.target=cost(left)<=cost(right)?left:right
 }
 resizeRest(w:World){
   this.targetCorner(w)
   for(const [i,a] of w.actors.entries()){
     if(!w.speed(i)&&!w.cfg.restLock)this.target[i]=a.d
     else if(this.pets[i].kind==='休息')a.d=this.target[i]
     else a.dir=sign(delta(this.target[i]-a.d,w))||a.dir
   }
 }
 stayAsleep(w:World){
   this.nap(w)
   for(const [i,a] of w.actors.entries()){
     if(!w.visible(i))continue
     a.d=this.target[i]
   }
   this.settle(w)
 }
 private nap(w:World){
   this.targetCorner(w)
   this.resting=true;this.last=w.dual?'一起休息':'休息';this.sync=0
   for(const i of [0,1]){
     this.pets[i]=state()
     w.actors[i].dir=sign(delta(this.target[i]-w.actors[i].d,w))||1
   }
   w.pair.clear()
 }
 private settle(w:World){
   for(const [i,a] of w.actors.entries()){
     if(!w.visible(i))continue
     // Setting speed to zero on the way to the corner means resting in place.
     if(!w.speed(i))this.target[i]=a.d
     const p=this.pets[i],d=delta(this.target[i]-a.d,w),u=w.unit
     const v=min(w.speed(i)*1.22,abs(d)*3+20*u)
     const dx=sign(d)*min(abs(d),v*step)
     if(dx){a.d=wrap(a.d+dx,w.length);a.phase+=abs(dx)/u*.08}
     a.turn=0
     if(abs(d)<.01){
       a.dir=i?-1:1;p.age+=step;p.kind='休息'
       p.depth=(.105+.015*sin(2.2*p.age+i))*smooth(p.age/.7)
     }else p.kind='回角落'
   }
 }
 private updatePet(w:World,i:number){
   const p=this.pets[i],a=w.actors[i]
   p.wait=max(0,p.wait-step);p.look=max(0,p.look-step)
   if(a.body.mode!=='edge'){p.kind='';p.depth=p.lean=0;return}
   if(!p.kind){p.depth=max(0,p.depth-step*1.6);return}
   const before=p.age,t=p.age+=step
   if(p.kind==='藏猫猫'){
     // The second rise reveals the face at the new location.
     if(before<2.84&&t>=2.84)this.call={role:i,kind:p.kind}
     // Sink until only the hat is visible. Change edges only while fully hidden.
     p.depth=.79*smooth(t/.46)+.47*smooth((t-1.25)/.3)-.68*smooth((t-2.30)/.32)-.58*smooth((t-2.84)/.4)
     if(t>=1.8&&!p.relocated){
       const candidates=[.23*w.w,.77*w.w,w.w+.5*w.h,w.w*1.28+w.h,w.w*1.72+w.h,2*w.w+1.5*w.h]
       const other=w.actors[1-i]
       const occupied=other.body.mode==='held'?nearest(other.body.x,other.body.y,w.w,w.h):other.d
       const free=candidates.filter(d=>(!w.dual||abs(delta(d-occupied,w))>550*w.unit)&&abs(delta(d-a.d,w))>460*w.unit)
       a.d=(free.length?free:candidates)[Math.floor(this.random(w)*(free.length||candidates.length))]
       a.trail=[];p.relocated=true
     }
   }else{
     if(p.kind==='发呆'&&before<.12&&t>=.12)this.call={role:i,kind:p.kind}
     p.lean=(i?-1:1)*.13*smooth(t/.35)*smooth((p.until-t)/.36)
   }
   if(t>=p.until){p.kind='';p.depth=p.lean=0;p.wait=5;a.next=2.5}
 }
 private notice(w:World,i:number){
   const a=w.actors[i],p=this.pets[i],cur=this.cursor
   if(!cur||!this.recent||p.wait||a.turn||!w.cfg.interest)return
   const point=edge(a.d,w.w,w.h)
   if(Math.hypot(cur.x-point.x,cur.y-point.y)>660*w.unit)return
   const d=delta(nearest(cur.x,cur.y,w.w,w.h)-a.d,w)
   if(abs(d)<105*w.unit||this.random(w)*100>=w.cfg.interest*(i?1:.74))return
   if(a.dir!==sign(d))w.reverse(i)
   p.wait=4.8;p.look=1.45;a.next=max(a.next,2)
   this.last=a.name+' · 追鼠标'
 }
 private nextAction(w:World){
   this.next=w.time+(w.cfg.party?2+this.random(w):3+2*this.random(w))
 }
 tick(w:World){
   this.call=null
   if(w.cfg.restLock){this.settle(w);return}
   if(!w.cfg.autonomy)return
   if(w.cfg.party&&this.next>w.time+3)this.nextAction(w)
   const [a,b]=w.actors
   if(this.resting){this.settle(w);return}
   // Existing animation clocks belong to individual pets. Only joint decisions need both.
   for(let i=0;i<2;i++){
     if(w.visible(i)&&i!==w.drag&&i!==w.pending&&!w.actors[i].frozen)this.updatePet(w,i)
   }
   if(w.events.current||w.hats.active)return
   if(!w.dual){
     const i=w.visible(0)?0:1,a=w.actors[i]
     if(!w.visible(i)||w.drag>=0||w.pending>=0||a.frozen||a.body.mode!=='edge'||this.pets[i].kind||!w.speed(i))return
     if(w.cfg.rest&&this.quiet>=w.cfg.restSeconds){this.nap(w);return}
     if(w.time>=this.check){this.check=w.time+.75;this.notice(w,i)}
     if(w.time>=this.next){this.nextAction(w);this.trySolo(w,i)}
     return
   }
   if(w.drag>=0||w.pending>=0||a.frozen||b.frozen){
     this.sync=0
     if(w.drag<0||w.pending>=0)return
     const i=1-w.drag,free=w.actors[i],held=w.actors[w.drag].body
     if(free.frozen||this.pets[i].kind||!w.speed(i))return
     if(free.body.mode==='ledge'){w.jealousy.consider(w);return}
     if(free.body.mode!=='edge')return
     w.jealousy.consider(w)
     if(w.events.current)return
     // Do not start a new trick while the user is aiming the other pet at this one.
     const pos=edge(free.d,w.w,w.h)
     if(Math.hypot(pos.x-held.x,pos.y-held.y)<w.unit*(240+1.3*(w.cfg.size0+w.cfg.size1)))return
     if(w.time>=this.check){this.check=w.time+.75;this.notice(w,i)}
     if(w.time>=this.next){
       this.nextAction(w)
       this.trySolo(w,i)
     }
     return
   }
   if(a.body.mode!=='edge'||b.body.mode!=='edge'||w.pair.passing||w.pair.plan){
     this.sync=0;return
   }
   if(this.pets.some(p=>p.kind))return
   if(w.cfg.rest&&this.quiet>=w.cfg.restSeconds&&w.speed(0)&&w.speed(1)){this.nap(w);return}
   const far=abs(delta(a.d-b.d,w))>w.unit*(240+1.3*(w.cfg.size0+w.cfg.size1))
   if(!far||w.events.trySchedule(w))return
   if(w.time>=this.check){
     this.check=w.time+.75
     for(const i of [0,1])if(w.speed(i))this.notice(w,i)
   }
   if(w.time<this.next)return
   this.nextAction(w)
   this.trySolo(w,this.random(w)<.56?1:0)
 }
 private trySolo(w:World,i:number){
   const a0=w.actors[i]
   if(!w.speed(i)||this.pets[i].wait)return
   const e=edge(a0.d,w.w,w.h)
   const clearance=e.i%2?min(e.y,w.h-e.y):min(e.x,w.w-e.x)
   if(clearance<(i?w.cfg.size1:w.cfg.size0)*2*w.unit)return
   const roll=this.random(w)*100,party=w.cfg.party
   // Party checks more often. Keep the same 9% peek chance per eligible roll.
   const idleEnd=party?82:91,idle=party?(i?15:10):(i?25:15)
   // One roll, mutually exclusive actions. On a wall the slip has first priority.
   if(e.i&&roll<w.cfg.fallChance*(i?1.25:.75)*(party?1.8:1))this.slip(w,i)
   else if(w.cfg.peek&&roll>91)this.begin(w,i,'藏猫猫')
   else if(roll>idleEnd-idle&&roll<=idleEnd)this.begin(w,i,'发呆')
 }
 demo(w:World,n:number){
   w.hats.clear()
   this.cancel(w);w.pair.clear()
   for(const [i,a] of w.actors.entries()){
     a.body=new Motion();a.turn=0;a.trail=[];a.d=(i?.69:.31)*w.w
     a.next=6;a.dir=i?-1:1;a.frozen=false
   }
   const [a,b]=w.actors
   if(n<2)this.begin(w,1,behaviors[n])
   else if(n<=4){
     const i=n===2?0:1
     w.actors[i].d=[0,0,2*w.w+1.4*w.h,w.w+.6*w.h,w.w*1.42+w.h][n]
     this.slip(w,i)
   }else if(n===5||n>=8){
     a.d=1.7*w.w+w.h;b.d=1.3*w.w+w.h
     w.events.play(w,'双双掉落','演练',n===8?'慢半拍':n===9?'空中对撞':n===10?'落成一摞':'一起落下')
   }else if(n===6)w.events.play(w,'同步蠕动','演练')
   else {a.d=.21*w.w;b.d=.39*w.w;this.nap(w)}
 }
}
