// Run with Node and Playwright. CHROMIUM_EXECUTABLE_PATH optionally selects a system Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const repo=path.resolve(__dirname,'..');
const {chromium,devices}=require('playwright');
async function coverTypes(browser,url) {
 const catalog=JSON.parse(fs.readFileSync(path.join(repo,'bank/catalog.json'),'utf8'));
 const examples=new Map(), files=new Map();
 function item(meta) {
   const file=catalog.files[meta.file].path;
   if(!files.has(file)) files.set(file,JSON.parse(fs.readFileSync(path.join(repo,'bank',file),'utf8')));
   return files.get(file).find(q=>q.id===meta.id);
 }
 for(const meta of catalog.items) if(!meta.case&&!meta.caseId&&!examples.has(meta.type)) examples.set(meta.type,item(meta));
 const expected=['Multiple choice','Multiple response SATA','Select N','Multiple response grouping','Matrix multiple choice','Matrix multiple response','Drop-down cloze','Drop-down rationale','Drop-down table','Drag-and-drop cloze','Drag-and-drop rationale','Highlight text','Highlight table','Bow-tie','Trend'];
 expected.forEach(type=>assert.ok(examples.has(type),type));
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 const page=await context.newPage();page.setDefaultTimeout(7000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Seed only bookmarks. Every selection, score, result and navigation uses the actual UI.
 await page.addInitScript(ids=>{
   if(!localStorage.getItem('public-practice-migration/1'))localStorage.setItem('ngn-v54-memory', JSON.stringify({bookmarks:Object.fromEntries(ids.map(id=>[id,true]))}));
 },expected.map(t=>examples.get(t).id));
 await page.goto(url+'?view=saved');
 async function fill(q) {
   for(const [i,part] of q.parts.entries()) {
     for(const [k,j] of part.keys.entries()){
       if(q.type.startsWith('Drop-down'))await page.locator('[data-select="'+i+'"]').selectOption(String(j));
       else if(q.type.startsWith('Drag-and-drop')||q.type==='Bow-tie')await page.locator('[data-i="'+i+'"][data-j="'+j+'"]').dragTo(page.locator('[data-drop="'+i+'"][data-slot="'+k+'"]'));
       else await page.locator('[data-i="'+i+'"][data-j="'+j+'"]').click();
       await waitForSaved(page,{kind:'answer',i,slot:k,j});
     }
   }
 }
 try {
   for(const type of expected){
     const q=examples.get(type);
     await page.locator('[data-practice="'+q.id+'"]').click();
     await page.locator('#next').click();
     await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('必选项'));
     await fill(q);
     await page.locator('#next').click();
     const heading=page.getByRole('heading',{name:'中文解析',exact:true});
     await heading.waitFor();
     const feedback=page.locator('.feedback').last();
     assert.ok((await feedback.innerText()).includes(q.why), 'full English rationale: '+type);
     assert.ok((await feedback.innerText()).includes(q.whyZh), 'full Chinese rationale: '+type);
     const r=await page.evaluate(async id=>(await PracticeRecords.load()).derived.byQ.get(id)[0],q.id);
     assert.equal(r.score,r.max,type);assert.equal(r.correct,true,type);
     await page.locator('#next').click();
     await page.locator('#menu').click();
   }
   console.log('PASS desktop answer, grade, bilingual feedback and finish for all '+expected.length+' published formats (including native drag and drop)');
   await page.goto(url+'?format=ngn');
   const group=catalog.items.filter(q=>q.case===catalog.items.find(q=>q.case)?.case).sort((a,b)=>a.step-b.step);
   assert.equal(group.length,6);
   await page.locator('#mode').selectOption('exam');
   await page.locator('[data-start]').evaluateAll((buttons,key)=>{
     const start=buttons.find(b=>b.dataset.start==='case:'+key);if(!start)throw Error('Case missing from menu'); start.click();
   },group[0].case);
   for(const [index,meta] of group.entries()) {
     const q=item(meta);
     await page.locator('h2[lang=en]').filter({hasText:q.stem}).waitFor();
     const recordText=await page.locator('.record').innerText();
     const known=new Set(group.slice(0,index+1).flatMap(m=>item(m).records.map(r=>r[1])));
     for(const later of group.slice(index+1))for(const [,body] of item(later).records){
       if(!known.has(body)&&![...known].some(k=>k.includes(body)))assert.ok(!recordText.includes(body),'future case record disclosed');
     }
     assert.equal(await page.locator('.feedback').count(),0);
     assert.equal(await page.getByText(/基础难度/).count(),0);
     await fill(q);await page.locator('#next').click();
   }
   await page.getByRole('heading',{name:'练习结束',exact:true}).waitFor();
   assert.equal(await page.locator('article.feedback').count(),6);
   console.log('PASS six-stage case, chronological records, no score or difficulty disclosure during exam');
   assert.deepEqual(errors,[]);
 } finally {await context.close();}
}

