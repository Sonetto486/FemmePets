import type {Ledge,Point,World} from './sim.ts'
import {clamp,corner,nearest,step,wrap} from './geometry.ts'
import {RailInertia,liftSpeed} from './railInertia.ts'
import {fitsTop,fromTop,fromWall,turnChance,type Crossing,type Destination} from './routes.ts'
const {sin,cos,PI,hypot,abs,min,max}=Math
const shortest=(angle:number)=>wrap(angle+PI,2*PI)-PI
const ease=(t:number)=>1-(1-clamp(t,0,1))**3
type Mode='rider'|'edge'|'held'|'air'|'snap'|'ledge'|'link'
export type WindowCue='drop'|'side'|'first'|'again'|'streak'
// A left-edge resize does not move the desktop point where the pet is standing.
function shiftX(a:Ledge,b:Ledge){
 const widthA=a.width??a.r-a.l,widthB=b.width??b.r-b.l
 return abs(widthA-widthB)<1.5?(b.origin??b.l)-(a.origin??a.l):0
}
// DWM can round a moving window by one physical pixel at fractional DPI.
function resized(a:Ledge,b:Ledge){
 return abs(a.width-b.width)>=1.5||abs((a.height??0)-(b.height??0))>=1.5
}
export type Pose={x:number,y:number,angle:number,sx:number,sy:number,edge:number,image:number}
type Sample=Point & {t:number}

// Timestamps are real milliseconds. A stationary release must erase an earlier fling.
export class PointerHistory{
 samples:Sample[]=[]
 push(p:Point,t:number){
   const s=this.samples
   while(s.length&&s[0].t<t-105)s.shift()
   s.push({...p,t})
 }
 velocity(){
   const s=this.samples,end=s.at(-1)
   if(!end||s.length<2)return {x:0,y:0}
   let j=s.length-1
   while(j>0&&hypot(end.x-s[j-1].x,end.y-s[j-1].y)<1)j--
   const fade=clamp(1-(end.t-s[j].t-12)/65,0,1)
   const k=fade*1000/max(24,end.t-s[0].t)
   return {x:(end.x-s[0].x)*k,y:(end.y-s[0].y)*k}
 }
}

export function gravity(w:World){return 2260*w.unit*w.cfg.gravity/100}

export function metrics(w:World,i:number){
 const hat=i?w.cfg.hat1:w.cfg.hat0
 const scale=.466*w.unit*(i?w.cfg.size1:w.cfg.size0)/100
 return {image:hat?i:i+2,scale,half:hat?230:185,sign:(i?-1:1)*w.actors[i].dir}
}

function edgePose(w:World,i:number,rail=w.actors[i].body.rail,d=w.actors[i].d):Pose{
 const a=w.actors[i],{image,scale,sign}=metrics(w,i),u=w.unit
 const mood=w.life.pets[i]
 const speed=w.life.sync?(w.speed(0)+w.speed(1))/2:w.speed(i)
 const q=.22*sin(a.turn*PI/.24),wiggle=mood.kind?0:min(1,speed/(150*u))
 const s=scale*(1+.012*sin(a.phase)*wiggle),tilt=.02*wiggle*sin(a.phase+.45)
 const pos=rail?{x:d+wiggle*5*u*sin(a.phase),y:rail.y,angle:0,edge:0}:
   corner(d+wiggle*8*u*sin(a.phase),w.w,w.h,clamp(380*scale,1,min(w.w,w.h)*.46))
 const reaction=w.jealousy.actor===i?w.jealousy:null
 const squash=(reaction?.squash||0)+w.events.duet.stretch[i]
 const depth=rail?scale*3:scale*(mood.depth*(image<2?466:375)+11+wiggle*6*(1+cos(a.phase)))+abs(tilt)*s*304
 return {x:pos.x-depth*sin(pos.angle),y:pos.y+depth*cos(pos.angle),angle:pos.angle+tilt+(rail?a.body.railTilt:0)+(reaction?.lean||0)+w.events.duet.lean[i],
  sx:sign*s*(1+.56*q+.16*squash),sy:s*(1-q-.24*squash),edge:pos.edge,image}
}
function center(p:Pose,half:number){
 return {x:p.x+sin(p.angle)*half*p.sy,y:p.y-cos(p.angle)*half*p.sy}
}

