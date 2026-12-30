import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {World,defaults,readConfig,step} from '../src/sim.ts'
import {VoiceClock} from '../src/playlist.ts'

test('four basic groups, background controls first under advanced, including background-only mode',()=>{
 const p=JSON.parse(readFileSync('tools/project.json','utf8')).general.properties
 const keys=Object.keys(p).sort((a,b)=>p[a].order-p[b].order)
 assert.deepEqual(keys,['duoHeader','voiceMode','voiceHint0','voiceHint1','voiceHint2','voiceHint3','voiceVolume','party','partyHelp',
   'lineZero','show0','size0','speed0','hat0','lineFemme','show1','size1','speed1','hat1',
   'lineSettings','restLock','restLockHelp','advanced','background','framingTip','imageZoom','imageX','imageY','light',
   'lineBackground','frameLimit','rate','collisions','interest','fallChance','rest','restSeconds','special','specialFrequency','normalIntervals','partyIntervals'])
 assert.equal(p.advanced.condition,undefined)
 for(const k of ['background','light'])assert.equal(p[k].condition,'advanced.value == true')
 assert.equal(p.lineBackground.condition,p.frameLimit.condition)
 assert.equal(p.duoHeader.type,'image')
 const header=readFileSync('public/'+p.duoHeader.image)
 assert.ok(header.length<1e6&&header.readUInt32BE(16)<=1000&&header.readUInt32BE(20)<=1000)
 assert.equal(keys.filter(k=>p[k].type==='divider').length,4)
 assert.equal(p.framingTip.condition,p.imageZoom.condition)
 assert.match(p.framingTip.text,/退出全屏.*F10.*迷你模式/)
 for(let i=0;i<4;i++){
   const hint=p['voiceHint'+i]
   assert.equal(hint.type,'text')
   assert.ok(hint.condition.includes('voiceMode.value == "'+i+'"'))
 }
 for(const [key,min,max] of [['imageZoom',1,300],['imageX',0,100],['imageY',0,100]]){
   assert.equal(p[key].condition,'advanced.value == true && background.value != ""')
   assert.equal(p[key].type,'slider')
   assert.equal(p[key].min,min)
   assert.equal(p[key].max,max)
 }
 for(const k of keys.slice(keys.indexOf('advanced')+1))assert.match(p[k].condition,/advanced\.value == true/)
 for(const k of ['collisions','special','specialFrequency'])assert.match(p[k].condition,/show0\.value == true && show1\.value == true/)
 assert.deepEqual(p.frameLimit.options.map(o=>Number(o.value)),[0,30,60,120])
 assert.throws(()=>readConfig({frameLimit:55}))
 assert.match(p.restSeconds.condition,/rest\.value == true/)
 assert.deepEqual(p.fallChance.options.map(o=>Number(o.value)),[0,5,15,35])
 assert.equal(p.advanced.value,false);assert.equal(p.background.type,'file')
 for(const k of keys.filter(k=>k in defaults())){
   const {type,value}=p[k]
   assert.equal(type==='combo'?Number(value):value,defaults()[k])
 }
 assert.equal(readConfig({}).show0,true)
 assert.equal(readConfig({show1:false}).show1,false)
})
test('each solo pet crawls, hides and talks by itself over one simulated hour',()=>{
 for(const i of [0,1]){
   const w=new World({...defaults(),['show'+(1-i)]:false,rest:false,voiceMode:3})
   const hidden=w.actors[1-i],d=hidden.d,time=w.events.remaining(w)
   const clock=new VoiceClock();clock.reset(w);clock.random=()=>.55
   let calls=0,hiding=false,falls=false
   for(let j=0;j<3600*60;j++){
     w.life.clock(w,step);w.tick()
     const speaker=clock.advance(w,step)
     if(speaker!==-1){assert.equal(speaker,i);calls++}
     if(w.life.call)assert.equal(w.life.call.role,i)
     assert.equal(w.events.current,null)
     hiding||=w.life.pets[i].kind==='藏猫猫'
     falls||=w.actors[i].body.mode==='air'
   }
   assert.ok(calls>30&&hiding&&falls)
   assert.equal(hidden.d,d);assert.equal(w.events.remaining(w),time)
   assert.equal(w.pair.count,0)
 }
})
test('solo rest and wake work even if the hidden pet has zero speed',()=>{
 for(const i of [0,1]){
   const w=new World({...defaults(),['show'+(1-i)]:false,['speed'+(1-i)]:0})
   w.life.clock(w,190);w.tick();assert.ok(w.life.resting)
   for(let j=0;j<2500;j++)w.tick()
   assert.equal(w.life.pets[i].kind,'休息')
   assert.equal(w.life.pets[1-i].kind,'')
   w.life.pointer(w,{x:100,y:50});assert.equal(w.life.resting,false)
 }
})
test('switch visibility during hats, stack and sync without leaking a rider or a second voice',()=>{
 for(const i of [0,1])for(const scene of ['hats','stack','sync']){
   const w=new World({...defaults(),size0:55,size1:160})
   if(scene==='hats')w.pair.demo(w,0,true)
   else if(scene==='stack')w.stack.demo(w,0)
   else w.life.demo(w,6)
   for(let j=0;j<65;j++)w.tick()
   assert.ok(w.events.current)
   const wait=w.events.remaining(w)
   w.cfg['show'+i]=false;w.visibilityChanged()
   assert.equal(w.events.current,null);assert.equal(w.stack.top,-1)
   assert.ok(!w.hats.active&&!w.hats.swapped&&!w.jealousy.route)
   for(let k=0;k<20;k++){
     w.cfg.show0=!!(k%2);w.cfg.show1=!w.cfg.show0;w.visibilityChanged()
     w.life.clock(w,step);w.tick();assert.ok(w.actors.every(a=>a.body.mode!=='rider'))
   }
   assert.equal(w.events.remaining(w),wait)
   w.cfg.show0=w.cfg.show1=true;w.visibilityChanged()
   assert.equal(w.cfg.size0,55);assert.equal(w.cfg.size1,160)
   w.life.clock(w,1);assert.equal(w.events.remaining(w),wait-1)
 }
})
test('turning off autonomous falls leaves synchronized walking and manual drops available',()=>{
 const w=new World({...defaults(),fallChance:0,rest:false})
 for(const [i,a] of w.actors.entries()){
   a.d=w.w*(i?1.7:1.3)+w.h
   a.dir=1
 }
 assert.equal(w.events.candidate(w),'同步蠕动')
 w.actors[1].dir=-1
 assert.equal(w.events.candidate(w),null)
 w.cfg.fallChance=15
 assert.equal(w.events.candidate(w),'双双掉落')
 w.cfg.fallChance=0
 w.life.demo(w,4)
 assert.equal(w.actors[1].body.mode,'air')
})
test('fall presets retain different personalities and default behavior',()=>{
 const hits=[]
 for(const fallChance of [0,5,15,35]){
   const count=[0,0]
   for(const i of [0,1])for(let j=0;j<1000;j++){
     const w=new World({...defaults(),fallChance})
     w.actors[i].d=w.w+w.h*.5
     w.life.random=()=>(j+.5)/1000
     w.life.trySolo(w,i)
     if(w.actors[i].body.mode==='air')count[i]++
   }
   hits.push(count)
 }
 assert.deepEqual(hits[0],[0,0])
 for(let j=1;j<hits.length;j++){
   assert.ok(hits[j][1]>hits[j][0])
   for(const i of [0,1])assert.ok(hits[j][i]>hits[j-1][i])
 }
})
test('new rest timer is active in solo and dual modes and survives config round trips',()=>{
 for(const seconds of [30,180,600])for(const show1 of [false,true]){
   const w=new World(readConfig({restSeconds:seconds,show1}))
   w.life.clock(w,seconds-.1);w.tick();assert.equal(w.life.resting,false)
   w.life.clock(w,.1);w.tick();assert.equal(w.life.resting,true)
 }
})
