import type {World,Point} from './sim.ts'
import {clamp,wrap,step} from './geometry.ts'
import {gravity,metrics,Motion} from './motion.ts'

const {sin,cos,hypot,abs,min,max,sqrt,sign}=Math
export const scenarios=['02 冲撞','Femme 反击','双双起飞','掉头让开','从天而降','投掷命中','和平穿行']
type Outcome='以小博大'|'抢回帽子'|'叠罗汉'|'穿行'|'冲撞'|'追尾'|'反击'|'让开'|'双飞'|'砸中'|'投中'|'空中相撞'|'拖动碰撞'|'吃醋跳撞'
type Contact=Point & {r:number,angle:number}
type Impact=Point & {kind:Outcome,who:number,time:number,strength:number,speed:number,manual:boolean}
type Plan={kind:Outcome,who:number,started:number}

// Use face-sized circles, ignoring the transparent border and hat pompom.
export function circle(w:World,i:number):Contact{
 const p=w.actors[i].body.pose(w,i)
 const half=p.image<2?230:185
 const r=(p.image<2?227:209)*.466*w.unit*(i?w.cfg.size1:w.cfg.size0)/100
 return {x:p.x+sin(p.angle)*half*p.sy,y:p.y-cos(p.angle)*half*p.sy,r,angle:p.angle}
}
function gap(w:World){
 return wrap(w.actors[1].d-w.actors[0].d+w.length/2,w.length)-w.length/2
}
// Intersect the relative path with a disc, including fast drags between ticks.
function firstContact(prev:Contact[],p:Contact[]){
 const x=prev[1].x-prev[0].x,y=prev[1].y-prev[0].y
 const vx=p[1].x-p[0].x-x,vy=p[1].y-p[0].y-y
 const r=p[0].r+p[1].r,c=x*x+y*y-r*r
 if(c<=0)return 0
 const a=vx*vx+vy*vy,b=x*vx+y*vy,disc=b*b-a*c
 if(a<1e-8||b>=0||disc<0)return Infinity
 return (-b-sqrt(disc))/a
}
export class Encounters{
 plan:Plan|null=null
 hit:Impact|null=null
 count=0
 passing=0
 private previous:Contact[]=[]
 private blocked=false
 private lastContactMs=-Infinity
 private dragClear=false
 private now(){return performance.now()}
 private hatDemo=false
 private force=-1
 private demoUntil=0
 private detachedUntil=0
 detach(w:World){
   this.previous=[];this.blocked=false;this.plan=null;this.passing=0;this.detachedUntil=w.time+.5
 }
 clear(){
   this.hatDemo=false;this.detachedUntil=0;this.previous=[];this.blocked=false;this.force=-1;this.demoUntil=0
   this.hit=null;this.plan=null;this.passing=0
 }
 // Isolated starting positions for repeatable previews. User settings stay intact.
 demo(w:World,n:number,hats=false){
   w.hats.clear()
   w.life.cancel(w)
   this.clear()
   const u=w.unit,mid=w.w/2
   const span=106*u*(w.cfg.size0+w.cfg.size1)/100
   const counter=n===1
   for(const [i,a] of w.actors.entries()){
     a.body=new Motion();a.turn=0;a.frozen=false;a.trail=[];a.next=5
     a.dir=i&&!counter?-1:1
     a.d=mid+(i?1:-1)*(span*.5+118*u)
   }
   this.hatDemo=hats;this.force=n;this.demoUntil=w.time+3
   if(n===4||n===5){
     const target=n===4?0:1
     const actor=w.actors[1-target]
     const dx=n===4?0:min(w.w*.36,640*u)
     const px=mid+dx*.5
     w.actors[target].d=px
     const base=circle(w,target)
     const startY=n===4?max(w.h-850*u,220*u):min(base.y-40*u,w.h-max(142,1.43*w.cfg.size0)*u)
     const t=n===4?.55:.33
     const vy=(min(base.y,w.h-1.33*w.cfg.size0*u)-startY)/t-1130*u*w.cfg.gravity/100*t
     actor.body.launch(w,1-target,px-dx,startY,dx/t,n===4?0:vy)
   }
 }
 speed(w:World,i:number){
   const demo=this.force>=0&&w.time<this.demoUntil
   const base=demo?((this.force===4||this.force===5)?0:this.force===1?(i?85:245)*w.unit:175*w.unit):w.speed(i)
   if(this.plan?.who!==i&&this.plan?.kind!=='双飞')return base
   const f=clamp((w.time-this.plan!.started)/.24,0,1)
   return base+(base>0?380*w.unit*f*f:0)
 }
 private choose(w:World,p:Contact[],dist:number){
   const [a,b]=w.actors,delta=gap(w),toward=sign(delta)
   const v0=this.speed(w,0),v1=this.speed(w,1)
   const closing=(a.dir*v0-b.dir*v1)*toward
   const n=this.force
   if(n===3&&dist>p[0].r+p[1].r+102*w.unit)return
   if(n<0&&(closing<=0||dist>p[0].r+p[1].r+185*w.unit))return
   const roll=n<0?w.random()*100:-1
   if(n===6||n<0&&roll>=100-w.passChance){
     this.mark(w,p,'穿行',-1,0)
     this.blocked=false
     this.passing=toward||1
     return
   }
   const chase=a.dir===b.dir
   const back=a.dir===toward?0:1
   // Prefer 02 when charging and Femme when turning back on a pursuer.
   const odds=clamp(.56+.13*Math.log(p[0].r/p[1].r)+.12*(v0-v1)/(v0+v1||1),.22,.82)
   const counter=chase&&(n===1||w.random()<(back===0?.43:.22))
   const who=n===0||n===8?0:n===1||n===7||n===9?1:chase?(counter?1-back:back):w.random()<odds?0:1
   if(n===3||n<0&&roll>=w.clashChance){
     for(const [i,a] of w.actors.entries())if(a.dir===(i?-toward:toward))w.reverse(i)
     this.mark(w,p,'让开',-1,0);return
   }
   if(counter)w.reverse(1-back)
   const double=n===2||n<0&&!chase&&w.random()<w.behavior.double
   this.plan={kind:double?'双飞':counter?'反击':chase?'追尾':'冲撞',who:double?-1:who,started:w.time}
 }
 private mark(w:World,p:Contact[],kind:Outcome,who:number,strength:number,speed=0,manual=w.drag>=0){
   const [a,b]=p,t=a.r/(a.r+b.r)
   this.hit={kind,who,time:w.time,strength,speed,manual,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
   this.lastContactMs=this.now();this.dragClear=false
   if(strength)this.count++
   this.plan=null;this.blocked=true;this.force=-1
 }
 reclaim(w:World,who:number){
   this.mark(w,[circle(w,0),circle(w,1)],'抢回帽子',who,.65,540,w.events.current?.source==='互动')
   this.detach(w)
 }
 private toss(w:World,i:number,p:Contact[],strength:number,side:number){
   const a=w.actors[i],c=p[i],u=w.unit
   const size=clamp(sqrt(p[1-i].r/c.r),.74,1.28)
   const power=strength*size*w.cfg.knockback/100
   const g=sqrt(w.cfg.gravity/100)
   let vx=side*580*power,vy=-1510*g*power
   if(a.body.mode==='edge'||a.body.mode==='snap'){
     // Launch into the screen, never straight into the wall we started from.
     const nx=sin(c.angle),ny=-cos(c.angle)
     if(abs(nx)>.48){vx=nx*990*power;vy=(ny*740-550)*g*power}
     else if(ny>.5)vy=410*power
   }
   if(c.x<250*u&&vx<0||w.w-c.x<250*u&&vx>0)vx*=-1
   if(a.body.rail&&vy<0){
     // On elevated tops the floor launch speed would stick most victims
     // to the ceiling. Use the available headroom for a sideways arc.
     const margin=275*metrics(w,i).scale+14*u
     vy=max(vy,-sqrt(2*gravity(w)*max(0,c.y-margin))/u)
   }else if(c.y<250*u&&vy<0)vy=abs(vy)*.36
   a.body.launch(w,i,c.x,c.y,vx*u,vy*u,c.angle)
   a.body.spin=sign(vx||side)*clamp(10.7*power,4.6,17)
   a.turn=0;a.next=3
 }
 // The normal hit and hat roll have already been resolved. Aim for two
 // rotations over the available flight time without clipping the ceiling.
 private giantFlight(w:World,i:number,c:Contact){
   const b=w.actors[i].body,u=w.unit,g=gravity(w)
   const {half,scale}=metrics(w,i),margin=275*scale+18*u
   const room=max(0,c.y-margin)
   const vy=room>0?-sqrt(2*g*min(room,710*u*w.cfg.knockback/100)):sqrt(8*g*u)
   const time=max(.28,(sqrt(vy*vy+2*g*max(0,w.h-half*scale-c.y))-vy)/g)
   let side=sign(b.vx)||1
   if((side>0?w.w-c.x:c.x)<margin+200*u)side*=-1
   b.vx=(clamp(c.x+side*655*u,margin,w.w-margin)-c.x)/time
   b.vy=vy
   const turn=4*Math.PI*side-Math.atan2(sin(c.angle),cos(c.angle))
   b.spin=clamp(turn*.005/(step*.995*(1-.995**(time/step))),-25,25)
 }
 // Land facing up after one turn. On walls use the inward normal, with
 // different vertical velocities so the pair fans out instead of overlapping.
 private doubleLaunch(w:World,p:Contact[]){
   const u=w.unit,g=gravity(w),power=w.cfg.knockback/100
   const alongX=abs(p[0].x-p[1].x)>=abs(p[0].y-p[1].y)
   for(let i=0;i<2;i++){
     const a=w.actors[i],c=p[i],other=p[1-i]
     const side=sign(alongX?c.x-other.x:c.y-other.y)||(i?1:-1)
     const {scale,half}=metrics(w,i),margin=275*scale
     const floor=w.h-half*scale
     const wall=abs(sin(c.angle))>.55
     const ceiling=cos(c.angle)<-.55
     const ratio=clamp(sqrt(other.r/c.r),.81,1.19)
     const height=min(max(0,c.y-margin-14*u),u*(i?325:365)*ratio*power)
     let vy=-sqrt(2*g*height)
     if(ceiling)vy=sqrt(g*u)*8
     if(wall&&!alongX&&side>0)vy=sqrt(g*u)*3
     const time=max(.26,(sqrt(vy*vy+2*g*max(0,floor-c.y))-vy)/g)
     const dx=(wall?sign(sin(c.angle))*(side>0?465:710):side*312)*u*power*ratio
     const vx=(clamp(c.x+dx,margin+14*u,w.w-margin-14*u)-c.x)/time
     a.body.launch(w,i,c.x,c.y,vx,vy,c.angle)
     const turn=2*Math.PI*side-Math.atan2(sin(c.angle),cos(c.angle))
     // Motion damps free spin by .995 per tick before integrating.
     a.body.spin=clamp(turn*.005/(step*.995*(1-.995**(time/step))),-19,19)
     a.turn=0;a.next=3
   }
   w.hats.launch(w)
 }
 // Residual contacts during a flight separate softly, without replaying the launch.
 private separate(w:World,p:Contact[],dist:number,radius:number){
   if(dist>=radius||dist<.001)return
   const nx=(p[1].x-p[0].x)/dist,ny=(p[1].y-p[0].y)/dist
   const movable=w.actors.map(a=>a.body.mode==='air'&&!a.body.impact)
   const share=movable[0]&&movable[1]?.5:1
   for(const i of [0,1]){
     if(!movable[i])continue
     const b=w.actors[i].body,c=p[i],s=i?1:-1
     const push=min(radius-dist,55*w.unit)*share
     b.x=clamp(b.x+nx*s*push,c.r,w.w-c.r)
     b.y=clamp(b.y+ny*s*push,c.r,w.h-c.r)
     const inward=min(0,(b.vx*nx+b.vy*ny)*s)
     b.vx-=nx*s*inward*1.14;b.vy-=ny*s*inward*1.14
   }
 }
 tick(w:World){
   const [a,b]=w.actors
   const chase=w.hats.chase
   if(w.hats.hand||chase&&(!chase.paused||w.drag<0&&a.body.mode==='edge'&&b.body.mode==='edge')||
     w.stack.top>=0||w.time<this.detachedUntil){this.previous=[];return}
   if(!w.cfg.collisions)this.passing=0
   if(!w.cfg.collisions||w.life.isolated||a.frozen||b.frozen||w.pending>=0){
     // While a press is pending, remember contact positions without resolving
     // a hit. The very first drag frame can cross the entire other face.
     this.previous=w.pending>=0&&w.cfg.collisions?[circle(w,0),circle(w,1)]:[]
     this.plan=null;this.force=-1;this.hatDemo=false;return
   }
   const p=[circle(w,0),circle(w,1)],prev=this.previous.length?this.previous:p
   this.previous=p
   const dx=p[1].x-p[0].x,dy=p[1].y-p[0].y
   const dist=hypot(dx,dy),radius=p[0].r+p[1].r
   const walking=w.together
   // Different walking surfaces may share a projected x. Never plan a
   // perimeter charge against a pet on a different floor.
   if(!walking&&[a,b].every(({body})=>body.mode==='edge'||body.mode==='ledge'||body.mode==='link'||body.mode==='snap'&&body.rail)){
     this.plan=null;this.passing=0;this.blocked=false;return
   }
   // Once chosen, let the whole crossing finish. The perimeter sign survives
   // corner turns. A grab or flight immediately takes priority over this rule.
   if(w.jealousy.land(w)){
     this.mark(w,p,'叠罗汉',w.stack.top,.56,420)
     return
   }
   if(this.passing){
     const rel=(a.dir*w.speed(0)-b.dir*w.speed(1))*this.passing
     if(!walking)this.passing=0
     else{
       if((gap(w)*this.passing<0&&dist>radius*1.1)||rel<=0)this.passing=0
       return
     }
   }
   if(this.blocked&&w.drag>=0){
     // Remember separation even inside the cooldown. The next step can cross
     // the whole face, so test the previous clearance before resolving its path.
     if(this.dragClear&&this.now()-this.lastContactMs>=120)this.blocked=false
     else{
       this.dragClear=dist>=radius*1.05||(this.dragClear&&dist>radius)
       this.separate(w,p,dist,radius)
       return
     }
   }
   if(this.blocked){
     this.dragClear=dist>=radius*1.05
     const age=w.time-this.hit!.time
     if(age<.55||!walking&&w.drag<0||dist<radius*1.18){
       if(!walking)this.separate(w,p,dist,radius)
       if(walking&&dist<radius*1.18){
         const dir=sign(gap(w))||1
         if(a.dir===dir)w.reverse(0)
         if(b.dir===-dir)w.reverse(1)
       }
       return
     }
     this.blocked=false
   }
   if(this.force>=0&&w.time>this.demoUntil){this.force=-1;this.hatDemo=false}
   if(!walking||this.plan&&w.time-this.plan.started>2)this.plan=null
   if(walking&&w.life.sync)return
   if(walking&&!this.plan){
     this.choose(w,p,dist)
     if(this.blocked||this.passing)return
   }
   const t=firstContact(prev,p)
   if(t>1)return
   const contact=p.map((c,i)=>({...c,x:prev[i].x+(c.x-prev[i].x)*t,y:prev[i].y+(c.y-prev[i].y)*t}))
   // Measure relative contact speed before toss changes either body's velocity.
   const relativeSpeed=hypot(
     (p[0].x-prev[0].x)-(p[1].x-prev[1].x),
     (p[0].y-prev[0].y)-(p[1].y-prev[1].y)
   )/step/w.unit
   const direction=sign(contact[1].x-contact[0].x)||1
   if(walking){
     if(!this.plan){
       if(dist<radius*.95&&this.speed(w,0)+this.speed(w,1)>0){
         const dir=sign(gap(w))||1
         if(a.dir===dir)w.reverse(0)
         if(b.dir===-dir)w.reverse(1)
       }
       return
     }
     const {kind,who}=this.plan
     if(kind==='双飞')this.doubleLaunch(w,contact)
     else for(const i of [0,1]){
       if(i!==who)this.toss(w,i,contact,1,i?direction:-direction)
       else {w.actors[i].turn=.24;w.actors[i].next=3}
     }
     if(this.hatDemo||this.force<0&&(who<0||relativeSpeed>=600))w.events.hatContact(w,who,this.hatDemo?'演练':'自然')
     const upset=(this.force<0||this.force===8||this.force===9)&&w.events.upset(w,who,this.force>=0)
     if(upset){
       w.actors[who].turn=0
       this.giantFlight(w,1-who,contact[1-who])
     }
     this.hatDemo=false
     this.mark(w,contact,upset?'以小博大':kind,who,1,relativeSpeed)
     return
   }
   const speed=(i:number)=>hypot(p[i].x-prev[i].x,p[i].y-prev[i].y)/step/w.unit
   if(w.drag>=0&&w.jealousy.isAttack(w,1-w.drag,speed(w.drag))){
     const jumper=1-w.drag
     const dx=contact[jumper].x-contact[w.drag].x
     const side=abs(dx)>8*w.unit?sign(dx):-w.actors[jumper].dir
     w.jealousy.hit(w,side)
     this.mark(w,contact,'吃醋跳撞',jumper,.76,relativeSpeed)
     return
   }
   if(w.drag>=0&&w.stack.hovering(w,w.drag)&&speed(w.drag)<520*w.unit)return
   const base=w.events.duet.base
   if(base>=0&&w.drag<0){
     const i=1-base,body=w.actors[i].body,support=w.actors[base].body
     if((support.mode==='edge'||support.mode==='snap')&&(body.mode==='air'&&(body.vy>0||body.impact&&body.bounces===1)||body.mode==='snap'&&body.age===0)&&
       contact[i].y<contact[base].y&&abs(dx)<radius*.65){
       const demo=w.events.current?.source==='演练'
       w.events.finish(w,'完成')
       if(w.stack.begin(w,i,demo?'叠罗汉演练':'自然叠罗汉')){
         this.mark(w,contact,'叠罗汉',i,.58,relativeSpeed,body.drop!=='natural')
         return
       }
     }
   }
   if(this.force<0&&w.drag<0){
     const i=a.body.mode==='air'?0:1
     if(w.stack.landing(w,i,contact[i].x-contact[1-i].x,contact[1-i].y-contact[i].y)){
       this.mark(w,contact,'叠罗汉',i,.58,relativeSpeed,w.actors[i].body.drop!=='natural')
       return
     }
   }
   const both=a.body.mode==='air'&&b.body.mode==='air'
   const who=w.drag>=0?w.drag:both?(speed(0)>speed(1)?0:1):a.body.mode==='air'?0:b.body.mode==='air'?1:a.body.mode==='snap'?0:1
   const side=who?-direction:direction
   const falling=contact[who].y<contact[1-who].y-radius*.48&&p[who].y-prev[who].y>abs(p[who].x-prev[who].x)*.85
   const kind=w.drag>=0?'拖动碰撞':both?'空中相撞':falling?'砸中':'投中'
   // toss() launches a fresh body and clears the drop origin. Capture it first.
   const manual=w.drag>=0||w.actors.some(a=>(a.body.mode==='air'||a.body.mode==='snap')&&a.body.drop!=='natural')
   const thrown=w.actors[who].body.mode==='air'&&w.actors[who].body.drop==='throw'
   if(w.drag>=0)w.jealousy.cancelRoute()
   const strength=clamp(.52+speed(who)/2400,.55,1.19)
   this.toss(w,1-who,contact,strength,side)
   if(w.drag<0&&w.actors[who].body.mode==='air')this.toss(w,who,contact,strength*.67,-side)
   const hardAir=both&&relativeSpeed>=1000
   if(hardAir)w.hats.launch(w)
   if(this.force<0&&relativeSpeed>=600){
     // Exactly one roll per confirmed hit. A quick throw that sends both
     // bodies flying can swap hats. A held pet always keeps the mouse grip.
     const double=hardAir||thrown&&relativeSpeed>=1000&&w.cfg.hat0&&w.cfg.hat1
     w.events.hatContact(w,double?-1:who,manual?'互动':'自然')
   }
   this.mark(w,contact,kind,who,strength,relativeSpeed,manual)
 }
}
