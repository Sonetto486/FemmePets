import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,readConfig} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {VoicePlayer} from '../src/voice.ts'
import {VoiceClock,Selector} from '../src/playlist.ts'
const init=()=>new World({...defaults(),voiceMode:2,passChance:100,clashChance:0,turn:100})

test('one decision per crossing, no turn, acceleration or hit until separated',()=>{
 const w=init()
 w.actors.forEach(a=>a.next=2.9)
 for(let i=0;i<200&&!w.pair.passing;i++)w.tick()
 const hit=w.pair.hit,seed=w.seed
 assert.equal(hit.kind,'穿行')
 assert.equal(hit.strength,0)
 for(let i=0;i<220&&w.pair.passing;i++){
   const [a,b]=w.actors
   const x=a.d,y=b.d
   w.tick()
   assert.ok(Math.abs(a.d-x-w.speed(0)/60)<1e-8)
   assert.ok(Math.abs(b.d-y+w.speed(1)/60)<1e-8)
   assert.equal(w.pair.hit,hit)
   assert.equal(w.seed,seed)
 }
 assert.ok(w.actors[0].d>w.actors[1].d)
 assert.equal(w.pair.passing,0);assert.equal(w.pair.count,0)
})
test('direct manipulation supersedes a peaceful encounter',()=>{
 const w=init()
 w.pair.demo(w,6);w.tick()
 assert.ok(w.pair.passing)
 const b=w.actors[0].body
 w.drag=0;b.lift(w,0,circle(w,0),b.pose(w,0))
 b.move(w,0,circle(w,1));w.tick()
 assert.equal(w.pair.hit.kind,'拖动碰撞')
 assert.equal(w.actors[1].body.mode,'air')
})
test('outcomes divide a single roll into 60/20/20, old configs retain old behavior',()=>{
 const counts=[0,0,0]
 for(let j=0;j<100;j++){
   const w=new World(defaults());w.actors[1].d=w.actors[0].d+340
   w.random=()=>(j+.5)/100
   w.tick()
   counts[w.pair.passing?2:w.pair.plan?0:1]++
 }
 assert.deepEqual(counts,[60,20,20])
 assert.equal(readConfig({clashChance:78}).passChance,0)
 assert.equal(readConfig({passChance:100}).clashChance,0)
})
test('companion timer runs for the free pet and pauses when neither pet can call',()=>{
 for(const rate of [.1,1,10]){
   const w=init(),v=new VoiceClock()
   w.cfg.rate=rate;v.reset(w);v.random=()=>.99
   w.drag=0;w.actors[1].body.mode='air'
   assert.equal(v.advance(w,60),-1);assert.equal(v.elapsed,0)
   w.actors[1].body.mode='edge'
   for(let j=1;j<95;j++){
     assert.equal(v.advance(w,1),-1)
     assert.equal(v.probability(w),j<30?0:Math.min(50,10+Math.floor((j-30)/15)*10))
   }
   w.drag=-1
   v.random=()=>.01;assert.equal(v.advance(w,1),0);assert.equal(v.elapsed,0)
   assert.equal(v.advance(w,1),1) // companion replies to the first call
   assert.equal(v.advance(w,29),-1)
 }
})
test('each real collision interrupts an ongoing solo in companion and lively modes only',()=>{
 for(const voiceMode of [0,1,2,3]){
   const w=new World({...defaults(),voiceMode}),v=new VoicePlayer([],true)
   const calls=[]
   v.request=(_,role,hot,reason)=>calls.push({role,hot,reason})
   v.reset(w)
   for(const n of [6,3,2,0,4,5]){
     w.pair.demo(w,n)
     v.audio={take:{role:0},reason:'自主',priority:1}
     const count=calls.length
     for(let j=0;j<100&&!w.pair.hit;j++){w.tick();v.observe(w)}
     assert.ok(w.pair.hit)
     v.observe(w)
     const audible=voiceMode>=2&&n!==6&&n!==3
     assert.equal(calls.length-count,audible?1:0)
     if(audible)assert.equal(calls.at(-1).role,2)
   }
 }
})
test('holding through three separated real hits produces three duets, no contact spam or landing echo',()=>{
 for(const voiceMode of [0,1,2,3]){
   const w=new World({...defaults(),voiceMode,autonomy:false}),v=new VoicePlayer([],true)
   w.pair.now=()=>1000*w.time // simulate the real frame clock at 1x
   const calls=[]
   v.request=(_,role,hot,reason)=>calls.push(role)
   v.reset(w)
   const b=w.actors[0].body
   b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0;v.interact(w,0,'提起')
   const tick=()=>{w.tick();v.observe(w);v.update(w,1/60)}
   for(let j=1;j<=3;j++){
     b.move(w,0,{x:100,y:300})
     for(let k=0;k<110;k++)tick()
     b.move(w,0,circle(w,1));tick()
     for(let k=0;k<10;k++)tick()
     assert.equal(w.pair.count,j)
     assert.equal(calls.filter(x=>x===2).length,voiceMode?j:0)
   }
   assert.deepEqual(calls,voiceMode?[0,2,2,2]:[])
 }
})

test('every recording gets a turn without adjacent duplicates',()=>{
 for(const [i,count] of [8,8,5].entries()){
   const v=new Selector(Array.from({length:count},(_,n)=>({id:String(n),role:i,tone:'自然',hot:false,triple:false})))
   const bag=Array.from({length:count},()=>v.pick(i,false).id)
   assert.equal(new Set(bag).size,count)
   assert.notEqual(v.pick(i,false).id,bag.at(-1))
 }
})
