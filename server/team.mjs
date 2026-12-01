import {createHmac} from 'node:crypto';
import '../team-core.js';
const {sharedView,filterResponses,filterInteractions}=globalThis.ROAD_TEAM_CORE;
export function configuredTeam(raw,accounts,secret){
 try{const parsed=JSON.parse(raw||'[]');if(!Array.isArray(parsed)||parsed.length<2||parsed.length>8||parsed.some(e=>typeof e!=='string'))return null;
 const members=parsed.map(e=>e.trim().toLowerCase()).sort();if(new Set(members).size!==members.length||!members.every(e=>accounts.has(e)))return null;
 const id=createHmac('sha256',secret).update('road-team-v1:'+JSON.stringify(members)).digest('hex');return {id,members};
 }catch{return null}
}
export function createTeam({cfg,raw,google,latestCarnet,json,accountId,supporterAudience=null,supporterCheers=null}){
 const team=configuredTeam(raw,cfg.accounts,cfg.secret);
 async function read(email){const sheet=cfg.accounts.get(email),range=encodeURIComponent("'Sauvegardes application'!A1:D"),data=await google(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE'),last=latestCarnet(data.values);return last.raw?JSON.parse(last.raw):{}}
 return async function handle(req,res,p){
  if(req.method!=='GET')return json(res,405,{error:'method denied'});
  if(req.headers['x-road-account']!==accountId(p))return json(res,409,{error:'account changed'});
  if(!team||!team.members.includes(p.email))return json(res,200,{configured:false,members:[]});
  const audience=supporterAudience?.id||'';
  const snapshot=await read(p.email),own=sharedView(snapshot,team.id,accountId(p));
  if(!own)return json(res,200,{configured:true,group:team.id,supporterAudience:audience,supporterAccounts:supporterAudience?[...supporterAudience.emails]:[],capacity:team.members.length,participating:false,members:[]});
  const cheers=supporterCheers?await supporterCheers.read(p.email,snapshot):null;
  const results=await Promise.allSettled(team.members.filter(e=>e!==p.email).map(async email=>sharedView(await read(email),team.id,accountId({email}))));
  return json(res,200,{configured:true,group:team.id,supporterAudience:audience,supporterAccounts:supporterAudience?[...supporterAudience.emails]:[],capacity:team.members.length,participating:true,supporterCheers:cheers,members:filterInteractions(filterResponses([own,...results.filter(x=>x.status==='fulfilled'&&x.value).map(x=>x.value)])),unavailable:results.filter(x=>x.status==='rejected').length});
 }
}
