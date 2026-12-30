import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,edge} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {fromTop,fromWall,turnChance} from '../src/routes.ts'
import policy from '../desktop/policy.cjs'

const top=(id,l,r,y=620)=>({id,l,r,y,width:r-l,origin:l,height:400})
const A=top('A',250,810),B=top('B',846,1430,632)
function setup(rails,opts={}){
 const w=new World({...defaults(),speed0:150,show1:false,autonomy:false,turn:0,rest:false,...opts})
 const a=w.actors[0],b=a.body
 w.ledges=rails
 const run=n=>{for(let j=0;j<n;j++)w.tick()}
 function until(condition,n=350){
   for(let j=0;j<n&&!condition();j++)w.tick()
   assert(condition(),JSON.stringify([b.mode,b.rail?.id,a.d,b.x,b.y]))
 }
 function land(x,dir=1,y=165){
   a.dir=dir;b.launch(w,0,x,y,0,0)
   until(()=>b.mode==='ledge')
 }
 return {w,a,b,run,until,land}
}
test('75/40/10/10 percent reversal rolls are sampled once per end, then an actual fall',()=>{
 assert.deepEqual([1,2,3,4,20].map(turnChance),[.75,.4,.1,.1,.1])
 for(const rolls of [[.75],[.74,.4],[.74,.39,.1],[.74,.39,.09,.09,.1]]){
   const {w,a,b,until,land}=setup([top('short',340,650)])
   land(495)
   let count=0
   // reverse() also samples the wait before the next autonomous turn.
   w.random=()=>a.turn===.24?.5:rolls[count++]??.99
   until(()=>b.mode==='air',450)
   assert.equal(count,rolls.length)
 }
})
test('approach either side wall from above or below, sample once at 40%, and keep faces in view',()=>{
 for(const right of [false,true])for(const dy of [-1,1])for(const roll of [.399,.4]){
   const l=right?top('wall',980,1920):top('wall',0,945)
   const {w,a,b,run}=setup([l])
   const y=dy===1?355:740
   a.d=right?w.w+w.h-y:2*w.w+w.h+y
   a.dir=right?-dy:dy;a.next=20
   let draws=0
   w.random=()=>{draws++;return roll}
   for(let j=0;j<112;j++){
     run(1)
     const p=circle(w,0)
     assert(p.x>45&&p.x<w.w-45&&p.y>45&&p.y<w.h-45)
   }
   assert.equal(draws,1)
   if(roll<.4){assert.equal(b.rail?.id,'wall');assert.equal(a.dir,right?-1:1)}
   else assert.equal(b.mode,'edge')
 }
})
test('wall exits choose up or down at 50% and do not immediately reenter',()=>{
 for(const right of [false,true])for(const roll of [.499,.5]){
   const {w,a,b,until,land,run}=setup([right?top('wall',980,1920):top('wall',0,945)])
   land(right?1680:240,right?1:-1)
   w.random=()=>roll
   until(()=>b.mode==='link');until(()=>b.mode==='edge')
   const {i,y}=edge(a.d,w.w,w.h)
   assert.equal(i,right?1:3)
   run(20);assert.equal(b.mode,'edge')
   assert.equal(Math.sign(edge(a.d,w.w,w.h).y-y),roll<.5?-1:1)
 }
})
test('nearby tops connect in both directions without a jump or voice, then the new support moves normally',()=>{
 for(const dir of [1,-1]){
   const {w,a,b,until,land,run}=setup([A,B])
   land(dir>0?650:1030,dir)
   until(()=>b.mode==='link')
   let prev=circle(w,0)
   for(let k=0;k<70&&b.mode==='link';k++){
     run(1)
     const p=circle(w,0)
     assert(Math.hypot(p.x-prev.x,p.y-prev.y)<12)
     prev=p
   }
   const dest=dir>0?B:A
   assert.equal(b.rail?.id,dest.id);assert.equal(a.dir,dir)
   const x=a.d
   w.ledges=[top(dest.id,dest.l+40,dest.r+40,dest.y+20)]
   assert.equal(a.d,x+40)
   assert.equal(b.windowInput(w,0,30,30),undefined)
 }
})
test('a new top has its own visit counter',()=>{
 const {w,a,b,land,until}=setup([A,B])
 land(455,-1);w.random=()=>.5
 until(()=>a.dir===1);until(()=>b.rail?.id==='B');until(()=>a.dir===-1)
 assert.equal(b.rail.id,'B')
})
test('no voluntary crossing to distant, narrow, tall, moving or occluded ledges',()=>{
 const {w}=setup([A])
 const route=()=>fromTop(w,A,1,.466,true)
 for(const bad of [top('B',900,1450),top('B',810,1460,520),top('B',810,940),top('A',810,1460)]){
   w.ledges=[A,bad];w.time++
   assert.equal(route(),undefined)
 }
 w.ledges=[A,B];w.ledges=[A,{...B,y:B.y+2}]
 assert.equal(route(),undefined)
 w.time+=.16;assert.equal(route().rail.id,'B')
 const frames=[{id:'front',left:810,right:846,top:120,bottom:900,normal:true},
   {id:'A',left:250,right:846,top:620,bottom:910,normal:true},
   {id:'B',left:846,right:1430,top:620,bottom:922,normal:true}]
 w.ledges=policy.ledges(frames,{x:0,y:0,width:1920,height:1080},1);w.time++
 assert.equal(fromTop(w,w.ledges[0],1,.466,true),undefined)
})

