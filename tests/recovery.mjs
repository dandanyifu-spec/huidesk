import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {checkFocus} from './focus.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.DESK_PLAYWRIGHT||'playwright');
const path=resolve(process.argv[2]||'test-results'), mode=process.argv[3]||'risk';
await mkdir(path,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.DESK_EDGE||undefined});
const ctx=await browser.newContext({viewport:{width:1000,height:720}});
const url=new URL('../dist/回桌.html',import.meta.url).href;
const evidence=[];
const note=(name,details)=>{evidence.push({name,details});console.log(name,JSON.stringify(details));};
// Fault injection lives only in this test context. Abort on request success.
await ctx.addInitScript(()=>{
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(...args){
    const req=put.apply(this,args);
    if(this.name==='session'&&window.failNext){
      window.failNext=false;req.addEventListener('success',()=>this.transaction.abort());
    }
    return req;
  };
  window.readSession=async()=>{
    const db=await new Promise((r,j)=>{const q=indexedDB.open('huidesk-web-v1');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
    const value=await new Promise(r=>{const q=db.transaction('session').objectStore('session').get('active');q.onsuccess=()=>r(q.result);});
    db.close();return value;
  };
});
const p=await ctx.newPage();p.setDefaultTimeout(8000);
const click=(p,id)=>p.locator('[data-action="'+id+'"]').click();
const read=p=>p.evaluate(()=>window.readSession());
const focus=async p=>{const c=await ctx.newCDPSession(p);await c.send('Emulation.setFocusEmulationEnabled',{enabled:false});return c;};
try{
  await p.goto(url);await p.locator('[data-action=setup]').waitFor();
  const c=await focus(p);
  if(mode==='focus'){
    await checkFocus(p,path,note);
  }else if(mode==='demo'){
    await p.locator('#standbyBackdrop canvas').waitFor();
    const standbyFrame=()=>p.locator('#standbyBackdrop canvas').evaluate(canvas=>canvas.toDataURL());
    const still=await standbyFrame();
    await delay(250);
    assert.notEqual(await standbyFrame(),still,'待机背景应随时间变化');
    await p.emulateMedia({reducedMotion:'reduce'});
    const reducedFrame=await standbyFrame();
    await delay(200);
    assert.equal(await standbyFrame(),reducedFrame,'减弱动态效果时应停留在静帧');
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.screenshot({path:join(path,'10-待机光带与圆球.png')});
    assert.equal(await p.locator('.orb').count(),0);
    await click(p,'wake');
    await p.locator('body[data-page=wake]').waitFor();
    assert.equal(await p.locator('[data-action=med]').count(),0);
    await p.locator('#standbyBackdrop').waitFor({state:'visible'});
    await click(p,'move');
    await p.locator('body[data-page=move]').waitFor();
    assert.equal(await p.locator('[data-action=med]').count(),0);
    await p.locator('#beats .active').waitFor();
    assert.equal(await p.locator('.demo-light').evaluate(canvas=>canvas.width),640);
    await p.screenshot({path:join(path,'08-原版活动动效.png')});
    await p.setViewportSize({width:844,height:390});
    const stop=await p.locator('[data-action=endMove]').boundingBox();
    assert.ok(stop&&stop.y>=0&&stop.y+stop.height<=390,'横屏时结束按钮应处于可见范围');
    await click(p,'endMove');
    await p.setViewportSize({width:1000,height:720});
    await p.locator('body[data-page=water]').waitFor();
    const water=await read(p);
    assert.ok(water.stepMs<15000 && !water.round);
    assert.equal(await p.locator('#beats').count(),0);
    assert.equal(await p.locator('[data-action=med]').count(),0);
    await click(p,'returned');
    await click(p,'med');
    await p.locator('body[data-page=med] canvas.meditation-orb').waitFor();
    assert.equal(await p.locator('.meditation-orb').evaluate(e=>getComputedStyle(e).animationDuration),'9s');
    await p.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await p.locator('.meditation-orb').evaluate(e=>getComputedStyle(e).animationName),'none');
    await p.emulateMedia({reducedMotion:'no-preference'});
    await click(p,'exit');
    await click(p,'wake');await click(p,'move');await click(p,'endMove');await click(p,'returned');
    await click(p,'two');
    await click(p,'ready');await p.locator('body[data-page=ready]').waitFor();
    assert.equal(await p.locator('[data-action=med]').count(),0);
    await click(p,'two');
    await click(p,'med');await p.locator('body[data-page=med]').waitFor();
    await click(p,'overlay');await p.getByRole('dialog').waitFor();
    await p.screenshot({path:join(path,'09-原版冥想动效.png')});
    await click(p,'hideOverlay');await p.getByRole('dialog').waitFor({state:'hidden'});
    await click(p,'overlay');await click(p,'setup');await p.locator('#minutes').waitFor();
    assert.equal((await read(p)).round,null);
    note('原 Demo 回归','仅喝水返回与坐到桌前后可进入冥想；待机使用动态光带，启用减弱动效后静止；统一为原圆球，冥想保留 9 秒呼吸；活动可立即结束。');
  }else if(mode==='med'){
    await click(p,'wake');await click(p,'move');await p.locator('[data-action=returned]').waitFor({timeout:23000});await click(p,'returned');
    await click(p,'two');await click(p,'med');await p.locator('[data-action=overlay]').waitFor();
    await p.reload();await p.locator('[data-action=sound]').waitFor();assert.equal(await p.locator('[data-action=sound]').innerText(),'播放音乐');
    await p.evaluate(()=>{window.AudioContext=class {constructor(){throw Error('不可播放')}};});
    await click(p,'sound');await p.getByText('音乐尚未播放',{exact:false}).waitFor();
    assert.equal((await read(p)).page,'med');assert.ok(!(await read(p)).overlay);
    const frames=process.env.DESK_FRAMES;
    let running=!!frames;
    const capture=(async()=>{if(frames){await mkdir(frames,{recursive:true});let n=0;while(running){await p.screenshot({path:join(frames,String(n++).padStart(4,'0')+'.png')});await delay(120);}}})();
    try {
      await delay(450);await p.locator('.meditation-orb').click({position:{x:20,y:20},force:true});
      await p.getByRole('dialog').waitFor();await delay(550);
      await p.locator('.overlay').click({position:{x:6,y:6}});await p.getByRole('dialog').waitFor({state:'hidden'});await delay(550);
      await click(p,'overlay');await p.getByRole('dialog').waitFor();await delay(550);
      await click(p,'setup');await p.locator('#minutes').waitFor();await delay(400);
    } finally {running=false;await capture;}
    note('冥想刷新、音频失败与浮层','刷新保留冥想步骤、音乐停止；播放失败仍可点击背景打开、遮罩关闭、再次打开并选择学习。');
  }else{
    await click(p,'setup');await p.locator('#minutes').fill('1');await p.locator('#rounds').fill('1');await click(p,'begin');
    await p.waitForFunction(async()=>{const s=await window.readSession();return s?.round?.ms>500;});
    if(mode==='minute'){
      await p.locator('#clock').click();
      const t=Date.now();
      await p.locator('[data-action=finish]:enabled').waitFor({timeout:85000});
      const s=await read(p);assert.ok(s.round.running && s.round.ms>=60000);assert.equal(s.cycle.completed,0);
      await click(p,'finish');await p.locator('body[data-page=summary]').waitFor();
      assert.equal((await read(p)).cycle.completed,1);
      note('真实计时达标及主动结算',{goal:s.round.goal,observedMs:s.round.ms,waitMs:Date.now()-t});
    }else{
      const first=await read(p);
      const root=await browser.newBrowserCDPSession(), targets=ctx.waitForEvent('page',{timeout:8000});
      const {targetInfo}=await c.send('Target.getTargetInfo');
      await root.send('Target.createTarget',{url,background:true,browserContextId:targetInfo.browserContextId});
      const b=await targets;b.setDefaultTimeout(8000);await focus(b);
      await b.locator('[data-action=take]').waitFor();await delay(1000);
      const active=await read(p);
      assert.equal(active.writer,first.writer);assert.ok(active.round.running && active.round.ms>first.round.ms);
      await b.bringToFront();
      await p.waitForFunction(async()=>!(await window.readSession()).round.running);
      const stopped=await read(p);assert.equal(stopped.epoch,first.epoch);
      await delay(1000);assert.equal((await read(b)).round.ms,stopped.round.ms);
      await click(b,'take');await b.locator('[data-action=resume]').waitFor();
      const moved=await read(b);assert.equal(moved.epoch,first.epoch+1);assert.notEqual(moved.writer,first.writer);
      await p.locator('[data-action=take]').waitFor();
      note('成品双标签',{backgroundRunning:active.round.running,msAtSwitch:stopped.round.ms,epochBefore:first.epoch,epochAfter:moved.epoch});
      await click(b,'resume');await b.locator('[data-action=pause]').waitFor();
      await b.evaluate(()=>{window.failNext=true;});await b.locator('[data-action=retry]').waitFor();
      const failed=await read(b);await delay(30000);
      await b.evaluate(()=>{window.failNext=true;});await click(b,'retry');await delay(250);
      assert.equal((await read(b)).rev,failed.rev);await click(b,'retry');await b.locator('[data-action=retry]').waitFor({state:'hidden'});
      const retried=await read(b);assert.equal(retried.round.ms,failed.round.ms);assert.equal(retried.round.running,false);
      await click(b,'resume');await b.locator('[data-action=pause]').waitFor();await b.reload();await b.locator('[data-action=resume]').waitFor();
      assert.equal((await read(b)).round.running,false);
      note('事务中止、冻结重试及刷新',{before:failed.round.ms,after:retried.round.ms,pauseAfterRetry:true,delaySeconds:30});
    }
  }
}finally{
  await writeFile(join(path,mode+'-results.json'),JSON.stringify(evidence,null,2));await browser.close();
}
