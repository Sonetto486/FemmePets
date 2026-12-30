import type {Ledge,World} from './sim.ts'
import {clamp,edge} from './geometry.ts'

export const turnChance=(visit:number)=>visit===1?.75:visit===2?.4:.1
const {abs,min,max}=Math

// A visible top uses desktop x. Wall positions use the same clockwise
// perimeter coordinate as the rest of the simulation.
export type Destination={rail:Ledge|null,d:number,dir:number}
export type Crossing={from:Ledge|null,to:Destination,dir:number,startD:number,scale:number}

// Keep a short settling period after a drag. This affects voluntary walking
// only. Catching, juggling and carrying passengers still use the live spans.
export class Routes {
 private moved=new Map<string,number>()
 update(before:Ledge[],after:Ledge[],time:number){
   for(const id of this.moved.keys())if(!after.some(l=>l.id===id))this.moved.delete(id)
   for(const l of after){
     const old=before.find(p=>p.id===l.id)
     if(old&&(l.y!==old.y||(l.origin??l.l)!==(old.origin??old.l)||l.width!==old.width||l.height!==old.height))
       this.moved.set(l.id,time)
   }
 }
 stable(w:World,l:Ledge){return w.time>=(this.moved.get(l.id)??-1)+.14}
}

export function fitsTop(w:World,l:Ledge,scale:number,hat:boolean,rising=false){
 return (rising||l.y>=(hat?548:450)*scale+4*w.unit)&&l.y<w.h-10*w.unit&&l.r-l.l>=340*scale+28*w.unit
}

// Match the drawn head (~600 sprite units wide) and the physics height.
// Use the same reach in both directions, independent of desktop DPI.
const nearWall=(w:World,l:Ledge,right:boolean,s:number)=>(right?w.w-l.r:l.l)<=600*s*.25
const wallD=(w:World,y:number,right:boolean)=>right?w.w+w.h-y:2*w.w+w.h+y
const inset=(l:Ledge,s:number)=>min(340*s,(l.r-l.l)/2)
const entry=(l:Ledge,dir:number,s:number)=>dir>0?l.l+inset(l,s):l.r-inset(l,s)

// Test the swept interval once, so staying close to a junction for several
// frames never turns the 40% roll into an almost certain detour.
export function fromWall(w:World,d:number,dir:number,distance:number,s:number,hat:boolean):Destination|undefined{
 const side=edge(d,w.w,w.h)
 if(side.i!==1&&side.i!==3)return
 const right=side.i===1,dy=right?-dir:dir
 const r=380*s
 let nearest=Infinity,target:Ledge|undefined
 for(const l of w.ledges){
   if(!nearWall(w,l,right,s)||!fitsTop(w,l,s,hat)||!w.routes.stable(w,l))continue
   const start=clamp(l.y-(dy>0?350:100)*s,r,w.h-r)
   const ahead=(start-side.y)*dy
   if(ahead<=0||ahead>distance||ahead>=nearest)continue
   nearest=ahead;target=l
 }
 if(target&&w.random()<.4){
   const heading=right?-1:1
   return {rail:target,d:entry(target,heading,s),dir:heading}
 }
}

export function fromTop(w:World,src:Ledge,dir:number,s:number,hat:boolean):Destination|undefined{
 if(!w.routes.stable(w,src))return
 const right=dir>0
 if(nearWall(w,src,right,s)){
   const dy=w.random()<.5?-1:1
   const y=clamp(src.y-(dy<0?350:100)*s,380*s,w.h-380*s)
   return {rail:null,d:wallD(w,y,right),dir:right?-dy:dy}
 }
 const lip=right?src.r:src.l,pad=170*s,maxStep=(hat?460:370)*s*.4
 let best=Infinity,target:Destination|undefined
 for(const l of w.ledges){
   if(l.id===src.id||!w.routes.stable(w,l)||!fitsTop(w,l,s,hat))continue
   // An upper top can extend behind the current one. Measure the usable
   // run beyond this lip so a deep overlap never sends the pet backwards.
   const gap=max(0,right?l.l-lip:lip-l.r),dy=abs(l.y-src.y)
   const run=(right?l.r-lip:lip-l.l)-gap
   if(run<2*pad||gap>min(56*w.unit,130*s)||dy>maxStep)continue
   // A gap behind an occluder is not an open path. Flush visible pieces
   // can meet, but only bridge free space between actual frame ends.
   const left=right?src:l,rightTop=right?l:src
   if(gap>0&&((left.origin??left.l)+(left.width??left.r-left.l)>left.r+1||
      (rightTop.origin??rightTop.l)<rightTop.l-1))continue
   const cost=gap+dy
   if(cost<best){target={rail:l,d:lip+dir*(gap+pad),dir};best=cost}
 }
 return target
}
