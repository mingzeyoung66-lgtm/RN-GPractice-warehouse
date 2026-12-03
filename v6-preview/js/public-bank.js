/* Only public practice data is loaded here. Protected banks use NCLEXDataLoader. */
globalThis.PublicBank = (() => {
  let catalogPromise;
  const requests = new Map();
  async function catalog() {
    if (!catalogPromise) catalogPromise = fetch('bank/catalog.json', {cache:'no-cache'})
      .then(response => { if (!response.ok) throw Error('题库目录读取失败'); return response.json(); })
      .then(data => {
        const byId = new Map(data.items.map(q => [q.id, q]));
        if (byId.size !== data.items.length) throw Error('题目编号重复');
        return {...data, byId};
      }).catch(error => {catalogPromise = null; throw error;});
    return catalogPromise;
  }
  async function item(id) {
    const index = await catalog(), meta = index.byId.get(id);
    if (!meta) throw Error('题目已不在当前版本');
    const file = index.files[meta.file];
    if (!requests.has(file.sha256)) {
      requests.set(file.sha256, (async () => {
        const res = await fetch('bank/' + file.path + '?v=' + file.sha256);
        if (!res.ok) throw Error('题库分块未能下载，请重试');
        const bytes = await res.arrayBuffer();
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('');
        if (hash !== file.sha256) throw Error('题库正在更新，请刷新页面');
        return new Map(JSON.parse(new TextDecoder().decode(bytes)).map(q => [q.id,q]));
      })().catch(error => {requests.delete(file.sha256); throw error;}));
    }
    const question = (await requests.get(file.sha256)).get(id);
    if (!question) throw Error('题库目录和分块不匹配');
    return question;
  }
  return {catalog, item};
})();
