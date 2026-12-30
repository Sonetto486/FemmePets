export const clamp=(a:number,b:number,c:number)=>Math.max(b,Math.min(c,a))
export const wrap=(x:number,n:number)=>(x%n+n)%n
export const step=1/60
export function edge(d:number,w:number,h:number){
 const p=2*(w+h);d=wrap(d,p)
 if(d<w)return {x:d,y:h,i:0}
 if(d<w+h)return {x:w,y:h+w-d,i:1}
 if(d<2*w+h)return {x:2*w+h-d,y:0,i:2}
 return {x:0,y:d-2*w-h,i:3}
}
export function nearest(x:number,y:number,w:number,h:number){
 x=clamp(x,0,w);y=clamp(y,0,h)
 const m=Math.min(h-y,w-x,y,x)
 return m===h-y?x:m===w-x?w+h-y:m===y?2*w+h-x:2*w+h+y
}
// Keep faces inside the viewport by rolling the sprite around an inset pivot.
export function corner(d:number,w:number,h:number,r:number){
 d=wrap(d,2*(w+h))
 const e=edge(d,w,h)
 const from=[0,w,w+h,2*w+h][e.i],len=e.i%2?h:w
 const j=e.i+(d-from>len/2?1:0),delta=d-from-(j-e.i)*len
 const u=clamp(.5+.5*delta/r,0,1)
 const angle=-(j-1+u)*Math.PI/2
 if(u===0||u===1)return {x:e.x,y:e.y,angle,edge:e.i}
 const cx=j===1||j===2?w-r:r,cy=j===2||j===3?r:h-r
 return {x:cx-r*Math.sin(angle),y:cy+r*Math.cos(angle),angle,edge:e.i}
}
