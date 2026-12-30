import {pivot,tilt,type HatPose} from './hats.ts'
import type {Pose} from './motion.ts'

type Context=CanvasRenderingContext2D
const {sin,cos,PI}=Math
// Red fabric contours measured in the two 656×548 sprites. Keep the horns,
// white brim and pins mapped to the head, even when file:// blocks pixel reads.
const crowns=[
 [[52,285],[50,238],[60,186],[88,141],[124,104],[173,90],[215,90],[275,108],[327,144],[260,164],[228,186],[187,201],[159,220],[124,243],[100,255],[97,214],[71,253],[66,285]],
 [[269,151],[307,114],[355,88],[395,82],[448,86],[487,108],[522,143],[544,193],[558,250],[555,266],[542,266],[529,228],[515,243],[483,224],[433,200],[367,178],[314,169]]
]
export function hatHandle(i:number,x:number,y:number){
 if(y>358)return false
 if((x-(i?554:58))**2+(y-(i?294:315))**2<=36**2)return true
 const outline=crowns[i]
 let inside=false
 for(let j=0,k=outline.length-1;j<outline.length;k=j++){
   const [x0,y0]=outline[k],[x1,y1]=outline[j]
   if((y0>y)!==(y1>y)&&x<x0+(x1-x0)*(y-y0)/(y1-y0))inside=!inside
 }
 return inside
}
// Pins are drawn once in the local coordinate system of the white brim.
export function pin(i:number){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=160
 const c=canvas.getContext('2d')!
 c.translate(80,80);c.scale(.69,.69)
 c.lineCap=c.lineJoin='round'
 if(!i){
   c.beginPath()
   for(let j=0;j<10;j++){
     const a=j*PI/5-PI/2,r=j%2?47:100
     c.lineTo(r*cos(a),r*sin(a))
   }
   c.closePath();c.fillStyle='#4cf3d7';c.fill()
   c.lineWidth=16;c.strokeStyle='#10353f';c.stroke()
   c.lineWidth=11;c.strokeStyle='white'
   c.beginPath();c.moveTo(-34,-9);c.lineTo(-12,-15);c.lineTo(1,-51);c.stroke()
 }else{
   c.fillStyle='#ff87b6';c.strokeStyle='#581c3c';c.lineWidth=14
   c.beginPath();c.moveTo(-66,-52)
   c.bezierCurveTo(-69,-96,-4,-109,19,-81)
   c.bezierCurveTo(64,-99,92,-62,81,-21)
   c.bezierCurveTo(119,19,78,74,48,65)
   c.bezierCurveTo(23,106,-38,95,-49,67)
   c.bezierCurveTo(-98,68,-111,-20,-66,-52)
   c.closePath();c.fill();c.stroke()
   c.beginPath();c.moveTo(-63,-48)
   c.bezierCurveTo(-27,-77,57,-38,34,9)
   c.bezierCurveTo(23,34,-31,33,-32,2)
   c.bezierCurveTo(-33,-20,8,-25,7,0)
   c.moveTo(81,-22);c.quadraticCurveTo(62,59,-46,67)
   c.moveTo(-39,34);c.quadraticCurveTo(-72,1,-34,-41)
   c.stroke()
   c.strokeStyle='#fff3fa';c.lineWidth=10
   c.beginPath();c.moveTo(-39,-66);c.quadraticCurveTo(-17,-80,0,-67);c.stroke()
 }
 return canvas
}
export function drawHat(c:Context,p:HatPose,i:number,mark:HTMLCanvasElement,fabric?:HTMLImageElement){
 c.save()
 c.translate(p.x,p.y);c.rotate(p.angle);c.scale(p.sx,p.sy)
 c.rotate(tilt[i]);c.scale(i?-.26:.26,.26);c.translate(-pivot.x,-pivot.y)
 if(fabric)c.drawImage(fabric,0,0)
 c.drawImage(mark,(i?1180:675)-116,(i?624:669)-116,232,232)
 c.restore()
}
export {hitHat} from './hats.ts'
// Restore the horn in front of the brim during the last few frames of seating.
const masks=['M257 13 L272 10 L312 62 L326 99 L273 123 Z','M379 108 Q470 15 486 70 L509 174 L439 176 L419 167 Z']
export function horn(c:Context,p:Pose,i:number,head:HTMLImageElement){
 c.save()
 c.translate(p.x,p.y);c.rotate(p.angle);c.scale(p.sx,p.sy);c.translate(-328,-400)
 c.clip(new Path2D(masks[i]));c.drawImage(head,0,-148)
 c.restore()
}
