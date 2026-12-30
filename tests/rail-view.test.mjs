import test from 'node:test'
import assert from 'node:assert/strict'
import {RailView} from '../src/railView.ts'
const rail=(x,y=200,id='w')=>({id,origin:x,width:600,l:x,r:x+600,y})
const moving=()=>{
  const view=new RailView()
  for(let t=0;t<=20;t+=10)view.record([rail(t,200+t)],t)
  return view
}
test('follow lead is small, visual only, and expires at rest',()=>{
  const v=moving(),r=Object.freeze(rail(20,220))
  assert.deepEqual(v.offset(r,23),{x:8,y:8})
  const d=v.offset(r,31)
  assert(Math.hypot(d.x,d.y)<=12.00001)
  assert.equal(v.offset(r,19),undefined)
  assert.equal(v.offset(r,46),undefined)
  assert.equal(v.offset(rail(20,220,'other'),23),undefined)
})
test('a step, stop, reversal, resize or stale IPC cannot carry momentum',()=>{
  for(const [r,t] of [[rail(15,215),30],[rail(20,220),30],[rail(320,520),30],
    [{...rail(30,230),width:300},30],[rail(30,230),90],[rail(30,230),19]]){
    const v=moving()
    v.record([r],t)
    assert.equal(v.offset(r,t+5),undefined)
  }
  const v=new RailView()
  v.record([rail(0)],0);v.record([rail(10)],10)
  assert.equal(v.offset(rail(10),13),undefined)
})
test('split ledges share the actual origin, clearing a surface loses prediction',()=>{
  const v=moving(),r=rail(30,230)
  v.record([{...r,r:140},{...r,l:260}],30)
  assert.deepEqual(v.offset(r,32),{x:7,y:7})
  v.record([],34);v.record([r],40)
  assert.equal(v.offset(r,43),undefined)
  const w=moving();w.reset()
  assert.equal(w.offset(rail(20,220),22),undefined)
})
