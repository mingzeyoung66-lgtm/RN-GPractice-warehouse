/* Store elapsed milliseconds, never an open timestamp that could count time away. */
const PracticeClock = (() => {
  let runId, position, item=0, total=0, anchor=null, countingItem=true;
  const key=id=>'practice-clock/1/'+id;
  function sample(now=Date.now()) {
    const delta=anchor===null?0:Math.max(0,now-anchor);
    return {item:item+(countingItem?delta:0),total:total+delta};
  }
  function checkpoint() {
    if (!runId) return;
    localStorage.setItem(key(runId),JSON.stringify({...sample(),pos:position}));
  }
  function stop() {
    const elapsed=sample();
    item=elapsed.item;total=elapsed.total;anchor=null;
    checkpoint();
  }
  function open(s) {
    if (s.run!==runId || s.pos!==position) {
      runId=s.run;position=s.pos;anchor=null;
      let auxiliary;
      try {auxiliary=JSON.parse(localStorage.getItem(key(runId)));} catch {}
      const match=auxiliary?.pos===position?auxiliary:{};
      item=Math.max(0,s.clock?.item||0,Number(match.item)||0);
      total=Math.max(item,s.clock?.total||0,Number(match.total)||0);
    }
    countingItem=!s.submitted;
    if (!document.hidden && !s.paused && anchor===null) anchor=Date.now();
  }
  function display(ms) {
    const seconds=Math.floor(ms/1000);
    return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
      .slice(seconds>=3600?0:1).map(n=>String(n).padStart(2,'0')).join(':');
  }
  return {sample,checkpoint,stop,open,display};
})();
