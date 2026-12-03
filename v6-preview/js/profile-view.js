/* Personal progress report. All calculations use the active learner's derived history. */
globalThis.PracticeReport = (() => {
  const sections = ['基础护理', '成人护理', '儿童护理', '妇产科', '精神科', '药理学'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const percent = ratio => Number.isFinite(ratio) ? (ratio * 100).toFixed(1) + '%' : '—';
  const number = n => Number.isFinite(n) ? n.toFixed(1) : '—';
  const ratio = (n, total) => total > 0 ? n / total : null;
  const pctWidth = (n, total) => total ? 100 * n / total : 0;
  const scopes = [[7,'7天'], [30,'30天'], [90,'90天'], [0,'全部']];
  const dayNumber = key => {
    const [y,m,d] = key.split('-').map(Number);
    return Date.UTC(y,m-1,d) / 86400000;
  };
  const dateKey = ordinal => new Date(ordinal * 86400000).toISOString().slice(0,10);
  const shortDate = key => key.slice(5).replace('-', '/');
  const unbind = new WeakMap();

  function duration(seconds) {
    const value = Math.max(0, Math.floor(seconds || 0));
    if (value < 60) return value + ' 秒';
    const minutes = Math.floor(value / 60);
    return minutes < 60 ? minutes + ' 分钟' : Math.floor(minutes / 60) + ' 小时 ' + (minutes % 60) + ' 分钟';
  }
  function tile(label,value) {
    return '<div class="pf-stat"><dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd></div>';
  }
  function delta(today, yesterday) {
    if (!Number.isFinite(today) || !Number.isFinite(yesterday)) return '—';
    const value = Math.round((today - yesterday) * 1000) / 10;
    return (value > 0 ? '+' : '') + value.toFixed(1) + ' 个百分点';
  }
  function overview(s) {
    const value = Number.isFinite(s.correctRate) ? s.correctRate * 100 : 0;
    return '<section class="pf-card" aria-label="累计学习概况"><div class="pf-overview">'+
      '<div class="pf-ring" role="img" aria-label="累计正确率 '+percent(s.correctRate)+'">'+
      '<svg viewBox="0 0 140 140" width="140" height="140" aria-hidden="true"><circle class="pf-ring-track" cx="70" cy="70" r="64"/>'+
      (value>0 ? '<circle class="pf-ring-fill" cx="70" cy="70" r="64" pathLength="100" stroke-dasharray="'+value+' 100" transform="rotate(-90 70 70)"/>' : '')+
      '</svg><div><strong>'+percent(s.correctRate)+'</strong><span>累计正确率</span></div></div>'+
      '<div class="pf-overview-info"><dl class="pf-overview-values">'+tile('累计学习时间',duration(s.totalSeconds))+tile('完成率',percent(s.totalAttempts ? s.coverageRate : null))+'</dl>'+
      '<label class="pf-coverage">已完成 <b>'+s.uniqueQuestions+' / '+s.bankSize+'</b> 题<progress max="'+Math.max(1,s.bankSize)+'" value="'+s.uniqueQuestions+'"></progress></label></div></div>'+
      '<dl class="pf-totals">'+[tile('题库总量',s.bankSize),tile('已完成题数',s.uniqueQuestions),tile('未完成题数',s.unanswered),tile('累计作答次数',s.totalAttempts),tile('累计答对次数',s.correct),tile('累计答错次数',s.incorrect)].join('')+'</dl></section>';
  }
  function trends(d) {
    const daily = d.daily.map(row=>({key:row.key,correctRate:row.correctRate,attempts:row.attempts,correct:row.correct,incorrect:row.incorrect,partialAttempts:row.partialAttempts})).filter(row=>row.attempts);
    const yesterdayKey = dateKey(dayNumber(d.today.key)-1);
    const yesterday = daily.find(day=>day.key===yesterdayKey);
    const payload = escape(JSON.stringify({daily, today:d.today.key}));
    return '<section class="pf-card pf-trend"><div class="pf-heading"><h3>每日正确率</h3>'+
      '<div class="pf-ranges" role="group" aria-label="图表时间范围">'+scopes.map(([days,label])=>'<button type="button" data-pf-range="'+days+'" aria-pressed="'+(days===7)+'">'+label+'</button>').join('')+'</div></div>'+
      '<dl class="pf-trend-values">'+tile('今日正确率',percent(d.today.correctRate))+tile('较昨日变化',delta(d.today.correctRate,yesterday?.correctRate))+tile('近7天加权正确率',percent(d.week.correctRate))+'</dl>'+
      '<div class="pf-chart" data-pf-chart><svg aria-label="每日作答正确率，纵轴为0%至100%" role="group"></svg><div class="pf-tooltip" role="tooltip" hidden></div></div>'+
      (daily.length?'':'<p class="pf-muted">暂无作答记录。</p>')+
      '<template class="pf-source">'+payload+'</template></section>';
  }
  function subject(row) {
    const bars = [[row.latestCorrect,'correct'],[row.latestIncorrect,'wrong'],[Math.max(0,row.bankSize-row.uniqueQuestions),'unseen']];
    return '<button type="button" class="pf-subject" data-pf-section="'+escape(row.section)+'"><span class="pf-subject-heading"><strong>'+escape(row.section)+'</strong><span aria-hidden="true">›</span></span>'+
      '<span class="pf-subject-coverage">已完成 '+row.uniqueQuestions+' / '+row.bankSize+' 题</span>'+
      '<span class="pf-stacked" aria-hidden="true">'+bars.map(([n,cl])=>'<i class="'+cl+'" style="width:'+pctWidth(n,row.bankSize)+'%"></i>').join('')+'</span>'+
      '<span class="pf-subject-detail"><span>最近答对 '+row.latestCorrect+' 题</span><span>最近答错 '+row.latestIncorrect+' 题</span></span>'+
      '<span class="pf-subject-rate">累计正确率 <b>'+percent(row.correctRate)+'</b></span></button>';
  }
  function weak(rows) {
    if (!rows.length) return '<section class="pf-card"><h3>薄弱知识点</h3><p class="pf-muted">暂无同一学科内已作答至少 3 道不同题目、累计正确率低于 80% 的知识点。</p></section>';
    const item = (r,i) => '<li'+(i>=10?' hidden':'')+'><button type="button" class="pf-weak-item" data-pf-section="'+escape(r.section)+'" data-pf-topic="'+escape(r.topic)+'">'+
      '<span class="pf-weak-title"><strong>'+escape(r.topic)+'</strong><small>'+escape(r.section)+'</small></span>'+
      '<span><small>作答次数</small>'+r.attempts+'</span><span><small>错误次数</small>'+r.incorrect+'</span>'+
      '<span><small>正确率</small>'+percent(r.correctRate)+'</span><span><small>个人难度</small>'+number(r.personalDifficulty)+'</span>'+
      '<span><small>平均保持率</small>'+percent(r.retrievability)+'</span><i aria-hidden="true">›</i></button></li>';
    return '<section class="pf-card"><h3>薄弱知识点</h3><p class="pf-muted">同学科至少 3 道不同题目，累计正确率低于 80%。</p><ul class="pf-weak">'+rows.map(item).join('')+'</ul>'+
      (rows.length>10?'<button type="button" class="pf-more" data-pf-more aria-expanded="false">查看全部 '+rows.length+' 项</button>':'')+'</section>';
  }
  function html(bank,derived,events=[]) {
    const d = PracticeReportData.compute(bank,derived,events);
    const s = d.summary;
    const lookup = new Map(d.sections.map(row=>[row.section,row]));
    return '<div class="pf-report">'+overview(s)+trends(d)+
      '<section class="pf-card"><h3>答题明细</h3><dl class="pf-details">'+tile('首次正确率',percent(ratio(s.firstCorrect,s.firstAttempts)))+
      tile('平均得分率',percent(s.averageScoreRate))+tile('部分得分次数',s.partialAttempts)+tile('累计错误率',percent(s.errorRate))+'</dl></section>'+
      '<section class="pf-card"><h3>学科表现</h3><div class="pf-subjects">'+sections.map(section=>subject(lookup.get(section)||
      {section,uniqueQuestions:0,bankSize:0,latestCorrect:0,latestIncorrect:0,correctRate:null})).join('')+'</div></section>'+weak(d.weakTopics)+'</div>';
  }

  function bind(root,goReview) {
    unbind.get(root)?.();
    const report = root.matches?.('.pf-report') ? root : root.querySelector('.pf-report');
    if (!report) return;
    const chart = report.querySelector('[data-pf-chart]');
    const svg = chart.querySelector('svg'), tip = chart.querySelector('[role=tooltip]');
    const data = JSON.parse(report.querySelector('.pf-source').content.textContent);
    const rows = data.daily.slice().sort((a,b)=>a.key.localeCompare(b.key));
    let range=7, active=null;
    const controller = new AbortController();
    const signal = controller.signal;
    const on = (node,type,fn) => node.addEventListener(type,fn,{signal});
    function close() {
      tip.hidden=true;
      if (active) { active.classList.remove('pf-active'); active=null; }
    }
    function open(point) {
      close();
      active=point; point.classList.add('pf-active');
      const r=rows[Number(point.dataset.pfPoint)];
      tip.innerHTML='<strong>'+escape(r.key)+' · '+percent(r.correctRate)+'</strong><span>答对 '+r.correct+' 次 · 答错 '+r.incorrect+' 次</span><span>作答 '+r.attempts+' 次 · 部分得分 '+r.partialAttempts+' 次</span>';
      tip.hidden=false;
      const a=point.getBoundingClientRect(), b=chart.getBoundingClientRect();
      const x=a.left-b.left+a.width/2, y=a.top-b.top;
      tip.style.left=Math.max(2,Math.min(b.width-tip.offsetWidth-2,x-tip.offsetWidth/2))+'px';
      tip.style.top=(y<tip.offsetHeight+12?y+a.height+4:y-tip.offsetHeight-4)+'px';
    }
    function draw() {
      close();
      const end=dayNumber(data.today), start=range ? end-range+1 : rows.length ? Math.min(end,dayNumber(rows[0].key)) : end;
      const width=Math.max(210,Math.floor(chart.clientWidth)), height=168, left=43, right=13, top=12, bottom=136;
      const x = day => start===end ? (width+left-right)/2 : left+(day-start)*(width-left-right)/(end-start);
      const y = rate => bottom-rate*(bottom-top);
      let content='', previous=-Infinity, path='', targets='';
      for(const pct of [0,25,50,75,100]) {
        const pos=y(pct/100);
        content+='<line class="pf-grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+pos+'" y2="'+pos+'"/><text x="'+(left-6)+'" y="'+(pos+4)+'" text-anchor="end">'+pct+'%</text>';
      }
      rows.forEach((row,i)=>{
        const day=dayNumber(row.key);
        if(day<start || day>end || !Number.isFinite(row.correctRate))return;
        const cx=x(day), cy=y(row.correctRate);
        path+=(day===previous+1?'L':'M')+cx+' '+cy+' '; previous=day;
        const aria=row.key+'，正确率 '+percent(row.correctRate)+'，答对 '+row.correct+' 次，答错 '+row.incorrect+' 次，作答 '+row.attempts+' 次，部分得分 '+row.partialAttempts+' 次';
        targets+='<g role="button" tabindex="'+(targets?'-1':'0')+'" data-pf-point="'+i+'" aria-label="'+escape(aria)+'"><circle class="pf-hit" cx="'+cx+'" cy="'+cy+'" r="10"/><circle class="pf-dot" cx="'+cx+'" cy="'+cy+'" r="3"/></g>';
      });
      const labels=new Set([start,Math.round((start+end)/2),end]);
      for(const day of labels){
        const anchor=start===end?'middle':day===start?'start':day===end?'end':'middle';
        content+='<text x="'+x(day)+'" y="160" text-anchor="'+anchor+'">'+shortDate(dateKey(day))+'</text>';
      }
      svg.setAttribute('viewBox','0 0 '+width+' '+height);
      svg.innerHTML=content+'<path class="pf-line" d="'+path+'"/>'+targets;
    }
    on(report,'click',event=>{
      const review=event.target.closest('[data-pf-section]');
      if(review){goReview?.(review.dataset.pfSection,review.dataset.pfTopic||'');return;}
      const rangeButton=event.target.closest('[data-pf-range]');
      if(rangeButton) {
        range=Number(rangeButton.dataset.pfRange);
        report.querySelectorAll('[data-pf-range]').forEach(b=>b.setAttribute('aria-pressed',String(b===rangeButton)));
        draw();return;
      }
      const more=event.target.closest('[data-pf-more]');
      if(more) {
        const expand=more.getAttribute('aria-expanded')==='false';
        const items=report.querySelectorAll('.pf-weak li');
        items.forEach((li,i)=>{if(i>=10)li.hidden=!expand});
        more.setAttribute('aria-expanded',String(expand));
        more.textContent=expand?'收起':'查看全部 '+items.length+' 项';return;
      }
      const point=event.target.closest('[data-pf-point]');
      if(point) open(point); else close();
    });
    on(svg,'pointerover',event=>{
      const point=event.target.closest('[data-pf-point]');
      if(point && event.pointerType!=='touch')open(point);
    });
    on(svg,'pointerleave',event=>{if(event.pointerType!=='touch' && !svg.contains(document.activeElement))close()});
    on(svg,'focusin',event=>{const point=event.target.closest('[data-pf-point]');if(point)open(point)});
    on(svg,'focusout',event=>{if(!svg.contains(event.relatedTarget))close()});
    on(svg,'keydown',event=>{
      const point=event.target.closest('[data-pf-point]');
      if(!point)return;
      if(event.key==='Escape'){close();return;}
      const points=[...svg.querySelectorAll('[data-pf-point]')], index=points.indexOf(point);
      const positions={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:points.length-1};
      if(Object.hasOwn(positions,event.key)){
        event.preventDefault();
        const next=points[Math.max(0,Math.min(points.length-1,positions[event.key]))];
        point.setAttribute('tabindex','-1');next.setAttribute('tabindex','0');next.focus();
      }else if(event.key==='Enter'||event.key===' '){event.preventDefault();open(point)}
    });
    draw();
    let lastWidth=chart.clientWidth;
    const resizer=new ResizeObserver(()=>{
      if(chart.clientWidth!==lastWidth){lastWidth=chart.clientWidth;draw();}
    });
    resizer.observe(chart);
    unbind.set(root,()=>{resizer.disconnect();controller.abort()});
  }
  return {html,bind};
})();
