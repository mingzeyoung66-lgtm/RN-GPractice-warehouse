/* Pure domain model, shared with Node tests. No bank text is persisted. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudyModel=factory()})(globalThis,()=>{
'use strict';
const DAY=86400000, TYPES=['MCQ','SATA','MATRIX','BOWTIE','CLOZE','ORDER','HIGHLIGHT','TREND'];
const uuid=()=>crypto.randomUUID();
const iso=()=>new Date().toISOString();
const order=(a,b)=>(a.seq&&b.seq?Number(a.seq)-Number(b.seq):a.seq?-1:b.seq?1:a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
const fmt=q=>q.format || (q.caseId||!['MCQ','SATA'].includes(q.type)?'NGN':'Traditional');
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
function grade(q,a){let max=1,score=0;if(q.type==='MATRIX'||q.type==='BOWTIE'||q.type==='CLOZE'){const rows=q.rows||[];max=rows.length||1;score=rows.reduce((n,r)=>n+(same(a.filter(x=>x.startsWith(r.id+':')).map(x=>x.slice(r.id.length+1)),r.correct||[])?1:0),0)}else if(q.type==='ORDER'){score=JSON.stringify(a)===JSON.stringify(q.correct)?1:0}else if(q.scoring==='plusMinus'){max=q.correct.length||1;score=Math.max(0,a.reduce((n,x)=>n+(q.correct.includes(x)?1:-1),0));score=Math.min(max,score)}else score=same(a,q.correct||[])?1:0;return {score,max,correct:score===max}}
function derive(events){const attempts=[],sessions=new Map(),bookmarks=new Map(),cards=new Map(),notes=new Map(),goals=new Map(),seen=new Set();let goal=30;for(const e of [...events].sort(order)){const p=e.payload||{};switch(e.kind){case 'start':if(!sessions.has(p.run))sessions.set(p.run,{...p,at:e.at,answers:{},drafts:{},flags:{},done:false});break;case 'answer':{const key=p.run+'|'+p.q; if(!seen.has(key)){seen.add(key);const a={...p,at:e.at,eventId:e.id};attempts.push(a);const s=sessions.get(p.run);if(s)s.answers[p.q]=a;}break}case 'draft':{const s=sessions.get(p.run);if(s)s.drafts[p.q]=p.selected;break}case 'position':{const s=sessions.get(p.run);if(s)s.position=p.position;break}case 'flag':{const s=sessions.get(p.run);if(s)s.flags[p.q]=p.value;break}case 'finish':{const s=sessions.get(p.run);if(s)s.done=true;break}case 'bookmark':bookmarks.set(p.q,p.value);break;case 'note':notes.set(p.q,String(p.text||'').slice(0,8000));break;case 'reason':{const a=attempts.find(a=>a.eventId===p.target);if(a){if(p.field==='familiarity')a.familiarity=p.value;else a.reason=p.value;}break}case 'review':{const k=p.group+'|'+p.item,prev=cards.get(k),g=({again:1,hard:2,good:3,easy:4})[p.rating]||3;const state=fsrs(prev?.memory,g,e.at),streak=g===1?0:(prev?.streak||0)+1;const interval=g===1?10*60000:Math.max(DAY,state.S*DAY);cards.set(k,{streak,due:new Date(state.at+interval).toISOString(),rating:p.rating,memory:state});break}case 'goal':goal=p.value;break;}}
const byQ=new Map();for(const a of attempts){const h=byQ.get(a.q)||[];h.push(a);byQ.set(a.q,h)}for(const h of byQ.values())h.sort((a,b)=>a.at.localeCompare(b.at)||a.eventId.localeCompare(b.eventId));return {attempts,sessions,bookmarks,cards,notes,goal,byQ}}
// FSRS-4.5 published D/S/R equations with default parameters.
// Source: https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm
// Nursing practice policy: severity, personal accuracy and familiarity adjust queue priority,
// target retention and mastery thresholds; not Anki's parameter optimizer.
const W=[0.4872,1.4003,3.7145,13.8206,5.1618,1.2298,0.8975,0.031,1.6474,0.1367,1.0461,2.1072,0.0793,0.3246,1.587,0.2272,2.8755], F=19/81;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const recall=(s,t)=>Math.pow(1+F*Math.max(0,t)/Math.max(.01,s),-.5);
function fsrs(prev,g,at,params={initial:1,growth:1}){let D,S;const time=typeof at==='number'?at:Date.parse(at);if(!prev){D=clamp(W[4]-(g-3)*W[5],1,10);S=W[g-1]*params.initial}else{const r=recall(prev.S,(time-prev.at)/DAY);D=clamp(W[7]*W[4]+(1-W[7])*(prev.D-W[6]*(g-3)),1,10);S=g===1?Math.min(prev.S,W[11]*Math.pow(prev.D,-W[12])*(Math.pow(prev.S+1,W[13])-1)*Math.exp(W[14]*(1-r))):prev.S*(1+params.growth*Math.exp(W[8])*(11-prev.D)*Math.pow(prev.S,-W[9])*Math.expm1(W[10]*(1-r))*(g===2?W[15]:g===4?W[16]:1));}return {D,S:clamp(S,.01,36500),at:time}}
function severity(a){if(a.correct)return 0;if(a.reason==='careless')return 1;if(a.reason==='knowledge'||a.reason==='judgment')return 3;if(a.reason==='english')return 2;if(a.familiarity==='unfamiliar')return 3;if(a.familiarity==='familiar')return 1;if(Number(a.max)>1)return a.score/a.max<.34?3:a.score/a.max>=.67?1:2;return 2}
function mastery(h=[],now=Date.now(),accuracy=.75,params={initial:1,growth:1}){if(!h.length)return {label:'未练习',streak:0,due:null,wrong:false,isDue:false,priority:0};let memory=null,streak=0,lapses=0,level=0,failAt=null,passAt=null,wrong=false;for(const a of h){const t=Date.parse(a.at);if(!Number.isFinite(t))continue;if(!a.correct){level=severity(a);streak=0;lapses++;failAt=t;passAt=null;wrong=true;memory=fsrs(memory,1,t,params)}else{const g=a.familiarity==='unfamiliar'||a.familiarity==='uncertain'?2:a.familiarity==='familiar'?4:3;memory=fsrs(memory,g,t,params);if(failAt!==null&&t-failAt>=20*60000&&(passAt===null||t-passAt>=20*60000)){streak++;passAt=t}if(wrong&&streak>=(level===3?3:level===2?2:1))wrong=false}}
if(!memory)return {label:'未练习',streak:0,due:null,wrong:false,isDue:false,priority:0};
const last=h[h.length-1],target=clamp(.9+(1-accuracy)*.035+(wrong?level*.008:0),.9,.96),days=memory.S/F*(Math.pow(target,-2)-1);
let interval=days*DAY;if(!last.correct)interval=Math.min(interval,[0,DAY,6*3600000,20*60000][level]||6*3600000);else if(wrong)interval=Math.min(interval,(level===3?1:level===2?2:3)*DAY);
const due=memory.at+Math.max(20*60000,interval),r=recall(memory.S,(now-memory.at)/DAY),isDue=due<=now;
const priority=(isDue?100:0)+(wrong?20+level*12:0)+(1-r)*30+Math.min(lapses,8)*2+memory.D+(1-accuracy)*15+Math.max(0,now-due)/DAY;
return {label:wrong?['','轻度待复习','中度待复习','重点待复习'][level]:lapses?'已掌握':'正常复习',streak,wrong,due:new Date(due).toISOString(),isDue,priority,level,lapses,retention:r,stability:memory.S,difficulty:memory.D}}

// Regularized restricted FSRS fitting: two multipliers, not full Anki optimization.
const fitCache=new WeakMap();
function rating(a){return !a.correct?1:a.familiarity==='unfamiliar'||a.familiarity==='uncertain'?2:a.familiarity==='familiar'?4:3}
function fitMemory(d){if(fitCache.has(d))return fitCache.get(d);const histories=[...d.byQ.values()].map(h=>h.filter(a=>Number.isFinite(Date.parse(a.at))).slice().sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)));let n=0,success=0;for(const h of histories)for(let i=1;i<h.length;i++)if(Date.parse(h[i].at)-Date.parse(h[i-1].at)>=20*60000){n++;success+=h[i].correct?1:0}
const base={initial:1,growth:1,n,trained:false};if(n<20||success<3||n-success<3){fitCache.set(d,base);return base}
function loss(params){let l=0;for(const h of histories){let mem=null;for(const a of h){const t=Date.parse(a.at);if(mem&&t-mem.at>=20*60000){const p=clamp(recall(mem.S,(t-mem.at)/DAY),.001,.999);l-=a.correct?Math.log(p):Math.log(1-p)}mem=fsrs(mem,rating(a),t,params)}}return l/n+(.12+3/n)*(Math.log(params.initial)**2+Math.log(params.growth)**2)}
let best=base,value=loss(base);for(const initial of [.4,.6,.8,1,1.25,1.6,2.2])for(const growth of [.5,.75,1,1.35,1.8]){const candidate={initial,growth,n,trained:true},v=loss(candidate);if(v<value-1e-9){value=v;best=candidate}}const result={...best,trained:true,loss:value};fitCache.set(d,result);return result}
function personalizedMastery(h,d,now=Date.now()){return mastery(h,now,personalAccuracy(d),fitMemory(d))}
function difficulty(q){const v=Number(q?.difficulty);return Number.isFinite(v)&&v>=1&&v<=10?v:5}
const logistic=x=>1/(1+Math.exp(-x));
const itemLocation=q=>(difficulty(q)-5.5)*.65;
function fraction(a) {
  return Number(a.max)>0 && Number.isFinite(Number(a.score)) ? clamp(Number(a.score)/a.max,0,1) : Number(Boolean(a.correct));
}
// Ordered partial-credit likelihood with fixed training thresholds. One response
// supplies at most one item's worth of evidence, regardless of its number of keys.
function ability(qs,d) {
  const map=new Map(qs.map(q=>[q.id,q])), groups=new Map();
  let n=0;
  for (const [id,history] of d.byQ) {
    const q=map.get(id), a=history[0];
    if (!q || !a) continue;
    const max=clamp(Math.round(a.max||1),1,24), key=difficulty(q)+'/'+max;
    const g=groups.get(key)||{b:itemLocation(q),max,count:0,sum:0};
    g.count++; g.sum+=fraction(a)*max; n++; groups.set(key,g);
  }
  const grid=[];
  for(let k=-20;k<=20;k++) {
    const t=k/5;
    let log=-t*t/4.5;
    for(const g of groups.values()) {
      let logits=[0], cumulative=0;
      for(let i=1;i<=g.max;i++){
        const threshold=g.max===1?0:1.3*((i-1)/(g.max-1)-.5);
        cumulative+=t-g.b-threshold; logits.push(cumulative);
      }
      const peak=Math.max(...logits);
      const norm=peak+Math.log(logits.reduce((s,v)=>s+Math.exp(v-peak),0));
      // Score-specific threshold offsets are constant across theta and cancel.
      log+=(g.sum*(t-g.b)-g.count*norm)/g.max;
    }
    grid.push({t,log});
  }
  const peak=Math.max(...grid.map(x=>x.log));
  let sum=0, first=0, second=0;
  for(const x of grid){const w=Math.exp(x.log-peak);sum+=w;first+=w*x.t;second+=w*x.t*x.t;}
  const theta=first/sum;
  return {theta,se:Math.sqrt(Math.max(0,second/sum-theta*theta)),n,level:clamp(5.5+theta/.65,1,10)};
}
// Personal skill estimates: first exposures only; no shared learner data and no mutation of base difficulty.
// Shrink group residuals toward zero when observations are sparse.
const profileCache=new WeakMap();
function skillProfile(qs,d){const cached=profileCache.get(d);if(cached?.qs===qs)return cached.value;const est=ability(qs,d),groups=new Map(),map=new Map(qs.map(q=>[q.id,q]));for(const [id,h] of d.byQ){const q=map.get(id),a=h[0];if(!q||!a)continue;const p=logistic(est.theta-itemLocation(q)),y=fraction(a);for(const k of [...new Set([q.topic&&'topic:'+q.topic,q.category&&'category:'+q.category,q.skill&&'skill:'+q.skill,...(q.tags||[]).map(t=>'tag:'+t)].filter(Boolean))]){const v=groups.get(k)||{n:0,residual:0,info:0};v.n++;v.residual+=y-p;v.info+=p*(1-p);groups.set(k,v)}}const value={est,groups};profileCache.set(d,{qs,value});return value}
function personalDifficulty(q,profile){const t=profile.groups.get('topic:'+q.topic),c=profile.groups.get('category:'+q.category);const adj=v=>v?clamp(v.residual/(v.info+2),-1.5,1.5):0;const sk=profile.groups.get('skill:'+q.skill);
const tagGroups=(q.tags||[]).map(v=>profile.groups.get('tag:'+v)).filter(Boolean);
const related=tagGroups.length?tagGroups.reduce((n,v)=>n+adj(v),0)/tagGroups.length:adj(c);
const shift=.4*(t?adj(t):related)+.25*adj(c)+.2*adj(sk)+.15*related;const theta=profile.est.theta+shift,p=logistic(theta-itemLocation(q));return {base:difficulty(q),personal:clamp(5.5+(itemLocation(q)-theta)/.65,1,10),probability:p,topicCount:t?.n||0,categoryCount:c?.n||0,theta}}
const blueprint={'Management of Care':.18,'Safety and Infection Prevention and Control':.13,'Health Promotion and Maintenance':.09,'Psychosocial Integrity':.09,'Basic Care and Comfort':.09,'Pharmacological and Parenteral Therapies':.16,'Reduction of Risk Potential':.12,'Physiological Adaptation':.14};
function adaptiveNext(qs,d,excluded=[],all=qs){
  const used=new Set(excluded), profile=skillProfile(all,d), groups=new Map(), counts=new Map(), sections=new Map();
  let seen=0;
  for(const q of qs){
    const id=q.case||q.caseId||q.id;
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(q);
    if(d.byQ.has(q.id)){seen++;counts.set(q.category,(counts.get(q.category)||0)+1);sections.set(q.section,(sections.get(q.section)||0)+1);}
  }
  let best=null, bestRank=Infinity;
  for(const unit of groups.values()){
    if(unit.some(q=>used.has(q.id)||d.byQ.has(q.id))) continue;
    if(unit[0].case && unit.length!==6) continue;
    let rank=0;
    for(const q of unit){
      const imbalance=((counts.get(q.category)||0)-seen*(blueprint[q.category]||.12))/(seen+5);
      rank+=Math.abs(personalDifficulty(q,profile).probability-.5)+.45*imbalance+.15*(sections.get(q.section)||0)/(seen+5);
    }
    rank/=unit.length;
    if(rank<bestRank){best=unit;bestRank=rank;}
  }
  return (best||[]).slice().sort((a,b)=>(a.step||0)-(b.step||0));
}
const accuracyCache=new WeakMap();
function personalAccuracy(d){if(accuracyCache.has(d))return accuracyCache.get(d);const a=[...d.byQ.values()].map(h=>h[0]);const v=(3+a.filter(x=>x.correct).length)/(4+a.length);accuracyCache.set(d,v);return v}
function ranked(qs,d){const accuracy=personalAccuracy(d);const category=new Map();for(const q of qs){const h=d.byQ.get(q.id);if(h?.length){let v=category.get(q.category)||[0,0];v[0]++;v[1]+=h[0].correct?1:0;category.set(q.category,v)}}const rank=q=>{const m=personalizedMastery(d.byQ.get(q.id),d),v=category.get(q.category)||[0,0];return m.priority+(v[0]?15*(1-v[1]/v[0]):0)};return qs.slice().sort((a,b)=>rank(b)-rank(a)||String(a.id).localeCompare(String(b.id)))}
function select(qs,d,opts={}){let a=qs.filter(q=>(!opts.format||opts.format==='all'||fmt(q)===opts.format)&&(!opts.type||opts.type==='all'||q.type===opts.type)&&(!opts.category||opts.category==='all'||q.category===opts.category));if(opts.pool==='unused')a=a.filter(q=>!d.byQ.has(q.id));if(opts.pool==='incorrect')a=a.filter(q=>personalizedMastery(d.byQ.get(q.id),d).wrong);if(opts.pool==='bookmarked')a=a.filter(q=>d.bookmarks.get(q.id));if(opts.pool==='due')a=a.filter(q=>personalizedMastery(d.byQ.get(q.id),d).isDue);if(['incorrect','due','smart'].includes(opts.pool)){a=ranked(a,d)}else if(opts.random){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}}return a.slice(0,opts.count||a.length)}
function stats(qs,d){const a=d.attempts,first=[...d.byQ.values()].map(h=>h[0]),firstSet=new Set(first),repeat=a.filter(x=>!firstSet.has(x)),pct=x=>x.length?Math.round(100*x.filter(y=>y.correct).length/x.length):null,ids=new Set(qs.map(q=>q.id));return {total:a.length,unique:[...d.byQ.keys()].filter(x=>ids.has(x)).length,first:pct(first),repeat:pct(repeat),due:qs.filter(q=>mastery(d.byQ.get(q.id)).isDue).length,today:a.filter(x=>new Date(x.at).toDateString()===new Date().toDateString()).length,seconds:a.reduce((n,x)=>n+(x.seconds||0),0)}}
return {uuid,iso,order,fmt,grade,derive,mastery,select,stats,fsrs,recall,severity,personalAccuracy,ranked,fitMemory,personalizedMastery,ability,adaptiveNext,difficulty,skillProfile,personalDifficulty,TYPES};});
