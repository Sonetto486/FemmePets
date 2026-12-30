import type {Ledge} from './sim.ts'

type Position={x:number,y:number,t:number}
export type Brake={kind:'slide'|'fling'|'drop',vx:number,vy:number}
const {abs,hypot,min,max}=Math
const fastLift=1750
// The first fast lift joins the ordinary brake curve. Keep the full range
// of a forceful stroke, then saturate before high-DPI spikes dominate.
export function liftSpeed(speed:number){
 return min(1800,1104+max(0,speed-fastLift)*.21)
}

// Track the window before contact too. Catching a pet midway through a
// stroke must not throw away the upward motion that made the catch.
type Sample=Position & {width:number,height:number,prev?:Position,riseAt?:number}
export class WindowLifts {
 private frames=new Map<string,Sample>()
 reset(){this.frames.clear()}
 record(items:Ledge[],time:number,u:number){
   const next=new Map<string,Sample>()
   for(const l of items){
     if(next.has(l.id))continue
     const p=this.frames.get(l.id)
     const q:Sample={x:l.origin/u,y:l.y/u,t:time,width:l.width,height:l.height??0}
     next.set(l.id,q)
     if(!p||abs(q.width-p.width)>=1.5||abs(q.height-p.height)>=1.5)continue
     if(q.x===p.x&&q.y===p.y){next.set(l.id,p);continue}
     const dt=time-p.t,dy=p.y-q.y
     // Two consecutive, predominantly upward steps. A single snap, resize
     // or jump across monitors never suffices, even at a very high speed.
     if(dt<2||dt>48||dy<3||dy>max(100,dt*15)||abs(q.x-p.x)>dy*.85)continue
     // A slowing but still rising edge can support an existing shot without
     // being fast enough to trigger a fresh one.
     q.riseAt=p.riseAt??time
     for(const part of items)if(part.id===l.id)part.riseAt=q.riseAt
     q.prev={x:p.x,y:p.y,t:p.t}
     const a=p.prev
     if(!a)continue
     const span=time-a.t,rise=a.y-q.y
     if(span<12||span>85||rise<48||dy/dt<.8||(a.y-p.y)/(p.t-a.t)<.8)continue
     const speed=1000*rise/span
     if(speed<fastLift)continue
     const lift={time,speed,drift:1000*(q.x-a.x)/span}
     for(const part of items)if(part.id===l.id)part.lift=lift
   }
   this.frames=next
 }
}

// Window timestamps are real milliseconds, independent of the simulation rate.
// Speeds are normalised to a 1920 x 1080 work area. Never use predicted poses.
export class RailInertia {
 private samples:Position[]=[]
 private support?:Ledge
 private vx=0
 private vy=0
 reset(){
   this.support=undefined
   this.samples.length=0
   this.vx=this.vy=0
 }
 get lean(){return -Math.tanh(this.vx/1200)*.105}
 private brake(reverse=false):Brake|undefined{
   const x=this.vx,y=min(this.vy,0)
   this.reset()
   const speed=hypot(x,y*1.15)
   if(speed>=(reverse?930:1240)){
     // A horizontal throw needs a little lift to clear the lip.
     const k=min(.72,1240/speed)
     return {kind:'fling',vx:x*k,vy:-min(1104,max(470+abs(x)*.085,-y*.79))}
   }
   if(abs(x)>420)return {kind:'slide',vx:x*.25,vy:0}
 }
 settle(now:number){
   const last=this.samples.at(-1)
   if(!last)return
   const gap=now-last.t
   if(gap>115){this.reset();return}
   if(gap>=48)return this.brake()
 }
 record(l:Ledge,t:number,u:number):Brake|undefined{
   const prev=this.support
   if(!Number.isFinite(t)||!Number.isFinite(l.origin)||!(u>0)){this.reset();return}
   // Fractional display scaling can alternate the DWM width/height by
   // a physical pixel during a pure translation. Match shiftX's tolerance.
   if(!prev||prev.id!==l.id||abs(prev.width-l.width)>=1.5||
      abs((prev.height??0)-(l.height??0))>=1.5)this.reset()
   const s=this.samples,p=s.at(-1)
   const pt={x:l.origin/u,y:l.y/u,t}
   // Z-order changes on a different window are not new motion samples.
   if(p&&p.x===pt.x&&p.y===pt.y)return
   const dt=p?t-p.t:0
   if(!p||dt<=0||dt>48||hypot(pt.x-p.x,pt.y-p.y)>max(30,dt*6)){
     this.reset();this.support=l;s.push(pt);return
   }
   const dx=pt.x-p.x,dy=pt.y-p.y
   const speed=hypot(this.vx,this.vy)
   const dot=dx*this.vx+dy*this.vy
   if(speed>420&&dot<-.45*speed*hypot(dx,dy)){
     const impact=this.brake(true)
     this.support=l;s.push(pt)
     return impact
   }
   if(speed>=1150&&dt>=8&&dt<=24&&hypot(dx,dy)*1000/dt<speed*.22){
     return this.brake()
   }
   this.support=l
   s.push(pt)
   while(s.length>3&&t-s[1].t>=46)s.shift()
   const span=t-s[0].t
   if(s.length<3||span<24)return
   this.vx=(pt.x-s[0].x)*1000/span
   this.vy=(pt.y-s[0].y)*1000/span
   // Pulling the ledge sharply down takes support away before it stops.
   if(this.vy>1450&&this.vy>abs(this.vx)){
     const vx=this.vx*.32
     this.reset()
     return {kind:'drop',vx,vy:0}
   }
 }
}
