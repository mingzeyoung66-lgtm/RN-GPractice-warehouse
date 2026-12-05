const PracticeView = (() => {
  const escapes = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
  const e = value => String(value ?? '').replace(/[&<>"']/g, ch => escapes[ch]);
  const option = (value, label, selected) =>
    `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(label)}</option>`;
  const genericLabels = new Set(['response', 'responses', 'answer', 'answers', 'choice', 'options']);
  const scoringNames = {plus: '按评分单元加减分', plusMinus: '按评分单元加减分', rationale: '关联理由计分'};

  function choice(part, row, column, answers, locked, drag, native) {
    const selected = answers.includes(column);
    if (native) {
      const type=part.n===1?'radio':'checkbox';
      return `<label class="choice native-choice${selected?' selected':''}">
        <input type="${type}" name="choice-${row}" data-i="${row}" data-j="${column}" ${selected?'checked':''} ${locked?'disabled':''}>
        <span lang="en">${e(part.options[column])}</span></label>`;
    }
    return `<button type="button" class="choice${selected ? ' selected' : ''}"
      data-i="${row}" data-j="${column}" aria-pressed="${selected}"
      ${locked ? 'disabled' : drag ? 'draggable="true"' : ''}>
      <b class="option-number">${column + 1}.</b><span lang="en">${e(part.options[column])}</span></button>`;
  }

  function matrix(q, answers, locked) {
    const headings = q.parts[0].options.map(label => `<th scope="col" lang="en">${e(label)}</th>`).join('');
    const rows = q.parts.map((part, i) => {
      const cells = part.options.map((label, j) => `<td><label class="matrix-target">
        <input type="${part.n === 1 ? 'radio' : 'checkbox'}" aria-label="${e(part.label)} · ${e(label)}" name="row${i}"
        data-i="${i}" data-j="${j}" ${answers[i]?.includes(j) ? 'checked' : ''} ${locked ? 'disabled' : ''}>
        </label></td>`).join('');
      return `<tr><th scope="row" lang="en">${e(part.label)}</th>${cells}</tr>`;
    }).join('');
    return `<div class="scroll" tabindex="0" role="region" aria-label="作答矩阵"><table class="matrix">
      <thead><tr><th scope="col">项目</th>${headings}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function ordered(part, row, answers, locked) {
    const values = answers?.length ? answers : part.options.map((_, j) => j);
    return '<ol class="order-list">' + values.map((value, i) =>
      `<li data-order-row="${row}" data-order-index="${i}" ${locked ? '' : 'draggable="true"'}>
        <div><span lang="en">${e(part.options[value])}</span>
          ${locked ? '' : `<span class="order-controls">
            <button type="button" data-shift="-1" aria-label="上移第 ${i + 1} 项" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" data-shift="1" aria-label="下移第 ${i + 1} 项" ${i === values.length - 1 ? 'disabled' : ''}>↓</button>
          </span>`}
        </div>
      </li>`).join('') + '</ol>';
  }

  function controls(q, answers, locked, target) {
    const disabled = locked ? 'disabled' : '';
    if (q.type.startsWith('Matrix')) return matrix(q, answers, locked);

    const dropdown = (part, i) => `<select data-select="${i}" aria-label="${e(part.label)}" ${disabled}>
      ${option('', '请选择…', answers[i]?.[0] ?? '')}
      ${part.options.map((label, j) => option(j, label, answers[i]?.[0])).join('')}</select>`;
    if (q.type === 'Drop-down table' || q.type === 'Highlight table') {
      const rows = q.parts.map((part, i) => {
        if (q.type === 'Drop-down table') {
          return `<tr><th scope="row" lang="en">${e(part.label)}</th><td>${dropdown(part, i)}</td></tr>`;
        }
        return part.options.map((label, j) => {
          const [name, ...description] = label.split(' | ');
          const selected = answers[i]?.includes(j) || false;
          return `<tr><th scope="row" lang="en">${e(name)}</th><td><button lang="en" data-i="${i}" data-j="${j}"
            aria-pressed="${selected}" ${disabled}>${e(description.join(' | ') || label)}</button></td></tr>`;
        }).join('');
      }).join('');
      return `<div class="scroll" tabindex="0" role="region" aria-label="作答表格"><table class="matrix"><tbody>${rows}</tbody></table></div>`;
    }
    const drag = q.type.startsWith('Drag-and-drop') || q.type === 'Bow-tie';
    const groups = q.parts.map((part, i) => {
      const selected = answers[i] || [];
      const groupName = genericLabels.has(part.label.trim().toLowerCase()) ? '' : part.label;
      const heading = groupName ? `<h3 lang="en">${e(groupName)}</h3>` : '';
      let slots = '';
      if (drag) {
        slots = '<p class="slot-label">答案位置</p><div class="drop-slots">' +
          Array.from({length: part.n || 1}, (_, k) => {
            const filled = Number.isInteger(selected[k]);
            const active = target?.[0] === i && target[1] === k;
            const label = filled ? part.options[selected[k]] : `选择位置 ${k + 1}`;
            return `<div class="slot-wrap"><button type="button" class="slot${active ? ' active' : ''}${filled ? ' filled' : ''}"
              data-drop="${i}" data-slot="${k}" aria-pressed="${active}" ${disabled}>${e(label)}</button>
              ${filled ? `<button type="button" class="remove" data-remove="${i}" data-slot="${k}" aria-label="移除位置 ${k + 1} 的答案" ${disabled}>×</button>` : ''}</div>`;
          }).join('') + '</div><p class="slot-label">备选项</p>';
      }
      const control = q.type === 'Ordered response' ? ordered(part, i, selected, locked)
        : q.type === 'Text cloze' ? `<input type="text" data-text="${i}" value="${e(selected[0])}"
          aria-label="${e(part.label)}" autocomplete="off" ${disabled}>`
        : q.type.startsWith('Drop-down') ? dropdown(part, i)
        : '<div class="option-list">' + part.options.map((_, j) => choice(part, i, j, selected, locked, drag, !drag && !q.type.startsWith('Highlight'))).join('') + '</div>';
      return `<section class="group">${heading}${slots}${control}</section>`;
    }).join('');
    return `<div class="${q.type === 'Bow-tie' ? 'bow' : 'response-groups'}">${groups}</div>`;
  }

  function records(q, selected) {
    const panels = q.records.map(([title, body]) => {
      const lines = body.split('\n');
      const table = lines.length > 1 && lines.every(line => line.includes('|'));
      const text = table
        ? '<div class="scroll" tabindex="0" role="region" aria-label="病例资料表格"><table class="matrix chart-table" lang="en"><tbody>' + lines.map(line =>
          '<tr>' + line.split('|').map(cell => `<td>${e(cell.trim())}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>'
        : `<div class="chart-text" lang="en">${e(body)}</div>`;
      return {title:recordLabel[title] || title, text};
    });
    if (selected === undefined) return panels.map(({title,text}) =>
      `<details class="chart-entry" open><summary>${e(title)}</summary>${text}</details>`).join('');
    if (panels.length === 1) return panels[0].text;
    const active = panels[selected] ? selected : 0;
    return '<div class="chart-tabs" role="group" aria-label="患者记录分类">' +
      panels.map(({title}, i) => `<button type="button" data-record-tab="${i}" aria-pressed="${i === active}">${e(title)}</button>`).join('') +
      '</div>' + panels[active].text;
  }

  function feedback(q, r, attempt = {}) {
    const details = PracticeScore.score(q, r.answers || []);
    const grade = r.earned === r.max && r.max > 0 ? 'correct' : r.earned > 0 ? 'partial' : 'incorrect';
    const status = {correct: '回答正确', partial: '部分正确', incorrect: '回答错误'}[grade];
    const marker = {correct: '✓', partial: '◐', incorrect: '×'}[grade];
    const groups = q.parts.map((part, i) => {
      const unit = details.units[i];
      if (q.type === 'Ordered response') {
        return '<section class="feedback-unit"><h4>正确顺序</h4><ol>' +
          part.keys.map(key => '<li lang="en">' + e(part.options[key]) + '</li>').join('') + '</ol></section>';
      }
      const lines = [
        ['hit', '选对', unit.hits], ['wrong', '误选', unit.wrong], ['missed', '漏选', unit.missed]
      ].flatMap(([kind, label, indices]) => indices.map(k =>
        `<li class="audit-line ${kind}"><span>${label}</span><div lang="en">${k + 1}. ${e(part.options[k])}</div></li>`)).join('');
      const groupName = genericLabels.has(part.label.trim().toLowerCase()) ? '' : part.label;
      return `<section class="feedback-unit">${groupName ? `<h4 lang="en">${e(groupName)}</h4>` : ''}<ul>${lines}</ul></section>`;
    }).join('');
    const select = (field, entries) => `<select data-rating="${e(r.attemptId)}" data-field="${field}">
      ${Object.entries(entries).map(([k,v]) => option(k,v,attempt[field] || '')).join('')}</select>`;
    const ratings = r.attemptId ? '<div class="filters feedback-ratings"><label>熟悉度（选填）' +
      select('familiarity',{'':'自动判断',unfamiliar:'不熟悉',uncertain:'不确定',familiar:'熟悉'}) + '</label>' +
      (r.earned < r.max ? '<label>错误原因（选填）' +
        select('reason',{'':'自动判断',knowledge:'知识点不熟',judgment:'临床判断',english:'英语理解',careless:'读错或粗心',other:'其他'}) + '</label>' : '') +
      '</div>' : '';
    return `<article class="panel feedback feedback-${grade}">
      <div class="feedback-banner"><strong><span aria-hidden="true">${marker}</span> ${status}</strong><span>得分 <b>${e(r.earned)} / ${e(r.max)}</b></span></div>
      <div class="feedback-content"><small>${e(q.id)} · 训练评分 · ${e(scoringNames[q.rule] || '逐项计分')}</small>
      <h3 lang="en">${e(q.stem)}</h3>${groups}
      <div class="bilingual-rationale"><section><h3>英文解析</h3><p class="preserve" lang="en">${e(q.why)}</p></section></div>${ratings}</div></article>`;
  }
  return {e, option, controls, records, feedback};
})();
