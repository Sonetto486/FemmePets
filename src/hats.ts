import type {HatChase} from './hatChase.ts'
import type {World,Point} from './sim.ts'
import type {Motion,Pose} from './motion.ts'
import {clamp} from './geometry.ts'

const {abs,cos,sin,PI,min,sign,sqrt}=Math
const tau=2*PI
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t)}
// Turn the brim edge-on when exchanging between mirrored sprites.
export const widthAt=(from:number,to:number,t:number)=>
  mix(abs(from),abs(to),t)*mix(sign(from),sign(to),smooth((t-.35)/.3))
const shortest=(r:number)=>Math.atan2(sin(r),cos(r))

// Same local anchors, scale and brim angles as the original Christmas sprites.
// The pivot is inside the fabric, not at the mouth (the body's origin).
export const tilt=[-.40,.31]
export const pivot={x:865,y:435}
const offset=tilt.map((r,i)=>{
 const x=(pivot.x-984)*(i?-.26:.26),y=(pivot.y-748)*.26
 return {x:(i?36:-83)+x*cos(r)-y*sin(r),y:(i?-301:-300)+x*sin(r)+y*cos(r)}
})
export type HatPose=Pick<Pose,'x'|'y'|'sx'|'sy'|'angle'>
export function socket(p:Pose,i:number):HatPose{
 const x=offset[i].x*p.sx,y=offset[i].y*p.sy,c=cos(p.angle),s=sin(p.angle)
 return {x:p.x+x*c-y*s,y:p.y+x*s+y*c,sx:p.sx,sy:p.sy,angle:p.angle}
}
// Invert drawHat's transform. Expand its fabric, brim and pom-pom by the
// receiving head's radius, never by the sprite's transparent bounding box.
export function hitHat(point:Point,p:HatPose,i:number,radius=0){
 if(!p.sx||!p.sy)return false
 const dx=point.x-p.x,dy=point.y-p.y
 const x=(dx*cos(p.angle)+dy*sin(p.angle))/p.sx
 const y=(dy*cos(p.angle)-dx*sin(p.angle))/p.sy
 const u=pivot.x+(x*cos(tilt[i])+y*sin(tilt[i]))/(i?-.26:.26)
 const v=pivot.y+(y*cos(tilt[i])-x*sin(tilt[i]))/.26
 const pad=radius/(.26*Math.max(abs(p.sx),abs(p.sy)))
 return ((u-905)/(560+pad))**2+((v-560)/(470+pad))**2<1&&v<620+pad||
   ((u-983)/(580+pad))**2+((v-640)/(145+pad))**2<1||(u-216)**2+(v-700)**2<(124+pad)**2
}
type Flight={
 body:Motion,from:HatPose,started:number,duration:number,
 travel:number,rise:number,side:number,turn:number,heading:number
}
export class Hats{
 flights:(Flight|null)[]=[null,null]
 swapped=false
 chase:HatChase|null=null
 hand:{owner:number,pose:HatPose,dx:number,dy:number,back:number,aimed:boolean}|null=null
 get carrying(){return this.hand?.back===-1}
 canTake(w:World,i:number){
   return !w.cfg.restLock&&w.visible(i)&&(i?w.cfg.hat1:w.cfg.hat0)&&!this.active&&!w.events.current&&
     w.stack.top<0&&['edge','ledge'].includes(w.actors[i].body.mode)&&!w.actors[i].frozen
 }
 take(w:World,i:number,p:Point,body:Pose){
   if(!this.canTake(w,i))return false
   const pose=socket(body,i)
   this.hand={owner:i,pose,dx:pose.x-p.x,dy:pose.y-p.y,back:-1,aimed:false}
   w.life.interrupt(i);w.pair.detach(w)
   return true
 }
 move(p:Point){
   const h=this.hand
   if(h&&h.back<0){h.pose.x=p.x+h.dx;h.pose.y=p.y+h.dy}
 }
 target(w:World){
   const h=this.hand
   if(!h||h.back>=0)return -1
   const j=1-h.owner
   if(!w.dual||!w.cfg.collisions||!w.cfg.autonomy||w.events.current||!w.speed(0)||!w.speed(1)||
     w.actors.some(a=>a.frozen||!['edge','ledge'].includes(a.body.mode))||w.life.pets[j].kind==='藏猫猫'){
     h.aimed=false;return -1
   }
   const p=w.actors[j].body.pose(w,j),x=h.pose.x-h.dx,y=h.pose.y-h.dy
   // Preserve direct pointer aiming. Once the stars light, a little spatial
   // hysteresis prevents a last-pixel miss. Moving away still cancels immediately.
   const slack=h.aimed?min(24*w.unit,65*p.sy):0
   const dx=x-p.x,dy=y-p.y
   const u=dx*cos(p.angle)+dy*sin(p.angle),v=dx*sin(p.angle)-dy*cos(p.angle)
   const margin=14*w.unit+slack
   const pointer=(u/(270*abs(p.sx)+margin))**2+((v-(p.image<2?305:228)*p.sy)/(245*p.sy+margin))**2<=1
   const depth=(p.image<2?230:185)*p.sy
   const head={x:p.x+sin(p.angle)*depth,y:p.y-cos(p.angle)*depth}
   const scale=min(abs(p.sx),p.sy)
   h.aimed=pointer||hitHat(head,h.pose,h.owner,198*scale+slack)||
     p.image<2&&hitHat(socket(p,j),h.pose,h.owner,100*scale+slack)
   return h.aimed?j:-1
 }
 drop(w:World,p?:Point){
   const h=this.hand
   if(!h||h.back>=0)return -1
   if(p)this.move(p)
   const j=p?this.target(w):-1
   if(j<0){h.back=w.time;return -1}
   this.hand=null
   w.life.interrupt(j);w.pair.detach(w)
   w.events.giveHat(w,j,h.pose)
   return h.owner
 }
 carriedPose(w:World,body:Pose){
   const h=this.hand!
   if(h.back<0)return h.pose
   const t=clamp((w.time-h.back)/.32,0,1),q=1-(1-t)**3
   const a=h.pose,b=socket(body,h.owner)
   return {x:mix(a.x,b.x,q),y:mix(a.y,b.y,q)-36*w.unit*sin(PI*t),
     angle:a.angle+shortest(b.angle-a.angle)*q,sx:widthAt(a.sx,b.sx,q),sy:mix(a.sy,b.sy,q)}
 }
 mark(i:number){return this.swapped?1-i:i}
 get active(){return !!(this.flights[0]||this.flights[1]||this.chase||this.hand)}
 clear(){this.flights.fill(null);this.chase=null;this.hand=null}
 reset(){this.clear();this.swapped=false}
 bare(i:number){return this.chase?.owner===i||this.hand?.owner===i||!!this.flights[i]}
 reconcile(w:World){
   const h=this.hand
   if(h&&(!(h.owner?w.cfg.hat1:w.cfg.hat0)||h.back>=0&&w.time-h.back>=.32))this.hand=null
   if(this.swapped&&(!w.cfg.hat0||!w.cfg.hat1)){
     this.swapped=false
     if(w.events.current?.name==='交换帽子')this.clear()
   }
   const ch=this.chase
   if(ch&&(ch.done(w)||!(ch.owner?w.cfg.hat1:w.cfg.hat0)||ch.two!==(w.cfg.hat0&&w.cfg.hat1)))this.chase=null
   for(let i=0;i<2;i++){
     const f=this.flights[i]
     if(f&&(!(i?w.cfg.hat1:w.cfg.hat0)||f.body!==w.actors[i].body||
       w.time-f.started>=f.duration+.19))this.flights[i]=null
     else if(f&&w.time-f.started>=f.duration*.81){
       // Unwrap the return angle per physics step. A ceiling landing can cross
       // ±π mid-dock, even when the two poses are visually a degree apart.
       const aim=f.body.pose(w,i).angle-f.from.angle
       f.heading+=shortest(aim-f.heading)
     }
   }
 }
 exchange(w:World){
   this.swapped=!this.swapped
   const [left,right]=this.flights
   if(!left||!right)return
   // Each flight is indexed by the receiver. Stagger the crossing height.
   for(const [i,f] of [left,right].entries()){
     const source=socket(w.actors[1-i].body.pose(w,1-i),1-i)
     source.sx*=-1
     source.angle+=sign(source.sx)*(tilt[0]+tilt[1])
     f.from=source
     f.travel=f.side*(i?430:510)*w.unit
     f.rise*=i?.69:1
   }
 }
 launch(w:World){
   if(this.hand||this.chase)return
   const u=w.unit,g=sqrt(w.cfg.gravity/100)
   const a=w.actors
   for(let i=0;i<2;i++){
     if(!(i?w.cfg.hat1:w.cfg.hat0)||this.flights[i])continue
     const body=a[i].body,from=socket(body.pose(w,i),i)
     const other=a[1-i].body
     const side=abs(body.x-other.x)>45*u?sign(body.x-other.x):sign(body.vx)||(i?1:-1)
     const duration=clamp((i?2.04:1.68)/g,1.22,3.3)
     const margin=287*from.sy
     // Use the free half of the screen for wall and ceiling launches.
     const up=from.y>w.h*.47
     const room=up?from.y-margin:w.h-from.y-margin
     const rise=(up?-1:1)*min(room*.96,(i?743:674)*u)
     const travel=clamp(from.x+side*(i?335:304)*u,margin,w.w-margin)-from.x
     this.flights[i]={body,from,started:w.time,duration,travel,rise,side,heading:0,turn:(i?2:1)*tau*side}
   }
 }
 // A ballistic opening is followed by a guided descent to the live crown.
 // Sampling at render time keeps the last frame aligned even during a grab.
 pose(w:World,i:number,body:Pose):HatPose|null{
   const f=this.flights[i]
   if(!f||body.image>=2||f.body!==w.actors[i].body)return null
   const home=socket(body,i),age=w.time-f.started
   if(age>=f.duration){
     const t=clamp((age-f.duration)/.19,0,1)
     const bob=sin(t*PI)*(1-t)*36*home.sy
     home.x+=sin(home.angle)*bob;home.y-=cos(home.angle)*bob
     home.angle+=f.side*.065*sin(t*tau)*(1-t)
     return home
   }
   const p=age/f.duration,start=f.from
   const seek=smooth((p-.48)/.52),docking=smooth((p-.83)/.17)
   const arc=4*p*(1-p),r=287*start.sy
   const x=start.x+f.travel*p
   const y=start.y+f.rise*arc
   const safe=smooth(p/.15)*(1-docking)
   const flightX=mix(x,clamp(x,r,w.w-r),safe)
   const flightY=mix(y,clamp(y,r,w.h-r),safe)
   const angle=start.angle+f.turn*smooth(p/.94)
   return {
     x:mix(flightX,home.x,seek),
     y:mix(flightY,home.y,seek),
     angle:angle+(f.heading+shortest(home.angle-start.angle-f.heading))*docking,
     sx:widthAt(start.sx,home.sx,seek),sy:mix(start.sy,home.sy,seek)
   }
 }
}
