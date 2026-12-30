import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults,readConfig,step} from '../src/sim.ts'
import {intervals,ambient} from '../src/events.ts'

const world=(cfg={})=>new World({...defaults(),rest:false,...cfg})
function line(w,top=false){
 for(const [i,a] of w.actors.entries()){
   a.dir=1;a.d=(top?w.w+w.h:0)+w.w*(i?.7:.3);a.turn=0
 }
}
function advance(w,n){
 for(let j=0;j<n;j++){w.life.clock(w,step);w.tick()}
}
test('default, frequency and seeded wait use awake real seconds independent of playback',()=>{
 assert.equal(readConfig({}).specialFrequency,1)
 assert.throws(()=>readConfig({specialFrequency:3}))
 for(const [i,{min,max}] of intervals.entries()){
   const w=world({specialFrequency:i,rate:.1}),d=w.events
   const first=d.remaining(w)
   assert.ok(first>=min*60&&first<max*60)
   w.life.clock(w,30);w.cfg.rate=10;w.life.clock(w,10)
   assert.equal(d.remaining(w),first-40)
   w.cfg.special=false;w.life.clock(w,120);w.cfg.special=true
   w.life.resting=true;w.life.clock(w,300)
   assert.equal(d.remaining(w),first-40)
   w.reset()
   assert.equal(w.events.remaining(w),first)
 }
})
test('timer reaches zero without forcing a turn, waits out a grab and only then reschedules',()=>{
 const w=world(),d=w.events
 line(w);w.actors[1].dir=-1
 d.clock(w,d.remaining(w));w.tick()
 assert.equal(d.current,null);assert.equal(d.remaining(w),0)
 assert.equal(w.actors[1].dir,-1)
 line(w);w.drag=1;w.tick()
 assert.equal(d.current,null)
 w.drag=-1;w.tick()
 assert.equal(d.current.name,'同步蠕动')
 assert.equal(d.current.source,'自然')
 assert.ok(d.remaining(w)>=600)
 const remaining=d.remaining(w)
 advance(w,120)
 assert.equal(d.remaining(w),remaining)
 assert.equal(w.actors[0].phase,w.actors[1].phase)
 assert.ok(w.life.sync>=2&&w.life.sync<=8.01)
 advance(w,Math.ceil(w.life.sync*60)+1)
 assert.equal(d.current,null);assert.equal(w.life.sync,0)
 assert.match(d.history[0],/完成/)
})
test('two inverted pets fall, recover and give the less recent event priority',()=>{
 const w=world({hat1:false}),d=w.events
 line(w,true);w.actors[0].d=w.w+w.h+5
 d.skip(w);w.tick()
 assert.equal(d.current,null)
 assert.match(d.waiting(w),/墙角/)
 line(w,true);w.tick()
 assert.equal(d.current.name,'双双掉落')
 assert.ok(w.actors.every(a=>a.body.mode==='air'))
 advance(w,300)
 assert.equal(d.current,null)
 assert.match(d.history[0],/完成/)
 line(w,true);d.skip(w);w.tick()
 assert.equal(d.current.name,'同步蠕动')
 d.finish(w)
 line(w);d.skip(w);w.tick()
 assert.equal(d.current,null)
 d.clock(w,46);w.tick()
 assert.equal(d.current.name,'同步蠕动')
})
test('debug actions preserve timer and history is bounded, even on repeated interruption',()=>{
 const w=world(),d=w.events
 const remaining=d.remaining(w)
 for(let i=0;i<8;i++){
   w.life.demo(w,6);advance(w,12)
   w.pending=0;w.tick();w.pending=-1
   assert.equal(d.current,null);assert.equal(w.life.sync,0)
 }
 assert.equal(d.remaining(w),remaining)
 assert.equal(d.history.length,6)
 assert.match(d.history[0],/鼠标接管/)
 w.life.demo(w,5);advance(w,12)
 const b=w.actors[1].body,vy=b.vy
 d.finish(w)
 assert.equal(b.mode,'air');assert.equal(b.vy,vy)
 advance(w,300)
 assert.equal(b.mode,'edge')
})
test('disable, freeze, speed zero and resize all release joint control',()=>{
 for(const change of [w=>w.cfg.special=false,w=>w.cfg.autonomy=false,w=>w.actors[1].frozen=true,
   w=>w.cfg.speed0=0,w=>w.resize(1080,1920)]){
   const w=world()
   line(w);w.events.skip(w);w.tick();assert.ok(w.life.sync)
   change(w);w.tick()
   assert.equal(w.events.current,null);assert.equal(w.life.sync,0)
 }
})
test('interaction can chain from jealousy to a head landing during cooldown with cleanup',()=>{
 const w=world(),d=w.events
 const saved=d.remaining(w)
 let cleaned=0
 const action={timeout:.4,update(){},stop(){cleaned++}}
 w.drag=0
 assert.ok(d.react(w,{...action,name:'吃醋'}))
 advance(w,6)
 assert.equal(d.react(w,{...action,name:'手动叠罗汉'}),false)
 assert.ok(d.react(w,{...action,name:'跳上头顶'}))
 assert.equal(cleaned,1)
 advance(w,25)
 assert.equal(cleaned,2)
 assert.match(d.history[0],/超时/)
 assert.equal(d.current,null)
 w.drag=-1;w.cfg.special=false
 assert.ok(d.react(w,{...action,name:'手动叠罗汉'}))
 d.finish(w);assert.equal(cleaned,3)
 assert.equal(d.remaining(w),saved)
})
test('three hours without debug shortcuts have bounded waits and no overlapping events',()=>{
 const w=world()
 let first=0,prev=null,count=0
 const names=new Set()
 for(let j=1;j<=3*3600*60;j++){
   advance(w,1)
   const now=w.events.current
   if(now&&now!==prev&&ambient.includes(now.name)){
     const gap=j*step-first
     assert.ok(gap>=600&&gap<1800, String(gap))
     count++;names.add(now.name);first=j*step
   }
   prev=now
 }
 assert.ok(count>=6)
 for(const name of ambient)assert.ok(names.has(name),name)
 assert.ok(3*3600-first<1800)
})