// Approximate physical bounds from 130401 at 150% DPI. The front window
// starts below the Explorer top, so both visible x intervals overlap.
function recording(){
 const frames=[
   {id:'note',normal:true,left:1823,right:2523,top:385,bottom:1270},
   {id:'explorer',normal:true,left:610,right:2008,top:350,bottom:1340}
 ]
 const scene=setup(policy.ledges(frames,{x:0,y:0,width:2560,height:1440},1.5),{size0:75})
 scene.w.resize(1707,960)
 scene.w.random=()=>.95
 return scene
}
test('130401: the 37 px gap to the right wall permits exit and entry',()=>{
 const {w,b,a,land,until}=recording()
 land(2140/1.5)
 until(()=>b.mode==='link');until(()=>b.mode==='edge')
 assert.equal(edge(a.d,w.w,w.h).i,1)
 w.random=()=>.39
 const s=.466*.75*w.unit
 const start=385/1.5-350*s
 assert.equal(fromWall(w,w.w+w.h-start+1,-1,2,s,true)?.rail?.id,'note')
})
test('130401: climb from Notepad to Explorer, and slide down in reverse without backtracking',()=>{
 for(const dir of [-1,1]){
   const {w,b,a,land,until,run}=recording()
   land((dir<0?2140:1580)/1.5,dir,110)
   assert.equal(b.rail.id,dir<0?'note':'explorer')
   until(()=>b.mode==='link')
   let prev=circle(w,0)
   for(let j=0;j<65&&b.mode==='link';j++){
     run(1)
     const p=circle(w,0)
     assert((p.x-prev.x)*dir>0)
     assert(Math.hypot(p.x-prev.x,p.y-prev.y)<10)
     prev=p
   }
   assert.equal(b.rail?.id,dir<0?'explorer':'note')
   assert.equal(a.dir,dir)
   assert(dir<0?a.d<1823/1.5:a.d>2008/1.5)
 }
})
test('only forward space counts, even with a wide overlapping top',()=>{
 const {w}=setup([A])
 for(const l of [top('inside',320,740,610),top('sliver',430,865,590)]){
   w.ledges=[A,l]
   assert.equal(fromTop(w,A,1,.466,true),undefined)
 }
})
test('step height and distance to the wall scale with the individual pet',()=>{
 for(const s of [.1864,.3495,.8388])for(const hat of [false,true]){
   const {w}=setup([A])
   const src=top('base',100,810)
   for(const delta of [-1,1]){
     const neighbor=top('neighbor'+delta,745,1550,620+(hat?460:370)*s*.4+delta)
     w.ledges=[src,neighbor]
     assert.equal(!!fromTop(w,src,1,s,hat),delta<0)
     const wall=top('near'+delta,150*s+delta,950)
     w.ledges=[wall]
     assert.equal(!!fromTop(w,wall,-1,s,hat),delta<0)
   }
 }
})
test('target pulled away before takeoff stays on A, mid-gap falls, and a mouse pickup takes priority',()=>{
 for(const at of ['start','gap','grab','closed']){
   const {w,b,a,until,land,run}=setup([A,B])
   land(645);until(()=>b.mode==='link')
   if(at==='gap'||at==='grab')until(()=>b.x>A.r+5)
   if(at==='grab')b.lift(w,0,circle(w,0),b.pose(w,0))
   w.ledges=at==='closed'?[]:[A,top('B',1120,1730,720)]
   if(at==='start'){
     run(22);assert.equal(b.rail?.id,'A');assert.equal(a.dir,-1)
   }else if(at==='grab')assert.equal(b.mode,'held')
   else assert.equal(b.mode,'air')
 }
})
test('disabling ledges mid-turn returns to the same wall, zero speed stays put',()=>{
 const {w,a,b,until,land,run}=setup([top('left',0,760)])
 a.dir=1;a.d=2*w.w+w.h+400;w.random=()=>.1
 until(()=>b.mode==='link')
 w.ledges=[];run(20)
 assert.equal(b.mode,'edge');assert.equal(edge(a.d,w.w,w.h).i,3)
 w.ledges=[A,B];w.cfg.speed0=0
 land(730);run(600);assert.equal(b.rail.id,'A');assert.equal(a.d,730)
})
