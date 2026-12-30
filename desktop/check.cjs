// Short, muted, invisible integration check. Synthetic input stays in our renderer.
const assert=require('node:assert/strict')
const {BrowserWindow}=require('electron')
const {ledges}=require('./policy.cjs')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async({win,ipcMain,screen,sample,settings,capture,menu})=>{
  const wc=win.webContents,run=s=>wc.executeJavaScript(s)
  assert(menu().items.some(item=>item.label==='退出桌宠'))
  // Check the actual native extended style while still hidden. No real clicks.
  const style=require('koffi').load('user32.dll').func('int GetWindowLongW(uint64_t,int)')
  const hwnd=win.getNativeWindowHandle().readBigUInt64LE()
  const transparent=()=>!!(style(hwnd,-20)&0x20)
  assert(transparent())
  capture(true);assert(!transparent())
  capture(false);assert(transparent())
  console.log('PASS tray, native click-through on / off / on')
  const send=(paused,props={})=>wc.send('state',{paused,props:{...settings,...props,voiceMode:0}})
  const hit=[]
  ipcMain.on('hit',(e,on)=>{if(e.sender===wc)hit.push(on)})
  const display=screen.getPrimaryDisplay(),work=display.workArea
  const bounds=screen.dipToScreenRect(null,display.bounds)
  const {full,max}=sample(bounds)
  console.log('display',work,'detected',{full,max})
  const panel=new BrowserWindow({
    x:work.x+Math.round(work.width*.12),y:work.y+Math.round(work.height*.64),
    width:Math.round(work.width*.76),height:Math.round(work.height*.26),
    title:'FemmePets · Invisible window check',opacity:0,show:false,skipTaskbar:true
  })
  panel.setIgnoreMouseEvents(true)
  panel.showInactive()
  await sleep(250)
  const handle=String(panel.getNativeWindowHandle().readBigUInt64LE())
  const rectangles=()=>sample(bounds,false,true,handle).frames
  const edges=()=>ledges(rectangles(),screen.dipToScreenRect(null,work),display.scaleFactor)
  const spans=edges()
  assert.equal(spans.length,1)
  const shelf=spans[0]
  assert(Math.abs(shelf.y-work.height*.64)<16)
  console.log('PASS native top edge',shelf.y,'DIP')
  // Only the invisible self-test uses synthetic mouse events. Keep the
  // user's real cursor from changing the test renderer's last hit.
  await run(`for (const type of ['mousemove','mousedown','mouseup']) {
    window.addEventListener(type,e=>{if(e.isTrusted)e.stopImmediatePropagation()},true)
  }`)
  win.showInactive()
  send(false)
  await sleep(450)
  const sampleCanvas=()=>run(`(()=>{
    const c=document.querySelector('canvas'), w=c.width,h=c.height
    const a=c.getContext('2d').getImageData(0,0,w,h).data
    let n=0,x=0,y=0
    for(let j=0;j<h;j+=3)for(let i=0;i<w;i+=3)if(a[(j*w+i)*4+3]>128){n++;x+=i;y+=j}
    return {n,x,y,visibility:document.visibilityState,alpha:a[4*(Math.floor(h/2)*w+Math.floor(w/2))+3],
      background:getComputedStyle(document.querySelector('#view')).backgroundColor}
  })()`)
  const first=await sampleCanvas()
  console.log('canvas',first)
  assert(first.n>200&&first.alpha===0&&first.background==='rgba(0, 0, 0, 0)')
  await sleep(220)
  assert.notDeepEqual(await sampleCanvas(),first)
  send(false,{speed0:0,speed1:0,show1:false})
  await sleep(120)
  const p=await run(`(()=>{
    const c=document.querySelector('canvas'),w=c.width,h=c.height
    const a=c.getContext('2d').getImageData(0,0,w,h).data
    const y=h-Math.round(h*.044)
    for(let i=50;i<w-50;i++)if([i,i-48,i+48].every(x=>a[(y*w+x)*4+3]>240))
      return {x:Math.round(i*c.clientWidth/w),y:Math.round(y*c.clientHeight/h)}
  })()`)
  assert(p)
  const mouse=(type,x,y,buttons=0)=>run(`document.querySelector('canvas').dispatchEvent(new MouseEvent('${type}',{bubbles:true,clientX:${x},clientY:${y},buttons:${buttons}}))`)
  await mouse('mousemove',p.x,p.y)
  await sleep(80)
  console.log('hover',p,hit)
  assert(hit.includes(true))
  await mouse('mousedown',p.x,p.y,1)
  await sleep(260)
  assert.equal(await run("document.querySelector('canvas').style.cursor"),'grabbing')
  const x=Math.round(work.width*.5),y=Math.round(work.height*.32)
  wc.send('ledges',spans)
  await mouse('mousemove',x,y,1)
  await sleep(180)
  assert.equal(hit.at(-1),true)
  await mouse('mouseup',x,y)
  await mouse('mousemove',4,4);await sleep(100)
  assert.equal(hit.at(-1),false)
  await sleep(850)
  const width=await run("document.querySelector('canvas').width")
  const height=await run("document.querySelector('canvas').height")
  const cx=p=>p.x/p.n*work.width/width
  const cy=p=>p.y/p.n*work.height/height
  // A hidden renderer can finish a paint after the timer fires. Wait for
  // two matching paints, keeping the same position tolerances on both.
  async function settledAt(label,x,y,tolerance){
    const deadline=performance.now()+1300
    const initial=x===undefined
    let matches=0,p
    do{
      p=await sampleCanvas()
      if(p.n>100&&Math.abs(cx(p)-x)<tolerance&&Math.abs(cy(p)-y)<tolerance){
        if(++matches===2)return p
      }else matches=0
      if(initial){x=cx(p);y=cy(p)}
      await sleep(55)
    }while(performance.now()<deadline)
    throw Error(label+' expected '+[x,y]+' got '+[cx(p),cy(p)])
  }
  const landing=await settledAt('initial landing',undefined,undefined,6)
  assert(landing.n>100)
  const centerY=landing.y/landing.n*work.height/height
  console.log('landing center',centerY)
  assert(centerY<shelf.y&&centerY>shelf.y-work.height*.22)
  const home=panel.getBounds()
  const u=Math.min(work.width/1920,work.height/1080)
  async function relocate(box){
    panel.setBounds(box)
    await sleep(45)
    const rails=edges()
    assert.equal(rails.length,1)
    wc.send('ledges',rails)
    return rails[0]
  }
  // Follow a native diagonal move in both directions, with walking disabled.
  for(const side of [1,-1]){
    const dest=await relocate({...home,x:home.x+side*Math.round(work.width*.08),y:home.y-side*Math.round(work.height*.07)})
    await sleep(130)
    await settledAt('diagonal move',cx(landing)+dest.origin-shelf.origin,centerY+dest.y-shelf.y,6)
  }
  console.log('PASS native horizontal and vertical support displacement')
  await relocate(home)
  // Place Femme onto 02 via real renderer hit testing. Party mode makes a
  // gentle placement deterministic. The test window stays hidden and muted.
  send(false,{speed0:0,speed1:0,party:true,interest:0})
  await sleep(180)
  const face=await run(`(()=>{
    const c=document.querySelector('canvas'),w=c.width,h=c.height
    const y=h-Math.round(h*.044),a=c.getContext('2d').getImageData(0,y,w,1).data
    const row=[]
    for(let j=0;j<w;j++)if(a[j*4+3]>240)row.push(j)
    return {x:row[Math.floor(row.length/2)]*c.clientWidth/w,y:y*c.clientHeight/h}
  })()`)
  assert(Number.isFinite(face.x))
  await mouse('mousedown',face.x,face.y,1)
  await sleep(235)
  const headX=cx(landing),headY=shelf.y-232*u
  await mouse('mousemove',face.x,headY,1)
  await sleep(130)
  await mouse('mousemove',headX,headY,1)
  await sleep(180)
  await mouse('mouseup',headX,headY)
  await mouse('mousemove',4,4)
  await sleep(720)
  const stacked=await sampleCanvas()
  console.log('native stack centre',cx(stacked),cy(stacked),'base',headX,centerY)
  assert(stacked.n>landing.n*1.5&&Math.abs(cx(stacked)-headX)<38*u)
  assert(cy(stacked)<centerY-47*u&&cy(stacked)>centerY-106*u)
  const shifted=await relocate({...home,x:home.x+Math.round(130*u),y:home.y-Math.round(85*u)})
  await sleep(170)
  const carried=await sampleCanvas()
  assert(Math.abs(cx(carried)-cx(stacked)-(shifted.origin-shelf.origin))<10*u)
  assert(Math.abs(cy(carried)-cy(stacked)-(shifted.y-shelf.y))<10*u)
  await relocate(home)
  send(false,{speed0:0,speed1:0,show1:false})
  await sleep(160)
  assert(Math.abs(cy(await sampleCanvas())-centerY)<8*u)
  console.log('PASS window stack via mouse, shared translation and single-pet recovery')
  // Probe our own invisible HWND only. Reverse midway and stop at home.
  const {probeFrame}=require('./windows.cjs')
  const cache=rectangles(),physicalWork=screen.dipToScreenRect(null,work)
  const started=performance.now()
  let changes=0
  for(let i=1;i<=32;i++){
    const step=Math.min(i,32-i)
    panel.setBounds({...home,x:home.x+step*3,y:home.y-step*2})
    await sleep(8)
    if(!probeFrame(cache,BigInt(handle)))continue
    const rails=ledges(cache,physicalWork,display.scaleFactor)
    wc.send('ledges',rails,performance.timeOrigin+performance.now())
    changes++
  }
  const ms=performance.now()-started
  assert(changes>=24)
  await sleep(130)
  assert.deepEqual(ledges(cache,physicalWork,display.scaleFactor),edges())
  const settled=await sampleCanvas()
  assert(Math.abs(cx(settled)-cx(landing))<6&&Math.abs(cy(settled)-cy(landing))<6)
  async function expectHit(x,y,expected){
    const cursor=hit.length
    await mouse('mousemove',Math.round(x),Math.round(y))
    for(let n=0;n<30&&hit.length===cursor;n++)await sleep(20)
    assert(hit.length>cursor&&hit.at(-1)===expected,
      JSON.stringify({x,y,expected,received:hit.slice(cursor)}))
  }
  await expectHit(cx(settled),cy(settled),true)
  await expectHit(4,4,false)
  console.log('PASS native drag, reverse, stop and hit test',changes,'updates in',Math.round(ms),'ms')
  // Shrink the same window out from under the pet, restore it below the
  // falling body and catch it again. Verify by moving it once more.
  send(false,{show1:false,speed0:0,rate:.5})
  for(let j=0;j<2;j++){
    await relocate({...home,width:Math.round(work.width*.23)})
    await sleep(230)
    const falling=await sampleCanvas()
    assert(cy(falling)>centerY+work.height*.005)
    await relocate({...home,y:home.y+Math.round(work.height*.17)})
    await sleep(175)
    await relocate(home)
    await sleep(640)
    const caught=await sampleCanvas()
    assert(Math.abs(cy(caught)-centerY)<6)
  }
  console.log('PASS native repeated catch on the original window')
  send(false,{show1:false,speed0:100})
  await sleep(400)
  const crawl=await sampleCanvas()
  assert(Math.abs(crawl.x/crawl.n-landing.x/landing.n)>height*.012)
  // Move the transparent test panel at a controlled real-time speed.
  // The normal renderer must infer a reversal from the measured bounds.
  send(false,{show1:false,speed0:0,rate:1})
  await sleep(100)
  async function moveNative(dx,dy){
    panel.setBounds({...home,x:home.x+Math.round(dx*u),y:home.y+Math.round(dy*u)})
    const rails=edges()
    assert.equal(rails.length,1)
    wc.send('ledges',rails,performance.timeOrigin+performance.now())
  }
  async function sweep(vx,vy){
    const start=performance.now()
    let elapsed=0
    do{
      elapsed=performance.now()-start
      await moveNative(vx*elapsed,vy*elapsed)
      await sleep(12)
    }while(elapsed<72)
    return elapsed
  }
  const fallTime=await sweep(0,1.9)
  const fall=await sampleCanvas()
  assert(cy(fall)<centerY+(fallTime*1.9-12)*u)
  await sleep(700)
  await settledAt('pull-away recatch',cx(fall),centerY+fallTime*1.9*u,7)
  console.log('PASS native pull-away, free fall and re-catch')
  await relocate(home);await sleep(180)
  const before=await sampleCanvas()
  const distance=1.12*await sweep(1.12,0)
  await moveNative(distance-20,0)
  await sleep(175)
  const thrown=await sampleCanvas()
  console.log('flight from moving ledge (DIP)',Math.round(cx(thrown)-cx(before)-(distance-20)*u),Math.round(cy(thrown)-centerY))
  assert(cy(thrown)<centerY-20*u&&cx(thrown)>cx(before)+(distance+28)*u)
  await sleep(900)
  assert(Math.abs(cy(await sampleCanvas())-centerY)<7)
  console.log('PASS native reversal, forward flight and landing')
  // Keep the output muted, but exercise real file decoding, Web Audio
  // source starts and the closed-eye sprite in this disposable renderer.
  assert(wc.isAudioMuted())
  await run(`(()=>{
    const audio=AudioBufferSourceNode.prototype,canvas=CanvasRenderingContext2D.prototype
    const start=audio.start,draw=canvas.drawImage
    window.tossCheck={lines:0,smiles:0}
    audio.start=function(...args){
      const result=start.apply(this,args)
      if(this.buffer?.duration>.1)window.tossCheck.lines++
      return result
    }
    canvas.drawImage=function(image,...args){
      if(image.src?.includes('/expressions/'))window.tossCheck.smiles++
      return draw.call(this,image,...args)
    }
  })()`)
  wc.send('state',{paused:false,props:{...settings,speed0:0,show1:false,voiceMode:1}})
  const startY=Math.round(440*u)
  await relocate({...home,y:work.y+startY})
  await sleep(200)
  // Keep a 155-unit stroke at 2650 units/s even when a 13 ms timer
  // actually takes 18+ ms and would put a fixed step below lift speed.
  const strokeStart=performance.now(),stroke=[]
  for(;;){
    const rise=Math.min(155,(performance.now()-strokeStart)*2.65)
    await moveNative(0,(work.y+startY-home.y)/u-rise)
    stroke.push([Math.round(performance.now()-strokeStart),Math.round(rise)])
    if(rise===155)break
    await sleep(8)
  }
  await sleep(1100)
  const volley=await run('window.tossCheck')
  console.log('native volley',volley,stroke)
  assert.equal(volley.lines,1)
  assert(volley.smiles>0)
  const afterVolley=await sampleCanvas()
  assert(Math.abs(cy(afterVolley)-(centerY+startY-155*u+work.y-home.y))<8)
  console.log('PASS ceiling bounce, expression, one muted interactive voice and recatch')
  await relocate(home);await sleep(180)
  // Deliberately reverse without a pause. The pet should leave on the
  // upstroke instead of riding the window down to its starting position.
  for(const dy of [0,-80,-180,-280,-390,-280,-160,-60,0]){
    await moveNative(0,dy)
    await sleep(13)
  }
  await sleep(110)
  const atTurn=await sampleCanvas()
  assert(cy(atTurn)<centerY-145*u)
  await sleep(1250)
  const returned=await sampleCanvas()
  assert(Math.abs(cy(returned)-centerY)<8)
  const afterTurn=await run('window.tossCheck')
  assert.equal(afterTurn.lines,2)
  console.log('PASS fast up/down, one additional call, recatch; vertical gap DIP',Math.round(centerY-cy(atTurn)))
  send(false,{show1:false,speed0:0})
  await sleep(180)
  const clicked=await run(`(()=>{
    const canvas=document.querySelector('canvas')
    const clientX=${Math.round(cx(returned))},clientY=${Math.round(cy(returned))}
    for(let i=0;i<60;i++){
      for(const type of ['mousedown','mouseup']){
        canvas.dispatchEvent(new MouseEvent(type,{bubbles:true,clientX,clientY,button:0,buttons:type==='mousedown'?1:0}))
      }
    }
    return window.tossCheck.smiles
  })()`)
  await sleep(400)
  const smiling=await run('window.tossCheck.smiles')
  assert(smiling>clicked)
  await sleep(120)
  assert.equal(await run('window.tossCheck.smiles'),smiling)
  console.log('PASS click smile and return to neutral')
  // Reproduce the overlapping tops from 130401 in either travel direction.
  // Measure three real invisible HWNDs, supplying the centre as the front one.
  const mid=cx(await sampleCanvas())
  panel.setBounds({...home,x:work.x+Math.round(mid-185*u),width:Math.round(370*u)})
  const neighbors=[-1,1].map(dir=>{
    const neighbor=new BrowserWindow({
      x:work.x+Math.round(mid+(dir>0?46:-646)*u),y:home.y-Math.round(26*u),
      width:Math.round(600*u),height:home.height,opacity:0,show:false,skipTaskbar:true
    })
    neighbor.setIgnoreMouseEvents(true)
    neighbor.showInactive()
    return neighbor
  })
  const allTops=()=>ledges([...rectangles(),...neighbors.flatMap(n=>
    sample(bounds,false,true,String(n.getNativeWindowHandle().readBigUInt64LE())).frames
  )],physicalWork,display.scaleFactor)
  await sleep(160)
  const overlap=allTops()
  assert.equal(overlap.length,3)
  const centre=overlap.find(l=>l.id===handle)
  for(const l of overlap.filter(l=>l!==centre)){
    assert(centre.y-l.y>20*u&&Math.min(centre.r,l.r)-Math.max(centre.l,l.l)>100*u)
  }
  wc.send('ledges',overlap)
  await sleep(250)
  send(false,{show1:false,speed0:150,interest:0})
  let crossed
  for(let n=0;n<25;n++){
    await sleep(85)
    crossed=await sampleCanvas()
    if(Math.abs(cx(crossed)-mid)>315*u)break
  }
  assert(Math.abs(cx(crossed)-mid)>315*u)
  send(false,{show1:false,speed0:0})
  await sleep(125)
  const restingY=cy(await sampleCanvas())
  assert(Math.abs(restingY-centerY+26*u)<10*u)
  for(const n of neighbors)n.setBounds({...n.getBounds(),y:home.y+Math.round(37*u)})
  await sleep(70)
  wc.send('ledges',allTops())
  await sleep(150)
  assert(Math.abs(cy(await sampleCanvas())-restingY-63*u)<8*u)
  console.log('PASS native overlapping tops, uphill crossing and following the destination',overlap)
  // Slide the foreground panel along the occupied title, then cover the
  // contact point. A shallower third window underneath must catch the fall.
  const perched=await sampleCanvas(),px=cx(perched)
  const side=px>mid?1:-1
  const support=neighbors[side>0?1:0],lower=neighbors[side>0?0:1]
  const supportId=String(support.getNativeWindowHandle().readBigUInt64LE())
  const lowerId=String(lower.getNativeWindowHandle().readBigUInt64LE())
  const box=support.getBounds()
  const alignedX=work.x+Math.round(px-165*u)
  lower.setBounds({...box,x:alignedX,y:box.y+Math.round(165*u),height:Math.round(156*u)})
  support.setBounds({...box,height:Math.round(130*u)})
  const cover={x:alignedX,y:box.y-Math.round(76*u),width:Math.round(330*u),height:Math.round(174*u)}
  panel.setBounds({...cover,x:alignedX-side*Math.round(338*u)})
  await sleep(100)
  const partial=allTops()
  const under=(spans,id)=>spans.find(l=>l.id===id&&l.l<=px&&px<=l.r)
  const upperTitle=under(partial,supportId)
  assert(upperTitle)
  wc.send('ledges',partial)
  await sleep(170)
  const still=await sampleCanvas()
  assert(Math.hypot(cx(still)-px,cy(still)-cy(perched))<9*u)
  panel.setBounds(cover)
  await sleep(90)
  const covered=allTops(),catcher=under(covered,lowerId)
  assert(!under(covered,supportId)&&catcher)
  wc.send('ledges',covered)
  await sleep(850)
  const caught=await sampleCanvas()
  assert(Math.abs(cy(caught)-cy(still)-(catcher.y-upperTitle.y))<10*u)
  panel.setBounds({...cover,x:alignedX-side*Math.round(338*u)})
  await sleep(90)
  wc.send('ledges',allTops())
  await sleep(180)
  assert(Math.abs(cy(await sampleCanvas())-cy(caught))<10*u)
  console.log('PASS native partial occlusion, drop onto lower title and reveal without teleport')
  for(const n of neighbors)n.destroy()
  panel.destroy()
  assert.equal(rectangles().length,0)
  wc.send('ledges',[])
  await sleep(1200)
  const ground=await sampleCanvas()
  assert(ground.y/ground.n>height*.8)
  console.log('PASS drop on top, crawl, close window, return to floor')
  send(true,{show1:false});await sleep(80)
  const frozen=await sampleCanvas()
  await sleep(225)
  assert.deepEqual(await sampleCanvas(),frozen)
  send(false,{show0:false,show1:false});await sleep(180)
  assert.equal((await sampleCanvas()).n,0)
  send(false,{show0:false,show1:true});await sleep(180)
  assert((await sampleCanvas()).n>60)
  console.log('PASS transparent, animation, hover, hold, drag, release, pause, 0 / 1 / 2 pets')
}
