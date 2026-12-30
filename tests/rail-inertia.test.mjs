import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {RailInertia} from '../src/railInertia.ts'

const shelf=(x,y=640)=>({id:'w',l:x,r:x+1200,y,origin:x,width:1200,height:390})
function setup(overrides={}){
 const w=new World({...defaults(),show1:false,speed0:0,speed1:0,collisions:false,...overrides})
 const run=n=>{for(let j=0;j<n;j++)w.tick()}
 w.ledges=[shelf(250)]
 for(const [i,a] of w.actors.entries())if(w.visible(i))a.body.launch(w,i,710+i*320,200,0,0)
 run(75)
 const sample=(x,y,t)=>{
   w.ledges=[shelf(250+x,640+y)]
   w.actors.forEach((a,i)=>a.body.windowInput(w,i,t+1,t))
 }
 const stop=t=>w.actors.forEach((a,i)=>a.body.windowInput(w,i,t))
 const drag=(x,y)=>{for(let j=0;j<=4;j++){sample(j*x,j*y,j*16);run(1)}}
 return {w,a:w.actors[0],b:w.actors[0].body,run,sample,stop,drag}
}
test('slow drags retain position, medium stops coast once even with crawl speed zero',()=>{
 for(const dx of [3,12,-12]){
   const {a,b,drag,stop,run}=setup()
   drag(dx,0)
   assert.equal(b.mode,'ledge')
   const x=a.d
   stop(116);run(60)
   assert.equal(b.mode,'ledge')
   if(dx===3)assert.equal(a.d,x)
   else assert((a.d-x)*Math.sign(dx)>10&&Math.abs(a.d-x)<25)
   const end=a.d
   stop(250);run(30);assert.equal(a.d,end)
   assert.equal(b.railTilt,0)
 }
})
test('quick stop throws both passengers in the travel direction, independent of playback speed',()=>{
 for(const rate of [.25,1,2])for(const dx of [-24,24]){
   const {w,drag,stop,run}=setup({rate,show1:true})
   drag(dx,0);stop(100)
   assert(w.actors.every(a=>a.body.mode==='ledge'))
   stop(115)
   for(const a of w.actors){
     assert.equal(a.body.mode,'air')
     assert(a.body.vx*dx>0&&a.body.vy<0&&a.body.spin*dx>0)
   }
   run(6);assert(w.actors.every(a=>a.body.mode==='air'))
   run(125);assert(w.actors.every(a=>['edge','ledge'].includes(a.body.mode)))
 }
})
test('abrupt reversal throws forward instead of following the return',()=>{
 const {b,drag,sample}=setup()
 drag(17,0);sample(48,0,80)
 assert.equal(b.mode,'air');assert(b.vx>0)
})
test('upward lift launches on stop while a fast pull down yields a catchable fall',()=>{
 const up=setup()
 up.drag(0,-20);assert.equal(up.b.mode,'ledge')
 up.stop(115);assert(up.b.vy<-850)
 const down=setup()
 down.drag(0,28)
 assert.equal(down.b.mode,'air');assert(down.b.vy>0)
 down.run(55);assert.equal(down.b.mode,'ledge')
 assert.equal(down.b.rail.id,'w')
})
test('resizing, clipping, isolated jumps and stale samples never throw',()=>{
 for(const make of [
   j=>({...shelf(250,640-j*30),height:390+j*30}),
   j=>({...shelf(250),l:250+j*30}),
   j=>({...shelf(250+j*30),width:1200-j*30}),
   j=>shelf(j===4?410:250)
 ]){
   const v=new RailInertia()
   for(let j=0;j<=4;j++)assert.equal(v.record(make(j),j*16,1),undefined)
   assert.equal(v.settle(120),undefined)
 }
 const stale=new RailInertia()
 for(let j=0;j<=4;j++)stale.record(shelf(250+j*30),j*16,1)
 assert.equal(stale.settle(300),undefined)
})
test('one physical pixel of DPI rounding cannot erase a real reversal',()=>{
 const v=new RailInertia()
 for(let j=0;j<6;j++){
   const rail={...shelf(230+j*16),width:1288+j%2/1.5,height:246+(j+1)%2/1.5}
   assert.equal(v.record(rail,j*16,960/1080),undefined)
 }
 const kick=v.record({...shelf(292),width:1288,height:246},96,960/1080)
 assert.equal(kick.kind,'fling')
 assert(kick.vx>0)
})
test('a press, disabled ledges or suspension cancels a pending throw',()=>{
 for(const action of ['press','close','pause','late']){
   const {w,b,stop,drag}=setup()
   drag(26,0)
   if(action==='press')w.pending=0
   if(action==='close')w.ledges=[]
   if(action==='pause')b.resetWindowMotion()
   if(action==='late')b.windowInput(w,0,160,65)
   stop(120)
   assert.equal(b.vx,0);assert(b.vy>=0)
 }
})
test('gentle braking and ordinary direction changes leave the pet on the window',()=>{
 const {b,drag,sample,stop,run}=setup()
 drag(24,0)
 let x=96,t=64
 for(const dx of [18,12,8,5,3,1,-2,-4]){sample(x+=dx,0,t+=16);run(1)}
 stop(t+60);run(30);assert.equal(b.mode,'ledge')
})
