import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,paintLimit} from '../src/sim.ts'
import {VoicePlayer} from '../src/voice.ts'

test('speed zero en route to the corner sleeps in place and stays still after resize',()=>{
 for(const i of [0,1]){
   const w=new World(defaults())
   w.life.demo(w,7);w.tick()
   assert.equal(w.life.pets[i].kind,'回角落')
   const before=w.actors[i].d
   w.cfg['speed'+i]=0
   for(let j=0;j<480;j++)w.tick()
   assert.equal(w.life.pets[i].kind,'休息')
   assert.equal(paintLimit(w),24)
   assert.ok(Math.abs(w.actors[i].d-before)<.01)
   w.resize(1080,1920);w.tick()
   assert.ok(Math.abs(w.actors[i].d-before*1080/1920)<.01)
   w.life.pointer(w,{x:500,y:900});w.cfg['speed'+i]=100
   const d=w.actors[i].d
   w.tick();assert.notEqual(w.actors[i].d,d)
 }
})

function audioFixture(){
 const w=new World(defaults()),v=new VoicePlayer([],false),sources=[]
 let parks=0
 const node=()=>({connect(other){return other},disconnect(){}})
 const gain={cancelScheduledValues(){},setTargetAtTime(){}}
 v.context={currentTime:10,state:'running',
   suspend:async()=>{parks++},resume:async()=>{},
   createBufferSource(){const src={...node(),start(){sources.push(this)},stop(t){this.end=t}};return src},
   createGain(){return {...node(),gain}},createStereoPanner(){return {...node(),pan:{}}}}
 const take={id:'FM-010',role:1,tone:'test',hot:false,triple:false}
 v.load=async()=>({duration:1})
 const play=()=>v.start(w,take,'单击',2)
 return {v,w,sources,play,parks:()=>parks}
}
test('interrupted voice fades finish before the audio graph parks',async()=>{
 const {v,w,sources,play,parks}=audioFixture()
 await play();await play()
 v.stop(w);v.park()
 assert.equal(parks(),0)
 for(const src of sources)assert.equal(src.end,10.016)
 sources[1].onended();assert.equal(parks(),0)
 sources[0].onended();assert.equal(parks(),1)
 assert.equal(v.liveSources,0)
})
test('waking while an old clip fades cannot suspend or clear the new one',async()=>{
 const {v,w,sources,play,parks}=audioFixture()
 await play();v.stop(w);v.park();await play()
 sources[0].onended()
 assert.equal(parks(),0)
 assert.equal(v.audio.source,sources[1])
 sources[1].onended();v.update(w,12)
 assert.equal(parks(),0)
 v.syncOutput(w,true)
 assert.equal(parks(),1)
})
test('a cancelled failed load can be retried without evicting the newer copy',async()=>{
 const saved=globalThis.document,requests=[]
 try{
   globalThis.document={createElement:()=>({remove(){}}),head:{append(el){requests.push(el)}}}
   const v=new VoicePlayer([],false),t={id:'FM-010'},w=new World(defaults())
   const first=v.load(t)
   w.cfg.voiceMode=0;v.volume(w)
   const second=v.load(t)
   requests[0].onerror()
   await assert.rejects(first)
   assert.equal(v.load(t),second)
   requests[1].onerror()
   await assert.rejects(second)
   assert.equal(v.cached,0)
 }finally{
   if(saved)globalThis.document=saved
   else delete globalThis.document
 }
})
