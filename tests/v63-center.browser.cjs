// Exercise the main V6.3 workspace, the native profile, and the embedded review center.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const navKeys = ['home','create','review','resources','profile'];
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json'};

async function serve() {
  const server = http.createServer(async (req,res) => {
    try {
      const file = path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      assert.ok(file.startsWith(root+path.sep));
      const body = await fs.readFile(file);
      res.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  return server;
}

async function seed(page) {
  return page.evaluate(async () => {
    const catalog = await PublicBank.catalog();
    const buckets = new Map();
    for (const q of catalog.items) {
      const key=JSON.stringify([q.section,q.topic]);
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(q);
    }
    const group=[...buckets.values()].find(qs=>qs.length>=3).slice(0,3);
    const now=new Date();
    now.setHours(12,0,0,0);
    // Three different questions, four distinct sittings. Two first exposures received partial credit.
    for (const [i,index,score,max,daysAgo] of [[1,0,1,2,8],[2,1,1,3,2],[3,2,0,1,0],[4,0,2,2,0]]) {
      const at=new Date(now); at.setDate(at.getDate()-daysAgo); at.setMinutes(i);
      await StudyStore.add('demo-local-v5',{id:'profile-test-'+i,at:at.toISOString(),kind:'answer',
        payload:{run:'run-'+i,q:group[index].id,score,max,correct:score===max,seconds:15}},true);
    }
    return {section:group[0].section,topic:group[0].topic,ids:group.map(q=>q.id),size:catalog.items.length};
  });
}

async function dimensions(page) {
  const width=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  assert.ok(width[0]<=width[1]+1,'horizontal overflow: '+width.join('/'));
}

async function tile(page,label,expected) {
  const value=page.locator('dt').filter({hasText:new RegExp('^'+label+'$')}).locator('..').locator('dd');
  await value.waitFor();
  assert.equal((await value.innerText()).trim(),String(expected),label);
}

async function checkViewport(browser,url,width,withHistory) {
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<=820,timezoneId:'Asia/Shanghai'});
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url+'index.html');
    const fixture=withHistory ? await seed(page) : null;
    await page.locator('#demoBtn').click();
    await page.locator('#shell').waitFor({state:'visible'});
    const sidebar=page.locator('#nav'), mobile=page.locator('#mobileNav');
    for (const nav of [sidebar,mobile]) {
      assert.deepEqual(await nav.locator('button[data-nav]').evaluateAll(bs=>bs.map(b=>b.dataset.nav)),navKeys);
    }
    const nav=await sidebar.isVisible()?sidebar:mobile;
    await nav.locator('[data-nav="profile"]').click();
    const profile=page.locator('#view .pf-report');
    await profile.waitFor();
    await tile(profile,'累计作答次数',withHistory?4:0);
    await tile(profile,'已完成题数',withHistory?3:0);
    await tile(profile,'部分得分次数',withHistory?2:0);
    assert.equal(await page.locator('#view iframe').count(),0,'profile must render in the main workspace');
    assert.equal(await profile.locator('.pf-subject').count(),6);
    await dimensions(page);
    if (!withHistory) {
      await profile.getByText('暂无作答记录。',{exact:true}).waitFor();
      assert.equal(await profile.locator('[data-pf-point]').count(),0);
      await tile(profile,'平均得分率','—');
    } else {
      await tile(profile,'累计答对次数',1);
      await tile(profile,'累计答错次数',3);
      await tile(profile,'题库总量',fixture.size);
      for (const [range,count] of [[7,2],[30,3],[90,3],[0,3]]) {
        const button=profile.locator('[data-pf-range="'+range+'"]');
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
        assert.equal(await profile.locator('[data-pf-point]').count(),count);
      }
      const point=profile.locator('[data-pf-point]').last();
      await point.focus(); await point.press('Enter');
      await profile.getByRole('tooltip').waitFor();
      assert.match(await profile.getByRole('tooltip').innerText(),/答对 1 次/);
      await point.press('Escape');
      await profile.getByRole('tooltip').waitFor({state:'hidden'});
      const weak=profile.locator('[data-pf-topic]').filter({hasText:fixture.topic}).first();
      assert.equal(await weak.getAttribute('data-pf-section'),fixture.section);
      await weak.click();
      const frame=page.frameLocator('#ngnDemoFrame');
      await frame.locator('#topic').waitFor();
      assert.equal(await frame.locator('#section').inputValue(),fixture.section);
      assert.equal(await frame.locator('#topic').inputValue(),fixture.topic);
      assert.ok(await frame.locator('[data-row]').count()>0,'weak topic review should select matching questions');
      const visibleIds=await frame.locator('[data-row]').evaluateAll(rows=>rows.map(row=>row.dataset.row));
      assert.ok(visibleIds.every(id=>fixture.ids.includes(id)));
      await nav.locator('[data-nav="profile"]').click();
      await profile.locator('.pf-subject').filter({hasText:fixture.section}).click();
      await frame.locator('#section').waitFor();
      assert.equal(await frame.locator('#section').inputValue(),fixture.section);
      assert.equal(await frame.locator('#topic').inputValue(),'');
    }
    await nav.locator('[data-nav="home"]').click();
    await dimensions(page);
    assert.deepEqual(errors,[]);
    console.log('PASS',width+'px',withHistory?'partial credit, chart and review drill-down':'empty profile', 'and five-item navigation');
  } finally { await context.close(); }
}
(async()=>{
  const server=await serve();
  let browser;
  try {
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,
      args:['--no-sandbox','--disable-dev-shm-usage']});
    const url='http://127.0.0.1:'+server.address().port+'/';
    await checkViewport(browser,url,1440,false);
    for (const width of [1440,820,390]) await checkViewport(browser,url,width,true);
  } finally { await browser?.close(); server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
