/* Public practice runs use IndexedDB snapshots. Answers and the new cursor commit together. */
(() => {
  'use strict';
  const root = document.getElementById('app');
  function syncTheme() {
    document.documentElement.dataset.theme = localStorage.getItem('nclex-theme') === 'dark' ? 'dark' : 'light';
  }
  syncTheme();
  window.addEventListener('storage', event => {
    if (event.key === 'nclex-theme') syncTheme();
  });
  const params = new URLSearchParams(location.search);
  const initialFormat = ({traditional:'Traditional', ngn:'NGN'})[params.get('format')] || 'all';
  const route = location.pathname + '?' + params.toString();
  const screenKey = 'public-practice-screen:' + route;
  const records = PracticeRecords, model = StudyModel, view = PracticeView, e = view.e;
  let catalog, derived, events, state, current, target, drag, touch;
  let resultPage = 0, busy = Promise.resolve();
  const caseItems = new Map();
  const scopeIds = ids => ids.map(id => catalog.byId.get(id)).filter(Boolean);
  const isDrag = q => q.type === 'Bow-tie' || q.type.startsWith('Drag-and-drop');
  const completed = s => s.done || s.pos >= s.ids.length;
  function latestRun() {
    const active = sessionStorage.getItem('practice-run') || localStorage.getItem('practice-last-run');
    return events.find(evt => evt.kind === 'practiceState' && evt.payload.run === active)?.payload;
  }
  async function refreshData() {
    ({derived,events} = await records.load());
  }
  function run(task) {
    busy = busy.then(task).catch(error => {
      current = null;
      root.innerHTML = '<section class="panel"><h2>练习未能继续</h2><p>'+e(error.message)+'</p><button id="retry">重新读取已保存的进度</button></section>';
      root.querySelector('#retry').onclick = () => location.reload();
    });
    return busy;
  }
  const clock=PracticeClock;
  function clocks() {
    return '<div class="session-clock" aria-live="off"><span>单题用时 <time id="itemClock"></time></span> <span>累计用时 <time id="totalClock"></time></span></div>';
  }
  function updateClocks() {
    const t=clock.sample();
    for(const [id,value] of [['itemClock',t.item],['totalClock',t.total]]) {
      const node=document.getElementById(id);
      if(node) node.textContent=clock.display(value);
    }
  }
  setInterval(updateClocks,250);
  setInterval(()=>{if(current&&!state?.paused&&!document.hidden)clock.checkpoint();},5000);
  document.addEventListener('visibilitychange',()=>{
    if(!current||!state||completed(state))return;
    if(document.hidden)clock.stop(); else clock.open(state);
    updateClocks();
  });
  window.addEventListener('pagehide',()=>clock.stop());
  window.addEventListener('pageshow',()=>{if(current&&state&&!completed(state))clock.open(state);});
  async function resume() {
    state=latestRun();
    if(!state)return;
    if(state.paused)await save({...state,paused:false});
    sessionStorage.setItem(screenKey,'run');
    await render();scrollTop();
  }
  async function pause(exit=false) {
    clock.stop();
    await save({...state,clock:clock.sample(),paused:true});
    if(exit){
      sessionStorage.setItem(screenKey,'menu');
      if(parent!==window)parent.postMessage({type:'ngn-exit-home'},location.origin);
      else {sessionStorage.setItem('workspace-public-page','home');location.assign('index.html');}
      return;
    }
    await render();scrollTop();
  }
  async function save(next, additions = []) {
    if(current && state && next.run===state.run && next.pos===state.pos && !next.done && next.clock===state.clock) next.clock=clock.sample();
    await records.save(next, additions);
    state = next;
    // A stable state row is overwritten in the event store. Replace its local mirror too.
    const id = 'practice:'+next.run;
    const snapshot = {id,kind:'practiceState',payload:next,at:model.iso()};
    const index = events.findIndex(evt => evt.id===id);
    if(index<0) events.push(snapshot);
    else events[index] = snapshot;
    if(additions.length) {
      events.push(...additions);
      derived = model.derive(events);
    }
    sessionStorage.setItem(screenKey,'run');
  }
  async function saveNote(id,text) {
    const value=String(text).slice(0,8000);
    await records.record('note',{q:id,text:value});
    await refreshData();
  }
  async function toggleBookmark(id) {
    const value=!derived.bookmarks.get(id);
    await records.record('bookmark',{q:id,value});
    await refreshData();
    return value;
  }
  function units(ids) {
    const result = new Set();
    for(const q of scopeIds(ids)) {
      const group = caseItems.get(q.case || q.caseId);
      for(const member of group || [q]) result.add(member.id);
    }
    return [...result];
  }
  function adaptiveUnit(pool, used, history, remaining) {
    if(remaining<=0) return [];
    const eligible = scopeIds(pool).filter(q => !q.case && !q.caseId || remaining>=6);
    return model.adaptiveNext(eligible,history,used,catalog.items).map(q=>q.id);
  }
  async function start({ids,mode='tutor',adaptive=false,format=initialFormat,limit=150}) {
    const pool=units(ids || catalog.items.filter(q=>format==='all'||q.format===format).map(q=>q.id));
    const cap=Math.min(pool.length,Math.max(1,Math.floor(Number(limit)||150)));
    const initial=adaptive?adaptiveUnit(pool,[],derived,cap):pool;
    if(!initial.length) {
      const alert=document.createElement('p');
      alert.setAttribute('role','alert');
      alert.textContent=adaptive?'此范围内没有未练习的新题或完整病例。':'此范围暂无可练习的题目。';
      root.prepend(alert);
      return;
    }
    const now=Date.now();
    const snapshot={run:model.uuid(),revision:0,mode:adaptive?'exam':mode,format,adaptive,ids:initial,pos:0,answers:[],results:[],submitted:false,started:now,enteredAt:now,limit:cap};
    if(adaptive) snapshot.pool=pool;
    await save(snapshot);
    resultPage=0;
    await render();
    scrollTop();
  }
  function scrollTop() {
    window.scrollTo(0,0);
    if(window.parent!==window) parent.postMessage({type:'ngn-scroll-top'},location.origin);
  }
  async function menu() {
    state=null; current=null; target=null;
    sessionStorage.setItem(screenKey,'menu');
    await refreshData();
    const previous=latestRun();
    const resumable=!!previous && !completed(previous);
    if(resumable && previous.mode==='exam') {
      root.innerHTML='<section class="panel"><h2>考试已暂停</h2><p>当前练习进度已保存。交卷后可以查看解析。</p><div class="actions"><button id="resumeExam" class="primary">继续考试</button><button id="endExam">交卷并结束</button></div></section>';
      root.querySelector('#resumeExam').onclick=()=>run(resume);
      root.querySelector('#endExam').onclick=()=>run(async()=>{
        if(!confirm('现在交卷并结束本轮考试？'))return;
        await save({...latestRun(),done:true});await renderResults();scrollTop();
      });
      return;
    }
    const options={root,catalog,bank:catalog.items,derived,events,reviewOnly:params.get('embedded')==='1'&&['review','wrong','saved'].includes(params.get('view')),format:initialFormat,initialFormat,
      initialView:params.get('view') || '',resumable,hasResume:resumable,saveNote,toggleBookmark,
      getQuestion:id=>PublicBank.item(id),
      start:opts=>run(()=>start(opts)),
      resume:()=>run(resume),
      refresh:()=>run(menu)};
    await PracticeMenu.render(options);
  }
  async function showFeedback(entries) {
    const index=new Map(derived.attempts.map(a=>[a.eventId,a]));
    return (await Promise.all(entries.map(async entry=>{
      const q=await PublicBank.item(entry.id);
      return view.feedback(q,entry,index.get(entry.attemptId));
    }))).join('');
  }
  async function renderResults() {
    current=null;
    const results=state.results;
    const earned=results.reduce((n,r)=>n+r.earned,0), max=results.reduce((n,r)=>n+r.max,0);
    const pages=Math.max(1,Math.ceil(results.length/10));
    resultPage=Math.min(resultPage,pages-1);
    const shown=results.slice(resultPage*10,(resultPage+1)*10);
    root.innerHTML='<section class="panel"><h2>练习结束</h2><p>已作答 '+results.length+' 题 · 得分 '+earned+' / '+max+'</p><button id="menu">返回练习菜单</button></section>'+
      (results.length?'<h2>作答与解析</h2>':'')+await showFeedback(shown)+
      (pages>1?'<div class="actions"><button data-page="-1" '+(resultPage===0?'disabled':'')+'>上一页</button><span>'+(resultPage+1)+' / '+pages+'</span><button data-page="1" '+(resultPage===pages-1?'disabled':'')+'>下一页</button></div>':'');
  }
  async function render() {
    if(!state) return menu();
    if(completed(state)) return renderResults();
    if(state.paused){
      current=null;
      clock.open(state);clock.stop();
      root.innerHTML='<section class="panel paused-screen"><h2>练习已暂停</h2>'+clocks()+'<div class="actions"><button id="resumeClock" class="primary">继续答题</button><button id="exitPractice">退出答题</button></div></section>';
      updateClocks();return;
    }
    current=await PublicBank.item(state.ids[state.pos]);
    target=null;
    await renderQuestion();
  }
  async function renderQuestion() {
    const q=current, exam=state.mode==='exam';
    const group=caseItems.get(q.case||q.caseId)||[];
    // Only request records disclosed by the current or preceding stages.
    const prior=await Promise.all(group.filter(m=>m.step<q.step).map(m=>PublicBank.item(m.id)));
    const unique=new Set(), clinical=[];
    for(const stage of [...prior,q]) {
      const fresh=stage.records.filter(record=>{
        const key=JSON.stringify(record); if(unique.has(key))return false;
        unique.add(key); return true;
      });
      if(fresh.length) clinical.push((stage===q?'':'<small>第 '+e(stage.step)+' 阶段</small>')+view.records({records:fresh}));
    }
    const tutorInfo=exam?'':'<span>基础难度 '+q.difficulty+' / 10 · 个人难度 '+model.personalDifficulty(q,model.skillProfile(catalog.items,derived)).personal.toFixed(1)+' / 10</span>';
    const caseName=q.case || q.caseId;
    const hint=caseName?(caseLabel[caseName]||caseName)+' · 第 '+q.step+' / 6 阶段':'独立练习';
    const extras=state.submitted && !exam ? await showFeedback([state.results.at(-1)]) : '';
    const chart=clinical.length?'<section class="panel record"><h2>患者记录</h2>'+clinical.join('')+'</section>':'';
    const ordinary=q.format==='Traditional';
    root.innerHTML='<section class="panel session-bar"><div class="actions"><b>'+ (exam?'考试模式':'教学模式') +'</b><strong>第 '+(state.pos+1)+' 题'+(state.adaptive?' · 自适应训练':' / '+state.ids.length)+'</strong><span>'+e(kindLabel[q.type]||q.type)+'</span>'+tutorInfo+'</div><small>'+e(hint)+'</small>'+clocks()+'<div class="tool-actions"><button id="bookmark" aria-pressed="'+!!derived.bookmarks.get(q.id)+'">'+(derived.bookmarks.get(q.id)?'已收藏':'收藏')+'</button><button id="pause">暂停</button></div></section>'+
      '<div class="split '+(q.type==='Bow-tie'?'bow-layout':'') +(ordinary?' reading-layout':clinical.length?'':' no-records')+'">'+(ordinary?'':chart)+
      '<section class="panel answer-sheet"><h2 lang="en">'+e(q.stem)+'</h2>'+(ordinary?chart:'')+
      (isDrag(q)?'<p>将选项拖到对应位置，或先点位置再点选项。</p>':'')+
      '<div id="responses">'+view.controls(q,state.answers,state.submitted,target)+'</div><p id="notice" role="alert"></p></section></div><div class="panel actions practice-actions">'+
      '<button id="next" class="primary">'+(state.submitted?'下一题':'提交答案')+'</button>'+
      '<button id="exitPractice">退出答题</button><button id="finish">交卷</button></div>'+extras;
    if(state.submitted && !exam) {
      for(const el of root.querySelectorAll('#responses [data-i][data-j]')){
        const i=Number(el.dataset.i),j=Number(el.dataset.j);
        const key=q.parts[i].keys.includes(j), picked=state.answers[i]?.includes(j);
        if(!key&&!picked)continue;
        const mark=el.closest('td, label.choice')||el;
        mark.classList.add(key?'answer-correct':'answer-wrong');
        mark.title=key?(picked?'选对':'正确答案 · 漏选'):'误选';
      }
    }
    clock.open(state);updateClocks();
  }
  function replaceControls() {
    root.querySelector('#responses').innerHTML=view.controls(current,state.answers,state.submitted,target);
  }
  function notice(message) {
    const p=root.querySelector('#notice'); if(p)p.textContent=message;
  }
  async function choose(i,j,slot=null) {
    if(!current||state.submitted) return;
    const part=current.parts[i];
    if(!part || !Number.isInteger(j) || j<0 || j>=part.options.length) return;
    const answers=state.answers.map(a=>Array.isArray(a)?a.slice():[]);
    const picks=answers[i]||[], old=picks.indexOf(j);
    if(isDrag(current)) {
      if(slot===null && target && target[0]===i) slot=target[1];
      if(slot!==null) {
        if(slot<0 || slot>=part.n)return;
        if(old!==-1 && old!==slot) {
          notice('该选项已放入另一个位置，请先移除。');return;
        }
        picks[slot]=j;
      } else if(old!==-1) {
        picks[old]=null;
      } else {
        const open=Array.from({length:part.n},(_,k)=>k).find(k=>!Number.isInteger(picks[k]));
        if(open===undefined){notice('请先点选要替换的位置。');return;}
        picks[open]=j;
      }
    } else if(part.n===1) {
      picks.splice(0,picks.length,j);
    } else if(old!==-1) picks.splice(old,1);
    else {
      if(part.n!=null && picks.length>=part.n){notice('已达到指定数量，请先取消一个选项。');return;}
      picks.push(j);
    }
    answers[i]=picks;
    await save({...state,answers});target=null;notice('');replaceControls();
  }
  async function advance(after,history) {
    const next={...after,pos:after.pos+1,answers:[],submitted:false,clock:{item:0,total:clock.sample().total},enteredAt:Date.now()};
    if(after.adaptive && next.pos===after.ids.length && next.pos<after.limit) {
      const pool=after.pool || catalog.items.filter(q=>after.format==='all'||!after.format||q.format===after.format).map(q=>q.id);
      next.ids=after.ids.concat(adaptiveUnit(pool,after.ids,history,after.limit-after.ids.length));
    }
    next.done=next.pos>=next.ids.length;
    return next;
  }
  async function submit() {
    if(state.submitted) {
      clock.stop();
      await save(await advance(state,derived));
    } else {
      const q=current;
      if(!PracticeScore.valid(q,state.answers)){notice('请完成所有必选项后再提交。');return;}
      clock.stop();
      const elapsed=clock.sample();
      const grade=PracticeScore.score(q,state.answers), at=model.iso(), attemptId=model.uuid();
      const result={id:q.id,attemptId,answers:structuredClone(state.answers),earned:grade.earned,max:grade.max};
      const data={run:state.run,q:q.id,version:q.version||1,correct:grade.earned===grade.max,score:grade.earned,max:grade.max,
        selected:result.answers,seconds:Math.round(elapsed.item/1000),mode:state.mode,adaptive:!!state.adaptive,difficulty:q.difficulty};
      const event=records.event('answer',data,at,attemptId);
      let next={...state,clock:elapsed,results:state.results.concat(result)};
      const showNow=state.mode==='tutor';
      if(showNow) next.submitted=true;
      else next=await advance(next,state.adaptive?model.derive(events.concat(event)):derived);
      await save(next,[event]);
    }
    await render();scrollTop();
  }
  function actionFor(button) {
    const d=button.dataset;
    if(button.id==='menu')return menu;
    if(d.page)return async()=>{resultPage+=Number(d.page);await renderResults();scrollTop();};
    if(button.id==='resumeClock')return resume;
    if(button.id==='exitPractice')return ()=>pause(true);
    if(!current||!state)return null;
    if(button.id==='next')return submit;
    if(button.id==='pause')return ()=>pause();
    if(button.id==='finish')return async()=>{
      if(!confirm('结束本轮练习并查看已作答题目的解析？'))return;
      clock.stop();await save({...state,clock:clock.sample(),done:true});await renderResults();scrollTop();
    };
    if(button.id==='bookmark')return async()=>{const on=await toggleBookmark(current.id);button.textContent=on?'已收藏':'收藏';button.setAttribute('aria-pressed',String(on));};
    if(state.submitted)return null;
    if(d.remove!==undefined)return async()=>{
      const answers=structuredClone(state.answers);answers[Number(d.remove)][Number(d.slot)]=null;
      await save({...state,answers});target=null;replaceControls();
    };
    if(d.drop!==undefined)return ()=>{target=[Number(d.drop),Number(d.slot)];replaceControls();};
    if(d.i!==undefined)return ()=>choose(Number(d.i),Number(d.j));
    return null;
  }
  // Serialize taps and saves. A queued click from an earlier question may not act on a later one.
  root.addEventListener('click',ev=>{
    const el=ev.target.closest('button,input[data-i]');
    if(!el||!state||el.disabled)return;
    const action=actionFor(el),id=current?.id,locked=state.submitted;
    if(action)run(()=>current?.id===id && state?.submitted===locked?action():undefined);
  });
  root.addEventListener('change',ev=>{
    const el=ev.target;
    if(el.dataset.rating) {
      const {rating,field}=el.dataset,value=el.value;
      run(async()=>{await records.record('reason',{target:rating,field,value});await refreshData();});
    } else if(el.dataset.select!==undefined && current&&!state.submitted) {
      const i=Number(el.dataset.select),id=current.id,val=el.value;
      run(async()=>{
        if(current?.id!==id || state.submitted)return;
        if(val!=='')return choose(i,Number(val));
        const answers=structuredClone(state.answers);answers[i]=[];
        await save({...state,answers});replaceControls();
      });
    }
  });
  function transfer(from,to) {
    if(!from||!to||from.id!==current?.id||Number(to.dataset.drop)!==from.i)return;
    const slot=Number(to.dataset.slot);
    run(()=>current?.id===from.id ? choose(from.i,from.j,slot):undefined);
  }
  function source(el) {
    const btn=el.closest('button[draggable=true][data-i]');
    return btn && current && !state.submitted ? {id:current.id,i:Number(btn.dataset.i),j:Number(btn.dataset.j)} : null;
  }
  root.addEventListener('dragstart',ev=>{
    drag=source(ev.target);
    if(drag){ev.dataTransfer.effectAllowed='copy';ev.dataTransfer.setData('text/plain',drag.id);}
  });
  root.addEventListener('dragover',ev=>{if(drag&&ev.target.closest('[data-drop]'))ev.preventDefault();});
  root.addEventListener('drop',ev=>{ev.preventDefault();transfer(drag,ev.target.closest('[data-drop]'));drag=null;});
  root.addEventListener('dragend',()=>{drag=null;});
  // Finger dragging and ordinary tapping use the same checked assignment operation.
  root.addEventListener('touchstart',ev=>{
    const p=ev.touches[0],from=source(ev.target);
    touch=from&&p?{from,x:p.clientX,y:p.clientY,moved:false}:null;
  },{passive:true});
  root.addEventListener('touchmove',ev=>{
    if(!touch)return;
    const p=ev.touches[0];
    if(p && Math.hypot(p.clientX-touch.x,p.clientY-touch.y)>9)touch.moved=true;
    if(touch.moved)ev.preventDefault();
  },{passive:false});
  root.addEventListener('touchend',ev=>{
    if(touch?.moved){
      ev.preventDefault();
      const p=ev.changedTouches[0];
      if(p)transfer(touch.from,document.elementFromPoint(p.clientX,p.clientY)?.closest('[data-drop]'));
    }
    touch=null;
  },{passive:false});
  root.addEventListener('touchcancel',()=>{touch=null;});
  run(async()=>{
    [catalog]=await Promise.all([PublicBank.catalog(),refreshData()]);
    for(const q of catalog.items){
      const key=q.case||q.caseId;
      if(key){if(!caseItems.has(key))caseItems.set(key,[]);caseItems.get(key).push(q);}
    }
    for(const group of caseItems.values())group.sort((a,b)=>a.step-b.step);
    if(params.get('embedded')==='1'){
      document.querySelector('header').hidden=true;
      const notify=()=>parent.postMessage({type:'ngn-demo-height',height:root.offsetHeight},location.origin);
      new ResizeObserver(notify).observe(root);notify();
    }
    const previous=latestRun(),screen=sessionStorage.getItem(screenKey);
    if(previous && !completed(previous) && params.get('view')==='resume'){
      await resume();
    } else if(previous && (screen==='run'||(!screen&&!params.get('view')&&!params.get('format')&&!completed(previous)))){
      state=previous;await render();
    } else await menu();
  });
})();
