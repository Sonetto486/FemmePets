import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {dropStyle} from '../src/duet.ts'

const make=(overrides={})=>new World({...defaults(),rest:false,...overrides})
const advance=(w,n)=>{for(let i=0;i<n;i++)w.tick()}
function released(w){
 const d=w.events.duet
 assert.equal(w.life.sync,0)
 assert.deepEqual(d.hold,[false,false])
 assert.deepEqual(d.stretch,[0,0])
 assert.deepEqual(d.lean,[0,0])
 assert.deepEqual(d.boost,[1,1])
 assert.equal(d.base,-1)
}
test('ceiling branches partition the roll, including exact thresholds',()=>{
 assert.deepEqual([0,.499,.5,.799,.8,.939,.94,.999].map(dropStyle),
   ['一起落下','一起落下','慢半拍','慢半拍','空中对撞','空中对撞','落成一摞','落成一摞'])
})
test('staggered fall holds the second on the ceiling for half a second and respects takeover',()=>{
 for(const cancel of [false,true]){
   const w=make()
   w.life.demo(w,8)
   const a=w.actors[1],start=a.d
   advance(w,29)
   assert.equal(a.d,start);assert.equal(a.body.mode,'edge')
   if(cancel)w.pending=0
   w.tick()
   assert.equal(a.body.mode,cancel?'edge':'air')
   if(cancel){released(w);w.pending=-1;advance(w,20);assert.equal(a.body.mode,'edge')}
 }
})
test('convergent flight hits once, with no contact effect when collisions are off',()=>{
 for(const collisions of [false,true]){
   const w=make({collisions})
   w.life.demo(w,9)
   advance(w,60)
   assert.equal(w.pair.hit?.kind,collisions?'空中相撞':undefined)
   assert.equal(w.pair.count,Number(collisions))
   advance(w,195)
   assert.equal(w.events.current,null);released(w)
 }
})
test('fall to stack handoff across 432 combinations of viewport, hats, size and gravity',()=>{
 for(const [cw,ch] of [[1920,1080],[390,840],[3440,1440],[1200,1200]])
 for(const size0 of [40,100,180])for(const size1 of [40,100,180])
 for(const gravity of [40,100,200])for(const hat0 of [false,true])for(const hat1 of [false,true]){
   const w=make({size0,size1,gravity,hat0,hat1})
   w.resize(cw,ch);w.life.demo(w,10)
   advance(w,180)
   assert.equal(w.stack.top,1,JSON.stringify({cw,size0,size1,gravity,hat0,hat1}))
   assert.equal(w.pair.count,1);assert.equal(w.events.current.source,'演练')
   released(w)
 }
})
test('synchronization includes a pause, shared turn and a single leader sprint, with no settings changes',()=>{
 const w=make(),before={...w.cfg}
 w.life.demo(w,6)
 advance(w,94)
 const d=w.actors.map(a=>a.d)
 advance(w,32)
 assert.deepEqual(w.actors.map(a=>a.d),d)
 assert.equal(w.actors[0].phase,w.actors[1].phase)
 advance(w,90)
 assert.deepEqual(w.actors.map(a=>a.dir),[-1,-1])
 advance(w,120)
 assert.ok(w.events.duet.boost[0]>2);assert.equal(w.events.duet.boost[1],1)
 advance(w,26)
 assert.deepEqual(w.cfg,before);released(w)
})
test('sync can be interrupted mid-pause or mid-sprint and natural durations vary',()=>{
 const durations=new Set()
 for(let seed=1;seed<=30;seed++){
   const w=make({seed})
   w.events.play(w,'同步蠕动','自然')
   const t=w.life.sync;durations.add(Math.floor(t))
   assert.ok(t>=4&&t<=10)
   w.life.demo(w,6);advance(w,seed%2?110:335)
   w.pending=1;w.tick();released(w)
 }
 assert.ok(durations.size>=4)
})
test('both roles can squash, spring back and send a giant spinning, with no stuck movement on interrupt',()=>{
 for(const winner of [0,1]){
   const w=make({size0:winner?180:40,size1:winner?40:180})
   w.pair.demo(w,8+winner)
   advance(w,34)
   assert.equal(w.pair.hit.kind,'以小博大')
   assert.ok(w.events.duet.stretch[winner]>0)
   const a=w.actors[winner],d=a.d,b=w.actors[1-winner].body
   advance(w,10)
   assert.ok(w.events.duet.stretch[winner]<0)
   assert.equal(a.d,d)
   if(winner===1){w.pending=0;w.tick();released(w);continue}
   advance(w,75)
   assert.ok(Math.abs(b.angle)>11)
   advance(w,80);released(w)
 }
})
test('upset decorates only a small winner, shares no result rolls with hats or passes',()=>{
 let wins=0,upsets=0,hats=0
 for(let seed=1;seed<=400;seed++){
   const cfg={seed,turn:0,size0:40,size1:180}
   const play=special=>{
     const w=make({...cfg,special})
     w.actors[0].d=700;w.actors[1].d=1190;w.actors[0].dir=1;w.actors[1].dir=-1
     for(let j=0;j<150&&!w.pair.hit;j++)w.tick()
     return w
   }
   const a=play(true),b=play(false)
   assert.equal(a.pair.hit.who,b.pair.hit.who)
   if(a.events.hatRunning){hats++;assert.notEqual(a.pair.hit.kind,'以小博大')}
   if(a.pair.hit.kind==='以小博大'){
     upsets++;assert.equal(a.pair.hit.who,0);assert.equal(b.pair.hit.kind,'以小博大')
   }else assert.equal(a.pair.hit.kind,b.pair.hit.kind)
   if(a.pair.hit.who===0&&!a.events.hatRunning)wins++
   const boundary=make({seed,size0:60,size1:120})
   assert.equal(boundary.events.upset(boundary,0,false),false)
 }
 assert.ok(upsets>0&&wins>upsets&&hats>0)
})
