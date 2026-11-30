import {randomUUID} from 'node:crypto';
const title='Suggestions application',header=['ID suggestion','Auteur (identifiant privé)','Créé UTC','Catégorie','Titre','Message','Statut','Modifié UTC'];
const kinds=['Fonctionnalité','Information manquante','Problème','Autre'];
const statuses=['Reçue','À étudier','Prévue','Réalisée','Non retenue'];
export function validIdea(x){return !!x&&kinds.includes(x.category)&&typeof x.title==='string'&&x.title.trim().length>0&&x.title.length<=120&&typeof x.message==='string'&&x.message.trim().length>0&&x.message.length<=2000}
export function ideaView(rows,who,admin){return rows.slice(1).filter(r=>r[0]&&(admin||r[1]===who)).map(r=>({id:r[0],created:r[2],category:r[3],title:r[4],message:r[5],status:r[6],updated:r[7],...(admin?{author:r[1]}:{})})).reverse().slice(0,100)}
export function createIdeas({cfg,raw,google,json,body,accountId}){
 const admin=typeof raw==='string'?raw.trim().toLowerCase():'',sheet=cfg.accounts.get(admin);let queue=Promise.resolve();
 async function read(create=false){
  const m=await google(sheet,'?fields=sheets(properties(sheetId,title))');
  if(!m.sheets?.some(s=>s.properties?.title===title)){if(!create)return [header];const used=new Set((m.sheets||[]).map(s=>s.properties?.sheetId));let id=20271114;while(used.has(id))id++;await google(sheet,':batchUpdate',{requests:[{addSheet:{properties:{sheetId:id,title,hidden:true,gridProperties:{rowCount:1000,columnCount:8,frozenRowCount:1}}}},{updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:header.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}]})}
  const v=(await google(sheet,'/values/'+encodeURIComponent("'Suggestions application'!A1:H")+'?valueRenderOption=UNFORMATTED_VALUE')).values;
  if(JSON.stringify(v?.[0])!==JSON.stringify(header))throw Error('suggestions schema');return v;
 }
 return async function(req,res,p){
  if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});
  if(!sheet)return json(res,200,{configured:false,admin:false,items:[]});
  const isAdmin=p.email===admin,who=accountId(p);
  if(req.method==='GET'){await queue.catch(()=>{});return json(res,200,{configured:true,admin:isAdmin,items:ideaView(await read(),who,isAdmin)})}
  if(req.method!=='POST'||req.headers.origin!==cfg.origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'write denied'});
  const x=await body(req);
  if(x.action==='status'){if(!isAdmin)return json(res,403,{error:'admin only'});if(typeof x.id!=='string'||!statuses.includes(x.status))return json(res,400,{error:'invalid status'})}
  else if(x.action!=='submit'||!validIdea(x)||typeof x.id!=='string'||!/^[-a-f0-9]{36}$/.test(x.id))return json(res,400,{error:'invalid suggestion'});
  const job=queue.catch(()=>{}).then(async()=>{
   const v=await read(true),stamp=new Date().toISOString();
   if(x.action==='status'){const i=v.findIndex((r,i)=>i>0&&r[0]===x.id);if(i<1)return json(res,404,{error:'not found'});const n=i+1,r=await google(sheet,'/values:batchUpdate',{valueInputOption:'RAW',data:[{range:"'Suggestions application'!G"+n+":H"+n,values:[[x.status,stamp]]}]});if(r.totalUpdatedCells!==2)throw Error('status write');}
   else{const existing=v.find((r,i)=>i>0&&r[0]===x.id);if(existing){if(existing[1]!==who)return json(res,409,{error:'id conflict'});return json(res,200,{ok:true})}
    if(v.filter(r=>r[1]===who&&String(r[2]).slice(0,10)===stamp.slice(0,10)).length>=10)return json(res,429,{error:'daily limit'});
    const r=await google(sheet,'/values/'+encodeURIComponent("'Suggestions application'!A:H")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[[x.id,who,stamp,x.category,x.title.trim(),x.message.trim(),'Reçue',stamp]]});if(r.updates?.updatedRows!==1)throw Error('suggestion write');
   }
   const actual=(await read()).find(r=>r[0]===x.id);if(!actual||(x.action==='status'?actual[6]!==x.status:actual[1]!==who))throw Error('suggestion readback');
   return json(res,200,{ok:true});
  });queue=job;await job;
 }
}
