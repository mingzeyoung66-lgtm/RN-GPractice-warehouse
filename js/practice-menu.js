/* The public practice menu works from catalog metadata; answer text loads on demand. */
globalThis.PracticeMenu = (() => {
  const views = {
    home: '题库练习', adaptive: '自适应训练', review: '智能复习',
    saved: '收藏与笔记', report: '学习报告', resume: '继续练习'
  };
  const sections = ['基础护理', '成人护理', '儿童护理', '妇产科', '精神科', '药理学'];
  const formats = {all:'全部题型', Traditional:'传统题型', NGN:'NGN 新题型'};
  const pageSize = 15;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const query = new URLSearchParams(location.search);
  const noteQueue = new Map();

  function saveNote(id, value, write) {
    // Writes for a single note run in input order; edits made while one is pending coalesce.
    const current = noteQueue.get(id);
    if (current) {
      current.value = value;
      return current.promise;
    }
    const state = {value};
    noteQueue.set(id, state);
    state.promise = (async () => {
      try {
        let sent;
        do {
          sent = state.value;
          await write(id, sent);
        } while (sent !== state.value);
      } finally {
        noteQueue.delete(id);
      }
    })();
    return state.promise;
  }

  function render(context) {
    const root = context.root;
    const bank = context.bank || context.catalog.items;
    const d = context.derived;
    const model = globalThis.StudyModel;
    const requested = context.initialView || query.get('view');
    const requestedFormat = context.initialFormat || context.format || query.get('format') || 'all';
    let view = requested==='wrong' ? 'review' : Object.hasOwn(views, requested) ? requested : 'home';
    let format = Object.keys(formats).find(key => key.toLowerCase() === String(requestedFormat).toLowerCase()) || 'all';
    let section = context.initialSection ?? query.get('section') ?? '', topic = context.initialTopic ?? query.get('topic') ?? '', order = 'priority', page = 0, mode = 'tutor';
    const reviewFilters={all:'全部',wrong:'当前错题',due:'到期复习',frequent:'高频错题',hard:'高难度',mastered:'已掌握'};
    const initialFilter=context.initialFilter ?? query.get('filter');
    let reviewFilter=requested==='wrong'?'wrong':Object.hasOwn(reviewFilters,initialFilter)?initialFilter:'all';
    const byId = new Map(bank.map(q => [q.id, q]));
    const cases = new Map();
    for (const q of bank) {
      const key = q.case || q.caseId;
      if (key) {
        if (!cases.has(key)) cases.set(key, []);
        cases.get(key).push(q);
      }
    }
    for (const group of cases.values()) group.sort((a,b) => a.step-b.step);
    const now = Date.now();
    const mastery = new Map(), personal = new Map(), errors = new Map();
    let prepared=false;
    function prepareReview() {
      if(prepared)return;
      const profile=model.skillProfile(bank,d);
      for(const [id,h] of d.byQ) {
        const q=byId.get(id);
        if(!q || !h.length)continue;
        mastery.set(id,model.personalizedMastery(h,d,now));
        personal.set(id,model.personalDifficulty(q,profile).personal);
        errors.set(id,h.filter(a=>!a.correct).length);
      }
      for(const [id,saved] of d.bookmarks){
        const q=byId.get(id);
        if(saved && q && !personal.has(id))personal.set(id,model.personalDifficulty(q,profile).personal);
      }
      prepared=true;
    }
    function reviewMatch(q,f) {
      const m=mastery.get(q.id);
      if(!m)return false;
      switch(f){
        case 'wrong':return m.wrong;
        case 'due':return m.isDue;
        case 'frequent':return m.wrong && errors.get(q.id)>=3;
        case 'hard':return (m.wrong||m.isDue) && personal.get(q.id)>=7;
        case 'mastered':return m.lapses>0 && !m.wrong;
        default:return m.wrong || m.isDue;
      }
    }
    const matches={saved:q=>Boolean(d.bookmarks.get(q.id)),review:q=>reviewMatch(q,reviewFilter)};
    const typeName = type => typeof kindLabel !== 'undefined' && kindLabel[type] || type;
    const caseName = key => typeof caseLabel !== 'undefined' && caseLabel[key] || key;
    const hasResume = Boolean(context.hasResume ?? context.resumable);
    let visible = [], groupButtons = [], activePanel;
    const select = (id, options, selected) =>
      '<select id="'+id+'">'+options.map(([v,label]) =>
        '<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(label)+'</option>'
      ).join('')+'</select>';

    function notice(msg) {
      const output = activePanel?.querySelector('[data-status]');
      if (output) output.textContent = msg;
    }
    function button(text, attrs, isPrimary=false, disabled=false) {
      return '<button type="button" '+attrs+(isPrimary?' class="primary"':'')+
        (disabled?' disabled':'')+'>'+esc(text)+'</button>';
    }
    function groupButton(label, items, token) {
      const index = groupButtons.push(items)-1;
      return button(label+' · '+items.length+' 题','data-group="'+index+'" data-start="'+esc(token)+'"',false,!items.length);
    }
    function scope() {
      return format==='all' ? bank : bank.filter(q=>q.format===format);
    }
    function formatTabs() {
      return '<div class="tabs">'+Object.entries(formats).map(([key,l])=>button(
        l+' · '+(key==='all'?bank.length:bank.filter(q=>q.format===key).length),
        'data-format="'+key+'" aria-pressed="'+(format===key)+'"',format===key
      )).join('')+'</div>';
    }
    function home() {
      const items = scope(), trad = items.filter(q=>q.format==='Traditional');
      const ngn = items.filter(q=>q.format==='NGN');
      const standalone = ngn.filter(q=>!q.case && !q.caseId);
      let html = '<h2>题库练习</h2><p>共 '+bank.length+' 道题 · 英文作答 · 英文解析</p>'+formatTabs()+
        '<label>练习模式 '+select('mode',[['tutor','教学模式'],['exam','考试模式']],mode)+'</label>'+
        '<div class="actions">'+groupButton('开始练习',items,'all')+
        (hasResume?button('继续上次练习','data-resume'):'')+'</div>';
      if (format!=='NGN') html += '<h3>传统题型 · 按学科练习</h3><div class="grid">'+sections.map(name=>
        groupButton(name,trad.filter(q=>q.section===name),'section:'+name)).join('')+'</div>';
      if (format!=='Traditional') {
        const groups = [...cases.entries()].filter(([,g])=>g.every(q=>q.format==='NGN'));
        html += '<h3>NGN 独立题 · 按题型练习</h3><div class="grid">'+
          [...new Set(standalone.map(q=>q.type))].map(type=>
            groupButton(typeName(type),standalone.filter(q=>q.type===type),type)
          ).join('')+'</div><h3>连续病例 · '+groups.length+' 组</h3><div class="grid">'+
          groups.map(([key,g])=>groupButton(caseName(key),g,'case:'+key)).join('')+'</div>';
      }
      return html;
    }
    function reviewSummary() {
      const metrics=[['wrong','当前错题'],['due','今日待复习'],['mastered','已掌握错题']];
      return '<div class="review-metrics">'+metrics.map(([key,name])=>{
        const count=bank.reduce((n,q)=>n+Number(reviewMatch(q,key)),0);
        return '<button type="button" data-review-filter="'+key+'" aria-pressed="'+(reviewFilter===key)+'"><span>'+name+'</span><strong>'+count+'</strong></button>';
      }).join('')+'</div>';
    }
    function itemControls(q, saved) {
      return '<div class="actions">'+button(q.case||q.caseId?'训练完整病例':'针对性训练','data-practice="'+esc(q.id)+'"',true)+
        button(saved?'取消收藏':'收藏','data-bookmark="'+esc(q.id)+'" aria-pressed="'+saved+'"')+'</div>'+
        '<details data-details="'+esc(q.id)+'"><summary>查看原题与英文解析</summary><div data-body></div></details>';
    }
    function list() {
      prepareReview();
      const reviewing=view==='review', pool=bank.filter(matches[view]);
      // A report deep link may target a topic with zero active review items.
      const topics=[...new Set(bank.filter(q=>!section||q.section===section).map(q=>q.topic).filter(Boolean))].sort();
      const sectionOptions=[...new Set([...sections,...bank.map(q=>q.section).filter(Boolean),...(section?[section]:[])])];
      if(topic && !topics.includes(topic)) topics.unshift(topic);
      visible=pool.filter(q=>(!section||q.section===section)&&(!topic||q.topic===topic));
      const priority=q=>mastery.get(q.id)?.priority||0;
      const difficulty=q=>personal.get(q.id)??q.difficulty;
      const recent=q=>d.byQ.get(q.id)?.at(-1)?.at||'';
      visible.sort((a,b)=>{
        let delta=0;
        if(order==='recent')delta=recent(b).localeCompare(recent(a));
        else if(order==='errors')delta=(errors.get(b.id)||0)-(errors.get(a.id)||0);
        else if(order==='difficulty')delta=difficulty(b)-difficulty(a);
        return delta || priority(b)-priority(a) || a.id.localeCompare(b.id);
      });
      const pages=Math.ceil(visible.length/pageSize);
      page=Math.max(0,Math.min(page,pages-1));
      let html='<div class="review-workspace"><header class="review-heading"><h2>'+views[view]+'</h2>'+
        (reviewing?button('收藏与笔记','data-menu="saved"'):button('智能复习','data-menu="review"'))+'</header>';
      if(reviewing) html+=reviewSummary()+'<div class="review-tabs" role="group" aria-label="复习范围">'+
        Object.entries(reviewFilters).map(([key,label])=>button(label,'data-review-filter="'+key+'" aria-pressed="'+(reviewFilter===key)+'"',reviewFilter===key)).join('')+'</div>';
      html+='<div class="filters"><label>学科'+select('section',[['','全部学科'],...sectionOptions.map(s=>[s,s])],section)+'</label><label>知识点'+
        select('topic',[['','全部知识点'],...topics.map(t=>[t,t])],topic)+'</label><label>排序'+
        select('order',[['priority','复习优先级'],['errors','错误次数由多到少'],['difficulty','个人难度由高到低'],['recent','最近作答优先']],order)+'</label></div>'+
        '<div class="review-count"><span>筛选结果 <strong>'+visible.length+'</strong> 题</span>'+
        button('练习筛选结果 · '+visible.length+' 题','data-batch',true,!visible.length)+'</div>';
      if(!visible.length) {
        const empty=section||topic?'当前学科和知识点没有匹配题目。':reviewing?'此范围内暂无复习题目。':'收藏题目后，可在此练习和记录笔记。';
        return html+'<p class="muted">'+empty+'</p></div>';
      }
      const date=at=>at?new Date(at).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
      for(const q of visible.slice(page*pageSize,(page+1)*pageSize)) {
        const m=mastery.get(q.id), saved=Boolean(d.bookmarks.get(q.id));
        const retention=Number.isFinite(m?.retention)?Math.round(100*Math.min(1,Math.max(0,m.retention))):null;
        const state=m?.wrong?m.label:m?.isDue?'已到复习时间':m?.lapses?'已掌握':m?'正常复习':'未练习';
        html+='<article class="review-card" data-row="'+esc(q.id)+'"><div class="review-meta"><span>'+esc(q.section)+' · '+esc(q.id)+'</span><span class="review-state">'+esc(state)+'</span></div>'+
          '<h3>'+esc(q.topic)+'</h3><p>个人难度 <strong>'+Number(difficulty(q)).toFixed(1)+'</strong> / 10 · 累计错 '+(errors.get(q.id)||0)+' 次</p>'+
          '<div class="review-retention"><span>预计记忆保留率 '+(retention===null?'—':retention+'%')+'</span>'+
          (retention===null?'':'<progress aria-label="预计记忆保留率" max="100" value="'+retention+'"></progress>')+'</div>'+
          '<p class="review-dates">最近作答 '+esc(date(recent(q)))+' · 下次复习 '+esc(date(m?.due))+'</p>'+itemControls(q,saved)+
          (view==='saved'?'<label>个人笔记<textarea class="note" rows="3" maxlength="8000" data-note="'+esc(q.id)+'">'+
            esc(noteQueue.get(q.id)?.value??d.notes.get(q.id)??'')+'</textarea></label><small>可使用设备键盘自带的语音输入功能。</small>':'')+'</article>';
      }
      if(pages>1)html+='<div class="actions">'+button('上一页','data-pager="-1"',false,page===0)+
        '<span>第 '+(page+1)+' / '+pages+' 页</span>'+button('下一页','data-pager="1"',false,page+1>=pages)+'</div>';
      return html+'</div>';
    }
    function adaptive() {
      const candidates=scope();
      const available=model.adaptiveNext(candidates,d,[],bank).length>0;
      return '<h2>自适应训练</h2><p>每次按个人首次作答表现选择新题，连续病例整组进行。</p>'+formatTabs()+
        button('开始自适应训练','data-cat data-start="adaptive"',true,!available)+
        (available?'':'<p>当前范围没有可用于自适应训练的新题。</p>');
    }
    function redraw() {
      groupButtons=[];
      const panel=document.createElement('div');
      const main=view==='home'?home():matches[view]?list():view==='adaptive'?adaptive():
        view==='report'?globalThis.PracticeReport.html(bank,d,context.events):
        '<h2>继续练习</h2>'+(hasResume?button('继续上次练习','data-resume',true):'<p>当前没有未完成的练习。</p>');
      const nav=context.reviewOnly?'':'<nav class="panel tabs" aria-label="练习导航">'+Object.entries(views).filter(([k])=>k!=='resume'||hasResume).map(([k,l])=>
        button(l,'data-menu="'+k+'" aria-pressed="'+(k===view)+'"',k===view)).join('')+'</nav>';
      panel.innerHTML=nav+'<section class="panel">'+main+
        '<p data-status role="status"></p></section>';
      root.replaceChildren(panel); activePanel=panel;
      if(view==='report')globalThis.PracticeReport.bind?.(root,(nextSection,nextTopic)=>{
        section=nextSection||'';topic=nextTopic||'';reviewFilter='all';view='review';page=0;redraw();
      });
      panel.addEventListener('click',click);
      panel.addEventListener('change',change);
      panel.addEventListener('input',input);
      panel.querySelectorAll('details[data-details]').forEach(details=>details.addEventListener('toggle',()=>detail(details)));
    }
    async function detail(details) {
      if (!details.open || details.dataset.loaded) return;
      const node=details.querySelector('[data-body]');
      details.dataset.loaded='loading';
      node.textContent='正在读取题目…';
      try {
        const q=await context.getQuestion(details.dataset.details);
        const records=q.records.map(([k,v])=>'<h4>'+esc(typeof recordLabel!=='undefined' && recordLabel[k] || k)+'</h4><pre lang="en">'+esc(v)+'</pre>').join('');
        const answers=q.parts.map(p=>'<h4 lang="en">'+esc(p.label)+'</h4><ol lang="en">'+p.options.map((o,i)=>
          '<li>'+esc(o)+(p.keys.includes(i)?' <strong>（正确）</strong>':'')+'</li>').join('')+'</ol>').join('');
        node.innerHTML=records+'<h3 lang="en">'+esc(q.stem)+'</h3>'+answers+'<h4>英文解析</h4><pre lang="en">'+esc(q.why)+'</pre>';
        details.dataset.loaded='done';
      } catch(e) {
        delete details.dataset.loaded;
        node.textContent='读取失败，请折叠后重新打开。';
      }
    }
    function change(e) {
      const t=e.target;
      if(t.id==='mode') {mode=t.value; return;}
      if(t.id==='section') {section=t.value;topic='';}
      else if(t.id==='topic') topic=t.value;
      else if(t.id==='order') order=t.value;
      else return;
      page=0;redraw();
    }
    function input(e) {
      const id=e.target.dataset.note;
      if(!id) return;
      const value=e.target.value;
      d.notes.set(id,value);
      saveNote(id,value,context.saveNote).catch(()=>notice('笔记保存失败，请重试。'));
    }
    function start(items,isAdaptive=false) {
      if(!items.length) return;
      const ids=new Set();
      for(const q of items){
        const group=cases.get(q.case||q.caseId);
        for(const member of group||[q])ids.add(member.id);
      }
      return context.start({ids:[...ids],mode:isAdaptive?'exam':matches[view]?'tutor':mode,adaptive:isAdaptive,format:matches[view]?'all':format});
    }
    async function click(e) {
      const b=e.target.closest('button');
      if(!b || b.disabled) return;
      const a=b.dataset;
      let pending=false;
      try {
        if(a.reviewFilter && Object.hasOwn(reviewFilters,a.reviewFilter)) {
          reviewFilter=a.reviewFilter;page=0;redraw();
        } else if(a.menu) {
          view=a.menu;section='';topic='';page=0;
          if(view==='resume'&&hasResume) {pending=true;b.disabled=true;await context.resume();}
          else redraw();
        } else if(a.format) {format=a.format;redraw();}
        else if(a.pager) {page+=Number(a.pager);redraw();}
        else if(a.bookmark) {
          b.disabled=true;
          const next=!d.bookmarks.get(a.bookmark);
          await context.toggleBookmark(a.bookmark);
          d.bookmarks.set(a.bookmark,next);
          redraw();
        } else {
          pending=true; b.disabled=true;
          if('resume' in a) await context.resume();
          else if('cat' in a) await start(scope(),true);
          else if('batch' in a) await start(visible);
          else if(a.practice) {
            const q=byId.get(a.practice);
            if(q)await start([q]);
          }
          else if('group' in a) await start(groupButtons[Number(a.group)]);
        }
      } catch(e) {
        notice(e.message||'操作失败，请重试。');
      } finally {
        if((pending || a.bookmark) && b.isConnected) b.disabled=false;
      }
    }
    redraw();
    if(view==='resume' && hasResume) context.resume().catch(e=>notice(e.message));
  }
  return {render};
})();
