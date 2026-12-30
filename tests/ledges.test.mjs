import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import policy from '../desktop/policy.cjs'
const shelf={id:'a',l:250,r:1420,y:630}
const floor={id:'b',l:0,r:1920,y:860}
function scene(config={},rails=[shelf]){
 const w=new World({...defaults(),show1:false,speed0:100,...config})
 w.ledges=rails
 const a=w.actors[0],b=a.body
 a.dir=1
 const run=n=>{for(let j=0;j<n;j++)w.tick()}
 return {w,a,b,run,drop:(x=690,y=220,vy=0)=>b.launch(w,0,x,y,0,vy)}
}
test('Native top edges respect Z-order, taskbar offset, scaling and clipping',()=>{
 const work={x:60,y:30,width:1800,height:1200}
 const panels=[
   {id:'front',normal:true,left:510,right:960,top:330,bottom:980},
   {id:'back',normal:true,left:0,right:2200,top:630,bottom:1200},
   {id:'covered',normal:true,left:300,right:960,top:670,bottom:1080}
 ]
 assert.deepEqual(policy.ledges(panels,work,1.5),[
   {id:'front',l:300,r:600,y:200,origin:300,width:300,height:650/1.5},
   {id:'back',l:0,r:300,y:400,origin:-40,width:2200/1.5,height:570/1.5},
   {id:'back',l:600,r:1200,y:400,origin:-40,width:2200/1.5,height:570/1.5}
 ])
})
test('Never invent a ledge on the clipped edge of a window above the desktop',()=>{
 assert.deepEqual(policy.ledges([{normal:true,left:0,right:1000,top:-30,bottom:600},
   {normal:true,left:45,right:900,top:100,bottom:670}],{x:0,y:0,width:1800,height:1200},1),[])
})
test('Drop, crawl, turn once, slide off, and land on another window',()=>{
 const {a,b,drop,run,w}=scene({},[shelf,floor])
 w.random=()=>.5 // First end turns, second end drops.
 drop();run(50)
 assert.equal(b.mode,'ledge');assert.equal(b.rail.id,'a')
 const x=a.d;run(10);assert(a.d>x)
 run(260);assert.equal(a.dir,-1)
 run(450);assert.equal(b.rail?.id,'b')
})
test('One-way top lets an upward throw through, catches the return',()=>{
 const {b,drop,run}=scene()
 drop(800,815,-1400);run(18)
 assert.equal(b.mode,'air');assert(b.y<510)
 run(80);assert.equal(b.mode,'ledge')
})
test('High-speed downward sweeps hit the first top even with low frame rates',()=>{
 const {b,drop,run}=scene({frameLimit:30},[shelf,floor])
 drop(800,430,9000);run(2);assert.equal(b.rail.id,'a')
})
test('Passing through a side or under a window does not stick',()=>{
 const {b,w,run}=scene()
 b.launch(w,0,130,710,1200,10);run(12)
 assert.equal(b.mode,'air');assert(b.x>250)
 run(90);assert.equal(b.mode,'edge')
})
test('Insufficient clearance or width depends on current pet size',()=>{
 const small={id:'x',l:550,r:790,y:340}
 for(const size0 of [40,180]){
   const {b,drop,run}=scene({size0},[small])
   drop(670,90);run(65)
   assert.equal(b.rail?.id,size0===40?'x':undefined)
 }
})
test('Cover, close or disable a window during landing or walking',()=>{
 for(const n of [34,72]){
   const {b,w,drop,run}=scene()
   drop();run(n);assert(b.rail)
   w.ledges=[];run(1);assert.equal(b.mode,'air')
   run(120);assert.equal(b.mode,'edge')
 }
})
test('The mouse can pick up and replace a pet, or take it away',()=>{
 const {b,w,drop,run}=scene()
 drop();run(55)
 const c=circle(w,0)
 b.lift(w,0,c,b.pose(w,0));run(20)
 assert.equal(b.mode,'held');assert(!b.rail)
 b.move(w,0,{x:850,y:630});b.release(w,0,{x:0,y:0},true);run(25)
 assert.equal(b.mode,'ledge')
 b.lift(w,0,circle(w,0),b.pose(w,0));b.move(w,0,{x:1650,y:460})
 b.release(w,0,{x:0,y:0},true);run(160)
 assert.equal(b.mode,'edge')
})
test('Speed zero, settings changes, rest lock and hiding cannot strand a pet',()=>{
 const {b,w,drop,run,a}=scene({speed0:0})
 drop();run(90);const x=a.d
 run(300);assert.equal(a.d,x);assert.equal(b.mode,'ledge')
 w.cfg.show0=false;w.visibilityChanged();assert(!a.body.rail)
 w.cfg.show0=true;w.visibilityChanged()
 a.body.launch(w,0,640,220,0,0);run(60);assert(a.body.rail)
 w.cfg.restLock=true;w.syncRest();run(25)
 assert(!a.body.rail);assert(w.life.resting)
})
test('Two pets can approach on the same window without false floor collisions',()=>{
 const {w,b,run,drop}=scene({show1:true,passChance:0,clashChance:100})
 const other=w.actors[1]
 other.dir=-1;other.body.launch(w,1,1250,240,0,0);drop(500)
 run(50);assert.equal(b.mode,'ledge');assert.equal(other.body.mode,'ledge')
 run(125);assert(w.pair.count>0)
})

