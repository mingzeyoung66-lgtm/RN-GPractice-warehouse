/* The public bank always belongs to this device's demo learner. */
globalThis.PracticeRecords = (() => {
  const uid = 'demo-local-v5';
  const uidKey = 'public-practice-migration/1';
  const db = globalThis.StudyStore, model = globalThis.StudyModel;
  function event(kind,payload,at=model.iso(),id=model.uuid()){return {id,kind,payload,at};}
  function legacyJSON(key) {
    const text=localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  }
  async function migrate() {
    if(localStorage.getItem(uidKey)) return;
    const memory=legacyJSON('ngn-v54-memory')||{};
    const baseline='2000-01-01T00:00:00.000Z', rows=[];
    (memory.attempts||[]).forEach((a,i)=>{
      const id=String(a.id||('ngn-legacy-'+i));
      rows.push(event('answer',{...a,run:'legacy-'+id,version:1},a.at,id));
    });
    for(const [q,value] of Object.entries(memory.bookmarks||{})) rows.push(event('bookmark',{q,value},baseline,'legacy-bookmark:'+q));
    for(const [q,text] of Object.entries(memory.notes||{})) rows.push(event('note',{q,text},baseline,'legacy-note:'+q));
    const old=legacyJSON('ngn-v52-session');
    if(old && Array.isArray(old.ids)) {
      old.run='v57-'+(old.started||'session'); old.revision=1;
      rows.push(event('practiceState',old,baseline,'practice:'+old.run));
    }
    await db.practiceBatch(uid,rows);
    if(old?.run && !localStorage.getItem('practice-last-run')) localStorage.setItem('practice-last-run',old.run);
    localStorage.setItem(uidKey,'1');
  }
  async function load() {
    await migrate();
    const events=await db.list(uid);
    return {derived:model.derive(events),events};
  }
  async function save(state,events=[]) {
    const next={...state,revision:(state.revision||0)+1};
    await db.practiceBatch(uid,events,{expected:state.revision||0,row:event('practiceState',next,model.iso(),'practice:'+state.run)});
    state.revision=next.revision;
    sessionStorage.setItem('practice-run',state.run);
    localStorage.setItem('practice-last-run',state.run);
  }
  async function record(kind,payload){await db.add(uid,event(kind,payload),true);}
  return {load, save, record, event, uid, migrate};
})();
