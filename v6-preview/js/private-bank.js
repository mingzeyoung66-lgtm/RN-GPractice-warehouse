/* The private file pair never enters the public catalog or the learning-event database. */
(function () {
  'use strict';
  const schema = 'nclex-private-v2';
  const iterations = 600000;
  const types = new Set([
    'Multiple choice', 'Multiple response SATA', 'Select N', 'Multiple response grouping',
    'Matrix multiple choice', 'Matrix multiple response', 'Drop-down cloze', 'Drop-down rationale',
    'Drop-down table', 'Drag-and-drop cloze', 'Drag-and-drop rationale', 'Highlight text',
    'Highlight table', 'Text cloze', 'Bow-tie', 'Trend', 'Ordered response', 'Numeric response'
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
  const status = message => { (!practice.hidden && $('action-status') || $('status')).textContent = message; };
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
  let bank = [], pos = 0, answers = [], drafts = {}, results = {}, history = [], format = '';
  let locked = false, target = null, exam = false, revision = 0, finished = false;
  let active = null, cached = null, settings = null, saves = Promise.resolve();
  let queueError = null, closing = false, opening = false;
  let page = 'bank', favorites = {}, dismissed = {}, timer, timerStarted = 0;
  let recordTab = 0;
  const trialId = 'public-trial';
  const isCorrect = result => result.max > 0 && result.earned === result.max;
  const timerSnapshot = () => ({...timer, elapsed: elapsed()});
  function elapsed() {
    const value = timer.elapsed + (timerStarted ? performance.now() - timerStarted : 0);
    return timer.limit ? Math.min(timer.limit, value) : value;
  }
  function stopTimer() {
    timer.elapsed = elapsed();
    timerStarted = 0;
  }
  function syncTimer() {
    const visible = page === 'bank' && !timer.paused && !finished && !$('session').hidden;
    if (visible && !timerStarted) timerStarted = performance.now();
    else if (!visible) stopTimer();
    drawTimer();
  }
  function drawTimer() {
    if (!timer || $('session').hidden) return;
    const used = elapsed();
    const remaining = timer.limit ? Math.max(0, timer.limit - used) : used;
    const total = (timer.limit ? Math.ceil : Math.floor)(remaining / 1000);
    const seconds = String(total % 60).padStart(2, '0');
    $('time-display').textContent = (timer.limit ? '剩余 ' : '用时 ') +
      String(Math.floor(total / 60)).padStart(2, '0') + ':' + seconds;
    $('count-up').hidden = !timer.limit;
    if (!closing && timer.limit && remaining === 0 && !timer.paused) {
      stopTimer();
      timer.paused = true;
      applyPause();
      saveProgress();
    }
  }
  function applyPause() {
    $('pause').textContent = timer.paused ? '继续' : '暂停';
    $('practice').hidden = timer.paused;
    $('paused').hidden = !timer.paused;
    $('pause-title').textContent = timer.limit && timer.elapsed >= timer.limit ? '倒计时结束' : '练习已暂停';
    $('favorite').disabled = timer.paused || finished;
    Array.from($('question-nav').elements).forEach(control => { control.disabled = timer.paused; });
  }
  function togglePause() {
    if (closing || finished) return;
    if (timer.paused && timer.limit && timer.elapsed >= timer.limit) timer.limit = 0;
    timer.paused = !timer.paused;
    applyPause();
    syncTimer();
    if (timer.paused) $('resume').focus();
    else $('pause').focus();
    saveProgress();
  }
  $('pause').onclick = $('resume').onclick = togglePause;
  $('timer-form').onsubmit = event => {
    event.preventDefault();
    if (closing || !event.currentTarget.checkValidity()) return;
    timer = {elapsed:0, limit:$('timer-minutes').valueAsNumber * 60000, paused:false};
    timerStarted = 0;
    applyPause(); syncTimer(); saveProgress();
  };
  $('count-up').onclick = () => {
    if (closing) return;
    stopTimer(); timer.limit = 0; applyPause(); syncTimer(); saveProgress();
  };
  setInterval(drawTimer, 250);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) saveProgress();
  });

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
    const snapshot = {navigation:1, settings, pos, answers, drafts, results, history, format, finished,
      favorites, dismissed, timer:timerSnapshot()};
    // Serialize now. The user may keep interacting while earlier writes finish.
    const copy = JSON.parse(JSON.stringify(snapshot));
    $('save-state').textContent = '正在保存本地进度…';
    saves = saves.then(async () => {
      const progress = session.trial ? copy : await writeProgress(session.key, copy);
      const token = crypto.randomUUID();
      await PrivateCache.write(session.id, session.token, {token, progress});
      session.token = token;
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

  }
  async function refreshCache() {
    try { cached = await PrivateCache.hasData(); showCache(); }
    catch { $('cache-note').textContent = '当前浏览器无法读取本地缓存。'; }
  }
  function clear() {
    timerStarted=0; timer={elapsed:0,limit:0,paused:false}; page='bank';
    favorites={}; dismissed={}; recordTab=0;
    $('lock').hidden=true;
    revision++; bank=[]; pos=0; answers=[]; drafts={}; results={}; history=[]; format=''; locked=false;
    target=null; active=null; settings=null; queueError=null; finished=false;
    $('practice').replaceChildren(); $('bank-summary').textContent='';
    $('unlock').reset(); $('session').hidden=true; $('entry').hidden=false;
    $('save-state').textContent=''; status(''); showCache();
  }
  $('lock').onclick = async () => {
    closing = true;
    stopTimer();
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
      revision++; active = null; bank = []; answers = []; drafts = {}; results = {}; history = [];
      $('practice').replaceChildren();
    }
  });
  addEventListener('pageshow', event => { if (event.persisted) { clear(); refreshCache(); } });
  async function clearCache() {
    if (closing || !window.confirm('清除当前浏览器的试用记录、加密题库及所有作答进度？')) return;
    closing = true;
    revision++;
    try {
      await saves;
      await PrivateCache.clear();
      cached = null;
      clear();
      status('已清除本地缓存。下次解锁将自动拉取题库。');
    } catch { status('清除失败，请重试。'); }
    finally { closing = false; }
  }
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
  function questionIndexes() {
    const cases = new Set(bank.filter(q => q.case && q.format === format).map(q => q.case));
    return bank.flatMap((q,index) => !format || q.format === format || cases.has(q.case) ? [index] : []);
  }
  function allowedIndex(index) {
    const q = bank[index];
    if (!q.case) return index;
    const first = index - q.step + 1;
    for (let i = first; i < first + 6; i++) if (!results[i]) return i;
    return index;
  }
  function move(index) {
    if (!locked && bank[pos]) drafts[pos] = answers;
    if (pos !== index) recordTab = 0;
    pos = index;
    locked = Boolean(results[pos]);
    answers = locked ? results[pos].answers : (drafts[pos] || []);
    finished = false;
    target = null;
    render(); saveProgress();
  }
  $('bank-format').onchange = () => {
    if (closing) { $('bank-format').value = format; return; }
    const old = format;
    format = $('bank-format').value;
    const indexes = questionIndexes();
    if (!indexes.length) {
      format = old;
      $('bank-format').value = old;
      $('nav-status').textContent = '当前科目没有该题型。';
      return;
    }
    move(indexes.includes(pos) ? pos : allowedIndex(indexes.find(index => !results[index]) ?? indexes[0]));
  };
  $('question-nav').onsubmit = event => {
    event.preventDefault();
    if (closing || timer.paused) return;
    const requested = questionIndexes()[Number($('question-number').value) - 1];
    if (requested === undefined) return;
    const index = allowedIndex(requested);
    move(index);
    if (index !== requested) $('nav-status').textContent = '连续病例需按阶段作答，已定位到当前可答阶段。';
    practice.scrollIntoView({block:'start'});
  };

  function migrate(questions, progress) {
    if (!progress || progress.navigation === 1) return progress;
    const previous = arrange(filtered(questions, progress.settings));
    const expanded = arrange(filtered(questions, {...progress.settings,format:''}));
    const indexes = new Map(expanded.map((q,index) => [q.id,index]));
    const pos = indexes.get(previous[progress.pos]?.id) ?? 0;
    const results = Object.fromEntries(progress.results.map((value,index) => [indexes.get(previous[index].id),value]));
    return {...progress,navigation:1,pos,results,drafts:{},format:progress.settings.format || ''};
  }
  function start(questions, studySettings, progress) {
    bank = arrange(questions);
    settings = studySettings;
    exam = studySettings.exam;
    const totals = new Map([['', bank.length], ['Traditional', bank.filter(q => q.format === 'Traditional').length]]);
    totals.set('NGN', bank.length - totals.get('Traditional'));
    $('bank-format').innerHTML = [...totals].map(([key, count]) =>
      PracticeView.option(key, labelFor(key) + '（' + count.toLocaleString('en-US') + '）')).join('');
    timer = {elapsed:0,limit:0,paused:false,...progress?.timer};
    timerStarted = 0;
    favorites = progress?.favorites || {};
    dismissed = progress?.dismissed || {};
    if (progress) {
      ({pos, answers, drafts, results, history, format, finished} = progress);
      locked = Boolean(results[pos]);
    }
    const traditional = bank.filter(q => q.format === 'Traditional').length;
    $('bank-summary').textContent = '共 ' + bank.length + ' 道 · 传统题 ' + traditional +
      ' 道 · NGN ' + (bank.length - traditional) + ' 道';
    $('unlock').reset();
    $('session').hidden = false;
    $('lock').hidden = false;
    $('entry').hidden = true;
    $('save-state').textContent = active ? '本地进度已保存' : '免费试用';
    status('');
    render();
    showPage('bank');
  }
  $('trial').onclick = async () => {
    if (opening) return;
    opening = true;
    $('trial').disabled = true;
    const selectedFormat = $('trial-format').value;
    try {
      const existing = await PrivateCache.read(trialId);
      clear();
      active = {id:trialId, token:existing?.token, trial:true};
      const questions = validate(TrialQuestions);
      const ordered = arrange(questions);
      const progress = existing?.progress || initialProgress({exam:false});
      if (progress.format !== selectedFormat || ordered[progress.pos]?.format !== selectedFormat) {
        if (!progress.results[progress.pos] && ordered[progress.pos]) progress.drafts[progress.pos] = progress.answers;
        progress.pos = ordered.findIndex(q => q.format === selectedFormat);
        progress.answers = progress.results[progress.pos]?.answers || progress.drafts[progress.pos] || [];
        progress.finished = false;
      }
      progress.format = selectedFormat;
      start(questions, {exam:false}, progress);
      saveProgress();
    } catch (err) { status(err.message); }
    finally { opening = false; $('trial').disabled = false; }
  };
  const initialProgress = settings => ({
    navigation:1, settings, pos:0, answers:[], drafts:{}, results:{}, history:[], format:'', finished:false
  });
  function expandProgress(questions, previous) {
    if (!previous) return initialProgress({exam:false, subject:''});
    previous = migrate(questions, previous);
    if (!previous.settings.subject) return previous;
    const old = arrange(filtered(questions, {...previous.settings,format:''}));
    const indexes = new Map(arrange(questions).map((q,i) => [q.id,i]));
    const remap = index => indexes.get(old[index]?.id);
    const mapEntries = values => Object.fromEntries(Object.entries(values)
      .filter(([i]) => remap(i) !== undefined).map(([i,value]) => [remap(i),value]));
    return {...previous, pos:remap(previous.pos) ?? 0,
      drafts:mapEntries(previous.drafts), results:mapEntries(previous.results),
      settings:{...previous.settings, subject:''}};
  }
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
    if (opening) return;
    const button = event.currentTarget.querySelector('button'), version = ++revision;
    const privateKey = $('private-key').value.trim();
    if (!globalThis.crypto?.subtle) { status('请使用支持 Web Crypto 的 HTTPS 浏览器。'); return; }
    opening = true;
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
        existing = await PrivateCache.read(id);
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
      const progress = expandProgress(questions, previous);
      const token = crypto.randomUUID();
      const sealed = await writeProgress(key,progress);
      if (revision !== version) return;
      const expected = existing?.recipient === id || previous ? existing?.token : undefined;
      await PrivateCache.write(id,expected,{token,envelope,recipient:id,progress:sealed});
      navigator.storage?.persist?.().catch(() => {});
      cached = true;
      if (revision !== version) return;
      active = {token,key,id};
      start(questions,progress.settings,progress);
    } catch (err) { if (revision === version) status(err.message); }
    finally { opening = false; button.disabled = false; }
  };
  function choose(i,j,slot) {
    if (closing || timer.paused || locked || !bank[pos]) return;
    const part = bank[pos].parts[i], current = answers[i] || [], next = current.slice();
    if (!part || !Number.isInteger(j) || j<0 || j>=part.options.length) return;
    if (Number.isInteger(slot)) {
      if (slot<0 || slot>=part.n || next.some((v,k) => v===j && k!==slot)) return;
      next[slot] = j;
    } else if (part.n === 1) { next.splice(0,next.length,j); }
    else if (next.includes(j)) { delete next[next.indexOf(j)]; }
    else if (part.n === null || next.filter(Number.isInteger).length < part.n) {
      const empty = next.findIndex(v => !Number.isInteger(v)); if (empty === -1) next.push(j); else next[empty]=j;
    } else {
      render(true);
      status('请先选择要替换的位置，或取消一个选项。');
      return;
    }
    answers[i]=next; target=null; render(true); saveProgress();
  }
  function render(keepView = false) {
    const node = practice, q = bank[pos], e=PracticeView.e;
    const expanded = keepView ? Array.from(node.querySelectorAll('details'), el => el.open) : [];
    const scroll = keepView ? Array.from(node.querySelectorAll('.scroll'), el => el.scrollLeft) : [];
    const focus = keepView && node.contains(document.activeElement) ? document.activeElement.dataset : null;
    const focusKeys = focus ? ['i','j','select','drop','remove','slot'].filter(key => key in focus) : [];
    if (q?.type === 'Ordered response' && !locked) {
      answers = q.parts.map((part,i) => answers[i]?.length ? answers[i] : part.options.map((_,j) => j));
    }
    const indexes = questionIndexes(), ordinal = indexes.indexOf(pos) + 1;
    $('question-nav').hidden = false;
    $('pause').disabled = finished;
    refreshFavorite();
    applyPause();
    syncTimer();
    const entries = Object.entries(results);
    $('bank-format').value = format;
    $('question-number').max = indexes.length;
    $('question-number').value = ordinal || '';
    $('nav-status').textContent = '';
    if (finished || !q) {
      const earned=entries.reduce((n,[,r]) => n+r.earned,0), max=entries.reduce((n,[,r]) => n+r.max,0);
      node.innerHTML='<section class="panel"><h2>练习完成</h2><p>训练得分 '+earned+' / '+max+'，共 '+entries.length+' 题。</p>'+
        (active ? '<p>当前题库累计提交 '+history.length+' 次。</p>' : '')+
        '<button id="restart" type="button">重新练习</button></section>';
      $('restart').onclick = () => {
        if (closing) return;
        locked=false; answers=[]; drafts={}; results={}; move(indexes[0]);
      };
      entries.forEach(([i,r]) => node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[i],r)));
      return;
    }
    const records = PracticeView.records(q, recordTab);
    node.innerHTML='<div class="panel session-bar"><strong>第 '+ordinal+' / '+indexes.length+' 题</strong> · '+e(kindLabel[q.type] || q.type)+
      (q.case?' · 病例进度 '+q.step+' / 6':'')+'</div><div class="split '+(q.format==='Traditional'?'reading-layout':q.type==='Bow-tie'?'bow-layout':'')+
      '"><section class="panel record"><details class="record-fold" open><summary>患者记录</summary>'+records+'</details></section>'+
      '<section class="panel answer-sheet'+(q.type.startsWith('Highlight')?' highlight-answer':'')+'"><h2 lang="en">'+e(q.stem)+'</h2>'+PracticeView.controls(q,answers,locked,target)+'</section></div>';
    const caseFirst = q.case ? pos-q.step+1 : pos;
    const caseIndexes = q.case ? Array.from({length:6}, (_,i) => caseFirst+i) : [pos];
    if (locked && !exam && caseIndexes.every(index => results[index])) {
      for (const index of caseIndexes) node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[index],results[index]));
    }
    node.insertAdjacentHTML('beforeend','<div class="study-bar"><p id="action-status" role="status"></p><div class="actions">'+
      '<button id="submitAnswer" class="primary" type="button"></button>'+
      '<button id="finish-session" type="button">交卷</button></div></div>');
    const go = $('submitAnswer');
    function nextIndex() {
      if (q.case && q.step < 6 && !results[pos+1]) return pos+1;
      return indexes.find(index => index > pos && !results[index]) ??
        indexes.find(index => index !== pos && !results[index]);
    }
    go.textContent=locked?(nextIndex()===undefined?'查看结果':'下一题'):'提交答案';
    function advance() {
      const next = nextIndex();
      if (next !== undefined) move(allowedIndex(next));
      else { finished=true; answers=[]; target=null; render(); saveProgress(); }
      node.scrollIntoView({block:'start'});
    }
    go.onclick=() => {
      if (closing) return;
      if (!locked) {
        if (!PracticeScore.valid(q,answers)) {status('请完成所有必选项。');return;}
        const {earned,max}=PracticeScore.score(q,answers);
        const result={answers:answers.map(a=>a?.slice()),earned,max};
        results[pos]=result;
        delete drafts[pos];
        locked=true;
        history.push({questionId:q.id, submittedAt:Date.now(), ...result});
        if (!exam && (!q.case || q.step===6)) { render(true); saveProgress(); return; }
      }
      advance();
    };
    $('finish-session').onclick = () => {
      if (closing) return;
      if (entries.length < bank.length && !window.confirm('现在交卷？仅已提交的题目会计入本次结果。')) return;
      if (!locked) drafts[pos]=answers;
      finished=true; target=null;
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
    node.querySelectorAll('[data-record-tab]').forEach(button => {
      button.onclick = () => {
        recordTab = Number(button.dataset.recordTab);
        render(true);
        node.querySelector('[data-record-tab="' + recordTab + '"]')?.focus({preventScroll:true});
      };
    });
    if (locked) { if (!keepView) go.focus({preventScroll:true}); return; }
    node.querySelectorAll('[data-text]').forEach(field => {
      field.oninput = () => { answers[Number(field.dataset.text)] = [field.value]; saveProgress(); };
    });
    function reorder(row, from, to) {
      if (closing || locked || timer.paused || !Number.isInteger(from) || !Number.isInteger(to)) return;
      const values = (answers[row] || []).slice();
      if (from < 0 || to < 0 || from >= values.length || to >= values.length) return;
      values.splice(to, 0, values.splice(from, 1)[0]);
      answers[row] = values;
      render(true); saveProgress();
    }
    node.querySelectorAll('[data-order-row]').forEach(item => {
      const row = Number(item.dataset.orderRow), from = Number(item.dataset.orderIndex);
      item.ondragstart = event => event.dataTransfer.setData('text/plain', row + ':' + from);
      item.ondragover = event => event.preventDefault();
      item.ondrop = event => {
        event.preventDefault();
        const match = event.dataTransfer.getData('text/plain').match(/^(\d+):(\d+)$/);
        if (match && Number(match[1]) === row) reorder(row, Number(match[2]), from);
      };
      item.querySelectorAll('[data-shift]').forEach(button => {
        button.onclick = () => {
          reorder(row, from, from + Number(button.dataset.shift));
          node.querySelector('[data-order-row="' + row + '"][data-order-index="' +
            (from + Number(button.dataset.shift)) + '"] button:not(:disabled)')?.focus({preventScroll:true});
        };
      });
    });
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
  const labelFor = key => ({Traditional:'传统题', NGN:'NGN 新题型'}[key] || '全部');
  function refreshFavorite() {
    const selected = Boolean(favorites[bank[pos]?.id]);
    $('favorite').textContent = selected ? '取消收藏' : '收藏本题';
    $('favorite').setAttribute('aria-pressed', selected);
  }
  $('favorite').onclick = () => {
    if (closing || timer.paused || !bank[pos]) return;
    const id = bank[pos].id;
    if (favorites[id]) delete favorites[id]; else favorites[id] = true;
    refreshFavorite(); saveProgress();
  };
  function showPage(next) {
    page = next;
    $('main-nav').querySelectorAll('button').forEach(button => {
      if (button.dataset.page === page) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
    $('question-page').hidden = page !== 'bank';
    $('library-page').hidden = page === 'bank';
    if (page !== 'bank') renderLibrary();
    syncTimer();
    window.scrollTo(0,0);
  }
  $('main-nav').onclick = event => {
    const next = event.target.closest('[data-page]')?.dataset.page;
    if (next && !closing) { showPage(next); saveProgress(); }
  };
  function renderLibrary() {
    const el = $('library-page');
    const e = PracticeView.e;
    const latest = new Map(), wrong = new Map();
    for (const entry of history) {
      latest.set(entry.questionId, entry);
      if (!isCorrect(entry)) wrong.set(entry.questionId, entry);
    }
    const list = page === 'wrong' ? bank.filter(q => wrong.has(q.id) &&
      wrong.get(q.id).submittedAt > (dismissed[q.id] ?? -1)) : bank.filter(q => favorites[q.id]);
    if (page === 'profile') {
      const groups = ['', 'Traditional', 'NGN'].map(kind => {
        const questions = bank.filter(q => !kind || q.format === kind);
        const attempted = questions.map(q => latest.get(q.id)).filter(Boolean);
        const rate = attempted.length ? Math.round(attempted.filter(isCorrect).length / attempted.length * 100) + '%' : '—';
        return '<tr><th scope="row">'+labelFor(kind)+'</th><td>'+attempted.length+' / '+questions.length+'</td><td>'+rate+'</td></tr>';
      }).join('');
      el.innerHTML = '<h2>个人</h2><table class="profile-stats"><thead><tr><th scope="col">题型</th><th scope="col">已答 / 总题数</th><th scope="col">正确率</th></tr></thead><tbody>'+groups+'</tbody></table>'+
        '<p>按每题最近一次作答统计。</p><div class="actions"><button class="primary" data-action="resume">继续上次练习</button><button data-action="clear">清空本地缓存</button></div>';
      return;
    }
    const title = page === 'wrong' ? '错题' : '收藏';
    const entries = list.map(q => {
      const canRemove = page === 'favorites' || isCorrect(latest.get(q.id) || {});
      return '<li><span>第 '+(bank.indexOf(q)+1)+' 题 · '+e(kindLabel[q.type] || q.type)+'</span><div>'+
        '<button data-action="open" data-id="'+e(q.id)+'">'+(page === 'wrong' ? '重做' : '查看')+'</button>'+
        (canRemove ? '<button data-action="remove" data-id="'+e(q.id)+'">'+(page === 'wrong' ? '移出错题' : '取消收藏')+'</button>' : '')+'</div></li>';
    }).join('');
    el.innerHTML = '<h2>'+title+'（'+list.length+'）</h2>' +
      (entries ? '<ul class="library-list">'+entries+'</ul>' : '<p>暂无'+title+'。</p>');
  }
  $('library-page').onclick = event => {
    const button = event.target.closest('[data-action]');
    if (!button || closing) return;
    const {action,id} = button.dataset;
    if (action === 'clear') { clearCache(); return; }
    if (action === 'resume') {
      if (finished) move(pos);
      showPage('bank'); saveProgress(); return;
    }
    if (action === 'remove') {
      if (page === 'wrong') dismissed[id] = Date.now(); else delete favorites[id];
      renderLibrary(); refreshFavorite(); saveProgress(); return;
    }
    const index = bank.findIndex(q => q.id === id);
    if (index < 0) return;
    const q = bank[index];
    if (!questionIndexes().includes(index)) format = '';
    let destination = allowedIndex(index);
    if (page === 'wrong') {
      destination = q.case ? index - q.step + 1 : index;
      for (let i = destination; i < destination + (q.case ? 6 : 1); i++) {
        delete results[i]; delete drafts[i];
      }
      if (pos >= destination && pos < destination + (q.case ? 6 : 1)) { locked = true; answers = []; }
    }
    move(destination); showPage('bank');
  };
})();
