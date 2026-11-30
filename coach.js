(()=>{'use strict';
const numeric=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x));
const dateKey=d=>d.toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const shift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const median=a=>{const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i-1]+b[i])/2};
function compute(activities,recovery,planning,today){
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 const acts=Array.from(new Map(activities.filter(r=>r.id&&validDay(r.date)).map(r=>[String(r.id),r])).values());
 const days=Array.from(new Map(recovery.filter(r=>validDay(r[0])).map(r=>[r[0],r])).values());
 const thisStart=shift(today,-7),prevStart=shift(today,-14),last=shift(today,-1);
 const week=(start,end)=>{const all=acts.filter(r=>r.date>=start&&r.date<=end),runs=all.filter(r=>r.sport==='RUNNING'&&numeric(r.km)&&+r.km>0),dur=all.filter(r=>numeric(r.seconds)&&+r.seconds>0);return {count:all.length,runs:runs.length,km:runs.reduce((v,r)=>v+Number(r.km),0),minutes:dur.reduce((v,r)=>v+Number(r.seconds)/60,0),durCount:dur.length}};
 const current=week(thisStart,last),previous=week(prevStart,shift(thisStart,-1));
 const plan=planning.filter(r=>r.date>=thisStart&&r.date<=last&&String(r.type).toLowerCase()!=='repos');
 const upcoming=planning.filter(r=>r.date>=today&&!r.done&&String(r.type).toLowerCase()!=='repos').sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3);
 const signals=[{index:4,name:'Score sommeil',unit:'/100',precision:0},{index:5,name:'VFC nocturne',unit:'ms',precision:0},{index:2,name:'FC au repos',unit:'bpm',precision:0}].map(m=>{
  const series=(start,end)=>days.filter(r=>r[0]>=start&&r[0]<=end&&r[15]!=='Journée en cours'&&numeric(r[m.index])).map(r=>+r[m.index]);
  const recent=series(thisStart,last),prior=series(prevStart,shift(thisStart,-1));
  return {...m,n:recent.length,priorN:prior.length,recent:recent.length?median(recent):null,prior:prior.length?median(prior):null,delta:recent.length>=5&&prior.length>=5?median(recent)-median(prior):null};
 });
 return {thisStart,prevStart,last,current,previous,completed:plan.filter(r=>r.done).length,planned:plan.length,upcoming,signals};
}

