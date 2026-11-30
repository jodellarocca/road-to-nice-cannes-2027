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

const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
function trainingReview(activities,journal,now,loaded=true){
 if(!date(now)||!loaded)return {available:false};
 const valid=(Array.isArray(activities)?activities:[]).filter(a=>a&&a.id&&date(a.date)&&a.date>=shift(now,-14)&&a.date<now);
 const unique=[...new Map(valid.map(a=>[String(a.id),a])).values()];
 const period=(from,to)=>{
  const all=unique.filter(a=>a.date>=from&&a.date<=to),run=all.filter(a=>a.sport==='RUNNING'),known=run.filter(a=>finite(a.seconds)&&Number(a.seconds)>0),minutes=Math.round(known.reduce((n,a)=>n+Number(a.seconds)/60,0)*10)/10;
  const scores=all.map(a=>journal?.rpe?.['activity:'+a.id]).filter((v,i)=>v&&Number.isInteger(v.r)&&v.r>=0&&v.r<=10).map(v=>v.r);
  const fatigue=Object.entries(journal?.days||{}).filter(([d,v])=>d>=from&&d<=to&&['tired','very-tired'].includes(v?.f)).length;
  return {from,to,activities:all.length,runs:run.length,knownRuns:known.length,minutes,longest:known.length?Math.floor(Math.max(...known.map(a=>Number(a.seconds)/60))):null,km:Math.round(run.filter(a=>finite(a.km)&&Number(a.km)>=0).reduce((n,a)=>n+Number(a.km),0)*100)/100,knownDistance:run.filter(a=>finite(a.km)&&Number(a.km)>=0).length,rpeCount:scores.length,meanRpe:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length*10)/10:null,highRpe:scores.filter(n=>n>=8).length,fatigue};
 };
 const recent=period(shift(now,-7),shift(now,-1)),previous=period(shift(now,-14),shift(now,-8));
 const todayFeeling=journal?.days?.[now]?.f||'',todayMuscle=journal?.days?.[now]?.m;
 const caution=['tired','very-tired'].includes(todayFeeling)||todayMuscle>=2||recent.fatigue>=2||recent.highRpe>=2;
 return {available:true,recent,previous,caution,todayFeeling};
}
function generateNext(profile,start,existing,review,confirmed,now){
 const p=cleanProfile(profile);
 if(p.mode==='self')return {error:'Le mode autonome ne génère pas de programme.'};
 if(!p.level||!p.target||!p.days.length||p.weekly===null||p.longest===null||!date(start)||!date(now))return {error:'Complète ton profil et choisis le début de la semaine.'};
 if(!review?.available||!confirmed)return {error:'Vérifie que tes entraînements récents sont bien enregistrés puis confirme la couverture de l’historique.'};
 if(start<shift(now,1)||start>shift(now,7))return {error:'Choisis un début de semaine dans les sept prochains jours pour que le bilan reste pertinent.'};
 const a=review.recent,b=review.previous;
 if(!a.runs||!b.runs||a.knownRuns!==a.runs||b.knownRuns!==b.runs||a.longest===null||b.longest===null)return {error:'Deux semaines avec des durées de course renseignées sont nécessaires. Utilise la semaine de départ ou demande une proposition individuelle.'};
 if(review.todayFeeling==='very-tired')return {error:'Ton dernier ressenti indique une forte fatigue. Prends le temps de récupérer et réévalue ton ressenti avant de générer la suite.'};
 // A lower observed week cannot justify an increase; subjective fatigue can only reduce the recommendation.
 const limit=Math.floor(Math.min(p.weekly,a.minutes,b.minutes)*(review.caution?.75:1));
 const longest=Math.floor(Math.min(p.longest,a.longest,b.longest));
 if(limit<20||longest<10)return {error:'La charge récente ne suffit pas pour proposer automatiquement une nouvelle semaine de course.'};
 const adapted={...p,weekly:limit,longest};
 const result=generate(adapted,start,existing);
 if(result.error)return result;
 return {...result,note:'Semaine de continuité en endurance facile. Plafond de référence : '+limit+' min, issu du plus faible volume déclaré ou observé sur deux semaines complètes'+(review.caution?' avec une réduction liée au ressenti.':'.')+' Aucun objectif de vitesse ni progression automatique. Les autres sports restent à prendre en compte, et aucune séance existante n’est remplacée.',reference:limit};
}

