import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {VoicePlayer} from '../src/voice.ts'
import {bank} from '../tools/bank.mjs'
const rows=bank().rows
function play(opts={},x=910){
 const w=new World({...defaults(),speed0:0,speed1:0,show1:false,collisions:false,rest:false,special:false,...opts})
 const b=w.actors[0].body,v=new VoicePlayer(rows,false),heard=[]
 v.start=(_,take,reason,priority)=>{v.audio={take,reason,priority};heard.push(v.audio)}
 const move=(dx,y)=>{w.ledges=[{id:'a',l:dx,r:1920+dx,origin:dx,width:1920,y}]}
 const run=n=>{for(let j=0;j<n;j++){w.tick();v.observe(w)}}
 move(0,470)
 for(const [i,a] of w.actors.entries())if(w.visible(i))a.body.launch(w,i,x+i*330,120,0,0)
 run(70)
 const read=(now,t)=>{
   const cues=w.actors.map((a,i)=>a.body.rail?a.body.windowInput(w,i,now,t):undefined)
   v.windowCalls(w,...cues)
 }
 const toss=(t,dx=0,dy=-36)=>{
   for(let j=0;j<=4;j++){
     move(dx*j,470+dy*j)
     read(t+j*16+1,t+j*16);run(1)
   }
   read(t+116)
 }
 return {w,b,v,heard,run,toss,move}
}
test('a strong vertical volley rebounds off the ceiling, squashes, and lands back on the same rail',()=>{
 for(const hat0 of [true,false]){
   const {b,run,toss,heard,w}=play({hat0})
   toss(0)
   assert.equal(b.vy,-1104)
   for(let n=0;n<50&&!b.bonk;n++)run(1)
   assert(b.bonk>0&&b.vy>0&&b.mode==='air')
   assert(b.pose(w,0).sy<.466)
   run(65)
   assert.equal(b.rail?.id,'a');assert.equal(b.bonk,0)
   assert.equal(heard.length,1)
 }
})
test('both sides reflect window shots and do not change ordinary throw adhesion',()=>{
 for(const side of [-1,1]){
   const {b,w,run,toss,heard}=play({},side===1?1540:380)
   toss(0,36*side,0)
   assert.equal(b.vx,1240*side)
   for(let n=0;n<40&&!b.bonk;n++)run(1)
   assert.equal(b.mode,'air');assert.equal(b.vx,-496*side)
   assert.equal(heard[0].reason,'窗口横甩');assert(heard[0].take.hot)
   b.launch(w,0,b.x,410,1300*side,0)
   run(8);assert.equal(b.mode,'snap');assert.equal(b.bonk,0)
   b.launch(w,0,710,125,0,-1300);run(2)
   assert.equal(b.mode,'snap')
 }
})
test('repeat tosses interrupt the previous clip, grow more excited, then reset after three seconds',()=>{
 const {toss,run,heard,b}=play()
 for(const t of [0,1000,2000,3000,6100]){
   toss(t);run(70);assert.equal(b.mode,'ledge')
 }
 assert.deepEqual(heard.map(a=>a.reason),['颠起','再次颠起','连续颠起','连续颠起','颠起'])
 assert(['自然','疑问'].includes(heard[0].take.tone))
 assert(['开心','调皮'].includes(heard[1].take.tone))
 assert(heard[2].take.hot&&heard[3].take.hot)
 assert.notEqual(heard[2].take.id,heard[3].take.id)
})
test('a caught pet can be tossed immediately, and contact with the floor resets the chain',()=>{
 const {toss,run,heard,b,w,move}=play()
 toss(0)
 for(let n=0;n<60&&!b.rail;n++)run(1)
 assert.equal(b.mode,'snap')
 toss(600)
 assert.equal(heard[1].reason,'再次颠起')
 w.ledges=[]
 for(let n=0;n<120&&!b.bounces;n++)run(1)
 assert.equal(b.bounces,1)
 move(0,1020);run(70)
 assert.equal(b.mode,'ledge')
 toss(2400);assert.equal(heard[2].reason,'颠起')
})
test('one excited duet for a pair, no calls from mute, rest, hidden pets or gentle slides',()=>{
 for(const voiceMode of [0,1,2,3]){
   const {toss,run,heard,w,v}=play({show1:true,voiceMode})
   toss(0);run(70)
   assert.equal(heard.length,voiceMode?1:0)
   if(voiceMode)assert(heard[0].take.role===2&&heard[0].take.hot)
   w.cfg.voiceVolume=0;v.windowCalls(w,'first','first')
   w.cfg.voiceVolume=50;w.cfg.restLock=true;v.windowCalls(w,'first','first')
   w.cfg.restLock=false;w.cfg.show1=false;v.windowCalls(w,undefined,'first')
   assert.equal(heard.length,voiceMode?1:0)
 }
 const quiet=play()
 quiet.toss(0,12,0);quiet.run(80);assert.equal(quiet.heard.length,0)
 const fall=play()
 fall.toss(0,0,30);fall.run(65)
 assert.equal(fall.heard.length,1)
 assert(['疑问','委屈'].includes(fall.heard[0].take.tone))
})
