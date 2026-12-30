import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,edge,paintLimit} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
const sizes=[[800,600],[1366,768],[1080,1920],[5120,1440],[1080,1080],[3840,2160]]
const tick=(w,n)=>{for(let k=0;k<n;k++)w.tick()}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y)
test('display change preserves edge, fractional distance and direction on each wall',()=>{
 for(let j=0;j<4;j++){
   const w=new World(defaults()),a=w.actors[0],dir=a.dir
   a.d=[.37*w.w,w.w+.37*w.h,1.37*w.w+w.h,2*w.w+1.37*w.h][j]
   for(const [width,height] of sizes){
     w.resize(width,height)
     const p=edge(a.d,width,height)
     assert.equal(p.i,j);assert.equal(a.dir,dir)
     near([p.x/width,1-p.y/height,1-p.x/width,p.y/height][j],.37)
   }
 }
})
test('unchanged or temporarily absent screens preserve stack and motion',()=>{
 const w=new World(defaults())
 w.stack.demo(w,1);tick(w,30)
 for(const [x,y] of [[1920,1080],[0,0],[0,720],[Infinity,1200],[1920,NaN]]){
   w.resize(x,y)
   assert.deepEqual([w.w,w.h,w.stack.top,w.actors[0].body.mode],[1920,1080,0,'rider'])
 }
 w.resize(1080,1920)
 assert.equal(w.stack.top,-1)
 assert.equal(w.actors[0].body.mode,'air')
})
test('sleeping pets stay together and asleep across rotations until the pointer wakes them',()=>{
 for(const [show0,show1] of [[true,true],[false,true],[true,false]]){
   const w=new World({...defaults(),show0,show1,size0:180,size1:40})
   w.life.demo(w,7);tick(w,800)
   for(const [width,height] of sizes){
     w.resize(width,height);tick(w,2)
     assert.equal(paintLimit(w),24)
     for(const i of [0,1])if(w.visible(i)){
       const c=circle(w,i)
       assert.equal(w.life.pets[i].kind,'休息')
       assert.ok(c.x>0&&c.x<width&&c.y>0&&c.y<height)
     }
   }
   w.life.pointer(w,{x:10,y:20})
   assert.equal(paintLimit(w),60)
 }
})
test('clockwise and flipped heads stay hittable through corner rolls at extreme sizes',()=>{
 for(const [width,height] of sizes)for(const size0 of [40,180])for(const hat0 of [false,true]){
   const w=new World({...defaults(),size0,hat0,show1:false,autonomy:false})
   w.resize(width,height)
   for(const d of [0,width,width+height,2*width+height]){
     for(let n=-320;n<=320;n+=4){
       w.actors[0].d=d+n*w.unit
       w.actors[0].phase=n/10
       const c=circle(w,0)
       assert.ok(c.x>0&&c.x<width&&c.y>0&&c.y<height)
     }
   }
 }
})
test('a toss keeps its relative position and scaled momentum then settles after a change of display',()=>{
 for(const [width,height] of sizes){
   const w=new World({...defaults(),show1:false,autonomy:false})
   const body=w.actors[0].body
   body.launch(w,0,920,390,260,-500);tick(w,10)
   const {x,y,vx,vy}=body
   w.resize(width,height)
   near(x/1920,body.x/width);near(y/1080,body.y/height)
   near(vx,body.vx/w.unit);near(vy,body.vy/w.unit)
   tick(w,420)
   assert.equal(body.mode,'edge')
 }
})
