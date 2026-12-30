import test from 'node:test'
import assert from 'node:assert/strict'
import {World,defaults} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
import {metrics} from '../src/motion.ts'
import policy from '../desktop/policy.cjs'

const top=(id,l,r,y)=>({id,l,r,y,origin:l,width:r-l,height:300})
const A=top('A',260,810,630),B=top('B',844,1540,622)
function scene(rails=[A,B],cfg={}){
  const w=new World({...defaults(),show1:false,rest:false,turn:0,interest:0,speed0:150,size0:75,...cfg})
  const a=w.actors[0],b=a.body
  w.ledges=rails
  const run=n=>{for(let j=0;j<n;j++)w.tick()}
  const until=fn=>{
    for(let j=0;j<300&&!fn();j++)w.tick()
    assert(fn(),JSON.stringify({mode:b.mode,x:b.x,y:b.y,rail:b.rail?.id}))
  }
  function land(x,dir=1){
    a.dir=dir;b.launch(w,0,x,170,0,0)
    until(()=>b.mode==='ledge')
  }
  return {w,a,b,run,until,land}
}

test('clipping the far ends of both titles during a crossing does not break the seam',()=>{
  for(const dir of [-1,1]){
    const {w,b,a,land,until,run}=scene()
    land(dir>0?650:1040,dir);until(()=>b.mode==='link')
    for(let i=0;i<14;i++){
      w.ledges=[{...A,l:360+7*i},{...B,r:1450-6*i}]
      assert.equal(b.mode,'link')
      run(1)
    }
    until(()=>b.mode==='ledge')
    assert.equal(b.rail,w.ledges[dir>0?1:0])
    assert.equal(a.dir,dir)
  }
})

test('a covered seam cancels the crossing, keeping only a real support underfoot',()=>{
  for(const middle of [false,true]){
    const {w,b,land,until}=scene()
    land(650);until(()=>b.mode==='link')
    if(middle)until(()=>b.x>815)
    w.ledges=[{...A,r:780},{...B,l:940}]
    if(middle)assert.equal(b.mode,'air')
    else assert.equal(b.rail,w.ledges[0])
  }
})

test('a distant occluder does not cancel a wall entrance, but blocking the entrance does',()=>{
  for(const blocked of [false,true]){
    const rail=top('wall',0,1100,680)
    const {w,a,b,until}=scene([rail])
    w.random=()=>.1
    a.dir=1;a.d=2*w.w+w.h+340
    until(()=>b.mode==='link')
    w.ledges=[blocked?{...rail,l:260}:{...rail,r:690}]
    until(()=>b.mode==='edge'||b.mode==='ledge')
    assert.equal(b.mode,blocked?'edge':'ledge')
  }
})

test('a resized frame never scoops up a pet from below or causes a phantom volley',()=>{
  for(const size0 of [40,75,180]){
    const {w,b,run}=scene([A],{size0})
    const {half,scale}=metrics(w,0)
    b.launch(w,0,550,560-half*scale,0,120)
    w.ledges=[{...A,y:490,height:440}];run(1)
    assert.equal(b.mode,'air')
    assert.equal(b.windowInput(w,0,16,16),undefined)
    for(let i=0;i<135;i++){run(1);assert.equal(b.rail,null)}
    assert.equal(b.mode,'edge')
  }
})

test('reappearing support cannot teleport a past contact across a hidden interval',()=>{
  const {w,b,run}=scene([A])
  b.launch(w,0,535,470,0,150)
  w.ledges=[{...A,y:510}]
  w.ledges=[]
  w.ledges=[{...A,y:320}]
  run(1)
  assert.equal(b.mode,'air')
  assert(b.y>=470)
})

test('a new window can catch a future downward crossing but cannot kick a stationary pet',()=>{
  const {w,a,b,run,until}=scene([],{speed0:0})
  a.d=525
  w.ledges=[A];run(12)
  assert.equal(b.mode,'edge');assert.equal(a.d,525)
  w.ledges=[]
  b.launch(w,0,525,240,0,140)
  w.ledges=[A];until(()=>b.mode==='ledge')
  assert.equal(b.rail,A)
})

test('occluding only one pet releases it onto a lower top without shifting its companion',()=>{
  const desk={x:0,y:0,width:1920,height:1080}
  const frames=[
    {id:'main',normal:true,left:220,right:1710,top:600,bottom:755},
    {id:'below',normal:true,left:240,right:1690,top:900,bottom:1060}
  ]
  const spans=front=>policy.ledges([...front,...frames],desk,1)
  const {w,b,land,run,until}=scene(spans([]),{speed0:0,speed1:0,show1:true})
  land(660)
  const other=w.actors[1].body
  other.launch(w,1,1290,150,0,0);run(70)
  assert(w.sharedRail)
  const point=circle(w,1)
  w.ledges=spans([{id:'popup',normal:true,left:550,right:920,top:405,bottom:815}])
  assert.equal(b.mode,'air');assert.equal(other.mode,'ledge')
  assert.deepEqual(circle(w,1),point)
  until(()=>b.mode==='ledge')
  assert.equal(b.rail.id,'below')
  assert.equal(other.rail.id,'main')
  assert.equal(w.pair.count,0)
})
