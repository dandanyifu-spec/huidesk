import {cacheCloudRecords,readCloudRecords,readStore} from './store.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const zones=new Map();
const timestamp=value=>Number.isFinite(value)&&Math.abs(value)<=8.64e15;
const duration=value=>Number.isFinite(value)&&value>=0;

function syncPayload(record) {
  const {id,cycleId,number,start,zone,goal,ms,spans,reached,end,complete,plan}=record;
  return {id,cycleId,number,start,zone,goal,ms,spans,reached,end,complete,plan};
}

function validSettledRecord(record) {
  if(!record || typeof record.id!=='string'||!uuid.test(record.id)||
     typeof record.cycleId!=='string'||!uuid.test(record.cycleId)||
     !Number.isSafeInteger(record.number)||record.number<1||
     !timestamp(record.start)||!timestamp(record.end)||!duration(record.goal)||
     !duration(record.ms)||!(record.reached===null||timestamp(record.reached))||
     typeof record.complete!=='boolean'||typeof record.zone!=='string'||
     !(record.plan===undefined||Number.isSafeInteger(record.plan)&&record.plan>=record.number)||
     !Array.isArray(record.spans))return false;
  if(!zones.has(record.zone)){
    try {
      new Intl.DateTimeFormat('en',{timeZone:record.zone});
      zones.set(record.zone,true);
    }catch{zones.set(record.zone,false);}
  }
  return zones.get(record.zone)&&record.spans.every(span=>span&&timestamp(span.start)&&
    timestamp(span.end)&&span.end>span.start&&duration(span.ms));
}

export function mergeFocusHistory(localRecords,cloudRecords,owner) {
  const rows=new Map(cloudRecords.map(record=>[record.id,record]));
  for(const record of localRecords){
    if(!record.syncOwner||record.syncOwner===owner)rows.set(record.id,record);
  }
  return [...rows.values()];
}

async function pullRecords(client,owner,signal) {
  const records=[];
  let cursor;
  for(;;){
    let request=client.from('focus_records').select('id,payload').eq('owner_id',owner)
      .order('id').limit(250).abortSignal(signal);
    if(cursor)request=request.gt('id',cursor);
    const {data,error}=await request;
    if(error)throw error;
    if(!data.length)return records;
    for(const row of data){
      if(row.payload?.id!==row.id||!validSettledRecord(row.payload))throw new Error('Unsupported focus record');
      records.push(syncPayload(row.payload));
    }
    cursor=data.at(-1).id;
  }
}

async function pushRecords(client,owner,records,signal) {
  for(let offset=0;offset<records.length;offset+=20){
    const rows=records.slice(offset,offset+20).map(record=>({owner_id:owner,id:record.id,payload:record}));
    const {error}=await client.from('focus_records')
      .upsert(rows,{onConflict:'owner_id,id',ignoreDuplicates:true}).abortSignal(signal);
    if(error)throw error;
  }
}

export function createCloudSync(db,client,onChange) {
  let owner=null,records=[],lastSync=null,status='idle',current=null;
  let needsSync=false;
  function notify(){
    onChange({owner,records,lastSync,status});
  }
  async function setOwner(next) {
    if(owner===next)return;
    current?.abort();
    owner=next;
    records=[];
    lastSync=null;
    status='idle';
    notify();
    if(!next)return;
    try {
      const cached=await readCloudRecords(db,next);
      if(owner===next&&!lastSync){
        records=cached;
        notify();
      }
    }catch{
      // A cache read can fail while the browser is closing. The named account can still pull.
    }
    if(owner===next)requestSync();
  }

  function requestSync() {
    if(!owner)return;
    if(current){needsSync=true;return;}
    if(!navigator.onLine){
      status='offline';
      notify();
      return;
    }
    const target=owner;
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),30000);
    current=abort;
    status='syncing';
    notify();
    void (async()=>{
      try {
        const local=await readStore(db,true);
        const remote=await pullRecords(client,target,abort.signal);
        const known=new Set(remote.map(record=>record.id));
        const missing=local.filter(record=>record.syncOwner===target&&!known.has(record.id));
        if(!missing.every(validSettledRecord))throw new Error('Unsupported local record');
        const uploads=missing.map(syncPayload);
        await pushRecords(client,target,uploads,abort.signal);
        if(owner!==target||abort.signal.aborted)return;
        const merged=[...remote,...uploads];
        // Finalized records are immutable. Avoid rewriting the same cache on each visit.
        if(uploads.length||records.length!==remote.length||records.some(record=>!known.has(record.id))){
          await cacheCloudRecords(db,target,merged);
          if(owner!==target)return;
          records=merged;
        }
        lastSync=Date.now();
        status='success';
      }catch{
        if(owner===target)status=navigator.onLine?'error':'offline';
      }finally{
        clearTimeout(timer);
        if(owner===target&&status==='syncing')status='error';
        current=null;
        notify();
        const again=needsSync;
        needsSync=false;
        if(again)requestSync();
      }
    })();
  }
  return {setOwner,requestSync};
}
