import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

import {deflateRawSync} from 'node:zlib';
// Synthetic documents only: no personal or sports data from real accounts.
function zip(files){let offset=0;const local=[],central=[];for(const [name,value] of Object.entries(files)){const n=Buffer.from(name),raw=Buffer.from(value),data=deflateRawSync(raw),a=Buffer.alloc(30),b=Buffer.alloc(46);a.writeUInt32LE(0x04034b50);a.writeUInt16LE(20,4);a.writeUInt16LE(8,8);a.writeUInt32LE(data.length,18);a.writeUInt32LE(raw.length,22);a.writeUInt16LE(n.length,26);b.writeUInt32LE(0x02014b50);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(8,10);b.writeUInt32LE(data.length,20);b.writeUInt32LE(raw.length,24);b.writeUInt16LE(n.length,28);b.writeUInt32LE(offset,42);local.push(a,n,data);central.push(b,n);offset+=a.length+n.length+data.length}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end])}
const header=['Date','Catégorie','Séance','Consignes'],row=['2027-01-05','Natation','Piscine','45 min'];
const word=zip({'word/document.xml':'<w:document xmlns:w="urn:word"><w:body><w:tbl>'+[header,row].map(r=>'<w:tr>'+r.map(v=>'<w:tc><w:p><w:r><w:t>'+v+'</w:t></w:r></w:p></w:tc>').join('')+'</w:tr>').join('')+'</w:tbl></w:body></w:document>'});
const excel=zip({'xl/workbook.xml':'<workbook xmlns:r="urn:rel"><sheets><sheet name="Programme" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Type="urn:/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<worksheet><sheetData>'+[header,row].map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'});
function pdfFixture(){const lines=['Date;Categorie;Seance;Consignes','2027-01-05;Natation;Piscine;45 min'];const stream=lines.map((l,i)=>'BT /F1 12 Tf 40 '+(750-i*24)+' Td ('+l+') Tj ET').join('\n');const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];let pdf='%PDF-1.4\n',offsets=[0];for(const [i,obj]of objects.entries()){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'}const at=Buffer.byteLength(pdf);pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n';return Buffer.from(pdf)}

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

 for(const [name,bytes] of [['plan.docx',word],['plan.xlsx',excel],['plan.pdf',pdfFixture()]]){const result=await page.evaluate(async({name,bytes})=>{const out=await globalThis.ROAD_PLAN_DOCUMENT.read(new File([Uint8Array.from(bytes)],name));return {structured:out.structured,entries:globalThis.ROAD_PLAN_IMPORT.parse(out.text)}},{name,bytes:[...bytes]});assert.equal(result.structured,true,name);assert.equal(result.entries[0].date,'2027-01-05',name);assert.equal(result.entries[0].detail,'45 min',name)}
 const malformed=await page.evaluate(async()=>{try{await globalThis.ROAD_PLAN_DOCUMENT.read(new File(['not a zip'],'broken.docx'));return false}catch{return true}});assert.equal(malformed,true);
 console.log('Document import: compressed DOCX, XLSX, textual PDF and malformed input OK');


 await page.goto(base+'/#univers');const trialUI=await page.evaluate(()=>({exists:!!document.getElementById('nutritionTrialForm'),disabled:document.getElementById('nutritionTrialSave').disabled,calc:globalThis.ROAD_NUTRITION.analyzeTrial({id:'demo',name:'Demo',date:'2027-01-05',minutes:120,carbs:80,water:1000,sodium:null,before:70,after:69,urine:100,targetCarbs:50,tolerance:'Bonne',note:''})}));assert.equal(trialUI.exists,true);assert.equal(trialUI.disabled,true);assert.equal(trialUI.calc.carbRate,40);assert.equal(trialUI.calc.sweatRate,950);assert.equal(trialUI.calc.sodiumRate,null);
 console.log('Nutrition trial: real intake calculation, unknowns, and unauthenticated write disabled OK');
 for(const width of [320,393,768,1280]){await page.setViewportSize({width,height:852});await page.goto(base+'/#accueil');await page.locator('#homeSession').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal overflow at '+width)}
 assert.deepEqual(errors,[]);console.log('Browser smoke: navigation, search, week change, import disclosure, responsive widths and JS errors OK');
}finally{await browser?.close();server.kill()}
