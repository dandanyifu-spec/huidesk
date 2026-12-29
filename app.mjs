import {initial,settings,stamp,tick,page,begin,settle,paused} from './model.mjs';
import {openStore,readStore,commit,Conflict} from './store.mjs';
import {view,clockText,cue} from './view.mjs';
import {playSound,stopSound,playing} from './audio.mjs';
import {createScene} from './scene.mjs';
import {createFocusAudio} from './focus-audio.mjs';
import {createSyncPanel} from './sync-panel.mjs';

const main=document.querySelector('main'),notice=document.querySelector('#notice');
const navType=performance.getEntriesByType('navigation')[0]?.type;
const rememberedWriter=sessionStorage.getItem('huidesk-tab-writer');
const writer=(['reload','back_forward'].includes(navType)&&(history.state?.deskWriter||rememberedWriter))||crypto.randomUUID();
sessionStorage.setItem('huidesk-tab-writer',writer);
history.replaceState({...history.state,deskWriter:writer},'');
let db,stored=null,records=[],anchor=stamp(),pending=null,serial=Promise.resolve();
let message='',layoutKey='',visible=!document.hidden,beatContext,lastBeat=-1;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const scene=createScene(main,reduced),focusAudio=createFocusAudio();
let motionFrame=0,beatPulse;
let immersiveRound=null;
const getState=()=>stored||initial();
const owns=()=>!stored || stored.writer===writer;
const enqueue=fn=>{serial=serial.then(fn).catch(e=>{message=e.message;render();});return serial;};
const syncPanel=createSyncPanel({
  getLocalRecords:()=>records,
  onRefresh:()=>enqueue(async()=>{
    records=await readStore(db,true);
    if(['home','history'].includes(getState().page)){layoutKey='';render();}
  })
});
function render() {
  const s=getState();
  const readonly=!owns(),frozen=!!pending;
  if(s.page!=='focus'||!s.round?.running||readonly||frozen)immersiveRound=null;
  const immersive=immersiveRound!==null&&s.round?.id===immersiveRound;
  document.body.toggleAttribute('data-focus-immersive',immersive);
  focusAudio.sync(s,!readonly&&!frozen);
  const historyLink=document.querySelector('#historyLink');
  historyLink.hidden=!['home','wake','summary','focus'].includes(s.page)||s.exitPrompt;
  historyLink.inert=immersive;
  document.querySelector('#focusMusic').inert=immersive;
  document.querySelector('#footerDate').textContent=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(Date.now());
  const key=JSON.stringify([s.page,s.round?.id,s.round?.running,s.round?.reason,s.round?.reached,
    s.cycle?.id,s.step,s.overlay,s.prompted,s.exitPrompt,s.optional,readonly,frozen,playing(),records.length,immersive]);
  if(key!==layoutKey) {
    const history=['home','history'].includes(s.page)?syncPanel.history(records):records;
    scene.update(s.page,view(s,history,!!syncPanel.owner,immersive),immersive);layoutKey=key;
    const dialog=main.querySelector('[role=dialog]');
    if(dialog)dialog.querySelector('button')?.focus({preventScroll:true});
  }
  const time=document.querySelector('#clock');if(time)time.textContent=clockText(s);
  const hint=document.querySelector('#cue');if(hint)hint.textContent=cue(s);
  if(s.page==='move'&&!readonly&&!frozen){
    if(!motionFrame)motionFrame=requestAnimationFrame(followBeat);
  }else{
    cancelAnimationFrame(motionFrame);motionFrame=0;beatPulse?.cancel();
  }
  main.inert=readonly||frozen;
  historyLink.disabled=readonly||frozen;
  notice.replaceChildren();
  const detail=frozen?'保存失败，计时已冻结。重试仅使用上次成功保存的进度。':readonly?'此标签只读。要在这里操作，请先接管。':message;
  if(detail)notice.append(document.createTextNode(detail));
  if(frozen||readonly) {
    const b=document.createElement('button');b.dataset.action=frozen?'retry':'take';
    b.textContent=frozen?'重试保存':'接管此进度';notice.append(b);
  }
  syncPanel.refreshLocation(s.page);
}
function silence() {
  void stopSound();lastBeat=-1;
  if(beatContext){void beatContext.close().catch(()=>{});beatContext=null;}
}
function followBeat() {
  motionFrame=requestAnimationFrame(followBeat);
  if(!visible || document.hidden)return;
  const s=getState();
  const ms=Math.min(14999,s.stepMs+Math.max(0,Math.min(500,performance.now()-anchor.mono)));
  const n=Math.floor((ms-1000)/700);
  if(n<0 || n===lastBeat)return;
  lastBeat=n;
  for(const [index,dot] of [...main.querySelectorAll('#beats i')].entries())
    dot.classList.toggle('active',index===n%4);
  const hint=main.querySelector('#cue');
  if(hint)hint.textContent=cue({...s,stepMs:ms});
  if((ms-1000)%700>=150)return;
  const lightCanvas=scene.light;
  if(!reduced.matches && lightCanvas){
    beatPulse?.cancel();
    beatPulse=lightCanvas.animate([
      {transform:'scale(1)'},{transform:'scale(1.15)',offset:.17},{transform:'scale(1)'}
    ],{duration:660,easing:'ease-out'});
  }
  if(beatContext?.state!=='running')return;
  try {
    const t=beatContext.currentTime,o=beatContext.createOscillator(),g=beatContext.createGain();
    o.frequency.setValueAtTime(880,t);o.frequency.exponentialRampToValueAtTime(335,t+.042);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(n%4?.08:.13,t+.003);
    g.gain.exponentialRampToValueAtTime(.0001,t+.085);
    o.connect(g).connect(beatContext.destination);o.start(t);o.stop(t+.09);
  } catch {}
}
async function refresh() {
  const newest=await readStore(db);
  if(!newest || newest.rev===stored?.rev)return;
  if(newest.writer!==writer)silence();
  stored=newest;records=await readStore(db,true);pending=null;layoutKey='';render();
  if(newest.page==='recover'||newest.page==='summary')syncPanel.refresh();
}
// The retry is derived from the committed input, never from time elapsed after failure.
async function save(change,time,take=false) {
  const base=getState(), result=change(base);
  if(result.state===base && !take)return false;
  try {
    stored=await commit(db,writer,stored,result.state,result.record,take);
  } catch(e) {
    silence();
    if(e instanceof Conflict){await refresh();message='进度已更新，请查看当前状态。';}
    else pending={change,take};
    render();return false;
  }
  if(result.record)records=[...records,result.record];
  if(base.page!==stored.page)silence();
  if(stored.page==='focus'&&stored.round?.running&&stored.round.id!==base.round?.id)
    immersiveRound=stored.round.id;
  pending=null;message='';anchor=time;render();
  if(result.record?.syncOwner)syncPanel.refresh();
  return true;
}
function transition(s,action,time,inputs) {
  let state=s;
  switch(action) {
    case 'setup': state={...page(s,'setup'),cycle:null,round:null,optional:false};break;
    case 'begin':state=begin({...s,...inputs},time);break;
    case 'next':state=begin(s,time,false);break;
    case 'pause':state=paused(s,'已手动暂停');break;
    case 'resume':if(s.page==='focus' && s.round && !s.round.running && !document.hidden && document.hasFocus())state={...s,round:{...s.round,running:true,reason:''}};break;
    case 'finish':return settle(s,time);
    case 'recoverNext':state=s.step<2?{...s,step:s.step+1}:page(s,'review');break;
    case 'optional':state={...page(s,'recover'),step:0,optional:true};break;
    case 'wake':case 'move':case 'two':case 'ready':case 'summary':state=page(s,action);break;
    case 'med':if(s.page==='seat'||s.page==='two')state=page(s,'med');break;
    case 'endMove':if(s.page==='move')state=page(s,'water');break;
    case 'again':state=page(s,'med');break;
    case 'overlay':state={...s,overlay:true};break;
    case 'hideOverlay':state={...s,overlay:false};break;
    case 'returned':state={...page(s,'seat'),waterMs:s.stepMs};break;
    case 'history':state={...page(paused(s,'查看学习记录'),'history'),back:s.page};break;
    case 'back':state=page(s,s.back||'home');break;
    case 'exit':
      if(s.page==='focus')state={...paused(s,'退出确认'),exitPrompt:true};
      else state=page(s,s.cycle?.completed?'summary':'home');
      break;
    case 'cancelExit':state={...s,exitPrompt:false};break;
    case 'confirmExit':return settle(s,time,true);
    case 'home':state={...page(s,'home'),cycle:null,round:null,optional:false};break;
  }
  if(state!==s&&(action==='begin'||action==='next')&&state.round&&syncPanel.owner)
    state.round.syncOwner=syncPanel.owner;
  return {state};
}
let actionBusy=false;
async function act(action,time,inputs) {
  if(action==='retry' && pending) {
    const {change,take}=pending;
    await save(base=>{
      const result=change(base,true);
      return {...result,state:paused(result.state,'保存已恢复，请手动继续')};
    },time,take);return;
  }
  if(pending)return;
  if(action==='take' && !owns()) {
    const seen=getState();await refresh();
    if(seen.epoch!==stored.epoch||seen.writer!==stored.writer)return;
    await save(s=>({state:paused(s,'已接管，请手动继续')}),time,true);return;
  }
  if(!owns())return;
  if(action==='begin' && !settings(inputs.minutes,inputs.rounds)){
    message='请输入整数：每轮 1–180 分钟，计划 1–12 轮。';render();return;
  }
  if(action==='sound'){
    if(playing())await stopSound();
    else if(!await playSound())message='音乐尚未播放，可重试或静音继续。';
    render();return;
  }
  const old=getState();
  if(old.page==='move' && (action==='endMove'||action==='exit'))silence();
  const oldAnchor=anchor;
  const changed=await save((s,retry=false)=>{
    const current=retry?s:advance(s,oldAnchor,time);
    return transition(current,action,time,inputs);
  },time);
  if(!changed)return;
  if(['med','review'].includes(stored.page) && (old.page!==stored.page||action==='again') && !document.hidden) {
    if(!await playSound())message='可以点击播放音乐，或静音继续。';
    render();
  }
  if(stored.page==='move' && old.page!=='move'){
    try {beatContext=new (window.AudioContext||window.webkitAudioContext)();void beatContext.resume().catch(()=>{});}catch{}
  }
}
function advance(s,previous,now,stop='') {
  if(s.round?.running || (visible && ['move','water','med'].includes(s.page)))return tick(s,previous,now,stop);
  return s;
}
function revealFocusControls(keyboard=false) {
  if(!immersiveRound)return;
  immersiveRound=null;
  render();
  if(keyboard)main.querySelector('[data-action="pause"]')?.focus({preventScroll:true});
}
document.addEventListener('click',event=>{
  if(immersiveRound&&(event.target.closest('#showFocusControls')||
    !event.target.closest('button,a,input,dialog,#notice'))){
    revealFocusControls(event.detail===0);
    return;
  }
  const target=event.target.closest('[data-action]');
  const s=getState();let action=target?.dataset.action;
  if(!action && event.target.dataset.dismiss==='overlay')action='hideOverlay';
  if(!action && s.page==='med' && !s.overlay && main.contains(event.target))action='overlay';
  if(!action || actionBusy || target?.disabled)return;
  if(s.overlay && !event.target.closest('.overlay'))return;
  const inputs={minutes:document.querySelector('#minutes')?.value,rounds:document.querySelector('#rounds')?.value};
  const time=stamp();actionBusy=true;
  enqueue(()=>act(action,time,inputs)).finally(()=>{actionBusy=false;});
});
document.addEventListener('input',event=>{
  if(!['minutes','rounds'].includes(event.target.id))return;
  const {id,value}=event.target;
  enqueue(async()=>{if(owns()&&!pending&&getState().page==='setup')await save(s=>({state:{...s,[id]:value}}),stamp());});
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&immersiveRound){
    event.preventDefault();
    revealFocusControls(true);
    return;
  }
  const dialog=main.querySelector('[role=dialog]');if(!dialog)return;
  if(event.key==='Escape'){event.preventDefault();dialog.querySelector('[data-action="cancelExit"],[data-action="hideOverlay"]')?.click();}
  if(event.key==='Tab'){
    const buttons=[...dialog.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
    event.preventDefault();buttons[(i+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();
  }
});
function leave(reason) {
  const time=stamp();
  focusAudio.stop();
  silence();
  enqueue(async()=>{
    if(owns() && !pending && stored){
      const oldAnchor=anchor;
      await save((s,retry)=>({state:retry?paused(s,reason):advance(s,oldAnchor,time,reason)}),time);
    }
    visible=false;anchor=time;
  });
}
function enter(rebuilt=false) {
  const time=stamp();
  enqueue(async()=>{
    if(!db)return;
    await refresh();
    if(rebuilt && owns() && stored?.round?.running && !pending)
      await save(s=>({state:paused(s,'页面已恢复')}),time);
    if(!visible||rebuilt)anchor=time;
    visible=!document.hidden && document.hasFocus();render();
  });
}
window.addEventListener('blur',()=>leave('窗口已失去焦点'));
window.addEventListener('pagehide',()=>leave('已离开页面'));
window.addEventListener('focus',()=>enter());
document.addEventListener('visibilitychange',()=>document.hidden?leave('页面已隐藏'):enter());
window.addEventListener('pageshow',e=>{if(e.persisted)enter(true);});
async function init() {
  db=await openStore();stored=await readStore(db);records=await readStore(db,true);anchor=stamp();
  if(owns() && stored?.round?.running)await save(s=>({state:paused(s,'从最近保存点恢复')}),anchor);
  render();syncPanel.initialize(db);
  let updating=false;
  setInterval(()=>{
    if(updating||pending)return;
    updating=true;const time=stamp();
    enqueue(async()=>{
      if(!owns()||!stored || !stored.round?.running && !['move','med','water'].includes(stored.page)){await refresh();return;}
      if(!visible || document.hidden)return;
      if(stored.page==='med' && stored.prompted && stored.stepMs===240000){await refresh();return;}
      const oldAnchor=anchor;
      await save((s,retry)=>({state:retry?paused(s,'保存已恢复'):advance(s,oldAnchor,time,document.hasFocus()?'':'窗口已失去焦点')}),time);
    }).finally(()=>{updating=false;});
  },getState().page==='move'?350:500);
}
init().catch(error=>{
  main.textContent=error.message==='请关闭仍打开回桌旧版的其他标签页，再刷新。'?error.message:
    '未能打开本机记录。请允许浏览器保存此站点的数据，然后刷新。';
});
