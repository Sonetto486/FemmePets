import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,readConfig,effectiveFps} from '../src/sim.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'

const rows=bank().rows
function scene(role,voiceMode,roll,edge=2){
 const w=new World({...defaults(),voiceMode,collisions:false,fallChance:35,['show'+(1-role)]:false})
 const v=new VoicePlayer(rows,false),calls=[]
 v.reset(w)
 v.clock.random=()=>roll
 v.start=(_,take,reason)=>calls.push({take,reason})
 w.actors[role].d=[0,w.w+w.h/2,w.w*1.5+w.h,2*w.w+w.h*1.5][edge]
 w.life.next=0
 w.life.random=()=>0
 return {w,v,calls}
}
test('FPS presets override host updates and old settings still follow',()=>{
 const cfg=readConfig({fps:25})
 assert.equal(effectiveFps(cfg),25)
 for(const limit of [30,60,120]){
   cfg.frameLimit=limit
   cfg.fps=144
   assert.equal(effectiveFps(cfg),limit)
 }
 cfg.frameLimit=0
 assert.equal(effectiveFps(cfg),144)
 assert.equal(effectiveFps(defaults()),60)
})
test('each solo slip rolls once at launch, on either wall or ceiling, never on bounces',()=>{
 for(const [mode,roll,expected] of [[0,0,0],[1,0,0],[2,.649,1],[2,.65,0],[3,.999,1]]){
   for(const role of [0,1])for(const edge of [1,2,3]){
     const {w,v,calls}=scene(role,mode,roll,edge)
     w.tick();v.observe(w);v.observe(w)
     assert.equal(w.actors[role].body.mode,'air')
     assert.equal(calls.length,expected)
     if(expected){
        assert.equal(calls[0].reason,'自然掉落')
        assert.equal(calls[0].take.role,role)
        assert.ok(calls[0].take.hot&&!calls[0].take.triple)
     }
     for(let j=0;j<185;j++){w.tick();v.observe(w)}
     assert.equal(calls.length,expected)
   }
 }
})
test('slips yield to interactions, duets and previews without a delayed cry',()=>{
 for(const priority of [2,3,4,5]){
   const {w,v,calls}=scene(1,3,0)
   v.audio={take:rows[0],priority}
   w.tick();v.observe(w)
   v.audio=null;v.update(w,.02)
   assert.deepEqual(calls,[])
 }
})
test('a simultaneous collision wins and a special paired fall does not emit solo slip cues',()=>{
 const {w,v,calls}=scene(0,3,0)
 w.tick();w.cfg.show1=true
 w.pair.hit={strength:1,speed:900,x:w.w/2}
 v.observe(w);v.observe(w)
 assert.deepEqual(calls.map(c=>c.reason),['高速命中'])
 w.life.demo(w,5)
 assert.equal(w.life.call,null)
})
test('silent volume, disabled falls and throws have no solo slip reaction',()=>{
 for(const condition of ['volume','falls','throw']){
   const {w,v,calls}=scene(0,3,0)
   if(condition==='volume')w.cfg.voiceVolume=0
   else if(condition==='falls')w.cfg.fallChance=0
   else w.actors[0].body.launch(w,0,500,200,41,20)
   w.tick();v.observe(w)
   assert.deepEqual(calls,[])
 }
})
