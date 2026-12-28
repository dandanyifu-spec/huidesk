export class Conflict extends Error {}
export function openStore() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('huidesk-web-v1',1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('session');
      req.result.createObjectStore('records',{keyPath:'id'});
    };
    req.onsuccess=()=>resolve(req.result);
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
