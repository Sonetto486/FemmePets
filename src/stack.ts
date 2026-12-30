import type {World,Point} from './sim.ts'
import {clamp,step} from './geometry.ts'
import {circle} from './encounter.ts'
import {Motion,metrics} from './motion.ts'

const {abs,max,min,sin,cos,sign,hypot,PI}=Math
type Source='自然叠罗汉'|'手动叠罗汉'|'跳上头顶'|'叠罗汉演练'
export class Stack{
 top=-1
 // One-shot cue for the rider. Ordinary dismounts and interruptions stay quiet.
 ejected=-1
 get base(){return this.top<0?-1:1-this.top}
 forceNext=false
 left=0
 lean=0
 private seed:number
 private age=0
 private lastX=0
 private v=0
 private sway=0
 private slip=0
 private entry={dx:0,dy:0,angle:0}
 private exit:Point|null=null
 private demoHand=false
 private grace=0
 constructor(seed:number){this.seed=seed^0x52494445}
 private random(){
   this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
   return this.seed/4294967296
 }
 private margin(w:World){
   return max(w.cfg.size0,w.cfg.size1)*2.02*w.unit
 }
 // Account for both the hat and the cropped mouth line of the rider.
 gap(w:World,i:number){
   const a=metrics(w,i),b=metrics(w,1-i)
   return a.half*a.scale+(b.image<2?201:149)*b.scale
 }
 // A title bar supports the lower pet only. The rider may overhang the
 // ends, but both crowns must clear the ceiling, even with different sizes.
 roomAbove(w:World,base:number,y:number){
   const a=metrics(w,base),b=metrics(w,1-base)
   return y>=a.scale*a.half+this.gap(w,1-base)+b.scale*b.half+16*w.unit
 }
 private eligible(w:World,i:number){
   if(!w.dual||!w.cfg.collisions||!w.cfg.autonomy||w.events.current||w.life.isolated||w.time<this.grace)return false
   const a=w.actors[1-i],m=this.margin(w)
   if(a.d<m||a.d>w.w-m||w.life.pets[1-i].kind)return false
   return a.body.mode==='edge'||(a.body.mode==='ledge'&&!!a.body.rail&&this.roomAbove(w,1-i,a.body.rail.y))
 }
 // Let a gentle placement reach the head without pre-emptively knocking the base away.
 hovering(w:World,i:number){
   if(i<0||!this.eligible(w,i))return false
   const t=w.actors[i].body,c=circle(w,1-i),gap=this.gap(w,i)
   return t.mode==='held'&&c.y-t.y>gap*.68&&c.y-t.y<gap+86*w.unit&&abs(t.x-c.x)<gap*.56
 }
 landing(w:World,i:number,offset:number,vertical:number){
   const b=w.actors[i].body
   if(b.mode!=='air'||b.bounces||b.vy<=0||abs(b.vx)>b.vy*.92||!this.eligible(w,i))return false
   if(vertical<=0||abs(offset)>this.gap(w,i)*.62)return false
   const manual=b.drop!=='natural',profile=w.behavior
   const probability=manual?(b.drop==='gentle'?profile.gentle:profile.toss):profile.stack
   if(!this.forceNext&&this.random()>=probability)return false
   this.forceNext=false
   return this.begin(w,i,manual?'手动叠罗汉':'自然叠罗汉')
 }
 begin(w:World,i:number,name:Source,demoHand=false){
   if(this.top>=0||!w.cfg.collisions)return false
   if(!w.events.react(w,{name,timeout:Infinity,
     update:world=>this.update(world),stop:world=>this.stop(world)}))return false
   this.top=i;this.demoHand=demoHand;this.ejected=-1
   this.age=this.sway=this.lean=this.v=this.slip=0;this.exit=null
   this.left=8+7*this.random()
   const b=w.actors[i].body,t=circle(w,i),c=circle(w,1-i)
   this.lastX=c.x
   this.entry={dx:t.x-c.x,dy:t.y-c.y+this.gap(w,i),angle:Math.atan2(sin(t.angle),cos(t.angle))}
   for(const j of [0,1])w.life.interrupt(j)
   b.mode='rider';b.vx=b.vy=b.spin=b.impact=b.bounces=0
   b.x=t.x;b.y=t.y
   w.life.last=w.actors[1-i].name+' 顶着 '+w.actors[i].name
   return true
 }
 private update(w:World):'中断'|'完成'|void{
   const a=w.actors[this.base],b=a.body
   if(!w.cfg.collisions||w.actors[this.top].body.mode!=='rider')return '中断'
   if(this.demoHand&&this.age>1.25){
     this.demoHand=false
     if(b.mode==='held'){b.release(w,this.base,{x:0,y:0},true);w.drag=-1}
   }
   if(w.pending>=0)return
   this.age+=step
   if(b.rail&&!this.roomAbove(w,this.base,b.rail.y))return '中断'
   if(b.mode==='ledge'){
     if((this.left-=step)<=0)return '完成'
   }else if(b.mode==='edge'){
     const m=this.margin(w)
     if(a.d>w.w)return '中断'
     if(a.d<m&&a.dir<0||a.d>w.w-m&&a.dir>0)w.reverse(this.base)
     if((this.left-=step)<=0)return '完成'
   }
 }
 // Window samples can arrive between physics ticks. Translate the rider
 // immediately without mistaking desktop motion for a shake of the mouse.
 carry(w:World,dx:number,dy:number){
   const b=w.actors[this.top].body,{scale,half}=metrics(w,this.top)
   b.x=clamp(b.x+dx,scale*280,w.w-scale*280)
   b.y=clamp(b.y+dy,half*scale,w.h-half*scale)
   this.lastX+=dx
 }
 // After the base has moved, solve the rider's balance using a damped angular spring.
 follow(w:World){
   if(this.top<0)return
   const i=this.top,a=w.actors[this.base],base=a.body,b=w.actors[i].body
   const c=circle(w,this.base),u=w.unit,gap=this.gap(w,i)
   const held=base.mode==='held'
   const dx=(c.x-this.lastX)/u
   this.lastX=c.x
   const old=this.v
   this.v=held?.74*this.v+.26*clamp(dx/step,-3400,3400):0
   const push=(this.v-old)*.0038
   this.sway+=push+(sin(a.phase+.4)*2.75-62*this.lean-8*this.sway)*step
   this.lean=clamp(this.lean+this.sway*step,-.58,.58)
   // Count travel as well as filtered velocity so quick reversals don't cancel out.
   this.slip=held?max(0,this.slip-step*1.8)+min(.32,max(0,abs(dx)-26)*.005):0
   if(held&&(this.slip>1||abs(this.lean)>.50)){
     this.exit={x:(sign(this.v)||sign(dx))*clamp(abs(this.v)*.8,510,1600)*u,y:-560*u}
     w.events.finish(w,'甩飞');return
   }
   const enter=max(0,1-this.age/.24)**2
   const rock=this.lean+.045*sin(a.phase+.7)+c.angle*.34
   const {scale,half}=metrics(w,i)
   const x=c.x+this.entry.dx*enter+gap*(sin(c.angle)*.31-this.lean*.42)
   const y=c.y-gap+this.entry.dy*enter+sin(this.age*PI/.24)*enter*19*u+abs(rock)*half*scale*.3
   b.x=clamp(x,scale*280,w.w-scale*280)
   b.y=clamp(y,half*scale,w.h-half*scale)
   b.angle=rock+this.entry.angle*enter
   if(held&&y<half*scale-20*u)w.events.finish(w,'碰到顶边')
 }
 pickup(w:World,i:number){
   if(this.base!==i)return false
   this.v=this.slip=0;this.lastX=circle(w,i).x
   return true
 }
 release(w:World,i:number,velocity:Point){
   if(i!==this.base)return
   this.demoHand=false
   const b=w.actors[i].body,u=w.unit
   if(hypot(velocity.x,velocity.y)>720*u){
     const side=sign(velocity.x)||w.actors[i].dir
     this.exit={x:clamp(velocity.x*.43-side*440*u,-1600*u,1600*u),y:clamp(velocity.y*.5-390*u,-1450*u,750*u)}
     w.events.finish(w,'抛出分离')
   }else if(!b.rail&&(b.x<this.margin(w)||b.x>w.w-this.margin(w)||b.y<.23*w.h)){
     w.events.finish(w,'靠边分离')
   }else{
     b.spin=0
     this.left=max(3,this.left)
   }
 }
 private stop(w:World){
   const i=this.top,base=this.base
   if(i<0)return
   const a=w.actors[i],b=a.body,u=w.unit
   const side=b.x<w.w*.28?1:b.x>w.w*.72?-1:-w.actors[base].dir
   const v=this.exit||{x:side*490*u,y:-485*u}
   this.top=-1;this.grace=w.time+.5
   if(b.mode==='rider'){
     if(this.exit)this.ejected=i
     a.dir=sign(v.x)||side
     b.launch(w,i,b.x,b.y,v.x,v.y,b.angle)
     b.spin=a.dir*6
   }
   if(this.demoHand&&w.drag===base){
     this.demoHand=false
     w.actors[base].body.release(w,base,{x:0,y:0},true);w.drag=-1
   }
   w.pair.detach(w)
 }
 demo(w:World,base:number){
   w.hats.clear()
   w.life.cancel(w);w.pair.clear()
   const i=1-base
   for(const a of w.actors){
     a.body=new Motion();a.trail=[];a.turn=0;a.frozen=false;a.d=w.w*.5;a.dir=1;a.next=6
   }
   const c=circle(w,base),b=w.actors[i].body
   b.launch(w,i,c.x,c.y-this.gap(w,i)-34*w.unit,0,0)
   this.begin(w,i,'叠罗汉演练')
 }
}
