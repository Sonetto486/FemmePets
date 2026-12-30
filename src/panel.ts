import type {VoicePlayer} from './voice.ts'
import {ambient} from './events.ts'
import {intervals,intervalText} from './behavior.ts'
import {behaviors} from './life.ts'
import {scenarios} from './encounter.ts'
import {effectiveFps,fallLevels,rates as playbackRates} from './sim.ts'
import {url,icons,edges} from './paint.ts'
import {readConfig,type Config, type World,edge} from './sim.ts'
const glyphs:Record<string,string>={
 moon:'M21 13.5A9.3 9.3 0 0 1 10.5 3A9.3 9.3 0 1 0 21 13.5Z',
 monitor:'M4 4H20Q22 4 22 6V15Q22 17 20 17H4Q2 17 2 15V6Q2 4 4 4M12 17V21M8 21H16',
 panel:'M4 3H20Q22 3 22 5V19Q22 21 20 21H4Q2 21 2 19V5Q2 3 4 3M15 3V21',
 open:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
 reset:'M3 11A9 9 0 1 1 5 18M3 4V11H10',
 play:'M6 4L20 12L6 20Z',pause:'M8 5V19M16 5V19',step:'M5 5L15 12L5 19ZM19 5V19',
 down:'M12 3V16M7 11L12 16L17 11M4 16V20H20V16',
 up:'M12 16V3M7 8L12 3L17 8M4 16V20H20V16',
 turn:'M9 5L3 11L9 17M3 11H15Q21 11 21 17V19',
 shuffle:'M3 6H6C11 6 13 18 18 18H21L18 15M18 21L21 18M3 18H6Q8 18 10 15M14 9Q16 6 18 6H21L18 3M18 9L21 6',
 cursor:'M4 3L19 11L12 13L10 20ZM13 13L19 20',
 tuning:'M3 7H7M11 7H21M3 17H14M18 17H21M7 5H11V9H7ZM14 15H18V19H14Z',
 key:'M3 4H21V20H3ZM7 9H8M11 9H12M15 9H16M8 15H16',
 star:'M12 2Q12 12 22 12Q12 12 12 22Q12 12 2 12Q12 12 12 2Z'}
