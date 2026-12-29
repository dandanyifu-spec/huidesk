import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const {chromium}=createRequire(import.meta.url)(process.env.DESK_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.DESK_EDGE||undefined});
const root=new URL('../',import.meta.url),origin='https://huidesk.test/';
const ids={'a@example.test':randomUUID(),'b@example.test':randomUUID()};
const rows=new Map();
const errors=[];
let uploads=0,failAfterInsert=false;
const start=Date.now()-600000;
const legacy={id:randomUUID(),cycleId:randomUUID(),number:1,start,end:start+60000,
  zone:'Asia/Shanghai',goal:60000,ms:60000,spans:[{start,end:start+60000,ms:60000}],
  reached:start+60000,complete:true,plan:1};
const fakeSDK=`
window.supabase={createClient(){
  let callback,pending=null;
  let session=JSON.parse(localStorage.getItem('mock-session')||'null');
  function announce(event){setTimeout(()=>callback(event,session),0);}
  async function api(path, body, signal) {
    const response=await fetch('/fake/'+path,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({user:session?.user.id,...body}),signal
    });
    return response.json();
  }
  window.__fakeClickLoginLink=function(){
    if(!pending)throw Error('No login link sent');
    session={user:pending};
    localStorage.setItem('mock-session',JSON.stringify(session));
    announce('SIGNED_IN');
  };
  return {
    auth:{
      onAuthStateChange(onChange){callback=onChange;announce('INITIAL_SESSION');},
      async signInWithOtp({email,options}){
        window.__lastOtp={email,redirectTo:options?.emailRedirectTo};
        const result=await api('email',{email,redirectTo:options?.emailRedirectTo});
        pending=result.data?.user;
        return {data:{},error:result.error};
      },
      async signOut(){session=null;localStorage.removeItem('mock-session');announce('SIGNED_OUT');return {};}
    },
    from(table){
      if(table!=='focus_records')throw Error('Unexpected table');
      let owner,cursor,batch,operation,limit,order,options;
      const query={
        select(columns){if(columns!=='id,payload')throw Error('Unexpected fields');operation='pull';return query;},
        eq(field,id){if(field!=='owner_id')throw Error('Invalid owner field');owner=id;return query;},
        gt(field,id){if(field!=='id')throw Error('Invalid cursor field');cursor=id;return query;},
        order(field){order=field;return query;},
        limit(count){limit=count;return query;},
        upsert(changes,opts){operation='push';batch=changes;options=opts;return query;},
        abortSignal(signal){query.signal=signal;return query;},
        then(ok,bad){return api(operation,{owner,cursor,batch,limit,order,options},query.signal).then(ok,bad);}
      };
      return query;
    }
  };
}};
`;

async function newDevice(){
  const context=await browser.newContext({reducedMotion:'reduce'});
  await context.route('**/dist/umd/supabase.js',route=>route.fulfill({
    contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fakeSDK
  }));
  await context.route(origin+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(path==='blank')return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if(path==='sync-config.mjs')return route.fulfill({contentType:'text/javascript',body:
      "export const syncConfig={url:'https://fake-project.supabase.co',key:'sb_publishable_for_testing_only'};"});
    if(path.startsWith('fake/')){
      const operation=path.slice(5),{email,redirectTo,user,owner,cursor,batch,limit,order,options}=route.request().postDataJSON();
      let result={data:null,error:null};
      if(operation==='email'){
        assert.ok(ids[email]);
        assert.equal(redirectTo,origin);
        result.data={user:{id:ids[email],email}};
      }
      if(operation==='pull'){
        assert.ok(user);
        assert.equal(owner,user);
        assert.equal(order,'id');
        assert.equal(limit,250);
        result.data=[...(rows.get(user)?.values()||[])].filter(row=>!cursor||row.id>cursor)
          .sort((a,b)=>a.id.localeCompare(b.id)).slice(0,1);
      }
      if(operation==='push'){
        assert.deepEqual(options,{onConflict:'owner_id,id',ignoreDuplicates:true});
        const accountRows=rows.get(user)||new Map();
        for(const row of batch){
          assert.equal(row.owner_id,user);
          assert.deepEqual(Object.keys(row.payload).sort(),
            ['id','cycleId','number','start','zone','goal','ms','spans','reached','end','complete','plan'].sort());
          if(!accountRows.has(row.id))accountRows.set(row.id,row);
          uploads++;
        }
        rows.set(user,accountRows);
        if(failAfterInsert){failAfterInsert=false;result.error={message:'Response lost after commit'};}
      }
      return route.fulfill({json:result});
    }
    const file=path||'index.html';
    const mime=file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
    return route.fulfill({contentType:mime,body:await readFile(new URL(file,root))});
  });
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  return page;
}
const openCloud=page=>page.locator('#syncLink').click();
const closeCloud=page=>page.getByRole('button',{name:'关闭云同步'}).click();
const status=page=>page.locator('#syncStatus');
const completed=page=>page.getByText('最近同步',{exact:false}).waitFor({state:'attached'});
const action=(page,name)=>page.locator('[data-action="'+name+'"]').click();
async function signIn(page,address){
  await openCloud(page);
  await page.locator('#syncEmail').fill(address);
  await page.getByRole('button',{name:'发送登录链接'}).click();
  await page.locator('#syncSentForm').waitFor();
  await page.getByText('登录链接已发往 '+address,{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.__lastOtp.redirectTo),origin);
  assert.equal(await page.locator('#syncCode').count(),0);
  await page.evaluate(()=>window.__fakeClickLoginLink());
  await page.locator('#syncAccount').waitFor();
  await completed(page);
}

