import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,readConfig,step} from '../src/sim.ts'
import {VoicePlayer} from '../src/voice.ts'
import {circle} from '../src/encounter.ts'
import {bank} from '../tools/bank.mjs'
const quiet=(w)=>{
 assert.ok(w.life.resting&&!w.events.current&&!w.hats.active&&w.stack.top<0)
 assert.ok(w.pending<0&&w.drag<0&&!w.pair.hit)
 for(const [i,a] of w.actors.entries()){
   assert.equal(a.body.mode,'edge')
   if(w.visible(i)){
     assert.equal(w.life.pets[i].kind,'休息')
     assert.ok(a.d>=0&&a.d<=w.w)
     assert.equal(w.hats.canTake(w,i),false)
   }
 }
}
test('persistent rest is opt-in, independent of automatic sleep and stays quiet through setting changes',()=>{
 assert.equal(readConfig({}).restLock,false)
 assert.throws(()=>readConfig({restLock:1}))
 for(const voiceMode of [0,1,2,3])for(const rest of [false,true]){
   const w=new World({...defaults(),restLock:true,party:true,voiceMode,rest,autonomy:false,speed0:0,speed1:0})
   for(const [show0,show1] of [[true,true],[true,false],[false,false],[false,true],[true,true]]){
     Object.assign(w.cfg,{show0,show1});w.visibilityChanged();w.resize(show0?700:1800,1080)
     const left=w.events.remaining(w),ds=w.actors.map(a=>a.d)
     for(let i=0;i<100;i++){
       w.life.clock(w,60);w.life.pointer(w,{x:100,y:100});w.tick()
     }
     quiet(w)
     assert.deepEqual(w.actors.map(a=>a.d),ds)
     assert.equal(w.life.quiet,0)
     assert.equal(w.events.remaining(w),left)
   }
   w.cfg.restLock=false;w.syncRest();w.tick()
   assert.ok(!w.life.resting&&w.cfg.party)
   assert.equal(w.cfg.rest,rest)
   assert.equal(w.cfg.voiceMode,voiceMode)
 }
})
test('rest cancels a hold, toss, stack, chase, carry, double drop and an idle nap',()=>{
 for(const setup of [
   w=>{const a=w.actors[0];a.body.lift(w,0,circle(w,0),a.body.pose(w,0));w.drag=0},
   w=>w.actors[0].body.launch(w,0,960,330,670,-30),
   w=>w.stack.demo(w,1,true),
   w=>{w.events.hatRandom=()=>0;w.events.hatContact(w,1,'自然')},
   w=>{w.hats.take(w,0,circle(w,0),w.actors[0].body.pose(w,0));w.pending=0},
   w=>w.life.demo(w,5),
   w=>w.life.demo(w,7)
 ]){
   const w=new World({...defaults(),party:true,voiceMode:3})
   setup(w)
   w.cfg.restLock=true;w.syncRest();quiet(w)
   for(let i=0;i<400;i++){w.life.clock(w,step);w.tick()}
   quiet(w)
   w.cfg.restLock=false;w.syncRest()
   const d=w.actors[0].d
   for(let i=0;i<30;i++)w.tick()
   assert.ok(w.actors[0].d!==d&&!w.life.resting&&!w.events.current)
   assert.ok(w.life.quiet===0)
 }
})
test('rest rejects audio unlock and idle or interactive playback even with party and lively voice',()=>{
 const w=new World({...defaults(),voiceMode:3,party:true,restLock:true})
 const v=new VoicePlayer(bank().rows,false);v.reset(w)
 for(let i=0;i<160;i++){
   v.unlock(w);v.interact(w,0,'单击');v.observe(w);v.update(w,.5);w.tick()
 }
 assert.ok(!v.context&&!v.audio&&!v.clock.waiting)
})

