import {configuredTeam} from './team.mjs';
import {createECDH,createHmac,createHash,createPrivateKey,sign,randomBytes,hkdfSync,createCipheriv,timingSafeEqual} from 'node:crypto';
const b64=v=>Buffer.from(v).toString('base64url'),h=s=>createHash('sha256').update(s).digest('hex');
const validHosts=new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);
const title='Notifications push',headers=['ID appareil','Abonnement JSON','Actif','Dernier rappel','Dernier test','Modifié UTC','Dernier bilan'];
const encode=s=>encodeURIComponent(s),sheetRange="'Notifications push'!A1:G";
export function validSubscription(s){try{if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2000||typeof s.keys?.p256dh!=='string'||typeof s.keys?.auth!=='string'||!/^[-_A-Za-z0-9]+$/.test(s.keys.p256dh)||!/^[-_A-Za-z0-9]+$/.test(s.keys.auth))return false;const u=new URL(s.endpoint),pub=Buffer.from(s.keys.p256dh,'base64url'),auth=Buffer.from(s.keys.auth,'base64url');if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!validHosts.has(u.hostname)||pub.length!==65||pub[0]!==4||auth.length!==16)return false;const e=createECDH('prime256v1');e.generateKeys();e.computeSecret(pub);return true}catch{return false}}
export function vapidFromSecret(secret){const ec=createECDH('prime256v1');for(let i=0;;i++){try{ec.setPrivateKey(createHmac('sha256',secret).update('road-webpush-vapid-v1:'+i).digest());break}catch{if(i>20)throw Error('key derivation')}}const pub=ec.getPublicKey(),d=ec.getPrivateKey();return {publicKey:b64(pub),privateKey:createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:b64(pub.subarray(1,33)),y:b64(pub.subarray(33,65)),d:b64(d)}})}}
export function encryptedMessage(s,payload){const ua=Buffer.from(s.keys.p256dh,'base64url'),auth=Buffer.from(s.keys.auth,'base64url'),ec=createECDH('prime256v1');ec.generateKeys();const pub=ec.getPublicKey(),shared=ec.computeSecret(ua),salt=randomBytes(16),info=Buffer.concat([Buffer.from('WebPush: info\0'),ua,pub]),ikm=Buffer.from(hkdfSync('sha256',shared,auth,info,32)),cek=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16)),nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12)),c=createCipheriv('aes-128-gcm',cek,nonce),plain=Buffer.concat([Buffer.from(payload),Buffer.from([2])]),data=Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]),r=Buffer.alloc(5);r.writeUInt32BE(4096,0);r[4]=pub.length;return Buffer.concat([salt,r,pub,data])}
function authorization(v,endpoint,subject){const aud=new URL(endpoint).origin,j=b64(JSON.stringify({typ:'JWT',alg:'ES256'}))+'.'+b64(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+3600,sub:subject}));return 'vapid t='+j+'.'+b64(sign('sha256',Buffer.from(j),{key:v.privateKey,dsaEncoding:'ieee-p1363'}))+', k='+v.publicKey}

export function validRelease(v){return typeof v==='string'&&/^\d{1,4}(?:\.\d{1,4}){1,3}$/.test(v)}
export function releasePending(current,last){if(!validRelease(current))return false;if(!validRelease(last))return true;const a=current.split('.').map(Number),b=last.split('.').map(Number);for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d>0}return false}
export function shouldRelease({version,last,carnet}){return carnet?.notifications?.prefs?.updates!==false&&releasePending(version,last)}
async function send(v,s,subject,kind='daily',version='',day=''){const r=await fetch(s.endpoint,{method:'POST',redirect:'error',headers:{Authorization:authorization(v,s.endpoint,subject),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:kind==='release'?'86400':kind==='daily'?'7200':'1800',Urgency:'normal',...(kind==='daily'&&/^\d{4}-\d{2}-\d{2}$/.test(day)?{Topic:'road-daily-'+day.replaceAll('-','')}: {})},body:encryptedMessage(s,JSON.stringify(kind==='release'&&validRelease(version)?{type:'release',version}:{type:['test','feedback'].includes(kind)?kind:'daily',...(kind==='daily'&&/^\d{4}-\d{2}-\d{2}$/.test(day)?{day}:{})})),signal:AbortSignal.timeout(15000)});return r.status}
const localDate=(now=new Date())=>now.toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
export function morningWindow(now){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now),h=Number(parts.find(p=>p.type==='hour')?.value),m=Number(parts.find(p=>p.type==='minute')?.value);return h*60+m>=435&&h*60+m<=659}
export async function attemptDelivery({deliver,record,expire}){let code;try{code=await deliver()}catch{return {accepted:false,error:'transport'}}if(code>=200&&code<300){try{await record();return {accepted:true,error:null}}catch{return {accepted:true,error:'ledger_write'}}}if(code===404||code===410){try{await expire()}catch{return {accepted:false,error:'expire_write'}}}return {accepted:false,error:'http_'+code}}