const move=(f,x,y)=>({...f,l:f.l+x,r:f.r+x,origin:(f.origin??f.l)+x,width:f.width??f.r-f.l,y:f.y+y})
test('A moving frame carries both walkers in x and y without changing crawl speed',()=>{
 const {w,a,b,drop,run}=scene({show1:true,speed1:0,collisions:false})
 const second=w.actors[1]
 drop(650);second.body.launch(w,1,1050,220,0,0)
 run(64)
 const x=a.d,other=second.d
 for(let j=1;j<=90;j++){
   const dx=210*Math.sin(j*.09),dy=185*Math.sin(j*.18)
   w.ledges=[move(shelf,dx,dy)]
   run(1)
   assert.equal(b.mode,'ledge')
   assert.equal(second.body.mode,'ledge')
   assert(Math.abs(a.d-x-dx-j*156/60)<.001)
   assert(Math.abs(second.d-other-dx)<.001)
   assert(Math.abs(b.pose(w,0).y-(shelf.y+dy))<4)
 }
})
test('The window moves during landing, slow motion and long press without double drift',()=>{
 const {w,a,b,drop,run}=scene({rate:.25,speed0:0})
 drop();run(33);assert.equal(b.mode,'snap')
 const before=circle(w,0)
 w.ledges=[move(shelf,75,-90)]
 const after=circle(w,0)
 assert(Math.abs(after.x-before.x-75)<.001)
 assert(Math.abs(after.y-before.y+90)<.001)
 run(25);assert.equal(b.mode,'ledge')
 w.pending=0
 w.ledges=[move(shelf,132,46)]
 assert.equal(a.d,822)
 w.pending=-1;run(12);assert.equal(a.d,822)
 b.lift(w,0,circle(w,0),b.pose(w,0))
 const held=circle(w,0)
 w.ledges=[move(shelf,210,90)]
 assert.deepEqual(circle(w,0),held)
})
test('Resizing or clipping the same top never drags a stationary pet sideways',()=>{
 const {w,a,b,drop,run}=scene({speed0:0})
 drop();run(55)
 w.ledges=[{...shelf,origin:250,width:1170,l:410}]
 run(2);assert.equal(a.d,690)
 w.ledges=[{...shelf,origin:470,width:950,l:470}]
 run(2);assert.equal(a.d,690)
 w.ledges=[{...shelf,origin:470,width:950,l:735}]
 run(1);assert.equal(b.mode,'air')
})
test('A pet leaving an end can be caught twice by the same actual window',()=>{
 const rail={id:'same',l:520,r:940,y:470,width:420,origin:520}
 const {w,b,drop,run}=scene({speed0:150},[rail])
 w.random=()=>.5
 drop(720,200)
 for(let cycle=0;cycle<2;cycle++){
   run(60);assert.equal(b.mode,'ledge')
   for(let j=0;j<250&&b.mode==='ledge';j++)run(1)
   assert.equal(b.mode,'air');run(3)
   assert.equal(b.mode,'air')
   const next=move(w.ledges[0],b.x-(w.ledges[0].l+210),160)
   w.ledges=[next]
   run(12);assert.equal(b.mode,'air')
   w.ledges=[move(next,0,-130)]
   run(1);assert.equal(b.rail?.id,rail.id)
   assert.equal(b.mode,'snap')
   w.ledges=[rail]
 }
})
test('A rising top catches between samples even when both endpoints miss',()=>{
 const {w,b,drop,run}=scene({speed0:0})
 drop(800,420,100)
 w.ledges=[move(shelf,0,-190)]
 w.ledges=[shelf]
 run(1);assert.equal(b.rail?.id,'a')
 assert.equal(w.ledgeHistory.length,0)
 run(20);assert.equal(b.mode,'ledge')
})
test('No catch from the underside, a retreating top, or a sideways sweep after crossing',()=>{
 const {w,b,drop,run}=scene()
 drop(810,650,130)
 w.ledges=[move(shelf,0,230)];run(1);assert.equal(b.mode,'air')
 drop(830,740,1000);w.ledges=[move(shelf,0,340)];run(1);assert.equal(b.mode,'air')
 w.ledges=[shelf];drop(1530,510,3000)
 w.ledges=[move(shelf,320,0)];run(1);assert.equal(b.mode,'air')
})
test('Short protection disarms on real vertical separation, not while scraping the lip',()=>{
 const {w,b,drop,run}=scene({speed0:0})
 drop();run(60)
 w.ledges=[];run(1)
 w.ledges=[move(shelf,0,36)];run(1)
 w.ledges=[move(shelf,0,-20)];run(1)
 assert.equal(b.mode,'snap')
})
