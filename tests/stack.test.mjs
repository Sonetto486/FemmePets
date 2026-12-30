import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {VoicePlayer} from '../src/voice.ts'
const make=cfg=>new World({...defaults(),...cfg})
function tick(w,n=1){for(let k=0;k<n;k++)w.tick()}
function grab(w,i){
 const b=w.actors[i].body
 w.pending=i;tick(w,12)
 b.lift(w,i,circle(w,i),b.pose(w,i));w.pending=-1;w.drag=i
 return b
}
function release(w,x=0,y=0){
 w.actors[w.drag].body.release(w,w.drag,{x,y},true)
 w.drag=-1
}
function land(w,i,kind,roll){
 const b=w.actors[i].body,c=circle(w,1-i)
 w.stack.random=()=>roll
 b.launch(w,i,c.x,c.y-c.r-circle(w,i).r-4*w.unit,0,520*w.unit)
 b.drop=kind;w.tick()
}
test('one roll per eligible landing, independent of size and role',()=>{
 for(const size0 of [40,100,180])for(const size1 of [40,100,180])for(const i of [0,1]){
   for(const [kind,odds] of [['gentle',.6],['throw',.3],['natural',.2]]){
     for(const roll of [odds-.001,odds]){
       const w=make({size0,size1})
       land(w,i,kind,roll)
       assert.equal(w.stack.top,roll<odds?i:-1)
       tick(w,14);assert.equal(w.pair.count,1)
     }
   }
 }
})
test('natural settings, explicit interactions and lateral contact stay separate',()=>{
 for(const [cfg,source,success] of [[{special:false},'natural',true],[{special:false},'throw',true],
   [{collisions:false},'throw',false],[{autonomy:false},'gentle',false]]){
   const w=make(cfg);land(w,0,source,0)
   assert.equal(w.stack.top,success?0:-1)
 }
 const w=make()
 w.stack.forceNext=true
 w.actors[0].body.launch(w,0,w.actors[1].d-255,w.h-140,2400,10)
 tick(w,3)
 assert.equal(w.stack.top,-1);assert.ok(w.stack.forceNext)
 assert.equal(w.pair.hit.kind,'投中')
})
for(const i of [0,1]){
 test('gentle placement waits for release, fires one duet, and a tap leaves both stacked '+i,()=>{
   const w=make({special:false}),v=new VoicePlayer([],false)
   const heard=[];v.request=(_,role)=>heard.push(role)
   const b=grab(w,i)
   v.interact(w,i,'提起')
   const c=circle(w,1-i)
   w.stack.forceNext=true
   b.move(w,i,{x:c.x,y:c.y-w.stack.gap(w,i)-30*w.unit})
   tick(w,20)
   for(let n=0;n<32;n++){
     b.move(w,i,{x:c.x,y:c.y-w.stack.gap(w,i)-30+1.8*n})
     w.tick()
   }
   assert.equal(w.pair.count,0)
   release(w);v.release(w,i)
   for(let n=0;n<35;n++){w.tick();v.observe(w)}
   assert.equal(w.stack.top,i);assert.equal(b.drop,'gentle')
   assert.deepEqual(heard,[i,2])
   for(const j of [0,1]){
     w.pending=j;tick(w,6);w.pending=-1;w.tick()
     assert.equal(w.stack.top,i)
   }
   const upper=grab(w,i)
   assert.equal(upper.mode,'held');assert.equal(w.stack.top,-1)
   assert.equal(w.actors[1-i].body.mode,'edge')
 })
 test('carry plus slow sway, pause the expiry clock, set down and walk away '+i,()=>{
   const w=make()
   w.stack.demo(w,i);tick(w,85)
   const b=grab(w,i),left=w.stack.left
   let swing=0
   for(let n=0;n<960;n++){
     b.move(w,i,{x:960+115*Math.sin(n*.095),y:600})
     tick(w);swing=Math.max(swing,Math.abs(w.stack.lean))
   }
   assert.equal(w.stack.base,i);assert.equal(w.stack.left,left)
   assert.ok(swing>.07)
   release(w);tick(w,180)
   assert.equal(w.stack.base,i)
   assert.equal(w.actors[i].body.mode,'edge')
   tick(w,900);assert.equal(w.stack.top,-1)
 })
 test('fast lateral shake and deliberate throw separate the riders '+i,()=>{
   for(const toss of [false,true]){
     const w=make()
     w.stack.demo(w,i);tick(w,40)
     const b=grab(w,i)
     b.move(w,i,{x:960,y:600});tick(w,35)
     if(toss)release(w,1550,-630)
     else for(let n=0;n<25;n++){
       b.move(w,i,{x:960+290*Math.sin(n*.52),y:600});tick(w)
       if(w.stack.top<0)break
     }
     assert.equal(w.stack.top,-1);assert.equal(b.mode,toss?'air':'held')
     assert.equal(w.actors[1-i].body.mode,'air')
     if(toss)assert.notEqual(b.vx,w.actors[1-i].body.vx)
     tick(w,15);assert.equal(w.pair.count,0)
   }
 })
}
test('a shake or shared throw gives exactly one excited call to the rider, respecting mute',()=>{
 for(const base of [0,1])for(const toss of [true,false])for(const mode of [0,1,2,3]){
   const w=make({voiceMode:mode}),v=new VoicePlayer([],false),heard=[]
   w.stack.demo(w,base);tick(w,40)
   const b=grab(w,base)
   v.interact(w,base,'提起')
   v.request=(_,i,hot,reason)=>heard.push([i,hot,reason])
   b.move(w,base,{x:960,y:600});tick(w,35)
   if(toss){release(w,1550,-630);v.release(w,base)}
   else for(let n=0;n<25&&w.stack.top>=0;n++){
     b.move(w,base,{x:960+290*Math.sin(n*.52),y:600});tick(w);v.observe(w)
   }
   assert.equal(w.stack.top,-1)
   for(let j=0;j<12;j++){tick(w);v.observe(w)}
   assert.deepEqual(heard,mode?[[1-base,true,'叠罗汉甩飞']]:[])
 }
})
test('normal stack timeout does not launch a voice cue',()=>{
 const w=make()
 w.stack.demo(w,0);w.stack.left=.01;tick(w,5)
 assert.equal(w.stack.top,-1);assert.equal(w.stack.ejected,-1)
})
test('tiny base can turn around under a large rider without crossing the walls',()=>{
 for(const i of [0,1])for(const width of [1080,1920,3440]){
   const w=make({size0:i?180:40,size1:i?40:180,speed0:300,speed1:300})
   w.resize(width,width===1080?1920:1080)
   w.stack.demo(w,i)
   const left=w.stack.left
   assert.ok(left>=8&&left<=15)
   let turns=0,dir=1
   while(w.stack.top>=0&&w.time<16){
     tick(w)
     if(w.actors[i].dir!==dir){turns++;dir=-dir}
     const b=circle(w,i),t=circle(w,1-i)
     assert.ok(b.y>t.y&&t.x>0&&t.x<w.w)
   }
   assert.ok(turns>0)
   assert.ok(Math.abs(w.time-left)<.02)
 }
})
test('vault hands off from jealousy to a held stack, then lands and recovers',()=>{
 for(const i of [0,1])for(const size0 of [40,100,180])for(const size1 of [40,100,180])
 for(const gravity of [40,200])for(const hat0 of [true,false])for(const width of [1920,1080,3440]){
   const w=make({size0,size1,gravity,hat0,hat1:!hat0})
   w.resize(width,width===1080?1920:1080)
   w.jealousy.demo(w,i,true,true)
   for(let n=0;n<780&&w.stack.top<0;n++)w.tick()
   assert.equal(w.stack.top,i);assert.equal(w.drag,1-i)
   assert.equal(w.events.current.name,'跳上头顶')
   assert.equal(w.jealousy.actor,-1)
   tick(w,290)
   assert.equal(w.drag,-1);assert.equal(w.stack.top,i)
   assert.equal(w.pair.count,1)
 }
})
test('vault misses a moved target and manual release never leaves a phantom grab',()=>{
 for(const end of ['miss','release','cancel']){
   const w=make()
   w.jealousy.demo(w,0,true,true)
   for(let j=0;j<360&&w.jealousy.phase!=='起跳';j++)w.tick()
   assert.equal(w.jealousy.phase,'起跳')
   if(end==='miss')w.actors[1].body.move(w,1,{x:1600,y:680})
   if(end==='release')release(w)
   if(end==='cancel')w.events.finish(w)
   tick(w,480)
   assert.equal(w.drag,-1);assert.equal(w.stack.top,-1)
   assert.ok(w.actors.every(a=>!['held','rider'].includes(a.body.mode)))
 }
})
test('both debug switches arm a playable vault and preserve the real mouse grip',()=>{
 for(const i of [0,1]){
   const w=make({special:false})
   w.stack.forceNext=w.jealousy.forceNext=true
   const hand=grab(w,1-i)
   hand.move(w,1-i,{x:w.w/2,y:200});tick(w,40)
   assert.equal(w.stack.forceNext,true)
   hand.move(w,1-i,{x:w.w/2,y:660})
   for(let n=0;n<400&&w.stack.top<0;n++)w.tick()
   assert.equal(w.stack.top,i)
   tick(w,130)
   assert.equal(w.drag,1-i);assert.equal(hand.mode,'held')
   assert.equal(w.stack.forceNext,false)
   release(w);tick(w,150)
   assert.equal(w.stack.top,i)
 }
})
test('reset, setting changes and resize release stack ownership',()=>{
 for(const f of [w=>w.reset(),w=>w.resize(1080,1920),w=>w.cfg.collisions=false,w=>w.cfg.autonomy=false,w=>w.events.finish(w)]){
   const w=make();w.stack.demo(w,1);tick(w,20);f(w);tick(w)
   assert.equal(w.stack.top,-1);assert.equal(w.events.current,null)
   assert.ok(w.actors.every(a=>a.body.mode!=='rider'))
 }
})
