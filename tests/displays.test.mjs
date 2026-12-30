import assert from 'node:assert/strict'
import test from 'node:test'
import policy from '../desktop/policy.cjs'
const {sanitize,displayPlan,ledges,classify}=policy
const a={id:7,bounds:{width:1920,height:1080},scaleFactor:1}
const b={id:8,bounds:{width:1440,height:2560},scaleFactor:1.5}
const c={...b,id:9}
test('legacy settings follow primary, custom selection survives save, unplug and reconnect',()=>{
  const saved=sanitize(JSON.parse(JSON.stringify({displayIds:[8,8,9],speed0:140})))
  assert.deepEqual(saved.displayIds,[8,9])
  assert.deepEqual(displayPlan([a,b],b,sanitize({}).displayIds).targets,[b])
  assert.deepEqual(displayPlan([a,b,c],a,saved.displayIds).targets,[b,c])
  assert.deepEqual(displayPlan([a,b],a,saved.displayIds).targets,[b])
  assert.equal(displayPlan([a],a,saved.displayIds).fallback,true)
  assert.deepEqual(displayPlan([a],a,saved.displayIds).targets,[a])
  assert.deepEqual(displayPlan([a,c],a,saved.displayIds).targets,[c])
  assert.equal(displayPlan([a,b],a,[8]).items[1].height,3840)
  for(const value of [null,'1',[-1],[3.1],['x'],{},[null]])assert.deepEqual(sanitize({displayIds:value}).displayIds,[])
})
test('left portrait monitor, mixed DPI, clipped window across seam and per-monitor hiding',()=>{
  const left={x:-2160,y:-330,width:2160,height:3840},right={x:0,y:0,width:1920,height:1080}
  const win={left:-300,right:420,top:150,bottom:720,id:'x',normal:true}
  const edges=(d,s)=>ledges([win],d,s).map(({l,r,y})=>[l,r,y])
  assert.deepEqual(edges(left,1.5),[[1240,1440,320]])
  assert.deepEqual(edges(right,1),[[0,420,150]])
  const f={left:0,right:1920,top:0,bottom:1080}
  for(const full of [true,false]){
    assert.equal(classify(left,f,full?f:null,!full),null)
    assert.equal(classify(right,f,full?f:null,!full),full?'full':'max')
  }
})
test('four screens with duplicate models: use IDs, track new primary and preserve a custom subset',()=>{
  const four=[a,b,c,{...a,id:10}].map(d=>({...d,label:'Identical model'}))
  const first=displayPlan(four,four[3],[])
  assert.equal(first.items.length,4)
  assert.equal(first.items.filter(d=>d.primary).length,1)
  assert.equal(first.items.find(d=>d.primary).id,10)
  assert.deepEqual(first.targets.map(d=>d.id),[10])
  const reordered=four.toReversed()
  assert.deepEqual(displayPlan(reordered,four[1],[]).targets.map(d=>d.id),[8])
  assert.deepEqual(displayPlan(reordered,four[1],[7,10]).targets.map(d=>d.id),[10,7])
  assert.equal(displayPlan(four,four[1],[7,8,9,10]).targets.length,4)
})