const days=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
export function shouldNotify({today,plan,carnet,reports,lastCoach}){const p=carnet?.notifications?.prefs||{},goals=Array.isArray(carnet?.state?.goals)?carnet.state.goals:[];const training=p.training!==false&&plan.some(r=>r[0]===today&&r[4]!==true&&!/repos|rest/i.test(String(r[1]||'')));const dates=goals.filter(g=>g&&g.done!==true).map(g=>g.date);const race=carnet?.prefs?.race;if(race&&!dates.includes(race))dates.push(race);const raceAlert=p.races!==false&&dates.some(d=>[30,7,1,0].includes(days(d,today)));let coach='';if(p.coach!==false){const recent=reports.filter(r=>typeof r[0]==='string'&&days(today,r[0])>=0&&days(today,r[0])<=2).sort((a,b)=>String(b[0]).localeCompare(String(a[0])))[0];if(recent){const k=h(JSON.stringify(recent.slice(0,7)));if(k!==lastCoach)coach=k}}return {send:training||raceAlert||!!coach,coach}}

export function feedbackCandidates({today,activities=[],plan=[],carnet={}}){
 if(carnet?.notifications?.prefs?.feedback===false)return [];
 const yesterday=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10),inWindow=d=>d===today||d===yesterday;
 const rpe=carnet?.coachJournal?.rpe||{},has=id=>Number.isInteger(rpe[id]?.r)&&rpe[id].r>=0&&rpe[id].r<=10;
 const unique=[...new Map(activities.filter(r=>r[0]&&inWindow(r[1])&&String(r[2]||'').trim()&&!/^(rest|repos)$/i.test(String(r[2]))).map(r=>[String(r[0]),r])).values()];
 const byDate=d=>unique.filter(r=>r[1]===d);
 const out=[];
 for(const a of unique){const id='activity:'+a[0],date=a[1];if(has(id)||(byDate(date).length===1&&has('plan:'+date)))continue;out.push({id,date,alias:byDate(date).length===1?'plan:'+date:''})}
 for(const r of plan){const date=r[0];if(!inWindow(date)||r[4]!==true||!String(r[1]||'').trim()||/repos|rest/i.test(String(r[1]))||byDate(date).length||has('plan:'+date))continue;
  const d=carnet?.coachJournal?.decisions?.[date];if(d?.status==='accepted'&&d.kind==='rest'&&d.signature===JSON.stringify([r[1]||'',r[2]||'',r[3]||'']))continue;
  out.push({id:'plan:'+date,date,alias:''});
 }
 return [...new Map(out.map(x=>[x.id,x])).values()];
}
export function pendingFeedback(candidates,ledger){const seen=new Set(ledger.map(x=>x[1]));return candidates.filter(x=>!seen.has(h(x.id))&&(!x.alias||!seen.has(h(x.alias))))}

