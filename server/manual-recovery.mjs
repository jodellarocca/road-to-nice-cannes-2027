const header=['Date','Source déclarée','Sommeil (h)','FC repos (bpm)','VFC (ms)','Score sommeil','Pas','Modifié UTC'];
const providers=new Set(["Non précisée","Garmin","ICE-WATCH","COROS","Strava","Apple Santé","Apple Watch","Polar","Suunto","Samsung Health","Amazfit","Autre"]);
const range=encodeURIComponent("'Récupération manuelle'!A1:H");
const fields=['sleep','rhr','hrv','score','steps'];
const limits={sleep:[0,24],rhr:[20,250],hrv:[1,300],score:[0,100],steps:[0,200000]};
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
export function validManualRecovery(x,today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})){
 if(!x||!date(x.date)||x.date<'1990-01-01'||x.date>today||!providers.has(x.provider)||!(x.base===null||typeof x.base==='string'&&x.base.length<=40))return false;
 return fields.every(k=>x[k]===null||typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>=limits[k][0]&&x[k]<=limits[k][1]&&(k==='sleep'||Number.isInteger(x[k])))&&fields.some(k=>x[k]!==null);
}
export function createManualRecovery({cfg,google,json,body,accountId}){
 const queues=new Map();
 return async function(req,res,p){
  if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});
  const sheet=cfg.accounts.get(p.email);if(!sheet)return json(res,403,{error:'account denied'});
  if(req.method!=='GET'&&(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json')))return json(res,403,{error:'write denied'});
  const x=req.method==='POST'?await body(req):null;
  if(req.method==='POST'&&!validManualRecovery(x))return json(res,400,{error:'invalid recovery'});
  async function read(create=false){
   const meta=await google(sheet,'?fields=sheets(properties(sheetId,title))');
   const exists=meta.sheets?.some(s=>s.properties?.title==='Récupération manuelle');
   if(!exists&&!create)return [header];
   if(!exists){const used=new Set((meta.sheets||[]).map(s=>s.properties?.sheetId));let id=20271115;while(used.has(id))id++;await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title:'Récupération manuelle',gridProperties:{rowCount:1000,columnCount:8,frozenRowCount:1}}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:header.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]})}
   const v=(await google(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE')).values;
   if(JSON.stringify(v?.[0])!==JSON.stringify(header))throw Error('manual recovery header');return v;
  }
  const prev=queues.get(sheet)||Promise.resolve();
  const job=prev.catch(()=>{}).then(async()=>{
   const v=await read(req.method==='POST');
   if(req.method==='GET')return json(res,200,{rows:v.slice(1).filter(r=>date(r[0])).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,90)});
   const found=v.map((r,i)=>({r,i})).filter(({r,i})=>i>0&&r[0]===x.date);
   if(found.length>1)return json(res,409,{error:'duplicate date'});
   const old=found[0],base=old?String(old.r[7]||''):null;
   if(x.base!==base)return json(res,409,{error:'record changed'});
   const row=[x.date,x.provider,...fields.map(k=>x[k]===null?'':x[k]),new Date().toISOString()];
   if(old){const n=old.i+1,r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range:"'Récupération manuelle'!A"+n+":H"+n,values:[row]}]});if(r.totalUpdatedCells!==8)throw Error('write not confirmed')}
   else{const r=await google(sheet,'/values/'+encodeURIComponent("'Récupération manuelle'!A:H")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[row]});if(r.updates?.updatedRows!==1)throw Error('append not confirmed')}
   const check=(await read()).slice(1).filter(r=>r[0]===x.date);if(check.length!==1||row.some((v,i)=>String(check[0][i]??'')!==String(v)))throw Error('readback mismatch');
   return json(res,200,{ok:true});
  });queues.set(sheet,job);try{return await job}finally{if(queues.get(sheet)===job)queues.delete(sheet)}
 }
}
