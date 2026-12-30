import type {World} from './sim.ts'
import type {WindowCue} from './motion.ts'
export type Take={id:string,role:number,tone:string,hot:boolean,family:string,triple:boolean,members?:string[]}
export const modes=['静音','仅互动','陪伴','热闹']
export const voiceNames=['02','Femme','合声']
export class Selector{
 random=Math.random
 private last=new Map<number,Take>()
 private bags=new Map<string,string[]>()
 private duetRounds=new Map<boolean,Take[]>()
 rows:Take[]
 readonly runs:Take[][]
 readonly disabledRuns=new Set<string>()
 private seconds=0
 private lastRun=-Infinity
 private playedAt=new Map<string,number>()
 private blockedSingles=new Map<string,number>()
 constructor(rows:Take[]){
   this.rows=rows
   this.runs=[0,1].map(role=>rows.filter(t=>t.role===role&&t.triple&&t.members?.length))
 }
 // Count active wall-clock time, independent of the animation speed.
 advance(dt:number){this.seconds+=dt}
 windowTake(role:number,cue:WindowCue,memory:boolean){
   if(role===2||cue==='side')return this.pick(role,true,memory)
   const tones={drop:['疑问','委屈'],first:['自然','疑问'],again:['开心','调皮'],streak:['呼喊','开心']}[cue]
   const choices=this.rows.filter(t=>t.role===role&&!t.triple&&tones.includes(t.tone)&&
     (cue!=='streak'||t.hot)&&(cue!=='first'||!t.hot))
   const ready=choices.filter(t=>(this.blockedSingles.get(t.id)??0)<=this.seconds)
   if(!ready.length)return this.pick(role,cue==='streak',memory)
   const prev=this.last.get(role)
   const pool=ready.filter(t=>t.id!==prev?.id)
   const ids=(pool.length?pool:ready).map(t=>t.id)
   const id=this.draw('window/'+role+'/'+cue,ids,[])
   const take=ready.find(t=>t.id===id)!
   this.last.set(role,take)
   return take
 }
 expressive(role:number,tone:string){
   const clips=this.rows.filter(t=>t.role===role&&t.tone===tone&&!t.triple)
   if(!clips.length)return this.pick(role,false,false)
   const id=this.draw('hat/'+role+'/'+tone,clips.map(t=>t.id),[this.last.get(role)?.id||''])
   const take=clips.find(t=>t.id===id)!
   this.last.set(role,take)
   return take
 }
 played(t:Take){
   this.playedAt.set(t.id,this.seconds)
   if(!t.triple)return
   this.lastRun=this.seconds
   for(const id of t.members||[])this.blockedSingles.set(id,this.seconds+20)
 }
 private pickRun(role:number){
   const runs=this.runs[role]
   if(!runs?.length||this.seconds-this.lastRun<20)return
   const ready=runs.filter(t=>!this.disabledRuns.has(t.id)
     &&this.seconds-(this.playedAt.get(t.id)??-Infinity)>=60
     &&t.members!.every(id=>this.seconds-(this.playedAt.get(id)??-Infinity)>=20))
   if(!ready.length)return
   const id=this.draw('runs/'+role,ready.map(t=>t.id),[])
   return ready.find(t=>t.id===id)
 }
 private draw(key:string,all:string[],avoid:string[]){
   const bag=this.bags.get(key)?.filter(id=>all.includes(id))||[]
   if(!bag.length)bag.push(...all)
   this.bags.set(key,bag)
   const preferred=bag.filter(x=>!avoid.includes(x))
   const pool=preferred.length?preferred:bag
   return bag.splice(bag.indexOf(pool[Math.floor(this.random()*pool.length)]),1)[0]
 }
 // Plan a whole round so the last two draws don't get stuck sharing a voice.
 private duetRound(pool:Take[],prev:Take|undefined){
   const shuffled=pool.slice()
   for(let n=shuffled.length-1;n>0;n--){
     const j=Math.floor(this.random()*(n+1))
     const tmp=shuffled[n];shuffled[n]=shuffled[j];shuffled[j]=tmp
   }
   const overlap=(t:Take,last?:Take)=>t.id===last?.id?3:t.members?.filter(id=>last?.members?.includes(id)).length||0
   const order:Take[]=[]
   // Only a strict majority in a custom bank needs adjacent repeats.
   const counts=new Map<string,number>()
   for(const t of pool)for(const id of t.members||[])counts.set(id,(counts.get(id)||0)+1)
   const dominant=new Set([...counts].filter(([,n])=>n*2>pool.length).map(([id])=>id))
   // Custom banks may have no perfect ordering. Bound the search in that case.
   let budget=256
   function arrange(left:Take[],last?:Take):boolean{
     if(!left.length)return true
     if(--budget<0)return false
     const before=order.at(-2)??prev
     // If a voice needs every other slot in the remaining sequence, start with it.
     const remaining=new Map<string,number>()
     for(const t of left)for(const id of t.members||[]){
       if(!dominant.has(id))remaining.set(id,(remaining.get(id)||0)+1)
     }
     const required=[...remaining].filter(([,n])=>n*2>left.length).map(([id])=>id)
     for(const t of left.slice().sort((a,b)=>overlap(a,last)-overlap(b,last))){
       if(t.id===last?.id||!required.every(id=>t.members?.includes(id)))continue
       if(t.members?.some(id=>last?.members?.includes(id)&&
          (!order.length||!dominant.has(id)||before?.members?.includes(id))))continue
       order.push(t)
       if(arrange(left.filter(v=>v!==t),t))return true
       order.pop()
       if(budget<0)break
     }
     return false
   }
   if(arrange(shuffled,prev))return order
   // Fall back to the least overlap available without skipping a recording.
   while(shuffled.length){
     const last=order.at(-1)??prev
     const best=shuffled.reduce((a,b)=>overlap(a,last)<=overlap(b,last)?a:b)
     order.push(best)
     shuffled.splice(shuffled.indexOf(best),1)
   }
   return order
 }
 pick(role:number,hot:boolean,memory=true,triple=false){
   if(triple)return this.pickRun(role)
   const singles=this.rows.filter(c=>c.role===role&&!c.triple)
   const fresh=singles.filter(c=>(this.blockedSingles.get(c.id)??0)<=this.seconds)
   const candidates=fresh.length?fresh:singles
   const wanted=candidates.filter(c=>c.hot===hot)
   const rows=wanted.length?wanted:candidates
   if(!rows.length)return
   const prev=this.last.get(role)
   if(role===2&&memory){
     const intensity=rows[0].hot
     let round=this.duetRounds.get(intensity)
     if(!round?.length){
       round=this.duetRound(rows,prev)
       this.duetRounds.set(intensity,round)
     }
     const take=round.shift()!
     this.last.set(role,take)
     return take
   }
   if(role===2)this.duetRounds.clear()
   const key=[role,rows[0].hot,triple].join('/')
   // One turn per tone, then rotate the recordings within that tone.
   const tones=[...new Set(rows.map(c=>c.tone))]
   const tone=this.draw(key,tones,memory&&prev?[prev.tone]:[])
   const pool=rows.filter(c=>c.tone===tone)
   const avoid=pool.filter(c=>c.id===prev?.id||memory&&c.family&&c.family===prev?.family)
   const id=this.draw(key+'/'+tone,pool.map(c=>c.id),avoid.length<pool.length?avoid.map(c=>c.id):[prev?.id||''])
   const take=pool.find(c=>c.id===id)!
   this.last.set(role,take)
   return take
 }
}

