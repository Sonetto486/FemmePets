import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {socket} from '../src/hats.ts'

function demo(settings={},offset=0){
 const w=new World({...defaults(),...settings})
 w.pair.demo(w,2)
 for(const a of w.actors)a.d+=offset
 for(let j=0;!w.pair.hit&&j<120;j++)w.tick()
 assert.equal(w.pair.hit?.kind,'双飞')
 return w
}
test('each of four hat choices leaves a double spin, exactly one collision and the right owners',()=>{
 for(const hat0 of [false,true])for(const hat1 of [false,true]){
   const w=demo({hat0,hat1})
   assert.deepEqual(w.hats.flights.map(Boolean),[hat0,hat1])
   for(const [i,a] of w.actors.entries()){
     assert.equal(a.body.mode,'air')
     assert.equal(Math.sign(a.body.spin),i?1:-1)
     assert.equal(Math.sign(a.body.vx),i?1:-1)
   }
   for(let j=0;j<115;j++)w.tick()
   assert.deepEqual(w.hats.flights.map(Boolean),[false,hat1])
   for(let j=0;j<55;j++)w.tick()
   assert.equal(w.hats.active,false)
   assert.equal(w.pair.count,1)
   assert.deepEqual(w.actors.map((a,i)=>a.body.pose(w,i).image),[hat0?0:2,hat1?1:3])
 }
})
test('the two hats have separate arcs and align at the live crown even if picked up',()=>{
 for(const i of [0,1]){
   const w=demo()
   for(let j=0;j<38;j++)w.tick()
   const b=w.actors[i].body,p=b.pose(w,i)
   assert.ok(w.hats.pose(w,i,p).y<circle(w,i).y-130)
   b.lift(w,i,circle(w,i),p);w.drag=i
   const f=w.hats.flights[i]
   while(w.time-f.started<f.duration+.16){
     b.move(w,i,{x:980+130*Math.sin(w.time*4),y:350})
     w.tick()
   }
   const actual=w.hats.pose(w,i,b.pose(w,i)),home=socket(b.pose(w,i),i)
   assert.ok(Math.hypot(actual.x-home.x,actual.y-home.y)<2)
   assert.ok(Math.abs(actual.angle-home.angle)<.02)
   for(let j=0;j<25;j++)w.tick()
   assert.equal(b.mode,'held')
   assert.equal(w.hats.active,false)
 }
})
test('all edges, opposite sizes and gravity extremes leave no stale or invalid transforms',()=>{
 for(const offset of [0,1500,3000,4500])for(const gravity of [40,200])for(const size0 of [40,180]){
   const w=demo({gravity,size0,size1:220-size0},offset)
   for(let j=0;j<227;j++){
     for(const [i,a] of w.actors.entries()){
       const p=w.hats.pose(w,i,a.body.pose(w,i))
       if(p)assert.ok(Object.values(p).every(Number.isFinite))
     }
     w.tick()
   }
   assert.equal(w.hats.active,false)
 }
})
test('disabling a single hat, resizing, resetting or changing demos clears only applicable flights',()=>{
 const w=demo()
 w.cfg.hat0=false;w.tick()
 assert.deepEqual(w.hats.flights.map(Boolean),[false,true])
 w.cfg.hat0=true;w.tick()
 assert.equal(w.hats.flights[0],null)
 for(const stop of [w=>w.resize(800,600),w=>w.reset(),w=>w.pair.demo(w,0)]){
   const v=demo()
   stop(v);assert.equal(v.hats.active,false)
 }
})
test('single, counter, drop and passing encounters never generate orphan hats',()=>{
 for(const n of [0,1,3,4,5,6]){
   const w=new World(defaults())
   w.pair.demo(w,n)
   for(let j=0;j<120;j++){w.tick();assert.equal(w.hats.active,false)}
   assert.ok(w.pair.hit)
 }
})
test('a fast ceiling spin does not flip the brim while crossing the angle boundary',()=>{
 const w=demo({gravity:200},3000),last=[]
 for(let j=0;j<118;j++){
   for(const [i,a] of w.actors.entries()){
     const cap=w.hats.pose(w,i,a.body.pose(w,i))
     if(!cap)continue
     const delta=cap.angle-(last[i]??cap.angle)
     assert.ok(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<.55)
     last[i]=cap.angle
   }
   w.tick()
 }
})
test('only a hard airborne collision launches hats',()=>{
 for(const speed of [170,800]){
   const w=new World(defaults())
   for(const [i,a] of w.actors.entries())a.body.launch(w,i,960+(i?1:-1)*130,300,(i?-1:1)*speed,0)
   for(let j=0;j<18&&!w.pair.hit;j++)w.tick()
   assert.equal(w.pair.hit?.kind,'空中相撞')
   assert.equal(w.hats.active,speed===800)
 }
})