async function waitForSaved(page,arg) {
 await page.waitForFunction(async arg=>{
   const {events}=await PracticeRecords.load();
   const state=events.find(e=>e.kind==='practiceState' && e.payload.run===sessionStorage.getItem('practice-run'))?.payload;
   if(arg.kind==='answer')return state?.answers?.[arg.i]?.[arg.slot]===arg.j;
   if(arg.kind==='position')return state?.pos===arg.pos;
 },arg,{timeout:10000});
}
(async()=>{
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');const name=path.resolve(repo,'.'+decodeURIComponent(url.pathname)); if(!name.startsWith(repo+path.sep)||!fs.existsSync(name)||!fs.statSync(name).isFile()){res.statusCode=404;res.end();return;}
  res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'application/json');
  fs.createReadStream(name).pipe(res);
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 const url='http://127.0.0.1:'+server.address().port+'/ngn.html';
 try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
  for (const width of [1440, 820, 390]) {
    const context = await browser.newContext({viewport:{width,height:900},hasTouch:width<1000});
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL('index.html',url).href);
    await page.locator('#demoBtn').click();
    await page.getByRole('heading',{name:'今日学习'}).waitFor();
    const nav = page.locator(width<721?'#mobileNav':'#nav');
    await nav.locator('[data-nav="resources"]').click();
    await page.getByRole('button',{name:'教学视频'}).click();
    await page.getByText('暂无教学视频资料。').waitFor();
    await nav.locator('[data-nav="profile"]').click();
    const frame = page.frameLocator('#ngnDemoFrame');
    await page.locator('#view .pf-report').waitFor();
    assert.equal(await page.locator('#view iframe').count(),0);
    await nav.locator('[data-nav="home"]').click();
    await page.locator('[data-action="ngn"]').click();
    await frame.locator('[data-start^="case:"]').first().click();
    const record = frame.locator('.chart-entry').first();
    await record.locator('summary').click();
    assert.equal(await record.getAttribute('open'),null);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await frame.locator('html').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('PASS workspace navigation, report, resources and patient chart at width',width);
  }
  await coverTypes(browser,url);
  const desktop=await browser.newContext(), p=await desktop.newPage();p.setDefaultTimeout(7000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.addInitScript(()=>{
   if(localStorage.getItem('seeded'))return;
   localStorage.setItem('seeded','1');
   localStorage.setItem('ngn-v54-memory',JSON.stringify({attempts:[{id:'a-old',q:'C6',correct:false,score:0,max:1,at:'2025-12-01T00:00:00.000Z'}],bookmarks:{C1:true},notes:{C1:'检查旧笔记'}}));
   localStorage.setItem('ngn-v52-session',JSON.stringify({started:123,mode:'exam',format:'NGN',ids:['C1','C2','C3','C4','C5','C6'],pos:0,answers:[[0,1]],results:[],submitted:false}));
  });
  await p.goto(url);
  await p.locator('#next').waitFor();
  assert.equal(await p.locator('[data-i="0"][data-j="1"]').evaluate(el=>el.matches(':checked,[aria-pressed=true]')),true);
  assert.match(await p.locator('#bookmark').innerText(),/已收藏/);
  assert.equal(await p.locator('body').getByText('英文解析',{exact:true}).count(),0);
  await p.locator('[data-i="0"][data-j="2"]').click();await waitForSaved(p,{kind:'answer',i:0,slot:2,j:2});
  await p.reload();await p.locator('#next').waitFor();assert.equal(await p.locator('[data-i="0"][data-j="2"]').evaluate(el=>el.matches(':checked,[aria-pressed=true]')),true);
  await p.locator('#next').click();await waitForSaved(p,{kind:'position',pos:1});
  await p.locator('#pause').click();await p.locator('#resumeClock').waitFor();
  assert.equal(await p.locator('[data-menu="saved"]').count(),0);
  await p.reload();await p.locator('#resumeClock').click();await p.locator('#finish').click();await p.locator('#menu').click();
  await p.locator('[data-menu="saved"]').click();
  assert.equal(await p.locator('textarea[data-note="C1"]').inputValue(),'检查旧笔记');
  assert.equal(await p.evaluate(async()=> (await PracticeRecords.load()).derived.byQ.get('C1').length),1);
  assert.deepEqual(errors,[]);console.log('pass legacy cross-version draft, bookmark, note, exactly-once answer, pause/resume, exam review isolation');
  await desktop.close();
  const mobile=await browser.newContext(devices['Pixel 7']);const m=await mobile.newPage();m.setDefaultTimeout(7500);await m.goto(url+'?format=ngn');
  await m.locator('[data-start="Bow-tie"]').tap();await m.locator('[data-drop]').first().waitFor();
  assert.equal(await m.locator('[data-drop]').count(),5);
  const overflow=await m.evaluate(()=>document.documentElement.scrollWidth > innerWidth);assert.equal(overflow,false);
  const options=m.locator('[data-i="0"]'),slots=m.locator('[data-drop="0"]');
  await slots.nth(1).tap();await options.nth(0).tap();await waitForSaved(m,{kind:'answer',i:0,slot:1,j:0});
  await slots.nth(1).tap();await options.nth(1).tap();await waitForSaved(m,{kind:'answer',i:0,slot:1,j:1});
  await m.locator('[data-remove="0"][data-slot="1"]').tap();await waitForSaved(m,{kind:'answer',i:0,slot:1,j:null});
  // Deliver a real mobile pointer sequence at visible option/answer coordinates via CDP.
  await m.evaluate(()=>document.querySelector('[data-drop="0"]').scrollIntoView({block:'center'}));
  const from=await options.first().boundingBox(), to=await slots.first().boundingBox();
  const cdp=await mobile.newCDPSession(m);
  const point=box=>({x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)});
  const a=point(from), b=point(to);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
  for(let i=1;i<=6;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*i/6,y:a.y+(b.y-a.y)*i/6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitForSaved(m,{kind:'answer',i:0,slot:0,j:0});
  await m.reload();await m.locator('[data-remove="0"][data-slot="0"]').waitFor();
  console.log('pass Pixel 7 simulation, five slots, tapped assignment, replacement, removal, real touch event drag, no overflow, refresh');
 } finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
