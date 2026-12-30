import assert from 'node:assert/strict'
import test from 'node:test'
import login from '../desktop/panel/launch.cjs'
import policy from '../desktop/policy.cjs'
import {readConfig} from '../src/sim.ts'

test('every allowed integer percentage survives a JSON round trip into the simulation',()=>{
 for(const key of ['size0','size1','speed0','speed1','voiceVolume','interest']){
   const min=policy.choices[key][0],max=policy.choices[key].at(-1)
   for(let n=min;n<=max;n++){
     const saved=JSON.parse(JSON.stringify(policy.sanitize({[key]:n})))
     assert.equal(saved[key],n)
     assert.equal(readConfig(saved)[key],n,key+' '+n)
   }
   for(const n of [min-1,max+1,'15',null,55.5,Infinity])assert.equal(policy.sanitize({[key]:n})[key],policy.defaults[key])
 }
})
test('window ledges stay in logical work-area coordinates across taskbar positions and scales',()=>{
 for(const scale of [1,1.25,1.5,1.75,2])for(const [x,y,width,height] of [[48,0,1872,1080],[0,48,1920,1032],[0,0,1872,1080],[0,0,1920,1032]]){
   const work={x:x*scale,y:y*scale,width:width*scale,height:height*scale}
   const [edge]=policy.ledges([{id:'one',normal:true,left:-100,top:(y+120)*scale,right:2000*scale,bottom:900*scale}],work,scale)
   assert.deepEqual([edge.l,edge.r,edge.y],[0,width,120])
 }
})

test('upgrade keeps prior pet settings and excludes the independent login switch',()=>{
 const values=policy.sanitize({voiceMode:3,size0:40,speed1:300,login:true})
 assert.equal(values.voiceMode,3);assert.equal(values.size0,40);assert.equal(values.speed1,300)
 assert.equal(values.restSeconds,180);assert.equal(values.fallChance,15);assert.equal(values.specialFrequency,1)
 assert(!Object.hasOwn(values,'login'))
 for(const key of ['specialFrequency','restSeconds','fallChance','speed0','size1','interest']){
   for(const value of policy.choices[key])assert.equal(readConfig(policy.sanitize({[key]:value}))[key],value)
 }
})
test('login only changes on explicit boolean action and includes background argument',()=>{
 let item
 const launch=login({isPackaged:true,setLoginItemSettings(data){item=data},getLoginItemSettings({args,path}){
  return {openAtLogin:Boolean(item?.openAtLogin&&item.path===path&&args[0]===item.args[0])}
 }})
 assert(!launch.read())
 launch.write('true');assert.equal(item,undefined)
 launch.write(true);assert(launch.read())
 assert.deepEqual(item.args,['--background'])
 assert.equal(item.path,process.execPath)
 launch.write(false);assert(!launch.read())
})
test('Windows recognizes enabled FemmePets even when Electron drops the background switch',()=>{
 const path='D:\\桌宠 02\\FemmePets.exe'
 const entry={name:'FemmePets',scope:'user',path:path.toLowerCase(),args:[],enabled:true}
 let state={openAtLogin:false,executableWillLaunchAtLogin:true,launchItems:[entry]}
 const writes=[]
 const launch=login({isPackaged:true,getLoginItemSettings:()=>state,setLoginItemSettings:item=>{
   writes.push(item)
   state.launchItems=item.openAtLogin?[entry]:[]
 }},false,path)
 assert.equal(launch.read(),true)
 assert.equal(writes.length,0)
 launch.write(false);assert.equal(launch.read(),false)
 launch.write(true);assert.equal(launch.read(),true)
 assert.deepEqual(writes.map(i=>i.name),['FemmePets','FemmePets'])
 assert.deepEqual(writes[1].args,['--background'])
 state.openAtLogin=true
 for(const override of [{scope:'machine'},{enabled:false},{name:'other'},{path:'D:\\old\\FemmePets.exe'}]){
   state.launchItems=[{...entry,...override}]
   assert.equal(launch.read(),false)
 }
})
test('panel test and development builds never write to real login settings',()=>{
 for(const testMode of [false,true]){
  const launch=login({},testMode)
  if(testMode){launch.write(true);assert.equal(launch.read(),true)}
  else assert.throws(()=>launch.write(true))
 }
})