// Conservative coaching heuristics, not a medical or Garmin readiness score.
function dailyAdvice(activities,recovery,planning,today,feeling='',loaded={activities:true,recovery:true,planning:true}){
 const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 const recentStart=shift(today,-3),last=shift(today,-1),baselineStart=shift(today,-28),baselineEnd=shift(today,-4);
 const rows=Array.from(new Map(recovery.filter(r=>validDate(r[0])&&r[0]<=last&&r[15]!=='Journée en cours').map(r=>[r[0],r])).values());
 const defs=[{i:4,name:'Sommeil',unit:'/100',min:0,max:100,threshold:b=>10,adverse:(v,b)=>b-v},{i:5,name:'VFC nocturne',unit:'ms',min:1,max:300,threshold:b=>Math.max(5,b*.15),adverse:(v,b)=>b-v},{i:2,name:'FC au repos',unit:'bpm',min:20,max:150,threshold:b=>Math.max(5,b*.1),adverse:(v,b)=>v-b}];
 const metrics=defs.map(m=>{
  const read=(lo,hi)=>rows.filter(r=>r[0]>=lo&&r[0]<=hi&&numeric(r[m.i])&&typeof r[m.i]!=='boolean'&&+r[m.i]>=m.min&&+r[m.i]<=m.max);
  const recent=read(recentStart,last),base=read(baselineStart,baselineEnd);
  const newest=recent.map(r=>r[0]).sort().at(-1)||null;
  const value=recent.length?median(recent.map(r=>+r[m.i])):null,reference=base.length?median(base.map(r=>+r[m.i])):null;
  const comparable=loaded.recovery&&recent.length>=2&&base.length>=10&&newest>=shift(today,-2);
  return {name:m.name,unit:m.unit,value,reference,n:recent.length,baseN:base.length,comparable,delta:comparable?value-reference:null,alert:comparable&&m.adverse(value,reference)>=m.threshold(reference)};
 });
 const measured=metrics.filter(m=>m.comparable).length,alerts=metrics.filter(m=>m.alert).length;
 const sessions=planning.filter(r=>r.date===today),session=sessions.find(r=>!r.done&&!/repos|rest/i.test(String(r.type)))||sessions[0]||null;
 const rest=!!session&&/repos|rest/i.test(String(session.type));
 const completed=!!sessions.length&&sessions.every(r=>r.done||/repos|rest/i.test(String(r.type)))&&!rest;
 const active=loaded.activities?Array.from(new Map(activities.filter(r=>r.id&&validDate(r.date)&&r.date>=recentStart&&r.date<=today).map(r=>[String(r.id),r])).values()):[];
 const durations=active.filter(r=>numeric(r.seconds)&&+r.seconds>0);
 const minutes=durations.reduce((a,r)=>a+Number(r.seconds)/60,0);
 let level='unknown',title='Référence personnelle en construction',message='Pas assez de mesures comparables pour évaluer la récupération. Respecte le programme prévu, sans chercher à accélérer ou à ajouter du volume sur la seule base de ce tableau.';
 if(feeling==='very-tired'||alerts>=2||(feeling==='tired'&&alerts>=1)){level='review';title='Allègement à envisager';message='Plusieurs signaux défavorables ou une forte fatigue ressentie. Envisage une séance plus courte et facile, ou du repos à la place du travail intense. Ne rattrape pas le volume manqué.';}
 else if(feeling==='tired'||alerts===1){level='caution';title='Prudence sur l’intensité';message='Un signal de fatigue est présent. Garde une intensité facile, observe ton ressenti à l’échauffement et envisage de réduire la séance si nécessaire.';}
 else if(measured>=2){level='stable';title='Repères de récupération stables';message='Les indicateurs disponibles ne montrent pas d’écart défavorable important. Tu peux conserver la séance prévue, sans augmenter sa charge uniquement à cause de ces mesures.';}
 if(rest){message='Journée de repos prévue : conserve-la. '+(level==='review'?'La récupération est prioritaire.':'Il n’est pas nécessaire d’ajouter une séance.');}
 else if(completed){message='Séance déjà validée : ne rajoute pas de volume pour compenser. '+(level==='review'?'Privilégie la récupération.':'Prépare la prochaine séance.');}
 else if(!loaded.planning||!session){message+=' Aucune séance du jour confirmée dans le planning chargé.';}
 return {level,title,message,metrics,measured,alerts,session,rest,completed,activeCount:active.length,durationCount:durations.length,minutes,baselineStart,baselineEnd,recentStart,last,feeling};
}
if(typeof document==='undefined'){globalThis.ROAD_COACH_COMPUTE=compute;globalThis.ROAD_DAILY_ADVICE=dailyAdvice;return;}
const $=i=>document.getElementById(i),fmt=(x,n=1)=>Number(x).toLocaleString('fr-FR',{maximumFractionDigits:n}),day=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'}),el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
let acts=[],rec=[],plan=[],okA=false,okR=false,okP=false,feeling='',feelingDay='';
function renderDaily(){
 const box=$('coachDaily'),home=$('coachDailyHome'),now=dateKey(new Date());
 if(feelingDay!==now){feeling='';feelingDay=now;}
 box.replaceChildren();home.replaceChildren();
 const summary=el('div','','daily-advice-summary');
 if(!okA&&!okR&&!okP){summary.append(el('p','Connectez Google pour afficher votre avis du jour.','muted'));home.append(summary);box.append(summary.cloneNode(true));return;}
 const d=dailyAdvice(acts,rec,plan,now,feeling,{activities:okA,recovery:okR,planning:okP});
 function headline(){const h=el('div','','daily-advice-head '+d.level);h.append(el('small','AVIS DU '+day(now).toUpperCase()),el('h3',d.title),el('p',d.message));return h;}
 home.append(headline());const jump=el('button','Voir mes repères et renseigner mon ressenti ›','textbtn');jump.type='button';jump.onclick=()=>{$('coachDaily').closest('.u-section')?.removeAttribute('hidden');const btn=document.querySelector('[data-go="univers"][data-section="uCoach"]');if(btn)btn.click();else location.hash='univers';};home.append(jump);
 box.append(headline());
 const todayBox=el('div','','daily-advice-plan');todayBox.append(el('small','SÉANCE DU JOUR'));todayBox.append(el('strong',d.session?(d.session.title||d.session.type)+(d.completed?' · validée':''):'Non renseignée'));if(d.session?.detail)todayBox.append(el('p',d.session.detail));box.append(todayBox);
 const f=el('div','','daily-feeling');f.append(el('h3','Comment te sens-tu aujourd’hui ?'),el('p','Ton ressenti complète les mesures. Ce choix reste temporaire, sur cette page, et ne modifie pas le planning.','muted'));const buttons=el('div','','daily-feeling-buttons');for(const [v,label]of [['good','En forme'],['normal','Normal'],['tired','Fatigué'],['very-tired','Très fatigué']]){const b=el('button',label);b.type='button';b.setAttribute('aria-pressed',String(feeling===v));b.onclick=()=>{feeling=feeling===v?'':v;feelingDay=now;renderDaily()};buttons.append(b)}f.append(buttons);box.append(f);
 const signals=el('div','','daily-advice-signals');signals.append(el('h3','Pourquoi cet avis ?'),el('p',d.measured+'/3 indicateurs comparables · 3 derniers jours terminés vs les 25 jours précédents.','muted'));
 for(const m of d.metrics){const x=el('div','','daily-signal');const left=el('div');left.append(el('strong',m.name),el('small',m.comparable?'Référence '+fmt(m.reference,1)+' '+m.unit+' · '+m.baseN+' jours':m.n+'/3 récents · '+m.baseN+'/25 de référence'));const right=el('div','','daily-signal-value');right.append(el('strong',okR&&m.value!==null?fmt(m.value,1)+' '+m.unit:'—'),el('small',m.comparable?(m.alert?'Écart défavorable':'Pas d’écart important'):'Référence insuffisante',m.alert?'signal-alert':'muted'));x.append(left,right);signals.append(x)}box.append(signals);
 box.append(el('p',okA?'Activités enregistrées depuis '+day(d.recentStart)+' : '+d.activeCount+(d.durationCount?' · '+Math.round(d.minutes)+' min cumulées (durées connues)':' · durée indisponible')+'. Les imports incomplets ne permettent pas de conclure sur toute la charge.':'Historique sportif indisponible.','muted'));
 const details=el('details');details.append(el('summary','Comment est calculé cet avis ?'),el('p','Médianes des 3 derniers jours terminés comparées aux 25 jours précédents. Il faut au moins 2 mesures récentes, dont une datant d’au plus 2 jours, et 10 mesures de référence par indicateur. Les seuils de vigilance sont des repères prudents choisis pour cette application : sommeil −10 points, VFC −15 % et au moins 5 ms, FC repos +10 % et au moins 5 bpm. Ils ne constituent pas une norme médicale, ni le score Garmin. Une mesure favorable n’autorise pas à augmenter la charge. Aucun changement de programme n’est appliqué automatiquement.','muted'));box.append(details);
}

