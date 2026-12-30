import assert from 'node:assert/strict'
import test from 'node:test'
import {World,defaults,readConfig,step} from '../src/sim.ts'
import {partyDrop} from '../src/duet.ts'
import {VoicePlayer} from '../src/voice.ts'
import {circle} from '../src/encounter.ts'
import {bank} from '../tools/bank.mjs'

const make=cfg=>new World({...defaults(),rest:false,...cfg})
const levels=[{}, {voiceMode:3}, {party:true}]
const each=(fn)=>{for(const [i,opts] of levels.entries())fn(i,opts)}

test('party is opt-in and never overwrites sound mode, volume, speeds or the debug settings',()=>{
 assert.equal(readConfig({}).party,false)
 assert.throws(()=>readConfig({party:1}))
 for(const voiceMode of [0,1,2,3]){
   const w=make({voiceMode,voiceVolume:21,passChance:32,clashChance:45})
   const snapshot={...w.cfg}
   assert.equal(w.behavior.steal,voiceMode===3?.25:.15)
   w.cfg.party=true
   assert.deepEqual([w.clashChance,w.passChance,w.behavior.steal],[80,10,.5])
   assert.equal(readConfig(JSON.parse(JSON.stringify(w.cfg))).party,true)
   w.cfg.party=false
   assert.deepEqual([w.clashChance,w.passChance],[45,32])
   assert.deepEqual(w.cfg,snapshot)
 }
})
test('stack odds apply to eligible landings with timed events disabled',()=>{
 each((level,opts)=>{
   for(const [drop,p] of Object.entries({natural:[.2,.35,.65],gentle:[.6,1,1],throw:[.3,.5,.8]})){
     for(const roll of [p[level]-.00001,p[level]]){
       const w=make({...opts,special:false}),b=w.actors[0].body
       b.launch(w,0,700,600,0,520);b.drop=drop
       w.stack.random=()=>roll
       assert.equal(w.stack.landing(w,0,0,100),roll<p[level])
       if(roll<p[level]){
         w.events.syncProfile(w);w.tick()
         assert.equal(w.stack.top,0)
       }
     }
   }
 })
})
test('hat probabilities, no manual theft, and separate manual / natural cooldowns',()=>{
 each((level,opts)=>{
   for(const [who,source,chance] of [[0,'自然',[.15,.25,.5]],[-1,'自然',[.15,.30,.6]],[-1,'互动',[.15,.4,.75]]]){
     for(const roll of [chance[level]-.00001,chance[level]]){
       const w=make({...opts,special:false}),d=w.events
       d.hatRandom=()=>{d.hatRandom=()=>.5;return roll}
       if(who<0)w.hats.launch(w)
       d.hatContact(w,who,source)
       assert.equal(d.hatRunning,roll<chance[level])
       if(d.hatRunning){
         const separate=source==='互动'&&level!==0
         assert.equal(d.hatCooldown,separate?0:[240,90,15][level])
         assert.equal(d.manualCooldown,separate?[0,5,2][level]:0)
         d.syncProfile(w);assert.ok(d.hatRunning)
       }
     }
   }
   const w=make(opts)
   w.events.hatRandom=()=>0
   w.events.hatContact(w,0,'互动')
   assert.equal(w.events.current,null)
   w.events.hatCooldown=15
   w.hats.launch(w);w.events.hatContact(w,-1,'互动')
   assert.equal(w.events.hatRunning,level!==0)
   w.events.clock(w,6)
   assert.equal(w.events.manualCooldown,0)
   assert.equal(w.events.hatCooldown,9)
 })
})
test('switching to party shortens an old wait without stacking odds or resetting movement',()=>{
 const w=make({voiceMode:3})
 w.events.hatCooldown=98;w.events.manualCooldown=4
 w.cfg.party=true;w.events.syncProfile(w)
 assert.equal(w.events.hatCooldown,20);assert.equal(w.events.manualCooldown,2)
 w.events.clock(w,2);assert.equal(w.events.manualCooldown,0)
 assert.equal(w.behavior.gentle,1);assert.equal(w.behavior.double,.35)
 w.cfg.party=false;w.events.syncProfile(w)
 assert.equal(w.events.hatCooldown,18)
})
test('party timing, equal drop variants, and natural timed-only switch',()=>{
 assert.deepEqual([0,.25,.5,.75].map(partyDrop),['一起落下','慢半拍','空中对撞','落成一摞'])
 for(const [i,[min,max]] of [[120,240],[45,90],[15,30]].entries()){
   const w=make({party:true,specialFrequency:i})
   w.events.roll=0;assert.equal(w.events.interval(w),min)
   w.events.roll=.9999;assert.ok(w.events.interval(w)<max&&w.events.interval(w)>max-.02)
   for(const a of w.actors)a.dir=1
   w.events.skip(w);w.tick()
   assert.equal(w.events.current.name,'同步蠕动')
   w.cfg.special=false;w.events.syncProfile(w)
   assert.equal(w.events.current,null);assert.equal(w.life.sync,0)
   w.events.skip(w);w.tick();assert.equal(w.events.current,null)
 }
})
test('solo party respects off settings and preserves the two different personality thresholds',()=>{
 for(const i of [0,1]){
   const attempt=(roll,fallChance=15)=>{
     const w=make({party:true,fallChance,['show'+(1-i)]:false})
     w.actors[i].d=w.w+w.h*.5;w.life.random=()=>roll;w.life.trySolo(w,i)
     return w.life.pets[i].kind||w.actors[i].body.mode
   }
   assert.equal(attempt(.01,0),'edge')
   assert.equal(attempt(.25),i?'air':'edge')
   assert.equal(attempt(.7),i?'发呆':'edge')
   assert.equal(attempt(.80),'发呆');assert.equal(attempt(.83),'edge')
   assert.equal(attempt(.91),'edge');assert.equal(attempt(.91001),'藏猫猫')
   assert.equal(attempt(.78,35),i?'air':'发呆')
   const w=make({party:true,interest:0})
   w.jealousy.hold(w,i);assert.equal(w.jealousy.due,Infinity)
   w.cfg.interest=65;w.jealousy.random=()=>.99;w.jealousy.hold(w,i)
   assert.ok(w.jealousy.due<=(i?3:2))
 }
})
test('every mode, both solo roles and empty stage keep hidden characters silent and inactive',()=>{
 const rows=bank().rows
 for(const voiceMode of [0,1,2,3])for(const party of [false,true])for(const solo of [-1,0,1]){
   const w=make({party,voiceMode,show0:solo===0,show1:solo===1})
   const v=new VoicePlayer(rows,false),who=new Set()
   v.start=(_,t)=>who.add(t.role)
   v.clock.random=()=>.05;v.reset(w)
   const left=w.events.remaining(w),pos=w.actors.map(a=>a.d)
   for(let n=0;n<60*120;n++){
     w.life.clock(w,step);w.tick();v.observe(w);v.update(w,step)
     if(w.events.current||w.hats.active||w.stack.top>=0||w.pair.hit)assert.fail('unexpected joint action')
   }
   assert.equal(w.events.remaining(w),left)
   assert.deepEqual([...who],solo>=0&&voiceMode>=2?[solo]:[])
   for(const i of [0,1])if(i!==solo)assert.equal(w.actors[i].d,pos[i])
   if(solo===-1){
     v.unlock(w);assert.equal(v.context,undefined)
     assert.equal(w.life.quiet,0)
   }
 }
})
test('active duets, hats and stacks cleanly unwind on hiding either pet in party',()=>{
 for(const setup of [
   w=>w.stack.demo(w,0),w=>w.stack.demo(w,1),
   w=>w.life.demo(w,5),w=>w.life.demo(w,6),
   w=>{w.events.hatRandom=()=>0;w.events.hatContact(w,0,'自然')},
   w=>{w.hats.launch(w);w.events.hatRandom=()=>0;w.events.hatContact(w,-1,'自然')}
 ])for(const hide of [0,1]){
   const w=make({party:true});setup(w)
   assert.ok(w.events.current)
   w.cfg['show'+hide]=false;w.visibilityChanged()
   assert.equal(w.events.current,null);assert.equal(w.hats.active,false)
   assert.equal(w.stack.top,-1)
   for(let n=0;n<360;n++)w.tick()
   assert.equal(w.actors[1-hide].body.mode,'edge')
   assert.ok(Number.isFinite(circle(w,1-hide).x))
   w.cfg['show'+hide]=true;w.visibilityChanged()
   assert.ok(w.dual&&w.cfg.party)
 }
})
