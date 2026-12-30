import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {World,defaults,rates,readConfig} from '../src/sim.ts'
import {circle} from '../src/encounter.ts'
const advance=(w,n)=>{for(let j=0;j<n;j++)w.tick()}
test('all six rehearsals use real contact at small, standard and large sizes',()=>{
 for(const size0 of [40,100,180])for(const size1 of [40,100,180]){
   for(const [n,kind] of ['冲撞','反击','双飞','让开','砸中','投中'].entries()){
     const w=new World({...defaults(),size0,size1})
     w.pair.demo(w,n)
     for(let j=0;j<90&&!w.pair.hit;j++)w.tick()
     assert.equal(w.pair.hit?.kind,kind,[n,size0,size1].join('/'))
     assert.equal(w.pair.hit.who,[0,1,-1,-1,1,0][n])
     if(n!==3)assert.ok(w.actors.some(a=>a.body.mode==='air'))
     advance(w,30);assert.equal(w.pair.count,n===3?0:1)
   }
 }
})
test('natural encounters respect pass, off and charge choices',()=>{
 for(const [collisions,clashChance,kind] of [[true,0,'让开'],[false,100,undefined],[true,100,'冲撞']]){
   const w=new World({...defaults(),collisions,clashChance,passChance:0,turn:0})
   advance(w,185)
   assert.equal(w.pair.hit?.kind,kind)
   if(kind==='让开')assert.deepEqual(w.actors.map(a=>a.dir),[-1,1])
 }
})
test('rear approach can counter or tag and works across all track seams',()=>{
 const kinds=new Set()
 for(let seed=1;seed<36;seed++){
   const w=new World({...defaults(),seed,speed0:190,speed1:50,turn:0,clashChance:100,passChance:0})
   const seam=[0,w.w,w.w+w.h,2*w.w+w.h][seed%4]
   w.actors.forEach((a,i)=>{a.dir=1;a.d=seam+(i?168:-168)})
   for(let j=0;j<150&&!w.pair.hit;j++)w.tick()
   assert.ok(w.pair.hit)
   kinds.add(w.pair.hit.kind)
 }
 assert.deepEqual(kinds,new Set(['追尾','反击']))
})
test('moving the held pet across the other in a single tick hits once and never drops it',()=>{
 const w=new World(defaults())
 w.actors[1].d=920
 const b=w.actors[0].body
 w.tick();w.drag=0
 b.lift(w,0,circle(w,0),b.pose(w,0))
 b.move(w,0,{x:1620,y:966});w.tick()
 assert.equal(w.pair.hit?.kind,'拖动碰撞')
 assert.equal(b.mode,'held');assert.equal(w.actors[1].body.mode,'air')
 advance(w,26);assert.equal(w.pair.count,1)
})
test('both airborne, no chain reaction, reset and frozen actors',()=>{
 const w=new World({...defaults(),size0:40,size1:40})
 for(const [i,a] of w.actors.entries())a.body.launch(w,i,i?1020:900,600,i?-3900:3900,0)
 advance(w,4)
 assert.equal(w.pair.hit?.kind,'空中相撞')
 advance(w,30);assert.equal(w.pair.count,1)
 w.reset();assert.equal(w.pair.hit,null);assert.equal(w.pair.count,0)
 w.actors[0].frozen=true;advance(w,360)
 assert.equal(w.pair.count,0)
})
test('mixed sizes and aspect ratios stay finite and return from flight',()=>{
 for(const [width,height] of [[1920,1080],[1080,1920],[5120,1440]]){
   for(const [size0,size1] of [[40,180],[180,40],[100,100],[180,180]]){
     const w=new World({...defaults(),size0,size1,turn:0,clashChance:100,passChance:0})
     w.resize(width,height)
     let air=0
     for(let k=0;k<9000;k++){
       w.tick()
       air=w.actors.some(a=>a.body.mode==='air')?air+1:0
       assert.ok(air<300)
       for(const i of [0,1]){
         const c=circle(w,i)
         assert.ok(Number.isFinite(c.x+c.y+c.r))
       }
     }
     assert.ok(w.pair.count>0)
   }
 }
})
test('published rate options and numeric config use the same seven choices',()=>{
 const props=JSON.parse(readFileSync('tools/project.json','utf8')).general.properties
 assert.equal(props.rate.type,'combo')
 assert.equal(props.rate.value,'1')
 assert.deepEqual(props.rate.options.map(o=>Number(o.value)),rates)
 for(const rate of rates)assert.equal(readConfig({rate}).rate,rate)
 assert.equal(Number(props.voiceMode.value),defaults().voiceMode)
 assert.equal(props.voiceMode.options.length,4)
 for(const key of ['voiceVolume','collisions','show0','show1','light','interest','rest','special'])assert.equal(props[key].value,defaults()[key])
})
