export const initial = () => ({
  page:'home', minutes:'35', rounds:'3', cycle:null, round:null,
  stepMs:0, overlay:false, prompted:false, step:0, optional:false, exitPrompt:false
});
export function settings(minutes, rounds) {
  const value = (v,max) => /^\d+$/.test(String(v).trim()) && Number(v)>=1 && Number(v)<=max;
  return value(minutes,180) && value(rounds,12);
}
export const stamp = () => ({mono:performance.now(), wall:Date.now()});
export function increment(previous, now) {
  const m=now.mono-previous.mono, w=now.wall-previous.wall;
  return m>=0 && w>=0 && m<=5000 && w<=5000 && Math.abs(m-w)<=2000 ? m : null;
}
export const formatTime = ms => {
  const sec=Math.floor(Math.max(0,ms)/1000);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
};
export function page(s,name) {
  return {...s,page:name,stepMs:0,overlay:false,prompted:false,exitPrompt:false};
}
export function begin(s,now,first=true) {
  if(first && (s.page!=='setup' || !settings(s.minutes,s.rounds))) return s;
  if(!first && (s.page!=='review'||s.optional||s.cycle.completed>=s.cycle.total)) return s;
  const cycle=first ? {id:crypto.randomUUID(),start:now.wall,goal:Number(s.minutes)*60000,
    total:Number(s.rounds),completed:0,started:1} : {...s.cycle,started:s.cycle.started+1};
  const round={id:crypto.randomUUID(),cycleId:cycle.id,number:cycle.started,start:now.wall,
    zone:Intl.DateTimeFormat().resolvedOptions().timeZone,goal:cycle.goal,ms:0,spans:[],
    reached:null,running:true,reason:''};
  return {...page(s,'focus'),cycle,round,optional:false};
}
export function tick(s,previous,now,stop='') {
  const delta=increment(previous,now);
  if(s.page==='focus' && s.round?.running) {
    const r={...s.round,spans:[...s.round.spans]};
    if(delta!==null && delta>0) {
      const start=now.wall-delta, last=r.spans.at(-1);
      if(last && Math.abs(last.end-start)<2) r.spans[r.spans.length-1]={...last,end:now.wall,ms:last.ms+delta};
      else r.spans.push({start,end:now.wall,ms:delta});
      r.ms+=delta;
      if(r.reached===null && r.ms>=r.goal) r.reached=now.wall-(r.ms-r.goal);
    }
    if(stop || delta===null) {r.running=false; r.reason=stop || '检测到设备挂起或时钟变化';}
    return {...s,round:r};
  }
  if(!['move','water','med'].includes(s.page) || delta===null) return s;
  const stepMs=s.stepMs+delta;
  if(s.page==='move' && stepMs>=15000) return page(s,'water');
  if(s.page==='med' && stepMs>=240000)
    return {...s,stepMs:240000,overlay:s.overlay||!s.prompted,prompted:true};
  return {...s,stepMs};
}
export function paused(s,reason) {
  if(!s.round?.running) return s;
  return {...s,round:{...s.round,running:false,reason}};
}
export function settle(s,now,quit=false) {
  const r=s.round;
  if(s.page!=='focus'||!r||(!quit && r.ms<r.goal)) return {state:s};
  const complete=r.ms>=r.goal;
  const cycle={...s.cycle,completed:s.cycle.completed+Number(complete)};
  const record={...r,running:false,end:now.wall,complete,plan:cycle.total};
  const next=quit||cycle.completed===cycle.total?'summary':'recover';
  const state={...page(s,next),cycle,round:null,step:0,optional:false};
  if(quit && !r.ms && cycle.started===1) return {state:{...page(state,'home'),cycle:null}};
  return {state,record};
}
const dayFormats=new Map();
export function dayKey(time,zone) {
  if(!dayFormats.has(zone)) dayFormats.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
  return dayFormats.get(zone).format(new Date(time));
}
export function daily(records) {
  const days=new Map();
  function bucket(date) {
    if(!days.has(date)) days.set(date,{ms:0,started:0,reached:0,completed:0,interrupted:0,active:0});
    return days.get(date);
  }
  for(const r of records) {
    const date=t=>dayKey(t,r.zone);
    bucket(date(r.start)).started++;
    if(r.reached!==null) bucket(date(r.reached)).reached++;
    if(r.complete) bucket(date(r.end)).completed++;
    for(const span of r.spans) {
      let at=span.start, remaining=span.ms;
      while(at<span.end) {
        const key=date(at);
        let end=span.end;
        if(date(Math.max(at,span.end-1))!==key) {
          let lo=Math.floor(at),hi=Math.ceil(end);
          while(hi-lo>1) {const mid=Math.floor((lo+hi)/2); if(date(mid)===key)lo=mid; else hi=mid;}
          end=hi;
        }
        const ms=end===span.end?remaining:span.ms*(end-at)/(span.end-span.start);
        const d=bucket(key); d.ms+=ms;
        if(r.end===undefined)d.active+=ms; else if(!r.complete)d.interrupted+=ms;
        remaining-=ms; at=end;
      }
    }
  }
  return days;
}