export function createRoadPush({cfg,google,latestCarnet,json,body,accountId,cronToken,teamRaw,releaseVersion=async()=>'',clock=()=>new Date(),sender=send}){
 const group=configuredTeam(teamRaw,cfg.accounts,cfg.secret),{sharedView,filterResponses,teamReminderEvents}=globalThis.ROAD_TEAM_CORE;
 const vapid=vapidFromSecret(cfg.secret),queues=new Map(),cronReady=typeof cronToken==='string'&&Buffer.byteLength(cronToken)>=32;
 async function locked(sheet,fn){const previous=queues.get(sheet)||Promise.resolve(),job=previous.catch(()=>{}).then(fn);queues.set(sheet,job);try{return await job}finally{if(queues.get(sheet)===job)queues.delete(sheet)}}
 async function tab(sheet,create=false){const m=await google(sheet,'?fields=sheets(properties(sheetId,title))');let s=m.sheets?.find(x=>x.properties?.title===title)?.properties;if(s)return s.sheetId;if(!create)return null;const used=new Set((m.sheets||[]).map(x=>x.properties?.sheetId));let id=20271112;while(used.has(id))id++;await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title,gridProperties:{rowCount:1000,columnCount:7,frozenRowCount:1},hidden:true}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:headers.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]});return id}
 async function rows(sheet){const v=(await google(sheet,'/values/'+encode(sheetRange)+'?valueRenderOption=UNFORMATTED_VALUE')).values;if(JSON.stringify(v?.[0])!==JSON.stringify(headers))throw Error('push schema');return v}
 async function set(sheet,i,row){const range="'Notifications push'!A"+i+":G"+i;const r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range,values:[row]}]});if(r.totalUpdatedRows!==1)throw Error('push write');}
 async function add(sheet,row){const r=await google(sheet,'/values/'+encode("'Notifications push'!A:G")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});if(r.updates?.updatedRows!==1)throw Error('push append')}
 const deviceId=endpoint=>h(endpoint);
 function decode(row){try{const s=JSON.parse(row[1]);return validSubscription(s)&&deviceId(s.endpoint)===row[0]?s:null}catch{return null}}
 function normalized(row){return Array.from({length:7},(_,i)=>row[i]??'')}
 async function handle(req,res,p,path){if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});if(path==='/api/push/config'&&req.method==='GET')return json(res,200,{publicKey:vapid.publicKey,schedulerConfigured:cronReady});if(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'write denied'});const x=await body(req),s=x.subscription;if(!validSubscription(s))return json(res,400,{error:'invalid subscription'});const sheet=cfg.accounts.get(p.email),id=deviceId(s.endpoint);
 return locked(sheet,async()=>{const exists=await tab(sheet,path==='/api/push/subscribe');if(exists===null)return json(res,200,{ok:true,active:false});const v=await rows(sheet),index=v.findIndex((r,i)=>i>0&&r[0]===id),old=index>0?normalized(v[index]):null,stamp=new Date().toISOString();
 if(path==='/api/push/status'){if(old?.[2]===true&&x.version)await noteInstalled(sheet,id,x.version).catch(()=>{});return json(res,200,{ok:true,active:old?.[2]===true,schedulerConfigured:cronReady,lastReminder:old?.[3]||null,lastTest:old?.[4]||null})}
 if(path==='/api/push/subscribe'){if(!old&&v.slice(1).filter(r=>r[2]===true).length>=8)return json(res,409,{error:'device limit'});const row=[id,JSON.stringify({endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}),true,old?.[3]||'',old?.[4]||'',stamp,old?.[6]||''];if(old)await set(sheet,index+1,row);else await add(sheet,row);const actual=(await rows(sheet)).find(r=>r[0]===id);if(!actual||actual[2]!==true||actual[1]!==row[1])throw Error('subscribe readback');if(x.version)await noteInstalled(sheet,id,x.version).catch(()=>{});return json(res,200,{ok:true,active:true,schedulerConfigured:cronReady})}
 if(path==='/api/push/unsubscribe'){if(old){old[1]='';old[2]=false;old[5]=stamp;await set(sheet,index+1,old)}return json(res,200,{ok:true,active:false})}
 if(path==='/api/push/test'){if(!old||old[2]!==true||!decode(old))return json(res,409,{error:'not subscribed'});if(Date.parse(old[4])>Date.now()-60000)return json(res,429,{error:'test cooldown'});old[4]=stamp;old[5]=stamp;await set(sheet,index+1,old);const code=await send(vapid,decode(old),cfg.origin,'test');if(code===404||code===410){old[1]='';old[2]=false;await set(sheet,index+1,old);return json(res,410,{error:'subscription expired'})}return json(res,code>=200&&code<300?200:502,{ok:code>=200&&code<300,accepted:code>=200&&code<300})}
 return json(res,404,{error:'not found'});});}
 let running=false;
 async function daily(req,res){
  const supplied=String(req.headers.authorization||''),expected='Bearer '+cronToken;
  if(!cronReady||req.method!=='POST'||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return json(res,403,{error:'denied'});
  if(running)return json(res,409,{error:'running'});
  running=true;let accepted=0,failed=0;const diagnostics={};
  const fail=stage=>{failed++;diagnostics[stage]=(diagnostics[stage]||0)+1};
  try{
   const now=clock();if(!morningWindow(now))return json(res,200,{ok:true,accepted,failed,diagnostics:{outside_morning:1}});
   const today=localDate(now),tomorrow=new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10),cache=new Map();
   async function teamSnapshot(email){if(cache.has(email))return cache.get(email);const promise=(async()=>{const b=await google(cfg.accounts.get(email),'/values/'+encode("'Sauvegardes application'!A1:D")+'?valueRenderOption=UNFORMATTED_VALUE'),last=latestCarnet(b.values);return sharedView(last.raw?JSON.parse(last.raw):{},group.id,accountId({email}))})();cache.set(email,promise);return promise}
   for(const [email,sheet] of cfg.accounts){
    let stage='subscription_table';
    try{await locked(sheet,async()=>{
     if(await tab(sheet)===null){diagnostics.no_device_table=(diagnostics.no_device_table||0)+1;return;}
     stage='subscription_rows';
     const v=await rows(sheet),active=v.map((r,i)=>({r:normalized(r),i:i+1})).filter(({r,i})=>i>1&&r[2]===true&&r[3]!==today&&decode(r));
     if(!active.length){diagnostics.no_pending_device=(diagnostics.no_pending_device||0)+1;return;}
     const get=async(range,label)=>{try{return await google(sheet,'/values/'+encode(range)+'?valueRenderOption=UNFORMATTED_VALUE')}catch{throw Error(label)}};
     stage='read_reminder_sources';
     const [p,b,c]=await Promise.all([get('Planning!A1:G','read_planning'),get("'Sauvegardes application'!A1:D",'read_carnet'),get("'Bilans coach'!A1:G",'read_coach')]);
     stage='decode_carnet';
     const last=latestCarnet(b.values),carnet=last.raw?JSON.parse(last.raw):{};
     let teamAlert=false;
     if(group?.members.includes(email)&&carnet?.notifications?.prefs?.team!==false){const own=sharedView(carnet,group.id,accountId({email}));if(own){cache.set(email,Promise.resolve(own));const others=await Promise.allSettled(group.members.filter(e=>e!==email).map(teamSnapshot));const members=filterResponses([own,...others.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value)]);teamAlert=teamReminderEvents(members,own.id,today,tomorrow).length>0}}
     for(const {r,i}of active){
      stage='evaluate_reminder';
      const result=shouldNotify({today,plan:(p.values||[]).slice(1),carnet,reports:(c.values||[]).slice(1),lastCoach:r[6]});
      if(!result.send&&!teamAlert){diagnostics.no_reminder_due=(diagnostics.no_reminder_due||0)+1;continue;}
      const sub=decode(r);
      stage='send_reminder';
      const outcome=await attemptDelivery({deliver:()=>sender(vapid,sub,cfg.origin,'daily','',today),record:()=>{const next=r.slice();next[3]=today;next[5]=clock().toISOString();if(result.coach)next[6]=result.coach;return set(sheet,i,next)},expire:()=>{const next=r.slice();next[1]='';next[2]=false;next[5]=clock().toISOString();return set(sheet,i,next)}});
      if(outcome.accepted)accepted++;if(outcome.error)fail('push_'+outcome.error);
     }
    })}catch(e){const known=['read_planning','read_carnet','read_coach'];fail(known.includes(e.message)?e.message:stage)}
   }
   return json(res,200,{ok:failed===0,accepted,failed,diagnostics});
  }finally{running=false}
 }


 const feedbackTab='Rappels ressenti',feedbackHeaders=['ID appareil','Empreintes JSON','Modifié UTC'];
 async function feedbackTable(sheet){
  const m=await google(sheet,'?fields=sheets(properties(sheetId,title))');
  if(!m.sheets?.some(x=>x.properties?.title===feedbackTab)){
   const used=new Set((m.sheets||[]).map(x=>x.properties?.sheetId));let id=20271113;while(used.has(id))id++;
   await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title:feedbackTab,gridProperties:{rowCount:1000,columnCount:3,frozenRowCount:1},hidden:true}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:feedbackHeaders.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]});
  }
  const v=(await google(sheet,'/values/'+encode("'Rappels ressenti'!A1:C")+'?valueRenderOption=UNFORMATTED_VALUE')).values;
  if(JSON.stringify(v?.[0])!==JSON.stringify(feedbackHeaders))throw Error('feedback schema');return v;
 }
 async function writeFeedback(sheet,table,id,entries){
  const row=[id,JSON.stringify(entries),new Date().toISOString()],index=table.findIndex((r,i)=>i>0&&r[0]===id);
  if(index>0){const range="'Rappels ressenti'!A"+(index+1)+":C"+(index+1),r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range,values:[row]}]});if(r.totalUpdatedRows!==1)throw Error('ledger write')}
  else{const r=await google(sheet,'/values/'+encode("'Rappels ressenti'!A:C")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});if(r.updates?.updatedRows!==1)throw Error('ledger append')}
 }
 async function feedback(req,res){
  const supplied=String(req.headers.authorization||''),expected='Bearer '+cronToken;
  if(!cronReady||req.method!=='POST'||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return json(res,403,{error:'denied'});
  if(running)return json(res,409,{error:'running'});
  running=true;let accepted=0,failed=0;const diagnostics={};const fail=key=>{failed++;diagnostics[key]=(diagnostics[key]||0)+1};
  try{
   const today=localDate(),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
   if(hour<7||hour>23)return json(res,200,{ok:true,accepted,failed,diagnostics});
   for(const sheet of new Set(cfg.accounts.values())){
    let stage='subscription_table';
    try{await locked(sheet,async()=>{
     if(await tab(sheet)===null)return;
     stage='subscription_rows';const v=await rows(sheet),active=v.map((r,i)=>({r:normalized(r),i:i+1})).filter(({r,i})=>i>1&&r[2]===true&&decode(r));
     if(!active.length)return;
     const get=range=>google(sheet,'/values/'+encode(range)+'?valueRenderOption=UNFORMATTED_VALUE');
     stage='read_carnet';const b=await get("'Sauvegardes application'!A1:D"),last=latestCarnet(b.values),carnet=last.raw?JSON.parse(last.raw):{};
     if(carnet?.notifications?.prefs?.feedback===false)return;
     stage='read_activities';const a=await get("'Historique Garmin'!A1:K");
     stage='read_planning';const pl=await get('Planning!A1:G');
     if(a.values?.[0]?.[0]!=='ID activité'||a.values?.[0]?.[4]!=='Appareil'||pl.values?.[0]?.[0]!=='Date (AAAA-MM-JJ)'||pl.values?.[0]?.[4]!=='Fait')throw Error('source schema');
     const candidates=feedbackCandidates({today,activities:a.values.slice(1),plan:pl.values.slice(1),carnet});if(!candidates.length)return;
     stage='feedback_ledger';const table=await feedbackTable(sheet);
     for(const {r,i}of active){
      const raw=table.find((x,j)=>j>0&&x[0]===r[0])?.[1];let ledger=[];
      if(raw){const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw Error('invalid ledger');ledger=parsed.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&days(today,x[0])>=0&&days(today,x[0])<=1&&typeof x[1]==='string'&&/^[a-f0-9]{64}$/.test(x[1]))}
      const pending=pendingFeedback(candidates,ledger);if(!pending.length)continue;
      stage='send_feedback';const next=[...ledger,...pending.map(x=>[x.date,h(x.id)])];
      const outcome=await attemptDelivery({deliver:()=>sender(vapid,decode(r),cfg.origin,'feedback'),record:()=>writeFeedback(sheet,table,r[0],next),expire:()=>{const n=r.slice();n[1]='';n[2]=false;return set(sheet,i,n)}});
      if(outcome.accepted)accepted++;if(outcome.error)fail('feedback_'+outcome.error);
     }
    })}catch{fail(stage)}
   }
   return json(res,200,{ok:failed===0,accepted,failed,diagnostics});
  }finally{running=false}
 }


 const releaseTab='Versions notifiées',releaseHeaders=['ID appareil','Dernière version traitée','Modifié UTC'];
 async function releaseTable(sheet){
  const m=await google(sheet,'?fields=sheets(properties(sheetId,title))');
  if(!m.sheets?.some(x=>x.properties?.title===releaseTab)){
   const used=new Set((m.sheets||[]).map(x=>x.properties?.sheetId));let id=20271114;while(used.has(id))id++;
   await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title:releaseTab,gridProperties:{rowCount:1000,columnCount:3,frozenRowCount:1},hidden:true}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:releaseHeaders.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]});
  }
  const v=(await google(sheet,'/values/'+encode("'Versions notifiées'!A1:C")+'?valueRenderOption=UNFORMATTED_VALUE')).values;
  if(JSON.stringify(v?.[0])!==JSON.stringify(releaseHeaders))throw Error('release schema');return v;
 }
 async function markRelease(sheet,table,id,version){
  const index=table.findIndex((r,i)=>i>0&&r[0]===id);if(index>0&&!releasePending(version,table[index][1]))return false;
  const row=[id,version,new Date().toISOString()];
  if(index>0){const range="'Versions notifiées'!A"+(index+1)+":C"+(index+1),r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range,values:[row]}]});if(r.totalUpdatedRows!==1)throw Error('release ledger write');table[index]=row}
  else{const r=await google(sheet,'/values/'+encode("'Versions notifiées'!A:C")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});if(r.updates?.updatedRows!==1)throw Error('release ledger append');table.push(row)}return true;
 }
 async function noteInstalled(sheet,id,version){if(!validRelease(version)||version!==await releaseVersion())return;const table=await releaseTable(sheet);await markRelease(sheet,table,id,version)}
 async function release(req,res){
  const supplied=String(req.headers.authorization||''),expected='Bearer '+cronToken;
  if(!cronReady||req.method!=='POST'||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return json(res,403,{error:'denied'});
  if(running)return json(res,409,{error:'running'});
  running=true;let accepted=0,failed=0,skipped=0;const diagnostics={};const fail=key=>{failed++;diagnostics[key]=(diagnostics[key]||0)+1};
  try{
   const version=await releaseVersion();if(!validRelease(version))return json(res,503,{error:'release unavailable'});
   const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'}).format(new Date()));if(hour<7||hour>22)return json(res,200,{ok:true,version,accepted,failed,skipped,diagnostics});
   for(const sheet of new Set(cfg.accounts.values())){
    let stage='subscription_table';
    try{await locked(sheet,async()=>{
     if(await tab(sheet)===null)return;
     stage='subscription_rows';const v=await rows(sheet),active=v.map((r,i)=>({r:normalized(r),i:i+1})).filter(({r,i})=>i>1&&r[2]===true&&decode(r));
     if(!active.length)return;
     stage='read_carnet';const b=await google(sheet,'/values/'+encode("'Sauvegardes application'!A1:D")+'?valueRenderOption=UNFORMATTED_VALUE'),last=latestCarnet(b.values),carnet=last.raw?JSON.parse(last.raw):{};
     if(carnet?.notifications?.prefs?.updates===false){skipped+=active.length;return}
     stage='release_ledger';const table=await releaseTable(sheet);
     for(const {r,i}of active){
      const last=table.find((x,j)=>j>0&&x[0]===r[0])?.[1];if(!shouldRelease({version,last,carnet})){skipped++;continue}
      stage='send_release';const outcome=await attemptDelivery({deliver:()=>sender(vapid,decode(r),cfg.origin,'release',version),record:()=>markRelease(sheet,table,r[0],version),expire:()=>{const n=r.slice();n[1]='';n[2]=false;return set(sheet,i,n)}});if(outcome.accepted)accepted++;if(outcome.error)fail('release_'+outcome.error);
     }
    })}catch{fail(stage)}
   }
   return json(res,200,{ok:failed===0,version,accepted,failed,skipped,diagnostics});
  }finally{running=false}
 }

 return {handle,daily,feedback,release};
}