export function icon(key:string){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[key]+'"/></svg>'}
const btn=(id:string,key:string,title:string,label='')=>'<button id="'+id+'" aria-label="'+title+'" title="'+title+'">'+icon(key)+label+'</button>'
const slider=(k:string,label:string,lo:number,hi:number,suffix='%')=>`<label class="slide">${label}<input type="range" min="${lo}" max="${hi}" data-k="${k}"><output data-for="${k}" data-unit="${suffix}"></output></label>`
const toggle=(k:string,label:string)=>`<label class="toggle">${label}<input type="checkbox" data-k="${k}"></label>`
const sizes=['自适应','800×600','1280×720','1366×768','1920×1080','2560×1440','3840×2160','1920×1200','3440×1440','5120×1440','1080×1080','1080×1920','768×1366']
const opts=(values:(number|string)[],unit='')=>values.map(v=>'<option value="'+v+'">'+v+unit+'</option>').join('')
function card(i:number){
 return `<article class="pet p${i}">
 <div class="who"><div class="avatar"><img alt="" src="${url(i)}" id="img${i}"></div>
 <div><h2>${icons[i]}</h2><small id="edge${i}"></small></div>
 ${toggle('hat'+i,'圣诞帽')}</div>
 ${slider('size'+i,'大小',40,180)}${slider('speed'+i,'速度',0,300)}
 <div class="acts">${btn('reverse'+i,'turn','立即掉头','掉头')}${btn('freeze'+i,'pause','暂停角色','暂停')}${btn('random'+i,'shuffle','随机位置','随机位置')}</div>
 </article>`
}
const modeHelp=["关闭所有声音。","仅在用鼠标与两小只互动时发声。","偶尔主动叫你，碰撞时一起喊 Darling。","经常轮流叫你，更容易互动。"]
function settings(){
 const pet=(i:number)=>`<article class="p${i}">
 <div class="who"><div class="avatar"><img alt="" src="${url(i)}" id="face${i}"></div>
 <h2>${icons[i]}</h2>${toggle('show'+i,'显示')}</div>
 <div id="profile${i}">${slider('size'+i,'大小',40,180)}${slider('speed'+i,'移速',0,300)}${toggle('hat'+i,'圣诞帽')}</div></article>`
 return `<div class="pane" id="regular">
 <img class="duoBanner" src="./assets/duo.png" alt="✦ 02 × Femme ✦" width="900" height="204">
 <article id="regularSound"><div id="audioSettings"><h3>声音模式 <select aria-label="声音模式" aria-describedby="modeHelp" data-k="voiceMode">${['静音','仅互动','陪伴','热闹'].map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')}</select></h3>
 <p id="modeHelp" aria-live="polite"></p>
 ${slider('voiceVolume','音量',0,100)}</div>
 <label class="toggle partyRow"><span>${icon('star')}一起狂欢！</span><input type="checkbox" data-k="party" aria-describedby="partyHelp"></label>
 <p id="partyHelp" aria-live="polite"></p></article>
 ${pet(0)}${pet(1)}
 <article id="restSettings">
 <label class="toggle sleepRow"><span>${icon('moon')}休息模式</span><input type="checkbox" data-k="restLock" aria-describedby="sleepHelp"></label>
 <p id="sleepHelp">安静地在角落休息，关闭后才会醒来。</p>
 <details id="advanced"><summary>高级设置</summary>
 <h3>自定义背景 <span class="line pictureActions"><button id="reframe" hidden>调整取景</button><button id="clearPicture" hidden>恢复雪夜</button></span></h3>
 <div class="line"><button id="choosePicture">${icon('up')}选择图片</button><small id="pictureName">默认雪夜</small></div>
 <input hidden type="file" id="pictureFile" accept="image/*">
 ${slider('light','背景亮度',10,150)}
 <div id="petBehavior">
 <h3>行为 <label>整体速度 <select aria-label="整体速度" data-k="rate">${opts(playbackRates,'×')}</select></label></h3>
 <label class="toggle">帧率上限<select data-k="frameLimit"><option value="0">跟随宿主</option>${opts([30,60,120],' FPS')}</select></label>
 ${toggle('collisions','双人碰撞')}${slider('interest','鼠标吸引',0,100)}
 <label class="toggle">自主掉落频率<select data-k="fallChance">${fallLevels.map(([n,label])=>'<option value="'+n+'">'+label+'</option>').join('')}</select></label>
 ${toggle('rest','空闲时休息')}${slider('restSeconds','等待时间',30,600,' 秒')}
 <div id="duoOptions">${toggle('special','定时彩蛋 · 同步蠕动与双双掉落')}
 <label class="toggle">彩蛋频率<select data-k="specialFrequency">${intervals.map(({label,min,max},i)=>'<option value="'+i+'">'+label+' · '+min+'–'+max+' 分钟</option>').join('')}</select></label></div>
 </div></details></article></div>`.replaceAll('data-k=', 'data-option=')
}
export function layout(){
 return `<header><div class="brand"><i>${icon('star')}${icon('star')}</i>02 <b>×</b> Femme</div><span class="tag">v0.8.10</span>
 <div class="grow"></div>
 <button id="switchMode">壁纸设置</button>
 ${btn('load','up','导入配置','导入')}${btn('save','down','导出配置','导出配置')}<input hidden type="file" id="file" accept=".json">
 <em></em>${btn('hide','panel','显示或隐藏调试面板 (D)')}</header>
 <div id="desk"><section>
 <div class="bar">${icon('monitor')}<strong>实时预览</strong><span id="running"></span>
 <div class="grow"></div><select id="size" aria-label="模拟屏幕尺寸">${opts(sizes)}</select>
 ${btn('full','open','全屏预览 (F)')}</div>
 <div id="view"><div id="stage"><canvas></canvas></div></div>
 <div class="transport"><div class="cluster">${btn('start','pause','播放或暂停 (空格)')}${btn('step','step','单帧前进')}${btn('restart','reset','按种子重播')}</div>
 <div class="rates">${playbackRates.map(n=>'<button data-rate="'+n+'">'+n+'×</button>').join('')}</div>
 <div class="grow"></div><select data-k="fps" aria-label="帧率上限">${opts([10,15,24,30,45,60,90,120,144,165,240],' FPS')}</select></div>
 <footer><span id="dims"></span><span id="fps"></span><span id="time"></span><span class="grow"></span><span id="tip">${icon('cursor')}按住提起 · 快甩投掷 · 靠边松手吸附</span></footer>
 </section>
 <aside><div class="asideTitle">${icon('tuning')}<span id="panelName">调试面板</span><div class="grow"></div><button id="reset">恢复默认</button></div>
 <nav>${['角色','场景','调试','物理','碰撞','声音','行为','彩蛋'].map((s,i)=>'<button data-tab="'+i+'">'+s+'</button>').join('')}</nav>
 <div class="pane"><div class="group">${card(0)}${card(1)}
 <article><h3>自主行为</h3>${slider('turn','掉头概率',0,100)}<p>每隔 2–4 秒判断一次，掉头后至少等 5 秒。</p></article></div>
 <div class="group" hidden>
 <article><h3>雪夜背景</h3>${toggle('snow','飘雪')}${slider('flakes','雪花数量',0,200,'')}${slider('wind','飘落速度',0,250)}${slider('light','背景亮度',10,150)}</article>
 <article><h3>随机种子</h3><div class="line"><input data-k="seed" type="number" min="1" max="4294967295" aria-label="随机种子">${btn('seed','shuffle','换一个种子')}</div><p>更换种子后自动重播。相同配置和种子下，可以复现自主运动。</p></article>
 <article><h3>快捷键</h3><p>空格　播放 / 暂停<br>→　 单帧前进<br>F　　 全屏预览<br>D　　 显示 / 隐藏面板</p></article></div>
 <div class="group" hidden>
 <article><h3>可视化</h3>${toggle('bounds','角色边界')}${toggle('trails','运动轨迹')}${toggle('arrows','运动方向')}${toggle('mouse','鼠标坐标与准星')}${toggle('log','记录鼠标事件')}</article>
 <article><h3>运行数据</h3><pre id="perf"></pre></article><article><h3>鼠标事件 <button id="clear">清空</button></h3><pre id="events"></pre></article></div>
 <div class="group" hidden>
 <article><h3>抓取与投掷</h3>
 ${slider('swing','摇摆幅度',0,180)}${slider('throwPower','投掷力度',0,180)}${slider('snap','吸附距离',0,60)}
 <p>快速甩出后松手可投掷，停稳再松手会自然下落。吸附距离按各自身高计算。桌面上可双击时按住第二下，减少蓝框干扰。</p></article>
 <article><h3>落地手感</h3>${slider('gravity','重力',40,200)}${slider('bounce','回弹系数',0,75)}
 <p>回弹系数决定每次触地后保留多少垂直速度，最多弹两次。</p></article>
 <article><h3>动作测试</h3>
 ${icons.map((name,i)=>`<div class="acts p${i}"><strong style="color:var(--accent);width:52px">${name}</strong>${btn('demoDrop'+i,'down','从高处放下','自由落体')}${btn('demoThrow'+i,'up','斜向投掷','抛出去')}</div>`).join('')}
 <p>试试 0.25× 慢放，暂停时按 → 逐帧查看。</p><pre id="motion"></pre></article></div>
 <div class="group" hidden>
 <article><h3>相遇时</h3>
 ${toggle('collisions','双人碰撞')}${slider('clashChance','冲撞概率',0,100)}${slider('passChance','和平穿行',0,100)}
 <p id="chances"></p>${slider('knockback','撞飞力度',50,145)}
 <p>概率只影响自主相遇。开启碰撞后，拖动、投掷和砸落都可以命中对方。</p>
 ${toggle('sparks','碰撞星光')}${toggle('contacts','显示碰撞范围')}</article>
 <article><h3>碰撞演练</h3>
 <div class="cases">${scenarios.map((s,i)=>btn('case'+i,['turn','turn','up','shuffle','down','up','shuffle'][i],s,s)).join('')}</div>
 <p>点击后会重排两只的位置并开启碰撞。试试 0.5× 观察起跳，或按 → 逐帧看接触点。</p></article>
 <article><h3>相遇记录 <span id="hits"></span></h3><div id="outcome"></div><p id="pairStatus"></p></article></div>
 <div class="group" hidden>
 <article class="audioBox"><h3>声音模式 <span id="voiceSource"></span></h3>
 <select data-k="voiceMode" aria-label="声音模式"><option value="0">静音</option><option value="1">仅互动 · 默认</option><option value="2">陪伴</option><option value="3">热闹</option></select>
 ${toggle('party','一起狂欢！')}
 <p id="voiceHint"></p>${slider('voiceVolume','音量',0,100)}
 <pre id="voiceTimer"></pre></article>
 <article><h3>实时声场 <span id="soundPan"></span></h3><p id="voiceInfo">等待试听</p>
 <div class="soundTrack"><div id="soundBar"></div></div>
 ${['普通','激动'].map((s,j)=>'<div class="acts audioRow"><strong>'+s+'</strong>'+['02','Femme','合声'].map((name,i)=>btn('listen'+(j?'Hot':'')+i,'play',name+' '+s,name)).join('')+'</div>').join('')}
 <p>单人声跟随角色，连点锁定同一声。合声轻微偏向碰撞点，每次有效撞击都换一组。</p></article>
 <article class="runs"><h3>原生连声 <button id="exportRuns">导出清单</button></h3>
 <div id="nativeRuns"></div>
 <p id="runState"></p>
 <p>仅热闹模式随机播放。两组间隔至少 20 秒，同组至少 60 秒。点编号试听，再点停止。</p></article>
 <article><h3>声音调试 <span id="soundCache"></span></h3>
 <div class="acts">${['单击','投掷','命中'].map((s,i)=>btn('soundTest'+i,'play','模拟'+s,s)).join('')}</div>
 <pre id="voiceLog"></pre>
 ${slider('quietSeconds','陪伴间隔',10,120,' 秒')}${toggle('voiceMemory','避开相似语气和合声中重复的原声')}
 <button id="simulate">各组模拟抽取 1,000 次</button><pre id="distribution"></pre></article></div>
 <div class="group" hidden>
 <article><h3>自主行为</h3>${toggle('autonomy','开启自主行为')}
 ${slider('interest','鼠标兴趣',0,100)}${slider('fallChance','失足倾向',0,60)}
 ${toggle('peek','藏猫猫')}
 <p>靠近边缘移动鼠标试试。Femme 比 02 更容易追过来，也更容易从墙上滑落。</p></article>
 <article><h3>休息模式</h3>${toggle('restLock','保持休息并静音')}${toggle('rest','空闲时一起休息')}${slider('restSeconds','等待时间',30,600,' 秒')}
 <p>在画面里动一下鼠标就会醒来。休息等待时间不受倍速影响。</p></article>
 <article><h3>行为演练</h3>
 <div class="cases behavior">${behaviors.map((s,i)=>btn('life'+i,['star','open','down','down','down','down','turn','pause'][i],s,s)).join('')}</div>
 <p>点击后重排角色并开启自主行为。演练结束后继续自由活动。</p>
 <pre id="behaviorInfo"></pre></article></div>
 <div class="group" hidden>
 <article class="audioBox"><h3>定时彩蛋 <span id="eventState"></span></h3>
 ${toggle('special','同步蠕动与双双掉落')}
 <select aria-label="自动彩蛋频率" data-k="specialFrequency">${intervals.map(({label,min,max},i)=>'<option value="'+i+'">'+label+'　'+min+'–'+max+' 分钟</option>').join('')}</select>
 <div class="countdown"><span>下次尝试</span><strong id="eventTime"></strong></div>
 <div class="soundTrack"><div id="eventBar"></div></div>
 <p id="eventHint"></p>
 <div class="acts">${btn('skipWait','step','跳过倒计时，仍需满足自然条件','跳过等待')}${btn('endEvent','pause','结束当前事件，保留物理运动','结束事件')}</div></article>
 <article><h3>双人演练</h3>
 <div class="cases behavior">${ambient.map((s,i)=>btn('force'+i,i?'turn':'down','立即演练'+s,s)).join('')}
 ${btn('life8','down','一只迟疑半秒再掉下来','慢半拍')}${btn('life9','down','一起往中间飞','空中对撞')}
 ${btn('life10','down','Femme 落到 02 头顶','落成一摞')}${btn('upset','star','强制较小的一只获胜，同样大小时由 02 获胜','以小博大')}</div>
 <p>同步演练会展示发呆、掉头和偷跑。试试把两只大小调到 40% 和 180%，再点「以小博大」。</p>
 <p>演练会开启自主行为，需要碰撞时也会开启碰撞。保留自然倒计时，提起任意一只即可打断。</p></article>
 <article><h3>圣诞帽 <span id="hatState"></span></h3>
 <div class="hatSwitches">${toggle('hat0','02')}${toggle('hat1','Femme')}</div>
 <div class="cases hatDemos">
 ${btn('hatFlight','up','双双旋转，各自接回帽子','双双撞飞')}
 ${btn('hatSwap','shuffle','两顶帽子交叉落下','交换帽子')}
 ${btn('hatSteal0','star','02 抢走 Femme 的帽子','02 抢帽')}
 ${btn('hatSteal1','star','Femme 抢走 02 的帽子','Femme 抢帽')}
 </div>
 <div class="hatRoll"><span id="hatClock"></span><button id="forceManualHat" aria-pressed="false">下次手动必触发</button></div>
 <p id="hatOdds"></p>
 <p id="hatHint"></p></article>
 <article><h3>叠罗汉 <span id="stackState"></span></h3>
 <div class="cases behavior">${['02 顶着跑','Femme 顶着跑','02 跳上去','Femme 跳上去'].map((s,i)=>btn('stackCase'+i,i<2?'play':'up',s,s)).join('')}</div>
 <button id="forceStack" aria-pressed="false">下次从上方落下必叠</button>
 <p>提下边的一起走，提上边的单独走。轻晃能稳住，用力甩会飞。必叠和必跳同时开启时，提起一只到画面中下方，等另一只跳上来。</p></article>
 <article><h3>吃醋跳跃 <span id="jumpState"></span></h3>
 <div class="cases behavior">${['02 命中','Femme 命中','02 扑空','Femme 扑空'].map((s,i)=>btn('jumpCase'+i,i<2?'star':'up',s,s)).join('')}</div>
 <button id="forceJump" aria-pressed="false">下次提起必跳</button>
 <p>演练和必叠会开启碰撞与自主行为。必跳会开启自主行为。提起一只，等另一只蹲下后移开试试。</p></article>
 <article><h3>最近事件</h3><pre id="eventHistory"></pre></article></div></div>
 ${settings()}</aside></div><div id="toast" hidden></div>`
}
export const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
export function init(w:World, act:(key:string,v?:number|boolean)=>void){
 const on=(id:string,fn:()=>void)=>$(id).onclick=fn
 let timer=0
 function say(s:string){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(timer);timer=window.setTimeout(()=>$('toast').hidden=true,2300)}
 const query=(sel:string)=>[...document.querySelectorAll<HTMLElement>(sel)]
 const fields=[...document.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-k],[data-option]')]
 const mode=(regular:boolean)=>{
   document.body.classList.toggle('simple',regular)
   $('switchMode').textContent=regular?'调试面板':'壁纸设置'
   $('panelName').textContent=regular?'壁纸设置':'调试面板'
   $('regular').hidden=!regular
 }
 mode(location.pathname.endsWith('/settings.html'))
 on('switchMode',()=>{document.body.classList.remove('folded');mode(!document.body.classList.contains('simple'))})
 const rates=query('[data-rate]'),tabs=query('[data-tab]'),groups=query('.group')
 function tab(n:number){tabs.forEach((el,i)=>{el.classList.toggle('selected',i===n);groups[i].hidden=i!==n});document.querySelector('.pane')!.scrollTop=0}
 tab(0);tabs.forEach((t,i)=>t.onclick=()=>tab(i))
 function sync(){
   for(const f of fields){
     const k=(f.dataset.k||f.dataset.option) as keyof Config
     const locked=k==='turn'||k==='clashChance'||k==='passChance'
     if(locked)f.disabled=w.cfg.party
     const v=locked&&w.cfg.party?(k==='turn'?15:k==='clashChance'?w.clashChance:w.passChance):w.cfg[k]
     if(f instanceof HTMLInputElement&&typeof v==='boolean')f.checked=v
     else if(k==='fps')f.value=String(effectiveFps(w.cfg))
     else if(f instanceof HTMLSelectElement&&k==='frameLimit'){
       f.options[0].text='跟随宿主（预览 '+w.cfg.fps+' FPS）'
       f.value=String(v)
     }
     else if(f instanceof HTMLSelectElement&&k==='specialFrequency'){
       for(const [i,opt] of [...f.options].entries())opt.text=intervalText(i,w.cfg.party)
       f.value=String(v)
     }
     else if(f instanceof HTMLSelectElement&&k==='fallChance'){
       const preset=fallLevels.some(([n])=>n===v)
       const custom=f.querySelector('option[data-custom]')
       if(preset)custom?.remove()
       else if(!custom||custom.getAttribute('value')!==String(v)){
         custom?.remove()
         const option=new Option('自定义 · '+v+'%',String(v))
         option.dataset.custom='true';f.add(option)
       }
       f.value=String(v)
     }else f.value=String(v)
     if(f instanceof HTMLInputElement&&f.type==='range'){
       f.style.setProperty('--pct',100*(+v-Number(f.min))/(Number(f.max)-Number(f.min))+'%')
       const label=f.nextElementSibling as HTMLElement;label.textContent=v+label.dataset.unit!
     }
   }
   const {hat0,hat1,speed0,speed1,show0,show1}=w.cfg
   const hide=(key:string,condition:boolean)=>{document.querySelector<HTMLElement>('[data-option="'+key+'"]')!.parentElement!.hidden=condition}
   const who=show0?'02':'Femme'
   $('modeHelp').textContent=w.dual?modeHelp[w.cfg.voiceMode]:[modeHelp[0],'仅在用鼠标与 '+who+' 互动时发声。',who+' 偶尔会主动叫你。',who+' 经常主动叫你，更容易互动。'][w.cfg.voiceMode]
   hide('voiceVolume',!w.cfg.voiceMode)
   hide('restSeconds',!w.cfg.rest)
   hide('specialFrequency',!w.cfg.special)
   hide('collisions',!w.dual)
   $('audioSettings').hidden=$('petBehavior').hidden=!w.anyVisible
   for(const field of fields){
     if(['voiceMode','voiceVolume','party','rest','restSeconds','speed0','speed1'].includes(field.dataset.option||''))
       field.disabled=w.cfg.restLock
   }
   $('sleepHelp').textContent=w.cfg.restLock?'已静音，鼠标无法唤醒。关闭后恢复互动。':'安静地在角落休息，关闭后才会醒来。'
   $('partyHelp').textContent=!w.anyVisible?'两只都隐藏时只显示背景。重新显示角色后生效。':
     w.dual?'增加互动和定时彩蛋，保留当前声音设置。':who+' 会更常躲猫猫、掉头，声音设置不变。'
   $('duoOptions').hidden=!w.dual
   for(const i of [0,1]){
     $('profile'+i).hidden=!w.visible(i)
     $('face'+i).setAttribute('src',url(i,i?hat1:hat0))
   }
   for(const el of document.querySelectorAll<HTMLButtonElement>('.cases button, #forceStack, #forceJump, #hatFlight, #upset'))el.disabled=!w.dual
   const stopped=!w.dual||!speed0||!speed1
   $<HTMLButtonElement>('forceManualHat').disabled=stopped||!hat0&&!hat1
   $<HTMLButtonElement>('hatSwap').disabled=stopped||!hat0||!hat1
   $<HTMLButtonElement>('hatSteal0').disabled=stopped||!hat1
   $<HTMLButtonElement>('hatSteal1').disabled=stopped||!hat0
   $('hatHint').textContent=!w.dual?'在壁纸设置中同时显示两只，即可演练双人动作。':stopped?'两只移速都大于零时可演练换帽和抢帽。':
     !hat0&&!hat1?'两只都没戴帽子，仍可演练双双撞飞。':
     (hat0&&hat1?'青星是 02 的，粉玫瑰是 Femme 的。再换一次就能换回来。':'只有一顶时，没戴帽子的那只可以抢帽。')+'换帽和抢帽演练会开启碰撞与自主行为。'
   const p=w.behavior
   $('hatOdds').textContent='自然抢帽 '+p.steal*100+'% · 自然换帽 '+p.swap*100+'% · 高速投掷换帽 '+p.manualSwap*100+'%。'+(p.manualDelay?'手动换帽独立冷却 '+p.manualDelay+' 秒。':'自然和手动共用冷却。')
   $('chances').textContent=(w.cfg.party?'狂欢 · ':'')+'冲撞 '+w.clashChance+'%　避让 '+(100-w.clashChance-w.passChance)+'%　穿行 '+w.passChance+'%'
   rates.forEach(el=>el.classList.toggle('selected',Number(el.dataset.rate)===w.cfg.rate))
   for(const i of [0,1]){
     $('img'+i).setAttribute('src',url(i,i?w.cfg.hat1:w.cfg.hat0))
     $('freeze'+i).innerHTML=w.actors[i].frozen?icon('play')+'继续':icon('pause')+'暂停'
   }
 }
 fields.forEach(f=>f.addEventListener(f.type==='number'?'change':'input',()=>{
   if(!f.checkValidity()||!f.value){sync();return}
   act(f.dataset.k||f.dataset.option!,f instanceof HTMLInputElement&&f.type==='checkbox'?f.checked:Number(f.value));sync()
 }))
 for(const r of rates)r.onclick=()=>{act('rate',Number(r.dataset.rate));sync()}
 for(const k of ['step','restart','reset','seed','clear','start','reverse0','reverse1','freeze0','freeze1','random0','random1','demoDrop0','demoDrop1','demoThrow0','demoThrow1','listen0','listen1','listen2','listenHot0','listenHot1','listenHot2','simulate','soundTest0','soundTest1','soundTest2',...scenarios.map((_,i)=>'case'+i),...behaviors.map((_,i)=>'life'+i)])on(k,()=>{act(k);sync()})
 for(let i=0;i<4;i++)on('jumpCase'+i,()=>{act('jumpCase'+i);sync()})
 for(let i=0;i<4;i++)on('stackCase'+i,()=>{act('stackCase'+i);sync()})
 for(const id of ['forceManualHat','hatFlight','hatSwap','hatSteal0','hatSteal1','forceStack','skipWait','endEvent','forceJump'])on(id,()=>{act(id);sync()})
 for(const id of ['life8','life9','life10'])on(id,()=>{act(id);sync()})
 on('upset',()=>{act(w.cfg.size0<=w.cfg.size1?'case8':'case9');sync()})
 ambient.forEach((_,i)=>on('force'+i,()=>{act('life'+(5+i));sync()}))
 on('hide',()=>document.body.classList.toggle('folded'))
 on('full',async()=>{
   try{if(document.fullscreenElement)await document.exitFullscreen();else await $('view').requestFullscreen()}catch{say('当前环境未开放全屏，请在浏览器打开')}
 })
 document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]'))return
  if(e.target instanceof HTMLButtonElement||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.altKey||e.metaKey||e.ctrlKey)return
  const id:Record<string,string>={Space:'start',ArrowRight:'step',KeyD:'hide',KeyF:'full'}
  if(id[e.code]){e.preventDefault();$(id[e.code]).click()}
 })
 on('save',()=>{
   const a=document.createElement('a');a.download='02xFemme-v0.8.10-'+w.cfg.seed+'.json'
   a.href=URL.createObjectURL(new Blob([JSON.stringify(w.cfg,null,2)],{type:'application/json'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
 })
 const file=$<HTMLInputElement>('file')
 on('load',()=>file.click())
 file.onchange=async()=>{
   if(!file.files?.length)return
   try{

    const cfg=readConfig(JSON.parse(await file.files[0].text()))
    if(!rates.some(el=>Number(el.dataset.rate)===cfg.rate)||!query('select[data-k=fps] option').some(el=>Number(el.getAttribute('value'))===cfg.fps))throw Error()
    Object.assign(w.cfg,cfg);act('restart');sync();say('配置已导入')
   }catch{say('无法导入，请检查配置文件')}
   finally{file.value=''}
 }
 sync();return sync
}
// Separate from the 335 individual reviews. A disabled group is still auditionable.
export function initRuns(w:World,voices:VoicePlayer){
 const {runs,disabledRuns}=voices.selector
 const storageKey='darling.native.disabled.v1'
 try{
   const saved=JSON.parse(localStorage.getItem(storageKey)||'[]')
   if(Array.isArray(saved))for(const id of saved)disabledRuns.add(id)
 }catch{}
 const selection=()=>Object.fromEntries(runs.map((list,i)=>[icons[i],list.filter(t=>!disabledRuns.has(t.id)).map(t=>t.members![0])]))
 function refresh(){
   const count=Object.values(selection()).flat().length
   $('runState').textContent=count?'已启用 '+count+' 组 · 空库或冷却时改播单声':'连声已关闭 · 仅播放单声和碰撞合声'
 }
 runs.forEach((list,i)=>{
   const role=document.createElement('div')
   role.className='runRole p'+i
   role.textContent=icons[i]+(list.length?'':' · 暂无连声')
   $('nativeRuns').append(role)
   for(const t of list){
     const members=t.members!
     const row=document.createElement('div')
     row.className='runRow'
     const play=document.createElement('button')
     play.innerHTML=icon('play')
     play.append(members[0]+' – '+members.at(-1)!.split('-').at(-1))
     play.title='试听或停止 '+t.id
     play.onclick=()=>voices.auditionRun(w,t)
     const label=document.createElement('label'),check=document.createElement('input')
     label.className='toggle';check.type='checkbox';check.checked=!disabledRuns.has(t.id)
     check.setAttribute('aria-label','启用 '+t.id)
     check.onchange=()=>{
       if(check.checked)disabledRuns.delete(t.id)
       else{
         disabledRuns.add(t.id)
         if(voices.audio?.take.id===t.id)voices.stop(w)
       }
       refresh()
       try{localStorage.setItem(storageKey,JSON.stringify([...disabledRuns]))}
       catch{$('runState').textContent='本机保存失败，请导出清单'}
     }
     label.append('启用',check)
     row.append(play,label);$('nativeRuns').append(row)
   }
 })
 refresh()
 $('exportRuns').onclick=()=>{
   const a=document.createElement('a')
   a.download='Darling-原生连声.json'
   a.href=URL.createObjectURL(new Blob([JSON.stringify(selection(),null,2)],{type:'application/json'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
 }
}
export function status(w:World){
 const life=w.life
 const hats=w.hats.flights
 const chase=w.hats.chase
 $('hatState').textContent=w.hats.hand?w.hats.carrying?'拖动帽子':'帽子归位中':
 chase?chase.returning?'帽子归还中':chase.paused?'等你松手落稳':chase.chasing?w.actors[chase.owner].name+' 在追':w.actors[chase.thief].name+' 抢到了':
 w.events.current?.name==='交换帽子'?'交叉换帽':hats[0]&&hats[1]?'两顶腾空':hats[0]?'02 的帽子在飞':hats[1]?'Femme 的帽子在飞':!w.cfg.hat0&&!w.cfg.hat1?'两只都没戴帽子':w.hats.swapped?'02 戴玫瑰 · Femme 戴星星':'已戴好'
 const stack=w.stack
 $('stackState').textContent=stack.top<0?'':w.actors[stack.base].name+' · '+(w.drag===stack.base?'一起提起':Math.ceil(stack.left)+' 秒')
 $('forceStack').setAttribute('aria-pressed',String(stack.forceNext))
 $('forceStack').textContent=stack.forceNext?(w.jealousy.forceNext?'已就绪 · 跳上头顶':'已就绪 · 再点取消'):'下次从上方落下必叠'
 const jump=w.jealousy
 $('jumpState').textContent=jump.actor>=0||w.drag>=0&&stack.top<0?jump.status:''
 $('forceJump').setAttribute('aria-pressed',String(jump.forceNext))
 $('forceJump').textContent=jump.forceNext?'已就绪 · 再点取消':'下次提起必跳'
 const events=w.events,run=events.current,enabled=events.enabled(w)
 const wait=Math.ceil(events.hatCooldown)
 $('hatClock').textContent=!w.dual?'需同时显示两只':!w.cfg.hat0&&!w.cfg.hat1?'帽子已关闭':!w.speed(0)||!w.speed(1)?'等待恢复移动':
   w.behavior.manualDelay&&w.cfg.hat0&&w.cfg.hat1?'自然 '+wait+'s · 手动 '+Math.ceil(events.manualCooldown)+'s':
   wait?'冷却 '+Math.floor(wait/60)+':'+String(wait%60).padStart(2,'0'):'帽子已就绪'
 $('forceManualHat').setAttribute('aria-pressed',String(events.forceManualHat))
 $('forceManualHat').textContent=events.forceManualHat?'手动必触发 · 取消':'下次手动必触发'
 const left=events.remaining(w),seconds=Math.ceil(left)
 $('eventTime').textContent=enabled?[Math.floor(seconds/60),seconds%60].map(v=>String(v).padStart(2,'0')).join(':'):'—'
 $('eventBar').style.width=(enabled?100*(1-left/events.interval(w)):0)+'%'
 $('eventState').textContent=run?run.source+' · '+run.name:!enabled?'关闭':life.resting?'休息中':left?'倒计时':'等待机会'
 $('eventHint').textContent=!enabled||life.resting?events.waiting(w):events.hatRunning?'帽子独立冷却，定时彩蛋继续计时。':run?(events.duet.label?events.duet.label+' · ':'')+'事件进行中，倒计时暂停。':
   left?'按清醒时的实际时间计时，不受倍速影响。':events.waiting(w)||(events.candidate(w)?'条件满足，等待下一步。':'优先等待近期没出现的彩蛋。')
 $<HTMLButtonElement>('skipWait').disabled=!!run||!enabled||!left
 $<HTMLButtonElement>('endEvent').disabled=!run
 $('eventHistory').textContent=events.history.join('\n')||'暂时还没有触发彩蛋。'
 $('behaviorInfo').textContent=w.cfg.restLock?'休息模式 · 关闭后恢复互动':w.cfg.autonomy?'最近  '+life.last+'\n'+(life.resting?'移入画面唤醒':w.cfg.rest?'空闲  '+Math.floor(life.quiet)+' / '+w.cfg.restSeconds+' 秒':'休息已关闭'):'自主行为已关闭'
 const {hit,count,plan}=w.pair
 $('hits').textContent=count+' 次撞击'
 $('outcome').textContent=hit?hit.time.toFixed(2)+' s   ·   '+(hit.who>=0?icons[hit.who]+' ':'')+hit.kind:'等待第一次相遇'
 const labels={rider:'叠罗汉',edge:'沿边',ledge:'窗口上沿',link:'转场中',snap:'吸附',held:'提起',air:'腾空'}
 $('pairStatus').textContent=!w.dual?'双人碰撞暂停中':!w.cfg.collisions?'碰撞已关闭':w.pair.passing?'和平穿行中':plan?(icons[plan.who]||'两只')+' 正在加速':w.actors.map(a=>a.name+' '+labels[a.body.mode]).join('　')
 $('motion').textContent=w.actors.map(({name,body:b})=>name.padEnd(7)+labels[b.mode]+'   '+Math.round(Math.hypot(b.vx,b.vy))+' px/s   回弹 '+b.bounces).join('\n')
 for(const [i,a] of w.actors.entries()){
  const e=edge(a.d,w.w,w.h).i
  $('edge'+i).textContent=!w.visible(i)?'已隐藏':a.body.mode!=='edge'?labels[a.body.mode]:life.pets[i].kind||edges[e]+'  ·  '+(a.frozen||!w.speed(i)?'静止':(a.dir>0?['向右','向上','向左','向下']:['向左','向下','向右','向上'])[e])
 }
}
