import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {socket} from '../src/hats.ts'
import {VoicePlayer} from '../src/voice.ts'
import {WindowLifts} from '../src/railInertia.ts'

const ledge=(x=250,y=790,width=1420,id='desk')=>({l:x,r:x+width,y,origin:x,width,height:230,id})
function setup(cfg={},rails=[ledge()]){
 const w=new World({...defaults(),size0:75,size1:75,rest:false,speed0:0,speed1:0,interest:0,...cfg})
 w.ledges=rails
 const body=i=>w.actors[i].body
 const run=n=>{for(let j=0;j<n;j++)w.tick()}
 const until=(fn,n=260)=>{for(let j=0;j<n&&!fn();j++)w.tick();assert(fn())}
 function land(i,x=920){
   body(i).launch(w,i,x,170,0,0)
   until(()=>body(i).mode==='ledge')
 }
 function grab(i){
   w.pending=i;run(2)
   const b=body(i)
   b.lift(w,i,circle(w,i),b.pose(w,i));w.pending=-1;w.drag=i
   return b
 }
 function release(){
   body(w.drag).release(w,w.drag,{x:0,y:0},true);w.drag=-1
 }
 function stack(base=0){
   const i=1-base
   land(base)
   const c=circle(w,base)
   w.pair.clear() // Start the sweep at the airborne spawn, not at the bottom wall.
   body(i).launch(w,i,c.x,c.y-c.r-circle(w,i).r-5,0,520)
   w.stack.forceNext=true;run(20)
   assert.equal(w.stack.top,i)
 }
 return {w,body,run,until,land,grab,release,stack}
}

test('window landings use the same natural, toss and gentle probabilities once per contact',()=>{
 for(const i of [0,1])for(const voiceMode of [1,3])for(const kind of ['natural','throw','gentle']){
   for(const good of [true,false]){
     const {w,land,body,run}=setup({voiceMode})
     const chance=w.behavior[{natural:'stack',throw:'toss',gentle:'gentle'}[kind]]
     if(!good&&chance===1)continue
     land(1-i)
     const c=circle(w,1-i)
     w.pair.clear()
     w.stack.random=()=>chance-(good?.001:0)
     body(i).launch(w,i,c.x,c.y-c.r-circle(w,i).r-4,0,520)
     body(i).drop=kind;run(8)
     assert.equal(w.stack.top,good?i:-1)
     assert.equal(w.pair.count,1)
   }
 }
})

test('gentle placement pauses the lower walker, then attaches with a single interactive duet',()=>{
 for(const base of [0,1]){
   const i=1-base,{w,land,run,grab,release}=setup()
   land(base);const b=grab(i),v=new VoicePlayer([],false),heard=[]
   v.request=(_,role)=>heard.push(role)
   const c=circle(w,base)
   b.move(w,i,{x:b.x,y:c.y-w.stack.gap(w,i)-65});run(5)
   b.move(w,i,{x:c.x,y:c.y-w.stack.gap(w,i)-25})
   w.cfg[base?'speed1':'speed0']=100
   run(25);assert.equal(w.actors[base].d,920)
   w.stack.forceNext=true;release();assert.equal(b.drop,'gentle')
   for(let j=0;j<45;j++){w.tick();v.observe(w)}
   assert.equal(w.stack.top,i);assert.deepEqual(heard,[2])
   grab(i);assert.equal(w.stack.top,-1);assert.equal(w.actors[base].body.mode,'ledge')
 }
})

test('carry a stack onto a window, translate between ticks and catch on the next lower window',()=>{
 for(const base of [0,1]){
   const {w,body,run,grab,release,until}=setup()
   w.stack.demo(w,base);run(25)
   const b=grab(base)
   b.move(w,base,{x:970,y:570});run(20);release()
   until(()=>b.mode==='ledge')
   assert.equal(w.stack.base,base)
   const before=circle(w,1-base)
   w.ledges=[ledge(335,735)]
   const after=circle(w,1-base)
   assert.equal(after.x-before.x,85);assert.equal(after.y-before.y,-55)
   w.ledges=[ledge(250,970,1420,'lower')]
   assert.equal(b.mode,'air')
   until(()=>b.mode==='ledge');assert.equal(b.rail.id,'lower')
   assert.equal(w.stack.base,base)
   w.ledges=[];until(()=>b.mode==='edge');assert.equal(w.stack.base,base)
   assert.equal(body(1-base).mode,'rider')
 }
})

