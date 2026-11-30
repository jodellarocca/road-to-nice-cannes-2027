(()=>{'use strict';
const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10),num=v=>typeof v!=='boolean'&&v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v));
const sport=s=>['RUNNING','WALKING','CYCLING','STRENGTH_TRAINING'].includes(s)?s:['SWIMMING','LAP_SWIMMING'].includes(s)?'SWIMMING':'OTHER';
const known=(v,min,max)=>num(v)&&Number(v)>=min&&Number(v)<=max;
const median=a=>{const s=a.slice().sort((x,y)=>x-y),i=Math.floor(s.length/2);return s.length?(s.length%2?s[i]:(s[i-1]+s[i])/2):null};
function review(activities,journal,now,days=28,filter='ALL'){
 if(!date(now)||![7,28,84].includes(days)||!['ALL','RUNNING','WALKING','CYCLING','SWIMMING','STRENGTH_TRAINING','OTHER'].includes(filter))throw Error('Période ou sport invalide.');
 const start=shift(now,-2*days),rows=[...new Map((Array.isArray(activities)?activities:[]).filter(a=>a&&a.id&&date(a.date)&&a.date>=start&&a.date<now).map(a=>[String(a.id),a])).values()].filter(a=>filter==='ALL'||sport(a.sport)===filter);
 function period(from,to){
 const r=rows.filter(a=>a.date>=from&&a.date<=to),validTime=r.filter(a=>known(a.seconds,1,604800)),validKm=r.filter(a=>known(a.km,0,5000)),runs=r.filter(a=>a.sport==='RUNNING'&&known(a.seconds,1200,604800)&&known(a.km,3,5000)&&+a.seconds/+a.km>=120&&+a.seconds/+a.km<=1200);
 const easy=runs.filter(a=>{const v=journal?.rpe?.['activity:'+a.id];return v?.d===a.date&&Number.isInteger(v.r)&&v.r>=2&&v.r<=4});
 const daily=[...new Set(easy.map(a=>a.date))].map(d=>median(easy.filter(a=>a.date===d).map(a=>+a.seconds/+a.km)));
 const longest=r.filter(a=>a.sport==='RUNNING'&&known(a.km,0,5000)).reduce((best,a)=>!best||+a.km>+best.km?a:best,null);
 return {from,to,count:r.length,activeDays:new Set(r.map(a=>a.date)).size,minutes:validTime.length?Math.round(validTime.reduce((s,a)=>s+Number(a.seconds),0)/60):null,durationN:validTime.length,km:validKm.length?Math.round(validKm.reduce((s,a)=>s+Number(a.km),0)*100)/100:null,distanceN:validKm.length,longest:longest?{km:+longest.km,date:longest.date}:null,easyDays:daily.length,easyPace:daily.length>=3?Math.round(median(daily)):null};
 }
 const recent=period(shift(now,-days),shift(now,-1)),previous=period(start,shift(now,-days-1));
 const durationComparable=recent.count>0&&previous.count>0&&recent.durationN===recent.count&&previous.durationN===previous.count;
 const distanceComparable=filter!=='ALL'&&recent.count>0&&previous.count>0&&recent.distanceN===recent.count&&previous.distanceN===previous.count;
 const weekly=Array.from({length:days/7},(_,i)=>period(shift(now,-days+i*7),shift(now,-days+i*7+6)));
 return {recent,previous,weekly,durationDelta:durationComparable?recent.minutes-previous.minutes:null,distanceDelta:distanceComparable?Math.round((recent.km-previous.km)*100)/100:null,paceDelta:recent.easyPace!==null&&previous.easyPace!==null?recent.easyPace-previous.easyPace:null}
}
function raceTrend(results,distance,kind){
 if(![5,10,21.0975,42.195].includes(distance)||!['race','test'].includes(kind))return null;
 const rows=[...new Map((Array.isArray(results)?results:[]).filter(a=>a&&a.id&&date(a.date)&&a.km===distance&&a.kind===kind&&known(a.seconds,distance*120,distance*1800)).map(a=>[String(a.id),a])).values()];
 const byDay=new Map();for(const a of rows){const old=byDay.get(a.date);if(!old||+a.seconds<old.seconds)byDay.set(a.date,{date:a.date,seconds:+a.seconds})}
 const points=[...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date));return {points,delta:points.length>=2?points.at(-1).seconds-points[0].seconds:null,best:points.length?Math.min(...points.map(a=>a.seconds)):null}
}
globalThis.ROAD_PROGRESS_REVIEW={review,raceTrend};
if(typeof document==='undefined')return;
const $=i=>document.getElementById(i),priv=window.roadPrivate,el=(tag,t,c)=>{const a=document.createElement(tag);if(t)a.textContent=t;if(c)a.className=c;return a},fmt=n=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2}),today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const pace=n=>Math.floor(n/60)+'′'+String(n%60).padStart(2,'0')+'″/km',time=n=>{const s=Math.round(Math.abs(n));return Math.floor(s/3600)+' h '+String(Math.floor(s%3600/60)).padStart(2,'0')+' min '+String(s%60).padStart(2,'0')+' s'},sign=n=>n>0?'+':n<0?'−':'';
let rows=[],loaded=false;
function read(key,fallback){try{return JSON.parse(priv?.getItem(key)||'null')??fallback}catch{return fallback}}
function tile(parent,label,value,detail){const c=el('div','','u-tile');c.append(el('small',label),el('strong',value));if(detail)c.append(el('small',detail));parent.append(c)}
function render(){const box=$('progressReviewResult'),race=$('progressRaceTrend');box.replaceChildren();race.replaceChildren();
 if(!priv?.ready){box.append(el('p','Connecte ton compte pour consulter ton historique individuel.','muted'));race.append(el('p','Résultats personnels non disponibles.','muted'));return}
 if(!loaded)box.append(el('p','Historique non chargé ou indisponible.','muted'));
 else{const filter=$('progressReviewSport').value,x=review(rows,read('road-coach-journal-v1',{}),today(),Number($('progressReviewDays').value),filter),g=el('div','','u-grid');
 for(const [label,p]of [['Période récente',x.recent],['Période précédente',x.previous]]){const c=el('div','','u-card');c.append(el('strong',label),el('small',p.from+' — '+p.to,'muted'),el('p',p.count+' activité(s) · '+p.activeDays+' jour(s) actifs'),el('p',p.minutes===null?'Durée non renseignée':p.minutes+' min · '+p.durationN+'/'+p.count+' durées disponibles'));if(filter!=='ALL')c.append(el('p',p.km===null?'Distance non renseignée':fmt(p.km)+' km · '+p.distanceN+'/'+p.count+' distances disponibles'));if(p.longest)c.append(el('p','Plus longue course : '+fmt(p.longest.km)+' km'));g.append(c)}box.append(g);
 const comparison=el('div','','u-grid');tile(comparison,'Écart de durée enregistrée',x.durationDelta===null?'Non comparable':sign(x.durationDelta)+fmt(Math.abs(x.durationDelta))+' min','Mesures disponibles sur les deux périodes');if(filter!=='ALL')tile(comparison,'Écart de distance',x.distanceDelta===null?'Non comparable':sign(x.distanceDelta)+fmt(Math.abs(x.distanceDelta))+' km','Pas d’objectif de progression automatique');box.append(comparison);
 box.append(el('h4','Activités enregistrées par bloc de 7 jours'));
 const max=Math.max(1,...x.weekly.map(w=>w.count));for(const w of x.weekly){const c=el('div','','coach-upcoming'),p=el('progress','','team-challenge-progress');p.max=max;p.value=w.count;p.setAttribute('aria-label',w.from+' : '+w.count+' activités enregistrées');c.append(el('small',w.from+' — '+w.to),el('strong',w.count+' activité(s) · '+(w.minutes===null?'durée inconnue':w.minutes+' min renseignées')),p);box.append(c)}
 if(filter==='ALL'||filter==='RUNNING'){box.append(el('h4','Endurance à effort déclaré comparable'));const a=x.recent,b=x.previous,grid=el('div','','u-grid');tile(grid,'Allure facile récente',a.easyPace===null?'À construire':pace(a.easyPace),a.easyDays+' jours avec RPE 2–4');tile(grid,'Allure facile précédente',b.easyPace===null?'À construire':pace(b.easyPace),b.easyDays+' jours avec RPE 2–4');box.append(grid,el('p',x.paceDelta===null?'Au moins trois jours distincts de course facile documentée par période sont nécessaires.':'Écart observé : '+sign(x.paceDelta)+Math.abs(x.paceDelta)+' s/km. Une différence d’allure n’est pas à elle seule une amélioration ou une régression.','muted'))}
 box.append(el('p','Les périodes excluent aujourd’hui. Les chiffres portent uniquement sur les activités enregistrées ; une absence d’import ne prouve pas une absence d’entraînement. Les durées peuvent différer selon la source (temps actif ou écoulé). Terrain, météo, pauses et état de forme influencent les comparaisons.','muted'))}
 const r=raceTrend(read('road-performance-v1',[]),Number($('progressRaceDistance').value),$('progressRaceKind').value);if(!r?.points.length){race.append(el('p','Aucun résultat déclaré de ce type et de cette distance. Ajoute un chrono dans Potentiel de course.','muted'));return}const g=el('div','','u-grid');tile(g,'Meilleur chrono déclaré',time(r.best),r.points.length+' jour(s) distinct(s)');tile(g,'Écart premier / dernier',r.delta===null?'À confirmer':sign(r.delta)+time(r.delta),'Même distance et même type de résultat');race.append(g);for(const p of r.points.slice(-12).reverse())race.append(el('p',p.date+' · '+time(p.seconds),'completed-row'));race.append(el('p','Meilleur résultat par date. Les tests maximaux et les compétitions restent séparés ; ce bilan ne prédit pas un chrono futur.','muted'));
}
for(const id of ['progressReviewDays','progressReviewSport','progressRaceDistance','progressRaceKind'])$(id).onchange=render;
document.addEventListener('road:activities',e=>{rows=Array.isArray(e.detail)?e.detail:[];loaded=true;render()});
for(const event of ['road:history-clear','road:history-error'])document.addEventListener(event,()=>{rows=[];loaded=false;render()});
let account=priv?.account||'';document.addEventListener('road:private-state',()=>{const current=priv?.account||'';if(!priv?.ready||account!==current){rows=[];loaded=false;account=current}render()});for(const event of ['road:coach-journal','road:performance-results'])document.addEventListener(event,render);render();
})();