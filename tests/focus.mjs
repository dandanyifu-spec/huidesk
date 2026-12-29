import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

export async function checkFocus(p,path,note){
  const wait=page=>p.locator('body[data-page="'+page+'"]').waitFor();
  const go=async(action,page)=>{await p.locator('[data-action="'+action+'"]').click();await wait(page);};
  const shot=name=>p.screenshot({path:join(path,name+'.png')});
  const errors=[],network=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await p.setViewportSize({width:1280,height:820});
  await p.evaluate(()=>{
    window.motionLog=[];window.sessions=[];window.samples=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      window.motionLog.push({name:this.id||this.className,frames,duration:options.duration});
      return animate.call(this,frames,options);
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      const data=this.buffer.getChannelData(0);
      const rms=Math.sqrt(data.reduce((n,v)=>n+v*v,0)/data.length);
      window.samples.push({seconds:this.buffer.duration,rms,loop:this.loop});
      return start.apply(this,args);
    };
    const connect=GainNode.prototype.connect;
    GainNode.prototype.connect=function(target,...args){
      if(target===this.context.destination){
        const ctx=this.context,split=ctx.createChannelSplitter(2);
        connect.call(this,split);
        const channels=[0,1].map(i=>{
          const analyser=ctx.createAnalyser();analyser.fftSize=32768;analyser.smoothingTimeConstant=0;
          split.connect(analyser,i);return analyser;
        });
        window.sessions.push({ctx,channels});
      }
      return connect.call(this,target,...args);
    };
    window.peaks=()=>window.sessions.at(-1).channels.map(node=>{
      const data=new Float32Array(node.frequencyBinCount);
      node.getFloatFrequencyData(data);
      const peak=Math.max(...data),i=data.indexOf(peak);
      // Interpolate over three bins in dB. A single bin can span several Hz.
      const correction=.5*(data[i-1]-data[i+1])/(data[i-1]-2*peak+data[i+1]);
      return {hz:(i+correction)*node.context.sampleRate/node.fftSize,db:peak};
    });
  });
  const geometry=()=>p.evaluate(()=>['.standby-light','h1','.lead','.actions','.stats'].map(sel=>{
    const {x,y,width,height}=document.querySelector(sel).getBoundingClientRect();
    return [x+width/2,y+height/2,height];
  }));
  const a=await geometry();
  await go('wake','wake');await delay(800);
  const b=await geometry();
  assert.deepEqual(a.slice(1),b.slice(1));
  assert.ok(Math.abs(a[0][1]-b[0][1])<1&&b[0][2]<a[0][2]);
  await shot('11-先站起来');
  await go('move','move');await p.locator('#beats .active').waitFor();
  await go('endMove','water');await delay(950);
  await shot('12-喝水蓝色背景');
  for(const [action,page] of [['returned','seat'],['two','two'],['ready','ready']]){
    await go(action,page);
    assert.ok(await p.locator('#waterField').isVisible());
    assert.equal(await p.locator('.demo-light,.light-burst').count(),0);
  }
  await go('setup','setup');await delay(1000);
  await p.locator('#waterField').waitFor({state:'hidden'});
  assert.equal((await p.locator('.focus-point').boundingBox()).width,12);
  const log=await p.evaluate(()=>window.motionLog);
  assert.ok(log.some(m=>m.name.includes('standby-light')&&m.frames[0].transform.includes('scale')));
  assert.ok(log.some(m=>m.name==='light-burst'&&m.frames.at(-1).opacity===0));
  assert.ok(log.some(m=>m.name==='waterField'&&m.frames.at(-1).clipPath?.startsWith('circle(6px')));
  note('光团缩小、扩散与回收',{home:a,wake:b,blueSteps:4,pointPx:12});
  await shot('13-周期设置');
  const button=p.locator('#focusMusic'),status=p.locator('#soundStatus');
  const choose=async id=>{
    await p.locator('[data-track="'+id+'"]').click();
    await p.waitForFunction(()=>document.querySelector('#soundStatus').textContent.startsWith('正在播放'));
  };
  const silent=()=>p.waitForFunction(()=>window.sessions.every(s=>s.ctx.state==='closed'));
  await silent(); // Activity pulses have their own, already closed context.
  await p.evaluate(()=>{window.sessions=[];});
  await button.click();
  for(const id of ['rain','waves','woods','pad','white'])await choose(id);
  const samples=await p.evaluate(()=>window.samples);
  assert.equal(samples.length,5);assert.ok(samples.every(s=>s.loop&&s.rms>.03&&s.rms<.12));
  await p.locator('#binaural').click();await choose('none');await delay(900);
  const ears=await p.evaluate(()=>window.peaks());
  assert.ok(ears.every((ch,i)=>Math.abs(ch.hz-[161,177][i])<=.25&&ch.db>-65),JSON.stringify(ears));
  await choose('rain');
  await p.locator('#volume').fill('32');
  assert.equal(await p.locator('#volumeLabel').textContent(),'32%');
  await p.keyboard.press('Escape');
  await go('begin','focus');
  assert.equal(await p.locator('body').getAttribute('data-focus-immersive'),'');
  assert.ok(await p.locator('.focus-controls').evaluate(el=>el.inert));
  assert.ok(await button.evaluate(el=>el.inert));
  const frame=()=>p.locator('#standbyBackdrop canvas').evaluate(el=>el.toDataURL());
  const first=await frame();await delay(750);
  assert.notEqual(await frame(),first,'番茄钟光带应处于运动状态');
  assert.ok((await p.locator('.focus-orb').boundingBox()).width>200);
  assert.equal(await p.evaluate(()=>window.sessions.length),1,'从设置进入专注时音轨应连续');
  await shot('14-番茄钟沉浸画面');
  for(const [width,height] of [[390,844],[844,390],[320,568]]){
    await p.setViewportSize({width,height});
    const clock=await p.locator('#clock').boundingBox();
    assert.ok(clock.y>=0&&clock.y+clock.height<=height,'沉浸画面的计时应在可见范围内');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await p.setViewportSize({width:1280,height:820});
  const read=()=>p.evaluate(()=>window.readSession());
  const beforeReveal=(await read()).round;
  await p.locator('#showFocusControls').click();
  const shrinking=p.locator('body > canvas.light-burst');
  await shrinking.waitFor({state:'attached'});
  const startWidth=await shrinking.evaluate(canvas=>canvas.getBoundingClientRect().width);
  await p.waitForFunction(width=>{
    const ball=document.querySelector('body > canvas.light-burst');
    return ball&&ball.getBoundingClientRect().width<width*.8;
  },startWidth);
  await shrinking.waitFor({state:'detached'});
  assert.equal((await p.locator('.focus-point').boundingBox()).width,12);
  assert.ok(await p.locator('.focus-controls').isVisible());
  const revealed=(await read()).round;
  assert.ok(revealed.running&&revealed.id===beforeReveal.id&&revealed.ms>=beforeReveal.ms);
  await shot('16-番茄钟恢复操作');
  await button.click();await shot('15-专注音乐');
  const before=await read();await delay(1150);
  assert.ok((await read()).round.ms>before.round.ms,'音乐面板不暂停专注');
  await p.locator('#closeMusic').click();await go('pause','focus');await silent();
  await button.click();await p.locator('[data-track=waves]').click();
  assert.match(await status.innerText(),/已暂停/);await silent();
  await p.keyboard.press('Escape');await go('resume','focus');
  await p.locator('#focusMusic.playing').waitFor();
  await p.evaluate(()=>{window.failNext=true;});
  await p.locator('[data-action=retry]').waitFor();await silent();
  assert.ok(await button.isDisabled());
  await p.locator('[data-action=retry]').click();
  await p.locator('[data-action=resume]').waitFor();await silent();
  await go('resume','focus');await p.locator('#focusMusic.playing').waitFor();
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await p.locator('[data-action=resume]').waitFor();await silent();
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await go('resume','focus');await p.locator('#focusMusic.playing').waitFor();
  await button.click();await p.locator('#muteAll').click();await silent();
  await p.evaluate(()=>{window.AudioContext=class {constructor(){throw Error('音频不可用');}};});
  await p.locator('[data-track=rain]').click();
  assert.match(await status.innerText(),/播放失败/);assert.ok((await read()).round.running);
  await p.locator('#muteAll').click();
  for(const [width,height] of [[390,844],[844,390],[320,568]]){
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(()=>{
      const panel=document.querySelector('#musicPanel');
      return document.documentElement.scrollWidth<=innerWidth&&panel.scrollWidth<=panel.clientWidth;
    }));
  }
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  note('本地音频、实际双声道频谱、面板操作与时钟隔离',{samples,ears,network,errors});
}
