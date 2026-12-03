/* The private file pair never enters the public catalog or the learning-event database. */
(function () {
  'use strict';
  const schema = 'nclex-private-v2';
  const iterations = 600000;
  const types = new Set([
    'Multiple choice', 'Multiple response SATA', 'Select N', 'Multiple response grouping',
    'Matrix multiple choice', 'Matrix multiple response', 'Drop-down cloze', 'Drop-down rationale',
    'Drop-down table', 'Drag-and-drop cloze', 'Drag-and-drop rationale', 'Highlight text',
    'Highlight table', 'Bow-tie', 'Trend', 'Ordered response', 'Numeric response'
  ]);
  function validate(bank) {
    if (!Array.isArray(bank) || !bank.length) throw Error('请选择非空 JSON 题目数组。');
    const ids = new Set(), cases = new Map();
    const text = value => typeof value === 'string' && value.trim().length > 0;
    for (const [index, q] of bank.entries()) {
      const fail = field => { throw Error('第 ' + (index + 1) + ' 道题的' + field + '不符合规范。'); };
      if (!q || typeof q !== 'object' || !text(q.id) || ids.has(q.id)) fail('唯一编号');
      ids.add(q.id);
      if (!types.has(q.type) || !['Traditional', 'NGN'].includes(q.format)) fail('题型');
      if (![q.stem,q.why].every(text)) fail('题干或英文解析');
      if (!Array.isArray(q.records) || !q.records.length || !q.records.every(r => Array.isArray(r) && r.length === 2 && r.every(text))) fail('临床记录');
      if (!Array.isArray(q.parts) || !q.parts.length) fail('作答单元');
      for (const p of q.parts) {
        if (!p || !text(p.label) || !Array.isArray(p.options) || p.options.length < 2 || !p.options.every(text)) fail('选项');
        if (!Array.isArray(p.keys) || !p.keys.length || new Set(p.keys).size !== p.keys.length ||
            !p.keys.every(k => Number.isInteger(k) && k >= 0 && k < p.options.length) ||
            !(p.n === null || p.n === p.keys.length)) fail('答案键或可选数量');
      }
      if (q.type === 'Bow-tie' && q.parts.map(p => p.n).join(',') !== '2,1,2') fail('蝴蝶题答案槽');
      if (q.type.startsWith('Matrix') && q.parts.some(p => JSON.stringify(p.options) !== JSON.stringify(q.parts[0].options))) fail('矩阵列');
      if (!['plus','plusMinus','zero','zero-one','zeroOne','rationale'].includes(q.rule || 'zeroOne')) fail('评分规则');
      if (q.case) {
        if (!text(q.case) || !Number.isInteger(q.step)) fail('病例编号或阶段');
        if (!cases.has(q.case)) cases.set(q.case, []);
        cases.get(q.case).push(q.step);
      }
    }
    for (const steps of cases.values()) {
      if (steps.sort((a,b) => a-b).join(',') !== '1,2,3,4,5,6') throw Error('每个连续病例均需具有第 1 至 6 阶段。');
    }
    return bank;
  }
  function base64(bytes) {
    let raw = '';
    for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(raw);
  }
  function bytes(value) {
    if (typeof value !== 'string' || !value.trim()) throw Error('文件编码无效。');
    try { return Uint8Array.from(atob(value.trim()), c => c.charCodeAt(0)); }
    catch { throw Error('文件编码无效。'); }
  }
  function parse(text) {
    try { return JSON.parse(text); }
    catch { throw Error('文件不是有效的 JSON。'); }
  }
  async function derive(passphrase, salt, usage) {
    const encoded = new TextEncoder().encode(passphrase);
    try {
      const material = await crypto.subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey']);
      return await crypto.subtle.deriveKey(
        {name:'PBKDF2', hash:'SHA-256', salt, iterations},
        material, {name:'AES-GCM', length:256}, false, Array.isArray(usage) ? usage : [usage]
      );
    } finally { encoded.fill(0); }
  }
  async function encrypt(bank, passphrase) {
    validate(bank);
    if (!passphrase) throw Error('请输入私钥。');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derive(passphrase, salt, 'encrypt');
    const plain = new TextEncoder().encode(JSON.stringify(bank));
    try {
      const cipher = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, plain);
      return {schema, iterations, salt:base64(salt), iv:base64(iv), ciphertext:base64(new Uint8Array(cipher))};
    } finally { plain.fill(0); }
  }
  async function open(envelope, passphrase, writable = false) {
    if (!envelope || envelope.schema !== schema || envelope.iterations !== iterations) {
      throw Error('缓存题库格式无效。');
    }
    const salt = bytes(envelope.salt), iv = bytes(envelope.iv), cipher = bytes(envelope.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || cipher.length < 16) throw Error('加密文件格式无效。');
    const key = await derive(passphrase, salt, writable ? ['decrypt', 'encrypt'] : 'decrypt');
    let plain;
    try { plain = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv}, key, cipher)); }
    catch { throw Error('解锁失败，请核对私钥。'); }
    try { return {questions:validate(parse(new TextDecoder('utf-8',{fatal:true}).decode(plain))), key}; }
    finally { plain.fill(0); }
  }
  async function decrypt(envelope, passphrase) {
    return (await open(envelope, passphrase)).questions;
  }
  function arrange(bank) {
    const plan = [], groups = new Map();
    for (const q of bank) {
      if (!q.case) { plan.push([q]); continue; }
      if (!groups.has(q.case)) { const unit=[]; groups.set(q.case,unit); plan.push(unit); }
      groups.get(q.case).push(q);
    }
    return plan.flatMap(group => group.sort((a,b) => (a.step || 0)-(b.step || 0)));
  }
  if (typeof module === 'object' && module.exports) { module.exports = {encrypt,decrypt,validate,arrange}; return; }

  const $ = id => document.getElementById(id);
  const status = message => { ($('action-status') || $('status')).textContent = message; };
  const practice = $('practice');
  const protectedContent = '.answer-sheet, .record, .feedback';
  const editable = 'input, textarea, select, [contenteditable=true]';
  for (const eventName of ['selectstart', 'contextmenu']) {
    practice.addEventListener(eventName, event => {
      if (event.target.closest(protectedContent) && !event.target.closest(editable)) event.preventDefault();
    });
  }
  function preventQuestionCopy(event) {
    if (event.target.closest?.(editable)) return;
    const selection = window.getSelection();
    const regions = practice.querySelectorAll(protectedContent);
    for (let i = 0; i < (selection?.rangeCount || 0); i++) {
      const range = selection.getRangeAt(i);
      if (!range.collapsed && Array.from(regions).some(region => range.intersectsNode(region))) {
        event.preventDefault();
        return;
      }
    }
  }
  document.addEventListener('copy', preventQuestionCopy);
  document.addEventListener('cut', preventQuestionCopy);
  const progressContext = new TextEncoder().encode('nclex-private-study-progress-v1');
  let bank = [], pos = 0, answers = [], results = [], history = [];
  let locked = false, target = null, exam = false, revision = 0, finished = false;
  let active = null, cached = null, settings = null, saves = Promise.resolve();
  let queueError = null, closing = false;

  async function writeProgress(key, snapshot) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(snapshot));
    try {
      const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:progressContext}, key, plain);
      return {iv, ciphertext};
    } finally { plain.fill(0); }
  }
  async function readProgress(key, progress) {
    const plain = new Uint8Array(await crypto.subtle.decrypt(
      {name:'AES-GCM', iv:progress.iv, additionalData:progressContext}, key, progress.ciphertext
    ));
    try { return parse(new TextDecoder().decode(plain)); }
    finally { plain.fill(0); }
  }
  function saveProgress() {
    if (!active) return saves;
    const session = active;
    const snapshot = {settings, pos, answers, results, history, locked, finished};
    // Serialize now. The user may keep interacting while earlier writes finish.
    const copy = JSON.parse(JSON.stringify(snapshot));
    $('save-state').textContent = '正在保存本地进度…';
    saves = saves.then(async () => {
      const progress = await writeProgress(session.key, copy);
      const token = crypto.randomUUID();
      await PrivateCache.write(session.token, {token, progress});
      session.token = token;
      cached.token = token;
      queueError = null;
      $('save-state').textContent = '本地进度已保存';
    }).catch(error => {
      queueError = error;
      $('save-state').textContent = '本次进度未能保存。' + error.message;
    });
    return saves;
  }
  function showCache() {
    $('cache-note').textContent = cached ? '已缓存题库。输入私钥并通过线上核验后即可继续。' : '';
    $('clear-cache').disabled = !cached;
  }
  async function refreshCache() {
    try { cached = await PrivateCache.read(); showCache(); }
    catch { $('cache-note').textContent = '当前浏览器无法读取本地缓存。'; }
  }
  function clear() {
    revision++; bank=[]; pos=0; answers=[]; results=[]; history=[]; locked=false;
    target=null; active=null; settings=null; queueError=null; finished=false;
    $('practice').replaceChildren(); $('bank-summary').textContent='';
    $('unlock').reset(); $('session').hidden=true; $('entry').hidden=false;
    $('save-state').textContent=''; status(''); showCache();
  }
  $('lock').onclick = async () => {
    closing = true;
    $('lock').disabled = true;
    await saveProgress();
    const error = queueError;
    clear();
    if (error) status('已锁定。最后一次进度未能写入，请重新解锁读取已保存的进度。');
    await refreshCache();
    closing = false;
    $('lock').disabled = false;
    window.scrollTo(0,0);
  };
  // Never keep an unlocked session in the browser back/forward cache.
  addEventListener('pagehide', () => {
    if (active) {
      revision++; active = null; bank = []; answers = []; results = []; history = [];
      $('practice').replaceChildren();
    }
  });
  addEventListener('pageshow', event => { if (event.persisted) { clear(); refreshCache(); } });
  $('clear-cache').onclick = async () => {
    if (!window.confirm('清除当前浏览器中的加密题库、作答记录与进度？')) return;
    revision++;
    try {
      await saves;
      await PrivateCache.clear();
      cached = null;
      clear();
      status('已清除本地缓存。下次解锁将自动拉取题库。');
    } catch { status('清除失败，请重试。'); }
  };
  refreshCache();

  function filtered(questions, {format, subject}) {
    const labels = {'基础护理学':'基础护理','成人护理学':'成人护理','儿童护理学':'儿童护理','妇产科':'妇产科护理','精神科':'精神科护理'};
    const matches = new Set(questions.filter(q => {
      const label = q.subject || labels[q.section] || q.section || '综合／待细分';
      return (!format || q.format === format) && (!subject || label === subject);
    }));
    if (!matches.size) throw Error('此题库中没有符合当前筛选的题目。');
    const cases = new Set(Array.from(matches, q => q.case).filter(Boolean));
    return questions.filter(q => matches.has(q) || cases.has(q.case));
  }
  function start(questions, studySettings, progress) {
    bank = arrange(questions);
    settings = studySettings;
    exam = studySettings.exam;
    if (progress) ({pos, answers, results, history, locked, finished} = progress);
    const traditional = bank.filter(q => q.format === 'Traditional').length;
    $('bank-summary').textContent = '共 ' + bank.length + ' 道 · 传统题 ' + traditional +
      ' 道 · NGN ' + (bank.length - traditional) + ' 道';
    $('unlock').reset();
    $('session').hidden = false;
    $('entry').hidden = true;
    $('save-state').textContent = active ? '本地进度已保存' : '免费试用';
    status('');
    render();
    window.scrollTo(0,0);
  }
  $('trial').onclick = () => { clear(); start(validate(TrialQuestions), {exam:false}); };
  let settingsChanged = false;
  $('new-session-options').addEventListener('change', () => { settingsChanged = true; });
  $('unlock').addEventListener('reset', () => { settingsChanged = false; });

  async function fetchAsset(name) {
    const response = await fetch('bank/' + name, {cache:'no-store', credentials:'omit', redirect:'error'});
    if (!response.ok) throw Error('未能读取线上授权或题库，请检查网络后重试。');
    return response.text();
  }
  async function loadBank(config, cachedEnvelope, dek) {
    let raw = cachedEnvelope?.bundleId === config.bundleId ? cachedEnvelope.raw : null;
    const checksum = value => StudyKeyring.hash(new TextEncoder().encode(value));
    if (!raw || await checksum(raw) !== config.sha256) raw = await fetchAsset('NCLEX-2046.enc.json');
    if (await checksum(raw) !== config.sha256) throw Error('线上题库正在更新或校验失败，请稍后重试。');
    return {questions:validate(await StudyKeyring.openBank(parse(raw),config.bundleId,dek)),
      envelope:{bundleId:config.bundleId,raw}};
  }

  $('unlock').onsubmit = async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button'), version = ++revision;
    const privateKey = $('private-key').value.trim();
    const requested = {exam:$('mode').value === 'exam', format:$('bank-format').value, subject:$('bank-subject').value};
    const explicitSettings = settingsChanged;
    if (!globalThis.crypto?.subtle) { status('请使用支持 Web Crypto 的 HTTPS 浏览器。'); return; }
    button.disabled = true;
    $('private-key').value = '';
    try {
      await StudyKeyring.identify(privateKey);
      let config;
      try { config = parse(await fetchAsset('keyring.json?check=' + crypto.randomUUID())); }
      catch { throw Error('无法联网核验私钥，请稍后重试。'); }
      const {id, dek} = await StudyKeyring.unwrap(config,privateKey);
      let existing, questions, envelope;
      try {
        existing = await PrivateCache.read();
        ({questions, envelope} = await loadBank(config,existing?.envelope,dek));
      } finally { dek.fill(0); }
      const key = await StudyKeyring.derive(privateKey,new TextEncoder().encode(config.bundleId),
        'nclex-progress-key-v1',['encrypt','decrypt']);
      let previous = null;
      if (existing?.recipient === id && existing.envelope?.bundleId === config.bundleId) {
        previous = await readProgress(key,existing.progress);
      } else if (existing?.envelope?.schema === schema) {
        try {
          const legacy = await open(existing.envelope,privateKey,true);
          if (JSON.stringify(legacy.questions) === JSON.stringify(questions)) {
            previous = await readProgress(legacy.key,existing.progress);
          }
        } catch { /* The previous cache can belong to another key. */ }
      }
      if (revision !== version) return;
      if (existing && !previous && !window.confirm('当前浏览器已有另一份本地进度。继续会替换这份缓存，是否继续？')) return;
      const selected = previous && !explicitSettings ? previous.settings : requested;
      const sameSettings = previous && ['exam','format','subject'].every(field => selected[field] === previous.settings[field]);
      const selection = filtered(questions, selected);
      const progress = sameSettings ? previous : {
        settings:selected, pos:0, answers:[], results:[], history:previous?.history || [], locked:false, finished:false
      };
      const token = crypto.randomUUID();
      const sealed = await writeProgress(key,progress);
      if (revision !== version) return;
      await PrivateCache.write(existing?.token,{token,envelope,recipient:id,progress:sealed});
      navigator.storage?.persist?.().catch(() => {});
      cached = {token,envelope,recipient:id};
      if (revision !== version) return;
      active = {token,key};
      start(selection,selected,progress);
    } catch (err) { if (revision === version) status(err.message); }
    finally { button.disabled = false; }
  };
  function choose(i,j,slot) {
    if (closing || locked || !bank[pos]) return;
    const part = bank[pos].parts[i], current = answers[i] || [], next = current.slice();
    if (!part || !Number.isInteger(j) || j<0 || j>=part.options.length) return;
    if (Number.isInteger(slot)) {
      if (slot<0 || slot>=part.n || next.some((v,k) => v===j && k!==slot)) return;
      next[slot] = j;
    } else if (part.n === 1) { next.splice(0,next.length,j); }
    else if (next.includes(j)) { next.splice(next.indexOf(j),1); }
    else if (part.n === null || next.filter(Number.isInteger).length < part.n) {
      const empty = next.findIndex(v => !Number.isInteger(v)); if (empty === -1) next.push(j); else next[empty]=j;
    } else { status('请先选择要替换的位置，或取消一个选项。'); return; }
    answers[i]=next; target=null; render(true); saveProgress();
  }
  function render(keepView = false) {
    const node = practice, q = bank[pos], e=PracticeView.e;
    const expanded = keepView ? Array.from(node.querySelectorAll('details'), el => el.open) : [];
    const scroll = keepView ? Array.from(node.querySelectorAll('.scroll'), el => el.scrollLeft) : [];
    const focus = keepView && node.contains(document.activeElement) ? document.activeElement.dataset : null;
    const focusKeys = focus ? ['i','j','select','drop','remove','slot'].filter(key => key in focus) : [];
    if (finished || !q) {
      const earned=results.reduce((n,r) => n+r.earned,0), max=results.reduce((n,r) => n+r.max,0);
      node.innerHTML='<section class="panel"><h2>练习完成</h2><p>训练得分 '+earned+' / '+max+'，共 '+results.length+' 题。</p>'+
        (active ? '<p>当前题库累计提交 '+history.length+' 次。</p>' : '')+
        '<button id="restart" type="button">重新练习</button></section>';
      $('restart').onclick = () => {
        if (closing) return;
        pos=0; answers=[]; results=[]; target=null; locked=false; finished=false;
        render(); saveProgress();
      };
      results.forEach((r,i) => node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[i],r)));
      return;
    }
    const records = PracticeView.records(q);
    node.innerHTML='<div class="panel session-bar"><strong>第 '+(pos+1)+' / '+bank.length+' 题</strong> · '+e(kindLabel[q.type] || q.type)+
      (q.case?' · 病例进度 '+q.step+' / 6':'')+'</div><div class="split '+(q.format==='Traditional'?'reading-layout':q.type==='Bow-tie'?'bow-layout':'')+
      '"><section class="panel record"><details class="record-fold" open><summary>患者记录</summary>'+records+'</details></section>'+
      '<section class="panel answer-sheet"><h2 lang="en">'+e(q.stem)+'</h2>'+PracticeView.controls(q,answers,locked,target)+'</section></div>';
    if (locked) {
      const start = q.case ? pos-q.step+1 : pos;
      for (let i=start;i<=pos;i++) node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[i],results[i]));
    }
    node.insertAdjacentHTML('beforeend','<div class="study-bar"><p id="action-status" role="status"></p><div class="actions">'+
      '<button id="submitAnswer" class="primary" type="button"></button>'+
      '<button id="finish-session" type="button">交卷</button></div></div>');
    const go = $('submitAnswer');
    go.textContent=locked?(pos+1===bank.length?'查看结果':'下一题'):'提交答案';
    function advance() {
      pos++; answers=[]; target=null; locked=false;
      if (pos===bank.length) finished=true;
      render(); saveProgress();
      node.scrollIntoView({block:'start'});
    }
    go.onclick=() => {
      if (closing) return;
      if (!locked) {
        if (!PracticeScore.valid(q,answers)) {status('请完成所有必选项。');return;}
        const {earned,max}=PracticeScore.score(q,answers);
        const result={answers:answers.map(a=>a?.slice()),earned,max};
        results.push(result);
        if (active) history.push({questionId:q.id, submittedAt:Date.now(), ...result});
        if (!exam && (!q.case || q.step===6)) { locked=true; render(true); saveProgress(); return; }
      }
      advance();
    };
    $('finish-session').onclick = () => {
      if (closing) return;
      if (results.length < bank.length && !window.confirm('现在交卷？仅已提交的题目会计入本次结果。')) return;
      finished=true; answers=[]; locked=false; target=null;
      render(); saveProgress(); node.scrollIntoView({block:'start'});
    };
    const details = Array.from(node.querySelectorAll('details'));
    details.forEach((el,i) => {
      if (keepView && i < expanded.length) el.open = expanded[i];
      else if (i === 0 && matchMedia('(max-width: 820px)').matches) el.open = false;
    });
    node.querySelectorAll('.scroll').forEach((el,i) => { el.scrollLeft = scroll[i] || 0; });
    if (focusKeys.length) {
      const replacement = Array.from(node.querySelectorAll('[data-i],[data-select],[data-drop],[data-remove]'))
        .find(el => focusKeys.every(key => el.dataset[key] === focus[key]));
      replacement?.focus({preventScroll:true});
    }
    if (locked) { go.focus({preventScroll:true}); return; }
    node.querySelectorAll('[data-i]').forEach(control => {
      const i=Number(control.dataset.i),j=Number(control.dataset.j);
      control.onclick=() => choose(i,j,target?.[0]===i?target[1]:undefined);
      if (control.draggable) control.ondragstart=ev=>ev.dataTransfer.setData('text/plain',i+':'+j);
    });
    node.querySelectorAll('[data-select]').forEach(sel => {sel.onchange=() => {if (closing) return; answers[Number(sel.dataset.select)]=sel.value===''?[]:[Number(sel.value)];render(true);saveProgress();};});
    node.querySelectorAll('[data-remove]').forEach(btn => {btn.onclick=() => {if (closing) return; delete answers[Number(btn.dataset.remove)][Number(btn.dataset.slot)];target=null;render(true);saveProgress();};});
    node.querySelectorAll('[data-drop]').forEach(btn => {
      const i=Number(btn.dataset.drop),k=Number(btn.dataset.slot);
      btn.onclick=()=>{target=target?.[0]===i&&target[1]===k?null:[i,k];render(true);};
      btn.ondragover=ev=>ev.preventDefault();
      btn.ondrop=ev=>{ev.preventDefault();const data=ev.dataTransfer.getData('text/plain').match(/^(\d+):(\d+)$/);if(data&&Number(data[1])===i)choose(i,Number(data[2]),k);};
    });
  }
})();
