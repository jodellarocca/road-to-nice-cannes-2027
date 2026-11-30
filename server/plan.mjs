const header=['Date (AAAA-MM-JJ)','Catégorie','Séance','Consignes','Fait','Notes personnelles','Dernière sauvegarde'];
const categories=['Repos','Endurance','Sortie longue','Natation','Renforcement','Soutenu','Course officielle','Vélo','Football','Marche','Trail','Autre'];
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
export function validPlan(x){return !!x&&date(x.date)&&categories.includes(x.type)&&typeof x.title==='string'&&x.title.trim().length>0&&x.title.length<=150&&typeof x.detail==='string'&&x.detail.length<=4000&&(x.base===null||Array.isArray(x.base)&&x.base.length===3&&x.base.every(v=>typeof v==='string'&&v.length<=4000))}
const sig=r=>r?[String(r[1]??''),String(r[2]??''),String(r[3]??'')]:null;
export function createPlan({cfg,google,json,body,accountId}){
 const queues=new Map();
 return async function(req,res,p,bulk=false,adjust=false){
  if(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'write denied'});
  if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});
  const x=await body(req,bulk?1000000:65536),batch=Array.isArray(x?.entries);if(adjust){const now=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),max=new Date(Date.parse(now+'T12:00:00Z')+28*86400000).toISOString().slice(0,10);if(!batch||!x.entries.length||x.entries.length>14||new Set(x.entries.map(e=>e?.date)).size!==x.entries.length||!x.entries.every(e=>validPlan(e)&&Array.isArray(e.base)&&e.date>now&&e.date<=max&&e.type!=='Course officielle'&&typeof e.reason==='string'&&e.reason.trim()&&e.reason.length<=600))return json(res,400,{error:'invalid adjustment'});}else {if(bulk&&!batch)return json(res,400,{error:'invalid import'});if(batch){const now=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),max=new Date(Date.parse(now+'T12:00:00Z')+(bulk?730:20)*86400000).toISOString().slice(0,10);if(!x.entries.length||x.entries.length>(bulk?366:7)||new Set(x.entries.map(e=>e?.date)).size!==x.entries.length||!x.entries.every(e=>validPlan(e)&&e.base===null&&(bulk?e.date>=now:e.date>now)&&e.date<=max))return json(res,400,{error:'invalid proposal'});}else if(!validPlan(x))return json(res,400,{error:'invalid session'});}
  const sheet=cfg.accounts.get(p.email);if(!sheet)return json(res,403,{error:'account denied'});
  const previous=queues.get(sheet)||Promise.resolve();
  const job=previous.catch(()=>{}).then(async()=>{
   const range=encodeURIComponent('Planning!A1:G'),read=async()=>{const v=(await google(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE')).values;if(JSON.stringify(v?.[0])!==JSON.stringify(header))throw Error('planning schema');return v};
   const v=await read();if(adjust){
    const changes=[];for(const e of x.entries){const matches=v.map((r,i)=>({r,i})).filter(({r,i})=>i>0&&r[0]===e.date);if(matches.length!==1)return json(res,409,{error:'session changed'});const {r,i}=matches[0];if(/^(true|vrai|1)$/i.test(String(r[4]))||r[1]==='Course officielle'||JSON.stringify(sig(r))!==JSON.stringify(e.base))return json(res,409,{error:'session changed'});changes.push({e,r,i})}
    const stamp=new Date().toISOString(),data=changes.flatMap(({e,i})=>[{range:'Planning!B'+(i+1)+':D'+(i+1),values:[[e.type,e.title.trim(),e.detail.trim()]]},{range:'Planning!G'+(i+1),values:[[stamp]]}]);const result=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data});if(result.totalUpdatedCells!==changes.length*4)throw Error('adjustment not confirmed');const check=await read();for(const {e,r}of changes){const found=check.slice(1).filter(a=>a[0]===e.date);if(found.length!==1||JSON.stringify(sig(found[0]))!==JSON.stringify([e.type,e.title.trim(),e.detail.trim()])||String(found[0][4]??'')!==String(r[4]??'')||String(found[0][5]??'')!==String(r[5]??''))throw Error('adjustment readback')}return json(res,200,{ok:true,count:changes.length});
   }if(batch){if(x.entries.some(e=>v.slice(1).some(r=>r[0]===e.date)))return json(res,409,{error:'session changed'});const stamp=new Date().toISOString(),rows=x.entries.map(e=>[e.date,e.type,e.title.trim(),e.detail.trim(),false,'',stamp]);const r=await google(sheet,'/values/'+encodeURIComponent('Planning!A:G')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:rows});if(r.updates?.updatedRows!==rows.length)throw Error('append not confirmed');const check=await read();for(const row of rows){const found=check.slice(1).filter(a=>a[0]===row[0]);if(found.length!==1||JSON.stringify(sig(found[0]))!==JSON.stringify(sig(row)))throw Error('proposal readback')}return json(res,200,{ok:true,count:rows.length});}const matches=v.map((r,i)=>({r,i})).filter(({r,i})=>i>0&&r[0]===x.date);
   if(matches.length>1)return json(res,409,{error:'duplicate date'});
   const old=matches[0],base=sig(old?.r),next=[x.type,x.title.trim(),x.detail.trim()];
   if(JSON.stringify(base)!==JSON.stringify(x.base))return json(res,409,{error:'session changed'});
   if(JSON.stringify(base)===JSON.stringify(next))return json(res,200,{ok:true});
   const stamp=new Date().toISOString();
   if(old){const n=old.i+1;const r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range:'Planning!B'+n+':D'+n,values:[next]},{range:'Planning!G'+n,values:[[stamp]]}]});if(r.totalUpdatedCells!==4)throw Error('write not confirmed')}
   else{const r=await google(sheet,'/values/'+encodeURIComponent('Planning!A:G')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[[x.date,...next,false,'',stamp]]});if(r.updates?.updatedRows!==1)throw Error('append not confirmed')}
   const check=(await read()).filter((r,i)=>i>0&&r[0]===x.date);if(check.length!==1||JSON.stringify(sig(check[0]))!==JSON.stringify(next))throw Error('planning readback');
   return json(res,200,{ok:true});
  });queues.set(sheet,job);try{return await job}finally{if(queues.get(sheet)===job)queues.delete(sheet)}
 }
}
