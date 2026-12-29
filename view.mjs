import {daily,dayKey,formatTime} from './model.mjs';
import {playing} from './audio.mjs';
const btn=(id,label,style='')=>`<button type="button" data-action="${id}" class="${style}">${label}</button>`;
const actions=(...buttons)=>'<div class="actions">'+buttons.join('')+'</div>';
const demoLight=(style='')=>`<span class="demo-light-slot ${style}" aria-hidden="true"></span>`;
const focusPoint='<span class="focus-point" aria-hidden="true"></span>';
const meditate=()=>btn('med','我静不下来，先冥想','link');
const h=(title,desc='')=>`<h1>${title}</h1>${desc?'<p class="lead">'+desc+'</p>':''}`;
const exit=()=>'<div class="exit">'+btn('exit','退出本次学习','link')+'</div>';
const line=(a,b)=>`<div class="entry"><span>${a}</span><strong>${b}</strong></div>`;
const panel=(title,rows)=>`<div class="panel"><h2>${title}</h2>${rows}</div>`;
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reviewSound=()=>btn('sound',playing()?'关闭音乐':'播放音乐','link');
const feedback=ms=>ms<45000?'这么快就回来啦。':ms<180000?'回来了，正好。':'花了点时间，也没关系。';
export function clockText(s) {
  const r=s.round;
  if(s.page==='focus')return formatTime(r.ms>=r.goal?r.ms:Math.ceil((r.goal-r.ms)/1000)*1000);
  if(s.page==='med')return formatTime(Math.ceil((240000-s.stepMs)/1000)*1000);
  return formatTime(s.stepMs);
}
export function cue(s) {
  if(s.page==='move')return s.stepMs<1000?'准备好':s.stepMs<3800?'放松肩膀':s.stepMs<9400?'原地踏步':'踏步，轻摆双臂';
  return s.stepMs<10000?'放松肩膀':s.stepMs<80000?'留意气息进出':s.stepMs<170000?'听一听渐远的音符':s.stepMs<225000?'感受双脚踩着地面':'慢慢把视线移回来';
}
export function view(s,records,cloudEnabled=false,immersive=false) {
  const all=s.round?[...records,s.round]:records,zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time=()=>'<div class="time" id="clock">'+clockText(s)+'</div>';
  const cycleRows=records.filter(r=>r.cycleId===s.cycle?.id).sort((a,b)=>a.number-b.number);
  let body;
  switch(s.page) {
    case 'home': case 'wake': {
      const today=daily(all).get(dayKey(Date.now(),zone));
      const home=s.page==='home';
      body='<div class="light-space">'+demoLight('standby-light')+'</div>'+
        (home?h('回到书桌','从两道题开始，或直接进入一轮专注。'):
          h('先站起来','放下手里的事，跟着节拍活动 15 秒。'))+
        (home?actions(btn('wake','拉我回桌','primary'),btn('setup','开始学习')):
          actions(btn('move','准备好了','primary'),btn('exit','退出本次学习')))+
        '<div class="stats"><span>今日专注 <strong>'+formatTime(today?.ms||0)+'</strong></span><span>完成 <strong>'+(today?.completed||0)+'</strong> 轮</span></div>';break;
    }
    case 'setup':body=focusPoint+h('设置学习周期','每轮达到目标后，你可以继续学，准备好再结束。')+
      '<div class="fields"><label>每轮分钟数<input id="minutes" inputmode="numeric" maxlength="8" value="'+esc(s.minutes)+'"></label><label>计划轮数<input id="rounds" inputmode="numeric" maxlength="8" value="'+esc(s.rounds)+'"></label></div>'+
      actions(btn('begin','开始第 1 轮','primary'))+exit();break;
    case 'focus':{
      const r=s.round,met=r.ms>=r.goal;
      const light=immersive?'<div class="focus-orb-stage">'+demoLight('focus-orb')+
        '<button type="button" id="showFocusControls" aria-label="显示番茄钟操作"></button></div>':focusPoint;
      const tip=immersive?'轻触画面显示操作':r.running?(met?'已达到目标，可以按自己的节奏继续。':'达到目标后可结束本轮。'):
        esc(r.reason)+' · '+(met?'累计专注':'剩余时间')+'，手动继续';
      const heading=r.running?(met?'已专注':'剩余时间'):'已暂停';
      body=light+'<div class="focus-readout"><p class="label">第 '+r.number+' / '+s.cycle.total+' 轮</p>'+
        h(heading)+time()+'<p class="subtle">'+tip+'</p></div>'+
        '<div class="focus-controls"'+(immersive?' inert':'')+'>'+
        actions(btn(r.running?'pause':'resume',r.running?'暂停':'继续','primary'),'<button data-action="finish" '+(met?'':'disabled')+'>结束本轮</button>')+exit()+'</div>';
      break;
    }
    case 'recover':{
      const steps=[['喝口水','放下手里的学习材料，喝几口水。'],['轻松活动一下','起身走走，舒展一下身体。'],['洗把脸','慢慢来，不用赶时间。']];
      body=demoLight('compact-light')+'<p class="label">恢复 · '+(s.step+1)+' / 3</p>'+h(...steps[s.step])+actions(btn('recoverNext',s.step===1?'结束活动，继续':'完成这一步','primary'))+exit();break;
    }
    case 'review':body=demoLight('compact-light')+h('音乐复盘','跟着音乐，在心里回想刚才学过的内容。')+
      actions(...(s.optional?[btn('summary','返回总结','primary')]:[btn('next','开始下一轮','primary'),btn('summary','先不继续')]))+
      actions(reviewSound())+exit();break;
    case 'summary':{
      const full=s.cycle.completed===s.cycle.total;
      const sum=items=>items.reduce((a,r)=>a+r.ms,0);
      body=h(full?'周期已完成':'周期提前结束','已完成 '+s.cycle.completed+' / '+s.cycle.total+' 轮')+
        '<div class="time">'+formatTime(sum(cycleRows))+'</div><p class="subtle">本周期有效专注</p>'+
        panel('本轮记录',cycleRows.map(r=>line('第 '+r.number+' 轮 · '+(r.complete?'完成':'中断'),formatTime(r.ms))).join('')+
        line('完成时长 / 中断时长',formatTime(sum(cycleRows.filter(r=>r.complete)))+' / '+formatTime(sum(cycleRows.filter(r=>!r.complete)))))+
        actions(btn('setup','新周期','primary'),...(full?[btn('optional','恢复与复盘')]:[]),btn('home','回首页','link'));break;
    }
    case 'history':{
      const days=[...daily(all)].sort((a,b)=>b[0].localeCompare(a[0]));
      const groups=Map.groupBy?Map.groupBy(all,r=>r.cycleId):all.reduce((g,r)=>g.set(r.cycleId,[...(g.get(r.cycleId)||[]),r]),new Map());
      body=h('学习记录',cloudEnabled?'按每轮开始时的时区统计，汇总本机与账号记录。':'按每轮开始时的时区统计，记录保存在当前浏览器。')+
        (days.length?panel('每日专注',days.map(([key,d])=>line(key,formatTime(d.ms)+' · 开始 '+d.started+' / 达标 '+d.reached+' / 完成 '+d.completed+(d.active?' · 进行中 '+formatTime(d.active):''))).join('')):'<p class="lead">还没有学习记录。</p>')+
        [...groups.values()].sort((a,b)=>Math.max(...b.map(r=>r.start))-Math.max(...a.map(r=>r.start))).map(rs=>{
          rs.sort((a,b)=>a.number-b.number);
          const finished=rs.filter(r=>r.complete).length,total=rs.reduce((a,r)=>a+r.ms,0);
          return panel(dayKey(rs[0].start,rs[0].zone)+' · '+finished+'/'+(rs[0].plan??s.cycle?.total??1)+' 轮',line('周期累计',formatTime(total))+rs.map(r=>line('第 '+r.number+' 轮 · '+(r.end===undefined?'进行中':r.complete?'已完成':'中断'),formatTime(r.ms))).join(''));
        }).join('')+actions(btn('back','返回','primary'));break;
    }
    case 'move':body=demoLight()+h('跟着节拍，活动一下四肢')+'<div id="beats" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="lead" id="cue">'+cue(s)+'</p>'+actions(btn('endMove','结束活动，继续','primary'))+exit();break;
    case 'water':body=h('喝口水，洗把脸','放下手机，回来时再点下面的按钮。')+time()+actions(btn('returned','我回来了','primary'))+exit();break;
    case 'seat':body=h(feedback(s.waterMs),'现在走到书桌前，拉开椅子坐下。')+actions(btn('two','坐下了','primary'),meditate())+exit();break;
    case 'two':body=h('写两道题','用手边的材料，写完后回来。')+actions(btn('ready','两道题写完了','primary'),meditate())+exit();break;
    case 'ready':body=h('能开始正式学习吗？')+actions(btn('setup','可以，开始学习','primary'),btn('two','还不行，返回'))+exit();break;
    case 'med':body=demoLight('meditation-orb')+h('自然呼吸就好')+'<p class="lead" id="cue">'+cue(s)+'</p>'+time()+
      actions(btn('overlay',s.prompted?'查看状态':'轻触屏幕，看看现在的状态','primary'),...(s.prompted?[btn('again','再来 4 分钟')]:[]),reviewSound())+exit();break;
  }
  let dialog='';
  if(s.overlay && s.page==='med')dialog='<div class="overlay med-overlay" data-dismiss="overlay"><div class="sheet" role="dialog" aria-modal="true" aria-label="学习状态"><h2>能开始正式学习吗？</h2>'+actions(btn('setup','可以，开始学习','primary'),btn('hideOverlay','还是不行'))+'</div></div>';
  if(s.exitPrompt)dialog='<div class="overlay"><div class="sheet" role="dialog" aria-modal="true" aria-label="退出确认"><h2>退出本次学习？</h2><p class="lead">保存已记下的学习时间，并结束本周期。</p>'+actions(btn('confirmExit',s.round?.ms>=s.round?.goal?'结束并退出周期':'保存并退出','primary'),btn('cancelExit','取消'))+'</div></div>';
  return '<section>'+body+'</section>'+dialog;
}
