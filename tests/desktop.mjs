import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.DESK_PLAYWRIGHT || 'playwright');
const evidence=resolve(process.argv[2] || 'test-results');
await mkdir(evidence,{recursive:true});
const file=new URL('../dist/回桌.html',import.meta.url);
const bytes=await readFile(file);
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(bytes);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.DESK_EDGE || undefined,headless:true,args:['--disable-backgrounding-occluded-windows']});
const results=[];
const note=(name,evidence)=>{results.push({name,evidence});console.log(name,JSON.stringify(evidence));};
const ctx=await browser.newContext({viewport:{width:1280,height:820},timezoneId:'Asia/Shanghai'});
const p=await ctx.newPage();p.setDefaultTimeout(7000);
const errors=[];p.on('pageerror',e=>errors.push(e.message));
const action=id=>p.locator('[data-action="'+id+'"]').click();
const at=async name=>{await p.locator('body[data-page="'+name+'"] main h1').first().waitFor();};
const shot=name=>p.screenshot({path:join(evidence,name+'.png')});
async function database(mode,params={}) {
  return p.evaluate(async({mode,params})=>{
    const db=await new Promise((ok,bad)=>{const q=indexedDB.open('huidesk-web-v1');q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error);});
    try {return await new Promise((ok,bad)=>{
      const tx=db.transaction(['session','records'],mode==='read'?'readonly':'readwrite');
      const store=tx.objectStore('session'),q=store.get('active');let value;
      q.onsuccess=()=>{
        const s=q.result;
        if(mode==='progress'){
          const n=params.ms;s.round.ms=n;s.round.running=false;s.round.reason='测试可信保存点';
          s.round.spans=[{start:s.round.start,end:s.round.start+n,ms:n}];
          s.round.reached=n>=s.round.goal?s.round.start+s.round.goal:null;s.rev++;store.put(s,'active');
        }else if(mode==='step'){s.stepMs=params.ms;s.rev++;store.put(s,'active');}
        const rows=tx.objectStore('records').getAll();rows.onsuccess=()=>{value={s,rows:rows.result};};
      };
      tx.oncomplete=()=>ok(value);tx.onabort=()=>bad(tx.error);
    });}finally{db.close();}
  },{mode,params});
}
async function fixture(mode,params){await database(mode,params);await p.reload();await p.waitForSelector('main h1');}
try {
  note('浏览器',browser.version());
  await p.goto(file.href);await at('home');await action('setup');await at('setup');await p.reload();await at('setup');
  note('双击本地成品','file URL 加载、设置页持久化与刷新通过');
  await p.goto(url);await at('home');await shot('01-首页');
  await action('setup');await at('setup');assert.equal(await p.locator('#minutes').inputValue(),'35');
  assert.equal(await p.locator('#rounds').inputValue(),'3');
  await p.locator('#minutes').fill('181');await action('begin');await p.getByText('请输入整数',{exact:false}).waitFor();
  await p.locator('#minutes').fill('35');await action('begin');await at('focus');
  await p.locator('#clock').click();
  assert.equal(await p.locator('[data-action=finish]').isDisabled(),true);
  await action('pause');await p.getByRole('button',{name:'继续',exact:true}).waitFor();
  await fixture('progress',{ms:2099000});assert.equal(await p.locator('[data-action=finish]').isDisabled(),true);
  await fixture('progress',{ms:2305000});await action('finish');await at('recover');
  for(let i=0;i<3;i++)await action('recoverNext');
  await at('review');await shot('02-音乐复盘');await action('next');await at('focus');await p.keyboard.press('Escape');
  for(const n of [2,3]) {
    await action('pause');await fixture('progress',{ms:2100000});await action('finish');
    if(n===2){await at('recover');for(let i=0;i<3;i++)await action('recoverNext');await at('review');await action('next');await at('focus');await p.locator('#clock').click();}
  }
  await at('summary');assert.equal(await p.locator('.time').innerText(),'108:25');
  await action('optional');for(let i=0;i<3;i++)await action('recoverNext');
  await at('review');assert.equal(await p.locator('[data-action=next]').count(),0);await action('summary');await at('summary');
  let {s,rows}=await database('read');assert.equal(rows.length,3);assert.equal(s.cycle.completed,3);
  note('直接学习、恢复、复盘、末轮总结',{rounds:rows.length,total:'108:25',clock:'边界采用可信点夹具'});
  await action('history');await at('history');await p.getByText('周期累计',{exact:true}).first().waitFor();await action('back');
  await action('home');await action('wake');await action('move');await at('move');await p.locator('#beats .active').waitFor();await shot('03-活动');
  await atWithTime('water',21000);await action('returned');await at('seat');await action('two');await action('med');await at('med');
  await action('overlay');await p.getByRole('dialog').waitFor();await shot('04-冥想浮层');
  await action('hideOverlay');await action('overlay');await action('setup');await at('setup');
  await p.locator('#minutes').fill('1');await p.locator('#rounds').fill('1');await action('begin');await at('focus');await delay(550);await shot('05-专注');
  await p.locator('#clock').click();
  await action('exit');await action('cancelExit');await p.locator('[data-action=resume]').waitFor();
  await fixture('progress',{ms:15000});await action('exit');await action('confirmExit');await at('summary');
  ({s,rows}=await database('read'));assert.equal(s.cycle.completed,0);assert.ok(rows.some(r=>!r.complete&&r.ms===15000));
  note('唤醒及中断退出','实际 15 秒活动、喝水、两题、冥想、关闭再打开浮层、设置、中断记录');
  await action('home');await at('home');await p.setViewportSize({width:390,height:844});await shot('06-窄屏');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.setViewportSize({width:844,height:390});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);note('桌面响应式与运行时错误',{mobileViewport:'390×844、844×390',uncaughtErrors:errors});
}catch(e){console.error('页面状态',await p.locator('body').innerText().catch(()=>''));throw e;}
finally{
  await writeFile(join(evidence,'desktop-results.json'),JSON.stringify(results,null,2));
  await browser.close();server.closeAllConnections();server.close();
}
async function atWithTime(name,timeout){await p.locator('body[data-page="'+name+'"] h1').waitFor({timeout});}
