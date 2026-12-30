import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,readConfig} from '../src/sim.ts'
import {VoiceClock,Selector} from '../src/playlist.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'
const rows=['自然','自然','自然','温柔','开心'].map((tone,n)=>({role:0,id:String(n),tone,hot:n===4,triple:false}))
test('tone buckets are balanced, missing intensity falls back within role only',()=>{
 const s=new Selector(rows)
 const ids=Array.from({length:600},()=>s.pick(0,false).id)
 assert.deepEqual([0,1,2,3,4].map(i=>ids.filter(k=>+k===i).length),[100,100,100,300,0])
 assert.ok(ids.every((x,i)=>!i||x!==ids[i-1]))
 assert.equal(s.pick(0,true).id,'4')
 assert.equal(s.pick(1,false),undefined)
 assert.equal(new Selector(rows.slice(0,1)).pick(0,true).id,'0')
})
test('four modes, legacy import, silent autonomy',()=>{
 assert.equal(defaults().voiceMode,1)
 assert.equal(readConfig({autoVoice:true}).voiceMode,2)
 assert.equal(readConfig({voiceMode:0,autoVoice:true}).voiceMode,0)
 assert.throws(()=>readConfig({voiceMode:4}))
 const w=new World(defaults()),v=new VoiceClock()
 for(const mode of [0,1]){
   w.cfg.voiceMode=mode;v.reset(w);v.random=()=>0
   assert.equal(v.advance(w,300),-1)
 }
})
test('lively calls wait for audio end, cancel on sleep, ignore render rate',()=>{
 for(const rate of [.1,1,10]){
   const w=new World({...defaults(),rate,voiceMode:3}),v=new VoiceClock()
   v.reset(w);
   const draws=[.9,.7,.2];v.random=()=>draws.shift()??.2
   assert.equal(v.advance(w,1),-1)
   assert.equal(v.advance(w,.21),1)
   assert.equal(v.waiting,3)
   assert.equal(v.advance(w,10,true),-1)
   assert.equal(v.advance(w,.1),0)
   w.life.resting=true
   assert.equal(v.advance(w,50),-1);assert.equal(v.waiting,0)
 }
})
test('only the available pet can start a call, regardless of the other pet’s activity',()=>{
 const states=[
   (w,i)=>{w.drag=i},
   (w,i)=>{w.pending=i},
   (w,i)=>{w.actors[i].body.mode='held'},
   (w,i)=>{w.actors[i].body.mode='air'},
   (w,i)=>{w.actors[i].body.mode='snap'},
   (w,i)=>{w.life.begin(w,i,'发呆')},
   (w,i)=>{w.life.begin(w,i,'藏猫猫')},
   (w,i)=>{w.actors[i].frozen=true},
   (w,i)=>{w.cfg['speed'+i]=0}
 ]
 for(const voiceMode of [2,3])for(const i of [0,1])for(const block of states){
   const w=new World({...defaults(),voiceMode}),clock=new VoiceClock()
   clock.reset(w);block(w,i)
   clock.random=()=>voiceMode===3?.7:0
   for(let n=0;n<4;n++){
     assert.equal(clock.advance(w,30),1-i)
     assert.equal(clock.waiting,0)
   }
 }
})
test('a pending exchange is cancelled even if one pet becomes busy during playback',()=>{
 for(const i of [0,1]){
   const w=new World({...defaults(),voiceMode:3}),clock=new VoiceClock()
   clock.reset(w);clock.random=()=>.7
   assert.equal(clock.advance(w,1.3),1)
   assert.ok(clock.waiting>0)
   w.life.begin(w,i,'藏猫猫')
   assert.equal(clock.advance(w,2,true),-1)
   assert.equal(clock.waiting,0)
   assert.equal(clock.advance(w,1.3),1-i)
   assert.equal(clock.waiting,0)
   w.life.interrupt(i)
   assert.notEqual(clock.advance(w,3),-1)
   assert.ok(clock.waiting>0)
 }
})
test('the lift voice plays first, then the free pet calls until a collision takes priority',()=>{
 const rows=bank().rows
 for(const voiceMode of [0,1,2,3])for(const held of [0,1]){
   const w=new World({...defaults(),voiceMode}),v=new VoicePlayer(rows,false)
   v.reset(w);v.clock.random=()=>0
   const calls=[]
   v.start=(_,take,reason,priority)=>{v.audio={take,reason,priority};calls.push([take.role,reason])}
   w.drag=held;w.actors[held].body.mode='held'
   v.interact(w,held,'提起')
   v.update(w,60)
   assert.deepEqual(calls,voiceMode?[[held,'提起']]:[])
   v.audio=null;v.update(w,2.4)
   assert.equal(calls.length,voiceMode?1:0)
   v.update(w,voiceMode===3?.2:30)
   if(voiceMode>=2){
     assert.equal(v.audio.take.role,1-held)
     assert.match(v.audio.reason,/自主$/)
     assert.equal(v.clock.waiting,0)
   }else assert.equal(v.audio,null)
   v.interact(w,2,'高速命中')
   assert.equal(v.audio?.take.role,voiceMode?2:undefined)
 }
})
test('reviewed manifest is complete and isolates ordinary and excited voices',()=>{
 const lib=bank()
 const singles=lib.rows.filter(t=>!t.triple&&t.role<2)
 assert.deepEqual([0,1].map(role=>[false,true].map(hot=>singles.filter(t=>t.role===role&&t.hot===hot).length)),[[22,8],[27,13]])
 assert.equal(lib.rows.length,93)
 assert.equal(lib.preview,false)
 const duets=lib.rows.filter(t=>t.role===2)
 assert.deepEqual([false,true].map(h=>duets.filter(t=>t.hot===h).map(t=>Number(t.id.slice(3)))),[
   [2,9,13,16,17,18,20,22,24,25,26,27],[5,6,7,32,39,47,49,53]
 ])
 for(const t of duets){
   assert.equal(t.triple,false)
   assert.equal(t.members.length,2)
   assert.ok(t.members.every((id,role)=>singles.some(s=>s.id===id&&s.role===role)))
 }
 assert.deepEqual(lib.runs,{'02':[],Femme:['FM-013','FM-033','FM-145']})
 for(let role=0;role<3;role++)for(const hot of [false,true]){
   assert.ok(lib.rows.some(v=>!v.triple&&v.role===role&&v.hot===hot))
 }
 for(const r of lib.rows)assert.equal(lib.files.get(r.id).toString('ascii',8,12),'WAVE')
})
test('collision rounds use each duet once and space the four shared hot takes',()=>{
 const lib=bank(),s=new Selector(lib.rows)
 let seed=936
 s.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 for(const hot of [false,true]){
   const count=hot?8:12
   let last
   for(let i=0;i<500;i++){
     const seen=new Set()
     for(let j=0;j<count;j++){
       const t=s.pick(2,hot)
       assert.equal(t.hot,hot)
       assert.notEqual(t.id,last?.id)
       assert.ok(!t.members.some(id=>last?.members.includes(id)),last?.id+' followed by '+t.id)
       seen.add(t.id)
       last=t
     }
     assert.equal(seen.size,count)
   }
 }
})
test('custom duets sharing a single source still play, including one-entry fallback',()=>{
 const same=bank().rows.filter(t=>t.role===2&&t.members.includes('Z2-067'))
 const s=new Selector(same)
 assert.equal(new Set(Array.from({length:4},()=>s.pick(2,true).id)).size,4)
 const lone=new Selector([same[0]])
 for(let j=0;j<4;j++)assert.equal(lone.pick(2,false),same[0])
})
test('lively rounds follow 25/40/20/10/5 and never generate a standalone duet',()=>{
 const counts=[0,0,0,0,0]
 for(let n=0;n<100;n++){
   const w=new World({...defaults(),voiceMode:3}),v=new VoiceClock()
   const draws=[0,(n+.5)/100,n%2?.2:.8]
   v.random=()=>draws.shift()??.5
   v.reset(w)
   const first=v.advance(w,1.21)
   if(first===-1){counts[4]++;assert.equal(v.advance(w,3.9),-1);continue}
   assert.equal(first,0)
   counts[v.cue.triple?3:Math.min(v.waiting,2)]++
   let prev=first
   while(v.waiting){
     const role=v.advance(w,.6)
     assert.equal(role,1-prev);prev=role
   }
   assert.equal(v.advance(w,.59),-1)
 }
 assert.deepEqual(counts,[25,40,20,10,5])
})
test('a fresh contact re-evaluates intensity immediately, repeated observations do not retrigger',()=>{
 const w=new World({...defaults(),voiceMode:1}),v=new VoicePlayer(bank().rows,true)
 const played=[]
 v.start=(_,take,reason,priority)=>{v.audio={take,reason,priority};played.push(take)}
 w.drag=0
 const hit=(speed)=>{
   w.pair.hit={kind:'拖动碰撞',strength:1,speed}
   v.observe(w);v.observe(w)
 }
 hit(140);hit(1400)
 assert.equal(played[0].hot,false);assert.equal(played[1].hot,true)
 v.audio=null;hit(1400)
 assert.equal(played[2].hot,true)
 assert.equal(played.length,3)
 assert.ok(played.every(c=>c.role===2))
})
test('rapid hits change duet, rapid taps on one pet still repeat',()=>{
 const w=new World({...defaults(),voiceMode:1}),v=new VoicePlayer(bank().rows,false)
 const heard=[]
 v.start=(_,take,reason,priority)=>{v.audio={take,reason,priority};heard.push(take.id)}
 for(const reason of ['高速命中','碰撞']){
   const count=reason==='碰撞'?12:8
   for(let j=0;j<count*2;j++)v.interact(w,2,reason)
   assert.equal(new Set(heard.slice(-count)).size,count)
   assert.ok(heard.every((id,i)=>!i||heard[i-1]!==id))
 }
 v.interact(w,0,'单击');v.interact(w,0,'单击')
 assert.equal(heard.at(-1),heard.at(-2))
})
test('activity calls roll once per action and play for the right pet at the reveal or pause',()=>{
 const rows=bank().rows
 for(const role of [0,1])for(const kind of ['发呆','藏猫猫']){
   const chance=kind==='发呆'?.30:.50
   const trigger=kind==='发呆'?.12:2.84
   for(const [mode,roll,expected] of [[0,0,false],[1,0,false],[2,chance-.01,true],[2,chance,false],[3,.999,true]]){
     const w=new World({...defaults(),voiceMode:mode,collisions:false}),v=new VoicePlayer(rows,false)
     const calls=[]
     v.reset(w);v.clock.random=()=>roll
     v.start=(_,take,reason)=>calls.push({time:w.time,take,reason})
     w.life.begin(w,role,kind)
     for(let j=0;j<(kind==='发呆'?60:200);j++){
       w.tick();v.observe(w);v.observe(w);v.update(w,1/60)
     }
     assert.equal(calls.length,Number(expected))
     if(!expected)continue
     assert.ok(calls[0].time>=trigger&&calls[0].time<trigger+1/60)
     assert.equal(calls[0].reason,kind)
     assert.equal(calls[0].take.role,role)
     assert.ok(!calls[0].take.hot&&!calls[0].take.triple)
   }
 }
})
test('activity calls wait for current audio and yield to an interaction or pause',()=>{
 const rows=bank().rows
 for(const action of ['finish','pause','hit']){
   const w=new World({...defaults(),voiceMode:3}),v=new VoicePlayer(rows,false)
   const calls=[]
   v.audio={take:rows[0],priority:1}
   v.start=(_,take,reason)=>calls.push(reason)
   w.life.demo(w,0)
   for(let j=0;j<12;j++){w.tick();v.observe(w);v.update(w,1/60)}
   assert.deepEqual(calls,[])
   if(action==='pause')v.stop(w)
   if(action==='hit')v.interact(w,2,'高速命中')
   v.audio=null;v.update(w,1/60)
   assert.deepEqual(calls,action==='finish'?['发呆']:action==='hit'?['高速命中']:[])
 }
})
test('native-run selection can be empty and never restores the excluded 02 group',()=>{
 const lib=bank({selection:{'02':['Z2-094'],Femme:[]}})
 assert.deepEqual(lib.runs,{'02':[],Femme:[]})
 assert.equal(lib.rows.length,90)
 const w=new World({...defaults(),voiceMode:3})
 for(const role of [0,1]){
   const v=new VoicePlayer(lib.rows,true)
   const calls=[]
   v.start=(_,t)=>calls.push(t)
   const draws=[role?.8:.2,.88]
   v.clock.random=()=>draws.shift()??.4
   v.update(w,1.3)
   assert.equal(calls.length,1)
   assert.equal(calls[0].role,role)
   assert.equal(calls[0].triple,false)
 }
})
test('native runs respect per-group and global active-time cooldowns',()=>{
 const s=new Selector(bank().rows)
 assert.equal(s.pick(0,false,true,true),undefined)
 const pick=()=>s.pick(1,false,true,true)
 const a=pick()
 s.played(a);s.advance(19.99)
 assert.equal(pick(),undefined)
 s.advance(.02)
 const b=pick()
 assert.notEqual(b.id,a.id)
 s.played(b);s.advance(20)
 const c=pick()
 assert.equal(new Set([a.id,b.id,c.id]).size,3)
 s.disabledRuns.add(b.id);s.disabledRuns.add(c.id)
 s.advance(19.9);assert.equal(pick(),undefined)
 s.advance(.1);assert.equal(pick().id,a.id)
 s.disabledRuns.add(a.id);assert.equal(pick(),undefined)
})
test('each native run and its individual takes avoid each other in both directions',()=>{
 const run=bank().rows.find(v=>v.triple)
 const member={...run,id:run.members[1],triple:false,members:[]}
 const other={...member,id:'FM-099'}
 const s=new Selector([run,member,other])
 s.played(member)
 assert.equal(s.pick(1,false,true,true),undefined)
 s.advance(20);assert.equal(s.pick(1,false,true,true),run)
 s.played(run)
 for(let n=0;n<5;n++)assert.equal(s.pick(1,false),other)
 s.advance(20);assert.equal(s.pick(1,false),member)
})
test('Femme native audio is a single scheduled take and cancels without queued fragments',()=>{
 const w=new World({...defaults(),voiceMode:3}),v=new VoicePlayer(bank().rows,true)
 const calls=[]
 v.start=(_,t)=>calls.push(t)
 v.clock.random=()=>.89
 v.update(w,1.3)
 assert.ok(calls[0].triple)
 assert.equal(calls[0].members.length,3)
 assert.equal(v.clock.waiting,0)
 v.interact(w,0,'单击')
 v.update(w,1)
 assert.equal(calls.length,2)
 assert.equal(calls[1].role,0)
 assert.equal(v.clock.waiting,0)
})