type Line={role:0|1,gap:number,hot:boolean,triple?:boolean}
export class VoiceClock{
 elapsed=0
 quiet=Infinity
 next=0
 lastSolo=-1
 streak=0
 random=Math.random
 private queue:Line[]=[]
 private intro=0
 private pause=0
 cue:Line|null=null
 get waiting(){return this.queue.length}
 reset(w:World){
   this.elapsed=0;this.next=w.cfg.quietSeconds;this.quiet=Infinity
   this.intro=1.2;this.pause=0;this.queue=[];this.cue=null
   this.streak=0;this.lastSolo=-1
 }
 interrupt(){
   this.queue=[];this.intro=2.5;this.quiet=0;this.pause=0;this.cue=null
 }
 probability(w:World){
   const over=this.elapsed+1e-8-w.cfg.quietSeconds
   return over<0?0:Math.min(50,10+10*Math.floor(over/15))
 }
 private phrase(w:World,can:(i:number)=>boolean){
   const lively=w.cfg.voiceMode===3
   const i=(!can(0)?1:!can(1)?0:this.streak>=2?1-this.lastSolo:this.random()<.5?0:1) as 0|1
   const other=i===0?1:0
   const add=(role:0|1,gap:number,hot=false,triple=false)=>this.queue.push({role,gap,hot,triple})
   const roll=this.random()
   if(!lively){
     add(i,0)
     if(can(other)&&roll<.26)add(other,.42+this.random()*.5)
     return
   }
   // A round is either a solo, a reply, a quick exchange, a native triple or a rest.
   if(roll>=.95){this.intro=4+this.random()*3;return}
   if(roll>=.85){add(i,0,false,true);return}
   if(roll<.25||!can(other)){add(i,0);return}
   if(roll<.65){add(i,0);add(other,.18+this.random()*.35);return}
   add(i,0,true);add(other,.055,true);add(i,.08,true)
   if(this.random()<.5)add(other,.1,true)
 }
 advance(w:World,dt:number,busy=false){
   this.cue=null
   const {plan,passing}=w.pair
   if(w.cfg.voiceMode<2||!w.cfg.voiceVolume)return -1
   this.quiet+=dt
   if(w.life.resting||passing||plan){
     this.queue=[];return -1
   }
   // Eligibility is per pet. The queue only holds replies from a two-pet exchange.
   const can=(i:number)=>w.visible(i)&&i!==w.drag&&i!==w.pending&&!w.actors[i].frozen&&
     (w.actors[i].body.mode==='edge'||w.actors[i].body.mode==='ledge')&&!w.life.pets[i].kind&&w.speed(i)>0
   const first=can(0),second=can(1)
   if(this.queue.length&&(!first||!second)){
     this.queue=[];this.pause=0;this.intro=1.2
   }
   if(busy||(!first&&!second))return -1
   if(!this.queue.length){
     this.elapsed+=dt
     if(w.cfg.voiceMode===3){
       this.intro-=dt
       if(this.intro>0)return -1
     }else{
       if(this.elapsed+1e-8<this.next||this.quiet<10)return -1
       this.next=this.elapsed+5
       if(this.random()*100>=this.probability(w))return -1
     }
     this.phrase(w,can);this.pause=0;this.elapsed=0;this.next=w.cfg.quietSeconds
     if(!this.queue.length)return -1
   }
   if((this.pause-=dt)>0)return -1
   const line=this.queue.shift()!
   this.pause=this.queue[0]?.gap||0
   if(!this.queue.length)this.intro=.6+this.random()*1.6
   const i=line.role
   if(!can(i)){this.queue=[];return -1}
   this.streak=i===this.lastSolo?this.streak+1:1;this.lastSolo=i
   this.cue=line;this.quiet=0
   return i
 }
}
