import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const base='http://127.0.0.1:3100',server=spawn(process.execPath,['server/server.mjs'],{env:{...process.env,PORT:'3100'},stdio:'ignore'});let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok)break}catch{}if(i===59)throw Error('Local server unavailable');await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:393,height:852},serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 // No actual accounts, credentials or private records are used.
 await page.route('**/api/session',r=>r.fulfill({status:401,contentType:'application/json',body:'{}'}));
 await page.goto(base+'/#accueil');await page.locator('#mobile .navbtn').last().waitFor();
 assert.equal(await page.locator('#mobile .navbtn').count(),5);
 for(const id of ['planning','coach','performances','equipe','accueil']){await page.locator('#mobile [data-go="'+id+'"]').click();await page.locator('#'+id+'.view').waitFor({state:'visible'});}
 await page.locator('#mobile [data-go="planning"]').click();const old=await page.locator('#selectedDate').getAttribute('data-date');await page.locator('#weekNext').click();const next=await page.locator('#selectedDate').getAttribute('data-date');assert.equal(Date.parse(next)-Date.parse(old),7*86400000);
 await page.locator('#mobile [data-go="accueil"]').click();await page.locator('#featureOpenHome').click();await page.locator('#featureQuery').fill('COROS');await page.locator('#featureResults button').filter({hasText:'Mes appareils'}).click();await page.locator('#devicesPanel').waitFor({state:'visible'});
 await page.locator('#mobile [data-go="performances"]').click();await page.locator('#performances [data-section="sportImport"]').first().click();await page.locator('#sportImport').waitFor({state:'visible'});assert.equal(await page.locator('#statsAddGroup').getAttribute('open'),'');
 await page.locator('#mobile [data-go="coach"]').click();await page.locator('#raceStrategyForm [name="name"]').fill('Test 10K');await page.locator('#raceStrategyForm [name="km"]').fill('10');await page.locator('#raceStrategyForm [name="time"]').fill('0:50:00');await page.locator('#raceStrategyForm button[type="submit"]').click();assert.ok((await page.locator('#raceStrategyPreview').innerText()).includes('5′00″/km'));assert.equal(await page.locator('#raceStrategySave').isDisabled(),true);
 for(const width of [320,393,768,1280]){await page.setViewportSize({width,height:852});await page.goto(base+'/#accueil');await page.locator('#homeSession').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal overflow at '+width)}
 assert.deepEqual(errors,[]);console.log('Browser smoke: navigation, search, week change, import disclosure, responsive widths and JS errors OK');
}finally{await browser?.close();server.kill()}
