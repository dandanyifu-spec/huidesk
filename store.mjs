export class Conflict extends Error {}
export function openStore() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('huidesk-web-v1',2);
    req.onupgradeneeded=event=>{
      if(event.oldVersion<1){
        req.result.createObjectStore('session');
        req.result.createObjectStore('records',{keyPath:'id'});
      }
      const cache=req.result.createObjectStore('cloudRecords',{keyPath:['owner','record.id']});
      cache.createIndex('owner','owner');
    };
    req.onsuccess=()=>{
      req.result.onversionchange=()=>req.result.close();
      resolve(req.result);
    };
    req.onblocked=()=>reject(new Error('请关闭仍打开回桌旧版的其他标签页，再刷新。'));
    req.onerror=()=>reject(req.error);
  });
}
export function readStore(db,records=false) {
  return new Promise((resolve,reject)=>{
    const store=db.transaction(records?'records':'session').objectStore(records?'records':'session');
    const q=records?store.getAll():store.get('active');
    q.onsuccess=()=>resolve(q.result??null); q.onerror=()=>reject(q.error);
  });
}

export function claimLocalRecords(db,owner) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readwrite');
    const req=tx.objectStore('records').openCursor();
    let count=0;
    tx.oncomplete=()=>resolve(count);
    tx.onabort=()=>reject(tx.error);
    req.onsuccess=()=>{
      const cursor=req.result;
      if(!cursor)return;
      const record=cursor.value;
      if(!record.syncOwner){
        cursor.update({...record,syncOwner:owner});
        count++;
      }
      cursor.continue();
    };
  });
}

export function readCloudRecords(db,owner) {
  return new Promise((resolve,reject)=>{
    const req=db.transaction('cloudRecords').objectStore('cloudRecords').index('owner').getAll(owner);
    req.onsuccess=()=>resolve(req.result.map(row=>row.record));
    req.onerror=()=>reject(req.error);
  });
}

export function cacheCloudRecords(db,owner,records) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('cloudRecords','readwrite');
    const store=tx.objectStore('cloudRecords');
    const req=store.index('owner').openKeyCursor(IDBKeyRange.only(owner));
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
    req.onsuccess=()=>{
      const cursor=req.result;
      if(cursor){
        store.delete(cursor.primaryKey);
        cursor.continue();
      }else{
        for(const record of records)store.put({owner,record});
      }
    };
  });
}
export function commit(db,id,expected,state,record,take=false) {
  const write=()=>new Promise((resolve,reject)=>{
    const tx=db.transaction(['session','records'],'readwrite');
    const store=tx.objectStore('session'), q=store.get('active');
    let saved, error;
    tx.oncomplete=()=>resolve(saved);
    tx.onabort=()=>reject(error||tx.error||new Error('事务未提交'));
    q.onsuccess=()=>{
      const current=q.result;
      if(current?.rev!==expected?.rev || current?.epoch!==expected?.epoch ||
         current?.writer!==expected?.writer || (current && current.writer!==id && !take)) {
        error=new Conflict('写入权限或进度已更新'); tx.abort(); return;
      }
      saved={...state,writer:id,epoch:(current?.epoch??0)+Number(take||!current),rev:(current?.rev??0)+1};
      if(record) {
        if(!current?.round || current.round.id!==record.id || (record.complete && record.ms<record.goal)) {
          error=new Conflict('轮次已变更'); tx.abort(); return;
        }
        tx.objectStore('records').add(record);
      }
      store.put(saved,'active');
    };
  });
  return navigator.locks ? navigator.locks.request('huidesk-write',write) : write();
}
