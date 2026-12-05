const PrivateCache = (() => {
  let connection;
  function database() {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('nclex-private-study', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('session');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }
  async function transact(mode, operation) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('session', mode);
      let result, failure;
      const fail = error => { failure = error; tx.abort(); };
      operation(tx.objectStore('session'), value => { result = value; }, fail);
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('本地缓存操作失败。'));
    });
  }
  function lookup(store, id, found) {
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result || id === 'public-trial') { found(request.result, id); return; }
      const legacy = store.get('current');
      legacy.onsuccess = () => {
        const entry = legacy.result;
        if (entry && (!entry.recipient || entry.recipient === id)) found(entry, 'current');
        else found(undefined,id);
      };
    };
  }
  return {
    read: id => transact('readonly', (store, done) => lookup(store,id,done)),
    hasData: () => transact('readonly', (store, done) => {
      const request = store.count();
      request.onsuccess = () => done(Boolean(request.result));
    }),
    write: (id, expected, next) => transact('readwrite', (store, done, fail) => {
      lookup(store,id,(current, source) => {
        if (source === 'current' && !current.recipient && expected === undefined) {
          current = undefined; source = id;
        }
        if (current?.token !== expected) {
          fail(Error('本地缓存已在其他页面更新或清除。请锁定后重新解锁。'));
          return;
        }
        if (source === 'current') store.delete(source);
        store.put(next.envelope ? next : {...current, ...next},id);
      });
    }),
    clear: () => transact('readwrite', store => { store.clear(); })
  };
})();
