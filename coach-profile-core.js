(function(root){'use strict';
const modes=['coach','mixed','self'],levels=['start','regular','experienced'],targets=['Forme générale','5 km','10 km','Semi-marathon','Marathon','Autre'];
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const shift=(d,n)=>{const a=new Date(d+'T12:00:00Z');a.setUTCDate(a.getUTCDate()+n);return a.toISOString().slice(0,10)};
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max?v:null;
function cleanProfile(x){return {mode:modes.includes(x?.mode)?x.mode:'mixed',level:levels.includes(x?.level)?x.level:'',target:targets.includes(x?.target)?x.target:'',date:date(x?.date)?x.date:'',chrono:str(x?.chrono,30),days:[...new Set((Array.isArray(x?.days)?x.days:[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort(),weekly:integer(x?.weekly,0,1200),longest:integer(x?.longest,0,360),other:str(x?.other,240),otherDays:[...new Set((Array.isArray(x?.otherDays)?x.otherDays:[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort(),equipment:str(x?.equipment,120),records:str(x?.records,180)}}
function generate(profile,start,existing=[]){
 const p=cleanProfile(profile);if(p.mode==='self')return {error:'Le mode autonome ne génère pas de programme.'};if(!p.level||!p.target||!p.days.length||p.weekly===null||p.longest===null||!date(start))return {error:'Renseigne ton niveau, ton objectif, tes jours disponibles et tes volumes habituels.'};
 if(p.date&&p.date<start)return {error:'La date de ton objectif est passée. Actualise ton profil.'};
 if(p.date&&p.date<=shift(start,13))return {error:'Compétition proche : ce générateur de reprise ne prépare pas une semaine de course. Demande une stratégie personnalisée.'};
 const occupied=new Map(existing.map(r=>[r.date,r])),days=Array.from({length:7},(_,i)=>shift(start,i));
 const blocked=new Set(p.otherDays);
 // Do not infer the load of an existing plan or cross-training.
 const hardExisting=existing.some(r=>days.includes(r.date)&&!/repos|rest/i.test(String(r.type)));
 if(hardExisting)return {error:'Une séance sportive existe déjà sur cette semaine. Pour éviter d’ajouter une charge inconnue, conserve ton planning ou modifie-le manuellement.'};
 const available=days.filter(d=>{const w=new Date(d+'T12:00:00Z').getUTCDay();return p.days.includes(w)&&!blocked.has(w)&&!occupied.has(d)});
 const chosen=[];const maxSessions=p.weekly<45||p.longest<20?2:3;
 for(const d of available){if(chosen.length>=maxSessions)break;if(chosen.every(a=>Math.abs(Date.parse(d)-Date.parse(a))>=172800000))chosen.push(d)}
 if(!chosen.length)return {error:'Aucun créneau libre compatible avec les activités et le repos prévus.'};
 const beginner=p.level==='start'||p.weekly<45||p.longest<20;
 let count=chosen.length,minutes;
 if(beginner&&p.weekly===0&&p.longest===0){count=Math.min(count,2);minutes=15;}
 else{const budget=Math.floor(p.weekly*0.85);while(count>0&&Math.floor(budget/count)<10)count--;if(!count)return {error:'Volume récent très faible : mieux vaut définir une reprise personnalisée.'};minutes=Math.min(beginner?20:45,p.longest,Math.floor(budget/count));if(minutes<10)return {error:'Durée récente trop faible pour cette proposition.'}}
 const running=new Set(chosen.slice(0,count));
 const sessions=days.filter(d=>!occupied.has(d)&&!blocked.has(new Date(d+'T12:00:00Z').getUTCDay())).map(d=>running.has(d)?{date:d,type:'Endurance',title:beginner?'Marche-course facile · '+minutes+' min':'Endurance facile · '+minutes+' min',detail:beginner?'Durée totale '+minutes+' min, dont 5 min de marche au départ et 5 min à la fin. Alterne marche et course très facile selon ton aisance ; ne cherche pas la vitesse.':'Durée totale '+minutes+' min, échauffement et retour au calme inclus. Allure conversationnelle, sans fractionné ni objectif de vitesse.',base:null}:{date:d,type:'Repos',title:'Repos',detail:'Journée sans séance de course proposée. Activités habituelles légères selon tes habitudes.',base:null});
 return {sessions,minutes:minutes*count,count,note:'Semaine de démarrage prudente, pas un plan complet de compétition. Les sports déjà pratiqués et les journées existantes ne sont pas modifiés. Les performances Garmin et le ressenti devront être examinés avant toute progression.'};
}
root.ROAD_PROFILE={cleanProfile,generate,shift,targets};
})(globalThis);
