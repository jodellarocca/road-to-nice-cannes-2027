(function(root){
'use strict';
const text=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const sports=['Course à pied','Natation','Vélo','Renforcement','Marche','Football','Trail','Autre'];
function cleanTeam(x){
 const z={enabled:x?.enabled===true,group:typeof x?.group==='string'&&/^[a-f0-9]{64}$/.test(x.group)?x.group:'',name:text(x?.name,45),events:[],goals:[]};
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
 return z;
}
function sharedView(snapshot,group,id){const t=cleanTeam(snapshot?.team);if(!t.enabled||t.group!==group||!t.name)return null;return {id,name:t.name,events:t.events,goals:t.goals};}
root.ROAD_TEAM_CORE={cleanTeam,sharedView,sports,date};
})(globalThis);
