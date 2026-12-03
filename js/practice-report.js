/* Per-learner aggregates. Input histories belong to one account and are keyed by stable item ID. */
globalThis.PracticeReportData = (() => {
  const subjects = ['基础护理','成人护理','儿童护理','妇产科','精神科','药理学'];
  const clinicalSkills = ['Recognize cues','Analyze cues','Prioritize hypotheses','Generate solutions','Take action','Evaluate outcomes'];
  const ratio = (n,d) => d>0 ? n/d : null;
  const nonnegative = x => Number.isFinite(x) && x>=0 ? x : 0;
  function localDateKey(value) {
    if(value==null)return null;
    const d = new Date(value);
    if(!Number.isFinite(d.getTime()))return null;
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function scoreFraction(a) {
    if(Number.isFinite(a.score) && Number.isFinite(a.max) && a.max>0) {
      return Math.max(0,Math.min(1,a.score/a.max));
    }
    return Number(a.correct===true);
  }
  function row(key) {
    return {key,attempts:0,correct:0,firstAttempts:0,firstCorrect:0,partialAttempts:0,
      answerSeconds:0,seconds:0,scoreSum:0,last:new Map()};
  }
  function bucket(map,key) {
    if(!map.has(key))map.set(key,row(key));
    return map.get(key);
  }
  function count(r,id,a,first,fraction) {
    const correct = fraction===1;
    r.attempts++;
    r.correct+=Number(correct);
    r.firstAttempts+=Number(first);
    r.firstCorrect+=Number(first && correct);
    r.partialAttempts+=Number(fraction>0 && fraction<1);
    r.scoreSum+=fraction;
    r.answerSeconds+=nonnegative(a.seconds);
    r.last.set(id,correct);
  }
  function finish(r) {
    const {scoreSum,last,...data}=r;
    const uniqueQuestions=last.size;
    let latestCorrect=0;
    for(const correct of last.values())latestCorrect+=Number(correct);
    const incorrect=data.attempts-data.correct;
    return {...data,uniqueQuestions,latestCorrect,latestIncorrect:uniqueQuestions-latestCorrect,incorrect,
      reviewAttempts:data.attempts-data.firstAttempts,reviewCorrect:data.correct-data.firstCorrect,
      scoreRate:ratio(scoreSum,data.attempts),correctRate:ratio(data.correct,data.attempts),
      errorRate:ratio(incorrect,data.attempts)};
  }
  function latestSnapshots(events) {
    const latest=new Map();
    for(const evt of events) {
      const s=evt.payload;
      if(evt.kind!=='practiceState' || !s?.run)continue;
      const old=latest.get(s.run);
      // Revision determines causality even when devices disagree about wall time.
      if(!old || (s.revision||0)>(old.payload.revision||0) ||
         ((s.revision||0)===(old.payload.revision||0) && String(evt.at||'')>=String(old.at||'')))latest.set(s.run,evt);
    }
    return latest;
  }
  function compute(bank,derived,events=[],now=new Date()) {
    const end=new Date(now), todayKey=localDateKey(end);
    if(!todayKey)throw new TypeError('无效的报告日期');
    const dates=Array.from({length:7},(_,i)=>{
      const date=new Date(end);date.setDate(end.getDate()-6+i);
      return localDateKey(date);
    });
    const weekDates=new Set(dates);
    const index=new Map(bank.map(q=>[q.id,q]));
    const summary=row('all'),week=row('week');
    const sections=new Map(subjects.map(s=>[s,row(s)])), skills=new Map(clinicalSkills.map(s=>[s,row(s)]));
    const topics=new Map(),days=new Map(),runs=new Map(),sizes=new Map(),adaptive=[];
    let due=0,activeWrong=0;
    const model=globalThis.StudyModel;
    const source=derived?.byQ || new Map();
    const profile=model?.skillProfile(bank,derived||{byQ:source});
    for(const q of index.values())sizes.set(q.section,(sizes.get(q.section)||0)+1);
    for(const [id,history] of source) {
      const q=index.get(id);
      if(!q || !history?.length)continue;
      const section=sections.get(q.section);
      const skill=skills.get(q.skill);
      const label=typeof q.topic==='string'?q.topic.trim():'';
      const topic=section && label ? bucket(topics,JSON.stringify([q.section,label])) : null;
      if(topic){topic.section=q.section;topic.topic=label;}
      // StudyModel.derive sorts each item's history and suppresses repeated run/item events.
      const score=history.map(scoreFraction);
      for(let i=0;i<history.length;i++) {
        const a=history[i],date=localDateKey(a.at);
        const targets=[summary,section,skill,topic].filter(Boolean);
        if(date) {
          targets.push(bucket(days,date));
          if(weekDates.has(date))targets.push(week);
        }
        for(const r of targets)count(r,id,a,i===0,score[i]);
        const run=a.run || a.eventId || a;
        if(!runs.has(run))runs.set(run,{seconds:0,allocations:[],lastDate:null});
        const time=runs.get(run);
        const seconds=nonnegative(a.seconds);
        time.seconds+=seconds;
        time.allocations.push({date,section:q.section,seconds});
        if(date && (!time.lastDate || date>time.lastDate))time.lastDate=date;
        if(i===0 && a.adaptive)adaptive.push({id,at:a.at,difficulty:a.difficulty||q.difficulty,result:score[i]});
      }
      if(model) {
        const memory=model.personalizedMastery(history,derived,end.getTime());
        due+=Number(memory.isDue);activeWrong+=Number(memory.wrong);
        if(topic)topic.difficultySum=(topic.difficultySum||0)+model.personalDifficulty(q,profile).personal;
        if(topic && Number.isFinite(memory.retention)){
          topic.retentionSum=(topic.retentionSum||0)+memory.retention;
          topic.retentionN=(topic.retentionN||0)+1;
        }
      }
    }
    const snapshots=latestSnapshots(events);
    for(const [id,evt] of snapshots){
      if(!runs.has(id) && evt.payload.clock?.total>0 && evt.payload.ids?.some(i=>index.has(i))) {
        runs.set(id,{seconds:0,allocations:[]});
      }
    }
    function allocate(date,section,seconds) {
      if(seconds<=0)return;
      if(date){bucket(days,date).seconds+=seconds;if(weekDates.has(date))week.seconds+=seconds;}
      if(sections.has(section))sections.get(section).seconds+=seconds;
    }
    for(const [id,r] of runs){
      const snapshot=snapshots.get(id),ms=snapshot?.payload?.clock?.total;
      // Each run contributes exactly one duration. A clock is authoritative even at zero.
      const duration=Number.isFinite(ms)&&ms>=0?ms/1000:r.seconds;
      summary.seconds+=duration;
      // Recorded items anchor time to their submission dates. Remaining reading time has
      // only a snapshot timestamp in the v6 format. Allocate it once at that checkpoint.
      const scale=r.seconds>duration?duration/r.seconds:1;
      for(const a of r.allocations)allocate(a.date,a.section,a.seconds*scale);
      if(duration>r.seconds) {
        const s=snapshot.payload;
        const lastId=s.ids?.[Math.min(s.pos||0,(s.ids?.length||1)-1)];
        allocate(localDateKey(snapshot.at)||r.lastDate,index.get(lastId)?.section,duration-r.seconds);
      }
    }
    const daily=[...days.values()].sort((a,b)=>a.key.localeCompare(b.key)).map(finish);
    const subjectRows=[...sections.values()].map(s=>{
      const r=finish(s),bankSize=sizes.get(s.key)||0;
      return {...r,section:s.key,bankSize,coverageRate:ratio(r.uniqueQuestions,bankSize)};
    });
    const topicRows=[...topics.values()].map(t=>{
      const {difficultySum,retentionSum,retentionN,...counts}=t;
      const r=finish(counts);
      return {...r,key:t.topic,seconds:r.answerSeconds,personalDifficulty:difficultySum==null?null:ratio(difficultySum,r.uniqueQuestions),
        retrievability:ratio(retentionSum||0,retentionN||0)};
    });
    const weakTopics=topicRows.filter(r=>r.uniqueQuestions>=3 && r.correctRate<.8)
      .sort((a,b)=>a.correctRate-b.correctRate || b.incorrect-a.incorrect || a.section.localeCompare(b.section) || a.topic.localeCompare(b.topic));
    const last7=dates.map(key=>finish(days.get(key)||row(key)));
    const s=finish(summary);
    return {summary:{...s,totalAttempts:s.attempts,bankSize:index.size,unanswered:index.size-s.uniqueQuestions,
      averageScoreRate:s.scoreRate,coverageRate:ratio(s.uniqueQuestions,index.size),totalSeconds:s.seconds,
      activeDays:daily.filter(d=>d.attempts||d.seconds).length,due,activeWrong},
      daily,last7,recentDays:last7,today:last7[6],week:finish(week),sections:subjectRows,topics:topicRows,weakTopics,
      skills:[...skills.values()].map(s=>({...finish(s),seconds:s.answerSeconds})),
      adaptive:adaptive.sort((a,b)=>String(a.at).localeCompare(String(b.at))),estimate:profile?.est||null};
  }
  return {compute,localDateKey,scoreFraction};
})();
if(typeof module==='object' && module.exports)module.exports=globalThis.PracticeReportData;
