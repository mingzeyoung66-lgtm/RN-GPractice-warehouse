/* V5 study workspace. All bank content is memory-only; event payloads are IDs/choices/ratings. */
(()=>{'use strict';const M=StudyModel,S=StudyStore,C=StudyCloud,$=id=>document.getElementById(id),view=$('view');const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const E=esc;const safeId=x=>E(x);let bank=null,uid=null,profile=null,local=true,events=[],d=M.derive([]),page='home',run=null,index=0,selected=[],syncing=false,interval=null,epoch=0,quizBusy=false,quizSignature='',reviewKind='vocabulary',reviewItem=null,revealed=false,filter='all',createOpts={format:'Traditional',type:'all',category:'all',pool:'all',count:25,mode:'tutor'},volatileDrafts=new Map(),lastError='',watermark=null;
const navs=[['home','学习首页'],['create','题库练习'],['review','智能复习'],['resources','学习资料'],['profile','个人']];
const reasonNames={'knowledge':'知识点不熟','english':'英文理解','judgment':'临床判断','careless':'粗心','other':'其他'};
const qs=()=>bank?.questions||[], qmap=()=>new Map(qs().map(q=>[q.id,q]));const resources=k=>bank?.[k]||[];const current=()=>d.sessions.get(run);const currentQ=()=>qmap().get(current()?.ids[index]);const percent=x=>x===null?'—':x+'%';const btn=(label,action,extra='')=>`<button type="button" data-action="${E(action)}" ${extra}>${label}</button>`;const title=(en,cn,sub='')=>`<div class="section-head"><div><h2>${E(en)}${en===cn?'':' <span>'+E(cn)+'</span>'}</h2>${sub?`<p class="muted">${E(sub)}</p>`:''}</div></div>`;const empty=(text='暂无记录')=>`<div class="empty"><span>○</span><p>${E(text)}</p></div>`;const panel=(html,cls='')=>`<section class="panel ${cls}">${html}</section>`;const stat=(label,value,cn)=>`<div class="panel stat"><span>${E(label)}</span><strong>${E(value)}</strong><small>${E(cn)}</small></div>`;const bar=(n)=>`<div class="bar"><i style="width:${Math.max(0,Math.min(100,n))}%"></i></div>`;const option=(v,l,cur)=>`<option value="${E(v)}" ${v===cur?'selected':''}>${E(l)}</option>`;function notice(s){lastError=s;$('noticeBar').hidden=!s;$('noticeBar').textContent=s||''}function setTheme(){let t=localStorage.getItem('nclex-theme')||'light';document.documentElement.dataset.theme=t}function theme(){localStorage.setItem('nclex-theme',document.documentElement.dataset.theme==='dark'?'light':'dark');setTheme()}try{setTheme()}catch{}
const navigationPaths = {
  home:'M3 10l9-7 9 7 M5 9v12h5v-7h4v7h5V9',
  create:'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',
  review:'M4 9a8 8 0 1 1 0 7 M4 3v6h6 M12 7v5l3 2',
  wrong:'M5 3h14v18H5z M9 9l6 6 M15 9l-6 6',
  saved:'M6 3h12v18l-6-4-6 4z',
  resources:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14',
  stats:'M4 3v17h17 M8 16v-4 M13 16V8 M18 16V5',
  profile:'M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0 M4 21a8 8 0 0 1 16 0',
  admin:'M12 2l8 4v6c0 4-4 8-8 10-4-2-8-6-8-10V6z'
};
function navIcon(page) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${navigationPaths[page]}"/></svg>`;
}
let reviewScope={};
function navKey(p){
  return ({ngnDemo:'create',adaptive:'create',continuePublic:'create',quiz:'create',result:'create',saved:'review',wrong:'review',admin:'profile',stats:'profile'})[p]||p;
}
function showNav(){
  const markup=navs.map(([key,label])=>{
    const active=navKey(page)===key;
    return `<button type="button" data-nav="${key}" aria-current="${active?'page':'false'}" class="${active?'active':''}">${navIcon(key)}<span>${label}</span></button>`;
  }).join('');
  $('nav').innerHTML=markup;
  $('mobileNav').innerHTML=markup;
}
function go(p,scope={}){
  if(page==='quiz'&&p!=='quiz')leaveClock();
  resourceSection='';
  page=p==='stats'?'profile':p;
  reviewScope=scope;
  if(isPublic())sessionStorage.setItem('workspace-public-page',page);
  showNav();
  if((['profile','home'].includes(page)&&isPublic())||(!isPublic()&&['review','wrong','saved','profile'].includes(page))){
    header();view.textContent='正在读取学习记录…';void refreshOverview(page);
  }else render();
  window.scrollTo(0,0);
}
function header(){
  const titles={quiz:'练习中',result:'练习结果',admin:'用户管理',adaptive:'自适应训练',continuePublic:'继续练习',saved:'收藏与笔记'};
  $('pageTitle').textContent=titles[page]||navs.find(([key])=>key===navKey(page))?.[1]||'学习中心';
}
function syncLabel(s){for(const id of ['sync','syncBtn']){const el=$(id);if(el.textContent!==s)el.textContent=s}}async function load(){if(!uid)return;events=await S.list(uid);d=M.derive(events)}async function add(kind,payload,refresh=true){if(!uid)throw Error('请登录');const id=uid;await S.add(id,{id:M.uuid(),kind,at:M.iso(),payload},local);if(id!==uid)return;await load();if(refresh)render();if(!local)void sync(false)}
async function sync(manual=false){if(!uid||local){if(manual)notice('当前学习记录保存在本机。');return}if(syncing)return;syncing=true;const id=uid,ep=epoch;try{const pending=(await S.list(id)).filter(x=>x.pending);let changed=pending.length>0;for(let i=0;i<pending.length;i+=50){const batch=pending.slice(i,i+50).map(({id,kind,at,payload})=>({id,kind,at,payload}));const ack=await C.rpc('study_push',{batch});if(ep!==epoch)return;await S.ack(id,ack)}let cursor=await S.cursor(id);for(let n=0;n<1000;n++){const rows=await C.rpc('study_pull',{after_seq:cursor});if(ep!==epoch)return;if(!rows.length)break;changed=true;cursor=Number(rows[rows.length-1].seq);await S.apply(id,rows,cursor);if(rows.length<500)break}if(ep!==epoch)return;await load();const remaining=events.filter(e=>e.pending).length;syncLabel(remaining?`${remaining} 条待同步`:'已同步');if(lastError.startsWith('同步'))notice('');if(!changed)return;if(page==='quiz'){if(current()?.done){page='result';render()}else if(currentQ()&&quizSignature!==signature())render()}else if(page!=='create'&&page!=='admin'&&!(page==='profile'&&document.activeElement?.tagName==='INPUT'))render();}catch(e){if(ep!==epoch)return;if(e.status===401||e.status===403){await exit(false);$('loginError').textContent='账号已失效或管理员撤销了权限，请联系管理员。';return}syncLabel('离线 / 待同步');notice('同步暂不可用；已保存到本机，恢复网络后重试。'+(manual?' '+e.message:''))}finally{syncing=false}}
function signature(){const s=current(),q=currentQ();return q?JSON.stringify([s.answers[q.id]?.eventId,s.drafts[q.id]||[],s.flags[q.id],s.done]):''}
async function enter(b,p,l){if(!Array.isArray(b.questions))throw Error('题库格式不正确');bank=b;profile=p;uid=p.uid;local=l;epoch++;await load();$('login').hidden=true;$('shell').hidden=false;$('name').textContent=p.name.slice(0,16);$('syncBtn').hidden=false;syncLabel(l?'本机记录':'连接云端…');if(!l){await sync();if(!uid)return;interval=setInterval(()=>sync(),15000)}if(!uid)return;go('home');if(!l)installWatermark(p.name)}
function installWatermark(name){watermark=document.createElement('div');watermark.id='watermark';watermark.setAttribute('aria-hidden','true');for(let i=0;i<32;i++){let s=document.createElement('span');s.textContent=name;watermark.append(s)}document.body.append(watermark)}
async function exit(remote=true){if(page==='quiz')await leaveClock();quizClock=null;epoch++;sessionStorage.removeItem('workspace-public-page');sessionStorage.removeItem('workspace-public-format');clearInterval(interval);if(remote&&!local)await C.logout();else C.clear();watermark?.remove();watermark=null;uid=bank=profile=run=null;events=[];d=M.derive([]);selected=[];volatileDrafts.clear();quizSignature='';quizBusy=false;reviewItem=null;revealed=false;view.replaceChildren();$('shell').hidden=true;$('login').hidden=false;$('code').value='';notice('');$('loginBtn').disabled=false;syncing=false}
$('loginStatus').textContent=C.enabled?'云端账号口令登录':'云端账号尚未启用。公开题库可从体验版进入，已取得本机加密文件的学员可打开私有题库。';$('demoBtn').hidden=!!C.enabled&&!NCLEX_CONFIG.allowDemo;$('showCode').onclick=()=>{$('code').type=$('code').type==='password'?'text':'password';$('showCode').textContent=$('code').type==='password'?'显示':'隐藏'};$('loginForm').onsubmit=async e=>{e.preventDefault();let code=$('code').value.trim();$('loginBtn').disabled=true;$('loginError').textContent='';try{let p,b;if(C.enabled){p=await C.login(code);const f=await NCLEXDataLoader.loadBankFile(null,true),slot=await NCLEXCrypto.unlockSlot(p.slot,code),k=await NCLEXCrypto.importRawKey(slot.dataKeyRaw);b=await NCLEXCrypto.decryptBank(k,f.bank);slot.dataKeyRaw.fill(0);await enter(b,p,false)}else{const f=await NCLEXDataLoader.loadBankFile(),u=await NCLEXCrypto.tryUnlock(f,code);if(!u)throw Error('口令错误');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u.name)))).map(x=>x.toString(16).padStart(2,'0')).join('');b=u.bank;u.dataKeyRaw.fill(0);await enter(b,{uid:'legacy-'+hash,name:u.name,admin:false},true)}}catch(e){C.clear();$('loginError').textContent='无法进入：'+(C.enabled?'请核对口令、账号权限、题库版本与网络。':'请检查本机授权题库是否已发布，以及口令是否匹配。')}finally{code='';$('code').value='';$('code').type='password';$('showCode').textContent='显示';$('loginBtn').disabled=false}};$('demoBtn').onclick=()=>enterPublic();$('theme').onclick=theme;$('logout').onclick=async()=>{if(events.some(e=>e.pending)&&!confirm('仍有未同步记录，退出后保存在本机，下次同账号可补传。确定退出？'))return;await exit()};window.addEventListener('online',()=>sync());window.addEventListener('focus',()=>{if(uid&&!local)void sync()});
function dashboard(){const s=M.stats(qs(),d),active=[...d.sessions.values()].filter(r=>!r.done).sort((a,b)=>b.at.localeCompare(a.at));const shortcuts=[['traditional','01','传统题型','按学科练习'],['ngn','02','新题型（NGN）','NGN 新题型'],['review','04','智能复习','今日智能复习'],['resources','05','学习资料库','单词 / 词根词缀 / 知识点'],['profile','06','个人','学习表现与账号设置']];return `<div class="welcome"><div><span class="eyebrow">个人学习计划</span><h2>欢迎，${E(profile.name)}.</h2><p>练习、复习、巩固。让每一次答题都留下记录。</p></div>${btn('开始练习 →','create','class="primary"')}</div><div class="stats-grid">${stat('累计答题',s.total,'累计答题（含复习）')}${stat('首次正确率',percent(s.first),'首次正确率')}${stat('到期复习',s.due,'到期复习')}${stat('题库覆盖率',qs().length?Math.round(s.unique/qs().length*100)+'%':'—','题库覆盖率')}</div><div class="two-col">${panel(title('每日目标','每日目标')+`<div class="goal"><strong>${s.today} / ${d.goal}</strong><span>题</span></div>${bar(s.today/d.goal*100)}<p class="muted">${s.today>=d.goal?'今日目标已完成':'剩余 '+(d.goal-s.today)+' 道题'}</p>${btn('调整目标','profile','class="secondary"')}`)}${panel(title('继续练习','继续练习')+(active.length?active.slice(0,3).map(r=>`<div class="line"><div><strong>${E(r.mode==='tutor'?'教学模式':'考试模式')} · ${r.ids.length} 道题</strong><small>${Object.keys(r.answers).length} 道已提交</small></div>${btn('继续练习 →','resume',`data-run="${E(r.run)}" class="secondary"`)}</div>`).join(''):empty('暂无未完成练习')))}</div><div class="section-head"><h2>学习功能</h2></div><div class="module-grid">${shortcuts.map(([a,n,t,c])=>`<button class="panel module" data-action="${a}"><span class="module-num">${n}</span><strong>${E(t)}</strong><small>${E(c)}</small><span class="module-arrow">↗</span></button>`).join('')}</div>${local?panel('<p class="muted">当前为本机学习模式；云端同步尚未启用。</p>'):''}`}
function create(){if(uid==='demo-local-v5')return panel(title('题库练习','选择题型')+`<div class="module-grid"><button class="panel module" data-action="traditional"><strong>传统题型</strong><small>基础、成人、儿童、妇产科、精神科、药理学</small></button><button class="panel module" data-action="ngn"><strong>新题型（NGN）</strong><small>连续病例、蝴蝶题、趋势题等</small></button></div>`);const o=createOpts;const branches=[['Traditional','传统题型','按学科练习'],['NGN','新题型（NGN）','新一代题型']];const n=f=>qs().filter(q=>M.fmt(q)===f).length;return panel(title('题库练习','题库练习','先选择题型，再开始练习。')+(uid==='demo-local-v5'?`<div class="line"><div><strong>NGN 专项体验</strong><small>150 道原创题 · 9 组连续病例 · 个性化自适应训练</small></div>${btn('进入练习 →','ngnDemo','class="primary"')}</div>`:'')+`<div class="qbank-tree">${branches.map(([f,en,cn])=>{const active=o.format===f;const count=n(f);return `<section class="qbank-branch ${active?'expanded':''}"><button type="button" class="qbank-branch-head" data-action="chooseFormat" data-format="${f}" aria-expanded="${active}"><span><strong>${en}</strong><small>${cn} · ${count} 题</small></span><span aria-hidden="true">${active?'−':'+'}</span></button>${active?`<div class="qbank-children"><div class="qbank-node"><label>练习模式<select id="mode">${option('tutor','教学模式（即时解析）',o.mode)}${option('timed','考试模式（交卷后解析）',o.mode)}</select></label></div><div class="qbank-node"><label>题量<input id="count" type="number" min="1" max="150" value="${o.count}"></label><small class="muted">本类可用 ${count} 题；NGN 病例组整组纳入。</small></div><div class="qbank-node">${btn('开始练习','start','class="primary" '+(count?'':'disabled'))}</div></div>`:''}</section>`}).join('')}</div>`,'wide')}
async function start(opts=createOpts){let items=opts.ids?opts.ids.map(id=>qmap().get(id)).filter(Boolean):M.select(qs(),d,{...opts,random:!['smart','due','incorrect'].includes(opts.pool)});if(!items.length){notice('当前筛选没有可用题目');return}const all=qs();const included=new Set(items.map(q=>q.id));for(const q of items.slice())if(q.caseId)for(const c of all.filter(x=>x.caseId===q.caseId))included.add(c.id);const ordered=[];for(const q of items){if(q.caseId){for(const c of all.filter(x=>x.caseId===q.caseId))if(!ordered.includes(c.id))ordered.push(c.id)}else if(!ordered.includes(q.id))ordered.push(q.id)}run=M.uuid();index=0;await add('start',{run,ids:ordered,mode:opts.mode||'tutor',format:opts.format||'all',position:0},false);beginClock(current());go('quiz')}
function currentSelected(q,s){return s.answers[q.id]?.selected||volatileDrafts.get(s.run+'|'+q.id)||s.drafts[q.id]||[]}
function images(arr){return (Array.isArray(arr)?arr:[]).filter(x=>typeof x==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x)).map(x=>`<img class="study-image" src="${E(x)}" alt="题目资料图片" loading="lazy">`).join('')}
function choices(q,a,locked){const attrs=locked?'disabled':'';if(['MATRIX','BOWTIE','CLOZE'].includes(q.type))return `<div class="${q.type==='BOWTIE'?'bowtie':'matrix'}">${(q.rows||[]).map(r=>`<fieldset><legend>${E(r.label)}</legend>${q.type==='CLOZE'?`<select data-row="${E(r.id)}" ${attrs}><option value="">请选择</option>${r.options.map(o=>option(o.id,o.label,a.find(x=>x.startsWith(r.id+':'))?.split(':')[1]||'')).join('')}</select>`:r.options.map(o=>{const val=r.id+':'+o.id;return `<label class="choice"><input type="${r.multiple?'checkbox':'radio'}" name="row-${E(r.id)}" data-choice="${E(val)}" data-row-id="${E(r.id)}" ${a.includes(val)?'checked':''} ${attrs}><span>${E(o.label)}</span></label>`}).join('')}</fieldset>`).join('')}</div>`;if(q.type==='ORDER')return `<div class="order-list"><p class="muted">按正确顺序点击选项。${locked?'':'点击清空可重新排序。'}</p>${q.options.map((x,i)=>{const v=String.fromCharCode(65+i),pos=a.indexOf(v);return btn(`${pos>=0?`<b>${pos+1}.</b> `:''}${E(x)}`,'order',`data-val="${v}" class="choice ${pos>=0?'chosen':''}" ${attrs}`)}).join('')}${btn('清空顺序','clearOrder',`class="secondary" ${attrs}`)}</div>`;const multi=q.type==='SATA'||q.type==='HIGHLIGHT'||q.multiple;return q.options.map((x,i)=>{const v=String.fromCharCode(65+i);return `<label class="choice ${a.includes(v)?'chosen':''}"><input type="${multi?'checkbox':'radio'}" name="option" data-choice="${v}" ${a.includes(v)?'checked':''} ${attrs}><span class="letter">${v}</span><span>${E(x)}</span></label>`}).join('')}
function feedback(q,a){const correct=['MATRIX','BOWTIE','CLOZE'].includes(q.type)?(q.rows||[]).map(r=>`${r.label}: ${(r.correct||[]).map(id=>r.options.find(o=>o.id===id)?.label||id).join(', ')}`).join(' / '):(q.correct||[]).join(', ');return `<div class="feedback ${a.correct?'good':'bad'}"><strong>${a.correct?'正确':'待巩固'} · ${a.score}/${a.max}</strong><p>你的答案：${E((a.selected||[]).join(', ')||'—')}</p>${a.version!==(q.version||1)?'<p class="muted">该题版本已更新，历史得分按作答时版本记录；以下为当前版解析。</p>':''}<p>正确答案：${E(correct)}</p><p class="preserve">${E(q.rationale||'暂无解析')}</p>${images(q.rationaleImages)}${!a.correct?`<label>错误原因<select data-reason="1" data-event="${E(a.eventId)}"><option value="">未标记</option>${Object.entries(reasonNames).map(([k,v])=>option(k,v,a.reason)).join('')}</select></label>`:''}<label>熟悉度<select data-familiarity="1" data-event="${E(a.eventId)}"><option value="">自动判断（默认）</option>${[['unfamiliar','完全不熟悉'],['uncertain','不确定 / 吃力'],['familiar','熟悉 / 已理解']].map(([k,v])=>option(k,v,a.familiarity)).join('')}</select></label></div>`}
function linked(q,k,label){const key=k==='vocabulary'?'vocabIds':k==='roots'?'rootIds':'knowledgeIds';const ids=q[key]||[];const arr=resources(k).filter(x=>ids.includes(x.id));return `<div class="resource-group"><h3>${E(label)}</h3>${arr.length?arr.map(x=>`<details><summary>${E(x.front)}</summary><p class="preserve">${E(x.back)}</p>${images(x.images)}${btn('加入复习 / Again','linkedReview',`data-kind="${k}" data-id="${E(x.id)}" class="secondary"`)}</details>`).join(''): '<p class="muted small">暂无关联资料</p>'}</div>`}
function quiz(){const s=current(),q=currentQ();if(!s)return empty('练习记录不存在');if(s.done){quizClock=null;page='result';return results()}if(quizClock?.paused)return panel('<h2>练习已暂停</h2>'+clockBar()+btn('继续练习','unpause','class="primary"')+btn('退出练习','leave','class="secondary"'));if(!q)return panel(empty('该题已移除或未载入，可跳过。')+btn('下一题','next')+btn('交卷','finish'));const a=s.answers[q.id],locked=!!a,sel=selected=currentSelected(q,s).slice();quizSignature=signature();const caseData=(bank.cases||[]).find(c=>c.id===q.caseId);const exhibits=[...(caseData?.exhibits||[]),...(q.exhibits||[])];return `<div class="quiz-top"><div><span class="pill">${E(M.fmt(q))} · ${E(q.type)}</span><span class="muted small"> ${E(s.mode==='timed'?'考试模式':'教学模式')} · ${index+1}/${s.ids.length}</span></div><div>${clockBar()} ${btn('暂停','pause','class="secondary"')} ${btn('☆ 收藏','bookmark',`data-id="${E(q.id)}" class="${d.bookmarks.get(q.id)?'primary':'secondary'}"`)} ${btn(s.flags[q.id]?'⚑ 已标记':'⚑ 标记','flag','class="secondary"')}</div></div><div class="quiz-grid"><aside class="panel navigator"><h3>题号导航</h3><div class="numbers">${s.ids.map((id,i)=>btn(String(i+1),'jump',`data-index="${i}" class="${i===index?'current ':''}${s.answers[id]?'answered ':''}${s.flags[id]?'flagged':''}"`)).join('')}</div><small class="muted">已提交 ${Object.keys(s.answers).length}/${s.ids.length}</small>${btn('退出练习','leave','class="secondary"')}</aside><section class="panel question"><p class="eyebrow">第 ${index+1} · ${E(q.category||'')}</p>${caseData?`<h3>${E(caseData.title||'Case study')}</h3><p class="preserve">${E(caseData.stem||'')}</p>`:''}${exhibits.length?`<div class="exhibits">${exhibits.map(x=>`<details><summary>${E(x.title)}</summary><p class="preserve">${E(x.text)}</p>${images(x.images)}</details>`).join('')}</div>`:''}<h2 class="stem preserve">${E(q.stem)}</h2>${images(q.images)}<div id="choices">${choices(q,sel,locked)}</div>${a&&s.mode==='tutor'?feedback(q,a):''}${a&&s.mode==='timed'?'<p class="muted">已提交。交卷后显示得分和解析。</p>':''}<div class="quiz-actions">${btn('← 上一题','prev',`class="secondary" ${index===0?'disabled':''}`)}${btn('提交','submit',`class="primary" ${locked?'disabled':''}`)}${btn('下一题 →','next',`class="secondary" ${index>=s.ids.length-1?'disabled':''}`)}${btn('交卷','finish','class="secondary"')}</div></section><aside class="panel companion"><h3>学习辅助</h3><p class="muted small">关联学习资源</p>${s.mode==='timed'?'交卷后开放解析与关联资料。':a?linked(q,'vocabulary','单词')+linked(q,'roots','词根词缀')+linked(q,'knowledge','知识点'):'提交本题后显示关联资源。'}</aside></div>`}
function results(){const s=current();if(!s)return empty();const a=Object.values(s.answers),score=a.reduce((n,x)=>n+x.score,0),max=a.reduce((n,x)=>n+x.max,0);return panel(title('练习结果','练习结果')+`<div class="stats-grid">${stat('已作答',a.length+'/'+s.ids.length,'已作答')}${stat('得分',max?score+'/'+max:'—','已作答题得分')}${stat('正确率',a.length?Math.round(a.filter(x=>x.correct).length/a.length*100)+'%':'—','整题正确率')}${stat('未作答',s.ids.length-a.length,'未答（不计错题）')}</div>${btn('返回学习首页','home','class="primary"')}<div class="result-list">${s.ids.map(id=>{const q=qmap().get(id),x=s.answers[id];return `<details><summary>${E(q?.id||id)} · ${x?(x.correct?'正确':'错题集'):'未作答'}</summary>${q?`<p class="preserve">${E(q.stem)}</p>${x?feedback(q,x)+linked(q,'vocabulary','单词')+linked(q,'roots','词根词缀')+linked(q,'knowledge','知识点'):''}`:'题目已移除'}</details>`}).join('')}</div>`)}
function questionList(kind){const accuracy=M.personalAccuracy(d);let all=M.ranked(qs().filter(q=>kind==='saved'?d.bookmarks.get(q.id):M.personalizedMastery(d.byQ.get(q.id),d).wrong),d);if(filter!=='all')all=all.filter(q=>M.fmt(q)===filter);return panel(title(kind==='saved'?'收藏本':'错题集',kind==='saved'?'收藏本':'错题集',kind==='saved'?'永久保留收藏与个人笔记，取消收藏不删除笔记。':'掌握后自动退出活动错题集，历史记录保留；按个性化优先级排序。')+`<div class="row-wrap"><label>题型<select id="listFilter">${['all','Traditional','NGN'].map(x=>option(x,x,filter)).join('')}</select></label>${btn('练习当前题集','listPractice','class="primary"')}</div>${all.length?all.map(q=>{const h=d.byQ.get(q.id)||[],m=M.personalizedMastery(h,d);return `<div class="line"><div><span class="pill">${E(M.fmt(q))} · ${E(q.type)}</span><strong>${E(q.id)} · ${E(q.stem.slice(0,100))}</strong><small>${h.length} 次练习 · ${h.filter(x=>!x.correct).length} 次错误 · ${E(m.label)}${m.due?' · 下次复习 '+E(new Date(m.due).toLocaleString()):''}</small>${kind==='saved'?`<label>个人笔记<textarea data-note-q="${E(q.id)}" rows="3" maxlength="8000" placeholder="写下你的笔记">${E(d.notes.get(q.id)||'')}</textarea></label><small class="muted">输入后自动保存；可使用设备键盘自带的语音输入功能。</small>`:''}</div>${btn('练习','one',`data-id="${E(q.id)}" class="secondary"`)}${btn(d.bookmarks.get(q.id)?'★':'☆','bookmark',`data-id="${E(q.id)}" class="secondary"`)}</div>`}).join(''):empty('暂无符合条件的题目')}`)}
function review(){const fit=M.fitMemory(d);const due=qs().filter(q=>M.personalizedMastery(d.byQ.get(q.id),d).isDue),weak=qs().filter(q=>{let m=M.personalizedMastery(d.byQ.get(q.id),d);return m.wrong&&m.streak<3});return `<div class="two-col">${panel(title('今日复习','今日复习')+`<div class="goal"><strong>${due.length}</strong><span>道题待复习</span></div><p class="muted">采用 FSRS 4.5 记忆模型，结合错误严重度与历史表现；掌握后仍按间隔复习。</p><p class="muted">${fit.trained?'个人记忆参数已拟合 · '+fit.n+' 次有效复测':'默认参数 · '+fit.n+'/20 次有效复测（需至少3次成功及3次失败）'}</p>${btn('开始到期复习','due','class="primary"')}`)}${panel(title('个性化训练','个性化训练')+`<div class="goal"><strong>${weak.length}</strong><span>道薄弱题</span></div><p class="muted">优先到期题、记忆薄弱题与薄弱知识分类；按个人表现动态调整。</p>${btn('开始智能练习','smart','class="primary"')}`)}</div>${panel(title('知识复习','知识复习')+['vocabulary','roots','knowledge'].map(k=>{const arr=resources(k),n=arr.filter(x=>!d.cards.get(k+'|'+x.id)||Date.parse(d.cards.get(k+'|'+x.id).due)<=Date.now()).length;return `<div class="line"><div><strong>${{vocabulary:'单词',roots:'词根词缀',knowledge:'知识点'}[k]}</strong><small>${n} 待学习 / 复习 · ${arr.length} 个条目</small></div>${btn('复习 →','library',`data-kind="${k}" class="secondary"`)}</div>`}).join(''))}`}
const rootCategories={all:'全部',prefix:'Prefix',root:'Root',suffix:'Suffix'};
const rootOrders={ordered:'顺序',random:'乱序'};
let rootCategory='all', rootOrder='ordered';
function rootReviewOptions(){
  const select=(name,label,choices,value)=>`<label>${label}<select data-root-setting="${name}">${Object.entries(choices).map(([key,text])=>option(key,text,value)).join('')}</select></label>`;
  return '<div class="row-wrap">'+select('category','分类',rootCategories,rootCategory)+select('order','学习模式',rootOrders,rootOrder)+'</div>';
}
function rootReviewCards(cards){
  return cards.filter(card=>rootCategory==='all'||card.category===rootCategory)
    .sort((a,b)=>(a.order??Infinity)-(b.order??Infinity));
}
function shuffleDueCards(due){
  for(let i=due.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [due[i],due[j]]=[due[j],due[i]];
  }
}
function library(cardsOnly=false){const kinds={vocabulary:'单词',roots:'词根词缀',knowledge:'知识点'},isRoots=reviewKind==='roots',all=resources(reviewKind),arr=isRoots?rootReviewCards(all):all,due=arr.filter(x=>!d.cards.get(reviewKind+'|'+x.id)||Date.parse(d.cards.get(reviewKind+'|'+x.id).due)<=Date.now());if(isRoots&&rootOrder==='random')shuffleDueCards(due);const item=arr.find(x=>x.id===reviewItem)||due[0]||null;reviewItem=item?.id||null;return panel((cardsOnly?'':title('学习资料库','学习资料库','独立复习单词、词根词缀和知识点。支持主动回忆和间隔复习；资料由管理员导入。')+`<div class="tabs">${Object.entries(kinds).map(([k,v])=>btn(v,'library',`data-kind="${k}" class="${k===reviewKind?'primary':'secondary'}"`)).join('')}</div>`)+(isRoots?rootReviewOptions():'')+`<p class="muted">${due.length} 待复习 / ${arr.length} 总条目</p>${item?`<div class="flash"><span class="eyebrow">主动回忆</span><h2>${E(item.front)}</h2>${revealed?`<p class="preserve">${E(item.back)}</p>${images(item.images)}<div class="tabs">${['again','hard','good','easy'].map(x=>btn(x==='again'?'重来':x==='hard'?'困难':x==='good'?'掌握':'简单','rate',`data-rating="${x}" class="secondary"`)).join('')}</div>`:btn('显示答案','reveal','class="primary"')}</div>`:empty(all.length?'当前复习已完成，暂无待复习卡片':'暂无导入资料；页面和复习逻辑已准备好。')}${arr.length?`<details><summary>浏览条目</summary><input id="searchResource" placeholder="搜索当前资料库" autocomplete="off"><div id="resourceList">${arr.map(x=>`<div class="line resource-item" data-search="${E((x.front+' '+x.back).toLowerCase())}"><span>${E(x.front)}</span>${btn('打开','openResource',`data-id="${E(x.id)}" class="secondary"`)}</div>`).join('')}</div></details>`:''}`)}
function profilePage(){return PracticeReport.html(qs(),d,events)+panel(title('账号设置','账号设置')+`<div class="line"><div><strong>${E(profile.name)}</strong><small>${local?'本机账号（不支持跨设备同步）':'云端账号 · 同口令多设备登录'}</small></div><span class="pill">${profile.admin?'用户管理':'学员'}</span></div><label>每日目标 · 每日题量<input id="goal" type="number" min="1" max="300" value="${d.goal}"></label><p class="small muted">修改目标后自动更新。</p><hr><h3>学习数据</h3><p class="muted">${local?'已提交答案自动保存在本机。':'学习记录自动同步，无需手动保存。'} ${events.filter(x=>x.pending).length?events.filter(x=>x.pending).length+' 条记录等待网络同步。':''}</p><div class="row-wrap">${profile.admin?btn('用户管理','admin','class="secondary"'):''}${btn('退出','logout','class="secondary"')}</div>`)}
function adminPage(){if(!profile.admin||local)return empty('仅授权管理员可访问');return panel(title('用户管理','用户管理','云端权限实时核验。新增、删除、轮换口令由本地管理员工具完成。')+btn('刷新用户','adminRefresh','class="primary"')+'<div id="adminUsers">'+empty('点击刷新读取真实账号')+'</div>')}
async function adminRefresh(){const rows=await C.rpc('study_admin_list');const el=$('adminUsers');if(!el)return;el.innerHTML=rows.map(p=>`<div class="line"><div><strong>${E(p.name)} ${p.admin?'· 管理员':''}</strong><small>${E(p.uid)} · ${p.active?'已启用':'已冻结'}</small></div>${p.admin?'':btn(p.active?'冻结':'恢复','adminActive',`data-id="${E(p.uid)}" data-active="${!p.active}" class="secondary"`)}</div>`).join('')||empty()}
let demoFormat='all';function isPublic() { return uid === PracticeRecords.uid; }

