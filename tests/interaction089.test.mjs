import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'
const rows=bank().rows
const world=cfg=>new World({...defaults(),special:false,rest:false,...cfg})

test('drag requires a fresh approach across 105% and 120 ms, independent of sim speed',()=>{
 for(const rate of [.1,1,5,10])for(const [ms,gap,expected] of [[119,1.1,1],[120,1.06,2],[180,1.04,1],[400,0,1]]){
   const w=world({rate,autonomy:false}),b=w.actors[0].body
   let now=0
   w.pair.now=()=>now
   b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0
   const move=gap=>{
     const c=circle(w,1),p=circle(w,0)
     b.x+=c.x-p.x-gap*(c.r+p.r);b.y+=c.y-p.y
     w.pair.tick(w)
   }
   move(2);move(0);assert.equal(w.pair.count,1)
   now=70;move(gap);w.time+=rate*ms/1000
   now=ms;move(0)
   assert.equal(w.pair.count,expected,[rate,ms,gap].join('/'))
   now+=350;move(0);assert.equal(w.pair.count,expected)
 }
})

function speech(cfg){
 const w=world(cfg),v=new VoicePlayer(rows,false),heard=[]
 let remaining=0
 v.start=(_,take,reason,priority)=>{
   v.audio={take,reason,priority}
   remaining=.68
   heard.push([take.role,reason,take.tone])
 }
 const tick=()=>{
   if((remaining-=1/60/w.cfg.rate)<=0)v.audio=null
   w.tick();v.observe(w);v.update(w,1/60/w.cfg.rate)
 }
 const give=(owner,manual)=>{
   if(!manual){w.events.hatRandom=()=>0;w.events.hatContact(w,1-owner,'自然')}
   else{
     const a=w.actors[owner]
     assert.ok(w.hats.take(w,owner,circle(w,owner),a.body.pose(w,owner)))
     const p=circle(w,1-owner);w.hats.move(p)
     assert.equal(w.hats.drop(w,p),owner)
     v.hatGift(w,owner)
   }
   assert.ok(w.hats.chase)
 }
 const finish=()=>{
   for(let n=0;w.hats.active&&n<960;n++)tick()
   assert.equal(w.hats.active,false)
 }
 return {w,v,heard,give,tick,finish}
}
test('one final duet per successful chase, with mode, source and owner respected',()=>{
 for(const voiceMode of [0,1,2,3])for(const manual of [true,false])for(const owner of [0,1])for(const rate of [1,5]){
   const {w,v,heard,give,finish}=speech({voiceMode,rate})
   const before=w.behavior
   give(owner,manual);finish()
   assert.equal(w.pair.hit.kind,'抢回帽子')
   assert.equal(w.pair.hit.manual,manual)
   assert.equal(w.cfg.voiceMode,voiceMode);assert.equal(w.behavior,before)
   if(voiceMode===0||voiceMode===1&&!manual){assert.deepEqual(heard,[]);continue}
   assert.equal(heard.filter(([i])=>i===2).length,1)
   assert.deepEqual(heard.at(-1).slice(0,2),[2,'抢回帽子'])
   assert.equal(v.waiting,null)
   if(rate===1){
     assert.deepEqual(heard.slice(0,2),[[owner,'帽子被拿走','委屈'],[1-owner,'收到帽子','疑问']])
   }
 }
})
test('slow chase allows alternating calls, manual control pauses them until release',()=>{
 const {w,v,heard,give,tick,finish}=speech({voiceMode:1,rate:.25})
 give(0,true)
 for(let n=0;n<65;n++)tick()
 assert.ok(heard.some(([i,r])=>i===0&&r==='追帽子'))
 const b=w.actors[0].body
 b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0;v.interact(w,0,'提起')
 const count=heard.length
 for(let n=0;n<160;n++)tick()
 assert.equal(heard.length,count)
 b.release(w,0,{x:0,y:0},false);v.release(w,0);w.drag=-1
 finish()
 assert.ok(heard.slice(count).some(([,r])=>r==='带帽逃跑'||r==='追帽子'))
 assert.equal(heard.at(-1)[1],'抢回帽子')
})
test('cancelling a gift clears its pending reply and never fakes a reclaim',()=>{
 for(const cancel of [w=>w.cfg.hat0=false,w=>w.cfg.collisions=false,w=>w.resize(1600,900)]){
   const {w,v,heard,give,tick}=speech({voiceMode:1})
   give(0,true);cancel(w)
   for(let n=0;n<180;n++)tick()
   assert.deepEqual(heard,[[0,'帽子被拿走','委屈']]);assert.equal(v.waiting,null)
 }
})
test('wake can complete after 200 ms, superseded plays stay cancelled',async()=>{
 const ctx=new EventTarget()
 ctx.state='suspended';ctx.resume=async()=>{}
 const v=new VoicePlayer(rows,false),a=v.audio={take:rows[0]}
 const woke=v.wake(ctx,a)
 setTimeout(()=>{ctx.state='running';ctx.dispatchEvent(new Event('statechange'))},335)
 assert.equal(await woke,true)
 ctx.state='suspended';v.audio=null
 assert.equal(await v.wake(ctx,a),false)
})
test('a throw is still interactive if the held flag was cleared before impact',()=>{
 const {w,v,heard}=speech({voiceMode:1})
 const b=w.actors[0].body,c=circle(w,1)
 b.launch(w,0,c.x,c.y-5,800,160);b.drop='throw'
 w.pair.tick(w);v.observe(w)
 assert.equal(w.pair.hit.manual,true);assert.equal(heard.at(-1)[0],2)
})