function coachReview({activities=[],planning=[],journal={},profile={},goals=[],now,coverage=false}){
 if(!date(now))return {error:'Date invalide.'};
 const p=cleanProfile(profile),past=shift(now,-14),future=shift(now,7),unique=[...new Map(activities.filter(a=>a&&a.id&&date(a.date)&&a.date>=past&&a.date<now).map(a=>[String(a.id),a])).values()];
 const rows=planning.filter(r=>r&&date(r.date)),counts=new Map();for(const r of rows)counts.set(r.date,(counts.get(r.date)||0)+1);
 const rpe=a=>{const direct=journal?.rpe?.['activity:'+a.id]?.r;return Number.isInteger(direct)&&direct>=0&&direct<=10?direct:null};
 const relevant=unique.filter(a=>a.sport==='RUNNING'&&finite(a.seconds)&&finite(a.km)&&+a.km>=3&&+a.seconds>=1200&&rpe(a)!==null&&rpe(a)>=2&&rpe(a)<=4&&+a.seconds/+a.km>=120&&+a.seconds/+a.km<=1200);
 const distinct=[...new Set(relevant.map(a=>a.date))];
 // Each day contributes equally, not one observation per repeated file.
 const median=xs=>{const sorted=xs.slice().sort((a,b)=>a-b),i=Math.floor(sorted.length/2);return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2};
 const daily=distinct.map(d=>median(relevant.filter(a=>a.date===d).map(a=>+a.seconds/+a.km)));
 const easy=distinct.length>=3?{median:Math.round(median(daily)),low:Math.round(Math.min(...daily)),high:Math.round(Math.max(...daily)),days:distinct.length}:null;
 const pending=rows.filter(r=>r.date>=shift(now,-7)&&r.date<now&&r.type&&r.type!=='Repos'&&!r.done).sort((a,b)=>b.date.localeCompare(a.date)).map(r=>({date:r.date,title:r.title,activity:unique.some(a=>a.date===r.date)}));
 const races=[...rows.filter(r=>r.type==='Course officielle'&&r.date>=now).map(r=>({date:r.date,name:r.title||'Compétition'})),...goals.filter(g=>g&&!g.done&&date(g.date)&&g.date>=now).map(g=>({date:g.date,name:String(g.name||'Objectif')})),...(p.date&&p.date>=now?[{date:p.date,name:p.target||'Objectif du profil'}]:[])].sort((a,b)=>a.date.localeCompare(b.date));
 const nextRace=races[0]||null,review=trainingReview(unique,journal,now,true),todayFeeling=journal?.days?.[now]?.f||'',fatigue=review.caution;
 const reasons=[];let entry=null;
 if(p.mode==='self')reasons.push('Mode autonome : aucune modification proposée.');
 else if(!coverage)reasons.push('Confirme que les activités et les autres sports récents sont renseignés.');
 else if(nextRace&&nextRace.date<=shift(now,14))reasons.push('Objectif proche : pas de modification automatique. Prépare une stratégie individuelle avec ton coach.');
 else if(!fatigue)reasons.push('Aucun signal subjectif suffisant pour proposer un allègement. Ne change pas les allures sur la seule base de ce bilan.');
 else{
  // Do not infer the original load from ambiguous free-form instructions.
  const upcoming=rows.filter(r=>r.date>now&&r.date<=future&&counts.get(r.date)===1&&!r.done&&r.type==='Soutenu').sort((a,b)=>a.date.localeCompare(b.date));
  const candidate=upcoming[0];
  if(candidate){entry={date:candidate.date,type:'Repos',title:'Récupération · séance soutenue reportée sans rattrapage',detail:'Journée sans séance soutenue. Reprends le programme prévu ensuite après réévaluation de tes sensations. Ne reporte pas automatiquement cette charge sur un autre jour.',base:[String(candidate.type),String(candidate.title??''),String(candidate.detail??'')],reason:'Fatigue déclarée ou efforts élevés répétés. Retirer une séance soutenue évite d’ajouter une charge inconnue ; aucun autre entraînement n’est déplacé.'};}
  else reasons.push('Aucune séance soutenue non réalisée à alléger dans les sept prochains jours. Conserve les autres sports et réévalue ton ressenti.');
 }
 return {easy,easyDays:distinct.length,pending,nextRace,review,fatigue,todayFeeling,reasons,entry};
}