function render(){
 renderDaily();
 const box=$('coachLive');box.replaceChildren();if(!okA&&!okR&&!okP){$('coachLiveStatus').textContent='Connectez Google pour afficher le suivi personnalisé.';return;}
 const now=dateKey(new Date()),d=compute(acts,rec,plan,now),{current:c,previous:p}=d;
 $('coachLiveStatus').textContent='7 jours terminés : '+day(d.thisStart)+' – '+day(d.last)+' · comparaison avec les 7 jours précédents.';
 const grid=el('div','','coach-live-grid');
 function tile(title,value,sub){const t=el('div','','u-tile');t.append(el('small',title),el('strong',value),el('small',sub));grid.append(t)}
 tile('Course à pied',okA&&c.runs?fmt(c.km,2)+' km':'—',okA?(c.runs?c.runs+' sortie(s) enregistrée(s)':'Aucune sortie importée'):'Historique indisponible');
 tile('Semaine précédente',okA&&p.runs?fmt(p.km,2)+' km':'—',okA&&p.runs?p.runs+' sortie(s) enregistrée(s)':'Pas de sortie de référence');
 tile('Temps multisport',okA&&c.durCount?Math.floor(c.minutes/60)+' h '+Math.round(c.minutes%60)+' min':'—',okA?c.durCount+'/'+c.count+' activité(s) avec durée':'Historique indisponible');
 tile('Séances validées',okP&&d.planned?d.completed+'/'+d.planned:'—','Hors repos · validation dans le planning');
 box.append(grid);
 if(okA&&c.runs>=3&&p.runs>=3)box.append(el('p','Écart de volume enregistré : '+(c.km-p.km>=0?'+':'')+fmt(c.km-p.km,2)+' km. À interpréter selon le programme et la couverture des imports.','coach-live-note'));
 else box.append(el('p','Historique de course encore insuffisant pour interpréter une tendance de charge entre ces deux semaines.','coach-live-note'));
 const recover=el('section','','coach-live-section');recover.append(el('h3','Récupération · repères personnels'));
 for(const s of d.signals){const line=el('div','','coach-upcoming');line.append(el('strong',s.name+' : '+(okR&&s.recent!==null?fmt(s.recent,s.precision)+' '+s.unit:'—')));line.append(el('small',okR?s.n+'/7 jours mesurés · médiane'+(s.delta!==null?' · écart '+(s.delta>=0?'+':'')+fmt(s.delta,s.precision)+' '+s.unit+' par rapport à la semaine précédente':' · référence insuffisante pour comparer'):'Données indisponibles','muted'));recover.append(line);}
 recover.append(el('p','Une variation isolée ne justifie pas de changer le programme. Croiser les mesures avec le ressenti et les séances réalisées.','muted'));box.append(recover);
 const next=el('section','','coach-live-section');next.append(el('h3','Les prochaines séances prévues'));
 for(const r of d.upcoming){const item=el('div','','coach-upcoming');item.append(el('small',day(r.date)+' · '+r.type,'muted'),el('strong',r.title));if(r.detail)item.append(el('p',r.detail));next.append(item)}
 if(!d.upcoming.length)next.append(el('p',okP?'Aucune prochaine séance à afficher.':'Planning non chargé.','muted'));
 const b=el('button','Ouvrir mon planning et mes notes','textbtn');b.type='button';b.onclick=()=>location.hash='planning';next.append(b);box.append(next);
 box.append(el('p','Ces repères sont calculés automatiquement. Le bilan personnalisé du coach ci-dessous propose les adaptations ; aucune séance n’est modifiée sans accord.','muted'));
}
for(const [event,apply]of [['road:activities',e=>{acts=e.detail;okA=true}],['road:recovery',e=>{rec=e.detail;okR=true}],['road:plan-history',e=>{plan=e.detail;okP=true}],['road:history-error',()=>{acts=[];okA=false}],['road:recovery-error',()=>{rec=[];okR=false}],['road:history-clear',()=>{acts=[];rec=[];plan=[];okA=okR=okP=false;feeling='';feelingDay=''}]])document.addEventListener(event,e=>{apply(e);render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});render();
})();