export type Framing={imageZoom:number,imageX:number,imageY:number}
export const centered:Framing={imageZoom:100,imageX:50,imageY:50}
export const zoomRange=[1,300] as const

// Each axis runs from aligned leading edges to aligned trailing edges.
// Thus 50 stays centered across changes to the monitor or preview aspect.
export function frame(viewW:number,viewH:number,imgW:number,imgH:number,f:Framing){
 const scale=Math.max(viewW/imgW,viewH/imgH)
 const w=imgW*scale*f.imageZoom/100,h=imgH*scale*f.imageZoom/100
 const dx=viewW-w,dy=viewH-h
 return {w,h,dx,dy,x:dx*f.imageX/100,y:dy*f.imageY/100,
   fit:Math.max(zoomRange[0],Math.floor(100*Math.min(viewW/imgW,viewH/imgH)/scale+1e-8))}
}
export type Frame=ReturnType<typeof frame>
function position(left:number,limit:number){
 return Math.abs(limit)<.01?50:Math.max(0,Math.min(100,left/limit*100))
}
export function shift(f:Frame,x:number,y:number){
 return {imageX:position(x,f.dx),imageY:position(y,f.dy)}
}
export function zoomAt(f:Frame,from:number,to:number,x:number,y:number){
 const ratio=to/from
 return {imageZoom:to,
   imageX:position(x-(x-f.x)*ratio,f.dx+f.w*(1-ratio)),
   imageY:position(y-(y-f.y)*ratio,f.dy+f.h*(1-ratio))}
}