// Positions in flight are measured at the head centre. The drawing origin stays
// on the mouth cut, so the same silhouette can rotate across all four edges.
export class Motion{
 rail:Ledge|null=null
 private momentum=new RailInertia()
 private coast=0
 railTilt=0
 private volley=false
 private stroke?:{rail:Ledge,start:number,peak:number}
 private lastRise?:{id:string,time:number}
 private topBounce=.4
 private chain=0
 private lastToss=-Infinity
 private hitTop=false
 bonk=0
 private endVolley(){
   this.volley=false;this.chain=0;this.bonk=0;this.lastToss=-Infinity
   this.stroke=undefined;this.lastRise=undefined;this.topBounce=.4
 }
 resetWindowMotion(){
   this.stroke=undefined
   this.momentum.reset()
   this.railTilt=this.coast=0
 }
 private visits=0
 private leaving=0
 private link?:Crossing
 private skipRail=''
 drop:'natural'|'gentle'|'throw'='natural'
 mode:Mode='edge'
 x=0;y=0;vx=0;vy=0;angle=0;spin=0;age=0;bounces=0;impact=0
 private pin={x:0,y:0}
 private local={x:0,y:0}
 private priorX=0
 private handV=0
 private fromEdge=false
 private startAngle=0
 private duration=0
 private strain=0
 private initial={x:0,y:0}
 resize(rx:number,ry:number,k:number){
   if(this.mode==='link'){this.link=undefined;this.mode='air';this.age=0}
   this.resetWindowMotion()
   this.x*=rx;this.y*=ry;this.vx*=k;this.vy*=k
   this.initial.x*=rx;this.initial.y*=ry
 }
 pose(w:World,i:number):Pose{
   const rest=edgePose(w,i)
   if(this.mode==='edge'||this.mode==='ledge'){
     if(w.pending===i){rest.sy*=.945;rest.sx*=1.035}
     return rest
   }
   const {scale,sign,image,half}=metrics(w,i)
   const f=this.mode==='snap'?ease(this.age/this.duration):0
   const stretch=this.mode==='held'?.1*sin(min(1,this.age/.25)*PI):this.strain
   // Project the wall normal onto the turning head's local axes.
   const press=this.bonk>0?.21*max(0,(this.bonk-.08)/.12)**2:0
   const vertical=press*(this.hitTop?cos(this.angle)**2:sin(this.angle)**2)
   const sy=((scale*(1+stretch))*(1-f)+rest.sy*f)*(1-vertical+.45*(press-vertical))
   const sx=((sign*scale*(1-.55*stretch))*(1-f)+rest.sx*f)*(1-press+1.45*vertical)
   const angle=this.angle
   // Keep the contact patch fixed while the head squashes.
   const squash=this.mode==='snap'?this.impact*sin(PI*min(1,this.age/this.duration))*(1-f*.72):0
   return {x:this.x-sin(angle)*half*sy,y:this.y+cos(angle)*half*sy,angle,
     sx:sx*(1+.52*squash),sy:sy*(1-squash),edge:this.mode==='snap'?rest.edge:-1,image}
 }
 lift(w:World,i:number,p:Point,pose:Pose){
   this.link=undefined
   this.endVolley()
   this.resetWindowMotion()
   if(!w.stack.pickup(w,i)){
     if(w.hats.chase)w.hats.chase.pause(w)
     else{
       w.events.finish(w,'鼠标接管')
       w.jealousy.hold(w,i)
     }
   }
   w.life.interrupt(i)
   this.fromEdge=this.mode==='edge'
   this.rail=null;this.skipRail=''
   this.mode='held';this.age=this.strain=this.vx=this.vy=this.spin=this.handV=this.impact=this.bounces=0
   this.angle=this.startAngle=shortest(pose.angle)
   const {half}=metrics(w,i),c=center(pose,half),dx=p.x-c.x,dy=p.y-c.y
   this.local={x:(dx*cos(this.angle)+dy*sin(this.angle))/abs(pose.sx),
               y:(dy*cos(this.angle)-dx*sin(this.angle))/pose.sy}
   this.priorX=p.x
   this.move(w,i,p)
 }
 move(w:World,i:number,p:Point){
   this.pin={x:clamp(p.x,0,w.w),y:clamp(p.y,0,w.h)}
   const {scale:s,half}=metrics(w,i),stretch=.1*sin(min(1,this.age/.25)*PI)
   const dx=this.local.x*s*(1-.55*stretch),dy=this.local.y*s*(1+stretch)
   this.x=this.pin.x-dx*cos(this.angle)+dy*sin(this.angle)
   this.y=this.pin.y-dx*sin(this.angle)-dy*cos(this.angle)-s*34*ease(this.age/.16)
   // Keep the eyes on screen, even if the pointer is against the bezel.
   const rx=s*hypot(half*sin(this.angle),260*cos(this.angle))
   const ry=s*hypot(half*cos(this.angle),260*sin(this.angle))
   const t=ease(this.age/.09)
   this.x+=(clamp(this.x,rx,w.w-rx)-this.x)*t
   this.y+=(clamp(this.y,ry,w.h-ry)-this.y)*t
 }
 release(w:World,i:number,velocity:Point,moved:boolean){
   if(this.mode!=='held')return
   this.drop='gentle'
   if(!moved&&this.fromEdge){
     this.attach(w,i,w.actors[i].d,0)
     w.stack.release(w,i,{x:0,y:0})
     return
   }
   const {scale,half}=metrics(w,i),r=scale*half
   const d=nearest(this.pin.x,this.pin.y,w.w,w.h)
   const gaps=[w.h-this.y,w.w-this.x,this.y,this.x]
   const side=gaps.indexOf(min(...gaps))
   const pointerGap=min(this.pin.x,w.w-this.pin.x,this.pin.y,w.h-this.pin.y)
   const margin=2*r*w.cfg.snap/100
   const speed=hypot(velocity.x,velocity.y)
   const k=max(0,min(1-120*w.unit/(speed||1),2600*w.unit/(speed||1)))*.83*w.cfg.throwPower/100
   const vx=velocity.x*k,vy=velocity.y*k
   const away=[-vy,-vx,vy,vx][side]
   const placing=speed<350*w.unit&&w.stack.hovering(w,i)
   // Forgive a small aiming error when placing the mouth cut on a title bar.
   const lip=this.y+r
   const ledge=!placing&&speed<350*w.unit&&(this.platform(w,i,this.x,lip-26*w.unit,lip+26*w.unit)||
     this.y<this.pin.y&&this.platform(w,i,this.x,this.pin.y-12*w.unit,this.pin.y+12*w.unit))
   if(ledge){
     this.attach(w,i,this.x,.08,ledge)
   }else if(!placing&&(gaps[side]<=r+margin||pointerGap<=margin)&&away<320*w.unit){
     const at=pointerGap<=margin?d:nearest(this.x,this.y,w.w,w.h)
     this.attach(w,i,at,.08)
   }else{
     this.launch(w,i,this.x,this.y,vx,vy,this.angle,this.spin)
     const base=metrics(w,1-i)
     const reach=base.half*base.scale+w.stack.gap(w,i)+100*w.unit
     this.drop=placing||(speed<350*w.unit&&w.h-this.y<reach)?'gentle':'throw'
   }
   w.stack.release(w,i,velocity)
 }
 launch(w:World,i:number,x:number,y:number,vx:number,vy:number,angle=0,spin=0){
   this.link=undefined
   this.endVolley()
   this.resetWindowMotion()
   this.rail=null;this.skipRail=''
   this.drop='natural'
   this.mode='air';this.age=this.bounces=this.strain=this.impact=0
   this.x=x;this.y=y;this.vx=vx;this.vy=vy;this.angle=angle
   const u=w.unit
   const roll=Math.sign(vx)*max(0,abs(vx)/u-230)*.0085
   const flip=max(0,-vy/u-900)*.006*(i?-1:1)
   this.spin=clamp(spin*.34+roll+flip,-17,17)
 }
 private fits(w:World,i:number,l:Ledge,rising=false){
   const {scale,image}=metrics(w,i)
   if(w.stack.base===i&&!this.rail&&!w.stack.roomAbove(w,i,l.y))return false
   return fitsTop(w,l,scale,image<2,rising)
 }
 private canLand(w:World,i:number){
   return w.ledges.length&&!w.hats.chase&&(w.stack.top<0||w.stack.base===i)&&
     (w.jealousy.actor!==i||w.jealousy.returningToWindow(i))&&w.events.duet.base<0
 }
 private platform(w:World,i:number,x:number,from:number,to:number){
   if(!this.canLand(w,i))return
   const margin=170*metrics(w,i).scale
   // Sorted top first. A downward sweep can cross several windows in a single tick.
   return w.ledges.find(l=>l.y>=from&&l.y<=to&&
     x>=l.l+margin&&x<=l.r-margin&&this.fits(w,i,l))
 }
 // Sweep the mouth against each moving top in the window's reference frame.
 // Interpolate at contact, then carry the remaining window travel to the end
 // of the step. This also handles a lift from below between rendered frames.
 private catchWindow(w:World,i:number,oldX:number,foot:number,ry:number){
   if(!this.canLand(w,i))return false
   const history=w.ledgeHistory,n=max(1,history.length),u=w.unit
   const margin=170*metrics(w,i).scale,dy=this.y+ry-foot,dx=this.x-oldX
   for(let j=0;j<n;j++){
     const before=history[j]??w.ledges,after=history[j+1]??w.ledges
     const start=foot+dy*j/n
     let earliest=Infinity,landing:Ledge|undefined,x=0
     for(const top of after){
       const saved=before===after?top:before.find(l=>l.id===top.id)
       // A resize changes the available surface but is not an upward stroke.
       const prev=saved&&!resized(saved,top)?saved:top
       const gap=prev.y-start,closing=dy/n-(top.y-prev.y)
       if(top.id===this.skipRail){
         // Upward contact is resolved by followStroke, never by reattaching.
         if(this.volley&&this.vy<=0)continue
         if(this.age<.15&&!this.bonk&&gap<14*u)continue
         this.skipRail=''
       }
       if(gap<-.001||closing<=0||closing<gap||this.vy<=0&&top.y>=prev.y)continue
       const t=max(0,gap/closing)
       if(t>=earliest)continue
       const travel=shiftX(prev,top)
       const at=oldX+dx*(j+t)/n
       const local=at+(1-t)*travel
       if(local<top.l+margin||local>top.r-margin||!this.fits(w,i,top,!!top.lift&&prev.y>top.y))continue
       // A covered section becoming visible must not teleport a falling pet.
       if(before!==after&&before.some(l=>l.id===top.id)&&
          !before.some(l=>l.id===top.id&&local-travel>=l.l&&local-travel<=l.r))continue
       // At low simulation rates a contact can precede several window
       // samples. Carry it only while the actual contact patch stays visible.
       let current:Ledge|undefined=top,end=local
       for(let k=j+2;k<=history.length;k++){
         const prior:Ledge=current
         const spans=history[k]??w.ledges
         current=spans.find(l=>{
           if(l.id!==top.id||resized(prior,l))return false
           const at=end+shiftX(prior,l)
           return at>=l.l+margin&&at<=l.r-margin&&this.fits(w,i,l,!!l.lift)
         })
         if(!current)break
         end+=shiftX(prior,current)
       }
       if(!current)continue
       earliest=t;landing=current;x=end
     }
     if(landing){
       this.x=x;this.y=landing.y-ry
       if(abs(this.vx)>120*u)w.actors[i].dir=Math.sign(this.vx)
       this.attach(w,i,x,clamp(this.vy/(4800*u),.07,.21),landing)
       return true
     }
   }
   return false
 }
 private leave(w:World,i:number){
   const a=w.actors[i],id=this.rail!.id
   const p=this.mode==='snap'?{x:this.x,y:this.y}:center(edgePose(w,i),metrics(w,i).half)
   this.launch(w,i,p.x,p.y,a.dir*min(w.pair.speed(w,i),230*w.unit),45*w.unit,this.mode==='snap'?this.angle:0)
   this.skipRail=id
   a.turn=0
 }
 // Window displacement is applied once per desktop sample, even if the
 // simulation is in slow motion or the pet is waiting for a long press.
 followWindow(w:World,i:number){
   const rail=this.rail!,a=w.actors[i]
   const next=w.ledges.find(l=>{
     if(l.id!==rail.id)return false
     const x=a.d+shiftX(rail,l)
     return x>=l.l&&x<=l.r&&this.fits(w,i,l,!!l.lift&&rail.y>l.y)
   })
   if(!next){this.leave(w,i);return}
   const dx=shiftX(rail,next),dy=next.y-rail.y
   a.d+=dx;this.x+=dx;this.y+=dy
   if(w.stack.base===i)w.stack.carry(w,dx,dy)
   if(this.mode==='snap'){
     this.initial.x+=dx;this.initial.y+=dy
   }
   this.rail=next
 }
 // Only the increase in peak speed adds impulse. Preserve gravity and the
 // original launch cue even when several desktop samples arrive in one tick.
 private boost(w:World,i:number,speed:number){
   const stroke=this.stroke!
   const next=liftSpeed(speed),gain=next-stroke.peak
   if(gain<=0)return
   stroke.peak=next
   this.vy-=gain*w.unit
   this.spin=clamp(this.spin+(i?-1:1)*gain*.013,-17,17)
   this.topBounce=.4+.2*clamp((next-1300)/500,0,1)
 }
 followStroke(w:World,i:number){
   const stroke=this.stroke
   if(!stroke)return
   const prev=stroke.rail,{scale,half}=metrics(w,i),margin=170*scale
   const rail=w.ledges.find(l=>l.id===prev.id&&this.x>=l.l+margin&&this.x<=l.r-margin)
   if(!rail||this.vy>=0||!this.canLand(w,i)||w.pending===i||w.actors[i].frozen||
      abs(rail.width-prev.width)>=1.5||abs((rail.height??0)-(prev.height??0))>=1.5){
     this.stroke=undefined;return
   }
   if(rail.y===prev.y&&rail.origin===prev.origin)return
   if(rail.riseAt===undefined||rail.riseAt!==prev.riseAt||rail.y>=prev.y){
     this.stroke=undefined;return
   }
   stroke.rail=rail
   const ry=hypot(half*scale*(1+this.strain)*cos(this.angle),275*scale*(1-.55*this.strain)*sin(this.angle))
   const foot=this.y+ry
   if(rail.lift&&rail.lift.time-stroke.start<=70&&rail.y-foot<=40*w.unit)
     this.boost(w,i,rail.lift.speed)
   // A one-way push only. Never drag a pet down or pull it sideways.
   // Leave ceiling rebound to the next physics step.
   if(foot>rail.y)this.y=max(ry,rail.y-ry)
 }
 // Called on a measured desktop update, and once per presentation frame
 // without a sample to detect a stop (stationary windows send no IPC).
 windowInput(w:World,i:number,now:number,sampleTime?:number):WindowCue|undefined{
   if(!this.rail||(this.mode!=='ledge'&&this.mode!=='snap')||w.pending===i||w.stack.base===i&&w.pending>=0||w.drag===i||!w.visible(i)||
      w.actors[i].frozen||w.hats.carrying||w.life.resting||w.cfg.restLock){
     this.resetWindowMotion();return
   }
   if(sampleTime!==undefined&&(now-sampleTime>80||sampleTime-now>5)){
     this.resetWindowMotion();return
   }
   const u=w.unit
   // A close ceiling rebound can land within the original sample's lifetime.
   // Only a new stroke may launch the same pet again.
   if(this.lastRise?.id===this.rail.id&&this.lastRise.time===this.rail.riseAt)return
   const stroke=this.rail.lift
   const fast=stroke&&now-stroke.time>=-5&&now-stroke.time<65
   const impact=fast?{kind:'fling',vx:clamp(stroke.drift*.22,-430,430),vy:-1104}:
     sampleTime===undefined?this.momentum.settle(now):this.momentum.record(this.rail,sampleTime,u)
   if(!impact)return
   if(impact.kind==='slide'){
     this.coast=impact.vx*u
     return
   }
   const pose=this.pose(w,i),p=center(pose,metrics(w,i).half)
   const rail=this.rail
   const drop=impact.kind==='drop'
   const upward=!drop&&-impact.vy>abs(impact.vx)
   const chain=upward?(now-this.lastToss<3000?min(3,this.chain+1):1):0
   // A small gap makes the original top catchable again after a pull-away.
   const y=fast?max(p.y,abs(pose.sy)*metrics(w,i).half):p.y
   this.launch(w,i,p.x,y-(drop?30:3)*u,impact.vx*u,impact.vy*u,pose.angle)
   this.volley=!drop
   this.chain=chain
   if(upward)this.lastToss=now
   if(!drop)this.skipRail=rail.id
   if(fast){
     if(rail.riseAt!==undefined)this.lastRise={id:rail.id,time:rail.riseAt}
     this.stroke={rail,start:stroke.time,peak:-impact.vy}
     this.boost(w,i,stroke.speed)
   }
   if(!drop&&w.stack.base===i){
     // Split the pair on a real fling. The upper pet shares the window
     // rebound rules and the single duet cue, not a second dismount call.
     const j=w.stack.top,rider=w.actors[j].body
     const side=rider.x<w.w*.3?1:rider.x>w.w*.7?-1:-(Math.sign(this.vx)||w.actors[i].dir)
     w.events.finish(w,'窗口颠起')
     rider.launch(w,j,rider.x,rider.y,this.vx*.35+side*520*u,this.vy*.85,rider.angle)
     rider.spin=side*9;rider.volley=true;rider.skipRail=rail.id
     rider.topBounce=this.topBounce
     if(rail.riseAt!==undefined)rider.lastRise={id:rail.id,time:rail.riseAt}
   }
   w.actors[i].turn=0
   return drop?'drop':!upward?'side':chain===1?'first':chain===2?'again':'streak'
 }
 private canRoute(w:World,i:number){
   return this.canLand(w,i)&&!w.events.current&&!w.hats.active&&!w.pair.plan&&!w.pair.passing&&
     !w.life.sync&&!w.life.pets[i].kind&&!w.life.resting&&!(w.cfg.rest&&w.life.quiet>=w.cfg.restSeconds)
 }
 tryWall(w:World,i:number,distance:number){
   const a=w.actors[i]
   if(a.turn||!this.canRoute(w,i))return false
   const {scale,image}=metrics(w,i)
   const to=fromWall(w,a.d,a.dir,distance,scale,image<2)
   if(!to)return false
   this.startLink(w,i,to)
   return true
 }
 private startLink(w:World,i:number,to:Destination){
   const a=w.actors[i],{scale,half}=metrics(w,i)
   const pose=edgePose(w,i),start=center(pose,half),end=center(edgePose(w,i,to.rail,to.d),half)
   this.link={from:this.rail,to,dir:a.dir,startD:a.d,scale}
   this.endVolley();this.resetWindowMotion()
   this.mode='link';this.rail=null;this.skipRail=''
   this.age=this.strain=this.impact=this.spin=this.vx=this.vy=0
   this.initial=start;this.x=start.x;this.y=start.y;this.angle=this.startAngle=pose.angle
   this.duration=clamp(hypot(end.x-start.x,end.y-start.y)/max(1,w.speed(i)),.27,.85)
   a.turn=0
 }
 // Check only the part being crossed. A popup clipping the far end of
 // either title bar does not remove support at this seam.
 checkLink(w:World,i:number){
   const link=this.link!
   const {from,to}=link,a=w.actors[i]
   const right=link.dir>0
   const span=(l:Ledge,x:number,y=x)=>w.ledges.find(q=>q.id===l.id&&q.y===l.y&&
     q.l<=min(x,y)&&q.r>=max(x,y)&&this.fits(w,i,q))
   const lip=from?(right?from.r:from.l):0
   const source=from&&span(from,link.startD,lip)
   const target=to.rail&&span(to.rail,to.d,from?clamp(lip,to.rail.l,to.rail.r):to.dir>0?to.rail.l:to.rail.r)
   if((!from||source)&&(!to.rail||target)&&metrics(w,i).scale===link.scale){
     if(target)to.rail=target
     return
   }
   this.link=undefined
   if(!from){
     a.dir=link.dir
     this.attach(w,i,link.startD,0)
     return
   }
   const support=(to.rail&&span(to.rail,this.x))||span(from,this.x)
   if(support){
     a.dir=support.id===from.id?-link.dir:link.dir
     this.attach(w,i,this.x,0,support)
   }else{
     this.launch(w,i,this.x,this.y,link.dir*min(w.speed(i),230*w.unit),45*w.unit,this.angle)
     this.skipRail=from.id
   }
 }
 private cross(w:World,i:number){
   const link=this.link!,a=w.actors[i],{to,from}=link,{half,scale}=metrics(w,i)
   if(scale!==link.scale){this.checkLink(w,i);return}
   const f=min(1,this.age/this.duration),arc=sin(f*PI)
   const goal=edgePose(w,i,to.rail,to.d),end=center(goal,half)
   const across=from&&to.rail
   // Stay low when bridging a seam. Roll the head around an inset centre
   // on wall turns so the eyes stay clear of the screen cut.
   const t=across?f:f*f*(3-2*f)
   this.angle=this.startAngle+shortest(goal.angle-this.startAngle)*t
   this.x=this.initial.x+(end.x-this.initial.x)*t
   this.y=this.initial.y+(end.y-this.initial.y)*t
   if(across){
     // Lift early on the way up, slide off the lip later on the way down.
     // Keep x monotone and taper both tilt and stretch to zero at contact.
     const rise=from.y-across.y
     const slope=clamp(rise/(half*scale*.8),-1,1)
     this.angle-=to.dir*slope*.16*arc
     this.strain=arc*(-.105+.075*max(0,slope))
     this.y-=abs(rise)*f*(1-f)+scale*(half*this.strain+12*arc)
   }else{
     this.x+=(this.x<w.w/2?1:-1)*arc*scale*45
     this.y-=arc*scale*32
   }
   if(f>=.5)a.dir=to.dir
   if(f<1)return
   this.link=undefined;this.strain=this.age=this.leaving=this.visits=0
   this.rail=to.rail;this.mode=to.rail?'ledge':'edge'
   a.d=to.d;a.next=max(a.next,2)
 }
 private walk(w:World,i:number){
   const support=this.rail!,a=w.actors[i],u=w.unit,{scale,half,image}=metrics(w,i)
   const chase=w.hats.chase
   const v=chase?chase.speed(w,i):w.pair.speed(w,i),margin=170*scale
   if(!this.fits(w,i,support)||chase&&!w.sharedRail||w.cfg.rest&&w.life.quiet>=w.cfg.restSeconds){this.leave(w,i);return}
   if(this.mode==='snap')return
   a.turn=max(0,a.turn-step)
   if(w.events.duet.hold[i]||w.stack.hovering(w,w.drag)||w.jealousy.actor===i||
     w.hats.carrying&&(w.hats.hand?.owner===i||w.hats.target(w)===i))return
   const left=max(support.l,margin),right=min(support.r,w.w-margin)
   if(a.d<left-2*u||a.d>right+2*u){this.leave(w,i);return}
   const tilt=this.momentum.lean+.09*this.coast/(310*u)
   this.railTilt+=(tilt-this.railTilt)*.38
   if(abs(this.railTilt)<.0001)this.railTilt=0
   const slide=this.coast*step
   this.coast=abs(this.coast)>u?this.coast*.84:0
   const next=a.d+a.dir*v*step+slide
   if(this.leaving!==a.dir)this.leaving=0
   const end=a.dir>0?support.r-next:next-support.l
   if(!this.leaving&&v>0&&end<=margin){
     if(this.canRoute(w,i)){
       const to=fromTop(w,support,a.dir,scale,image<2)
       if(to){this.startLink(w,i,to);return}
     }
     if(chase||w.stack.base===i||w.random()<turnChance(++this.visits)){this.coast=0;w.reverse(i)}
     else this.leaving=a.dir
   }
   if(next<left||next>right){
     this.coast=0
     if(this.leaving){this.leave(w,i);return}
   }
   a.phase+=step*(i?13.45:12.63)*min(1.6,v/(u*140))
   a.d=clamp(a.d+a.dir*v*step+slide,left,right)
   this.x=a.d;this.y=support.y-half*scale
 }
 private attach(w:World,i:number,d:number,impact:number,rail:Ledge|null=null){
   if(!rail)this.endVolley()
   this.resetWindowMotion()
   this.rail=rail;this.visits=this.leaving=0
   const a=w.actors[i]
   a.d=d;a.turn=0
   this.initial={x:this.x,y:this.y}
   this.mode='snap';this.age=0;this.startAngle=this.angle;this.impact=impact
   this.vx=this.vy=this.spin=0
   this.duration=.16+.12*abs(shortest(edgePose(w,i).angle-this.angle))/PI
 }
 tick(w:World,i:number){
   const dt=step,u=w.unit
   if(this.bonk>0)this.bonk=max(0,this.bonk-dt)
   this.age+=dt
   if(this.mode==='link'){this.cross(w,i);return}
   if(this.rail){
     this.walk(w,i)
     if(this.mode!=='snap')return
   }
   if(this.mode==='held'){
     // A damped pendulum with a small, continuous idle swing.
     const v=clamp((this.pin.x-this.priorX)/dt/u,-2600,2600)
     const gain=w.cfg.swing/100
     const idle=gain*(.074*sin(4.6*this.age+i)+.038*sin(8*this.age))
     this.spin+=gain*(v-this.handV)*.005
     this.handV=v;this.priorX=this.pin.x
     this.spin+=((idle-this.angle)*88-8*this.spin)*dt
     this.angle+=this.spin*dt
     this.move(w,i,this.pin)
     return
   }
   if(this.mode==='snap'){
     const goal=edgePose(w,i),p=center(goal,metrics(w,i).half)
     const t=ease(this.age/this.duration)
     this.angle=this.startAngle+shortest(goal.angle-this.startAngle)*t
     this.x=this.initial.x+(p.x-this.initial.x)*t
     this.y=this.initial.y+(p.y-this.initial.y)*t
     if(this.age>=this.duration){this.mode=this.rail?'ledge':'edge';this.strain=0}
     return
   }
   if(this.mode!=='air')return
   const {scale,half}=metrics(w,i)
   // Hold the contact for three ticks. At 30 fps at least one compressed
   // frame is visible before the rebound starts.
   if(this.impact>0){
     this.impact=this.impact<=dt+1e-8?0:this.impact-dt
     this.strain=-min(.235,.1+abs(this.vy)/u*.00018)*sin(PI*this.impact/(4*dt))
     this.y=w.h-hypot(half*scale*(1+this.strain)*cos(this.angle),275*scale*(1-.55*this.strain)*sin(this.angle))
     return
   }
   const g=gravity(w),oldX=this.x
   const previousBottom=this.y+hypot(half*scale*(1+this.strain)*cos(this.angle),275*scale*(1-.55*this.strain)*sin(this.angle))
   this.x+=this.vx*dt;this.y+=(this.vy+.5*g*dt)*dt
   this.vy+=g*dt
   if(this.bounces||abs(this.spin)<1.3)this.spin+=(shortest(-this.angle)*62-10*this.spin)*dt
   else this.spin*=.995
   this.angle+=this.spin*dt
   this.strain=.045*min(1,abs(this.vy)/u/1500)
   const a=abs(sin(this.angle)),b=abs(cos(this.angle))
   const height=half*scale*(1+this.strain),width=275*scale*(1-.55*this.strain)
   const rx=hypot(height*a,width*b),ry=hypot(height*b,width*a)
   const bottom=w.h-ry
   if(w.ledges.length&&this.catchWindow(w,i,oldX,previousBottom,ry))return
   if(this.y>=bottom&&this.vy>0){
     this.endVolley()
     this.y=bottom;this.x=clamp(this.x,rx,w.w-rx)
     const rebound=this.vy*w.cfg.bounce/100
     if(w.events.duet.base!==i&&this.bounces<2&&rebound>235*u){
       this.bounces++;this.vy=-rebound;this.vx*=.63;this.spin*=.43;this.impact=3*dt
     }else this.attach(w,i,this.x,.14)
     return
   }
   const side=this.x<=rx&&this.vx<0||this.x>=w.w-rx&&this.vx>0
   const top=this.y<=ry&&this.vy<0
   if(this.volley&&(side||top)){
     // Reflect only the inward component. A corner can touch both walls.
     if(side)this.vx*=-.4
     if(top){this.vy*=-this.topBounce;this.stroke=undefined}
     this.spin*=-.48
     this.hitTop=top;this.bonk=.2
     this.x=clamp(this.x,rx,w.w-rx);this.y=clamp(this.y,ry,bottom)
   }else if(side){
     this.x=this.vx<0?rx:w.w-rx;this.y=clamp(this.y,ry,bottom)
     this.attach(w,i,this.vx<0?2*w.w+w.h+this.y:w.w+w.h-this.y,.22)
   }else if(top){
     this.y=ry;this.x=clamp(this.x,rx,w.w-rx)
     this.attach(w,i,2*w.w+w.h-this.x,.21)
   }else{
     this.x=clamp(this.x,rx,w.w-rx);this.y=clamp(this.y,ry,bottom)
   }
 }
}
