import type {World} from './sim.ts'
import {clamp,nearest,wrap} from './geometry.ts'
import {socket,tilt,widthAt,type HatPose} from './hats.ts'
import {metrics,type Pose} from './motion.ts'

const {sin,cos,abs,min,max,PI,sign}=Math
const mix=(a:number,b:number,q:number)=>a+(b-a)*q
const ease=(p:number)=>p*p*(3-2*p)
const land=.8,escape=1.3,shrink=1.8,fit=2.3
const separation=(w:World,i:number)=>wrap(w.actors[i].d-w.actors[1-i].d+w.length/2,w.length)-w.length/2
const pose=(w:World,i:number)=>w.actors[i].body.pose(w,i)

// Keep the real size and collision circle intact. Only the loose hat travels.
export class HatChase{
 readonly thief:number
 readonly owner:number
 readonly two:boolean
 readonly start:number
 readonly original:number
 readonly oversized:boolean
 private from:HatPose
 private caught=-1
 private pursuit=-1
 private gain=0
 private followSpeed=0
 private direction:number
 private rise=0
 private heading=0
 private placed:boolean
 private interrupted=false
 private resumeAt=0
 get paused(){return this.interrupted}
 constructor(w:World,i:number,placed?:HatPose){
   this.thief=i;this.owner=1-i
   this.two=w.cfg.hat0&&w.cfg.hat1
   this.placed=!!placed
   this.start=w.time-(placed?land-.24:0)
   this.original=metrics(w,this.owner).scale
   this.oversized=this.original>metrics(w,this.thief).scale
   this.from=placed??socket(pose(w,this.owner),this.owner)
   this.direction=sign(separation(w,i))||-w.actors[i].dir
   if(w.actors[i].body.mode==='edge'||w.sharedRail)this.face(w,i)
   this.arc(w,this.perch(w,pose(w,i)))
 }
 private arc(w:World,b:HatPose){
   const a=this.from,room=min(a.y,b.y)-238*max(a.sy,b.sy)
   this.rise=room>100*w.unit?-min((this.returning?265:420)*w.unit,room):
     min(300*w.unit,max(0,w.h-max(a.y,b.y)-238*max(a.sy,b.sy)))
   this.heading=Math.atan2(sin(b.angle-a.angle),cos(b.angle-a.angle))
 }
 track(w:World){
   const b=pose(w,this.returning?this.owner:this.thief)
   const delta=b.angle-this.from.angle-this.heading
   this.heading+=Math.atan2(sin(delta),cos(delta))
 }
 get returning(){return this.caught>=0}
 perched(w:World){return !this.returning&&w.time-this.start>=land}
 get chasing(){return this.pursuit>=0&&!this.returning}
 // Leave room for a short call before the final duet at any playback speed.
 roomForCall(w:World){
   const lead=abs(separation(w,this.thief))/w.unit-1.06*(w.cfg.size0+w.cfg.size1)-8
   return this.chasing&&lead>this.gain*1.16*.8*w.cfg.rate
 }
 // The player owns the bodies until both are back on an edge. Re-measure
 // the lead there, because a throw can reverse their order on the perimeter.
 pause(w:World){
   if(this.returning)return
   this.interrupted=true;this.pursuit=-1;this.resumeAt=w.time+.28
 }
 waiting(w:World){
   if(this.returning)return false
   if(w.pending>=0||w.drag>=0){this.pause(w);return true}
   if(!this.interrupted)return false
   if(!w.together||w.time<this.resumeAt)return true
   this.interrupted=false
   this.direction=sign(separation(w,this.thief))||this.direction
   this.face(w,this.thief)
   w.pair.detach(w)
   return false
 }
 private face(w:World,i:number){
   const a=w.actors[i]
   if(a.dir!==this.direction){a.turn=.24;a.dir=this.direction}
 }
 speed(w:World,i:number){
   if(this.interrupted&&!this.returning)return w.speed(i)
   const t=w.time-this.start
   if(this.returning)return w.events.current?.name==='抢帽追逐'?(i===this.thief?310:80)*w.unit:w.speed(i)
   const cruise=clamp(w.speed(this.thief)/w.unit,115,320)
   if(!this.chasing){
     if(i!==this.thief)return this.followSpeed
     const run=this.oversized?1.65*ease(clamp((t-escape)/.17,0,1)):.3+.85*ease(min(t/.78,1))
     return cruise*run*w.unit
   }
   const dt=w.time-this.pursuit
   // A brief head start, then a burst from the pursuer. The gain is relative
   // to the measured lead so even very different size/speed sliders can meet.
   const v=cruise*(1+.16*sin(dt*6))
   return w.unit*(i===this.thief?v:v+this.gain*(.38+.78*ease(min(dt/.66,1))))
 }
 tick(w:World):'中断'|'完成'|void{
   if(this.returning)return w.time-this.caught>=.83?'完成':undefined
   const a=w.actors[this.thief],b=w.actors[this.owner]
   if(!w.cfg.collisions||!w.speed(0)||!w.speed(1))return '中断'
   if(!w.sharedRail&&b.body.mode!=='edge'||w.time-this.start<(this.oversized?fit:1.15))return
   const touch=1.06*w.unit*(w.cfg.size0+w.cfg.size1)
   // Natural launches can put the thief in mid-air before the chase starts.
   if(!w.sharedRail&&a.body.mode!=='edge'){
     const target=nearest(a.body.x,a.body.y,w.w,w.h)
     const gap=wrap(target-b.d+w.length/2,w.length)-w.length/2
     this.followSpeed=min(430*w.unit,max(0,(abs(gap)-touch*.72)*4))
     if(this.followSpeed>0&&sign(gap)!==b.dir){b.dir=sign(gap);b.turn=.24}
     return
   }
   const lead=separation(w,this.thief)
   if(this.pursuit<0){
     this.pursuit=w.time
     this.direction=sign(lead)||this.direction
     this.face(w,this.thief);this.face(w,this.owner)
     this.gain=clamp((abs(lead)-touch)/w.unit/2.35,95,990)
   }
   if(lead*this.direction<=touch+8*w.unit){
     w.pair.reclaim(w,this.owner)
     this.recall(w)
   }
 }
 recall(w:World){
   if(this.returning)return
   this.from=this.sample(w)
   this.caught=w.time
   this.arc(w,socket(pose(w,this.owner),this.owner))
   for(const a of w.actors){a.turn=.24;a.next=3}
 }
 done(w:World){return this.returning&&w.time-this.caught>=.83}
 // The hat can completely hide a much smaller pet. Ease the cut edge
 // of her face up under the brim without moving the physics body.
 tuck(w:World){
   if(this.returning||!this.oversized)return 0
   const age=w.time-this.start
   const ratio=this.original/metrics(w,this.thief).scale
   return ease(clamp((ratio-2.8)/1.2,0,1))*ease(clamp((age-land+.03)/.06,0,1))*
     (1-ease(clamp((age-shrink)/.12,0,1)))
 }
 private perch(w:World,p:Pose){
   const h=socket(p,this.thief)
   // The stolen sprite uses the other owner's mirrored brim. Match the
   // wearer's orientation before adding the small tilt of the upper hat.
   h.angle+=sign(h.sx)*(tilt[0]+tilt[1])
   h.sx*=-1
   const age=w.time-this.start,phase=w.actors[this.thief].phase-.55
   const side=this.thief?1:-1,mirror=sign(p.sx),s=this.original
   const ratio=s/metrics(w,this.thief).scale
   const shift=(x:number,y:number)=>{
     h.x+=cos(p.angle)*x-sin(p.angle)*y
     h.y+=sin(p.angle)*x+cos(p.angle)*y
   }
   if(this.two){
     // A miniature brim sits on the crown rather than hovering above it.
     const lift=72+(63+11*sin(phase))*min(1,ratio)
     shift(side*48*p.sx,-lift*p.sy)
     h.angle-=side*mirror*(10+1.8*cos(phase))*PI/180
   }
   // Keep the original size through the catch, including all of the return
   // trip for a miniature. Only an oversized hat springs back to a fitted one.
   const t=this.oversized?clamp((age-shrink)/(fit-shrink),0,1):0
   const settle=ease(min(1,t/.5))
   const spring=1-.11*sin(3.5*PI*clamp(t-.35,0,1))*ease(clamp((1-t)/.45,0,1))
   const target=this.two?.91:1
   const contact=clamp((age-land)/.22,0,1)
   const cover=ease(clamp((ratio-1)/1.45,0,1))*(1-settle)
   const squash=cover*.12*sin(2*PI*contact)*(1-contact)
   h.sx=-mirror*mix(s,abs(p.sx)*target*spring,settle)*(1+squash*.55)
   h.sy=mix(s,p.sy*target*spring,settle)*(1-squash)
   if(cover>0){
     // Centre the fabric over the face, keeping the brim close to the edge.
     const bounce=sin(phase)*4*ease(clamp((age-escape)/.18,0,1))
     const x=side*mirror*34*s,y=-max(288*p.sy,(90+bounce)*s)+s*25*squash
     const a=p.angle+side*mirror*(.045+.027*cos(phase))
     h.x=mix(h.x,p.x+cos(p.angle)*x-sin(p.angle)*y,cover)
     h.y=mix(h.y,p.y+sin(p.angle)*x+cos(p.angle)*y,cover)
     h.angle=mix(h.angle,a+mirror*tilt[this.owner],cover)
   }
   return h
 }
 sample(w:World):HatPose{
   const returning=this.returning
   const age=w.time-(returning?this.caught:this.start)
   const hand=this.placed&&!returning
   const t=clamp(hand?(age-land+.24)/.24:age/(returning?.72:land),0,1)
   const a=this.from,b=returning?socket(pose(w,this.owner),this.owner):this.perch(w,pose(w,this.thief))
   const q=ease(t),arc=4*t*(1-t)
   const delta=b.angle-a.angle-this.heading
   const turn=hand?0:(returning?-1:1)*this.direction*2*PI*ease(min(t/.96,1))
   const bob=age>.72&&returning?sin(clamp((age-.72)/.11,0,1)*PI)*13*b.sy:0
   const y=mix(a.y,b.y,q)+(hand?-24*w.unit:this.rise)*arc
   const sx=widthAt(a.sx,b.sx,q)
   return {x:mix(a.x,b.x,q)+bob*sin(b.angle),y:y-bob*cos(b.angle),sx,sy:mix(a.sy,b.sy,q),
     angle:t===1?b.angle:a.angle+turn+q*(this.heading+Math.atan2(sin(delta),cos(delta)))}
 }
}

