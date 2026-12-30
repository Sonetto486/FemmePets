import type {World} from './sim.ts'

// Detect individual contacts in simulation time, but keep the expression
// readable at every playback speed. Independent of physics and audio RNG.
export class Smiles {
 private until=[0,0]
 private next=[0,0]
 private hit:World['pair']['hit']=null
 private stack=-1
 private chase:World['hats']['chase']=null
 private flights:World['hats']['flights']=[null,null]
 private call:World['life']['call']=null
 private seed=Math.floor(performance.now()*1000)
 random(){
   this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
   return this.seed/4294967296
 }
 clear(){
   this.until.fill(0);this.next.fill(0)
   this.hit=null;this.stack=-1;this.chase=null;this.call=null;this.flights.fill(null)
 }
 active(w:World,i:number,now:number){
   return now<this.until[i]&&w.visible(i)&&!w.life.resting&&!w.cfg.restLock
 }
 private trySmile(w:World,i:number,now:number,chance:number,duration:number){
   if(i<0||i>1||!w.visible(i)||w.life.resting||w.cfg.restLock||now<this.next[i]||this.random()>=chance)return
   this.until[i]=now+duration
   this.next[i]=now+550
 }
 touch(w:World,i:number,kind:'click'|'lift'|'throw',now:number){
   if(kind==='click')this.trySmile(w,i,now,.35,240)
   if(kind==='lift')this.trySmile(w,i,now,.25,250)
   if(kind==='throw')this.trySmile(w,i,now,.55,300)
 }
 observe(w:World,now:number){
   const hit=w.pair.hit,top=w.stack.top,ch=w.hats.chase
   if(hit&&hit!==this.hit&&hit.strength>0){
     if(hit.kind==='双飞'||hit.kind==='空中相撞'){
       for(let i=0;i<2;i++)this.trySmile(w,i,now,.75,320)
     }else if(hit.kind==='抢回帽子')this.trySmile(w,hit.who,now,.85,330)
     else if(hit.kind==='吃醋跳撞')this.trySmile(w,hit.who,now,.7,320)
     else if(hit.kind!=='叠罗汉')this.trySmile(w,1-hit.who,now,.65,300)
   }
   this.hit=hit
   if(top>=0&&top!==this.stack)this.trySmile(w,top,now,.7,370)
   this.stack=top
   if(!ch)this.chase=null
   else if(ch!==this.chase&&ch.perched(w)){
     this.chase=ch
     this.trySmile(w,ch.thief,now,.85,360)
   }
   for(let i=0;i<2;i++){
     const f=w.hats.flights[i]
     if(!f)this.flights[i]=null
     else if(f!==this.flights[i]&&w.time-f.started>=f.duration){
       this.flights[i]=f
       if(w.events.current?.name==='交换帽子')this.trySmile(w,i,now,.8,340)
     }
   }
   const call=w.life.call
   if(call&&call!==this.call&&call.kind==='藏猫猫')this.trySmile(w,call.role,now,.4,270)
   this.call=call
 }
}
