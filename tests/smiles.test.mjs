import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {Smiles} from '../src/smiles.ts'
import {circle} from '../src/encounter.ts'
function setup(cfg={}){
 const w=new World({...defaults(),rest:false,voiceMode:0,...cfg}),s=new Smiles()
 s.random=()=>0
 const run=n=>{for(let j=0;j<n;j++){w.tick();s.observe(w,w.time*1000)}}
 return {w,s,run}
}
test('smiles use one roll per contact, independent of audio and motion randomness',()=>{
 const {w,s}=setup()
 const seed=w.seed
 let n=0
 s.random=()=>{n++;return .5}
 w.pair.hit={kind:'冲撞',who:1,strength:1}
 s.observe(w,100)
 assert(s.active(w,0,100));assert(!s.active(w,1,100))
 s.observe(w,900)
 assert.equal(n,1);assert(!s.active(w,0,900))
 w.pair.hit={kind:'双飞',who:-1,strength:1}
 s.observe(w,1100)
 assert(s.active(w,0,1100)&&s.active(w,1,1100))
 assert.equal(w.seed,seed)
})
test('rapid clicks cannot lock the eyes shut, and rest or hidden pets stay neutral',()=>{
 const {w,s}=setup({show1:false})
 for(let t=0;t<=500;t+=20)s.touch(w,0,'click',t)
 assert(!s.active(w,0,500))
 s.touch(w,1,'throw',600);assert(!s.active(w,1,600))
 s.touch(w,0,'lift',600);assert(s.active(w,0,620))
 w.cfg.restLock=true;assert(!s.active(w,0,630))
 s.clear();w.cfg.restLock=false;assert(!s.active(w,0,640))
 s.random=()=>.99;s.touch(w,0,'throw',700);assert(!s.active(w,0,710))
})
test('manual hat gift smiles at placement; the owner responds at recovery',()=>{
 const {w,s,run}=setup()
 assert(w.hats.take(w,0,circle(w,0),w.actors[0].body.pose(w,0)))
 const p=circle(w,1);w.hats.move(p);assert.equal(w.hats.drop(w,p),0)
 run(9);assert(!s.active(w,1,150))
 run(8);assert(s.active(w,1,285))
 for(let j=0;j<750&&w.pair.hit?.kind!=='抢回帽子';j++)run(1)
 assert.equal(w.pair.hit?.kind,'抢回帽子')
 assert(s.active(w,0,w.time*1000))
})
test('exchanged hats land separately; a peaceful pass never counts as a collision',()=>{
 const {w,s,run}=setup()
 w.pair.hit={kind:'穿行',strength:0,who:-1}
 s.observe(w,0);assert(!s.active(w,0,0)&&!s.active(w,1,0))
 w.actors.forEach((a,i)=>a.body.launch(w,i,420+i*1050,430,0,-380))
 w.events.hatContact(w,-1,'演练')
 assert(w.hats.swapped)
 run(103);assert(s.active(w,0,w.time*1000));assert(!s.active(w,1,w.time*1000))
 run(21);assert(s.active(w,1,w.time*1000))
})
test('stack, jealousy and peek are brief one-shot reactions',()=>{
 const {w,s}=setup()
 w.stack.top=1;s.observe(w,200)
 assert(s.active(w,1,200));s.observe(w,800);assert(!s.active(w,1,800))
 w.pair.hit={kind:'吃醋跳撞',who:0,strength:.76}
 s.observe(w,900);assert(s.active(w,0,910))
 w.life.call={kind:'藏猫猫',role:1}
 s.observe(w,1100);assert(s.active(w,1,1120))
})
