import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,edge,readConfig} from '../src/sim.ts'
import {PointerHistory} from '../src/motion.ts'
const tick=(w,n)=>{for(let j=0;j<n;j++)w.tick()}
function lift(w,i){
 const b=w.actors[i].body,p=b.pose(w,i)
 w.drag=i
 b.lift(w,i,{x:p.x+Math.sin(p.angle)*p.sy*255,y:p.y-Math.cos(p.angle)*p.sy*255},p)
 return b
}
function settle(w,i){
 const b=w.actors[i].body
 for(let j=0;j<600&&b.mode!=='edge';j++){
   w.tick()
   const p=b.pose(w,i)
   assert.ok(Object.values(p).every(Number.isFinite))
 }
 assert.equal(b.mode,'edge')
 return edge(w.actors[i].d,w.w,w.h).i
}
test('release samples retain flicks but discard a stopped hand',()=>{
 const h=new PointerHistory()
 for(let t=0;t<=200;t+=10)h.push({x:t,y:200-2*t},t)
 assert.deepEqual(h.velocity(),{x:1000,y:-2000})
 h.push({x:200,y:-200},297)
 assert.deepEqual(h.velocity(),{x:0,y:0})
 h.push({x:200,y:-200},800)
 assert.deepEqual(h.velocity(),{x:0,y:0})
})
test('swing responds to changes of velocity and damps back to idle',()=>{
 const w=new World(defaults()),b=lift(w,0)
 for(let j=1;j<=15;j++){
   b.move(w,0,{x:460+j*32,y:960-j*35});tick(w,1)
 }
 assert.ok(b.angle>.1)
 tick(w,10);assert.ok(b.angle<-.15)
 tick(w,120);assert.ok(Math.abs(b.angle)<.17)
 const angle=b.angle;tick(w,7);assert.notEqual(b.angle,angle)
})
test('stationary hold returns to existing track on all sides',()=>{
 for(const d of [500,2350,3970,5350]){
   const w=new World(defaults());w.actors[0].d=d
   const b=lift(w,0);tick(w,75);b.release(w,0,{x:0,y:0},false);w.drag=-1
   assert.equal(settle(w,0),edge(d,w.w,w.h).i)
   assert.equal(w.actors[0].d,d)
 }
})
test('all four direct snaps and a deliberate throw away from an edge',()=>{
 for(const [expected,p] of [[960,1078],[1919,550],[965,1],[1,550]].entries()){
   const w=new World(defaults()),b=lift(w,1)
   b.move(w,1,{x:p[0],y:p[1]});tick(w,35)
   b.release(w,1,{x:0,y:0},true);w.drag=-1
   assert.equal(b.mode,'snap')
   assert.equal(settle(w,1),expected)
 }
 const w=new World(defaults()),b=lift(w,0)
 b.release(w,0,{x:210,y:-1200},true);w.drag=-1
 assert.equal(b.mode,'air');assert.ok(b.vy<0)
})
test('drop bounces twice with decreasing height, zero bounce stops immediately',()=>{
 for(const bounce of [43,0]){
   const w=new World({...defaults(),bounce}),b=lift(w,1)
   b.move(w,1,{x:930,y:230});tick(w,80)
   b.release(w,1,{x:0,y:0},true);w.drag=-1
   const heights=[0,0,0]
   while(b.mode==='air'&&w.time<6){w.tick();heights[b.bounces]=Math.max(heights[b.bounces],w.h-b.pose(w,1).y)}
   assert.equal(b.bounces,bounce?2:0)
   if(bounce)assert.ok(heights[1]>100&&heights[2]>15&&heights[2]<heights[1]*.3)
   assert.equal(settle(w,1),0)
   const d=w.actors[1].d;tick(w,10);assert.notEqual(w.actors[1].d,d)
 }
})
test('fast throws spin, attach to walls and ceiling, and can be caught in the air',()=>{
 for(const [vx,vy,e] of [[2000,-380,1],[-2000,-380,3],[0,-2200,2]]){
   const w=new World(defaults()),b=w.actors[0].body
   b.launch(w,0,960,540,vx,vy);tick(w,10)
   assert.ok(Math.abs(b.angle)>1)
   assert.equal(settle(w,0),e)
 }
 const w=new World(defaults()),b=w.actors[0].body
 b.launch(w,0,960,540,730,-700);tick(w,12);lift(w,0);tick(w,100)
 assert.equal(b.mode,'held');b.release(w,0,{x:0,y:0},false);w.drag=-1
 assert.equal(settle(w,0),0)
})
test('new settings are optional in v0.1 configs, bounded, and frame independent',()=>{
 assert.equal(readConfig({size1:88}).gravity,100)
 for(const key of ['gravity','swing','bounce','throwPower','snap'])assert.throws(()=>readConfig({[key]:999}))
 for(const size0 of [40,100,180])for(const hat0 of [true,false])for(const gravity of [40,200]){
   const w=new World({...defaults(),size0,hat0,gravity,bounce:75,collisions:false})
   const b=w.actors[0].body;b.launch(w,0,950,360,45,-80)
   tick(w,10);w.resize(1080,1920);assert.equal(settle(w,0),0)
 }
})
test('compression happens on the ground, before takeoff',()=>{
 const w=new World(defaults()),b=w.actors[0].body
 b.launch(w,0,930,245,0,0)
 for(let i=0;i<80&&!b.bounces;i++)w.tick()
 assert.equal(b.bounces,1)
 const height=b.pose(w,0).sy
 tick(w,1)
 const compressed=b.pose(w,0)
 assert.ok(compressed.sy<height*.85)
 assert.ok(Math.abs(compressed.y-w.h)<.01)
 tick(w,5);assert.ok(b.pose(w,0).y<w.h-10)
})
test('same flight at different rendering caps and across grouped logic ticks',()=>{
 const run=fps=>{
   const w=new World({...defaults(),fps}),b=w.actors[1].body
   b.launch(w,1,1320,350,-640,-240)
   for(let j=0;j<fps;j++)tick(w,60/fps)
   return [b.mode,b.x,b.y,b.angle,b.vx,b.vy,b.bounces]
 }
 assert.deepEqual(run(15),run(60))
 assert.deepEqual(run(30),run(60))
})

