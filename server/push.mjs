import {createECDH,createHmac,createHash,createPrivateKey,sign,randomBytes,hkdfSync,createCipheriv,timingSafeEqual} from 'node:crypto';
const b64=v=>Buffer.from(v).toString('base64url'),h=s=>createHash('sha256').update(s).digest('hex');
const validHosts=new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);
const title='Notifications push',headers=['ID appareil','Abonnement JSON','Actif','Dernier rappel','Dernier test','Modifié UTC','Dernier bilan'];
const encode=s=>encodeURIComponent(s),sheetRange="'Notifications push'!A1:G";
export function validSubscription(s){try{if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2000||typeof s.keys?.p256dh!=='string'||typeof s.keys?.auth!=='string'||!/^[-_A-Za-z0-9]+$/.test(s.keys.p256dh)||!/^[-_A-Za-z0-9]+$/.test(s.keys.auth))return false;const u=new URL(s.endpoint),pub=Buffer.from(s.keys.p256dh,'base64url'),auth=Buffer.from(s.keys.auth,'base64url');if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!validHosts.has(u.hostname)||pub.length!==65||pub[0]!==4||auth.length!==16)return false;const e=createECDH('prime256v1');e.generateKeys();e.computeSecret(pub);return true}catch{return false}}
export function vapidFromSecret(secret){const ec=createECDH('prime256v1');for(let i=0;;i++){try{ec.setPrivateKey(createHmac('sha256',secret).update('road-webpush-vapid-v1:'+i).digest());break}catch{if(i>20)throw Error('key derivation')}}const pub=ec.getPublicKey(),d=ec.getPrivateKey();return {publicKey:b64(pub),privateKey:createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:b64(pub.subarray(1,33)),y:b64(pub.subarray(33,65)),d:b64(d)}})}}
export function encryptedMessage(s,payload){const ua=Buffer.from(s.keys.p256dh,'base64url'),auth=Buffer.from(s.keys.auth,'base64url'),ec=createECDH('prime256v1');ec.generateKeys();const pub=ec.getPublicKey(),shared=ec.computeSecret(ua),salt=randomBytes(16),info=Buffer.concat([Buffer.from('WebPush: info\0'),ua,pub]),ikm=Buffer.from(hkdfSync('sha256',shared,auth,info,32)),cek=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16)),nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12)),c=createCipheriv('aes-128-gcm',cek,nonce),plain=Buffer.concat([Buffer.from(payload),Buffer.from([2])]),data=Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]),r=Buffer.alloc(5);r.writeUInt32BE(4096,0);r[4]=pub.length;return Buffer.concat([salt,r,pub,data])}
function authorization(v,endpoint,subject){const aud=new URL(endpoint).origin,j=b64(JSON.stringify({typ:'JWT',alg:'ES256'}))+'.'+b64(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+3600,sub:subject}));return 'vapid t='+j+'.'+b64(sign('sha256',Buffer.from(j),{key:v.privateKey,dsaEncoding:'ieee-p1363'}))+', k='+v.publicKey}
async function send(v,s,subject,kind='daily'){const r=await fetch(s.endpoint,{method:'POST',redirect:'error',headers:{Authorization:authorization(v,s.endpoint,subject),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'1800',Urgency:'normal'},body:encryptedMessage(s,JSON.stringify({type:kind==='test'?'test':'daily'})),signal:AbortSignal.timeout(15000)});return r.status}
const localDate=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const days=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
export function shouldNotify({today,plan,carnet,reports,lastCoach}){const p=carnet?.notifications?.prefs||{},goals=Array.isArray(carnet?.state?.goals)?carnet.state.goals:[];const training=p.training!==false&&plan.some(r=>r[0]===today&&r[4]!==true&&!/repos|rest/i.test(String(r[1]||'')));const dates=goals.filter(g=>g&&g.done!==true).map(g=>g.date);const race=carnet?.prefs?.race;if(race&&!dates.includes(race))dates.push(race);const raceAlert=p.races!==false&&dates.some(d=>[30,7,1,0].includes(days(d,today)));let coach='';if(p.coach!==false){const recent=reports.filter(r=>typeof r[0]==='string'&&days(today,r[0])>=0&&days(today,r[0])<=2).sort((a,b)=>String(b[0]).localeCompare(String(a[0])))[0];if(recent){const k=h(JSON.stringify(recent.slice(0,7)));if(k!==lastCoach)coach=k}}return {send:training||raceAlert||!!coach,coach}}
export function createRoadPush({cfg,google,latestCarnet,json,body,accountId,cronToken}){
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
 if(path==='/api/push/status')return json(res,200,{ok:true,active:old?.[2]===true,schedulerConfigured:cronReady});
 if(path==='/api/push/subscribe'){if(!old&&v.slice(1).filter(r=>r[2]===true).length>=8)return json(res,409,{error:'device limit'});const row=[id,JSON.stringify({endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}),true,old?.[3]||'',old?.[4]||'',stamp,old?.[6]||''];if(old)await set(sheet,index+1,row);else await add(sheet,row);const actual=(await rows(sheet)).find(r=>r[0]===id);if(!actual||actual[2]!==true||actual[1]!==row[1])throw Error('subscribe readback');return json(res,200,{ok:true,active:true,schedulerConfigured:cronReady})}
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
   const today=localDate();
   for(const sheet of cfg.accounts.values()){
    let stage='subscription_table';
    try{await locked(sheet,async()=>{
     if(await tab(sheet)===null)return;
     stage='subscription_rows';
     const v=await rows(sheet),active=v.map((r,i)=>({r:normalized(r),i:i+1})).filter(({r,i})=>i>1&&r[2]===true&&r[3]!==today&&decode(r));
     if(!active.length)return;
     const get=async(range,label)=>{try{return await google(sheet,'/values/'+encode(range)+'?valueRenderOption=UNFORMATTED_VALUE')}catch{throw Error(label)}};
     stage='read_reminder_sources';
     const [p,b,c]=await Promise.all([get('Planning!A1:G','read_planning'),get("'Sauvegardes application'!A1:D",'read_carnet'),get("'Bilans coach'!A1:G",'read_coach')]);
     stage='decode_carnet';
     const last=latestCarnet(b.values),carnet=last.raw?JSON.parse(last.raw):{};
     for(const {r,i}of active){
      stage='evaluate_reminder';
      const result=shouldNotify({today,plan:(p.values||[]).slice(1),carnet,reports:(c.values||[]).slice(1),lastCoach:r[6]});
      if(!result.send)continue;
      const sub=decode(r);
      r[3]=today;r[5]=new Date().toISOString();if(result.coach)r[6]=result.coach;
      stage='save_reminder';
      await set(sheet,i,r);
      try{
       const code=await send(vapid,sub,cfg.origin);
       if(code>=200&&code<300)accepted++;
       else{fail('push_http_'+code);if(code===404||code===410){r[1]='';r[2]=false;await set(sheet,i,r)}}
      }catch{fail('push_transport')}
     }
    })}catch(e){const known=['read_planning','read_carnet','read_coach'];fail(known.includes(e.message)?e.message:stage)}
   }
   return json(res,200,{ok:failed===0,accepted,failed,diagnostics});
  }finally{running=false}
 }

 return {handle,daily};
}