async function enterPublic(restore = false) {
  const button = $('demoBtn');
  if (button.disabled || button.hidden) return;
  button.disabled = true;
  $('loginError').textContent = '';
  const requested = restore ? sessionStorage.getItem('workspace-public-page') : 'home';
  const format = restore ? sessionStorage.getItem('workspace-public-format') : 'all';
  try {
    await PracticeRecords.migrate();
    const catalog = await PublicBank.catalog();
    await enter({questions:catalog.items, roots:window.ROOT_CARDS}, {uid:PracticeRecords.uid,name:'体验学员',admin:false}, true);
    demoFormat = ['ngn','traditional'].includes(format) ? format : 'all';
    const allowed = ['create','ngnDemo','review','wrong','saved','stats','profile','resources','adaptive','continuePublic'];
    if (allowed.includes(requested)) go(requested);
  } catch (error) {
    $('loginError').textContent = '读取题库或学习记录失败，请重试。' + error.message;
  } finally {
    button.disabled = false;
  }
}

async function refreshOverview(requested) {
  const token = epoch;
  try {
    const snapshot=isPublic()?await PracticeRecords.load():null;
    const latest=snapshot?.events||await S.list(uid);
    if(epoch!==token || page!==requested)return;
    events=latest;
    d=snapshot?.derived||M.derive(latest);
    render();
  } catch (error) { if (epoch === token) notice('读取学习记录失败，请重试。'); }
}

