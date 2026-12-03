// Starts a read-only loopback server and uses synthetic content. Requires Playwright Chromium.
// Set CHROMIUM_EXECUTABLE_PATH to use a separately installed Chromium executable.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium,devices}=require('playwright');
const {encrypt,decrypt}=require('../js/private-bank');
const root=path.resolve(__dirname,'..');
const mc={id:'test-S',type:'Multiple choice',format:'Traditional',records:[['Clinical record','Synthetic record.']],
  stem:'Select the second letter.',parts:[{label:'Letters',options:['A','B'],keys:[1],n:1}],
  why:'The second letter is B.',whyZh:'第二个字母是 B。',rule:'zeroOne'};
const bow={...mc,id:'test-B',type:'Bow-tie',format:'NGN',stem:'Fill the five synthetic slots.',
  parts:[2,1,2].map((n,i)=>({label:'Unit '+(i+1),options:['A','B','C','D'],keys:n===1?[1]:[0,2],n}))};
const blob=(name,data)=>({name,mimeType:'application/octet-stream',buffer:Buffer.from(data)});
const server=http.createServer(async(req,res)=>{
  try {
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1);
    const file=path.resolve(root,name);assert.ok(file.startsWith(root+path.sep));
    const body=await fs.readFile(file);
    res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css'})[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {res.writeHead(404).end();}
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
    const context=await browser.newContext({acceptDownloads:true});
    const page=await context.newPage();
    const requests=[], errors=[];
    page.on('request',r=>requests.push([r.method(),r.url(),r.resourceType()]));
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin+'/owner.html');
    await page.locator('#source').setInputFiles(blob('synthetic.json',JSON.stringify([mc,bow])));
    await page.locator('#encrypt').click();
    await page.locator('#downloads').waitFor({state:'visible'});
    async function download(selector){
      const [value]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
      return fs.readFile(await value.path(),'utf8');
    }
    const cipher=await download('#cipher'),key=await download('#key');
    assert.ok(cipher.includes('nclex-private-v1')); assert.equal(Buffer.from(key,'base64').length,32);
    await page.locator('#source').setInputFiles(blob('previous.nclex',cipher));
    await page.locator('#previous-key').setInputFiles(blob('previous.key',key));
    await page.locator('#encrypt').click();
    await page.locator('#downloads').waitFor({state:'visible'});
    const rotated=JSON.parse(await download('#cipher')), newKey=await download('#key');
    assert.notEqual(newKey,key);
    await assert.rejects(decrypt(rotated,key));
    assert.deepEqual(await decrypt(rotated,newKey),[mc,bow]);
    await page.locator('#clear-output').click();
    await page.locator('#downloads').waitFor({state:'hidden'});
    await page.goto(origin+'/private-study.html');
    async function unlock(p,keyText){
      await p.locator('#cipherFile').setInputFiles(blob('bank.json',cipher));
      await p.locator('#keyFile').setInputFiles(blob('bank.key',keyText));
      await p.locator('#unlock button').click();
    }
    await unlock(page,(await encrypt([mc])).key);
    await page.getByText('解锁失败。',{exact:false}).waitFor();
    await unlock(page,key);
    await page.locator('[data-i="0"][data-j="1"]').click();
    await page.locator('#submitAnswer').click();
    await page.getByText(mc.whyZh,{exact:true}).waitFor();
    await page.locator('#submitAnswer').click();
    await page.locator('[data-i="0"][data-j="0"]').dragTo(page.locator('[data-drop="0"][data-slot="0"]'));
    await page.locator('[data-i="0"][data-j="2"]').click();
    await page.locator('[data-i="1"][data-j="1"]').click();
    await page.locator('[data-i="2"][data-j="0"]').click();
    await page.locator('[data-i="2"][data-j="2"]').click();
    await page.locator('#submitAnswer').click();
    await page.getByText('得分 5 / 5',{exact:true}).waitFor();
    await page.locator('#submitAnswer').click();
    await page.getByText('练习完成',{exact:true}).waitFor();
    await page.locator('#lock').click();
    assert.equal(await page.locator('#entry').isVisible(),true);
    assert.equal(await page.getByText(mc.stem,{exact:true}).count(),0);
    await unlock(page,key); await page.reload();
    assert.equal(await page.locator('#entry').isVisible(),true);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);assert.deepEqual(requests.filter(([m,url,type])=>m!=='GET'||!url.startsWith(origin+'/')||['fetch','xhr'].includes(type)),[]);
    const mobile=await browser.newContext(devices['Pixel 7']);
    const phone=await mobile.newPage();
    await phone.goto(origin+'/private-study.html');
    await phone.locator('#mode').selectOption('exam');
    await unlock(phone,key);
    await phone.locator('[data-i="0"][data-j="1"]').tap();
    await phone.locator('#submitAnswer').tap();
    assert.equal(await phone.getByText(mc.whyZh,{exact:true}).count(),0);
    for(const [i,keys] of [[0,[0,2]],[1,[1]],[2,[0,2]]]){
      for(const [slot,k] of keys.entries()){
        await phone.locator('[data-drop="'+i+'"][data-slot="'+slot+'"]').tap();
        await phone.locator('[data-i="'+i+'"][data-j="'+k+'"]').tap();
      }
    }
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await phone.locator('#submitAnswer').tap();await phone.getByText('练习完成',{exact:true}).waitFor();
    assert.match(await phone.locator('#practice').innerText(),/训练得分 6 \/ 6/);
    console.log('PASS private owner downloads, AES unlock, negative key test, no private network calls/storage, desktop drag, mobile touch slots, exam gating, lock/reload');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
