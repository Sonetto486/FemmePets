import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {hatHandle} from '../src/hatArt.ts'
import {circle} from '../src/encounter.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'
const world=(cfg={})=>new World({...defaults(),rest:false,special:false,...cfg})
const tick=(w,n)=>{for(let j=0;j<n;j++)w.tick()}
function pickup(w,i){
 const a=w.actors[i],pose=a.body.pose(w,i),p=circle(w,i)
 assert.ok(w.hats.take(w,i,p,pose))
 assert.ok(w.hats.bare(i))
 return p
}
function gift(w,i){
 pickup(w,i)
 const p=circle(w,1-i)
 w.hats.move(p)
 assert.equal(w.hats.target(w),1-i)
 assert.equal(w.hats.drop(w,p),i)
 assert.ok(w.hats.chase)
}
const anchor=(p,x,y)=>({
 x:p.x+x*p.sx*Math.cos(p.angle)-y*p.sy*Math.sin(p.angle),
 y:p.y+x*p.sx*Math.sin(p.angle)+y*p.sy*Math.cos(p.angle)
})
test('recording 2.7–2.9 s: a large 02 cap still covers small Femme at the right edge when the pointer exits',()=>{
 const w=world({size0:180,size1:40})
 w.actors[0].dir=-1;w.actors[1].dir=1
 w.actors[1].d=w.w+w.h*.62
 const a=w.actors[0].body.pose(w,0),b=circle(w,1)
 assert.ok(w.hats.take(w,0,anchor(a,-158,-441),a))
 w.hats.move(b)
 assert.equal(w.hats.target(w),1)
 const release={x:w.w-25,y:b.y-63}
 w.hats.move(release)
 assert.equal(w.hats.target(w),1)
 assert.equal(w.hats.drop(w,release),0)
 assert.equal(w.hats.chase.thief,1)
})
test('a cap carried by its pom-pom can land by fabric overlap on any edge, including a bare head',()=>{
 for(const i of [0,1])for(const side of [960,2460,3960,5460])for(const dir of [-1,1])for(const hat of [true,false]){
   const w=world({['size'+i]:180,['size'+(1-i)]:40,['hat'+(1-i)]:hat})
   const j=1-i
   w.actors[i].dir=dir;w.actors[j].d=side
   const a=w.actors[i].body.pose(w,i),b=circle(w,j)
   assert.ok(w.hats.take(w,i,anchor(a,i?226:-270,i?-254:-233),a))
   const h=w.hats.hand
   const p={x:b.x-h.dx,y:b.y-h.dy}
   assert.ok(Math.hypot(p.x-b.x,p.y-b.y)>100)
   w.hats.move(p)
   assert.equal(w.hats.target(w),j)
   const far={x:w.w/2,y:w.h/2}
   w.hats.move(far)
   assert.equal(w.hats.target(w),-1)
   assert.equal(w.hats.drop(w,far),-1)
 }
})
test('once lit, a few pixels of release drift are tolerated but the safety checks still win',()=>{
 const w=world({size0:40,size1:40})
 w.actors[1].d=1400
 const b=w.actors[1].body.pose(w,1)
 pickup(w,0)
 const near=anchor(b,0,-305)
 // Move along the edge until the first point outside the fresh target.
 let x=near.x
 for(;x<near.x+200;x++){
   w.hats.hand.aimed=false
   w.hats.move({x,y:near.y})
   if(w.hats.target(w)===-1)break
 }
 assert.ok(x>near.x&&x<near.x+200)
 w.hats.move(near);assert.equal(w.hats.target(w),1)
 w.hats.move({x:x+3,y:near.y});assert.equal(w.hats.target(w),1)
 w.cfg.collisions=false
 assert.equal(w.hats.target(w),-1)
 w.cfg.collisions=true
 assert.equal(w.hats.target(w),-1)
})
test('red crown and pom-pom take the hat while the white band, face and red horns lift the pet',()=>{
 for(const [i,crown,pom,brim] of [[0,[190,135],[58,315],[213,238]],[1,[400,141],[554,294],[380,213]]]){
   assert.ok(hatHandle(i,...crown)&&hatHandle(i,...pom))
   assert.ok(!hatHandle(i,...brim)&&!hatHandle(i,322,380))
 }
 assert.ok(!hatHandle(0,279,221)&&!hatHandle(0,473,229))
})
test('intentional gifts do not consume cooldowns, need just one hat and support either size ratio',()=>{
 for(const owner of [0,1])for(const two of [false,true])for(const size0 of [40,180]){
   const w=world({size0,size1:220-size0,hat0:two||owner===0,hat1:two||owner===1})
   w.hats.swapped=two
   w.events.hatCooldown=234;w.events.manualCooldown=4
   gift(w,owner)
   assert.equal(w.hats.chase.two,two)
   assert.equal(w.hats.chase.thief,1-owner)
   assert.equal(w.hats.chase.oversized,owner===0?size0===180:size0===40)
   for(let n=0;w.hats.active&&n<900;n++){
     w.tick()
     if(w.hats.chase)assert.ok(Object.values(w.hats.chase.sample(w)).every(Number.isFinite))
   }
   assert.ok(!w.hats.active&&!w.events.current)
   assert.equal(w.pair.hit.kind,'抢回帽子')
   assert.equal(w.events.hatCooldown,234);assert.equal(w.events.manualCooldown,4)
   assert.equal(w.hats.swapped,two)
 }
})
test('solo, missed and cancelled releases return the cap, even if holding it above the other pet',()=>{
 for(const i of [0,1])for(const cfg of [{['show'+(1-i)]:false},{collisions:false},{speed0:0},{}, {cancel:true}]){
   const w=world(cfg)
   pickup(w,i)
   const target=Object.keys(cfg).length?circle(w,1-i):{x:w.w/2,y:w.h/2}
   w.hats.move(target)
   assert.equal(w.hats.drop(w,cfg.cancel?undefined:target),-1)
   tick(w,21)
   assert.ok(!w.events.current&&!w.hats.bare(i)&&!w.hats.active)
 }
})
test('changing visibility, hat settings or viewport cancels the transfer safely',()=>{
 for(const setup of [pickup,gift])for(const stop of [
   w=>{w.cfg.hat0=false},w=>{w.cfg.show0=false;w.visibilityChanged()},
   w=>w.resize(980,1280),w=>w.reset()
 ]){
   const w=world()
   setup(w,0);stop(w);tick(w,70)
   assert.ok(!w.hats.active&&!w.events.current)
 }
})
test('gift lines use the correct tones and speaker in all audible modes, and cancel on a new click',()=>{
 for(const i of [0,1])for(const voiceMode of [0,1,2,3]){
   const w=world({voiceMode}),v=new VoicePlayer(bank().rows,false),lines=[]
   v.start=(_,t)=>lines.push([t.role,t.tone])
   v.hatGift(w,i);v.update(w,.01)
   assert.deepEqual(lines,voiceMode?[[i,'委屈'],[1-i,'疑问']]:[])
   v.hatGift(w,i);v.interact(w,i,'单击')
   assert.equal(v.waiting,null)
 }
})
test('natural theft survives repeated takeovers and the chase completes after release',()=>{
 for(const i of [0,1]){
   const w=world()
   w.events.hatRandom=()=>0;w.events.hatContact(w,i,'自然')
   const chase=w.hats.chase
   assert.ok(chase)
   for(const j of [0,1,0]){
     w.pending=j;tick(w,4)
     const b=w.actors[j].body
     b.lift(w,j,circle(w,j),b.pose(w,j));w.drag=j;w.pending=-1
     b.move(w,j,{x:w.w*.5,y:w.h*.45})
     tick(w,950)
     assert.equal(w.hats.chase,chase)
     assert.ok(chase.paused&&!chase.returning)
     b.release(w,j,{x:0,y:0},true);w.drag=-1
     tick(w,3)
   }
   for(let n=0;n<960&&w.hats.active;n++)w.tick()
   assert.ok(!w.hats.active&&!w.events.current)
   assert.equal(w.pair.hit.kind,'抢回帽子')
 }
})
