const PracticeView = (() => {
  const e = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const option = (value,label,selected) => '<option value="'+e(value)+'" '+(value===selected?'selected':'')+'>'+e(label)+'</option>';
  function choice(p,i,j,a,disabled,drag){
    const chosen=a.includes(j);
    return '<button type="button" class="choice '+(chosen?'selected':'')+'" data-i="'+i+'" data-j="'+j+'" aria-pressed="'+chosen+'" '+(disabled?'disabled':'')+(drag?' draggable="true"':'')+'><b>'+(j+1)+'.</b><span lang="en">'+e(p.options[j])+'</span></button>';
  }
  function controls(q,answers,locked,target){
    const dis=locked?'disabled':'';
    if(q.type.startsWith('Matrix')){
      return '<div class="scroll"><table class="matrix"><thead><tr><th>临床发现</th>'+q.parts[0].options.map(o=>'<th>'+e(o)+'</th>').join('')+'</tr></thead><tbody>'+q.parts.map((p,i)=>'<tr><th>'+e(p.label)+'</th>'+p.options.map((o,j)=>'<td><input type="'+(p.n===1?'radio':'checkbox')+'" aria-label="'+e(p.label+' '+o)+'" name="row'+i+'" data-i="'+i+'" data-j="'+j+'" '+((answers[i]||[]).includes(j)?'checked':'')+' '+dis+'></td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    }
    const dropdown=(p,i)=>'<select data-select="'+i+'" aria-label="'+e(p.label)+'" '+dis+'>'+option('','请选择…',null)+p.options.map((o,j)=>option(j,o,answers[i]?.[0])).join('')+'</select>';
    if(q.type==='Drop-down table')return '<div class="scroll"><table class="matrix"><tbody>'+q.parts.map((p,i)=>'<tr><th>'+e(p.label)+'</th><td>'+dropdown(p,i)+'</td></tr>').join('')+'</tbody></table></div>';
    if(q.type==='Highlight table')return '<div class="scroll"><table class="matrix"><tbody>'+q.parts.flatMap((p,i)=>p.options.map((o,j)=>{const [label,...v]=o.split(' | ');const selected=(answers[i]||[]).includes(j);return '<tr><th>'+e(label)+'</th><td><button data-i="'+i+'" data-j="'+j+'" aria-pressed="'+selected+'" '+dis+'>'+e(v.join(' | ')||o)+'</button></td></tr>'})).join('')+'</tbody></table></div>';
    const drag=q.type.startsWith('Drag-and-drop')||q.type==='Bow-tie';
    return '<div class="'+(q.type==='Bow-tie'?'bow':'')+'">'+q.parts.map((p,i)=>{
      const a=answers[i]||[];
      let slots='';
      if(drag)slots='<p class="muted">答案位置</p>'+Array.from({length:p.n||1},(_,k)=>{
        const picked=Number.isInteger(a[k]), active=target?.[0]===i&&target[1]===k;
        return '<div class="slot-wrap"><button class="slot '+(active?'active':'')+'" data-drop="'+i+'" data-slot="'+k+'" aria-pressed="'+active+'" '+dis+'>'+e(picked?p.options[a[k]]:'选择位置 '+(k+1))+'</button>'+(picked?'<button class="remove" data-remove="'+i+'" data-slot="'+k+'" aria-label="移除所选答案" '+dis+'>×</button>':'')+'</div>';
      }).join('')+'<p class="muted">备选项</p>';
      return '<section class="group"><h3>'+e(p.label)+'</h3>'+slots+(q.type.startsWith('Drop-down')?dropdown(p,i):'<div class="option-list">'+p.options.map((o,j)=>choice(p,i,j,a,locked,drag)).join('')+'</div>')+'</section>';
    }).join('')+'</div>';
  }
  function records(q){
    return q.records.map(([title,body])=>{
      const lines=body.split('\n');
      const value=lines.length>1&&lines.every(line=>line.includes('|'))?'<div class="scroll"><table class="matrix"><tbody>'+lines.map(l=>'<tr>'+l.split('|').map(cell=>'<td>'+e(cell.trim())+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<pre lang="en">'+e(body)+'</pre>';
      return '<section><h3>'+e(recordLabel[title]||title)+'</h3>'+value+'</section>';
    }).join('');
  }
  const names={plus:'按评分单元加减分',zeroOne:'逐项计分',rationale:'关联理由计分'};
  function feedback(q,r,attempt={}){
    const details=PracticeScore.score(q,r.answers||[]);
    const groups=q.parts.map((p,i)=>{
      const u=details.units[i], line=(label,arr)=>arr.length?'<p>'+label+' · '+arr.map(k=>e(p.options[k])).join(' / ')+'</p>':'';
      return '<div><strong>'+e(p.label)+'</strong>'+line('选对',u.hits)+line('误选',u.wrong)+line('漏选',u.missed)+'</div>';
    }).join('');
    const select=(field,entries)=>'<select data-rating="'+e(r.attemptId)+'" data-field="'+field+'">'+Object.entries(entries).map(([k,v])=>option(k,v,attempt[field]||'')).join('')+'</select>';
    return '<article class="panel feedback"><small>'+e(q.id)+' · 训练评分 · '+e(names[q.rule]||'逐项计分')+'</small><h3>'+e(q.stem)+'</h3><strong>得分 '+e(r.earned)+' / '+e(r.max)+'</strong>'+groups+'<h3>英文解析</h3><p lang="en">'+e(q.why)+'</p><h3>中文解析</h3><p>'+e(q.whyZh)+'</p>'+(r.attemptId?'<div class="filters"><label>熟悉度（选填）'+select('familiarity',{'':'自动判断',unfamiliar:'不熟悉',uncertain:'不确定',familiar:'熟悉'})+'</label>'+(r.earned<r.max?'<label>错误原因（选填）'+select('reason',{'':'自动判断',knowledge:'知识点不熟',judgment:'临床判断',english:'英语理解',careless:'读错或粗心',other:'其他'})+'</label>':'')+'</div>':'')+'</article>';
  }
  return {e,option,controls,records,feedback};
})();
