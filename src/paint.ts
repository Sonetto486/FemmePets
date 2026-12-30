import {socket} from './hats.ts'
import {drawHat,hitHat,horn,pin,hatHandle} from './hatArt.ts'
import {circle} from './encounter.ts'
import {World,type Point} from './sim.ts'
import type {RailView} from './railView.ts'
import type {Smiles} from './smiles.ts'
const {sin,cos,PI}=Math
export const colors=['#70dfed','#ff97b7']
export const edges=['底边','右侧','顶边','左侧']
export const icons=['02','Femme']
export const url=(i:number,hat=true)=>'./sprites/'+icons[i]+(hat?'-hat':'')+'.png'
// Hit tests only use a single alpha threshold. Discard the full RGBA readback.
export function hitMask(pixels:Uint8ClampedArray){
 const mask=new Uint8Array(Math.ceil(pixels.length/32))
 for(let i=0,j=3;j<pixels.length;i++,j+=4){
   if(pixels[j]>60)mask[i>>3]|=1<<(i&7)
 }
 return mask
}
export const covered=(mask:Uint8Array,n:number)=>!!(mask[n>>3]&(1<<(n&7)))
async function asset(i:number){
 const img=new Image()
 img.src=url(i%2,i<2);await img.decode()
 const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height
 const c=cv.getContext('2d',{willReadFrequently:true})!
 c.drawImage(img,0,0)
 let mask:Uint8Array|undefined
 try{mask=hitMask(c.getImageData(0,0,cv.width,cv.height).data)}catch{/* An opaque origin can restrict canvas readback. */}
 cv.width=cv.height=0
 return {img,mask}
}
export async function assets(){
 const fabric=new Image()
 fabric.src='./sprites/santa.png'
 const [heads]=await Promise.all([Promise.all([0,1,2,3].map(asset)),fabric.decode()])
 const smiles=await Promise.all(heads.map(async({img})=>{
   const face=new Image()
   face.src=img.src.replace('/sprites/','/expressions/')
   try{await face.decode();return face}catch{return img}
 }))
 return {heads,fabric,smiles}
}
import type {Pose} from './motion.ts'
const snow=Array.from({length:200},(_,j)=>({
 z:.5+.5*sin(j*472.36),base:(j*119.73+sin(j*91.23)*182+1910)%1860
}))
export class Paint{
 w:World;c:CanvasRenderingContext2D;imgs:Awaited<ReturnType<typeof assets>>['heads'];fabric:HTMLImageElement
 pins=[pin(0),pin(1)]
 customBackground=false
 poses:Pose[]=[];pointer={x:-1,y:-1}
 railView?:RailView
 reactions?:Smiles
 private smiles:HTMLImageElement[]
 private railTime=0
 private clipY=[Infinity,Infinity]
 constructor(canvas:HTMLCanvasElement,world:World,imgs:Awaited<ReturnType<typeof assets>>){
  this.w=world;this.c=canvas.getContext('2d')!;this.imgs=imgs.heads;this.fabric=imgs.fabric
  this.smiles=imgs.smiles
 }
 flake(x:number,y:number,r:number,a:number){
   const c=this.c;c.beginPath()
   for(let j=0;j<8;j++){
     const s=r*(j%2?.29:1);c.lineTo(x+s*cos(a+j*PI/4),y+s*sin(a+j*PI/4))
   }
   c.closePath();c.fillStyle='#f1e6c9';c.fill()
 }
 draw(){
   if(this.railView)this.railTime=performance.timeOrigin+performance.now()
   const {c,w}=this,{w:W,h:H,time:t,unit:u,cfg}=w
   c.setTransform(c.canvas.width/W,0,0,c.canvas.height/H,0,0)
   c.clearRect(0,0,W,H)
   if(cfg.snow&&!this.customBackground){
    const a=w.time*cfg.wind/100
    for(let j=0;j<cfg.flakes;j++){
      const {z,base}=snow[j],x=(30+base+32*sin(.47*a+j))*W/1920
      const y=((j*872.35+(32+49*z)*a)%1120-20)*H/1080,r=(1.05+z*z*2.55)*u
      c.globalAlpha=(.26+.36*z)*(.8+.2*cos(1.5*t+j*8))
      if(j%11===0)this.flake(x,y,r*2.3,a*.31+j)
      else{c.fillStyle='#c5d9ee';c.beginPath();c.arc(x,y,r,0,2*PI);c.fill()}
    }
    c.globalAlpha=1
   }
   const front=w.stack.top>=0?w.stack.top:w.drag===0?0:1
   if(w.visible(1-front))this.actor(1-front)
   if(w.visible(front))this.actor(front)
   if(w.hats.active)for(const i of [0,1]){
     const p=this.poses[i],cap=w.hats.pose(w,i,p)
     if(!cap)continue
     drawHat(c,cap,i,this.pins[w.hats.mark(i)],this.fabric)
     const home=socket(p,i)
     if(Math.hypot(cap.x-home.x,cap.y-home.y)<45*p.sy)horn(c,p,i,this.imgs[i+2].img)
   }
   if(w.hats.hand){
     const i=w.hats.hand.owner,j=w.hats.target(w)
     const cap=w.hats.carriedPose(w,this.poses[i])
     drawHat(c,cap,i,this.pins[w.hats.mark(i)],this.fabric)
     if(j>=0){
       const p=this.poses[j]
       c.save();c.translate(p.x,p.y);c.rotate(p.angle)
       const r=Math.max(15*u,5*W/c.canvas.clientWidth)
       c.lineWidth=r*.28;c.strokeStyle='#3d1932';c.lineJoin='round'
       for(const side of [-1,1]){
         this.flake(side*(272*p.sy+r*.65),-229*p.sy,r,side*.22)
         c.stroke()
       }
       c.restore()
     }
   }
   const theft=w.hats.chase
   if(theft){
     const i=theft.owner,h=theft.sample(w)
     drawHat(c,h,i,this.pins[w.hats.mark(i)],this.fabric)
     const j=theft.returning?i:theft.thief
     if(theft.returning||!theft.two){
       const p=this.poses[j],home=socket(p,j)
       if(Math.hypot(h.x-home.x,h.y-home.y)<45*p.sy)horn(c,p,j,this.imgs[j+2].img)
     }
   }
   const hit=w.pair.hit
   if(cfg.collisions&&cfg.sparks&&hit&&hit.strength&&t-hit.time<.34){
     const f=(t-hit.time)/.34,z=u*(.75+.25*hit.strength)
     c.save()
     c.globalAlpha=1-f*f
     for(let j=0;j<8;j++){
       const rad=j*PI/4+.29,d=(14+98*(1-(1-f)**2))*(j%2?.78:1)*z
       this.flake(hit.x+d*cos(rad),hit.y+d*sin(rad)-26*f*z,(j%2?8:14)*z*(1-f*.8),f*1.4+j)
     }
     c.restore()
   }
   if(cfg.contacts){
     for(const i of [0,1]){
       if(!w.visible(i))continue
       const {x,y,r}=circle(w,i)
       c.save();c.strokeStyle=colors[i];c.lineWidth=2*u;c.setLineDash([6*u,4*u])
       c.beginPath();c.arc(x,y,r,0,PI*2);c.stroke();c.restore()
     }
   }
   if(cfg.mouse&&this.pointer.x>=0){
     const {x,y}=this.pointer;c.strokeStyle='#ffdf99';c.lineWidth=1.5*u
     c.beginPath();c.arc(x,y,11*u,0,PI*2);c.moveTo(x-18*u,y);c.lineTo(x+18*u,y);c.moveTo(x,y-18*u);c.lineTo(x,y+18*u);c.stroke()
   }
 }
 actor(i:number){
   const {w,c}=this,{w:W,h:H,cfg,unit:u}=w,a=w.actors[i]
   const pose=this.poses[i]=a.body.pose(w,i)
   const rail=a.body.rail
   const support=w.stack.top===i?w.actors[w.stack.base].body:a.body
   const offset=support.rail&&support.mode==='ledge'?this.railView?.offset(support.rail,this.railTime):undefined
   if(offset){pose.x+=offset.x;pose.y+=offset.y}
   this.clipY[i]=rail?rail.y+(offset?.y??0):Infinity
   const {x,y,angle,sx,sy,image}=pose
   if(cfg.trails){
     if(w.time-a.sample>=.045){a.sample=w.time;a.trail.push({x:x+sin(angle)*(image<2?230:185)*sy,y:y-cos(angle)*(image<2?230:185)*sy});if(a.trail.length>72)a.trail.shift()}
     c.save();c.strokeStyle=colors[i];c.lineWidth=3*u;c.globalAlpha=.6;c.beginPath()
     for(const p of a.trail)c.lineTo(p.x,p.y)
     c.stroke();c.restore()
   }
   c.save()
   if(a.body.rail){
     c.beginPath();c.rect(0,0,W,this.clipY[i]);c.clip()
   }
   c.translate(x,y);c.rotate(angle);c.scale(sx,sy)
   const chase=w.hats.chase
   const tuck=chase?.thief===i?chase.tuck(w):0
   if(tuck){
     c.translate(0,-38*chase!.original*tuck/sy)
     c.scale(1-.15*tuck,1-.15*tuck)
   }
   const detached=image<2&&w.hats.bare(i)
   const index=detached?i+2:image
   const smile=a.body.bonk>0||this.reactions?.active(w,i,performance.now())
   c.drawImage(smile?this.smiles[index]:this.imgs[index].img,-328,-548)
   c.strokeStyle=colors[i];c.lineWidth=4
   if(cfg.bounds){c.setLineDash([14,10]);c.strokeRect(-328,-548,656,548);c.setLineDash([])}
   if(cfg.arrows&&a.body.mode==='edge'){
     c.scale(i?-1:1,1);c.beginPath();c.moveTo(-65,-567);c.lineTo(75,-567);c.lineTo(49,-590);c.moveTo(75,-567);c.lineTo(49,-544);c.stroke()
   }
   c.restore()
   if(image<2&&!detached&&!tuck)drawHat(c,socket(pose,i),i,this.pins[w.hats.mark(i)])
   if(cfg.arrows&&a.body.mode==='air'){
     const {x,y,vx,vy}=a.body,theta=Math.atan2(vy,vx),len=Math.hypot(vx,vy)*.14
     c.save();c.translate(x,y);c.rotate(theta);c.strokeStyle=colors[i];c.lineWidth=4*u
     c.beginPath();c.moveTo(0,0);c.lineTo(len,0);c.lineTo(len-13*u,-8*u);c.moveTo(len,0);c.lineTo(len-13*u,8*u);c.stroke();c.restore()
   }
 }
 handle(p:Point,i:number){
   const a=this.poses[i]
   if(!a||a.image>=2||!this.w.hats.canTake(this.w,i))return false
   const dx=p.x-a.x,dy=p.y-a.y
   return hatHandle(i,328+(dx*cos(a.angle)+dy*sin(a.angle))/a.sx,
     548+(dy*cos(a.angle)-dx*sin(a.angle))/a.sy)
 }
 hit(p:Point){
  const w=this.w,ch=w.hats.chase
  if(w.cfg.restLock)return -1
  if(ch&&!ch.returning&&(ch.chasing||ch.paused||ch.tuck(w)>0)&&hitHat(p,ch.sample(w),ch.owner))return ch.thief
  for(const i of this.w.stack.top===0?[0,1]:[1,0]){
   const a=this.poses[i];if(!w.visible(i)||!a)continue
   const rail=w.actors[i].body.rail
   if(rail&&p.y>=this.clipY[i])continue
   const dx=p.x-a.x,dy=p.y-a.y
   const x=Math.floor(328+(dx*cos(a.angle)+dy*sin(a.angle))/a.sx)
   const y=Math.floor(548+(dy*cos(a.angle)-dx*sin(a.angle))/a.sy)
   if(x<0||x>=656||y<0||y>=548)continue
   const image=this.w.hats.bare(i)?i+2:a.image
   const mask=this.imgs[image].mask
   if(mask?covered(mask,y*656+x):((x-328)/238)**2+((y-406)/(image<2?268:212))**2<1||
      image<2&&hitHat(p,socket(a,i),i))return i
  }
  return -1
 }
}
