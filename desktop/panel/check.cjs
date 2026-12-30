const assert=require('node:assert/strict')
const fs=require('node:fs')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
module.exports=async({panel,read,change,menu,screen,sample,win})=>{
 const p=panel.open()
 assert.equal(p,panel.open())
 const wc=p.webContents
 wc.on('console-message',e=>console.log(e.message))
 const run=s=>wc.executeJavaScript(s)
 const wait=async fn=>{
   for(let i=0;i<90;i++){if(await fn())return;await sleep(50)}
   throw Error('Timeout '+fn)
 }
 await wait(()=>p.isVisible())
 await wait(()=>run("document.querySelectorAll('section').length===5"))
 await wait(()=>run("Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)"))
 const shot=async name=>{
   await sleep(600)
   if(fs.existsSync('qa'))fs.writeFileSync('qa/pet-050-'+name+'.png',(await wc.capturePage()).toPNG())
 }
 await shot('basic')
 assert(await run("Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)"))
 const bounds=screen.dipToScreenRect(null,screen.getPrimaryDisplay().bounds)
 assert(sample(bounds,false,true,null,panel.handle).frames.some(f=>f.id===panel.handle))
 assert(!sample(bounds,false,true).frames.some(f=>f.id===panel.handle))
 const labels=menu().items.slice(1).map(i=>i.type==='separator'?'|':i.label)
 assert.deepEqual(labels,['打开设置','暂时隐藏','|','声音模式 · 仅互动','音量','一起狂欢！','|','恢复默认设置','退出桌宠'])
 assert(await run("['party','restLock'].every(id=>document.getElementById(document.getElementById(id).getAttribute('aria-describedby')).offsetHeight>0)"))
 console.log('PASS panel instance, assets, window edge, tray')
 for(let j=0;j<5;j++){
   const result=await run(`document.querySelectorAll('nav button')[${j}].click();
   [document.querySelector('h1').textContent,document.querySelector('#pages').scrollWidth-document.querySelector('#pages').clientWidth,document.querySelector('#pages').scrollHeight-document.querySelector('#pages').clientHeight]`)
   console.log('page',result);assert.equal(result[1],0)
   if(j===2){
     await shot('screens')
     assert.equal(await run("document.querySelectorAll('#screens button').length"),screen.getAllDisplays().length)
     assert.equal(await run("document.querySelector('#screens [aria-pressed=true]').dataset.display"),String(screen.getPrimaryDisplay().id))
     console.log('PASS detected screens',await run("document.querySelector('#screens').innerText"))
   }
   if(j===4)await shot('about')
 }
 assert(await run(`getComputedStyle(document.querySelector('.copy p')).userSelect==='text'&&document.body.textContent.includes('Sonetto486/FemmePets')`))
 // Chromium's DOM hit test cannot detect an Electron title bar over a button.
 const hit=require('koffi').load('user32.dll').func('int64_t SendMessageW(uint64_t,uint32_t,uint64_t,int64_t)')
 const at=(x,y)=>{
   const bounds=p.getContentBounds()
   const pt=screen.dipToScreenPoint({x:Math.round(bounds.x+x),y:Math.round(bounds.y+y)})
   return Number(hit(p.getNativeWindowHandle().readBigUInt64LE(),0x84,0,(pt.y<<16)|(pt.x&65535)))
 }
 await sleep(130)
 const [bx,by,bw,bh]=await run("(()=>{const r=document.querySelector('nav button').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
 const grid=[.1,.32,.5,.7,.9].flatMap(x=>[2,bh/2,bh-2].map(y=>at(bx+bw*x,by+y)))
 const title=at(530,28)
 console.log('WM_NCHITTEST',title,grid.join(','))
 assert.equal(title,2)
 assert(grid.every(t=>t===1))
 for(const from of [1,2,3,4]){
   const ok=await run(`(()=>{
     document.querySelectorAll('nav button')[${from}].click()
     const b=document.querySelector('nav button'),r=b.getBoundingClientRect()
     for(const y of [2,r.height/2,r.height-2]){
       const target=document.elementFromPoint(r.x+r.width*.56,r.y+y)
       if(target.closest('button')!==b||getComputedStyle(target).webkitAppRegion==='drag')return false
       target.click()
     }
     return document.querySelector('h1').textContent==='基础设置'&&getComputedStyle(document.querySelector('.brand')).webkitAppRegion!=='drag'
   })()`)
   assert(ok)
 }
 for(const [key,value] of Object.entries({voiceVolume:37,size0:83,size1:149,speed0:73,speed1:236,interest:41})){
   console.log('editing',key,value)
   await run(`(()=>{
    document.querySelectorAll('nav button')[${key==='interest'?1:0}].click()
    const t=document.querySelector('[data-key="${key}"]')
    t.focus();t.value='${value}%';t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
   })()`)
   await wait(()=>read()[key]===value)
 }
 assert(menu().items.find(i=>i.label==='音量').submenu.items.some(i=>i.checked&&i.label==='37%'))
 await run(`document.querySelector('nav button').click()`)
 await shot('values')
 console.log('PASS navigation, selectable feedback, six editable percentages and tray volume')
 await run("document.querySelector('nav button').click();document.querySelector('[data-mode=\"3\"]').click();document.querySelector('#show1').click()")
 await wait(()=>read().voiceMode===3&&!read().show1)
 await run("document.querySelector('#loginSwitch').click();document.querySelector('#reset').click();document.querySelector('#confirm').click()")
 await wait(()=>read().voiceMode===1&&read().show1)
 await wait(()=>run("document.querySelector('#loginSwitch').checked"))
 change({size0:180,restLock:true})
 await wait(()=>run("document.querySelector('#restLock').checked&&document.querySelector('#voice0').disabled&&document.querySelector('[data-key=size0]').value==='180'"))
 assert(win.webContents.isAudioMuted())
 console.log('PASS settings in both directions, reset excludes simulated startup, rest')
 await run("document.querySelector('#close').click()").catch(()=>{})
 await wait(()=>p.isDestroyed())
 const again=panel.open()
 await wait(()=>again.isVisible())
 await wait(()=>again.webContents.executeJavaScript("!!document.querySelector('#restLock:checked')"))
 console.log('PASS close, reopen, preserve configuration')
}
