/* IndexedDB durable outbox; cloud cursor and downloaded events committed atomically. */
(function(root){'use strict';let dbPromise;function db(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open('nclex-v5',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('events',{keyPath:['uid','id']}).createIndex('uid','uid');d.createObjectStore('meta',{keyPath:'uid'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}))}function req(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}function done(t){return new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||Error('本地保存失败'))})}async function list(uid){const d=await db();return req(d.transaction('events').objectStore('events').index('uid').getAll(uid))}async function add(uid,e,local=false){const d=await db(),t=d.transaction('events','readwrite'),p=done(t);t.objectStore('events').put({...e,uid,pending:!local});await p}async function cursor(uid){const d=await db();return (await req(d.transaction('meta').objectStore('meta').get(uid)))?.cursor||0}async function apply(uid,rows,last){const d=await db(),t=d.transaction(['events','meta'],'readwrite'),p=done(t),s=t.objectStore('events');for(const e of rows)s.put({...e,uid,pending:false});t.objectStore('meta').put({uid,cursor:last});await p}async function ack(uid,rows){const d=await db(),t=d.transaction('events','readwrite'),p=done(t),s=t.objectStore('events');for(const e of rows)s.put({...e,uid,pending:false});await p}async function clear(uid){const d=await db(),t=d.transaction(['events','meta'],'readwrite'),p=done(t),s=t.objectStore('events'),r=s.index('uid').openKeyCursor(IDBKeyRange.only(uid));r.onsuccess=()=>{const c=r.result;if(c){s.delete(c.primaryKey);c.continue()}};t.objectStore('meta').delete(uid);await p}async function practiceBatch(uid, rows, snapshot) {
  const database=await db(), tx=database.transaction('events','readwrite'), completion=done(tx);
  const store=tx.objectStore('events');
  try {
    if(snapshot) {
      const old=await req(store.get([uid,snapshot.row.id]));
      if((old?.payload.revision||0)!==snapshot.expected) throw Error('另一窗口已更新本次练习，请刷新以继续。');
      store.put({...snapshot.row,uid,pending:false});
    }
    for(const row of rows) {
      if(!await req(store.get([uid,row.id]))) store.add({...row,uid,pending:false});
    }
    await completion;
  } catch(error) {
    try {tx.abort()} catch {}
    await completion.catch(()=>{});
    throw error;
  }
}
root.StudyStore={list,add,cursor,apply,ack,clear,practiceBatch}})(globalThis);
