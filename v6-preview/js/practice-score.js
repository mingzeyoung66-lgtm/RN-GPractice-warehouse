(function(root) {
  function selected(part, values) {
    return [...new Set(values || [])].filter(k => Number.isInteger(k) && k >= 0 && k < part.options.length);
  }
  function normalized(value) {
    return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  }
  function valid(q, answers) {
    return q.parts.every((p,i) => {
      if (q.type === 'Text cloze') return Boolean(normalized(answers[i]?.[0]));
      const values = selected(p, answers[i]);
      return values.length > 0 && (p.n == null || values.length === p.n);
    });
  }
  function score(q, answers) {
    const units = q.parts.map((p,i) => {
      if (q.type === 'Text cloze') {
        const match = p.keys.find(key => normalized(p.options[key]) === normalized(answers[i]?.[0]));
        return {hits:match === undefined ? [] : [match],wrong:[],missed:match === undefined ? [p.keys[0]] : [],
          earned:Number(match !== undefined),max:1};
      }
      const values = selected(p, answers[i]);
      if (q.type === 'Ordered response') {
        const correct = values.length === p.keys.length && p.keys.every((key, i) => key === values[i]);
        return {hits:correct ? p.keys : [],wrong:[],missed:correct ? [] : p.keys,earned:Number(correct),max:1};
      }
      const hits = p.keys.filter(k => values.includes(k));
      const wrong = values.filter(k => !p.keys.includes(k));
      const missed = p.keys.filter(k => !values.includes(k));
      const debit = ['plus','plusMinus'].includes(q.rule) ? wrong.length : 0;
      return {hits,wrong,missed,earned:Math.max(0,hits.length-debit),max:p.keys.length};
    });
    if (q.rule === 'rationale') {
      // First response is the controlling decision. Each linked reason is one scoring unit.
      const correct = u => u.earned===u.max && !u.wrong.length;
      const reasons = units.slice(1), max = Math.max(1,reasons.length);
      return {earned:correct(units[0]) ? (reasons.length ? reasons.filter(correct).length : 1) : 0, max, units};
    }
    return {earned:units.reduce((n,u)=>n+u.earned,0),max:units.reduce((n,u)=>n+u.max,0),units};
  }
  const api={score,valid};
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.PracticeScore=api;
})(globalThis);
