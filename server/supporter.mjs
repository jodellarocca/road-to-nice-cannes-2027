import {createHmac} from 'node:crypto';
import '../team-core.js';
const {cleanTeam,sharedView,performancePosts,challengeProgress}=globalThis.ROAD_TEAM_CORE;
export function configuredSupporters(raw,accounts,secret,team){
 try{
  const a=JSON.parse(raw||'[]');if(!team||!Array.isArray(a)||a.length<1||a.length>20||a.some(e=>typeof e!=='string'))return null;
  const emails=a.map(e=>e.trim().toLowerCase()).sort();
  if(new Set(emails).size!==emails.length||emails.some(e=>!/^[a-z0-9._+-]+@gmail\.com$/.test(e)||accounts.has(e)))return null;
  return {id:createHmac('sha256',secret).update('road-supporters-v1:'+JSON.stringify([team.id,emails])).digest('hex'),emails:new Set(emails)};
 }catch{return null}
}
export function recipientToken(secret,audience,viewer,memberId){return createHmac('sha256',secret).update('road-supporter-recipient-v1:'+JSON.stringify([audience,viewer,memberId])).digest('hex')}
export function roleFor(email,accounts,supporters){if(accounts.has(email))return 'athlete';if(supporters?.emails.has(email))return 'supporter';return null}
export function supporterMember(snapshot,team,audience,id){
 const t=cleanTeam(snapshot?.team);if(!audience||t.supporterGroup!==audience.id)return null;
 const v=sharedView(snapshot,team.id,id);if(!v)return null;
 // No locations, times, free-form posts, reactions, replies, planning, recovery or account identifiers.
 return {id,cheersEnabled:t.supporterCheersEnabled,name:v.name,events:v.events.map(({date,sport,duration})=>({date,sport,duration})),goals:v.goals.map(({date,title,target,done})=>({date,title,target,done})),posts:v.posts.filter(p=>p.kind==='performance').map(({kind,date,sport,minutes,km})=>({kind,date,sport,minutes,km})),challenges:v.challenges.map(({title,start,end,unit,target,sport})=>({title,start,end,unit,target,sport}))};
}
export function supporterDashboard(members,today){
 const valid=members.filter(Boolean);const countBySport=(posts)=>{const stats=new Map();for(const p of posts){const s=stats.get(p.sport)||{sport:p.sport,sessions:0,km:null,minutes:0};s.sessions++;s.minutes+=p.minutes;if(p.km!==null)s.km=Math.round(((s.km??0)+p.km)*100)/100;stats.set(p.sport,s)}return [...stats.values()]};
 return {members:valid.map(m=>{const posts=performancePosts([m],'0001-01-01',today);return {name:m.name,goals:m.goals,events:m.events.filter(e=>e.date>=today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,20),stats:countBySport(posts),recent:posts.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10),challenges:m.challenges.map(c=>({...c,progress:challengeProgress(c,valid,today)}))}})};
}
export function createSupporter({cfg,team,audience,google,latestCarnet,json,accountId,clock=()=>new Date()}){
 return async function handle(req,res,p){
  if(roleFor(p?.email,cfg.accounts,audience)!=='supporter'||!team)return json(res,403,{error:'supporter access denied'});
  if(req.method!=='GET')return json(res,405,{error:'read only'});
  const reads=await Promise.allSettled(team.members.map(async email=>{const sheet=cfg.accounts.get(email),range=encodeURIComponent("'Sauvegardes application'!A1:D"),data=await google(sheet,'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE'),last=latestCarnet(data.values);return supporterMember(last.raw?JSON.parse(last.raw):{},team,audience,accountId({email}))}));
  const members=reads.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value),today=clock().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
  const dashboard=supporterDashboard(members,today);dashboard.members=dashboard.members.map((m,i)=>({...m,...(members[i].cheersEnabled?{target:recipientToken(cfg.secret,audience.id,p.email,members[i].id)}:{})}));return json(res,200,{...dashboard,unavailable:reads.filter(r=>r.status==='rejected').length});
 };
}
