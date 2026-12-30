import type {Ledge} from './sim.ts'

type Sample={t:number,x:number,y:number,width:number,height?:number,vx:number,vy:number,steady:boolean}
// Visual lead only. Physics always runs on measured window rectangles.
export class RailView {
 private samples=new Map<string,Sample>()
 reset(){this.samples.clear()}
 record(items:Ledge[],time:number){
   const next=new Map<string,Sample>()
   for(const {id,origin:x,y,width,height} of items){
     if(next.has(id))continue // a foreground window can split one shelf
     const p=this.samples.get(id)
     const curr={t:time,x,y,width,height,vx:0,vy:0,steady:false}
     next.set(id,curr)
     if(!p||Math.abs(p.width-width)>=1.5||Math.abs((p.height??0)-(height??0))>=1.5)continue
     const dt=time-p.t
     if(!(dt>=3&&dt<=45))continue
     const vx=(x-p.x)/dt,vy=(y-p.y)/dt,speed=Math.hypot(vx,vy)
     if(speed<.025||speed>4)continue
     curr.vx=vx;curr.vy=vy
     const prev=Math.hypot(p.vx,p.vy)
     curr.steady=vx*p.vx+vy*p.vy>.75*speed*prev
   }
   this.samples=next
 }
 offset(rail:Ledge,now:number){
   const p=this.samples.get(rail.id)
   if(!p?.steady||p.x!==rail.origin||p.y!==rail.y||p.width!==rail.width)return
   const age=now-p.t
   if(!(age>=0&&age<26))return
   // Two consistent movements, then lead by at most 14 ms / 12 DIP.
   // Fade back at a stop without changing the actual landing point.
   const lead=Math.min(age+5,14,12/Math.hypot(p.vx,p.vy))*Math.min(1,(26-age)/10)
   return {x:p.vx*lead,y:p.vy*lead}
 }
}
