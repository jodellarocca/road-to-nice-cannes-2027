(function(root){
'use strict';
const text=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const reactionTypes=['bravo','force','ensemble'];
const sports=['Course à pied','Natation','Vélo','Renforcement','Marche','Football','Trail','Autre'];
function cleanTeam(x){
 const z={enabled:x?.enabled===true,supporterCheersEnabled:x?.supporterCheersEnabled===true,supporterGroup:typeof x?.supporterGroup==='string'&&/^[a-f0-9]{64}$/.test(x.supporterGroup)?x.supporterGroup:'',group:typeof x?.group==='string'&&/^[a-f0-9]{64}$/.test(x.group)?x.group:'',name:text(x?.name,45),events:[],goals:[],responses:[],posts:[],challenges:[],reactions:[],comments:[]};
 const seen=new Set();
 for(const a of Array.isArray(x?.events)?x.events.slice(0,60):[]){
  if(!a||typeof a.id!=='string'||!/^[-a-zA-Z0-9]{1,70}$/.test(a.id)||seen.has(a.id)||!date(a.date)||!sports.includes(a.sport)||!text(a.title,90))continue;
  seen.add(a.id);z.events.push({id:a.id,date:a.date,time:typeof a.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)?a.time:'',sport:a.sport,title:text(a.title,90),duration:Number.isInteger(a.duration)&&a.duration>=1&&a.duration<=720?a.duration:null,place:text(a.place,100)});
 }
 seen.clear();
 for(const a of Array.isArray(x?.goals)?x.goals.slice(0,25):[]){
  if(!a||typeof a.id!=='string'||!/^[-a-zA-Z0-9]{1,70}$/.test(a.id)||seen.has(a.id)||!date(a.date)||!text(a.title,90))continue;
  seen.add(a.id);z.goals.push({id:a.id,date:a.date,title:text(a.title,90),target:text(a.target,80),done:a.done===true});
 }
 const keys=new Set();for(const a of Array.isArray(x?.responses)?x.responses.slice(0,120):[]){if(!a||typeof a.owner!=='string'||!/^[a-f0-9]{64}$/.test(a.owner)||typeof a.event!=='string'||!/^[-a-zA-Z0-9]{1,70}$/.test(a.event)||!['yes','maybe','no'].includes(a.status)||typeof a.signature!=='string'||a.signature.length>500)continue;const k=a.owner+':'+a.event;if(keys.has(k))continue;keys.add(k);z.responses.push({owner:a.owner,event:a.event,status:a.status,signature:a.signature})}
 seen.clear();for(const a of Array.isArray(x?.posts)?x.posts.slice(0,40):[]){if(!a||!idOk(a.id)||seen.has(a.id)||!date(a.date)||!['message','performance'].includes(a.kind)||!text(a.message,400)&&a.kind==='message')continue;const base={id:a.id,kind:a.kind,date:a.date,message:text(a.message,400)};if(a.kind==='performance'){if(!sports.includes(a.sport)||!number(a.minutes,1,10080)||!Number.isInteger(a.minutes)||!(a.km===null||number(a.km,0,5000)))continue;Object.assign(base,{sport:a.sport,minutes:a.minutes,km:a.km})}seen.add(a.id);z.posts.push(base)}
 seen.clear();for(const a of Array.isArray(x?.challenges)?x.challenges.slice(0,8):[]){if(!a||!idOk(a.id)||seen.has(a.id)||!text(a.title,90)||!date(a.start)||!date(a.end)||a.end<a.start||Date.parse(a.end)-Date.parse(a.start)>366*86400000||!['km','sessions'].includes(a.unit)||!number(a.target,1,a.unit==='km'?10000:1000)||a.unit==='sessions'&&!Number.isInteger(a.target)||!['Tous les sports',...sports].includes(a.sport))continue;seen.add(a.id);z.challenges.push({id:a.id,title:text(a.title,90),start:a.start,end:a.end,unit:a.unit,target:a.target,sport:a.sport})}
 const targetOk=a=>a&&typeof a.owner==='string'&&/^[a-f0-9]{64}$/.test(a.owner)&&idOk(a.post);
 const reactionKeys=new Set();for(const a of Array.isArray(x?.reactions)?x.reactions.slice(0,80):[]){if(!targetOk(a)||!reactionTypes.includes(a.kind))continue;const k=a.owner+':'+a.post;if(reactionKeys.has(k))continue;reactionKeys.add(k);z.reactions.push({owner:a.owner,post:a.post,kind:a.kind})}
 seen.clear();for(const a of Array.isArray(x?.comments)?x.comments.slice(0,60):[]){if(!targetOk(a)||!idOk(a.id)||seen.has(a.id)||!date(a.date)||!text(a.message,280))continue;seen.add(a.id);z.comments.push({id:a.id,owner:a.owner,post:a.post,date:a.date,message:text(a.message,280)})}
 return z;
}
const eventSignature=e=>JSON.stringify([e.date,e.time,e.sport,e.title,e.duration,e.place]);
function filterResponses(members){const visible=new Map(members.flatMap(m=>m.events.map(e=>[m.id+':'+e.id,eventSignature(e)])));return members.map(m=>({...m,responses:(m.responses||[]).filter(r=>visible.get(r.owner+':'+r.event)===r.signature)}))}

const idOk=v=>typeof v==='string'&&/^[-a-zA-Z0-9]{1,70}$/.test(v);
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
function performancePosts(members,start,end,sport='Tous les sports'){
 const seen=new Set(),out=[];
 for(const m of members)for(const p of m.posts||[]){if(p.kind!=='performance'||p.date<start||p.date>end||(sport!=='Tous les sports'&&p.sport!==sport))continue;const k=JSON.stringify([m.id,p.date,p.sport,p.km,p.minutes]);if(seen.has(k))continue;seen.add(k);out.push(p)}
 return out;
}
function challengeProgress(challenge,members,today){const p=performancePosts(members,challenge.start,challenge.end<today?challenge.end:today,challenge.sport);const value=challenge.unit==='km'?Math.round(p.reduce((a,b)=>a+(b.km||0),0)*100)/100:p.length;return {value,count:p.length,percent:Math.min(100,Math.round(100*value/challenge.target))}}
function teamReminderEvents(members,account,today,until){const me=members.find(m=>m.id===account);if(!me)return [];return members.flatMap(m=>m.events.map(e=>({...e,owner:m.id,organizer:m.name}))).filter(e=>e.date>=today&&e.date<=until&&e.owner!==account).map(e=>({...e,response:me.responses?.find(r=>r.owner===e.owner&&r.event===e.id&&r.signature===eventSignature(e))?.status||''})).filter(e=>e.response!=='no')}
function filterInteractions(members){const visible=new Set(members.flatMap(m=>(m.posts||[]).map(p=>m.id+':'+p.id)));return members.map(m=>({...m,reactions:(m.reactions||[]).filter(r=>visible.has(r.owner+':'+r.post)&&r.owner!==m.id),comments:(m.comments||[]).filter(r=>visible.has(r.owner+':'+r.post))}))}
function sharedView(snapshot,group,id){const t=cleanTeam(snapshot?.team);if(!t.enabled||t.group!==group||!t.name)return null;return {id,name:t.name,events:t.events,goals:t.goals,responses:t.responses,posts:t.posts,challenges:t.challenges,reactions:t.reactions,comments:t.comments};}
root.ROAD_TEAM_CORE={cleanTeam,sharedView,filterResponses,filterInteractions,reactionTypes,eventSignature,performancePosts,challengeProgress,teamReminderEvents,sports,date};
})(globalThis);
