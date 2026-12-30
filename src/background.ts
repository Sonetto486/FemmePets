import {centered,frame,type Framing} from './framing.ts'
import {CropDialog} from './crop.ts'

// Wallpaper Engine can supply either D:/... or D%3A/... . Preserve escaped file names.
function fileURL(path:string){
 const local=path.replaceAll('\\','/').replace(/^file:\/+/i,'').replace(/^([a-z])%3a\//i,'$1:/')
 return /^[A-Za-z]:\//.test(local)?'file:///'+local:''
}
type Picture={img:HTMLImageElement,url:string,name:string}
function dispose(pic:Picture|null){
 if(!pic)return
 pic.img.onload=pic.img.onerror=null
 pic.img.remove()
 if(pic.url.startsWith('blob:'))URL.revokeObjectURL(pic.url)
}
declare const __WE__:boolean
export class Background {
 private active:Picture|null=null
 private pending:Picture|null=null
 private stage:HTMLElement
 private cfg:Framing
 private crop?:CropDialog
 private hostPath:string|undefined
 private changed:(name:string,failed:boolean)=>void
 constructor(stage:HTMLElement,cfg:Framing,changed:(name:string,failed:boolean)=>void){
   this.stage=stage;this.cfg=cfg;this.changed=changed
   if(!__WE__)this.crop=new CropDialog(stage)
 }
 get editing(){return !!this.crop?.open}
 get custom(){return !!this.active}
 layout(){
   this.crop?.resize()
   const img=this.active?.img
   if(!img)return
   const {width,height}=this.stage.getBoundingClientRect()
   if(!width||!height)return
   const box=frame(width,height,img.naturalWidth,img.naturalHeight,this.cfg)
   Object.assign(img.style,{width:box.w+'px',height:box.h+'px',left:box.x+'px',top:box.y+'px'})
 }
 light(value:number){
   const v=value/100
   const rgb=(values:number[])=>'rgb('+values.map(n=>n*v).join(',')+')'
   this.stage.style.background='linear-gradient('+rgb([6,9,26])+','+rgb([23,38,65])+')'
   this.stage.style.setProperty('--photo-light',String(v))
   this.crop?.brightness(v)
 }
 private cancel(){
   this.crop?.dismiss()
   dispose(this.pending);this.pending=null
 }
 clear(){
   this.cancel()
   dispose(this.active);this.active=null
   if(this.crop)Object.assign(this.cfg,centered)
   this.changed('',false)
 }
 private apply(pic:Picture,f:Framing){
   if(pic!==this.active)dispose(this.active)
   this.active=pic;this.pending=null
   Object.assign(this.cfg,f)
   this.stage.prepend(pic.img)
   this.layout()
   this.changed(pic.name,false)
 }
 private edit(pic:Picture,initial:Framing){
   this.crop?.show(pic.img,initial,f=>{
     if(f)this.apply(pic,f)
     else this.cancel()
   })
 }
 reframe(){
   this.cancel()
   if(this.active)this.edit(this.active,this.cfg)
 }
 // WE owns framing values, including when the image is cleared or still loading.
 host(path:string){
   if(this.hostPath===path)return
   this.hostPath=path
   if(path)this.select(path)
   else this.clear()
 }
 select(source:string|File){
   this.cancel()
   const local=typeof source==='string'
   const url=local?fileURL(source):URL.createObjectURL(source)
   const img=new Image()
   img.alt='';img.draggable=false
   const pic=this.pending={img,url,name:local?'自定义图片':source.name}
   img.onload=()=>{
     if(this.pending!==pic)return
     img.onload=img.onerror=null
     if(local)this.apply(pic,this.cfg)
     else this.edit(pic,centered)
   }
   img.onerror=()=>{
     if(this.pending!==pic)return
     this.cancel()
     if(local)this.hostPath=undefined
     this.changed(this.active?.name||'',true)
   }
   if(url)img.src=url
   else img.dispatchEvent(new Event('error'))
 }
}