const publicViews = {wrong:'wrong', saved:'saved', review:'review', adaptive:'adaptive', continuePublic:'resume'};
function ngnDemo() {
  const params = new URLSearchParams({embedded:'1', format:page==='ngnDemo'?demoFormat:'all'});
  if (publicViews[page]) params.set('view',publicViews[page]);
  if(['review','wrong','saved'].includes(page)){
    if(reviewScope.section)params.set('section',reviewScope.section);
    if(reviewScope.topic)params.set('topic',reviewScope.topic);
  }
  return '<iframe id="ngnDemoFrame" class="practice-frame" title="护理题库练习" src="ngn.html?'+E(params.toString())+'"></iframe>';
}

function publicHome() {
  const items = qs();
  const ids = new Set(items.map(q=>q.id));
  const attempts = d.attempts.filter(a=>ids.has(a.q));
  const history = [...d.byQ].filter(([id])=>ids.has(id));
  const due = history.filter(([,h])=>M.personalizedMastery(h,d).isDue).length;
  const today = attempts.filter(a=>new Date(a.at).toDateString()===new Date().toDateString()).length;
  const lastRun = sessionStorage.getItem('practice-run') || localStorage.getItem('practice-last-run');
  const paused = events.find(event=>event.kind==='practiceState' && event.payload.run===lastRun)?.payload;
  const studyModules = [
    ['traditional','传统题库',items.filter(q=>q.format==='Traditional').length+' 题 · 六门护理学科'],
    ['ngn','NGN 新题库',items.filter(q=>q.format==='NGN').length+' 题 · 病例与独立题'],
    ['adaptive','自适应训练','根据首次作答选择新题'],
    ['review','智能复习',due+' 题到期'],
    ['resources','学习资料','词汇、手册与教学资料'],
    ['profile','个人','学习表现与账号设置']
  ];
  const resume = paused && !paused.done && paused.pos < paused.ids.length
    ? '<div class="public-resume"><strong>'+E(paused.mode==='exam'?'考试模式':'教学模式')+'</strong><span>已作答 '+E(paused.results?.length||0)+' 题</span>'+btn('继续练习','continuePublic','class="secondary"')+'</div>'
    : '<p class="muted">暂无未完成练习。</p>';
  return '<div class="welcome"><div><h2>今日学习</h2><p>已练习 '+history.length+' / '+items.length+' 道题</p></div>'+btn('开始练习','create','class="primary"')+'</div>'+
    '<div class="stats-grid public-metrics">'+stat('累计作答',attempts.length,'含复习')+stat('累计正确率',attempts.length?(100*attempts.filter(a=>a.correct).length/attempts.length).toFixed(1)+'%':'—','含复习')+stat('待复习',due,'道题')+stat('今日进度',today+' / '+d.goal,'每日题量目标')+'</div>'+
    '<h2 class="modules-title">练习与复习</h2><div class="module-grid public-starts">'+studyModules.map(([action,label,detail])=>'<button class="panel module" data-action="'+action+'"><strong>'+E(label)+'</strong><small>'+E(detail)+'</small></button>').join('')+'</div>'+
    '<div class="two-col">'+panel('<h2>继续练习</h2>'+resume)+panel('<h2>智能复习</h2><p class="muted">根据当前错题和到期状态安排复测。</p>'+btn('进入复习','review','class="secondary"'))+'</div>'+
    panel('<h2>私有题库</h2><div class="entry-links"><a href="owner.html">本机题库加密工具</a><a href="private-study.html">打开私有题库</a></div>');
}
function renderAccountReview(){
  const questions=qs();
  PracticeMenu.render({root:view,bank:questions,derived:d,events,initialView:page,
    initialSection:reviewScope.section,initialTopic:reviewScope.topic,reviewOnly:true,
    start:({ids})=>start({ids,mode:'tutor'}),
    toggleBookmark:id=>add('bookmark',{q:id,value:!d.bookmarks.get(id)},false),
    saveNote:(id,text)=>add('note',{q:id,text},false),
    getQuestion:async id=>{
      const q=qmap().get(id);
      const rows=q.rows||[{label:'',options:(q.options||[]).map((label,i)=>({id:String.fromCharCode(65+i),label})),correct:q.correct||[]}];
      return {stem:q.stem,records:(q.exhibits||[]).map(x=>[x.title,x.text]),
        parts:rows.map(r=>({label:r.label,options:r.options.map(o=>o.label),keys:r.options.flatMap((o,i)=>r.correct?.includes(o.id)?[i]:[])})),
        why:q.rationale};
    }
  });
}
let resourceSection='';
const resourceEntries={
  roots:['医学英语词根词缀记忆','主动回忆 · Anki间隔复习','M3 5h14v12H3z M7 19h14V9 M7 9h6 M7 13h4'],
  knowledge:['护理知识点','NCLEX-RN核心知识与临床护理','M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14'],
  rn:['RN报考流程','NCSBN · NYSED官方指南','M9 4h9a2 2 0 0 1 2 2v14H4V6a2 2 0 0 1 2-2h3 M9 3h6v4H9z M8 11h8 M8 15h8'],
  pdf:['PDF资料','护理教材与学习文档','M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6']
};
function resourceDirectory(section){
  return ResourceCatalog.groups[section].map(([title,ids])=>
    `<details class="study-resource-group"><summary>${E(title)} <small>${ids.length} 项</small></summary><ul>
    ${ids.map(id=>{
      const r=ResourceCatalog.byId.get(id);
      return `<li><h3>${E(r.name)}</h3><p>${E(r.description)}</p>
        <small>${E(r.category)} · 来源 ${E(r.source)}</small>
        ${r.url?`<a href="${E(r.url)}" target="_blank" rel="noopener noreferrer">查看官方资料</a>`:'<small>待导入</small>'}</li>`;
    }).join('')}</ul></details>`).join('');
}
function publicResources(){
  const icon=(path,size)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  if(resourceSection){
    const [label]=resourceEntries[resourceSection];
    const content=resourceSection==='roots'&&resources('roots').length ? library(true) : resourceSection==='roots'?'<p class="study-resource-empty">闪卡待导入</p>':'';
    return `<section class="study-resource-list">${btn(icon('M14 6l-6 6 6 6',16)+'返回学习资料','resourceBack','class="study-resource-back"')}<h2>${label}</h2>${content}${resourceDirectory(resourceSection)}</section>`;
  }
  return '<section class="study-resource-list" aria-label="学习资料">'+Object.entries(resourceEntries).map(([key,[label,description,path]])=>
    btn(`<span class="study-resource-icon">${icon(path,22)}</span><span class="study-resource-text"><strong>${label}</strong><small>${description}</small></span><span class="study-resource-arrow">${icon('M9 6l6 6-6 6',16)}</span>`,
      'resourceOpen',`class="study-resource-row" data-kind="${key}"`)).join('')+'</section>';
}
window.addEventListener('message',e=>{const frame=document.getElementById('ngnDemoFrame');if(!frame||e.origin!==location.origin||e.source!==frame.contentWindow)return;if(e.data?.type==='ngn-demo-height'&&Number.isFinite(e.data.height)&&e.data.height>0&&e.data.height<200000)frame.style.height=Math.max(420,Math.ceil(e.data.height)+24)+'px';if(e.data?.type==='ngn-exit-home'){go('home');return}if(e.data?.type==='ngn-scroll-top')frame.scrollIntoView({block:'start'})});function render(){if(!uid)return;header();const f={home:dashboard,create,ngnDemo,quiz,result:results,wrong:()=>questionList('wrong'),saved:()=>questionList('saved'),review,resources:reviewScope.legacyLibrary?library:publicResources,profile:profilePage,admin:adminPage}[page]||dashboard;const publicPage = isPublic() && (page==='home' ? publicHome : page==='resources' ? publicResources : publicViews[page] ? ngnDemo : null);
if(!isPublic() && ['review','wrong','saved'].includes(page))renderAccountReview();
else view.innerHTML=(publicPage||f)();
if(page==='profile')PracticeReport.bind(view,(section,topic)=>go('review',{section,topic}));
showNav();if(page==='quiz')updateTimer()}
// Elapsed time is accumulated only while this learner is in the question view.
// Keep a synchronous device checkpoint for pagehide and an event checkpoint for sync.
let quizClock=null;
function clockText(ms) {
  const seconds=Math.floor(Math.max(0,ms||0)/1000), minutes=Math.floor(seconds/60);
  const two=n=>String(n).padStart(2,'0');
  return (minutes>=60?Math.floor(minutes/60)+':':'')+two(minutes%60)+':'+two(seconds%60);
}
function clockBar() {
  return '<span class="quiz-clocks"><span>本题用时 <b id="questionClock">00:00</b></span><span>总用时 <b id="totalClock">00:00</b></span></span>';
}
function clockKey() { return 'nclex-clock-v1/'+encodeURIComponent(uid)+'/'+encodeURIComponent(run); }
function readClock(session) {
  let saved=null;
  try { saved=JSON.parse(localStorage.getItem(clockKey())); } catch {}
  // Compare the local crash checkpoint with durable events from other devices.
  for(const row of events) {
    const remote=row.kind==='position' && row.payload.run===run && row.payload.clock;
    if(remote && (!saved || remote.savedAt>saved.savedAt)) saved=remote;
  }
  if(saved && Number.isFinite(saved.total) && saved.total>=0 && saved.questions &&
      typeof saved.questions==='object' && Number.isInteger(saved.position)) return saved;
  const questions=Object.fromEntries(Object.entries(session.answers).map(([id,a])=>[id,Math.max(0,Number(a.seconds)||0)*1000]));
  return {total:Object.values(questions).reduce((a,b)=>a+b,0),questions,position:session.position||0};
}
function beginClock(session, saved=readClock(session)) {
  quizClock={total:saved.total, questions:{...saved.questions}, started:window.performance.now(), paused:false};
}
function snapshotClock() {
  const c=quizClock;
  if(!c)return null;
  const now=window.performance.now(), elapsed=c.started==null?0:Math.max(0,now-c.started);
  const session=current(), questionId=session?.ids[index], questions={...c.questions};
  if(questionId && !session.answers[questionId]) questions[questionId]=(questions[questionId]||0)+elapsed;
  return {total:c.total+elapsed,questions,position:index,savedAt:Date.now()};
}
function rememberClock(snapshot) {
  if(!snapshot)return;
  try{localStorage.setItem(clockKey(),JSON.stringify(snapshot));}catch{}
}
function settleClock() {
  const snapshot=snapshotClock();
  if(snapshot){Object.assign(quizClock,{total:snapshot.total,questions:snapshot.questions,started:null});rememberClock(snapshot);}
  return snapshot;
}
async function saveClock(snapshot) {
  if(snapshot)await add('position',{run,position:snapshot.position,clock:snapshot},false);
}
async function leaveClock() {
  if(!quizClock)return;
  const saved=settleClock();quizClock=null;
  try{await saveClock(saved);}catch(error){notice('计时同步记录写入失败：'+error.message);}
}
function updateTimer() {
  if(page!=='quiz'||!quizClock)return;
  const snapshot=snapshotClock(),qid=current()?.ids[index],total=$('totalClock'),per=$('questionClock');
  if(total)total.textContent=clockText(snapshot.total);
  if(per)per.textContent=clockText(snapshot.questions[qid]);
  if(!quizClock.paused)rememberClock(snapshot);
}
setInterval(updateTimer,1000);
function suspendView() {
  if(page!=='quiz'||!quizClock||quizClock.paused)return;
  const saved=settleClock();quizClock.paused=true;
  saveClock(saved).catch(error=>notice(error.message));
  render();
}
window.addEventListener('pagehide',suspendView);
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendView();});
async function saveDraft(a){
  const q=currentQ(),s=current();if(!q||!s||s.answers[q.id]||s.done||quizClock?.paused)return;
  selected=a.slice();volatileDrafts.set(run+'|'+q.id,selected.slice());quizSignature=signature();
  await add('draft',{run,q:q.id,selected:a.slice()},false);
}
async function move(i){
  const s=current();if(!s||i<0||i>=s.ids.length||i===index||quizBusy||quizClock?.paused)return;
  settleClock();index=i;quizClock.started=window.performance.now();
  const saved=snapshotClock();rememberClock(saved);render();await saveClock(saved);
}
async function doSubmit(){
  if(quizBusy||quizClock?.paused)return;
  const q=currentQ(),s=current();if(!q||!s||s.answers[q.id]||!selected.length){notice('请先选择答案');return}
  quizBusy=true;
  const c=quizClock, id=run, snap=settleClock();
  try {
    const a=selected.slice(),g=M.grade(q,a);
    await add('answer',{run:id,q:q.id,version:q.version||1,selected:a,...g,seconds:Math.round((snap.questions[q.id]||0)/1000)},false);
    volatileDrafts.delete(id+'|'+q.id);notice('');
  } finally {
    if(quizClock===c && !c.paused)c.started=window.performance.now();
    quizBusy=false;render();
  }
}
async function openRun(id){
  const s=d.sessions.get(id);if(!s)return;run=id;
  const saved=readClock(s);
  index=Math.min(s.ids.length-1,Math.max(0,saved.position));
  if(!saved.savedAt && s.answers[s.ids[index]]&&!s.done){const n=s.ids.findIndex(x=>!s.answers[x]);if(n>=0)index=n;}
  if(!s.done)beginClock(s,saved);
  go(s.done?'result':'quiz');
}

