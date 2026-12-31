import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({offline:true,viewport:{width:1260,height:750}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.goto(new URL('../dist/Motion.html',import.meta.url).href);
  await page.click('#play');
  async function seek(value) {
    await page.locator('#timeline').evaluate((el,v)=>{
      el.value=v;
      el.dispatchEvent(new Event('input'));
    },value);
    await page.waitForFunction(v=>document.querySelector('#time').textContent===(v*0.006).toFixed(2)+' s',value);
  }
  await seek(165);
  assert.equal(await page.locator('article:first-child option').count(),40);
  if(process.argv.includes('--proof')) await page.screenshot({path:'work/motion-review.png'});
  for(let i=1;i<8;i++) {
    await page.selectOption('#group',String(i));
    await seek(142);
    assert.equal(await page.locator('canvas').evaluateAll(cs=>cs.every(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n))),true);
  }
  await page.click('nav [value="kick"]');
  for(const [tick,phase] of [[140,'后摆'],[190,'触球']]){
    await seek(tick);
    assert.deepEqual(await page.locator('article span').allTextContents(),['左腿','右腿','侧面'].map(n=>n+' · '+phase));
    if(process.argv.includes('--proof'))await page.screenshot({path:'work/kick-'+tick+'.png'});
  }
  await page.click('nav [value="camouflage"]');
  await seek(552);
  assert.deepEqual(await page.locator('article span').allTextContents(),Array(3).fill('融入环境'));
  if(process.argv.includes('--proof')) await page.screenshot({path:'work/camouflage.png'});
  await seek(877);
  assert.equal(await page.locator('article:first-child span').innerText(),'起步恢复');
  await page.check('#debug');
  for(const id of ['idle','walk','run','roll','rollForward','sleep','bicycle']) {
    await page.click('nav [value="'+id+'"]');
    await seek(215);
  }
  await page.uncheck('#debug');
  await seek(302);
  assert.equal(await page.locator('article:first-child span').innerText(),'骑行');
  assert.equal(await page.locator('article:first-child option').count(),21);
  await page.click('#step');
  await page.waitForFunction(()=>document.querySelector('#time').textContent==='1.85 s');
  await page.selectOption('#rate','0.25');
  await page.click('#play');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#time').textContent)>1.87);
  assert.deepEqual(errors,[]);
  console.log('Offline motion comparison passed');
}finally{await browser.close();}
