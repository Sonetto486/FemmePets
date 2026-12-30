import {centered,frame,shift,zoomAt,zoomRange,type Framing,type Frame} from './framing.ts'

const [minZoom,maxZoom]=zoomRange
export class CropDialog{
 private dialog=document.createElement('dialog')
 private stage:HTMLElement
 private area:HTMLElement
 private photo:HTMLImageElement|null=null
 private zoom:HTMLInputElement
 private output:HTMLOutputElement
 private draft={...centered}
 private box:Frame|null=null
 private grip:{id:number,x:number,y:number}|null=null
 private done?: (f?:Framing)=>void
 constructor(stage:HTMLElement){
   this.stage=stage
   const d=this.dialog
   d.id='cropDialog'
   d.setAttribute('aria-labelledby','cropTitle')
   d.innerHTML=`<div class="line cropHeading"><h2 id="cropTitle">调整图片区域</h2>
     <div class="grow"></div><button id="fitPhoto">完整显示</button><button id="fillPhoto">铺满</button></div>
     <div id="cropSpace"><div id="cropArea" tabindex="0" autofocus aria-label="拖动图片或用方向键调整位置"></div></div>
     <div class="line cropZoom"><button id="zoomOut" aria-label="缩小">−</button>
       <input type="range" id="cropZoom" aria-label="图片缩放" min="${minZoom}" max="${maxZoom}">
       <button id="zoomIn" aria-label="放大">＋</button><output for="cropZoom"></output></div>
     <div class="line cropFoot"><p>拖动图片调整位置，滚轮缩放</p><div class="grow"></div>
       <button id="cancelPhoto">取消</button><button id="applyPhoto">确认使用</button></div>`
   document.body.append(d)
   const area=this.area=d.querySelector<HTMLElement>('#cropArea')!
   this.output=d.querySelector('output')!
   const zoom=this.zoom=d.querySelector('input')!
   zoom.oninput=()=>this.scale(+zoom.value)
   const button=(id:string)=>d.querySelector<HTMLButtonElement>('#'+id)!
   button('zoomOut').onclick=()=>this.scale(this.draft.imageZoom-10)
   button('zoomIn').onclick=()=>this.scale(this.draft.imageZoom+10)
   button('fitPhoto').onclick=()=>{this.draft={...centered,imageZoom:this.box?.fit??100};this.draw()}
   button('fillPhoto').onclick=()=>{this.draft={...centered};this.draw()}
   button('applyPhoto').onclick=()=>this.finish(true)
   button('cancelPhoto').onclick=()=>this.finish(false)
   d.oncancel=e=>{e.preventDefault();this.finish(false)}
   area.onpointerdown=e=>{
     if(e.button!==0||this.grip||!this.box)return
     area.setPointerCapture(e.pointerId)
     this.grip={id:e.pointerId,x:e.clientX-this.box.x,y:e.clientY-this.box.y}
     area.classList.add('moving')
   }
   area.onpointermove=e=>{
     const g=this.grip
     if(!g||e.pointerId!==g.id||!this.box)return
     Object.assign(this.draft,shift(this.box,e.clientX-g.x,e.clientY-g.y))
     this.draw()
   }
   area.onlostpointercapture=()=>this.ungrab()
   area.onwheel=e=>{
     e.preventDefault()
     const r=area.getBoundingClientRect()
     this.scale(this.draft.imageZoom-Math.sign(e.deltaY)*5,e.clientX-r.left,e.clientY-r.top)
   }
   area.onkeydown=e=>{
     if(!this.box)return
     const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
     const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
     if(!dx&&!dy)return
     e.preventDefault()
     Object.assign(this.draft,shift(this.box,this.box.x+dx*8,this.box.y+dy*8))
     this.draw()
   }
   new ResizeObserver(()=>this.resize()).observe(area.parentElement!)
 }
 get open(){return this.dialog.open}
 brightness(v:number){this.dialog.style.setProperty('--photo-light',String(v))}
 show(img:HTMLImageElement,initial:Framing,done:(f?:Framing)=>void){
   const {imageZoom,imageX,imageY}=initial
   this.draft={imageZoom,imageX,imageY}
   this.done=done
   this.photo=img.cloneNode(false) as HTMLImageElement
   this.photo.removeAttribute('style')
   this.area.replaceChildren(this.photo)
   this.dialog.showModal()
   this.resize()
 }
 private ungrab(){this.grip=null;this.area.classList.remove('moving')}
 dismiss(){
   this.ungrab();this.photo=null;this.box=null;this.done=undefined
   this.area.replaceChildren()
   if(this.open)this.dialog.close()
 }
 private finish(commit:boolean){
   const done=this.done
   this.dismiss()
   done?.(commit?this.draft:undefined)
 }
 resize(){
   if(!this.open)return
   const {width,height}=this.stage.getBoundingClientRect()
   const {clientWidth:w,clientHeight:h}=this.area.parentElement!
   if(!(width&&height&&w&&h))return
   const k=Math.min(w/width,h/height)
   this.area.style.width=k*width+'px'
   this.area.style.height=k*height+'px'
   this.area.style.background=this.stage.style.background
   this.ungrab();this.draw()
 }
 private scale(value:number,x?:number,y?:number){
   if(!this.box)return
   const r=this.area.getBoundingClientRect()
   const to=Math.min(maxZoom,Math.max(minZoom,value))
   this.draft=zoomAt(this.box,this.draft.imageZoom,to,x??r.width/2,y??r.height/2)
   this.draw()
 }
 private draw(){
   const img=this.photo
   if(!img)return
   const {width,height}=this.area.getBoundingClientRect()
   if(!img.naturalWidth){img.onload=()=>this.draw();return}
   const b=this.box=frame(width,height,img.naturalWidth,img.naturalHeight,this.draft)
   Object.assign(img.style,{width:b.w+'px',height:b.h+'px',left:b.x+'px',top:b.y+'px'})
   const z=this.draft.imageZoom
   this.zoom.value=String(z)
   this.zoom.style.setProperty('--pct',(z-minZoom)*100/(maxZoom-minZoom)+'%')
   this.output.value=z+'%'
 }
}
