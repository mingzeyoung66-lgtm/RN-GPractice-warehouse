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
        material, {name:'AES-GCM', length:256}, false, [usage]
      );
    } finally { encoded.fill(0); }
  }
  async function encrypt(bank, passphrase) {
    validate(bank);
    if (!passphrase) throw Error('请输入授权口令。');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derive(passphrase, salt, 'encrypt');
    const plain = new TextEncoder().encode(JSON.stringify(bank));
    try {
      const cipher = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, plain);
      return {schema, iterations, salt:base64(salt), iv:base64(iv), ciphertext:base64(new Uint8Array(cipher))};
    } finally { plain.fill(0); }
  }
  async function decrypt(envelope, passphrase) {
    if (!envelope || envelope.schema !== schema || envelope.iterations !== iterations) {
      throw Error('请选择新版口令加密题库文件。');
    }
    const salt = bytes(envelope.salt), iv = bytes(envelope.iv), cipher = bytes(envelope.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || cipher.length < 16) throw Error('加密文件格式无效。');
    const key = await derive(passphrase, salt, 'decrypt');
    let plain;
    try { plain = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv}, key, cipher)); }
    catch { throw Error('解锁失败，请核对授权口令与加密题库文件。'); }
    try { return validate(parse(new TextDecoder('utf-8',{fatal:true}).decode(plain))); }
    finally { plain.fill(0); }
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
  const status = message => { $('status').textContent = message; };
  let bank = [], pos = 0, answers = [], results = [], locked = false, target = null, exam = false, revision = 0;
  function clear() {
    revision++; bank=[]; pos=0; answers=[]; results=[]; locked=false; target=null;
    $('practice').replaceChildren(); $('unlock').reset(); $('session').hidden=true; $('entry').hidden=false; status('');
  }
  $('lock').onclick = clear;
  addEventListener('pagehide',clear);
  function start(questions, examMode) {
    bank = arrange(questions);
    exam = examMode;
    const traditional = bank.filter(q => q.format === 'Traditional').length;
    $('bank-summary').textContent = '共 ' + bank.length + ' 道 · 传统题 ' + traditional +
      ' 道 · NGN ' + (bank.length - traditional) + ' 道';
    $('unlock').reset();
    $('session').hidden = false;
    $('entry').hidden = true;
    status('');
    render();
  }
  $('trial').onclick = () => { clear(); start(validate(TrialQuestions), false); };
  $('unlock').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button'), version = ++revision;
    const cipher = $('cipherFile').files[0], passphrase = $('passphrase').value;
    const mode = $('mode').value, format = $('bank-format').value, subject = $('bank-subject').value;
    if (!cipher || !passphrase) return;
    if (!globalThis.crypto?.subtle) { status('请使用支持 Web Crypto 的 HTTPS 浏览器。'); return; }
    button.disabled = true;
    $('passphrase').value = '';
    try {
      const opened = await decrypt(parse(await cipher.text()), passphrase);
      if (revision !== version) return;
      const labels = {'基础护理学':'基础护理','成人护理学':'成人护理','儿童护理学':'儿童护理','妇产科':'妇产科护理','精神科':'精神科护理'};
      const matches = new Set(opened.filter(q => {
        const label = q.subject || labels[q.section] || q.section || '综合／待细分';
        return (!format || q.format === format) && (!subject || label === subject);
      }));
      if (!matches.size) throw Error('此题库中没有符合当前筛选的题目。');
      const cases = new Set(Array.from(matches, q => q.case).filter(Boolean));
      start(opened.filter(q => matches.has(q) || cases.has(q.case)), mode === 'exam');
    } catch (err) { if (revision === version) status(err.message); }
    finally { button.disabled = false; }
  };
  function choose(i,j,slot) {
    if (locked || !bank[pos]) return;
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
    answers[i]=next; target=null; status(''); render();
  }
  function render() {
    const node = $('practice'), q = bank[pos], e=PracticeView.e;
    if (!q) {
      const earned=results.reduce((n,r) => n+r.earned,0), max=results.reduce((n,r) => n+r.max,0);
      node.innerHTML='<section class="panel"><h2>练习完成</h2><p>训练得分 '+earned+' / '+max+'，共 '+results.length+' 题。</p></section>';
      results.forEach((r,i) => node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[i],r)));
      return;
    }
    node.innerHTML='<div class="panel session-bar"><strong>第 '+(pos+1)+' / '+bank.length+' 题</strong> · '+e(kindLabel[q.type] || q.type)+
      (q.case?' · 病例进度 '+q.step+' / 6':'')+'</div><div class="split '+(q.format==='Traditional'?'reading-layout':q.type==='Bow-tie'?'bow-layout':'')+
      '"><section class="panel"><h2>患者记录</h2>'+PracticeView.records(q)+'</section><section class="panel"><h2 lang="en">'+e(q.stem)+'</h2>'+
      PracticeView.controls(q,answers,locked,target)+'</section></div>';
    if (locked) {
      const start = q.case ? pos-q.step+1 : pos;
      for (let i=start;i<=pos;i++) node.insertAdjacentHTML('beforeend',PracticeView.feedback(bank[i],results[i]));
    }
    const go=document.createElement('button'); go.className='primary'; go.id='submitAnswer';
    go.textContent=locked?(pos+1===bank.length?'查看结果':'下一题'):'提交答案'; node.append(go);
    go.onclick=() => {
      if (!locked) {
        if (!PracticeScore.valid(q,answers)) {status('请完成所有必选项。');return;}
        const score=PracticeScore.score(q,answers);
        results.push({answers:answers.map(a=>a?.slice()),earned:score.earned,max:score.max});
        if (!exam && (!q.case || q.step===6)) { locked=true; status(''); render();return; }
      }
      pos++;answers=[];target=null;locked=false;status('');render();window.scrollTo(0,0);
    };
    if (locked) return;
    node.querySelectorAll('[data-i]').forEach(control => {
      const i=Number(control.dataset.i),j=Number(control.dataset.j);
      control.onclick=() => choose(i,j,target?.[0]===i?target[1]:undefined);
      if (control.draggable) control.ondragstart=ev=>ev.dataTransfer.setData('text/plain',i+':'+j);
    });
    node.querySelectorAll('[data-select]').forEach(sel => {sel.onchange=() => {answers[Number(sel.dataset.select)]=sel.value===''?[]:[Number(sel.value)];render();};});
    node.querySelectorAll('[data-remove]').forEach(btn => {btn.onclick=() => {delete answers[Number(btn.dataset.remove)][Number(btn.dataset.slot)];target=null;render();};});
    node.querySelectorAll('[data-drop]').forEach(btn => {
      const i=Number(btn.dataset.drop),k=Number(btn.dataset.slot);
      btn.onclick=()=>{target=target?.[0]===i&&target[1]===k?null:[i,k];render();};
      btn.ondragover=ev=>ev.preventDefault();
      btn.ondrop=ev=>{ev.preventDefault();const data=ev.dataTransfer.getData('text/plain').match(/^(\d+):(\d+)$/);if(data&&Number(data[1])===i)choose(i,Number(data[2]),k);};
    });
  }
})();
