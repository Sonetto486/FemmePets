import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,corner,edge,nearest,readConfig} from '../src/sim.ts'
test('seed and different draw rates lead to same actors',()=>{
 const a=new World(defaults()),b=new World(defaults())
 for(let j=0;j<6000;j++)a.tick()
 for(let i=0;i<1500;i++)for(let j=0;j<4;j++)b.tick()
 assert.deepEqual(a.actors,b.actors)
})
test('holding does not move the selected character',()=>{
 const w=new World(defaults()),d=w.actors[0].d
 w.pending=0
 for(let j=0;j<900;j++)w.tick()
 assert.equal(w.actors[0].d,d)
 w.drag=0;w.pending=-1;w.tick()
 assert.equal(w.actors[0].d,d)
 w.reset();w.tick();assert.notEqual(w.actors[0].d,d)
})
test('all four corner transitions are continuous',()=>{
 for(const [w,h] of [[1920,1080],[1080,1920],[5120,1440]]){
   const r=175
   for(const d of [0,w,w+h,2*w+h]){
     for(const x of [d-r,d,d+r]){
       const a=corner(x-1e-5,w,h,r),b=corner(x+1e-5,w,h,r)
       assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<.001)
       assert.ok(Math.abs(Math.cos(a.angle)-Math.cos(b.angle))<.001)
       assert.ok(Math.abs(Math.sin(a.angle)-Math.sin(b.angle))<.001)
     }
     const p=corner(d,w,h,r)
     assert.ok(Math.min(p.x,p.y,w-p.x,h-p.y)>50)
   }
 }
})
test('nearest edge and config validation',()=>{
 for(const [i,[x,y]] of [[50,90],[90,50],[50,10],[10,50]].entries())assert.equal(edge(nearest(x,y,100,100),100,100).i,i)
 assert.throws(()=>readConfig({size0:1e7}))
 assert.throws(()=>readConfig({speed0:NaN}))
 assert.deepEqual(readConfig(defaults()),defaults())
})
