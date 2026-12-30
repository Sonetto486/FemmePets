import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {socket,tilt} from '../src/hats.ts'
import {hitHat} from '../src/hatArt.ts'
import {circle} from '../src/encounter.ts'

const world=(cfg={})=>new World({...defaults(),rest:false,...cfg})
function advance(w,done,limit=800){
 for(let j=0;j<limit&&!done();j++)w.tick()
 assert.ok(done(),JSON.stringify(w.events.history))
}
function demo(w,n,offset=0){
 w.pair.demo(w,n,true)
 for(const a of w.actors)a.d+=offset
 advance(w,()=>!!w.pair.hit,100)
}
const pins=w=>[w.hats.mark(0),w.hats.mark(1)]
const finished=w=>!w.events.current&&!w.hats.active

test('swap crosses the hats, survives a theft and swaps back without consuming the natural timer',()=>{
 const w=world({special:false}),left=w.events.remaining(w)
 demo(w,2)
 assert.equal(w.events.current.name,'交换帽子')
 const [f,g]=w.hats.flights
 assert.ok(f.from.x>g.from.x&&f.travel<0&&g.travel>0)
 advance(w,()=>finished(w))
 assert.deepEqual(pins(w),[1,0])
 demo(w,0)
 assert.equal(w.hats.chase.two,true)
 advance(w,()=>finished(w))
 assert.deepEqual(pins(w),[1,0])
 demo(w,2);advance(w,()=>finished(w))
 assert.deepEqual(pins(w),[0,1])
 assert.equal(w.events.remaining(w),left)
})
test('a giant hat lands full size, covers the face, runs, springs down and grows back on return',()=>{
 for(const n of [0,7])for(const two of [true,false]){
   const i=n===0?0:1
   const w=world({size0:i?180:40,size1:i?40:180,hat0:two||!!i,hat1:two||!i})
   demo(w,n)
   const c=w.hats.chase,a=w.actors[i],start=a.d
   const at=t=>{advance(w,()=>w.time-c.start>=t-1e-7);return c.sample(w)}
   for(const t of [.2,.56,.8,1.12,1.28]){
     const cap=at(t)
     assert.ok(Math.abs(cap.sy-.466*1.8)<.001)
     assert.equal(a.d,start)
     if(t>1){
       assert.equal(c.tuck(w),1)
       assert.ok(hitHat(cap,cap,c.owner))
       assert.ok(!hitHat({x:0,y:0},cap,c.owner))
     }
   }
   assert.equal(at(1.8).sy,c.original)
   assert.notEqual(a.d,start)
   const mid=at(2.05).sy
   const rebound=at(2.18).sy
   const settled=at(2.3).sy
   assert.ok(mid<settled&&rebound>settled)
   assert.ok(Math.abs(settled-.466*.4*(two?.91:1))<.004)
   assert.equal(c.tuck(w),0)
   advance(w,()=>c.returning)
   const first=c.sample(w).sy
   const back=w.time
   advance(w,()=>w.time-back>.36)
   assert.ok(c.sample(w).sy>first&&c.sample(w).sy<c.original)
   advance(w,()=>w.time-back>.74)
   assert.ok(Math.abs(c.sample(w).sy-c.original)<.025)
   advance(w,()=>finished(w))
 }
})
test('a miniature stays small on either large pet; a swap still fits each receiver',()=>{
 for(const n of [0,7]){
   const w=world({size0:n?40:180,size1:n?180:40})
   demo(w,n)
   const c=w.hats.chase
   advance(w,()=>{
     if(c.returning)return true
     assert.ok(Math.abs(c.sample(w).sy-.466*.4)<.001)
     return false
   })
   advance(w,()=>finished(w))
   demo(w,2)
   assert.ok(w.hats.swapped)
   for(let i=0;i<2;i++){
     const f=w.hats.flights[i]
     advance(w,()=>w.time-f.started>=f.duration)
     const body=w.actors[i].body.pose(w,i)
     assert.equal(w.hats.pose(w,i,body).sy,body.sy)
   }
 }
})
test('stacked pom-poms point together with a slight phase-locked tilt in either direction',()=>{
 for(const n of [0,7]){
   const w=world()
   demo(w,n)
   const ch=w.hats.chase,i=ch.thief,a=w.actors[i]
   advance(w,()=>ch.chasing)
   for(const dir of [-1,1]){
     a.dir=dir
     const heights=[]
     for(const phase of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
       a.phase=phase
       const p=a.body.pose(w,i),base=socket(p,i),top=ch.sample(w)
       const mirror=(index,h)=>Math.sign(h.sx)*(index?-1:1)
       assert.equal(mirror(i,base),mirror(1-i,top))
       const brim=(index,h)=>h.angle+Math.sign(h.sx)*tilt[index]
       const degrees=Math.abs(brim(i,base)-brim(1-i,top))*180/Math.PI
       assert.ok(degrees>=8&&degrees<=12)
       const lift=((base.y-top.y)*Math.cos(p.angle)-(base.x-top.x)*Math.sin(p.angle))/p.sy
       heights.push(lift)
     }
     assert.ok(Math.max(...heights)-Math.min(...heights)>15)
   }
 }
})
test('one hat must have a wearer to steal from, and no hats never create a hat event',()=>{
 for(const hat0 of [false,true])for(const hat1 of [false,true])for(const n of [0,7,2]){
   const w=world({hat0,hat1})
   demo(w,n)
   const eligible=n===2?hat0&&hat1:n===0?hat1:hat0
   assert.equal(!!w.events.current,eligible)
   if(eligible&&n!==2)assert.equal(w.hats.chase.two,hat0&&hat1)
   advance(w,()=>finished(w))
   assert.deepEqual([w.cfg.hat0,w.cfg.hat1],[hat0,hat1])
 }
})
test('each thief can be caught around all four edges regardless of size, speed or gravity',()=>{
 for(const n of [0,7])for(const offset of [0,1500,3000,4500])
 for(const size0 of [40,100,180])for(const size1 of [40,180])
 for(const speed0 of [1,300])for(const gravity of [40,200]){
   const w=world({size0,size1,speed0,speed1:301-speed0,gravity})
   demo(w,n,offset)
   const ch=w.hats.chase
   assert.ok(ch)
   assert.equal(ch.thief,n===0?0:1)
   let pursuing=false
   advance(w,()=>{
     if(finished(w))return true
     pursuing||=ch.chasing
     assert.ok(Object.values(ch.sample(w)).every(Number.isFinite))
     return false
   })
   assert.ok(pursuing)
   assert.equal(w.pair.count,2)
   assert.equal(w.pair.hit.kind,'抢回帽子')
   assert.equal(w.pair.hit.who,ch.owner)
   assert.match(w.events.history[0],/完成/)
 }
})
test('holding either head suspends a chase beyond its timeout and resumes after landing',()=>{
 for(const i of [0,1]){
   const w=world()
   demo(w,7)
   advance(w,()=>w.hats.chase.chasing)
   const b=w.actors[i].body
   b.lift(w,i,circle(w,i),b.pose(w,i));w.drag=i
   b.move(w,i,{x:920,y:480})
   for(let n=0;n<2000;n++)w.tick()
   assert.ok(w.hats.chase.paused&&!w.hats.chase.returning)
   assert.equal(b.mode,'held')
   assert.equal(w.drag,i)
   assert.equal(w.pair.count,1)
   b.release(w,i,{x:720,y:-220},true);w.drag=-1
   advance(w,()=>finished(w),1600)
   assert.ok(w.events.history.includes('演练 · 抢帽追逐  完成'))
   assert.equal(w.pair.hit.kind,'抢回帽子')
 }
})
test('changing settings, cancelling, resizing or restarting does not leave a ghost hat',()=>{
 for(const cancel of [w=>w.cfg.hat0=false,w=>w.cfg.hat1=false,w=>w.cfg.collisions=false,
   w=>w.cfg.autonomy=false,w=>w.cfg.speed0=0,w=>w.events.finish(w),
   w=>w.resize(1080,1920),w=>w.reset(),w=>w.life.demo(w,0)]){
   const w=world()
   demo(w,0)
   cancel(w);advance(w,()=>finished(w),60)
   assert.ok(!w.hats.bare(0)&&!w.hats.bare(1))
 }
 const w=world()
 demo(w,2);w.cfg.hat1=false;w.tick()
 assert.deepEqual(pins(w),[0,1])
 assert.ok(finished(w))
})
function manual(w,speed=0){
 const b=w.actors[0].body
 w.actors[1].d=960;w.actors[1].dir=-1
 w.pending=0;w.tick()
 b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0;w.pending=-1
 b.move(w,0,{x:570,y:900});w.tick()
 if(speed){b.release(w,0,{x:speed,y:0},true);w.drag=-1}
 else b.move(w,0,{x:850,y:930})
 advance(w,()=>!!w.pair.hit,35)
 return b
}
test('natural hats roll before or after the ambient timer, never spending its time or RNG',()=>{
 for(const ready of [false,true])for(const special of [false,true])for(const pass of [false,true]){
   const w=world({special,clashChance:pass?0:100,passChance:pass?100:0,turn:0})
   if(ready)w.events.skip(w)
   const remaining=w.events.remaining(w)
   w.events.hatRandom=()=>0
   w.actors[0].d=750;w.actors[1].d=1170
   w.actors[0].dir=1;w.actors[1].dir=-1
   advance(w,()=>!!w.pair.hit,110)
   assert.equal(!!w.events.current,!pass)
   assert.equal(w.events.remaining(w),remaining)
   if(!pass){
     assert.equal(w.events.current.source,'自然')
     w.life.clock(w,3)
     assert.equal(w.events.remaining(w),special?Math.max(0,remaining-3):remaining)
   }
 }
})
test('the first fast drag after holding still can steal even before the next rendered frame',()=>{
 const w=world()
 w.events.forceManualHat=true
 const b=w.actors[0].body
 w.pending=0
 for(let i=0;i<12;i++)w.tick()
 b.lift(w,0,circle(w,0),b.pose(w,0));w.drag=0;w.pending=-1
 b.move(w,0,circle(w,1));w.tick()
 assert.equal(w.events.current?.name,'抢帽追逐')
 assert.equal(b.mode,'held')
})
test('manual hits never steal or consume a roll, fast throws may still swap with automatic events off',()=>{
 for(const speed of [0,990,2200])for(const roll of [.049999,.05,.149999,.15]){
   const w=world({special:false})
   let calls=0
   w.events.hatRandom=()=>++calls===1?roll:.5
   const b=manual(w,speed)
   const swap=speed===2200,won=swap&&roll<.15
   assert.equal(w.events.current?.name,won?'交换帽子':undefined)
   assert.equal(w.events.hatCooldown,won?240:0)
   assert.equal(calls,won?2:swap?1:0)
   if(!won){if(!speed)assert.equal(b.mode,'held');continue}
   assert.equal(w.events.current.source,'互动')
   advance(w,()=>finished(w))
   assert.equal(w.hats.swapped,true)
   assert.match(w.events.history[0],/完成/)
 }
})
test('shared cooldown uses awake wall time, blocks both games and survives demo and timer skips',()=>{
 const w=world()
 w.events.hatRandom=()=>0
 manual(w,2200)
 assert.equal(w.events.hatCooldown,180)
 advance(w,()=>finished(w))
 w.events.skip(w)
 w.life.resting=true;w.life.clock(w,500);w.life.resting=false
 w.cfg.rate=10;w.life.clock(w,10)
 assert.equal(w.events.hatCooldown,170)
 for(const who of [0,-1])for(const source of ['自然','互动']){
   w.events.hatRandom=()=>{throw Error('no roll during cooldown')}
   if(who<0)w.hats.launch(w)
   w.events.hatContact(w,who,source)
   assert.equal(w.events.current,null)
   w.hats.clear()
 }
 demo(w,0);advance(w,()=>finished(w))
 assert.equal(w.events.hatCooldown,170)
 w.life.clock(w,170);assert.equal(w.events.hatCooldown,0)
 w.events.hatRandom=()=>0
 w.events.hatContact(w,0,'自然')
 assert.equal(w.events.current.name,'抢帽追逐')
})
test('forced manual preview preserves cooldown, only consumes an eligible hit, and never drops the grip',()=>{
 const w=world({special:false})
 w.events.hatCooldown=198;w.events.forceManualHat=true
 w.cfg.hat1=false
 w.events.hatContact(w,0,'互动')
 assert.ok(w.events.forceManualHat)
 w.cfg.hat1=true
 const b=manual(w)
 assert.equal(w.events.forceManualHat,false)
 b.move(w,0,{x:930,y:475})
 for(let j=0;j<150;j++)w.tick()
 assert.ok(w.hats.chase.paused)
 assert.equal(w.events.hatCooldown,198)
 assert.equal(b.mode,'held')
 assert.equal(w.drag,0)
 assert.equal(w.actors[1].body.mode,'edge')
 b.release(w,0,{x:0,y:0},true);w.drag=-1
 advance(w,()=>finished(w),1600)
 assert.ok(w.events.history.includes('互动 · 抢帽追逐  完成'))
})

