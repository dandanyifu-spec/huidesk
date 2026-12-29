import {syncConfig} from './sync-config.mjs';
import {createCloudSync,mergeFocusHistory} from './cloud-sync.mjs';
import {claimLocalRecords} from './store.mjs';

const sdkURL='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';

function loadSupabaseSDK() {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const timeout=setTimeout(()=>fail(),15000);
    function fail(){
      clearTimeout(timeout);
      script.remove();
      reject(new Error('Supabase SDK unavailable'));
    }
    script.src=sdkURL;
    script.crossOrigin='anonymous';
    script.onload=()=>{
      clearTimeout(timeout);
      if(window.supabase?.createClient)resolve(window.supabase.createClient);
      else fail();
    };
    script.onerror=fail;
    document.head.append(script);
  });
}

export function createSyncPanel({onRefresh,getLocalRecords}) {
  const trigger=document.querySelector('#syncLink'),dialog=document.querySelector('#syncPanel');
  const emailForm=document.querySelector('#syncEmailForm'),codeForm=document.querySelector('#syncCodeForm');
  const email=document.querySelector('#syncEmail'),code=document.querySelector('#syncCode');
  const accountPanel=document.querySelector('#syncAccount'),importButton=document.querySelector('#syncImport');
  const statusLine=document.querySelector('#syncStatus'),retry=document.querySelector('#syncReconnect');
  const syncNow=document.querySelector('#syncNow'),logout=document.querySelector('#syncLogout');
  const localPreview=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
  const allowed=!!syncConfig&&(location.protocol==='https:'||localPreview);
  let database,client,sync,account=null,sentTo='',loading=false,busy=false,failed=false;
  let hint='',syncStatus='idle',lastSync=null,cloudRecords=[],pageAllowsSync=false;

  function paint() {
    const ready=!!client&&!loading&&!failed;
    const labels={
      idle:'准备同步…',
      syncing:'正在同步学习记录…',
      offline:'当前离线，联网后会自动补传。',
      error:'同步未完成。记录仍保存在本机，可以重试。'
    };
    const last=lastSync&&new Date(lastSync).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    const status=loading?'正在连接云同步…':failed?'暂时连不上云同步，请重试。':
      !account?'用邮箱验证码登录。':last&&syncStatus==='success'?'最近同步 '+last:labels[syncStatus];
    const next=hint||status;
    if(statusLine.textContent!==next)statusLine.textContent=next;
    emailForm.hidden=!ready||!!account||!!sentTo;
    codeForm.hidden=!ready||!!account||!sentTo;
    accountPanel.hidden=!ready||!account;
    retry.hidden=!failed;
    document.querySelector('#syncCodeHint').textContent=sentTo?'验证码已发往 '+sentTo:'';
    document.querySelector('#syncIdentity').textContent=account?.email||'已登录';
    const localCount=account?getLocalRecords().filter(record=>!record.syncOwner).length:0;
    importButton.hidden=!localCount;
    importButton.textContent=localCount?'合并本机 '+localCount+' 条记录':'合并本机记录';
    for(const control of dialog.querySelectorAll('form button,#syncImport,#syncLogout,#syncReconnect')){
      control.disabled=busy;
    }
    syncNow.disabled=busy||syncStatus==='syncing';
  }

  function readSession(session) {
    const next=session?.user?.id?session.user:null;
    if(account?.id!==next?.id){
      hint='';
      cloudRecords=[];
      lastSync=null;
      syncStatus='idle';
    }
    account=next;
    if(next){
      sentTo='';
      code.value='';
    }
    void sync.setOwner(next?.id||null);
    paint();
  }

  function validPublicConfig() {
    return /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(syncConfig.url)&&
      /^sb_publishable_[a-zA-Z0-9_-]+$/.test(syncConfig.key);
  }

  async function connect() {
    if(!allowed||loading||client)return;
    loading=true;
    failed=false;
    paint();
    try{
      if(!validPublicConfig())throw new Error('Invalid Supabase public configuration');
      const createClient=await loadSupabaseSDK();
      client=createClient(syncConfig.url,syncConfig.key);
      sync=createCloudSync(database,client,state=>{
        if(state.records!==cloudRecords){
          cloudRecords=state.records;
          onRefresh();
        }
        syncStatus=state.status;
        lastSync=state.lastSync;
        paint();
      });
      client.auth.onAuthStateChange((_event,session)=>{
        // Keep database requests outside the Auth client's session lock.
        setTimeout(()=>readSession(session),0);
      });
    }catch{
      client=null;
      failed=true;
    }finally{
      loading=false;
      paint();
    }
  }

  async function doAccountAction(action,onFailure) {
    if(busy||!client)return;
    busy=true;
    hint='';
    paint();
    try{
      await action();
    }catch{
      hint=onFailure;
    }finally{
      busy=false;
      paint();
    }
  }

  trigger.onclick=()=>{
    paint();
    dialog.showModal();
    void connect();
  };
  dialog.querySelector('.close-panel').onclick=()=>dialog.close();
  retry.onclick=()=>void connect();
  emailForm.onsubmit=event=>{
    event.preventDefault();
    const address=email.value.trim();
    void doAccountAction(async()=>{
      const {error}=await client.auth.signInWithOtp({email:address});
      if(error)throw error;
      sentTo=address;
      paint();
      code.focus();
    },'验证码发送失败，请确认邮箱地址并稍后重试。');
  };
  codeForm.onsubmit=event=>{
    event.preventDefault();
    void doAccountAction(async()=>{
      const {data,error}=await client.auth.verifyOtp({email:sentTo,token:code.value.trim(),type:'email'});
      if(error||!data.session)throw error||new Error('Missing session');
      readSession(data.session);
      syncNow.focus();
    },'验证失败，请检查验证码是否正确或已过期。');
  };
  document.querySelector('#syncChangeEmail').onclick=()=>{
    sentTo='';
    hint='';
    code.value='';
    paint();
    email.focus();
  };
  importButton.onclick=()=>void doAccountAction(async()=>{
    if(!account)return;
    await claimLocalRecords(database,account.id);
    await onRefresh();
    sync.requestSync();
  },'合并未完成，原来的记录仍保存在本机。');
  logout.onclick=()=>void doAccountAction(async()=>{
    const {error}=await client.auth.signOut({scope:'local'});
    if(error)throw error;
    readSession(null);
    paint();
    email.focus();
  },'退出未完成，请稍后重试。');
  syncNow.onclick=()=>{
    hint='';
    sync?.requestSync();
  };

  function refreshLocation(page) {
    const wasVisible=pageAllowsSync;
    pageAllowsSync=['home','history'].includes(page);
    trigger.hidden=!allowed||!pageAllowsSync;
    if(pageAllowsSync&&!wasVisible)sync?.requestSync();
    if(dialog.open)paint();
  }
  function initialize(db) {
    database=db;
    if(!allowed)return;
    window.addEventListener('online',()=>{
      if(!client)void connect();
      sync?.requestSync();
    });
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)sync?.requestSync();
    });
    setInterval(()=>{
      if(!document.hidden&&pageAllowsSync)sync?.requestSync();
    },60000);
    void connect();
  }
  return {
    initialize,refreshLocation,
    refresh:()=>sync?.requestSync(),
    get owner(){return account?.id||null;},
    history:local=>mergeFocusHistory(local,cloudRecords,account?.id)
  };
}
