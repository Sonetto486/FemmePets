import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,step,readConfig} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
const tick=(w,n)=>{for(let j=0;j<n;j++)w.tick()}
test('rest uses real visible seconds, gathers and wakes without a collision',()=>{
 for(const rate of [.1,1,10]){
   const w=new World({...defaults(),rate,restSeconds:30})
   w.life.clock(w,29);w.tick();assert.equal(w.life.resting,false)
   w.life.clock(w,1);w.tick();assert.ok(w.life.resting)
   tick(w,1800);assert.ok(w.life.pets.every(p=>p.kind==='休息'))
   assert.equal(w.pair.count,0)
   assert.ok(Math.abs(w.actors[0].d-w.actors[1].d)<260)
   w.life.pointer(w,{x:890,y:340});tick(w,15)
   assert.ok(!w.life.resting);assert.ok(w.life.pets.every(p=>!p.depth))
 }
})
test('peek moves only while fully hidden, then returns and is grabbable',()=>{
 const w=new World(defaults());w.life.demo(w,1)
 const start=w.actors[1].d
 tick(w,88);assert.equal(w.actors[1].d,start)
 tick(w,24);assert.notEqual(w.actors[1].d,start);assert.ok(w.life.pets[1].depth>1)
 tick(w,103);assert.equal(w.life.pets[1].kind,'');assert.equal(w.life.pets[1].depth,0)
 assert.equal(w.pair.count,0)
})
test('grabbing a peeking pet interrupts its relocation',()=>{
 const w=new World(defaults());w.life.demo(w,1);tick(w,23)
 const b=w.actors[1].body,where=w.actors[1].d
 w.drag=1;b.lift(w,1,circle(w,1),b.pose(w,1));tick(w,240)
 assert.equal(b.mode,'held');assert.equal(w.life.pets[1].kind,'');assert.equal(w.actors[1].d,where)
})
test('wall falls launch inwards, double fall spins and returns',()=>{
 for(const n of [2,3,4,5]){
   const w=new World(defaults());w.life.demo(w,n)
   const b=w.actors[n===2?0:1].body
   assert.equal(b.mode,'air');assert.notEqual(b.spin,0)
   if(n===2)assert.ok(b.vx>0)
   if(n===3)assert.ok(b.vx<0)
   if(n===5)assert.ok(w.actors.every(a=>a.body.mode==='air'))
   for(let k=0;k<175&&w.actors.some(a=>a.body.mode!=='edge');k++)w.tick()
   assert.ok(w.actors.every(a=>a.body.mode==='edge'))
 }
})
test('Femme notices a nearby cursor, then ignores jitter during cooldown',()=>{
 const w=new World({...defaults(),interest:100})
 const a=w.actors[1]
 w.life.pointer(w,{x:a.d+320,y:w.h-50});w.tick()
 assert.equal(a.dir,1);assert.ok(w.life.pets[1].look>0)
 w.life.pointer(w,{x:a.d-320,y:w.h-50});tick(w,53)
 assert.equal(a.dir,1)
})
test('pause is finite and synchronized crawl maintains spacing',()=>{
 const w=new World(defaults());w.life.demo(w,0)
 const d=w.actors[1].d;tick(w,40);assert.equal(w.actors[1].d,d)
 tick(w,150);assert.notEqual(w.actors[1].d,d)
 w.life.demo(w,6);const gap=w.actors[1].d-w.actors[0].d
 tick(w,115);assert.ok(Math.abs(w.actors[1].d-w.actors[0].d-gap)<.001)
 assert.equal(w.actors[0].phase,w.actors[1].phase)
})
test('autonomy can be disabled on legacy configs, all ranges validated',()=>{
 const w=new World(readConfig({autonomy:false}))
 w.life.clock(w,999);tick(w,5000)
 assert.equal(w.life.resting,false);assert.equal(w.life.last,'等待第一次自主行为')
 assert.throws(()=>readConfig({restSeconds:0}))
})
test('long runs on varied screens retain finite poses and wake up',()=>{
 for(const [width,height] of [[1920,1080],[1080,1920],[3440,1440]]){
   const w=new World({...defaults(),size0:40,size1:180})
   w.resize(width,height)
   for(let n=0;n<30000;n++){
     if(n%7000===0)w.life.pointer(w,{x:100,y:300})
     w.life.clock(w,step);w.tick()
     for(const i of [0,1]){
       const {x,y,angle}=circle(w,i)
       assert.ok(Number.isFinite(x+y+angle))
     }
   }
 }
})
for(const free of [0,1]){
 const held=1-free
 const hold=w=>{
   const b=w.actors[held].body
   b.lift(w,held,circle(w,held),b.pose(w,held))
   w.drag=held
   b.move(w,held,{x:w.w/2,y:w.h/2})
 }
 test('holding '+held+' lets '+free+' finish hiding, then restores collision',()=>{
   const w=new World(defaults())
   w.life.begin(w,free,'藏猫猫')
   tick(w,15)
   w.pending=held;tick(w,10);w.pending=-1
   assert.ok(w.life.pets[free].age>.4)
   hold(w)
   tick(w,91)
   assert.ok(w.life.pets[free].relocated)
   assert.ok(w.life.isolated)
   assert.equal(w.pair.count,0)
   tick(w,110)
   assert.equal(w.life.isolated,false)
   assert.equal(w.life.pets[free].depth,0)
   assert.equal(w.actors[held].body.mode,'held')
   w.actors[held].body.move(w,held,circle(w,free));w.tick()
   assert.equal(w.pair.hit?.kind,'拖动碰撞')
 })
 test('holding '+held+' does not freeze a pause, cursor interest, cooldown or recovery after a hit',()=>{
   const w=new World(defaults())
   w.life.begin(w,free,'发呆')
   const p=w.life.pets[free]
   p.look=1.4;p.wait=2
   hold(w);tick(w,180)
   assert.equal(p.kind,'');assert.equal(p.look,0)
   assert.ok(p.wait>0&&p.wait<5)
   w.life.begin(w,free,'发呆')
   w.actors[held].body.move(w,held,circle(w,free));tick(w,2)
   assert.equal(w.pair.count,1)
   assert.equal(p.kind,'')
   w.actors[held].body.move(w,held,{x:200,y:150})
   tick(w,240)
   assert.equal(w.actors[free].body.mode,'edge')
   assert.equal(p.wait,0)
 })
 test('while holding '+held+', new solo actions remain possible without starting shared events',()=>{
   const w=new World(defaults())
   hold(w)
   w.life.random=()=>.99
   w.life.next=0;w.events.skip(w)
   w.life.quiet=1000
   w.tick()
   assert.equal(w.life.pets[free].kind,'藏猫猫')
   assert.equal(w.life.pets[held].kind,'')
   assert.equal(w.life.resting,false)
   assert.equal(w.life.sync,0)
 })
}
