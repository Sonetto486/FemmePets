import {Duet,dropStyle,partyDrop,type Drop} from './duet.ts'
import {HatChase} from './hatChase.ts'
import type {HatPose} from './hats.ts'
import type {World} from './sim.ts'
import {edge} from './geometry.ts'

import {intervals} from './behavior.ts'
export {intervals}
export const ambient=['双双掉落','同步蠕动'] as const
export const hatNames=['交换帽子','抢帽追逐'] as const
type Ambient=typeof ambient[number]
type Rare='以小博大'|Ambient|typeof hatNames[number]
type Reaction='自然叠罗汉'|'叠罗汉演练'|'吃醋'|'手动叠罗汉'|'跳上头顶'
type Run={
 name:Rare|Reaction
 source:'自然'|'演练'|'互动'
 timeout:number
 update:(w:World,age:number)=>'完成'|'中断'|void
 stop?:(w:World)=>void
}
const {min,max}=Math

// The wait uses awake wall time. Animation lifetimes use fixed simulation steps.
// A run owns the joint action, never the bodies: cancellation keeps their momentum.
export class EventDirector{
 current:Run|null=null
 history:string[]=[]
 private started=0
 private seed:number
 private roll=0
 private elapsed=0
 private last:Ambient|null=null
 private repeats=0
 // Collision rolls never consume the movement or scheduled-event RNG.
 duet=new Duet()
 private variation:number
 private random(){
   this.variation=(Math.imul(this.variation,1664525)+1013904223)>>>0
   return this.variation/4294967296
 }
 private hatSeed:number
 hatCooldown=0
 manualCooldown=0
 get timedRun(){
   const r=this.current
   return r?.source==='自然'&&(r.name==='双双掉落'||r.name==='同步蠕动')
 }
 syncProfile(w:World){
   const p=w.behavior
   // Never carry minutes of cooldown into a faster profile or lengthen a running timer.
   if(!p.manualDelay)this.hatCooldown=max(this.hatCooldown,this.manualCooldown)
   this.hatCooldown=min(p.hatMax,this.hatCooldown)
   this.manualCooldown=min(p.manualDelay,this.manualCooldown)
   if(!w.cfg.special&&this.timedRun)this.finish(w,'关闭')
 }
 forceManualHat=false
 get hatRunning(){return this.current?.name==='交换帽子'||this.current?.name==='抢帽追逐'}
 private hatRandom(){
   this.hatSeed=(Math.imul(this.hatSeed,1664525)+1013904223)>>>0
   return this.hatSeed/4294967296
 }
 constructor(seed:number){
   this.variation=Math.imul(seed^0xc03428b7,0x85ebca6b)>>>0
   this.hatSeed=Math.imul(seed^0x4c32ae31,0x85ebca6b)>>>0
   this.seed=seed^0x27d4eb2f
   this.schedule()
 }
 private schedule(){
   this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
   this.roll=this.seed/4294967296
   this.elapsed=0
 }
 interval(w:World){
   const {min,max,partyMin,partyMax}=intervals[w.cfg.specialFrequency]
   if(w.cfg.party)return partyMin+(partyMax-partyMin)*this.roll
   return 60*(min+(max-min)*this.roll)
 }
 remaining(w:World){return max(0,this.interval(w)-this.elapsed)}
 enabled(w:World){return w.dual&&w.cfg.autonomy&&w.cfg.special}
 clock(w:World,seconds:number){
   if(w.life.resting||!w.dual)return
   this.hatCooldown=max(0,this.hatCooldown-seconds)
   this.manualCooldown=max(0,this.manualCooldown-seconds)
   if(this.enabled(w)&&(!this.current||this.hatRunning))this.elapsed+=seconds
 }
 skip(w:World){this.elapsed=max(this.elapsed,this.interval(w))}
 private record(run:Run,status:string){
   this.history.unshift(run.source+' · '+run.name+'  '+status)
   this.history.length=min(6,this.history.length)
 }
 finish(w:World,status='中断'){
   const run=this.current
   if(!run)return
   this.current=null
   run.stop?.(w)
   this.record(run,status)
 }
 tick(w:World){
   const run=this.current
   if(!run)return
   const age=w.time-this.started
   if(!w.cfg.autonomy||this.timedRun&&!w.cfg.special)return this.finish(w,'关闭')
   if(run.name==='抢帽追逐'){
     const ch=w.hats.chase
     if(ch&&w.cfg.collisions&&w.speed(0)&&w.speed(1)&&ch.waiting(w)){
       this.started=w.time
       return
     }
   }else if(w.stack.top<0&&(w.pending>=0||w.drag>=0&&run.source!=='互动'))return this.finish(w,'鼠标接管')
   if(w.life.resting||w.actors.some(a=>a.frozen))return this.finish(w)
   if(age>=run.timeout)return this.finish(w,'超时')
   const result=run.update(w,age)
   if(result)this.finish(w,result)
 }
 private start(w:World,run:Run){
   this.current=run;this.started=w.time
   this.record(run,'开始')
 }
 // Player reactions do not consume, reset or wait for the natural event timer.
 react(w:World,run:Omit<Run,'source'|'name'>&{name:Reaction}){
   if(!w.dual||!w.cfg.autonomy||w.life.resting||w.pending>=0||w.actors.some(a=>a.frozen))return false
   if(this.current){
     if(this.current.name!=='吃醋'||run.name!=='跳上头顶')return false
     this.finish(w,'接续')
   }
   this.start(w,{...run,source:run.name==='自然叠罗汉'?'自然':run.name==='叠罗汉演练'?'演练':'互动'})
   return true
 }
 waiting(w:World){
   if(!w.dual)return '双人彩蛋暂停中'
   if(!w.cfg.autonomy)return '自主行为已关闭'
   if(!w.cfg.special)return '自动彩蛋已关闭'
   if(w.life.resting)return '休息中，计时暂停'
   if(w.pending>=0||w.drag>=0)return '等待鼠标松开'
   if(w.actors.some((a,i)=>a.frozen||!w.speed(i)))return '等待两只恢复移动'
   if(w.hats.active)return '等待帽子落回头上'
   if(w.pair.plan||w.pair.passing)return '等待相遇结束'
   if(w.actors.some((a,i)=>a.body.mode!=='edge'||w.life.pets[i].kind||a.turn>0))return '等待两只沿边爬行'
   const [a,b]=w.actors
   const x=edge(a.d,w.w,w.h),y=edge(b.d,w.w,w.h)
   if(x.i!==y.i)return '等待两只到达同一条边'
   const gap=Math.abs(a.d-b.d)
   if(gap<=w.unit*(240+1.3*(w.cfg.size0+w.cfg.size1)))return '等待两只拉开距离'
   if(x.i===2&&w.cfg.fallChance>0){
     // Both faces should clear the corner pivot before detaching from the ceiling.
     const margin=2*w.unit*max(w.cfg.size0,w.cfg.size1)
     if(min(x.x,y.x,w.w-x.x,w.w-y.x)<margin)return '等待两只离开墙角'
     return ''
   }
   if(a.dir===b.dir)return ''
   return w.cfg.fallChance?'等待同向或一起倒挂':'等待同向移动'
 }
 candidate(w:World):Ambient|null{
   if(this.current||this.waiting(w))return null
   const [a,b]=w.actors
   const top=w.cfg.fallChance>0&&edge(a.d,w.w,w.h).i===2
   const same=a.dir===b.dir
   // Give the less recent event first refusal, then accept the next safe opportunity.
   const prefer=w.cfg.fallChance>0&&!!this.last&&this.elapsed-this.interval(w)<(w.cfg.party?5:45)*min(3,this.repeats)
   if(top&&(!prefer||this.last!=='双双掉落'))return '双双掉落'
   if(same&&(!prefer||this.last!=='同步蠕动'))return '同步蠕动'
   return null
 }
 trySchedule(w:World){
   if(this.current||this.remaining(w)>0)return false
   const name=this.candidate(w)
   if(!name)return false
   this.consume(name)
   this.play(w,name,'自然')
   return true
 }
 private consume(name:Ambient){
   this.repeats=this.last===name?this.repeats+1:1
   this.last=name
   this.schedule()
 }
 // Decorate an actual collision only. Do not reroll a pass, a turn or the
 // double-launch odds, and leave the timer intact on ineligible contacts.
 hatContact(w:World,who:number,source:Run['source']){
   if(!w.dual||source==='互动'&&who>=0&&!this.forceManualHat)return
   if(this.current||!w.cfg.autonomy||!w.cfg.collisions||w.pending>=0||
     w.life.resting||w.hats.chase||w.actors.some((a,i)=>a.frozen||!w.speed(i)))return
   if(w.drag>=0&&(source!=='互动'||w.drag!==who))return
   const name=who<0?'交换帽子':'抢帽追逐'
   if(who<0){
     if(!w.cfg.hat0||!w.cfg.hat1)return
     const flying=w.hats.flights.every(f=>f?.started===w.time)
     if(!flying&&(w.hats.active||!w.actors.every(a=>a.body.mode==='air')))return
   }else if(w.hats.active||!(who?w.cfg.hat0:w.cfg.hat1))return
   if(source==='互动'&&this.forceManualHat)this.forceManualHat=false
   else if(source!=='演练'){
     const p=w.behavior,manual=source==='互动'&&p.manualDelay>0
     const chance=manual?p.manualSwap:who<0?p.swap:p.steal
     if((manual?this.manualCooldown:this.hatCooldown)>0||this.hatRandom()>=chance)return
     if(manual)this.manualCooldown=p.manualDelay
     else this.hatCooldown=p.hatMin+(p.hatMax-p.hatMin)*this.hatRandom()
   }
   w.life.last=name
   if(who<0){
     if(!w.hats.active)w.hats.launch(w)
     w.hats.exchange(w)
     this.start(w,{name,source,timeout:5,update(w){
       if(!w.cfg.hat0||!w.cfg.hat1)return '中断'
       if(!w.hats.active)return '完成'
     }})
   }else this.startChase(w,who,source)
 }
 giveHat(w:World,who:number,from:HatPose){
   w.life.last='抢帽追逐'
   this.startChase(w,who,'互动',from)
 }
 private startChase(w:World,who:number,source:Run['source'],from?:HatPose){
     const chase=w.hats.chase=new HatChase(w,who,from)
     this.start(w,{name:'抢帽追逐',source,timeout:14,
       update(w,age){
         if(chase.done(w))return '完成'
         if(w.hats.chase!==chase)return '中断'
         if(age>=11)chase.recall(w)
         return chase.tick(w)
       },
       stop(w){
         if(chase.done(w)){
           // Break away after recovery. A fast pursuer must not immediately
           // score a third hit against a slow thief at a rounded corner.
           if(w.actors[0].dir===w.actors[1].dir)w.reverse(chase.owner)
           w.pair.detach(w)
         }else if(w.hats.chase===chase)chase.recall(w)
       }
     })
 }
 upset(w:World,who:number,demo:boolean){
   if(who<0||this.current||!w.cfg.autonomy||w.hats.active||!w.cfg.collisions)return false
   const {size0,size1}=w.cfg
   if(!demo&&((who?size0:size1)<=2*(who?size1:size0)||this.random()>=w.behavior.upset))return false
   w.life.last='以小博大'
   this.start(w,{name:'以小博大',source:demo?'演练':'自然',timeout:12,
     update:this.duet.recoil(who),stop:w=>w.events.duet.reset()})
   return true
 }
 play(w:World,name:Ambient,source:'演练'|'自然',drop?:Drop){
   this.finish(w)
   const demo=source==='演练'
   if(name==='同步蠕动'){
     const duration=demo?6:4+6*this.random()
     const update=this.duet.march(w,duration,demo||this.random()<.55,demo||this.random()<.45,demo||this.random()<.5)
     this.start(w,{name,source,timeout:11,update,
       stop(w){w.life.sync=0;w.events.duet.reset()}
     })
   }else{
     let style=drop??(demo?'一起落下':(w.cfg.party?partyDrop:dropStyle)(this.random()))
     if(!w.cfg.collisions&&(style==='空中对撞'||style==='落成一摞'))style='一起落下'
     this.start(w,{name,source,timeout:12,
       update:this.duet.drop(w,style,demo?0:Number(this.random()<.5)),
       stop:w=>w.events.duet.reset()
     })
   }
 }
}
