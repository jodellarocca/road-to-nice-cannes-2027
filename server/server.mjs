import http from 'node:http';
import {createRoadPush} from './push.mjs';
import {pdfAssetsReady} from './pdf-assets.mjs';
import {createTeam,configuredTeam} from './team.mjs';
import {configuredSupporters,roleFor,createSupporter} from './supporter.mjs';
import {createSupporterCheers} from './supporter-cheers.mjs';
import {createPlan} from './plan.mjs';
import {createManualRecovery} from './manual-recovery.mjs';
import {createIdeas} from './ideas.mjs';
import {readFile} from 'node:fs/promises';
import {createHmac,createHash,randomBytes,timingSafeEqual,sign as rsaSign} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const E=process.env,PORT=Number(E.PORT||3000),scope='https://www.googleapis.com/auth/spreadsheets';
const base64=x=>Buffer.from(x).toString('base64url'),rnd=()=>randomBytes(32).toString('base64url');
const sessionCookie='__Host-road_session',stateCookie='__Host-road_oauth';
let cfg=null,access=null;
let configStep='APP_ORIGIN / RENDER_EXTERNAL_URL';
try{
  const origin=new URL(E.APP_ORIGIN||E.RENDER_EXTERNAL_URL||'').origin;
  if(!origin.startsWith('https://'))throw Error();
  configStep='GOOGLE_CLIENT_ID';if(!E.GOOGLE_CLIENT_ID)throw Error();
  configStep='GOOGLE_CLIENT_SECRET';if(!E.GOOGLE_CLIENT_SECRET)throw Error();
  configStep='SESSION_SECRET (32 octets minimum)';if(!E.SESSION_SECRET||Buffer.byteLength(E.SESSION_SECRET)<32)throw Error();
  configStep='ROAD_ACCOUNTS_JSON (format JSON)';const accounts=JSON.parse(E.ROAD_ACCOUNTS_JSON||'{}');
  if(!accounts||typeof accounts!=='object'||Array.isArray(accounts)||!Object.keys(accounts).length)throw Error();
  configStep='GOOGLE_SERVICE_ACCOUNT_JSON (format JSON)';const svc=JSON.parse(E.GOOGLE_SERVICE_ACCOUNT_JSON||'{}');
  configStep='GOOGLE_SERVICE_ACCOUNT_JSON (champs requis)';if(!svc||!svc.client_email||!svc.private_key||svc.type!=='service_account')throw Error();
  configStep='ROAD_ACCOUNTS_JSON (adresse Gmail ou identifiant de feuille)';const map=new Map();
  for(const [email,sheet]of Object.entries(accounts)){
    if(!/^[a-z0-9._+-]+@gmail\.com$/i.test(email)||typeof sheet!=='string'||!/^[-_A-Za-z0-9]{20,}$/.test(sheet))throw Error();
    map.set(email.toLowerCase(),sheet);
  }
  configStep='ROAD_ACCOUNTS_JSON (doublon de feuille ou de compte)';if(new Set(map.values()).size!==map.size||map.size!==Object.keys(accounts).length)throw Error();
  cfg={origin,accounts:map,svc,secret:E.SESSION_SECRET,client:E.GOOGLE_CLIENT_ID,clientSecret:E.GOOGLE_CLIENT_SECRET};
  console.info('ROAD CONFIG: OK');
}catch{console.info('ROAD CONFIG: verification requise — '+configStep);console.info('Private backend is not configured; static application remains available.');}
const supporterTeam=cfg?configuredTeam(E.ROAD_TEAM_JSON,cfg.accounts,cfg.secret):null;
const supporterAudience=cfg?configuredSupporters(E.ROAD_SUPPORTERS_JSON,cfg.accounts,cfg.secret,supporterTeam):null;
const role=email=>cfg?roleFor(email,cfg.accounts,supporterAudience):null;
const staticFiles=new Set(['index.html','supporter.html','supporter.js','app.css','app.js','runtime.js','private-sync.js','sync.js','history.js','progress.js','progress-review.js','monthly.js','studio.js','academy-data.js','academy.js','lexicon.js','universe.js','advanced.js','coach.js','performance.js','nutrition.js','import-sport.js','multibrand.js','summary-import.js','notifications.js','push-client.js','team-core.js','team.js','ideas.js','coach-profile-core.js','coach-profile.js','devices.js','plan-import-core.js','plan-document.js','plan-import.js','ai-coach-core.js','ai-coach.js','race-strategy.js','mobile-forms.js','sw.js','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png']);
const types={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png'};
function headers(res){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');}
function json(res,status,obj){headers(res);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));}
function redirect(res,url){headers(res);res.writeHead(303,{Location:url});res.end();}
function cookie(name,value,age){return name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';}
function cookies(req){return Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));}
function seal(obj){const body=base64(JSON.stringify(obj));return body+'.'+createHmac('sha256',cfg.secret).update(body).digest('base64url');}
function open(raw,purpose){try{if(typeof raw!=='string'||raw.length>4096)return null;const [body,signature,extra]=raw.split('.');if(extra||!signature)return null;const expected=createHmac('sha256',cfg.secret).update(body).digest(),actual=Buffer.from(signature,'base64url');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;const p=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));return p.kind===purpose&&Number.isFinite(p.exp)&&p.exp>Date.now()?p:null;}catch{return null;}}
function session(req){const p=open(cookies(req)[sessionCookie],'session');return p&&role(p.email)?p:null;}
async function body(req,max=65536){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('body');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
async function form(url,params){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('upstream authorization');return await r.json();}
async function serviceToken(){if(access&&access.exp>Date.now()+60000)return access.token;const now=Math.floor(Date.now()/1000),j=base64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+base64(JSON.stringify({iss:cfg.svc.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));const assertion=j+'.'+rsaSign('RSA-SHA256',Buffer.from(j),cfg.svc.private_key).toString('base64url');const x=await form('https://oauth2.googleapis.com/token',{grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion});if(typeof x.access_token!=='string'||!Number.isFinite(Number(x.expires_in)))throw Error('token');access={token:x.access_token,exp:Date.now()+Number(x.expires_in)*1000};return access.token;}
const reads=new Set(["'Étapes activités'!A1:C",'Planning!A1:G','Planning!A1:E',"'Historique Garmin'!A1:K","'Récupération Garmin'!A1:P","'Détails Garmin'!A1:U","'Bilans coach'!A1:G","'Sauvegardes application'!A1:D"]);
export function allowedRead(range){return reads.has(range)||/^'?Sauvegardes application'?!A[2-9]\d*:D[2-9]\d*$/.test(range)&&range.match(/A(\d+):D(\d+)$/)?.[1]===range.match(/A(\d+):D(\d+)$/)?.[2]||/^'?Sauvegardes application'?!A1[0-9]*:D1[0-9]*$/.test(range)&&range.match(/A(\d+):D(\d+)$/)?.[1]===range.match(/A(\d+):D(\d+)$/)?.[2];}
export function allowedWrite(data){if(data?.valueInputOption!=='RAW'||!Array.isArray(data.data)||data.data.length!==2)return false;const [x,y]=data.data;const a=x?.range?.match(/^Planning!([EF])([2-9]\d*|1\d+)$/),b=y?.range?.match(/^Planning!G([2-9]\d*|1\d+)$/);if(!a||!b||a[2]!==b[1]||Number(a[2])>100000)return false;const cell=z=>Array.isArray(z?.values)&&z.values.length===1&&Array.isArray(z.values[0])&&z.values[0].length===1;return cell(x)&&cell(y)&&(a[1]==='E'?typeof x.values[0][0]==='boolean':typeof x.values[0][0]==='string'&&x.values[0][0].length<=4000)&&typeof y.values[0][0]==='string'&&y.values[0][0].length<=40;}
export function allowedBackup(data){const v=data?.values?.[0];if(!Array.isArray(data?.values)||data.values.length!==1||!Array.isArray(v)||v.length!==4||typeof v[0]!=='string'||!Number.isFinite(Date.parse(v[0]))||typeof v[1]!=='string'||v[1].length>100||v[2]!=='road-universe-1'||typeof v[3]!=='string'||v[3].length>45000)return false;try{return JSON.parse(v[3]).format==='road-universe-1';}catch{return false;}}
async function sheets(req,res,u,p){const sheet=cfg.accounts.get(p.email);const tail=u.pathname.slice('/api/sheets/'.length);let dest,payload;
 if(req.method==='GET'&&tail.startsWith('values/')){let range;try{range=decodeURIComponent(tail.slice(7));}catch{return json(res,400,{error:'range'});}if(!allowedRead(range))return json(res,403,{error:'range denied'});const render=u.searchParams.get('valueRenderOption');if(!['FORMATTED_VALUE','UNFORMATTED_VALUE'].includes(render))return json(res,400,{error:'render'});dest='/values/'+encodeURIComponent(range)+'?valueRenderOption='+render;}
 else if(req.method==='POST'&&req.headers.origin===cfg.origin&&String(req.headers['content-type']||'').startsWith('application/json')){
   payload=await body(req);
   if(tail==='values:batchUpdate'&&allowedWrite(payload)){dest='/values:batchUpdate';payload={valueInputOption:'RAW',data:payload.data.map(x=>({range:x.range,values:x.values}))};}
   else if(tail.startsWith('values/')&&tail.endsWith(':append')&&decodeURIComponent(tail.slice(7,-7))==="'Sauvegardes application'!A:D"&&allowedBackup(payload)){dest='/values/'+encodeURIComponent("'Sauvegardes application'!A:D")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';payload={values:payload.values};}
   else return json(res,403,{error:'write denied'});
 }else return json(res,403,{error:'method denied'});
 const t=await serviceToken(),r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet)+dest,{method:req.method,headers:{Authorization:'Bearer '+t,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(25000)});
 if(!r.ok){if(r.status===401)access=null;return json(res,r.status,{error:'Google Sheets request failed'});}const x=await r.json();return json(res,200,x);
}
const carnetQueues=new Map();
const accountId=p=>createHmac('sha256',cfg.secret).update('road-account:'+p.email).digest('hex');
async function carnetGoogle(sheet,tail,payload){
 const token=await serviceToken(),r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet)+tail,{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(25000)});
 if(!r.ok){if(r.status===401)access=null;throw Error('carnet upstream');}return r.json();
}
export function latestCarnet(values){
 if(JSON.stringify(values?.[0])!==JSON.stringify(['Horodatage UTC','ID sauvegarde','Version format','Contenu JSON']))throw Error('carnet header');
 for(let i=values.length-1;i>=1;i--){const r=values[i];if(allowedBackup({values:[r]}))return {revision:r[1],raw:r[3],updatedAt:r[0]};}
 return {revision:null,raw:null,updatedAt:null};
}
async function carnet(req,res,p){
 const id=accountId(p),sheet=cfg.accounts.get(p.email);
 if(req.headers['x-road-account']!==id)return json(res,409,{error:'account changed'});
 const range=encodeURIComponent("'Sauvegardes application'!A1:D"),read=async()=>latestCarnet((await carnetGoogle(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE')).values);
 if(req.method==='GET')return json(res,200,await read());
 if(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'write denied'});
 const data=await body(req,300000),stamp=new Date().toISOString(),bid=rnd(),row=[stamp,bid,'road-universe-1',data.raw];
 if(!allowedBackup({values:[row]})||!(data.base===null||typeof data.base==='string'))return json(res,400,{error:'invalid snapshot'});
 const previous=carnetQueues.get(sheet)||Promise.resolve();
 const job=previous.catch(()=>{}).then(async()=>{
  const current=await read();
  if(current.raw===data.raw)return json(res,200,current);
  if(current.revision!==data.base)return json(res,409,current);
  const x=await carnetGoogle(sheet,'/values/'+encodeURIComponent("'Sauvegardes application'!A:D")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});
  if(x.updates?.updatedRows!==1)throw Error('write not confirmed');
  const actual=await read();if(actual.revision!==bid||actual.raw!==data.raw)throw Error('readback mismatch');
  return json(res,200,actual);
 });
 carnetQueues.set(sheet,job);
 try{await job;}finally{if(carnetQueues.get(sheet)===job)carnetQueues.delete(sheet);}
}
const importQueues=new Map(),historyHeaders=['ID activité','Date','Sport','Nom','Appareil','Distance (km)','Durée (s)','Allure (min/km)','FC moy. (bpm)','D+ (m)','Source'];
const importProviders=new Set(["Non précisée","Garmin","ICE-WATCH","COROS","Strava","Apple Santé","Apple Watch","Polar","Suunto","Samsung Health","Amazfit","Autre"]);
const importSports=new Set(['RUNNING','WALKING','CYCLING','LAP_SWIMMING','SWIMMING','STRENGTH_TRAINING','OTHER']);
const validNumber=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function validSportImport(x){
 if(!x||!/^import-[a-f0-9]{64}$/.test(x.id||'')||!['FIT','GPX','TCX','MANUAL','STRAVA_CSV','SUMMARY_JSON'].includes(x.format)||(x.format==='STRAVA_CSV'&&x.provider!=='Strava')||(x.format==='SUMMARY_JSON'&&(!importProviders.has(x.provider)||x.hr!==null||x.elevation!==null))||(x.provider!==undefined&&!importProviders.has(x.provider))||!importSports.has(x.sport)||typeof x.name!=='string'||!x.name.trim()||x.name.length>120||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||''))return false;
 const d=new Date(x.date+'T12:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x.date||x.date<'1990-01-01'||x.date>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}))return false;
 return validNumber(x.seconds,1,604800)&&(x.km===null||validNumber(x.km,0,5000))&&(x.hr===null||validNumber(x.hr,20,250))&&(x.elevation===null||validNumber(x.elevation,0,100000));
}
export function possibleSportDuplicate(x,r){
 if(String(r[0])===x.id)return true;
 const swim=s=>['SWIMMING','LAP_SWIMMING'].includes(s)?'SWIMMING':s;
 if(r[1]!==x.date||swim(r[2])!==swim(x.sport))return false;
 const n=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
 const km=n(r[5])&&x.km!==null,sec=n(r[6]);
 if(km&&Math.abs(Number(r[5])-x.km)>Math.max(.15,x.km*.05))return false;
 if(sec&&Math.abs(Number(r[6])-x.seconds)>Math.max(120,x.seconds*.10)&&!(x.format==='GPX'&&km))return false;
 return km||sec;
}
async function sportImport(req,res,p){
 if(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'write denied'});
 if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});
 const x=await body(req);if(!validSportImport(x))return json(res,400,{error:'invalid activity'});
 const sheet=cfg.accounts.get(p.email),range=encodeURIComponent("'Historique Garmin'!A1:K");
 const read=async()=>{const v=(await carnetGoogle(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE')).values;if(JSON.stringify(v?.[0])!==JSON.stringify(historyHeaders))throw Error('history header');return v;};
 const prev=importQueues.get(sheet)||Promise.resolve();
 const job=prev.catch(()=>{}).then(async()=>{
   const v=await read(),dup=v.slice(1).find(r=>possibleSportDuplicate(x,r));if(dup)return json(res,409,{error:'possible duplicate',name:String(dup[3]||'Activité existante'),date:dup[1]});
   const sec=Math.round(x.seconds),km=x.km===null?'':Math.round(x.km*1000)/1000,ps=km>0?Math.round(sec/km):0,pace=ps?Math.floor(ps/60)+':'+String(ps%60).padStart(2,'0'):'';
   const row=[x.id,x.date,x.sport,x.name.trim(),(x.provider&&x.provider!=='Non précisée'?x.provider+' · ':'')+(x.format==='MANUAL'?'Saisie manuelle':x.format==='STRAVA_CSV'?'Archive CSV':x.format==='SUMMARY_JSON'?'Résumé vérifié':'Fichier '+x.format),km,sec,pace,x.hr===null?'':Math.round(x.hr),x.elevation===null?'':Math.round(x.elevation),(x.format==='MANUAL'?'Import manuel · Saisie':x.format==='STRAVA_CSV'?'Import manuel · Archive Strava':x.format==='SUMMARY_JSON'?'Import manuel · Résumé coach':'Import manuel '+x.format)];
   const r=await carnetGoogle(sheet,'/values/'+encodeURIComponent("'Historique Garmin'!A:K")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});
   if(r.updates?.updatedRows!==1)throw Error('import not confirmed');const actual=(await read()).find(r=>r[0]===x.id);if(!actual||actual.slice(0,11).some((v,i)=>String(v??'')!==String(row[i]??'')))throw Error('import readback');
   return json(res,200,{ok:true,id:x.id});
 });
 importQueues.set(sheet,job);try{return await job;}finally{if(importQueues.get(sheet)===job)importQueues.delete(sheet);}
}
const roadPush=cfg?createRoadPush({cfg,google:carnetGoogle,latestCarnet,json,body,accountId,cronToken:E.ROAD_PUSH_CRON_TOKEN,teamRaw:E.ROAD_TEAM_JSON,releaseVersion:async()=>{const page=await readFile(resolve(root,'index.html'),'utf8');return page.match(/Interface\s+(\d+(?:\.\d+)+)<\/footer>/)?.[1]||''}}):null;
const supporterCheers=cfg?createSupporterCheers({cfg,team:supporterTeam,audience:supporterAudience,google:carnetGoogle,latestCarnet,json,body,accountId}):null;
const roadTeam=cfg?createTeam({cfg,raw:E.ROAD_TEAM_JSON,google:carnetGoogle,latestCarnet,json,accountId,supporterAudience,supporterCheers}):null;
const roadSupporter=cfg?createSupporter({cfg,team:supporterTeam,audience:supporterAudience,google:carnetGoogle,latestCarnet,json,accountId}):null;
const roadPlan=cfg?createPlan({cfg,google:carnetGoogle,json,body,accountId}):null;
const roadManualRecovery=cfg?createManualRecovery({cfg,google:carnetGoogle,json,body,accountId}):null;
const roadIdeas=cfg?createIdeas({cfg,raw:E.ROAD_ADMIN_EMAIL,google:carnetGoogle,json,body,accountId}):null;
async function handler(req,res){headers(res);const u=new URL(req.url,'http://localhost');const path=u.pathname;
 if(path==='/health'){const page=await readFile(resolve(root,'index.html'),'utf8'),version=page.match(/Interface\s+(\d+(?:\.\d+)+)<\/footer>/)?.[1]||null;return json(res,200,{ok:true,configured:!!cfg,version,pdfAvailable:pdfAssetsReady(root)});}
 if(path==='/runtime.js'&&req.method==='GET'){res.writeHead(200,{'Content-Type':types.js});return res.end('window.ROAD_MANAGED=true;');}
 if(path.startsWith('/api/')||path.startsWith('/auth/')){
  if(!cfg)return json(res,503,{error:'configuration required'});
  if(path==='/auth/login'&&req.method==='GET'){
   const state=rnd(),verifier=rnd(),challenge=createHash('sha256').update(verifier).digest('base64url');
   res.setHeader('Set-Cookie',cookie(stateCookie,seal({kind:'oauth',state,verifier,exp:Date.now()+600000}),600));
   const q=new URLSearchParams({client_id:cfg.client,redirect_uri:cfg.origin+'/auth/callback',response_type:'code',scope:'openid email',state,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'});
   return redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+q);
  }
  if(path==='/auth/callback'&&req.method==='GET'){
   const p=open(cookies(req)[stateCookie],'oauth');res.setHeader('Set-Cookie',cookie(stateCookie,'',0));
   if(!p||p.state!==u.searchParams.get('state')||!u.searchParams.get('code'))return json(res,400,{error:'Connexion expirée ou annulée. Revenez à l’application.'});
   const t=await form('https://oauth2.googleapis.com/token',{code:u.searchParams.get('code'),client_id:cfg.client,client_secret:cfg.clientSecret,redirect_uri:cfg.origin+'/auth/callback',code_verifier:p.verifier,grant_type:'authorization_code'});
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(15000)});if(!info.ok)return json(res,403,{error:'Identity verification failed'});const who=await info.json(),email=String(who.email||'').toLowerCase();
   if(who.email_verified!==true||!who.sub||!role(email))return json(res,403,{error:'Compte non autorisé.'});
   const age=30*24*3600;res.setHeader('Set-Cookie',[cookie(stateCookie,'',0),cookie(sessionCookie,seal({kind:'session',email,sub:String(who.sub),exp:Date.now()+age*1000}),age)]);return redirect(res,role(email)==='supporter'?'/supporter':'/#accueil');
  }
  if(path==='/auth/logout'&&req.method==='POST'&&req.headers.origin===cfg.origin){res.setHeader('Set-Cookie',cookie(sessionCookie,'',0));return json(res,200,{ok:true});}
  if(path==='/api/push/daily')return roadPush.daily(req,res);
  if(path==='/api/push/feedback')return roadPush.feedback(req,res);
  if(path==='/api/push/release')return roadPush.release(req,res);
  const p=session(req);if(!p)return json(res,401,{error:'authentication required'});
  if(path==='/api/supporter')return await roadSupporter(req,res,p);
  if(path==='/api/supporter/encourage')return await supporterCheers.handle(req,res,p);
  if(role(p.email)!=='athlete')return json(res,403,{error:'athlete access denied'});
  if(path.startsWith('/api/push/'))return roadPush.handle(req,res,p,path);
  if(path==='/api/session'&&req.method==='GET')return json(res,200,{authenticated:true,expiresAt:p.exp,account:accountId(p),email:p.email});
  if(path==='/api/carnet')return await carnet(req,res,p);
  if(path==='/api/team')return await roadTeam(req,res,p);
  if(path==='/api/plan')return await roadPlan(req,res,p);
  if(path==='/api/plan-import')return await roadPlan(req,res,p,true);
  if(path==='/api/coach-adjust')return await roadPlan(req,res,p,false,true);
  if(path==='/api/plan-day')return await roadPlan(req,res,p,false,false,true);
  if(path==='/api/coach-link'&&req.method==='GET'){if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});const sheet=cfg.accounts.get(p.email);if(!sheet)return json(res,403,{error:'account denied'});return json(res,200,{url:'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(sheet)+'/edit'});}
  if(path==='/api/ideas')return await roadIdeas(req,res,p);
  if(path==='/api/sport-import')return await sportImport(req,res,p);
  if(path==='/api/manual-recovery')return await roadManualRecovery(req,res,p);
  if(path.startsWith('/api/sheets/')){if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});return await sheets(req,res,u,p);}
  return json(res,404,{error:'not found'});
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'method not allowed'});
 if((req.method==='GET'||req.method==='HEAD')&&['/vendor/pdf.mjs','/vendor/pdf.worker.mjs'].includes(path)){try{const bytes=await readFile(resolve(root,'node_modules/pdfjs-dist/build',path.split('/').at(-1)));res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:bytes)}catch{return json(res,404,{error:'PDF reader not installed'})}}
 if((path==='/'||path==='/index.html')&&cfg&&role(session(req)?.email)==='supporter')return redirect(res,'/supporter');
 const file=path==='/supporter'?'supporter.html':path==='/'?'index.html':path.slice(1);if(!staticFiles.has(file))return json(res,404,{error:'not found'});const bytes=await readFile(resolve(root,file));res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]||'application/octet-stream'});return res.end(req.method==='HEAD'?undefined:bytes);
}
export function start(){return http.createServer((req,res)=>handler(req,res).catch(()=>{if(!res.headersSent)json(res,502,{error:'Service temporairement indisponible'});else res.end();})).listen(PORT,'0.0.0.0',()=>console.info('Road server ready'));} 
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))start();
