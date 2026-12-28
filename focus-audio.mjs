// Listening choices are local to this tab and never participate in a timer transaction.
export function createFocusAudio(){
  const trigger=document.querySelector('#focusMusic'),panel=document.querySelector('#musicPanel');
  const choices=[...panel.querySelectorAll('[data-track]')];
  const beat=panel.querySelector('#binaural'),volume=panel.querySelector('#volume');
  const status=panel.querySelector('#soundStatus'),mute=panel.querySelector('#muteAll');
  let track='none',room=null,embedded,loading=false,error=false,running=false,paused=false;
  const cache=new Map();
  const level=()=>Number(volume.value)/100;
  function show(){
    for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.track===track));
    const selected=track!=='none'||beat.checked;
    const audible=room&&level()>0&&(room.sound||room.tones);
    trigger.classList.toggle('playing',!!audible);
    mute.disabled=!selected;
    const title=choices.find(b=>b.dataset.track===track).textContent;
    status.textContent=error?'播放失败，请重新选择或静音继续。':
      !selected?'选择一种声音试听，默认静音。':
      paused?'已暂停，继续专注时播放。':
      !level()?'音量为零。':loading?'正在准备声音…':
      audible?'正在播放 · '+[track!=='none'&&title,beat.checked&&'双耳节拍'].filter(Boolean).join(' + '):
      '已停止，重新选择或开始专注时播放。';
  }
  async function buffer(ctx,id){
    if(cache.has(id))return cache.get(id);
    let sound;
    if(id==='white'){
      sound=ctx.createBuffer(1,ctx.sampleRate*6,ctx.sampleRate);
      const channel=sound.getChannelData(0);
      for(let i=0;i<channel.length;i++)channel[i]=(Math.random()-.5)*.19;
    }else{
      embedded??=JSON.parse(document.querySelector('#soundSources').textContent);
      let bytes;
      if(embedded[id]){
        const raw=atob(embedded[id]);
        bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      }else{
        const response=await fetch('./sounds/'+id+'.wav');
        if(!response.ok)throw Error();
        bytes=new Uint8Array(await response.arrayBuffer());
      }
      sound=await ctx.decodeAudioData(bytes.buffer);
    }
    cache.set(id,sound);
    return sound;
  }
  function fadeOut(node){
    if(!node)return;
    const t=node.gain.context.currentTime;
    node.gain.gain.cancelScheduledValues(t);
    node.gain.gain.setTargetAtTime(0,t,.024);
    for(const source of node.sources)source.stop(t+.15);
  }
  function channel(r,sources,output,target){
    const gain=r.ctx.createGain(),t=r.ctx.currentTime;
    gain.gain.value=0;gain.gain.setTargetAtTime(target,t,.055);
    output.connect(gain).connect(r.master);
    for(const source of sources)source.start(t);
    return {gain,sources};
  }
  function setBeats(r){
    if(beat.checked===!!r.tones)return;
    if(!beat.checked){fadeOut(r.tones);r.tones=null;return;}
    // Each ear receives one sine, never both frequencies mixed into mono.
    const stereo=r.ctx.createChannelMerger(2);
    const tones=[161,177].map((hz,ear)=>{
      const osc=r.ctx.createOscillator();
      osc.frequency.value=hz;osc.connect(stereo,0,ear);
      return osc;
    });
    r.tones=channel(r,tones,stereo,.048);
  }
  function stop(){
    const old=room;
    room=null;loading=false;
    if(old){
      const t=old.ctx.currentTime;
      old.master.gain.cancelScheduledValues(t);
      old.master.gain.setTargetAtTime(0,t,.008);
      setTimeout(()=>old.ctx.close().catch(()=>{}),65);
    }
    show();
  }
  async function play(){
    error=false;
    if(paused||trigger.disabled||trigger.hidden||document.hidden||!document.hasFocus()||
       (track==='none'&&!beat.checked)){stop();return;}
    let r,version;
    try{
      if(!room){
        const ctx=new (window.AudioContext||window.webkitAudioContext)();
        const master=ctx.createGain();
        master.gain.value=level();master.connect(ctx.destination);
        room={ctx,master,id:'none',version:0};
      }
      r=room;version=++r.version;
      const current=()=>room===r&&version===r.version;
      loading=true;show();
      if(r.ctx.state!=='running'){
        await Promise.race([r.ctx.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error()),2000))]);
        if(!current())return;
        if(r.ctx.state!=='running')throw Error();
      }
      setBeats(r);
      if(track!==r.id){
        const data=track==='none'?null:await buffer(r.ctx,track);
        if(!current())return;
        fadeOut(r.sound);r.sound=null;
        if(data){
          const source=r.ctx.createBufferSource();
          source.buffer=data;source.loop=true;
          r.sound=channel(r,[source],source,1);
        }
        r.id=track;
      }
      loading=false;show();
    }catch{
      if(room===r&&r?.version===version||!room&&!r){error=true;stop();}
    }
  }
  function sync(s,canEdit){
    const available=['setup','focus'].includes(s.page)&&!s.exitPrompt;
    const now=canEdit&&available&&s.page==='focus'&&s.round.running;
    const started=now&&!running;
    running=now;
    paused=s.page==='focus'&&!s.round.running;
    trigger.hidden=!available;trigger.disabled=!canEdit;
    if(!available||!canEdit||paused){
      if(room)stop();
      if(panel.open&&(!available||!canEdit))panel.close();
    }else if(started&&!room&&(track!=='none'||beat.checked))void play();
    if(panel.open&&!running)show();
  }
  trigger.onclick=()=>{show();panel.showModal();};
  panel.querySelector('#closeMusic').onclick=()=>panel.close();
  panel.onclick=e=>{
    if(e.target!==panel)return;
    const r=panel.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();
  };
  for(const button of choices)button.onclick=()=>{track=button.dataset.track;void play();};
  beat.onchange=()=>void play();
  volume.oninput=()=>{
    panel.querySelector('#volumeLabel').textContent=volume.value+'%';
    if(room)room.master.gain.setTargetAtTime(level(),room.ctx.currentTime,.025);
    show();
  };
  mute.onclick=()=>{track='none';beat.checked=false;error=false;stop();};
  return {sync,stop};
}
