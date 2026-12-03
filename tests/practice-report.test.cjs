// node --test tests/practice-report.test.cjs
const test=require('node:test');
const assert=require('node:assert/strict');
globalThis.StudyModel=require('../js/model.js');
const {compute,localDateKey}=require('../js/practice-report.js');
const model=globalThis.StudyModel;
const now=new Date(2026,11,2,18);
const today=new Date(2026,11,2,12).toISOString();
const yesterday=new Date(2026,11,1,12).toISOString();
function bank(size) {
  return Array.from({length:size},(_,i)=>({id:'q'+i,section:i<50?'成人护理':'基础护理',
    topic:'perfusion',category:'Physiological Adaptation',skill:'Evaluate outcomes',difficulty:6}));
}
function answer(q,run,correct,at=today,meta={}) {
  return {id:run+'-'+q,kind:'answer',at,payload:{run,q,correct,score:Number(correct),max:1,seconds:5,...meta}};
}
function snapshot(run,revision,ms,at=today,ids=['q0']) {
  return {id:'practice:'+run,kind:'practiceState',at,payload:{run,revision,ids,pos:0,clock:{total:ms}}};
}
function report(qs,events) {return compute(qs,model.derive(events),events,now);}
const initial=Array.from({length:80},(_,i)=>answer('q'+i,'first',i<50,yesterday));
const repeats=Array.from({length:10},(_,i)=>answer('q'+(50+i),'again',true,today));

test('100 items: 80 unique, 50 correct, 30 errors; 80% coverage and 62.5% accuracy',()=>{
  const s=report(bank(100),initial).summary;
  assert.deepEqual([s.bankSize,s.uniqueQuestions,s.totalAttempts,s.correct,s.incorrect,s.unanswered],[100,80,80,50,30,20]);
  assert.equal(s.coverageRate,.8);assert.equal(s.correctRate,.625);
});
test('ten correct reviews increase cumulative accuracy without changing coverage',()=>{
  const d=report(bank(100),[...initial,...repeats]),s=d.summary;
  assert.deepEqual([s.uniqueQuestions,s.totalAttempts,s.correct,s.incorrect,s.firstAttempts,s.reviewAttempts],[80,90,60,30,80,10]);
  assert.equal(s.correctRate,60/90);assert.equal(s.firstCorrect,50);
  assert.equal(d.today.correctRate,1);assert.equal(d.week.correctRate,60/90);
  const row=d.sections.find(q=>q.section==='基础护理');
  assert.deepEqual([row.uniqueQuestions,row.latestCorrect,row.latestIncorrect,row.correct,row.incorrect],[30,10,20,10,30]);
});
test('bank expands to 1,000: completion becomes 8%, accuracy stays 66.7%',()=>{
  const s=report(bank(1000),[...initial,...repeats]).summary;
  assert.equal(s.coverageRate,.08);assert.equal(s.correctRate,60/90);assert.equal(s.unanswered,920);
});
test('FSRS exit and reentry do not erase any historical errors',()=>{
  const miss=answer('q0','first',false,yesterday,{reason:'careless'});
  const success=answer('q0','again',true,today);
  const relapse=answer('q0','third',false,new Date(2026,11,2,14).toISOString());
  const read=events=>report(bank(1),events).summary;
  assert.deepEqual([read([miss]).activeWrong,read([miss]).incorrect],[1,1]);
  assert.deepEqual([read([miss,success]).activeWrong,read([miss,success]).incorrect],[0,1]);
  assert.deepEqual([read([miss,success,relapse]).activeWrong,read([miss,success,relapse]).incorrect],[1,2]);
});
test('time uses a single latest snapshot per run and only falls back when that run has no valid clock',()=>{
  const ev=[answer('q0','r1',true,yesterday,{seconds:20}),answer('q1','r1',false,today,{seconds:10}),
    snapshot('r1',1,45000,yesterday),snapshot('r1',3,65000,today),snapshot('r1',2,55000,today),
    answer('q2','legacy',true,today,{seconds:7}),snapshot('empty',1,3000,today,['q2']),
    snapshot('unrelated',4,9999000,today,['retired']),answer('retired','old',true,today,{seconds:990})];
  const d=report(bank(5),ev);
  assert.equal(d.summary.totalSeconds,75);assert.equal(d.summary.answerSeconds,37);
  assert.equal(d.daily.reduce((s,r)=>s+r.seconds,0),75);
  assert.equal(d.today.seconds,55);assert.equal(d.week.seconds,75);
  assert.equal(report(bank(1),[answer('q0','r',true),snapshot('r',1,0)]).summary.totalSeconds,0);
});
test('weakness requires three distinct items in the same subject, counts partial credit as error, and ranks ties by error count',()=>{
  const qs=bank(8);
  for(let i=0;i<qs.length;i++){
    qs[i].section=i===6?'基础护理':'成人护理';
    qs[i].topic=i<3?'A':i<7?'B':'C';
  }
  const ev=qs.map((q,i)=>answer(q.id,'r',i===0||i===3||i===6,today,i===1?{score:1,max:2}:{}));
  ev.push(...[3,4,5].map(i=>answer('q'+i,'repeat',i===3,today)));
  const d=report(qs,ev);
  assert.deepEqual(d.weakTopics.map(r=>[r.topic,r.section,r.uniqueQuestions,r.incorrect]),
    [['B','成人护理',3,4],['A','成人护理',3,2]]);
  assert.equal(d.summary.partialAttempts,1);assert.equal(d.summary.correctRate,4/11);
  assert.equal(d.summary.averageScoreRate,4.5/11);
  assert.ok(d.weakTopics.every(r=>r.personalDifficulty>=1&&r.retrievability>=0&&r.retrievability<=1));
});
test('empty dates return missing percentages; unindexed IDs, duplicate events and same-run repeat submissions do not inflate totals',()=>{
  const original=answer('q0','r',true);
  const ignored={...original,id:'other-id',at:new Date(Date.parse(today)+1000).toISOString(),payload:{...original.payload,correct:false,score:0}};
  const d=report(bank(2),[original,original,ignored,answer('obsolete','x',true)]);
  assert.equal(d.summary.totalAttempts,1);assert.equal(d.summary.correct,1);
  assert.equal(d.last7.length,7);assert.equal(d.today.key,localDateKey(now));
  assert.equal(d.last7[0].correctRate,null);
  const empty=report([],[]);
  assert.equal(empty.summary.coverageRate,null);assert.equal(empty.summary.correctRate,null);
  assert.deepEqual(empty.weakTopics,[]);assert.equal(empty.sections.length,6);
});

test('old protected questions without subject, topic or skill count only in global statistics',()=>{
  const qs=Array.from({length:7},(_,i)=>({id:'q'+i,type:'MCQ'}));
  const ev=qs.map(q=>answer(q.id,'s',false));
  ev.push({kind:'practiceState',at:yesterday,payload:{run:'untimed',ids:['q0']}});
  const d=report(qs,ev);
  assert.equal(d.summary.totalAttempts,7);assert.equal(d.summary.incorrect,7);
  assert.equal(d.summary.totalSeconds,35);assert.equal(d.sections.length,6);
  assert.equal(d.topics.length,0);assert.equal(d.weakTopics.length,0);
  assert.equal(d.daily.length,1);
});
