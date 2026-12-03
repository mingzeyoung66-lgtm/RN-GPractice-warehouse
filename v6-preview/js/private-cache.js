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
      const store = tx.objectStore('session');
      const request = store.get('current');
      let result, failure;
      request.onsuccess = () => {
        try { result = operation(store, request.result); }
        catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('本地缓存操作失败。'));
    });
  }
  return {
    read: () => transact('readonly', (_, current) => current),
    write: (expected, next) => transact('readwrite', (store, current) => {
      if (current?.token !== expected) throw Error('本地缓存已在其他页面更新或清除。请锁定后重新解锁。');
      if (next.envelope) store.put(next, 'current');
      else store.put({...current, ...next}, 'current');
    }),
    clear: () => transact('readwrite', store => { store.delete('current'); })
  };
})();
