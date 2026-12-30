import assert from 'node:assert/strict'
import test from 'node:test'
import {frame,shift,zoomAt,centered} from '../src/framing.ts'
import {readConfig} from '../src/sim.ts'
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6)
test('fill and fit preserve proportions across portrait, square and ultrawide windows',()=>{
 for(const [w,h] of [[1920,1080],[3440,1440],[390,844],[900,900]])for(const [a,b] of [[600,1200],[900,900],[3840,1080],[1920,1080]]){
   const fill=frame(w,h,a,b,centered)
   const fit=frame(w,h,a,b,{...centered,imageZoom:fill.fit})
   for(const f of [fill,fit]){
     near(f.w/f.h,a/b);near(f.x*2+f.w,w);near(f.y*2+f.h,h)
   }
   assert.ok(fill.w>=w-.001&&fill.h>=h-.001)
   assert.ok(fit.w<=w+.001&&fit.h<=h+.001)
 }
})
test('zoom under the cursor and reframe at the same aspect ratio',()=>{
 const old={imageX:21.4,imageY:65.9,imageZoom:124}
 const box=frame(700,450,600,800,old)
 const next=zoomAt(box,124,183,260,192)
 const b=frame(700,450,600,800,next)
 near((260-b.x)/b.w,(260-box.x)/box.w)
 near((192-b.y)/b.h,(192-box.y)/box.h)
 const large=frame(1400,900,600,800,readConfig(next))
 near(b.x*2,large.x);near(b.y*2,large.y)
 assert.throws(()=>readConfig({imageZoom:301}))
 assert.throws(()=>readConfig({imageY:-1}))
})
test('drags stop at image edges and exact fit does not divide by zero',()=>{
 const f=frame(700,450,700,450,centered)
 assert.deepEqual(shift(f,3,0),{imageX:50,imageY:50})
 const b=frame(700,450,700,450,{...centered,imageZoom:200})
 assert.deepEqual(shift(b,500,-1300),{imageX:0,imageY:100})
})
