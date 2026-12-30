import test from 'node:test'
import assert from 'node:assert/strict'
import policy from '../desktop/policy.cjs'
const {defaults,sanitize,reason,classify}=policy
const b={x:0,y:0,width:2560,height:1440}
const normal={left:26,top:70,right:1512,bottom:837},max={left:0,top:0,right:2560,bottom:1382}
const full={...max,bottom:1440}
test('Window geometry separates small, maximized, full and other monitor',()=>{
  assert.equal(classify(b,normal,normal,false),null)
  assert.equal(classify(b,max,{...max,top:40},true),'max')
  assert.equal(classify(b,full,full,true),'full')
  assert.equal(classify(b,full,{...full,bottom:1438},true),'max')
  assert.equal(classify(b,full,null,false),'full')
  assert.equal(classify(b,{...max,left:-2560,right:0},null,true),null)
})
test('Hide rules include obscured maximized apps, lock and manual pause',()=>{
  assert.equal(reason({max:true},defaults),'窗口最大化')
  assert.equal(reason({max:true},{...defaults,hideMax:false}),'')
  assert.equal(reason({max:true,full:true},{...defaults,hideMax:false}),'全屏应用')
  assert.equal(reason({locked:true,manual:true},defaults),'已锁屏')
  assert.equal(reason({manual:true},defaults),'手动暂停')
  assert.equal(reason({},defaults),'')
})
test('Corrupt settings do not enable unwanted sound or desktop behavior',()=>{
  assert.deepEqual(sanitize(defaults),defaults)
  assert.deepEqual(sanitize({voiceMode:7,show0:'false',size0:0,frameLimit:500,script:'x'}),defaults)
  assert.equal(sanitize({voiceMode:0}).voiceMode,0)
})
