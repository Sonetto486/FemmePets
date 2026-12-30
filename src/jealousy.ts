import type {World} from './sim.ts'
import {clamp,wrap,step} from './geometry.ts'
import {circle} from './encounter.ts'
import {gravity,Motion} from './motion.ts'

const {abs,min,max,sign,sqrt,PI,sin}=Math
const traits=[
 {wait:4,jitter:3,approach:.70,jump:.65,charge:.29,boost:1.78},
 {wait:3,jitter:2,approach:.85,jump:.45,charge:.52,boost:1.48}
]
type Phase='追赶'|'仰望'|'蓄力'|'起跳'|'扑空'|'撞到啦'|'犹豫'|'跑开'
export class Jealousy{
 actor=-1
 phase:Phase='追赶'
 squash=0
 lean=0
 status=''
 forceNext=false
 forceVault=false
 private vault=false
 private railStart=false
 returningToWindow(i:number){return this.actor===i&&this.railStart}
 private flank=1
 private route:{from:number,to:number,apex:number,land:number,start:number}|null=null
 private preview=false
 private forced=false
 private ticket=-1
 private due=Infinity
 private remaining=0
 private since=0
 private aim=0
 private aimY=0
 private seed:number
 constructor(seed:number){this.seed=seed^0xfeed}
 private random(){
   this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
   return this.seed/4294967296
 }
 // One draw per grab, never per frame. A missed opportunity can wait for a hiding pet.
 hold(w:World,held:number){
   if(!w.dual)return
   this.preview=false
   this.forced=this.forceNext;this.forceNext=false
   const i=1-held,t=traits[i]
   this.ticket=held
   this.remaining=this.forced?1:this.random()<.5?2:3
   const wait=w.cfg.party?(i?1:1.5):t.wait,jitter=w.cfg.party?(i?1:1.5):t.jitter
   this.due=w.time+(this.forced?.35:wait+jitter*this.random())
   const approach=w.cfg.party?1:t.approach
   if(!this.forced&&(!w.cfg.autonomy||this.random()>=min(1,approach*w.cfg.interest/65)))this.due=Infinity
   this.status=Number.isFinite(this.due)?w.actors[i].name+' · 观察中':'这次没在意'
 }
 consider(w:World){
   if(w.drag<0||w.drag!==this.ticket||w.time<this.due||!this.remaining||w.events.current)return
   const i=1-w.drag,a=w.actors[i],held=w.actors[w.drag].body
   if(held.mode!=='held'||!['edge','ledge'].includes(a.body.mode)||!w.speed(i)||w.life.pets[i].kind||a.frozen)return
   if(a.body.rail&&!this.room(w,i))return
   if(!this.forced&&!w.cfg.interest)return
   if(this.forced&&w.stack.forceNext&&w.cfg.collisions){
     if(held.y<=w.stack.gap(w,i)+circle(w,i).r*1.2+55*w.unit){
       this.status='往下移，给头顶留空间';return
     }
     this.forceVault=true
     w.stack.forceNext=false
   }else if(!this.room(w,i))return
   this.start(w,i,false)
 }
 // Leave a gap under the held face for a takeoff. No charging into a low, stationary grab.
 private room(w:World,i:number){
   const own=circle(w,i),target=circle(w,1-i)
   const rail=w.actors[i].body.rail
   return (!rail||target.x>=rail.l&&target.x<=rail.r)&&(rail?.y??w.h)-target.y>own.r*2+target.r+48*w.unit
 }
 private change(w:World,phase:Phase){
   this.phase=phase;this.since=w.time
   this.status=w.actors[this.actor].name+' · '+phase
   w.life.last=this.status
 }
 private start(w:World,i:number,preview:boolean){
   const run={name:'吃醋' as const,timeout:26,
     update:(world:World)=>this.update(world),
     stop:(world:World)=>this.stop(world)}
   if(!w.events.react(w,run))return
   this.actor=i;this.preview=preview
   this.railStart=!!w.actors[i].body.rail
   const held=w.actors[1-i].body
   const clear=held.y>w.stack.gap(w,i)+circle(w,i).r*1.2+55*w.unit
   this.vault=w.cfg.collisions&&clear&&(this.forceVault||!this.forced&&this.random()<w.behavior.vault)
   const x=circle(w,i).x,r=w.stack.gap(w,i)*1.28+50*w.unit
   const margin=(i?w.cfg.size1:w.cfg.size0)*2.1*w.unit
   const rail=w.actors[i].body.rail
   this.flank=held.x-r<(rail?.l??0)+margin?1:held.x+r>(rail?.r??w.w)-margin?-1:sign(x-held.x)||1
   if(rail&&held.x-r<rail.l+margin&&held.x+r>rail.r-margin)this.vault=false
   this.forceVault=false
   this.remaining--;this.due=Infinity
   this.change(w,'追赶')
 }
 private stop(w:World){
   const held=1-this.actor
   if(this.preview&&w.drag===held){
     w.actors[held].body.release(w,held,{x:0,y:0},true)
     w.drag=-1
   }
   this.route=null;this.vault=false
   this.actor=-1;this.preview=false;this.squash=this.lean=0
   this.status=this.due<Infinity?'等一会再试':'已恢复自由活动'
 }
 private update(w:World):'完成'|'中断'|void{
   const i=this.actor,a=w.actors[i],b=a.body,target=w.actors[1-i].body
   if(w.drag!==1-i||target.mode!=='held'||!this.preview&&!w.speed(i)||!this.forced&&!w.cfg.interest)return '中断'
   const t=traits[i],age=w.time-this.since,u=w.unit
   // In an unattended demo let the jumper clear the landing zone before dropping the other pet.
   if(this.phase==='跑开'){
     const gap=abs(a.d-target.x)
     if(gap>circle(w,i).r+circle(w,1-i).r+70*u||age>2.5)return '完成'
     a.d=wrap(a.d+step*a.dir*255*u,w.length);a.phase+=step*14
     return
   }
   if(this.phase==='起跳'||this.phase==='撞到啦'||this.phase==='扑空'){
     if(this.phase==='起跳'&&(b.bounces||b.mode!=='air')){
       this.route=null;this.change(w,'扑空')
     }
     if(this.route){
       const {from,to,apex,land,start}=this.route
       const f=clamp((b.age+step-start)/(land-start),0,1)
       const x=from+(to-from)*f*f*(3-2*f)
       b.vx=(x-b.x)/step
       if(b.age>apex+.6)this.route=null
     }
     if(b.mode==='ledge')return this.again(w)
     if(b.mode!=='edge')return
     if(this.preview){
       a.dir=sign(a.d-target.x)||a.dir
       this.change(w,'跑开')
       return
     }
     if(this.phase==='扑空'&&i===1&&!this.preview&&this.random()<.48){
       w.life.disappointed(w,i)
     }
     return this.again(w)
   }
   if(b.mode!=='edge'&&b.mode!=='ledge')return '中断'
   if(b.rail&&!this.room(w,i))return '中断'
   if(this.phase==='犹豫'){
     if(age>.54)return this.again(w)
     return
   }
   if(!this.vault&&!this.room(w,i))return '中断'
   if(this.phase==='蓄力'){
     // Compress around the mouth line, then spring up. The aim is locked.
     const f=min(1,age/t.charge)
     this.squash=sin(PI*.5*min(1,f/.79))**2*(1-.68*max(0,(f-.79)/.21))
     this.lean=a.dir*(.055+.055*sin(f*PI))
     if(f>=1)this.jump(w)
     return
   }
   const margin=(i?w.cfg.size1:w.cfg.size0)*2.1*u
   const runUp=this.vault?this.flank*(w.stack.gap(w,i)*1.28+50*u):0
   const left=(b.rail?.l??0)+margin,right=(b.rail?.r??w.w)-margin
   if(left>right)return '中断'
   const goal=clamp(target.x+runUp,left,right)
   const delta=wrap(goal-a.d+w.length/2,w.length)-w.length/2
   const direction=sign(delta)
   if(this.phase==='追赶'){
     if(abs(delta)>32*u){
       // Choose the shorter path around the perimeter, with hysteresis at the antipode.
       if(direction!==a.dir&&(!a.turn||age<2*step)&&
         (age<2*step||abs(delta)<w.length/2-90*u))w.reverse(i)
       const distance=min(abs(delta),max(this.preview?200*u:0,w.speed(i)*t.boost)*step)
       const next=a.d+distance*a.dir
       a.d=b.rail?clamp(next,b.rail.l,b.rail.r):wrap(next,w.length);a.phase+=distance/u*.085
       return
     }
     this.change(w,'仰望')
     return
   }
   if(abs(delta)>115*u){this.lean=0;this.change(w,'追赶');return}
   this.lean=-a.dir*.115*sin(min(1,age/.21)*PI/2)
   if(age<(i?.36:.23))return
   if(!this.forced&&this.random()>=(w.cfg.party?(i?.80:.95):t.jump)){
     this.change(w,'犹豫');return
   }
   this.aimY=target.y
   this.aim=this.vault?target.x:goal
   if(this.vault)a.dir=sign(this.aim-a.d)||a.dir
   this.change(w,'蓄力')
 }
 private again(w:World){
   if(this.remaining>0)this.due=w.time+(w.cfg.party?2:4)*(1+this.random())
   return '完成' as const
 }
 private jump(w:World){
   const i=this.actor,a=w.actors[i],b=a.body
   this.squash=this.lean=0
   const c=circle(w,i),g=gravity(w),available=(b.rail?.y??w.h)-2.35*c.r
   if(this.vault){
     const y=this.aimY-w.stack.gap(w,i)
     const extra=min(132*w.unit,y-1.20*c.r)
     if(extra>25*w.unit&&c.y>y){
       const apex=sqrt(2*(c.y-y+extra)/g)
       const land=apex+sqrt(2*extra/g)
       this.route={from:c.x,to:this.aim,apex,land,start:max(0,apex-sqrt(2*(extra+w.stack.gap(w,i)*.66)/g))}
       b.launch(w,i,c.x,c.y,0,-g*apex,-.08*a.dir)
       b.spin=.9*a.dir
       this.change(w,'起跳')
       return
     }
   }
   const fraction=this.preview?(i?.26:.36):this.random()<(w.cfg.party?.25:.08)?.49:(i?.2:.29)+.09*this.random()
   const height=available*fraction
   const vy=sqrt(2*g*height)
   const vx=clamp((this.aim-c.x)*g/vy,-210*w.unit,210*w.unit)
   b.launch(w,i,c.x,c.y,vx,-vy,-.06*a.dir)
   b.spin=a.dir*(i?1.05:.72)
   this.change(w,'起跳')
 }
 // A vault only lands when the descending rider actually meets the moving crown.
 land(w:World){
   if(!this.route||this.actor<0||w.drag!==1-this.actor)return false
   const i=this.actor,b=w.actors[i].body,target=w.actors[1-i].body
   if(b.mode!=='air'||b.vy<0||b.bounces)return false
   const gap=w.stack.gap(w,i),dy=b.y-target.y+gap
   if(dy<min(0,gap-circle(w,i).r-circle(w,1-i).r)||dy>max(32*w.unit,b.vy*step*2)||abs(b.x-target.x)>gap*.53)return false
   const auto=this.preview
   this.preview=false
   return w.stack.begin(w,i,'跳上头顶',auto)
 }
 cancelRoute(){this.route=null}
 // A fast mouse sweep still counts as a manual strike.
 isAttack(w:World,i:number,handSpeed:number){
   const b=w.actors[i].body
   return this.actor===i&&this.phase==='起跳'&&w.drag===1-i&&b.mode==='air'&&
     b.vy<0&&!b.bounces&&handSpeed<max(280*w.unit,-b.vy)
 }
 hit(w:World,side:number){
   const i=this.actor,b=w.actors[i].body
   this.route=null
   b.vx=side*425*w.unit;b.vy=max(160*w.unit,-b.vy*.38)
   b.spin=side*9
   w.actors[1-i].body.spin-=side*3.5*w.cfg.swing/100
   this.change(w,'撞到啦')
 }
 demo(w:World,i:number,hit:boolean,vault=false){
   w.hats.clear()
   w.life.cancel(w);w.pair.clear()
   const held=1-i
   for(const [j,a] of w.actors.entries()){
     a.body=new Motion();a.frozen=false;a.turn=0;a.trail=[]
     a.dir=i?-1:1;a.d=(j===held?.5:i?.78:.22)*w.w
   }
   const b=w.actors[held].body
   const own=circle(w,i),other=circle(w,held)
   const gap=hit?(w.h-2.35*own.r)*.16:(w.h-2.35*own.r)*.48
   const y=w.h-2*own.r-other.r-gap
   const armed=this.forceNext
   b.lift(w,held,other,b.pose(w,held));w.drag=held
   this.forceNext=armed
   b.move(w,held,{x:w.w/2,y:vault?max(w.h*.61,w.stack.gap(w,i)+own.r*1.2+95*w.unit):hit?y:max(other.r,y)})
   this.forceVault=vault
   this.forced=true;this.remaining=1
   this.start(w,i,true)
 }
}