function multisportLoad(activities,journal,now){
 if(!date(now))return null;
 const rows=[...new Map(activities.filter(a=>a&&a.id&&date(a.date)&&a.date>=shift(now,-14)&&a.date<now).map(a=>[String(a.id),a])).values()];
 const period=(lo,hi)=>{const a=rows.filter(x=>x.date>=lo&&x.date<=hi),sports=Object.create(null),hard=new Set(),covered=new Set();let minutes=0,knownDuration=0,knownLoad=0,load=0;
 for(const x of a){const sec=finite(x.seconds)&&+x.seconds>0?+x.seconds:null,r=journal?.rpe?.['activity:'+x.id],score=r?.d===x.date&&Number.isInteger(r.r)&&r.r>=0&&r.r<=10?r.r:null,k=typeof x.sport==='string'&&x.sport?x.sport:'OTHER';const v=sports[k]??={count:0,minutes:0,known:0,load:0,loadCount:0};v.count++;if(sec!==null){knownDuration++;minutes+=sec/60;v.known++;v.minutes+=sec/60;if(score!==null){knownLoad++;load+=sec/60*score;v.load+=sec/60*score;v.loadCount++;covered.add(x.date)}}if(score!==null&&score>=7)hard.add(x.date)}
 const days=[...hard].sort(),consecutive=days.some((d,i)=>i>0&&shift(days[i-1],1)===d);
 return {count:a.length,knownDuration,minutes:knownDuration?Math.round(minutes):null,knownLoad,load:knownLoad?Math.round(load):null,loadDays:covered.size,hardDays:days.length,consecutive,sports:Object.entries(sports).map(([sport,v])=>({sport,count:v.count,minutes:v.known?Math.round(v.minutes):null,known:v.known,load:v.loadCount?Math.round(v.load):null,loadCount:v.loadCount})).sort((a,b)=>b.count-a.count)};
 };
 const recent=period(shift(now,-7),shift(now,-1)),previous=period(shift(now,-14),shift(now,-8));
 const comparable=recent.count>0&&previous.count>0&&recent.knownLoad===recent.count&&previous.knownLoad===previous.count&&recent.loadDays>=2&&previous.loadDays>=2;
 return {recent,previous,comparable,delta:comparable?recent.load-previous.load:null};
}
function evidenceReview(input){
 const x=coachReview(input);if(x.error)return x;
 const load=multisportLoad(input.activities||[],input.journal||{},input.now);
 const recovery=input.recoveryEvidence;
 const metrics=Array.isArray(recovery?.metrics)?recovery.metrics.filter(m=>m&&m.comparable===true&&typeof m.name==='string').map(m=>({name:m.name,alert:m.alert===true})):[],alerts=metrics.filter(m=>m.alert).length;
 const evidence={load,metrics,alerts,available:metrics.length,subjective:x.fatigue,consecutive:!!load?.recent.consecutive};
 // A cluster of measured recovery changes plus distinct hard days can support a conservative review, never a load increase.
 if(!x.entry&&!x.fatigue&&alerts>=2&&evidence.consecutive&&input.coverage===true){
 const p=cleanProfile(input.profile),race=x.nextRace,now=input.now;
 if(p.mode!=='self'&&!(race&&race.date<=shift(now,14))){
 const rows=input.planning||[],candidate=rows.filter(r=>r&&date(r.date)&&r.date>now&&r.date<=shift(now,7)&&r.type==='Soutenu'&&!r.done&&rows.filter(a=>a.date===r.date).length===1).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(candidate){x.entry={date:candidate.date,type:'Repos',title:'Récupération · séance soutenue reportée sans rattrapage',detail:'Journée sans séance soutenue. Réévalue tes sensations avant la suite du programme. Ne reporte pas automatiquement cette charge sur un autre jour.',base:[String(candidate.type),String(candidate.title??''),String(candidate.detail??'')],reason:'Au moins deux tendances personnelles défavorables de récupération et deux journées consécutives avec effort déclaré élevé. Proposition prudente, sans diagnostic ni ajout de charge.'};x.reasons=[]}
 }
 }
 return {...x,evidence};
}

root.ROAD_PROFILE={multisportLoad,evidenceReview,coachReview,cleanProfile,generate,trainingReview,generateNext,shift,targets};
})(globalThis);
