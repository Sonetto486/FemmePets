import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {WindowLifts,liftSpeed} from '../src/railInertia.ts'

const shelf=(y,extra={})=>({id:'drag',l:200,r:1540,origin:200,width:1340,height:720,y,...extra})
function replay({two=false,air=false}={}){
 const w=new World({...defaults(),size0:75,size1:75,show1:two,speed0:0,speed1:0,collisions:false,rest:false})
 const lifts=new WindowLifts(),calls=[]
 w.ledges=[shelf(720)]
 const body=w.actors[0].body
 w.actors.forEach((a,i)=>{if(w.visible(i))a.body.launch(w,i,650+420*i,240,0,0)})
 for(let i=0;i<60;i++)w.tick()
 if(air)body.launch(w,0,650,330,0,230)
 let t=0
 function drive(sample){
   const cues=w.actors.map((a,i)=>a.body.rail?a.body.windowInput(w,i,t,sample):undefined)
   if(cues.some(Boolean))calls.push(cues)
 }
 function move(y,dt=1000/30,extra={}){
   t+=dt
   const rails=[shelf(y,extra)]
   lifts.record(rails,t,w.unit)
   w.ledges=rails;drive(t)
   for(let j=0;j<Math.round(dt*60/1000);j++){w.tick();drive()}
 }
 function rest(n){for(let j=0;j<n;j++){t+=1000/60;drive();w.tick();drive()}}
 return {body,calls,move,rest,w}
}
test('fast reversal like the 6.3 s drag launches before downward travel, then catches once',()=>{
 const {body,calls,move,rest}=replay({two:true})
 for(const y of [732,642,354,204,258,474,474,570,606])move(y)
 assert.equal(body.mode,'air')
 assert.equal(calls.length,1)
 assert.deepEqual(calls[0],['first','first'])
 rest(90)
 assert.equal(body.mode,'ledge');assert.equal(calls.length,1)
})
test('an incoming pet can use the upward stroke before contact, even near the ceiling',()=>{
 const {body,calls,move,rest}=replay({air:true})
 for(const y of [666,624,450,180])move(y)
 assert.equal(calls.length,1)
 assert.equal(body.mode,'air')
 for(const y of [108,108,144,306,462,570])move(y)
 rest(85)
 assert.equal(body.mode,'ledge');assert.equal(calls.length,1)
})
test('a downward catch followed by another upward flick during landing is responsive',()=>{
 const {body,calls,move}=replay()
 for(const y of [720,677,625,555,610,680])move(y,16)
 assert.equal(calls.length,1)
 for(let i=0;i<90&&!body.rail;i++)move(680,16)
 assert.equal(body.mode,'snap')
 for(const y of [620,540,450])move(y,16)
 assert.equal(calls.length,2)
 assert.equal(calls[1][0],'again')
})
test('ordinary lift, isolated jumps, top resize, interrupted samples and stale movement stay quiet',()=>{
 for(const type of ['slow','jump','resize','stale','interrupt']){
   const {move,calls,rest}=replay()
   for(let i=0;i<5;i++){
     const y=type==='slow'?720-i*11:type==='jump'?(i<2?720:440):720-70*i
     move(y,type==='stale'?90:16,type==='resize'?{height:1440-y}:type==='interrupt'?{id:'w'+i}:{})
   }
   rest(40);assert.equal(calls.length,0,type)
 }
})
test('fast vertical speed increases flight, bounded independently of DPI',()=>{
 for(const u of [.7,1,1.5]){
   const lifts=new WindowLifts()
   let l
   for(let j=0;j<3;j++){
     l=shelf((720-j*96)*u)
     lifts.record([l],j*16,u)
   }
   assert(Math.abs(l.lift.speed-6000)<.001)
 }
 const fast=replay(),medium=replay()
 for(let j=0;j<3;j++){fast.move(720-96*j,16);medium.move(720-36*j,16)}
 assert(fast.body.vy<medium.body.vy-150)
 assert(Math.abs(fast.body.vy+1800-2260/60)<.01)
 assert(Math.abs(fast.body.spin)>Math.abs(medium.body.spin))
 assert.equal(liftSpeed(1750),1104)
 assert.equal(liftSpeed(12000),1800)
})
test('a low launch has room for the full 717 px arc, then returns to the ledge',()=>{
 const {body:b,w,rest,calls}=replay()
 w.ledges=[shelf(1010)]
 w.ledges=[shelf(1010,{riseAt:8,lift:{time:24,speed:6000,drift:0}})]
 assert.equal(b.windowInput(w,0,24,24),'first')
 const y=b.y
 rest(48)
 assert(Math.abs(y-b.y-717)<1)
 assert.equal(b.bonk,0)
 rest(72)
 assert.equal(b.mode,'ledge')
 assert.equal(calls.length,0)
})
test('an accelerating lift pushes both pets clear, adds only peak impulse and never pulls down',()=>{
 const {w,move,calls,rest}=replay({two:true})
 for(const y of [720,690,660,560,460,360])move(y,16)
 const before=w.actors.map(({body:b},i)=>{
   assert.equal(b.mode,'air')
   assert(b.y+97<360)
   assert(Math.abs(b.vy+1800-4*2260/60)<.01)
   assert(b.spin*(i?-1:1)>9)
   return b.y
 })
 move(640,16)
 w.actors.forEach(({body:b},i)=>assert(b.y<before[i]))
 rest(100)
 assert.deepEqual(calls,[['first','first']])
 assert(w.actors.every(a=>a.body.mode==='ledge'))
})
test('the 70 ms peak window uses real samples and stops on reversal, resize or interruption',()=>{
 for(const action of ['late','reverse','resize','closed','suspend']){
   const {move,body:b,w}=replay()
   for(const y of [720,690,660])move(y,16)
   if(action==='late')for(const y of [630,600,570,540])move(y,16)
   if(action==='reverse')move(690,16)
   if(action==='closed')w.ledges=[]
   if(action==='suspend')b.resetWindowMotion()
   const prev=b.vy,y=b.y
   move(450,16,action==='resize'?{height:750}:{})
   assert(Math.abs(b.vy-prev-2260/60)<.01,action)
   if(action!=='late')assert(y-b.y<24,action)
 }
})
test('hard ceiling rebounds retain 60% speed without relaunching on the very same stroke',()=>{
 const {move,body:b,rest,calls}=replay()
 for(const y of [720,640,560,440,320,200])move(y,16)
 assert(b.bonk>0)
 assert(Math.abs(b.vy-(1800-4*2260/60)*.6)<.01)
 rest(90)
 assert.equal(b.mode,'ledge')
 assert.equal(calls.length,1)
})