test('a tiny base turns under a giant on a short window and lets go on timeout',()=>{
 const {w,stack,body,run}=setup({size0:40,size1:180},[ledge(730,790,390)])
 stack()
 w.cfg.speed0=300
 let turns=0,dir=w.actors[0].dir
 for(let k=0;k<345;k++){
   run(1)
   if(w.actors[0].dir!==dir){turns++;dir=w.actors[0].dir}
   assert.equal(body(0).mode,'ledge')
   assert(circle(w,1).y<circle(w,0).y)
 }
 assert(turns>4);w.stack.left=.01;run(1)
 assert.equal(w.stack.top,-1);assert.equal(body(1).mode,'air')
})

test('low ceilings, collisions off, hidden pets and sleep do not strand a rider',()=>{
 for(const action of ['low','disabled','hide','rest']){
   const {w,stack,body,run}=setup()
   stack()
   if(action==='low')w.ledges=[ledge(250,245)]
   if(action==='disabled')w.cfg.collisions=false
   if(action==='hide'){w.cfg.show0=false;w.visibilityChanged()}
   if(action==='rest'){w.cfg.restLock=true;w.syncRest()}
   run(2);assert.equal(w.stack.top,-1)
   assert.notEqual(body(1).mode,'rider')
 }
})

test('a window flick splits a stack and both leave without a second rider call',()=>{
 for(const i of [0,1]){
   const {w,stack,run,body}=setup()
   stack(i)
   const lifts=new WindowLifts()
   for(let k=0;k<3;k++){
     const frames=[ledge(250,790-k*64)]
     lifts.record(frames,k*16,w.unit);w.ledges=frames
     const cue=body(i).windowInput(w,i,k*16,k*16)
     assert.equal(cue,k===2?'first':undefined)
     run(1)
   }
   assert.equal(w.stack.top,-1);assert.equal(w.stack.ejected,-1)
   for(const j of [0,1])assert(body(j).mode==='air'&&body(j).vy<0)
   assert(Math.abs(body(0).vx-body(1).vx)>400)
   run(180)
   assert(w.actors.every(a=>['edge','ledge'].includes(a.body.mode)))
 }
})

test('different visible pieces do not trigger collisions, even during landing',()=>{
 const {w,body,run}=setup({collisions:false},[ledge(200,600,1070,'high'),ledge(760,650,990,'low')])
 body(0).launch(w,0,940,140,0,0)
 run(60)
 body(1).launch(w,1,960,540,0,0)
 run(13)
 assert.equal(body(1).rail?.id,'low')
 w.cfg.collisions=true;run(60)
 assert(!w.sharedRail);assert.equal(w.pair.count,0)
})

test('same visible top supports a pass, yielding, a charge or a double launch',()=>{
 for(const kind of ['穿行','让开','冲撞','双飞']){
   const {w,land,until}=setup({hat0:false,hat1:false})
   land(0,650);land(1,1240)
   w.actors[0].dir=1;w.actors[1].dir=-1
   w.cfg.speed0=w.cfg.speed1=100
   w.random=()=>({'穿行':.95,'让开':.67,'冲撞':.45,'双飞':.01})[kind]
   until(()=>!!w.pair.hit)
   assert.equal(w.pair.hit.kind,kind)
   if(kind==='双飞')assert(w.actors.every(a=>a.body.mode==='air'))
   if(kind==='穿行')until(()=>w.actors[0].d>w.actors[1].d&&w.sharedRail)
 }
})

test('a manual hat gift starts and finishes a chase on the window',()=>{
 const {w,land,body,until}=setup()
 land(0,550);land(1,1140)
 w.cfg.speed0=w.cfg.speed1=110
 const p=body(0).pose(w,0)
 assert(w.hats.take(w,0,socket(p,0),p))
 assert.equal(w.hats.drop(w,socket(body(1).pose(w,1),1)),0)
 until(()=>!w.events.current,840)
 assert(w.sharedRail);assert.equal(w.pair.hit?.kind,'抢回帽子')
})

test('jealousy can start on a wide window and jump onto the held pet',()=>{
 const {w,land,grab,until}=setup({interest:65},[ledge(70,940,1780)])
 land(0,390);w.cfg.speed0=150
 w.jealousy.forceNext=w.jealousy.forceVault=true
 const held=grab(1);held.move(w,1,{x:1120,y:510})
 until(()=>w.stack.top===0,380)
 assert.equal(w.stack.base,1);assert.equal(w.pair.hit.kind,'叠罗汉')
})
