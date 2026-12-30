import type {World} from './sim.ts'
import {gravity,metrics} from './motion.ts'
import {clamp,step,wrap} from './geometry.ts'

const {max,sin,PI,sqrt}=Math
export type Drop='一起落下'|'慢半拍'|'空中对撞'|'落成一摞'
export function dropStyle(roll:number):Drop{
 return roll<.5?'一起落下':roll<.8?'慢半拍':roll<.94?'空中对撞':'落成一摞'
}
export function partyDrop(roll:number):Drop{
 return roll<.25?'一起落下':roll<.50?'慢半拍':roll<.75?'空中对撞':'落成一摞'
}
// Transient controls belong to one joint action, never to a pet's settings.
export class Duet{
 hold=[false,false]
 lean=[0,0]
 stretch=[0,0]
 boost=[1,1]
 base=-1
 label=''
 reset(){
   this.hold.fill(false);this.lean.fill(0);this.stretch.fill(0);this.boost.fill(1)
   this.base=-1;this.label=''
 }
 march(w:World,duration:number,pause:boolean,turn:boolean,sprint:boolean){
   w.life.sync=duration;w.life.last='同步蠕动'
   const [a,b]=w.actors
   b.dir=a.dir;b.phase=a.phase
   let turned=false,leader=-1
   this.label='齐步走'
   return (w:World,age:number)=>{
     if(!w.life.sync||w.actors.some((a,i)=>a.body.mode!=='edge'||!w.speed(i))||a.dir!==b.dir)return '中断' as const
     const left=w.life.sync=max(0,duration-age)
     if(!left)return '完成' as const
     const t=(age-duration*.25)/.72
     const stopped=pause&&t>=0&&t<1
     this.hold.fill(stopped)
     this.lean.fill(stopped?.20*a.dir*sin(PI*t):0)
     if(turn&&!turned&&age>=duration*.55){
       turned=true;w.reverse(0);w.reverse(1)
     }
     this.label=stopped?'一起发呆':turned&&a.turn?'一起掉头':'齐步走'
     if(sprint&&left<.85){
       if(leader<0)leader=Number(a.dir*(wrap(b.d-a.d+w.length/2,w.length)-w.length/2)>0)
       this.boost[leader]=1+1.8*sin(PI*left/.85)
       this.label=w.actors[leader].name+' 偷跑'
     }
   }
 }
 drop(w:World,style:Drop,first:number){
   const second=1-first
   const launch=(i:number)=>{w.life.fall(w,i);w.life.last='双双掉落'}
   this.label=style
   launch(first)
   if(style==='慢半拍')this.hold[second]=true
   else launch(second)
   if(style==='空中对撞'||style==='落成一摞'){
     const a=w.actors[first].body,b=w.actors[second].body,g=gravity(w)
     const mid=(a.x+b.x)/2
     if(style==='空中对撞'){
       const time=sqrt(2*w.h/g)*.67
       a.vx=(mid-a.x)/time;b.vx=(mid-b.x)/time
     }else{
       // The first takes the fast lane. The other aims at its head. A real
       // swept contact must still happen before the stack takes ownership.
       this.base=first;this.hold[first]=true
       const m=metrics(w,first),floor=w.h-m.scale*m.half
       const t=sqrt(2*max(100*w.unit,floor-w.stack.gap(w,second)-b.y)/g)
       const land=.64*t
       a.vx=(mid-a.x)/land;a.vy=(floor-a.y)/land-g*land*.5
       b.vx=(mid-b.x)/t;b.vy=0
       for(const [body,time] of [[a,land],[b,t]] as const){
         body.spin=-body.angle*.005/(step*.995*(1-.995**(time/step)))
       }
     }
   }
   return (w:World,age:number)=>{
     if(style==='慢半拍'&&this.hold[second]){
       this.lean[second]=-.21*w.actors[second].dir*sin(PI*clamp(age/.5,0,1))
       if(age+1e-8>=.5){
         this.hold[second]=false;this.lean[second]=0;launch(second)
       }
     }
     if(w.actors.every(a=>a.body.mode==='edge'))return '完成' as const
   }
 }
 recoil(i:number){
   this.label='蓄力回弹';this.hold[i]=true
   return (w:World,age:number)=>{
       if(!w.cfg.collisions||!['edge','ledge'].includes(w.actors[i].body.mode))return '中断' as const
     this.hold[i]=age<.38
     this.stretch[i]=age<.15?sin(PI*age/.15):age<.38?-.55*sin(PI*(age-.15)/.23):0
     if(age>=.38)this.label='大回旋'
       if(age>=.38&&['edge','ledge'].includes(w.actors[1-i].body.mode))return '完成' as const
   }
 }
}
