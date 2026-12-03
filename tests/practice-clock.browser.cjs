// Headless Chromium E2E. The virtual wall clock advances through long pauses without sleeps.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json'};

const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + pathname);
    assert.ok(file.startsWith(root + path.sep));
    const bytes = await fs.readFile(file);
    res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}).end(bytes);
  } catch { res.writeHead(404).end(); }
});

function seconds(text) {
  const time = text.match(/\b\d+:\d\d(?::\d\d)?\b/);
  assert.ok(time, 'Readable elapsed clock: ' + text);
  return time[0].split(':').reduce((total,part) => total * 60 + Number(part), 0);
}
async function clocks(frame) {
  return {
    item:seconds(await frame.locator('#itemClock').innerText()),
    total:seconds(await frame.locator('#totalClock').innerText())
  };
}
async function snapshot(frame) {
  return frame.locator('html').evaluate(async () => {
    const data = await PracticeRecords.load();
    const run = sessionStorage.getItem('practice-run');
    return data.events.find(row=>row.kind==='practiceState' && row.payload.run===run)?.payload;
  });
}
async function resumeIfPaused(frame) {
  await frame.locator('#resumeClock, #itemClock').first().waitFor();
  if (await frame.locator('#resumeClock').isVisible()) await frame.locator('#resumeClock').click();
  await frame.locator('#next').waitFor();
}
async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    page.setDefaultTimeout(7000);
    await page.clock.install();
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
    await page.locator('#demoBtn').click();
    await page.locator('[data-action="traditional"]').click();
    const frame = page.frameLocator('#ngnDemoFrame');
    await frame.locator('#mode').selectOption('tutor');
    await frame.locator('[data-start="section:成人护理"]').click();
    await frame.locator('#itemClock').waitFor();
    const first = await snapshot(frame);
    const question = await frame.locator('html').evaluate((el,id)=>PublicBank.item(id),first.ids[0]);
    assert.ok(first.ids.length>1);
    assert.ok(['Multiple choice','Multiple response SATA'].includes(question.type),question.type);
    await page.clock.fastForward(5000);
    const running = await clocks(frame);
    assert.ok(running.item>=4 && running.total>=4,JSON.stringify(running));
    const key=question.parts[0].keys[0];
    await frame.locator('[data-i="0"][data-j="'+key+'"]').click();
    await frame.locator('[data-i="0"][data-j="'+key+'"]:is(:checked,[aria-pressed=true])').waitFor();
    await page.reload();
    await frame.locator('#next').waitFor();
    assert.equal(await frame.locator('[data-i="0"][data-j="'+key+'"]').evaluate(el=>el.matches(':checked,[aria-pressed=true]')),true);
    assert.ok((await clocks(frame)).item>=running.item,'active refresh retains elapsed time');
    await frame.locator('#pause').click();
    await frame.locator('#resumeClock').waitFor();
    assert.equal(await frame.locator('#next').isVisible(),false,'paused screen hides answer submission');
    assert.equal(await frame.getByText(question.stem,{exact:true}).isVisible(),false);
    const paused=await clocks(frame);
    await page.clock.fastForward(90000);
    assert.deepEqual(await clocks(frame),paused,'both visible clocks stay frozen during pause');
    await page.reload();
    await frame.locator('#resumeClock').waitFor();
    await frame.locator('#resumeClock').click();
    await frame.locator('#next').waitFor();
    const resumed=await clocks(frame);
    assert.ok(resumed.item>=running.item && resumed.item<=running.item+5,'paused time excluded '+JSON.stringify({running,resumed}));
    assert.ok(resumed.total>=running.total && resumed.total<=running.total+5);
    assert.equal(await frame.locator('[data-i="0"][data-j="'+key+'"]').evaluate(el=>el.matches(':checked,[aria-pressed=true]')),true);
    await frame.locator('#exitPractice').click();
    const resume=page.locator('[data-action="continuePublic"]');
    await resume.waitFor();
    await page.clock.fastForward(120000);
    await resume.click();
    await resumeIfPaused(frame);
    const restored=await clocks(frame);
    assert.ok(restored.total<=resumed.total+6,'exited time excluded '+JSON.stringify({resumed,restored}));
    const saved=await snapshot(frame);
    assert.equal(saved.run,first.run);assert.equal(saved.pos,first.pos);
    assert.equal(await frame.locator('[data-i="0"][data-j="'+key+'"]').evaluate(el=>el.matches(':checked,[aria-pressed=true]')),true);
    for(let i=0;i<question.parts.length;i++)for(const j of question.parts[i].keys) {
      if(i===0&&j===key)continue;
      const choice=frame.locator('[data-i="'+i+'"][data-j="'+j+'"]');
      await choice.click();await frame.locator('[data-i="'+i+'"][data-j="'+j+'"]:is(:checked,[aria-pressed=true])').waitFor();
    }
    await page.clock.fastForward(4000);
    await frame.locator('#next').click();
    await frame.locator('.feedback').first().waitFor();
    const feedback=await frame.locator('.feedback').first().innerText();
    assert.ok(feedback.includes(question.why));assert.ok(feedback.includes(question.whyZh));
    const history=await frame.locator('html').evaluate(async (el,id)=>(await PracticeRecords.load()).derived.byQ.get(id),question.id);
    assert.equal(history.length,1);assert.equal(history[0].correct,true);
    assert.ok(history[0].seconds>=7 && history[0].seconds<25, 'active answer time excludes pause and exit: '+history[0].seconds);
    const reading=await clocks(frame);
    await page.clock.fastForward(8000);
    const readEnd=await clocks(frame);
    assert.equal(readEnd.item,reading.item,'reading feedback does not inflate answer time');
    assert.ok(readEnd.total>=reading.total+7,'active feedback time counts toward total');
    await frame.locator('#next').click();
    await frame.getByRole('heading',{name:question.stem,exact:true}).first().waitFor({state:'hidden'});
    const second=await frame.locator('h2[lang=en]').innerText();
    assert.notEqual(second,question.stem);
    const next=await clocks(frame);
    assert.ok(next.item<=2,'new question resets item clock');
    assert.ok(next.total>=7 && next.total<28,'total clock persists across questions');
    assert.deepEqual(errors,[]);
    console.log('PASS workspace clocks, pause/resume, paused refresh, exit to dashboard, resume same draft, bilingual tutor feedback and cumulative/item time', {running,resumed,restored,next});
  } finally {await browser?.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
