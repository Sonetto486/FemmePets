import type {World} from './sim.ts'
import type {PointerHistory,WindowCue} from './motion.ts'
import {circle} from './encounter.ts'
import {Selector,VoiceClock,voiceNames,type Take} from './playlist.ts'
export {VoiceClock} from './playlist.ts'
declare const __BANK__:Take[]
declare const __PREVIEW__:boolean

function bytes(id:string):Promise<ArrayBuffer>{
 return new Promise((resolve,reject)=>{
   const script=document.createElement('script')
   script.src='./voices/'+id+'.js'
   script.onload=()=>{
     script.remove()
     try{
       const raw=atob(script.dataset.wav!)
       const arr=new Uint8Array(raw.length)
       for(let n=0;n<arr.length;n++)arr[n]=raw.charCodeAt(n)
       resolve(arr.buffer)
     }catch(err){reject(err)}
   }
   script.onerror=()=>{script.remove();reject(Error(id))}
   document.head.append(script)
 })
}
type Playing={take:Take,reason:string,priority:number,started:number,source?:AudioBufferSourceNode,
 gain?:GainNode,pan?:StereoPannerNode,position:number}
export class VoicePlayer{
 clock=new VoiceClock()
 selector:Selector
 preview:boolean
 constructor(rows:Take[]=__BANK__,preview=__PREVIEW__){
   this.selector=new Selector(rows);this.preview=preview
 }
 audio:Playing|null=null
 message=''
 log:string[]=[]
 private context?:AudioContext
 private parked=false
 private liveSources=0
 private cache=new Map<string,Promise<AudioBuffer>>()
 private manual=[false,false]
 private reacted=[false,false]
 private high=[false,false]
 private lastHit:World['pair']['hit']=null
 private lastCall:World['life']['call']=null
 private reaction:World['life']['call']=null
 private waiting:{role:number,reason:string,tone?:string}|null=null
 private prepared:Take|null=null
 private pursuit:{chase:NonNullable<World['hats']['chase']>,opening:boolean,next:number,gap:number}|null=null
 private trace(text:string){
   this.log.unshift(new Date().toTimeString().slice(0,8)+'  '+text)
   this.log.length=Math.min(this.log.length,8)
 }
 get cached(){return this.cache.size}
 get progress(){
   const a=this.audio
   return a?.source?.buffer?Math.min(1,(this.context!.currentTime-a.started)/a.source.buffer.duration):0
 }
 unlock(w:World){
   if(w.cfg.restLock||!w.anyVisible||!w.cfg.voiceMode||!w.cfg.voiceVolume)return
   // Some hosts require a gesture. If creation fails on startup, the next
   // real pointer press retries it without blocking the wallpaper renderer.
   if(!this.context){
     try{this.context=new AudioContext({latencyHint:'interactive'})}
     catch{this.trace('音频初始化失败，按下时重试');return}
   }
   if(this.parked||this.context.state==='suspended')void this.context.resume().catch(()=>{})
   this.parked=false
 }
 // Start decoding during the press, before the hold timer or first movement.
 // The prepared clip is the actual selection, not an extra random draw.
 prepare(w:World,i:number,hat:boolean){
   this.prepared=null
   if(w.cfg.restLock||!w.visible(i)||!w.cfg.voiceMode||!w.cfg.voiceVolume)return
   this.unlock(w)
   if(hat||!this.context)return
   const last=this.audio
   if(last?.reason==='单击'&&last.take.role===i)return
   this.prepared=this.selector.pick(i,false,w.cfg.voiceMemory)??null
   if(this.prepared)void this.load(this.prepared).catch(()=>this.trace('提起预载失败，播放时重试'))
   // Prime one ordinary line per visible pet without growing the 12-clip cache.
   if(this.cache.size<=1)for(const role of [0,1]){
     if(!w.visible(role))continue
     const t=this.selector.rows.find(x=>x.role===role&&!x.triple&&!x.hot&&x.tone==='自然')
     if(t)void this.load(t).catch(()=>this.trace('预载失败 '+t.id))
   }
 }
 private async wake(ctx:AudioContext,a:Playing){
   // A delayed suspend/resume (or a blocked autoplay request) must not lose
   // the first press or play a stale line after a newer gesture.
   for(const ms of [300,700]){
     if(this.audio!==a||ctx.state==='running')break
     await new Promise<void>(resolve=>{
       const done=()=>{clearTimeout(timer);ctx.removeEventListener('statechange',check);resolve()}
       const check=()=>{if(ctx.state==='running')done()}
       const timer=setTimeout(done,ms)
       ctx.addEventListener('statechange',check)
       void ctx.resume().then(check,()=>{})
     })
   }
   return ctx.state==='running'
 }
 park(){
   const ctx=this.context
   if(!ctx||this.parked||this.audio)return
   this.parked=true
   this.suspendWhenQuiet()
 }
 private suspendWhenQuiet(){
   // Suspending the audio clock mid-fade leaves the tail queued for the next wake.
   if(this.parked&&!this.liveSources&&!this.audio)
     void this.context!.suspend().catch(()=>{this.parked=false})
 }
 private load(t:Take){
   let buf=this.cache.get(t.id)
   if(buf)this.cache.delete(t.id)
   else{
     buf=bytes(t.id).then(data=>this.context!.decodeAudioData(data))
     // A superseded load can fail after a new request for the same ID started.
     buf.catch(()=>{if(this.cache.get(t.id)===buf)this.cache.delete(t.id)})
   }
   this.cache.set(t.id,buf)
   if(this.cache.size>12)this.cache.delete(this.cache.keys().next().value!)
   return buf
 }
 reset(w:World){
   this.stop(w);this.clock.reset(w);this.log=[]
 }
 private silence(){
   const a=this.audio
   this.audio=null
   if(a&&!a.source)this.trace(a.reason+' · 加载中被打断')
   if(!a?.source)return
   const now=this.context!.currentTime
   a.gain!.gain.cancelScheduledValues(now)
   a.gain!.gain.setTargetAtTime(0,now,.003)
   a.source.stop(now+.016)
 }
 stop(w?:World){
   this.silence();this.prepared=null;this.pursuit=null;this.waiting=null;this.reaction=null;this.manual=[false,false];this.message=''
   if(w){this.clock.interrupt();this.lastHit=w.pair.hit;w.stack.ejected=-1}
 }
 volume(w:World){
   if(w.cfg.restLock||!w.anyVisible||!w.cfg.voiceVolume||!w.cfg.voiceMode){
     this.stop(w);this.cache.clear();this.park()
     return
   }
   if(this.audio?.gain)this.audio.gain.gain.setTargetAtTime(w.cfg.voiceVolume/100,this.context!.currentTime,.015)
 }
 // Keep a single quiet graph ready. Only explicit mute/rest/visibility
 // settings and host suspension park it, never elapsed time between gestures.
 syncOutput(w:World,backgrounded:boolean){
   this.volume(w)
   if(backgrounded){this.stop(w);this.park()}
   else this.unlock(w)
 }
 private position(w:World,i:number){
   return i===2?0:Math.max(-.68,Math.min(.68,(circle(w,i).x/w.w*2-1)*.68))
 }
 private async start(w:World,take:Take,reason:string,priority:number,retry=true){
   if(w.cfg.restLock)return
   this.silence()
   // Snapshot the contact before asynchronous decoding. The pets may already be flying apart.
   const impact=take.role===2&&priority===4?w.pair.hit:null
   const position=impact?Math.max(-1,Math.min(1,impact.x/w.w*2-1))*.24:this.position(w,take.role)
   const a:Playing=this.audio={take,reason,priority,position,started:0}
   this.message='加载 '+take.id
   try{
     this.unlock(w)
     const ctx=this.context
     if(!ctx){this.audio=null;this.message='音频未就绪，请再次点击';return}
     const buf=await this.load(take)
     if(this.audio!==a)return
     if(ctx.state!=='running'){
       const ready=await this.wake(ctx,a)
       if(this.audio!==a)return
       if(!ready){this.audio=null;this.message='音频未唤醒，请再次点击';this.trace(reason+' · 唤醒超时 '+ctx.state);return}
     }
     const src=a.source=ctx.createBufferSource(),gain=a.gain=ctx.createGain()
     src.buffer=buf
     const pan=a.pan=ctx.createStereoPanner()
     if(take.role===2){
       pan.channelCount=1
       pan.channelCountMode='explicit'
     }else a.position=this.position(w,take.role)
     pan.pan.value=a.position
     src.connect(pan).connect(gain)
     gain.gain.value=w.cfg.voiceVolume/100
     gain.connect(ctx.destination)
     src.onended=()=>{
       src.disconnect();gain.disconnect();a.pan?.disconnect()
       this.liveSources--
       if(this.audio===a){
         this.audio=null;this.message='上次 · '+take.id+' · '+reason
       }
       this.suspendWhenQuiet()
     }
     a.started=ctx.currentTime;src.start();this.liveSources++
     this.selector.played(take)
     const label=take.id+' · '+(take.triple?take.tone:(take.hot?'激动':'普通')+' / '+take.tone)
     this.message=label+' · '+reason
     this.trace(take.id+'  '+reason)
   }catch{
     if(this.audio!==a)return
     this.audio=null
     this.trace(reason+' · '+take.id+' 播放失败')
     const next=retry&&this.selector.rows.find(c=>c.role===take.role&&c.id!==take.id&&!c.triple)
     if(next)void this.start(w,next,reason+' · 替补',priority,false)
     else this.message=take.id+' 载入失败，已跳过'
   }
 }
 private request(w:World,i:number,hot:boolean,reason:string,priority:number,triple=false){
   if(!w.visible(i))return
   if(!w.cfg.voiceVolume||!w.cfg.voiceMode){this.message='当前静音';return}
   const last=this.audio
   const locked=i<2&&last?.take.role===i&&reason==='单击'&&last.reason==='单击'
   const press=reason==='单击'||reason==='提起'
   const ready=press&&this.prepared?.role===i?this.prepared:null
   if(press)this.prepared=null
   const t=locked?last.take:ready??this.selector.pick(i,hot,w.cfg.voiceMemory,triple)??this.selector.pick(i,hot,w.cfg.voiceMemory)
   if(t)void this.start(w,t,reason,priority)
   else this.trace(reason+' · 无可用语音')
 }
 play(w:World,i:number,hot=false){
   this.waiting=null;this.reaction=null;this.clock.interrupt();this.request(w,i,hot,'试听',5)
 }
 auditionRun(w:World,t:Take){
   if(!w.visible(t.role)||!t.triple||!w.cfg.voiceVolume||!w.cfg.voiceMode){this.message='当前静音';return}
   const playing=this.audio?.take.id===t.id
   this.stop(w)
   if(!playing)void this.start(w,t,'连声试听',5)
 }
 hatGift(w:World,owner:number){
   this.stop(w)
   if(w.cfg.restLock||!w.dual||!w.cfg.voiceVolume||!w.cfg.voiceMode)return
   const chase=w.hats.chase
   if(chase)this.pursuit={chase,opening:false,next:owner,gap:.18}
   this.exchange(w,owner)
 }
 private exchange(w:World,owner:number){
   const first=this.selector.expressive(owner,'委屈')
   this.waiting={role:1-owner,reason:'收到帽子',tone:'疑问'}
   if(first)void this.start(w,first,'帽子被拿走',2)
 }
 // Scope the dialogue to one chase. Never change the user's behaviour profile.
 private chaseLines(w:World,dt:number){
   const ch=w.hats.chase,event=w.events.current
   const active=ch&&!ch.returning&&w.dual&&w.cfg.collisions&&event?.name==='抢帽追逐'&&
     (event.source==='互动'||w.cfg.voiceMode>=2)
   if(this.pursuit&&(!active||ch!==this.pursuit.chase)){
     this.pursuit=null
     if(this.waiting?.tone)this.waiting=null
     if(this.audio&&['帽子被拿走','收到帽子','追帽子','带帽逃跑'].includes(this.audio.reason))this.silence()
   }
   if(!active)return false
   if(!this.pursuit||this.pursuit.chase!==ch){
     this.clock.interrupt()
     this.pursuit={chase:ch,opening:event.source!=='互动'&&w.time-ch.start<.5,next:ch.owner,gap:.18}
   }
   const cue=this.pursuit
   if(ch.paused||w.drag>=0||w.pending>=0){
     cue.opening=false
     cue.gap=.22
     return true
   }
   if(this.audio||this.waiting)return true
   if(cue.opening){
     cue.opening=false
     this.exchange(w,ch.owner)
   }else if(ch.roomForCall(w)&&(cue.gap-=dt)<=0){
     const owner=cue.next===ch.owner
     const take=this.selector.expressive(cue.next,owner?'呼喊':'调皮')
     if(take)void this.start(w,take,owner?'追帽子':'带帽逃跑',1)
     cue.next=1-cue.next
     cue.gap=.38+this.clock.random()*.32
   }
   return true
 }
 // A single desktop sample can launch two pets. Consume it as one cue
 // before the next physics step, even during slow-motion playback.
 windowCalls(w:World,left?:WindowCue,right?:WindowCue){
   if(w.cfg.restLock||w.life.resting||!w.cfg.voiceMode||!w.cfg.voiceVolume)return
   if(!w.visible(0))left=undefined
   if(!w.visible(1))right=undefined
   const cue=left??right
   if(!cue)return
   const role=left&&right?2:left?0:1
   const take=this.selector.windowTake(role,cue,w.cfg.voiceMemory)
   if(!take)return
   this.clock.interrupt();this.waiting=null;this.reaction=null
   if(left)this.manual[0]=false
   if(right)this.manual[1]=false
   const reason=role===2?'双人颠起':{drop:'抽走窗口',side:'窗口横甩',first:'颠起',again:'再次颠起',streak:'连续颠起'}[cue]
   void this.start(w,take,reason,3)
 }
 interact(w:World,i:number,reason:string){
   if(w.cfg.restLock)return
   this.clock.interrupt();this.waiting=null;this.reaction=null
   if(!w.cfg.voiceMode||!w.cfg.voiceVolume)return
   if(reason==='提起'){
     this.manual[i]=true;this.reacted[i]=false;this.high[i]=false
   }
   const hot=['投掷','高空落下','高速命中','叠罗汉甩飞'].includes(reason)
   if(i===2){
     // A held pet can strike again without a second mouse-down. Clear only released flights.
     for(let j=0;j<2;j++)this.manual[j]=j===w.drag
     this.request(w,2,hot,reason,4)
   }else if(reason==='单击'||reason==='提起'||hot)this.request(w,i,hot,reason,hot?3:2)
   else if(this.audio&&this.audio.priority>=2)this.waiting={role:i,reason}
   else this.request(w,i,false,reason,2)
 }
 private riderCall(w:World){
   const rider=w.stack.ejected
   if(rider<0)return false
   w.stack.ejected=-1
   this.reacted[1-rider]=true
   if(!w.cfg.restLock&&w.cfg.voiceMode&&w.cfg.voiceVolume&&w.visible(rider))
     this.interact(w,rider,'叠罗汉甩飞')
   return true
 }
 release(w:World,i:number){
   // A shared throw gets one reaction, from the rider rather than the base.
   if(this.riderCall(w))return
   if(!this.manual[i])return
   if(this.audio?.reason==='叠罗汉甩飞'&&this.audio.take.role!==i){this.reacted[i]=true;return}
   const b=w.actors[i].body
   // Releasing immediately after contact must not cut off the duet.
   if(this.audio?.priority===4){this.reacted[i]=true;return}
   this.high[i]=b.y<w.h*.42
   if(b.mode==='snap'){
     this.reacted[i]=true;this.interact(w,i,'吸附')
   }else if(Math.hypot(b.vx,b.vy)>740*w.unit){
     this.reacted[i]=true;this.interact(w,i,'投掷')
   }
 }
 // Observe every physics step, even if several bounces happen in one rendered frame.
 observe(w:World,pointer?:PointerHistory){
   if(this.riderCall(w))return
   if(w.cfg.restLock)return
   const hit=w.pair.hit
   const fresh=hit&&hit!==this.lastHit&&hit.strength>0
   this.lastHit=hit
   const call=w.life.call
   const newCall=call&&call!==this.lastCall
   this.lastCall=call
   if(!w.cfg.voiceMode||!w.cfg.voiceVolume)return
   if(fresh){
     // A recovery belongs to the original gift even after the mouse was released.
     // It takes precedence over both the opening exchange and any queued reply.
     const reclaim=hit.kind==='抢回帽子'
     const manual=hit.manual||(!reclaim&&(w.drag>=0||this.manual.some((active,i)=>active&&!['edge','ledge'].includes(w.actors[i].body.mode))))
     if(manual||w.cfg.voiceMode>=2){
       // Mouse displacement can span several fixed steps. Use real pointer timestamps for drags.
       let speed=hit.speed
       if(hit.kind!=='吃醋跳撞'&&w.drag>=0&&pointer&&pointer.samples.length>1&&performance.now()-pointer.samples.at(-1)!.t<105){
         const v=pointer.velocity()
         speed=Math.hypot(v.x,v.y)/w.unit
       }
       this.interact(w,2,reclaim?'抢回帽子':speed>768?'高速命中':'碰撞')
       return
     }
     this.trace(hit.kind+' · 仅互动，跳过自然碰撞')
   }
   if(newCall&&w.cfg.voiceMode>=2){
     const chance={'藏猫猫':.50,'发呆':.30,'自然掉落':.65}[call.kind]
     if(w.cfg.voiceMode===3||this.clock.random()<chance){
       if(call.kind==='自然掉落'){
         // A slip belongs to the launch, never queue a late reaction after impact.
         if(!this.waiting&&(!this.audio||this.audio.priority<2)){
           this.reaction=null
           this.clock.interrupt()
           this.request(w,call.role,true,call.kind,1)
         }
       }else this.reaction=call
     }
   }
   for(let i=0;i<2;i++){
     if(!this.manual[i])continue
     const b=w.actors[i].body
     if(b.mode==='edge'||b.mode==='ledge'){this.manual[i]=false;continue}
     if(this.reacted[i]||b.mode==='held')continue
     if(b.bounces||b.mode==='snap'){
       this.reacted[i]=true
       this.interact(w,i,b.impact>=.2&&b.mode==='snap'?'吸附':this.high[i]?'高空落下':'落地')
     }
   }
 }
 update(w:World,dt:number){
   if(w.cfg.restLock)return
   this.selector.advance(dt)
   const a=this.audio
   if(!w.cfg.voiceVolume||!w.cfg.voiceMode)return
   if(a?.pan&&a.take.role!==2){
     const x=this.position(w,a.take.role)
     if(Math.abs(x-a.position)>.003){
       a.position=x;a.pan.pan.setTargetAtTime(x,this.context!.currentTime,.085)
     }
   }
   const chasing=this.chaseLines(w,dt)
   if(!this.audio&&this.waiting&&!(this.waiting.tone&&(w.pending>=0||w.drag>=0||w.hats.chase?.paused))){
     const {role,reason,tone}=this.waiting;this.waiting=null
     if(tone){
       const answer=w.dual&&this.selector.expressive(role,tone)
       if(answer)void this.start(w,answer,reason,2)
     }else this.request(w,role,false,reason,2)
   }
   if(chasing)return
   // Let a playing line finish. A new interaction, sleep or pause supersedes the cue.
   if(w.life.resting||!w.cfg.autonomy||w.cfg.voiceMode<2||!w.cfg.voiceVolume)this.reaction=null
   if(!this.audio&&this.reaction){
     const {role,kind}=this.reaction
     this.reaction=null
     if(!w.actors[role].frozen&&w.actors[role].body.mode==='edge'){
       this.clock.interrupt()
       this.request(w,role,false,kind,1)
       return
     }
   }
   const i=this.clock.advance(w,dt,!!this.audio)
   if(i<0)return
   const cue=this.clock.cue!
   this.request(w,i,cue.hot,voiceNames[i]+' 自主',1,!!cue.triple)
 }
 simulate(w:World){
   const sampler=new Selector(this.selector.rows)
   const lines:string[]=[]
   for(const role of [0,1,2])for(const hot of [false,true]){
     const counts=new Map<string,number>()
     for(let n=0;n<1000;n++){
       const take=sampler.pick(role,hot,w.cfg.voiceMemory)
       if(take)counts.set(take.tone,(counts.get(take.tone)||0)+1)
     }
     lines.push(voiceNames[role]+' · '+(hot?'激动':'普通')+'  '+[...counts].map(([t,n])=>t+n).join('  '))
   }
   return lines.join('\n')
 }
}