async function legacyImport(){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(profile.name)))).map(x=>x.toString(16).padStart(2,'0')).join('');const old=JSON.parse(localStorage.getItem('nclex-progress-'+hash)||'{}');const items=Object.entries(old).filter(([id,x])=>qmap().has(id)&&typeof x.correct==='boolean');if(!items.length){notice('本机没有与当前姓名、题目 ID 匹配的 v4 记录');return}if(!confirm(`导入 ${items.length} 条旧记录？旧版仅保存最后一次对错，无法恢复完整历史。`))return;const stable=async str=>{const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str)))).map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20)};const r=await stable(uid+'v4-import');for(const [q,x] of items){const id=await stable(uid+'v4'+q);if(events.some(e=>e.id===id))continue;await S.add(uid,{id,kind:'answer',at:Number.isFinite(Date.parse(x.at))?new Date(x.at).toISOString():M.iso(),payload:{run:r,q,version:1,selected:[],score:x.correct?1:0,max:1,correct:x.correct,seconds:0,legacy:true}},local)}await load();render();notice('已导入可用 v4 记录。');if(!local)sync()}
async function action(a,b){const id=b.dataset.id;switch(a){case 'adaptive':case 'continuePublic':if(isPublic())go(a);break;case 'admin':case 'home':case 'create':case 'review':case 'wrong':case 'saved':case 'resources':case 'stats':case 'profile':go(a);break;case 'ngnDemo':if(uid==='demo-local-v5'){demoFormat='all';go('ngnDemo')}break;case 'traditional':case 'ngn':if(uid==='demo-local-v5'){demoFormat=a==='traditional'?'traditional':'ngn';sessionStorage.setItem('workspace-public-format',demoFormat);go('ngnDemo');break}createOpts={...createOpts,format:a==='traditional'?'Traditional':'NGN',pool:'all',type:'all',category:'all'};go('create');break;case 'chooseFormat':createOpts={...createOpts,format:b.dataset.format==='NGN'?'NGN':'Traditional',pool:'all',type:'all',category:'all'};render();break;case 'start':await start();break;case 'smart':case 'due':await start({...createOpts,format:'all',type:'all',category:'all',pool:a,mode:'tutor'});break;case 'listPractice':await start({...createOpts,format:filter,type:'all',category:'all',pool:page==='saved'?'bookmarked':'incorrect',mode:'tutor'});break;case 'one':{const q=qmap().get(id);if(!q)return;run=M.uuid();index=0;await add('start',{run,ids:q.caseId?qs().filter(x=>x.caseId===q.caseId).map(x=>x.id):[id],mode:'tutor',position:0},false);beginClock(current());go('quiz');break}case 'resume':await openRun(b.dataset.run);break;case 'submit':await doSubmit();break;case 'prev':await move(index-1);break;case 'next':await move(index+1);break;case 'jump':await move(Number(b.dataset.index));break;case 'flag':await add('flag',{run,q:currentQ().id,value:!current().flags[currentQ().id]});break;case 'bookmark':await add('bookmark',{q:id,value:!d.bookmarks.get(id)});break;case 'pause':if(quizBusy||!quizClock||quizClock.paused)break;{const saved=settleClock();quizClock.paused=true;render();await saveClock(saved)}break;case 'unpause':if(quizClock?.paused){quizClock.paused=false;quizClock.started=window.performance.now();render()}break;case 'leave':await leaveClock();go('home');break;case 'finish':if(!quizBusy&&confirm('确定交卷？未提交题目不会记为错题。')){await leaveClock();await add('finish',{run},false);go('result')}break;case 'order':if(!selected.includes(b.dataset.val)){await saveDraft([...selected,b.dataset.val]);render()}break;case 'clearOrder':await saveDraft([]);render();break;case 'resourceOpen':if(Object.hasOwn(resourceEntries,b.dataset.kind)){resourceSection=b.dataset.kind;reviewKind=resourceSection;reviewItem=null;revealed=false;render();window.scrollTo(0,0)}break;case 'resourceBack':go('resources');break;case 'library':reviewKind=b.dataset.kind;reviewItem=null;revealed=false;go('resources',{legacyLibrary:true});break;case 'reveal':revealed=true;render();break;case 'openResource':reviewItem=id;revealed=false;render();break;case 'rate':await add('review',{group:reviewKind,item:reviewItem,rating:b.dataset.rating},false);reviewItem=null;revealed=false;render();break;case 'linkedReview':await add('review',{group:b.dataset.kind,item:id,rating:'again'},false);notice('已加入复习队列');break;case 'goal':{const n=Number($('goal').value);if(!Number.isInteger(n)||n<1||n>300)throw Error('请输入 1–300');await add('goal',{value:n});break}case 'legacyImport':await legacyImport();break;case 'logout':$('logout').click();break;case 'adminRefresh':await adminRefresh();break;case 'adminActive':if(confirm('确认修改此账号权限？')){await C.rpc('study_admin_active',{target:id,enabled:b.dataset.active==='true'});await adminRefresh()}break}}
$('shell').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.nav)go(b.dataset.nav);else if(b.dataset.action){b.disabled=true;Promise.resolve(action(b.dataset.action,b)).catch(e=>notice(e.message||'操作失败')).finally(()=>{if(b.isConnected)b.disabled=false})}});
view.addEventListener('change',async e=>{const t=e.target;try{if(page==='resources'&&t.dataset.rootSetting){
  if(t.dataset.rootSetting==='category'&&Object.hasOwn(rootCategories,t.value))rootCategory=t.value;
  if(t.dataset.rootSetting==='order'&&Object.hasOwn(rootOrders,t.value))rootOrder=t.value;
  reviewItem=null;revealed=false;render();
}else if(page==='create'&&['format','type','category','pool','mode','count'].includes(t.id)){createOpts[t.id]=t.id==='count'?Math.max(1,Math.min(150,Number(t.value)||25)):t.value;render()}else if(t.id==='listFilter'){filter=t.value;render()}else if(t.dataset.reason||t.dataset.familiarity){const prev=d.attempts.find(x=>x.eventId===t.dataset.event),field=t.dataset.familiarity?'familiarity':'reason';if((prev?.[field]||'')!==t.value)await add('reason',{target:t.dataset.event,field,value:t.value},false)}else if(t.dataset.noteQ){if((d.notes.get(t.dataset.noteQ)||'')!==t.value)await add('note',{q:t.dataset.noteQ,text:t.value.slice(0,8000)},false)}else if(t.id==='goal'){const n=Number(t.value);if(!Number.isInteger(n)||n<1||n>300){t.value=d.goal;throw Error('请输入 1–300')}if(n!==d.goal)await add('goal',{value:n},false)}else if(page==='quiz'&&t.dataset.choice){let a=selected.slice(),v=t.dataset.choice,row=t.dataset.rowId;if(t.type==='radio'){a=row?a.filter(x=>!x.startsWith(row+':')):[];a.push(v)}else if(t.checked&&!a.includes(v))a.push(v);else if(!t.checked)a=a.filter(x=>x!==v);await saveDraft(a)}else if(page==='quiz'&&t.dataset.row){let row=t.dataset.row,a=selected.filter(x=>!x.startsWith(row+':'));if(t.value)a.push(row+':'+t.value);await saveDraft(a)}}catch(e){notice(e.message||'保存失败')}});view.addEventListener('input',e=>{if(e.target.id==='searchResource'){const x=e.target.value.toLowerCase();view.querySelectorAll('.resource-item').forEach(el=>el.hidden=!el.dataset.search.includes(x))}});
// Limit accidental copy/printing of bank text, not a DRM guarantee. Inputs still selectable.
if(sessionStorage.getItem('workspace-public-page'))void enterPublic(true);
document.addEventListener('copy',e=>{if(uid&&!local&&e.target.closest?.('.question,.companion,.result-list,.flash'))e.preventDefault()});document.addEventListener('contextmenu',e=>{if(uid&&!local&&e.target.closest?.('.question,.companion'))e.preventDefault()});if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