try{
  const desktop=await newDevice();
  await desktop.goto(origin+'blank');
  await desktop.evaluate(record=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('huidesk-web-v1',1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      db.createObjectStore('session');
      db.createObjectStore('records',{keyPath:'id'}).put(record);
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{request.result.close();resolve();};
  }),legacy);
  await desktop.goto(origin);
  await desktop.getByText('1:00',{exact:true}).waitFor();
  await signIn(desktop,'a@example.test');
  assert.equal(uploads,0,'Existing records wait for the import button');
  await desktop.getByRole('button',{name:'合并本机 1 条记录'}).click();
  await desktop.waitForFunction(()=>document.querySelector('#syncImport').hidden);
  await completed(desktop);
  assert.equal(uploads,1);
  await closeCloud(desktop);
  await desktop.getByText('1:00',{exact:true}).waitFor();

  const phone=await newDevice();
  await phone.goto(origin);
  await signIn(phone,'a@example.test');
  await closeCloud(phone);
  await phone.getByText('1:00',{exact:true}).waitFor();
  await desktop.bringToFront();
  await desktop.context().setOffline(true);
  await action(desktop,'setup');
  await action(desktop,'begin');
  await desktop.locator('body[data-page=focus]').waitFor();
  await desktop.waitForFunction(()=>document.querySelector('#clock')?.textContent!=='35:00');
  await desktop.locator('#showFocusControls').click();
  await action(desktop,'exit');
  await action(desktop,'confirmExit');
  await desktop.locator('body[data-page=summary]').waitFor();
  assert.equal(uploads,1);
  await action(desktop,'home');
  await openCloud(desktop);
  await desktop.getByText('当前离线',{exact:false}).waitFor();
  failAfterInsert=true;
  await desktop.context().setOffline(false);
  await desktop.getByText('同步未完成',{exact:false}).waitFor();
  assert.equal(uploads,2);
  await desktop.getByRole('button',{name:'立即同步'}).click();
  await completed(desktop);
  assert.equal(uploads,2);

  await phone.bringToFront();
  await openCloud(phone);
  await phone.getByRole('button',{name:'立即同步'}).click();
  await completed(phone);
  await closeCloud(phone);
  await action(phone,'history');
  await phone.getByText(/开始 2 \/ 达标 1 \/ 完成 1/).waitFor();

  await openCloud(phone);
  await phone.getByRole('button',{name:'退出此设备'}).click();
  await phone.locator('#syncEmail').waitFor();
  await closeCloud(phone);
  await signIn(phone,'b@example.test');
  await closeCloud(phone);
  await phone.getByText('还没有学习记录。').waitFor();
  assert.equal(rows.get(ids['b@example.test']),undefined);
  assert.deepEqual(errors,[]);

  // Supabase may clear history.state while consuming a login callback.
  // Reloading in the same tab should still keep this tab's write ownership.
  await phone.evaluate(()=>history.replaceState(null,'',location.href));
  await phone.reload();
  await phone.locator('#syncLink').waitFor({state:'visible'});
  assert.equal(await phone.getByText('此标签只读。要在这里操作，请先接管。',{exact:true}).count(),0);

  const expired=await newDevice();
  await expired.goto(origin+'#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expired.locator('#syncPanel').waitFor({state:'visible'});
  await expired.getByText('登录链接已失效或已被使用，请重新发送。',{exact:true}).waitFor();
  assert.equal(await expired.evaluate(()=>location.hash),'');
  await expired.context().close();

  console.log('旧版记录升级、手动合并、双端汇总、断网补传、重试去重、账号隔离通过（模拟云端）。');
}finally{
  await browser.close();
}
