import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'

function tick(w,n){for(let j=0;j<n;j++)w.tick()}
function until(w,condition,n=1500){
 for(let j=0;j<n;j++){w.tick();if(condition())return}
 assert.fail(w.jealousy.status+' '+w.events.history)
}
function grab(w,i,forced=true,y=.48){
 const h=1-i,b=w.actors[h].body
 w.jealousy.forceNext=forced
 b.lift(w,h,circle(w,h),b.pose(w,h))
 w.drag=h
 b.move(w,h,{x:w.w/2,y:w.h*y})
 return b
}
function release(w,b){
 b.release(w,w.drag,{x:0,y:0},true);w.drag=-1
}
for(const i of [0,1]){
 test('real hold, timed pursuit, takeoff and bounded retries for '+i,()=>{
   const w=new World({...defaults(),special:false})
   const hand=grab(w,i,false,.31)
   const phases=new Set()
   let jumps=0,prev=''
   for(let j=0;j<3600;j++){
     w.tick()
     const stage=w.jealousy.actor===i?w.jealousy.phase:''
     if(stage){
       assert.ok(w.time>=(i?3:4))
       if(stage==='起跳'&&prev!==stage)jumps++
       phases.add(stage)
     }
     prev=stage
   }
   assert.ok(jumps>=1&&jumps<=3)
   for(const s of ['追赶','仰望','蓄力','起跳','扑空'])assert.ok(phases.has(s),s)
   assert.equal(hand.mode,'held')
   assert.equal(w.events.current,null)
   assert.equal(w.pair.count,0)
 })
 test('runs around a corner, commits to takeoff and misses a moved target '+i,()=>{
   const w=new World(defaults())
   w.actors[i].d=w.w*1.22+w.h
   const hand=grab(w,i)
   until(w,()=>w.jealousy.squash>.7)
   const start=w.actors[i].d
   assert.ok(Math.abs(start-w.w/2)<40)
   hand.move(w,1-i,{x:w.w*.15,y:w.h*.35})
   until(w,()=>w.jealousy.phase==='起跳')
   assert.ok(w.actors[i].body.vy<0)
   until(w,()=>!w.events.current)
   assert.equal(w.pair.count,0)
   assert.equal(w.jealousy.squash,0)
   assert.equal(w.jealousy.lean,0)
 })
 test('release cancels tracking and keeps momentum '+i,()=>{
   for(const phase of ['追赶','蓄力','起跳']){
     const w=new World(defaults())
     const hand=grab(w,i)
     until(w,()=>w.jealousy.actor===i&&w.jealousy.phase===phase)
     release(w,hand);w.tick()
     assert.equal(w.events.current,null)
     if(phase==='起跳')assert.ok(w.actors[i].body.vy<0)
     until(w,()=>w.actors.every(a=>a.body.mode==='edge'),300)
     if(phase==='起跳')assert.equal(w.pair.hit.kind,'空中相撞')
   }
 })
 test('jump hits the held face once and reports the actual attacker '+i,()=>{
   for(const mode of [0,1,2,3]){
     const w=new World({...defaults(),voiceMode:mode})
     const hand=grab(w,i,true,.56),v=new VoicePlayer(bank().rows,false)
     const heard=[]
     v.start=(_,take,reason)=>heard.push(take.role)
     until(w,()=>{v.observe(w);return !!w.pair.hit})
     assert.equal(w.pair.hit.kind,'吃醋跳撞')
     assert.equal(w.pair.hit.who,i)
     assert.equal(hand.mode,'held')
     assert.ok(w.actors[i].body.vy>0)
     for(let n=0;n<140;n++){w.tick();v.observe(w)}
     assert.equal(w.pair.count,1)
     assert.deepEqual(heard,mode?[2]:[])
   }
 })
}
test('natural response respects interest, autonomy, low holds and deliberate zero speed',()=>{
 for(const cfg of [{interest:0},{autonomy:false},{speed1:0},{}]){
   const w=new World({...defaults(),...cfg})
   grab(w,1,false,Object.keys(cfg).length?.48:.94)
   tick(w,900)
   assert.equal(w.events.history.length,0)
 }
})
test('demo hit and miss across gravity, hats, extreme sizes and portrait',()=>{
 for(const i of [0,1])for(const hit of [true,false])for(const hat0 of [true,false])
 for(const size0 of [40,180])for(const size1 of [40,180])for(const gravity of [40,200])
 for(const [width,height] of [[1920,1080],[1080,1920],[3440,1440]]){
   const w=new World({...defaults(),size0,size1,gravity,hat0,hat1:!hat0})
   w.resize(width,height)
   w.jealousy.demo(w,i,hit)
   until(w,()=>w.drag<0)
   assert.equal(w.pair.count,Number(hit),[width,size0,size1,gravity,i,hit].join('/'))
   assert.equal(w.events.current,null)
   assert.equal(w.jealousy.actor,-1)
   assert.ok(w.actors.every((a,j)=>Number.isFinite(circle(w,j).y)))
 }
})
test('rapid hand strike takes priority, grabbing a jumper takes over its flight',()=>{
 const w=new World(defaults()),hand=grab(w,0,true,.15)
 until(w,()=>w.jealousy.phase==='起跳')
 hand.move(w,1,circle(w,0));w.tick()
 assert.equal(w.pair.hit.kind,'拖动碰撞')
 release(w,hand)
 const b=w.actors[0].body
 b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0
 w.tick()
 assert.equal(b.mode,'held')
 assert.equal(w.events.current,null)
})
test('interrupting a staged hold never leaves a phantom drag',()=>{
 for(const stop of [w=>w.events.finish(w),w=>w.resize(800,600),w=>w.cfg.autonomy=false,w=>w.reset()]){
   const w=new World(defaults());w.jealousy.demo(w,1,false);tick(w,12)
   stop(w);w.tick()
   assert.equal(w.drag,-1)
   assert.ok(w.actors.every(a=>a.body.mode!=='held'))
   assert.equal(w.events.current,null)
 }
})
