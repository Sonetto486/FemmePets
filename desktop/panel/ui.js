'use strict'
const $=id=>document.getElementById(id)
const {action,subscribe}=window.settingsHost
const paths={
 home:'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 paw:'M7 14q5-9 10 0c7 8-2 6-5 5s-12 3-5-5Z M4 8a1.7 2.5 0 1 0 .01 0M9 3a1.7 2.5 0 1 0 .01 0M15 3a1.7 2.5 0 1 0 .01 0M20 8a1.7 2.5 0 1 0 .01 0',
 screen:'M5 4h14q2 0 2 2v10q0 1-2 1H5q-2 0-2-2V6q0-2 2-2ZM12 17v4m-5 0h10',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 heart:'M12 21 4 13C-3 6 6 0 12 7c6-7 15-1 8 6Z',
 launch:'M8 16c-2-1-4-1-5-1l3-5 4-1Q14 3 21 3q0 7-6 11l-1 4-5 3q0-3-1-5ZM6 18l-3 3M15 8l1 1',
 exit:'M12 3a9 9 0 0 0-1 18M12 12h10m-4-4 4 4-4 4',
 saved:'M5 12l4 4L19 6',
 reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
 sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
 star:'m12 2 3 7 7 .8-5.2 4.6 1.6 7-6.4-3.7-6.4 3.7 1.6-7L2 9.8 9 9Z',
 moon:'M20.5 14a9 9 0 0 1-11-11 9.3 9.3 0 1 0 11 11Z',
 close:'M6 6l12 12M18 6 6 18',minimize:'M5 12h14',
 note:'M9 17V6l11-2v11M9 17a3 2.5 0 1 1 0-.1M20 15a3 2.5 0 1 1 0-.1'
}
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`
const names=['基础设置','行为设置','系统设置','玩法介绍','关于']
const labels=['不播放任何声音。','仅在用鼠标与角色互动时发声。','偶尔主动叫你，相撞时一起喊 Darling。','经常轮流叫你，更容易抢帽、换帽和叠罗汉。']
const sections=[
 ['打个招呼','单击脸蛋听一声 Darling。连续快点，试试让她把同一声从头再喊一遍。'],
 ['提起和投掷','按住脸或白色帽檐提起，左右晃晃鼠标。快速甩出让她打转，靠近屏幕边缘松手就能吸附。'],
 ['在窗口上颠球','把普通窗口移到屏幕下半部，从上方放下角色。慢拖标题栏能带着她走，快速上托再急停，可以把她颠起来！只有露出的窗口上沿能接住她。'],
 ['叠罗汉','打开碰撞，等一只站稳，另一只对准她的头顶停一下再轻放。热闹模式更容易成功。提起下面那只，试试整摞搬走。'],
 ['抢帽子','拖红帽或毛球到另一只头上，看看谁抢得回来。放到空处，帽子会自己飞回去。'],
 ['吃醋和追逐','提着一只在另一只上方晃一晃。她有时会跳起来，甚至跳到同伴头上。两只迎面相遇还可能一起撞飞。'],
 ['躲猫猫和彩蛋','偶尔只剩角尖露在外面，等一会儿她就会探头。两只还会同步蠕动，或一起从天花板掉下来。'],
 ['找不到桌宠？','看看是否开启了显示。默认遇到最大化或全屏窗口会隐藏，试试按 Win + D。关掉设置后，点托盘头像或再打开一次程序就能回来。']
]
const toggle=(key,title)=>`<input type="checkbox" role="switch" aria-label="${title}" id="${key}">`
const row=(title,control,tip='')=>`<div class="row"><div>${title}${tip?'<small>'+tip+'</small>':''}</div>${control}</div>`
const sw=(key,title,tip)=>row(title,toggle(key,title),tip)
let choices,initialized=false,lastNotice='',timer
function toast(text){
  clearTimeout(timer);$('message').textContent=text;$('message').hidden=false
  timer=setTimeout(()=>$('message').hidden=true,3200)
}
function range(key,title){
  const min=choices[key][0],max=choices[key].at(-1)
  const name=(key.endsWith('0')?'02 ':key.endsWith('1')?'Femme ':'')+title
  return row(title,`<div class="range"><input type="range" aria-label="${name}" id="${key}" min="${min}" max="${max}"><label class="percent" title="点击输入 ${min}–${max}，回车确认"><input type="text" inputmode="numeric" autocomplete="off" aria-label="${name}百分比" data-key="${key}">%</label></div>`)
}
function select(key,title,text,tip){
  return row(title,`<select id="${key}" aria-label="${title}">${choices[key].map((v,i)=>'<option value="'+v+'">'+text[i]+'</option>').join('')}</select>`,tip)
}
function pet(i){
  const name=i?'Femme':'02'
  return `<article class="pet p${i}"><div class="portrait">
    <button id="voice${i}" title="点击听 ${name} 叫你" aria-label="试听 ${name}"><img alt="">${icon('note')}</button>
    <b>${name}</b>${toggle('show'+i,'显示 '+name)}</div><div class="details">
    ${range('size'+i,'大小')}${range('speed'+i,'移速')}${sw('hat'+i,'圣诞帽')}</div></article>`
}
function page(i){
  document.querySelectorAll('section').forEach((s,j)=>s.hidden=i!==j)
  document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-current',i===j?'page':'false'))
  document.querySelector('h1').textContent=names[i]
  $('pages').scrollTop=0;$('reset').hidden=i>2
}
function init({modes,version,split}){
  if(split)$('exit').textContent='退出模拟'
  document.querySelector('nav').innerHTML=names.map((name,i)=>`<button>${icon(['home','paw','screen','book','heart'][i])}${name}</button>`).join('')
  document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>page(i))
  $('exit').insertAdjacentHTML('afterbegin',icon('exit'))
  $('reset').insertAdjacentHTML('afterbegin',icon('reset'))
  $('minimize').innerHTML=icon('minimize');$('close').innerHTML=icon('close')
  $('login').innerHTML=`<label title="登录 Windows 时只启动桌宠，设置窗口保持收起">${icon('launch')}开机自启${toggle('loginSwitch','开机自启')}</label>`
  $('pages').innerHTML=`
  <section>
    <article class="audio">
      <div class="row"><strong>${icon('sound')}声音模式</strong><div class="modes">${modes.map((s,i)=>'<button data-mode="'+i+'">'+s+'</button>').join('')}</div></div>
      <small id="hint"></small>
      ${range('voiceVolume','音量')}
    </article>
    <article class="fun">
      <label>${icon('star')}一起狂欢！${toggle('party','一起狂欢')}<small id="partyTip">更常抢帽、叠罗汉，彩蛋也更频繁。</small></label>
      <label>${icon('moon')}休息模式${toggle('restLock','休息模式')}<small id="restTip">持续休息并静音，鼠标无法唤醒。</small></label>
    </article>
    <div class="pets">${pet(0)}${pet(1)}</div>
  </section>
  <section>
    <article>${select('rate','整体速度',['0.25 ×','0.5 ×','1 ×','2 ×'])}
    ${sw('windowWalk','沿窗口上沿爬行','可以用这个设置窗口接住她们。')}
    ${sw('collisions','双人碰撞','开启后可以叠罗汉、抢帽和换帽。')}
    ${range('interest','鼠标吸引')}
    ${select('fallChance','自主掉落',['关闭','偶尔','正常','频繁'])}</article>
    <article>${sw('rest','空闲时休息','移动鼠标即可唤醒。')}
    ${select('restSeconds','休息前等待',['30 秒','1 分钟','2 分钟','3 分钟','5 分钟','10 分钟'])}</article>
    <article>${sw('special','双人彩蛋','同步蠕动和双双掉落。')}
    ${select('specialFrequency','彩蛋频率',['偶尔','标准','频繁'])}</article>
  </section>
  <section>
    <article class="displayCard">
      <div class="row"><strong>${icon('screen')}活动显示器</strong><button id="follow" hidden>恢复跟随主屏</button></div>
      <div id="screens" role="group" aria-label="活动显示器，可多选"></div>
      <small id="screenNote"></small>
    </article>
    <article>${sw('hideMax','窗口最大化时隐藏','只暂停该屏幕上的桌宠和声音。')}
    ${sw('hideFull','全屏时隐藏','其他屏幕上的桌宠照常活动。')}
    ${select('frameLimit','帧率上限',['30 FPS','60 FPS','120 FPS'])}</article>
    <article class="copy"><h3>运行与退出</h3><p>点 × 收起设置，点托盘头像重新打开。要退出，请点左下角「退出桌宠」。</p>
    <p>开机自启时不弹出设置。移动或删除文件夹前，请先关闭自启。</p></article>
  </section>
  <section><article class="copy">${sections.map(([h,t])=>`<h3>${h}</h3><p>${t}</p>`).join('')}</article></section>
  <section><article class="copy"><h2>02 × Femme</h2><p>独立桌宠 · Windows x64 · v${version}</p>
  <h3>关于作品</h3><p>两位喜欢喊 Darling 的粉发小家伙，住进了你的桌面。</p><p>个人非商业同人作品，与原作官方无隶属或合作关系。角色、录音及相关素材归《DARLING in the FRANXX》和《酒鬼女神的酒诡》的相应权利人所有。</p>
  <h3>使用与反馈</h3><p>个人自用版，请勿转载或用于商业用途。欢迎在 GitHub 的 Sonetto486/FemmePets 仓库提交 Issue 或 Pull Request。请多多支持两部原作！</p>
  <h3>本地设置</h3><p>设置保存在 %APPDATA%\\FemmePets\\settings.json。窗口互动只读取窗口位置与状态，不读取窗口内容。</p></article></section>`
  $('party').setAttribute('aria-describedby','partyTip')
  $('restLock').setAttribute('aria-describedby','restTip')
  $('pages').querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>action('set','voiceMode',Number(b.dataset.mode)))
  for(const i of [0,1])$('voice'+i).onclick=()=>action('voice',i)
  for(const cmd of ['exit','minimize','close','manual'])$(cmd==='manual'?'status':cmd).onclick=()=>action(cmd)
  $('reset').onclick=()=>document.querySelector('dialog').showModal()
  $('cancel').onclick=()=>document.querySelector('dialog').close()
  $('confirm').onclick=()=>{document.querySelector('dialog').close();action('reset')}
  document.querySelectorAll('.percent input').forEach(t=>{
    const slider=$(t.dataset.key)
    t.onfocus=()=>t.select()
    t.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='Escape')t.value=slider.value
      if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();commit();t.blur()}
    }
    function commit(){
      const raw=t.value.normalize('NFKC').trim().replace(/%$/,'').trim()
      const prev=Number(slider.value)
      const n=/^\d+$/.test(raw)?Math.max(+slider.min,Math.min(+slider.max,Number(raw))):prev
      if(raw&&(!/^\d+$/.test(raw)||n!==Number(raw)))toast('请输入 '+slider.min+' 到 '+slider.max+' 之间的整数')
      fill(slider,n,true)
      if(n!==prev)action('set',slider.id,n)
    }
    t.onblur=commit
  })
  document.addEventListener('input',({target:t})=>{
    if(t.dataset.key)return
    if(t.id==='loginSwitch'){action('login',t.checked);return}
    const v=t.type==='checkbox'?t.checked:Number(t.value)
    if(t.type==='range')fill(t,v)
    action('set',t.id,v)
  })
  page(0)
}
function fill(t,v,force=false){
  t.value=v;t.style.setProperty('--pct',100*(v-t.min)/(t.max-t.min)+'%')
  const editor=t.nextElementSibling.firstElementChild
  if(force||document.activeElement!==editor)editor.value=v
}
let displayKey=''
function renderDisplays({displays,settings,fallback,split}){
  const key=JSON.stringify([displays,settings.displayIds,fallback,split])
  if(key===displayKey)return
  displayKey=key
  const grid=$('screens'),focused=document.activeElement?.dataset.display
  const one=displays.filter(d=>d.active).length===1
  grid.replaceChildren()
  for(const [i,d] of displays.entries()){
    const button=document.createElement('button')
    button.dataset.display=String(d.id)
    button.setAttribute('aria-pressed',d.active)
    if(one&&d.active)button.setAttribute('aria-disabled','true')
    button.innerHTML=icon('screen')+'<span><b></b><small></small></span><i aria-hidden="true"></i>'
    const title=(split?d.label:'显示器 '+(i+1))+(d.primary?' · 主屏':'')
    const info=(split||!d.label?'':d.label+' · ')+d.width+' × '+d.height
    button.querySelector('b').textContent=title
    button.querySelector('small').textContent=info
    button.title=title+'  '+info
    button.onclick=()=>{
      if(one&&d.active)return toast('至少保留一块屏幕。切换时先选中另一块。')
      action('display',d.id)
    }
    grid.append(button)
    if(focused===button.dataset.display)button.focus({preventScroll:true})
  }
  $('follow').hidden=!settings.displayIds.length
  $('follow').onclick=()=>action('display',null)
  $('screenNote').textContent=fallback?'所选屏幕已断开，暂用主屏。重新连接后自动恢复。':
    split?'双屏模拟 · 设置单独保存。点击左下角「退出模拟」结束。':
    displays.length===1?'目前只检测到一块屏幕。接入扩展屏后可多选。':
    (!settings.displayIds.length?'当前跟随主屏。':'')+'每块选中的屏幕各有一对，共用设置。'
  if(split){$('loginSwitch').disabled=true;$('login').title='模拟时不修改开机自启'}
}
subscribe(data=>{
  choices=data.choices
  if(!initialized){init(data);initialized=true}
  renderDisplays(data)
  const {settings:s,manual,hidden}=data
  for(const [key,v] of Object.entries(s)){
    const t=$(key);if(!t)continue
    if(t.type==='checkbox')t.checked=v
    else if(t.type==='range'){if(!t.matches(':active'))fill(t,v)}
    else t.value=v
  }
  $('loginSwitch').checked=data.login
  if(data.notice&&data.notice!==lastNotice)toast(data.notice)
  lastNotice=data.notice
  const muted=!s.voiceMode||!s.voiceVolume||s.restLock||!!hidden
  for(const i of [0,1]){
    const b=$('voice'+i),shown=s['show'+i]
    const src='../web/sprites/'+(i?'Femme':'02')+(s['hat'+i]?'-hat':'')+'.png'
    if(b.firstChild.getAttribute('src')!==src)b.firstChild.src=src
    b.disabled=muted||!shown
    b.closest('article').classList.toggle('off',!shown)
  }
  $('restSeconds').disabled=!s.rest
  $('specialFrequency').disabled=!s.special
  $('status').textContent=manual?'恢复活动':hidden||(!s.show0&&!s.show1?'已隐藏':s.restLock?'休息中':'活动中')
  $('status').classList.toggle('idle',!!hidden||s.restLock||!s.show0&&!s.show1)
  $('status').disabled=!!hidden&&!manual
  $('status').title=manual?'点击恢复':hidden?'当前已隐藏':'点击暂时隐藏桌宠'
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.mode)===s.voiceMode))
  $('hint').textContent=s.restLock?'休息中，所有声音和互动已暂停。':labels[s.voiceMode]
  $('save').innerHTML=icon('saved')+(data.split?'模拟设置单独保存':'自动保存')
})
action('read')
