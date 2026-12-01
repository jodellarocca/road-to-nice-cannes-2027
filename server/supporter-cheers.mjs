import {createHmac} from 'node:crypto';
import {roleFor,supporterMember,recipientToken} from './supporter.mjs';
export const cheerTypes=['bravo','courage','ensemble'];
const title='Encouragements supporters',header=['ID supporter opaque','Audience','Date','Encouragement','Modifié UTC'];
const encode=encodeURIComponent,range=encode("'Encouragements supporters'!A1:E");
const hash=(secret,scope,values)=>createHmac('sha256',secret).update(scope+':'+JSON.stringify(values)).digest('hex');
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
export function summarizeCheers(rows,audience,ids,today){const earliest=new Date(Date.parse(today+'T12:00:00Z')-6*86400000).toISOString().slice(0,10),bySender=new Map();for(const r of rows){if(!Array.isArray(r)||!ids.has(r[0])||r[1]!==audience||!validDay(r[2])||r[2]<earliest||r[2]>today||!cheerTypes.includes(r[3]))continue;const old=bySender.get(r[0]);if(!old||r[2]>=old[2])bySender.set(r[0],r)}const counts={bravo:0,courage:0,ensemble:0};for(const r of bySender.values())counts[r[3]]++;return {total:bySender.size,counts}}
export function createSupporterCheers({cfg,team,audience,google,latestCarnet,json,body,accountId,clock=()=>new Date()}){
 const queues=new Map(),today=()=>clock().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),senderId=(email,owner)=>hash(cfg.secret,'road-cheer-sender-v1',[owner,email]);
 async function locked(sheet,fn){const previous=queues.get(sheet)||Promise.resolve(),job=previous.catch(()=>{}).then(fn);queues.set(sheet,job);try{return await job}finally{if(queues.get(sheet)===job)queues.delete(sheet)}}
 async function table(sheet,create=false){const m=await google(sheet,'?fields=sheets(properties(sheetId,title))');let tab=m.sheets?.find(s=>s.properties?.title===title)?.properties;if(!tab){if(!create)return null;const used=new Set((m.sheets||[]).map(s=>s.properties?.sheetId));let id=20271115;while(used.has(id))id++;await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title,hidden:true,gridProperties:{rowCount:1000,columnCount:5,frozenRowCount:1}}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:header.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]})}const v=(await google(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE')).values;if(JSON.stringify(v?.[0])!==JSON.stringify(header))throw Error('cheer schema');return v}
 async function snapshot(sheet){const v=await google(sheet,'/values/'+encode("'Sauvegardes application'!A1:D")+'?valueRenderOption=UNFORMATTED_VALUE'),last=latestCarnet(v.values);return last.raw?JSON.parse(last.raw):{}}
 async function read(email,snap){if(!team||!audience||!team.members.includes(email))return null;const owner=accountId({email});if(!supporterMember(snap,team,audience,owner)?.cheersEnabled)return null;try{const rows=await table(cfg.accounts.get(email));return summarizeCheers(rows?.slice(1)||[],audience.id,new Set([...audience.emails].map(e=>senderId(e,owner))),today())}catch{return {unavailable:true}}}
 async function handle(req,res,p){
  if(roleFor(p?.email,cfg.accounts,audience)!=='supporter'||!team)return json(res,403,{error:'supporter access denied'});
  if(req.method!=='POST')return json(res,405,{error:'method denied'});
  if(req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'origin denied'});
  let x;try{x=await body(req,2048)}catch{return json(res,400,{error:'invalid request'})}
  if(!x||Object.keys(x).sort().join(',')!=='kind,target'||typeof x.target!=='string'||!/^[a-f0-9]{64}$/.test(x.target)||!cheerTypes.includes(x.kind))return json(res,400,{error:'invalid encouragement'});
  const email=team.members.find(e=>recipientToken(cfg.secret,audience.id,p.email,accountId({email:e}))===x.target);
  if(!email)return json(res,403,{error:'recipient denied'});
  const sheet=cfg.accounts.get(email),owner=accountId({email}),id=senderId(p.email,owner);
  return locked(sheet,async()=>{
   if(!supporterMember(await snapshot(sheet),team,audience,owner)?.cheersEnabled)return json(res,403,{error:'sharing disabled'});
   const v=await table(sheet,true),date=today(),matches=v.map((r,i)=>({r,i})).filter(({r,i})=>i>0&&r[0]===id);if(matches.length>1)throw Error('duplicate supporter rows');const old=matches[0];
   if(old?.r[1]===audience.id&&old.r[2]===date)return json(res,200,{ok:true,already:true});
   const row=[id,audience.id,date,x.kind,clock().toISOString()];
   if(old){const n=old.i+1,r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range:"'Encouragements supporters'!A"+n+":E"+n,values:[row]}]});if(r.totalUpdatedRows!==1)throw Error('cheer write')}
   else{if(v.length>=1000)return json(res,409,{error:'supporter ledger full'});const r=await google(sheet,'/values/'+encode("'Encouragements supporters'!A:E")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});if(r.updates?.updatedRows!==1)throw Error('cheer append')}
   const check=await table(sheet);if(!check?.some(r=>r[0]===id&&r[1]===audience.id&&r[2]===date&&r[3]===x.kind))throw Error('cheer readback');
   return json(res,200,{ok:true,already:false});
  });
 }
 return {handle,read};
}
