import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,paintLimit} from '../src/sim.ts'
import {covered,hitMask} from '../src/paint.ts'
import {VoicePlayer} from '../src/voice.ts'

test('click mask matches >60 alpha at every byte boundary, including the last pixel',()=>{
 const count=65539,data=new Uint8ClampedArray(count*4)
 for(let n=0;n<count;n++){
   data[n*4]=255
   data[n*4+3]=(n*29)%256
 }
 const bits=hitMask(data)
 assert.equal(bits.length,Math.ceil(count/8))
 for(let n=0;n<count;n++)assert.equal(covered(bits,n),data[4*n+3]>60)
})

test('render budget follows motion ticks without throttling drag, fast playback or a lower host setting',()=>{
 const w=new World({...defaults(),frameLimit:120})
 assert.equal(paintLimit(w),60)
 w.cfg.rate=2;assert.equal(paintLimit(w),120)
 w.cfg.rate=1;w.pending=1;assert.equal(paintLimit(w),120)
 w.pending=-1;w.drag=0;assert.equal(paintLimit(w),120)
 w.drag=-1;w.life.demo(w,7)
 assert.equal(paintLimit(w),60)
 for(let n=0;n<480;n++)w.tick()
 assert.equal(paintLimit(w),24)
 w.cfg.frameLimit=0;w.cfg.fps=15;assert.equal(paintLimit(w),15)
 w.cfg.fps=60;w.life.pointer(w,{x:0,y:0})
 assert.equal(paintLimit(w),60)
})
test('quiet time stays ready, host pause parks once, mute clears the cache',async()=>{
 const w=new World(defaults()),v=new VoicePlayer([],false)
 let parks=0,wakes=0
 v.context={state:'running',suspend:async()=>{parks++},resume:async()=>{wakes++}}
 v.cache.set('test',Promise.resolve({}))
 v.update(w,11);assert.equal(parks,0)
 v.audio={take:{role:1}};v.update(w,5);assert.equal(parks,0)
 v.audio=null;v.update(w,1);v.update(w,3600);assert.equal(parks,0)
 v.syncOutput(w,true);v.syncOutput(w,true);assert.equal(parks,1)
 assert.equal(v.cached,1)
 v.syncOutput(w,false);assert.equal(wakes,1)
 w.cfg.voiceMode=0;v.volume(w);v.volume(w)
 assert.equal(parks,2);assert.equal(v.cached,0)
 v.unlock(w);assert.equal(wakes,1)
})
test('warming after pause honours all four sound modes, visibility, sleep and volume',()=>{
 for(const voiceMode of [0,1,2,3])for(const restLock of [false,true])for(const mask of [0,1,2,3])for(const voiceVolume of [0,45]){
   const w=new World({...defaults(),voiceMode,restLock,show0:!!(mask&1),show1:!!(mask&2),voiceVolume})
   const v=new VoicePlayer([],false)
   let wakes=0
   v.context={state:'running',suspend:async()=>{v.context.state='suspended'},resume:async()=>{v.context.state='running';wakes++}}
   v.syncOutput(w,true)
   assert.equal(v.context.state,'suspended')
   v.syncOutput(w,false)
   const enabled=!!(voiceMode&&voiceVolume&&mask&&!restLock)
   assert.equal(wakes,+enabled)
   assert.equal(v.context.state,enabled?'running':'suspended')
   assert.equal(v.audio,null)
 }
})
