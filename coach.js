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

function sessionPurpose(session){const type=String(session?.type||'').trim().toLowerCase();const purposes={'natation':'Développer ton endurance cardiovasculaire avec un effort continu ou fractionné en piscine.','endurance':'Construire ta base aérobie et apprendre à maintenir un effort confortable.','sortie longue':'Développer progressivement ton endurance sur la durée et préparer les habitudes de ravitaillement.','renforcement':'Renforcer les qualités musculaires utiles à la régularité des entraînements.','soutenu':'Travailler la qualité de l’effort au rythme prévu, sans transformer la séance en test maximal.','repos':'Assimiler les séances précédentes et retrouver de la fraîcheur.','course officielle':'Mettre en pratique la stratégie et les repères travaillés à l’entraînement.','football':'Entretenir les qualités d’efforts intermittents et tenir compte de cette charge dans le programme.'};return Object.hasOwn(purposes,type)?purposes[type]:''}
const JOURNAL_KEY='road-coach-journal-v1',FEEL={good:'En forme',normal:'Normal',tired:'Fatigué','very-tired':'Très fatigué'},MUSCLE=['Aucune gêne','Légères courbatures','Courbatures marquées','Sensations difficiles'];
function cleanJournal(x){
 const z={days:{},rpe:{},decisions:{}},date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d);
 for(const [d,v] of Object.entries(x?.days||{}))if(date(d)&&v){const f=Object.hasOwn(FEEL,v.f)?v.f:'',m=Number.isInteger(v.m)&&v.m>=0&&v.m<=3?v.m:null;if(f||m!==null)z.days[d]={f,m}}
 for(const [id,v] of Object.entries(x?.rpe||{}))if(/^(activity:|plan:)/.test(id)&&id.length<=180&&v&&date(v.d)&&Number.isInteger(v.r)&&v.r>=0&&v.r<=10)z.rpe[id]={d:v.d,r:v.r};
 for(const [d,v] of Object.entries(x?.decisions||{}))if(date(d)&&v&&['accepted','refused'].includes(v.status)&&['easy','rest'].includes(v.kind)&&typeof v.signature==='string'&&v.signature.length<=5000)z.decisions[d]={status:v.status,kind:v.kind,signature:v.signature};
 return z;
}
const signature=p=>JSON.stringify([p?.type||'',p?.title||'',p?.detail||'']);
const adaptation=k=>k==='rest'?'Remplacer la séance par du repos ou une activité de récupération très légère.':'Conserver le sport prévu, réduire la durée d’environ un tiers et rester en aisance respiratoire, sans fractionné ni intensité soutenue.';
function proposal(d,loaded){const p=d.session;if(!loaded||!p||d.rest||d.completed||p.done||/course officielle|compétition|competition|dossard|marathon|semi-marathon/i.test(p.type+' '+p.title)||!['review','caution'].includes(d.level))return null;return {kind:d.level==='review'?'rest':'easy',signature:signature(p)}}
function decisionFor(j,date,p){const v=j.decisions[date];return v&&p&&v.signature===signature(p)?v:null}
globalThis.ROAD_COACH_COMPUTE=compute;globalThis.ROAD_DAILY_ADVICE=dailyAdvice;globalThis.ROAD_SESSION_PURPOSE=sessionPurpose;globalThis.ROAD_JOURNAL={cleanJournal,proposal,decisionFor};if(typeof document==='undefined')return;
const $=i=>document.getElementById(i),fmt=(x,n=1)=>Number(x).toLocaleString('fr-FR',{maximumFractionDigits:n}),day=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'}),el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
let acts=[],rec=[],plan=[],okA=false,okR=false,okP=false,feeling='',feelingDay='',journal=cleanJournal({}),journalNotice='',selectedRpe='',rpeDraft=null,refreshRpeSync=null;
const store=window.roadPrivate;
function readJournal(){try{return store?.ready?cleanJournal(JSON.parse(store.getItem(JOURNAL_KEY)||'{}')):cleanJournal({})}catch{return cleanJournal({})}}
function saveJournal(x){const j=cleanJournal(x);try{const prior=JSON.parse(store?.getItem(JOURNAL_KEY)||'{}');if(Array.isArray(prior.requests))j.requests=prior.requests}catch{}if(!store?.ready||!store.setItem(JOURNAL_KEY,JSON.stringify(j))){journalNotice='Enregistrement impossible : carnet non disponible ou limite atteinte.';renderDaily();return false}journal=j;journalNotice='Modification prise en compte dans le carnet.';document.dispatchEvent(new Event('road:coach-journal'));renderDaily();return true}
window.roadCoachJournal={adaptation(date,p){const d=decisionFor(readJournal(),date,p);return d?.status==='accepted'?adaptation(d.kind):''}};
function updateDay(now,patch){saveJournal({...journal,days:{...journal.days,[now]:{f:'',m:null,...journal.days[now],...patch}}})}
function journalUI(box,now,d){
 const ready=!!store?.ready,entry=journal.days[now]||{};
 const section=el('div','','daily-feeling');section.append(el('h3','Sensations musculaires'));const buttons=el('div','','daily-feeling-buttons');MUSCLE.forEach((label,i)=>{const b=el('button','','road-muscle-card');const dot=el('span','','road-muscle-indicator');dot.setAttribute('aria-hidden','true');b.append(dot,el('span',label));b.type='button';b.disabled=!ready;b.dataset.muscle=String(i);b.setAttribute('aria-pressed',String(entry.m===i));b.onclick=()=>updateDay(now,{m:entry.m===i?null:i});buttons.append(b)});section.append(buttons);box.append(section);
 const p=proposal(d,okP),saved=decisionFor(journal,now,d.session);
 if(p||saved){const x=el('div','','daily-advice-plan');x.append(el('small','ADAPTATION DU JOUR'),el('strong',saved?(saved.status==='accepted'?'Adaptation acceptée':'Adaptation refusée'):'Proposition à valider'),el('p',adaptation((saved||p).kind)),el('p','La séance initiale reste intacte. Une adaptation acceptée apparaît dans le planning et sur l’accueil. Aucun transfert Garmin automatique.','muted'));const b=el('div','','daily-feeling-buttons');if(saved){const a=el('button','Annuler ma décision');a.type='button';a.disabled=!ready;a.onclick=()=>{const decisions={...journal.decisions};delete decisions[now];saveJournal({...journal,decisions})};b.append(a)}else for(const [status,label]of [['accepted','Accepter'],['refused','Refuser']]){const a=el('button',label);a.type='button';a.disabled=!ready;a.onclick=()=>{if(confirm(label+' cette proposition pour aujourd’hui ?'))saveJournal({...journal,decisions:{...journal.decisions,[now]:{status,...p}}})};b.append(a)}x.append(b);box.append(x)}
 const r=el('section','','daily-journal-section');r.append(el('h3','Effort ressenti après une séance (RPE)'),el('p','0 = repos, 3–4 = modéré, 7–8 = difficile, 10 = maximal. Choisis l’activité réellement effectuée.','muted'));
 const recent=Array.from(new Map(acts.filter(a=>a.id&&a.date<=now&&a.date>=shift(now,-60)).map(a=>[String(a.id),a])).values()).sort((a,b)=>b.date.localeCompare(a.date));const opts=recent.map(a=>({id:'activity:'+a.id,date:a.date,label:day(a.date)+' · '+(a.name||a.sport||'Activité')}));
 for(const a of plan.filter(p=>p.done&&!/repos|rest/i.test(p.type)&&p.date<=now&&p.date>=shift(now,-60)&&!recent.some(x=>x.date===p.date)))opts.push({id:'plan:'+a.date,date:a.date,label:day(a.date)+' · '+a.title+' (planning, non importée)'});
 const sel=el('select');sel.setAttribute('aria-label','Séance à noter');const blank=el('option','Choisir une séance');blank.value='';sel.append(blank);for(const a of opts){const o=el('option',a.label);o.value=a.id;sel.append(o)}if(opts.some(x=>x.id===selectedRpe))sel.value=selectedRpe;else{selectedRpe='';rpeDraft=null}sel.disabled=!ready;sel.onchange=()=>{selectedRpe=sel.value;rpeDraft=null;renderDaily()};r.append(sel);
 if(selectedRpe){const a=opts.find(x=>x.id===selectedRpe),prior=journal.rpe[a.id];let score=rpeDraft?.id===a.id?rpeDraft.score:prior?.r??null;const group=el('div','','road-rpe-grid');group.setAttribute('role','group');group.setAttribute('aria-label','Effort ressenti, de 0 à 10');const scale=el('div','','road-rpe-scale');scale.append(el('span','0 · Repos'),el('span','10 · Maximal'));const current=el('div','','road-rpe-current');current.setAttribute('aria-live','polite');const number=el('strong','—','road-rpe-number'),description=el('span','','road-rpe-description');current.append(number,description);const b=el('button','Enregistrer le RPE','primary');b.type='button';const feedback=el('div','','road-rpe-current');feedback.style.cssText='display:block;margin:10px 0;padding:13px 15px;border:1px solid var(--line);border-left-width:4px;line-height:1.45';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');const label=n=>n===0?'Repos':n<=2?'Très facile':n<=4?'Modéré':n<=6?'Soutenu':n<=8?'Difficile':n===9?'Très difficile':'Maximal';function refreshScore(){for(const item of group.children)item.setAttribute('aria-pressed',String(Number(item.dataset.score)===score));number.textContent=score===null?'—':score+'/10';const saved=score!==null&&prior?.r===score;description.textContent=score===null?'Choisis ton effort de 0 à 10.':' · '+label(score)+(saved?' · Note prise en compte':' · Non enregistrée');b.disabled=!ready||score===null||saved;const state=store?.saveState,confirmed=saved&&state==='synced'&&!store?.dirty,problem=saved&&['error','conflict'].includes(state);b.textContent=saved?(confirmed?'✓ Note enregistrée':'✓ Note prise en compte'):'Enregistrer le RPE';b.style.opacity=saved?'1':'';b.style.background=saved?(confirmed?'#166534':'var(--soft)'):'';b.style.color=saved?(confirmed?'#fff':'var(--ink)'):'';feedback.hidden=score===null;feedback.style.display=score===null?'none':'block';feedback.style.borderLeftColor=confirmed?'#25834d':problem?'#c45337':saved?'var(--accent)':'#b98935';feedback.replaceChildren();if(score!==null){feedback.append(el('strong',saved?(confirmed?'✓ RPE enregistré : '+score+'/10':problem?'Note prise en compte · sauvegarde à vérifier':'✓ RPE pris en compte : '+score+'/10'):'Modification non enregistrée'));const detail=el('div',saved?(confirmed?'Synchronisation Google confirmée. Tu peux modifier ta note en sélectionnant une autre valeur.':problem?'Synchronisation Google non confirmée. Consulte Mon espace & sauvegarde avant de fermer l’application.':'Sauvegarde Google en attente ou en cours.'):journalNotice.startsWith('Enregistrement impossible')?journalNotice:'Appuie sur Enregistrer le RPE pour valider cette note.','muted');detail.style.marginTop='4px';feedback.append(detail)}}refreshRpeSync=refreshScore;for(let n=0;n<=10;n++){const item=el('button',String(n));item.type='button';item.dataset.score=String(n);item.dataset.band=n===0?'rest':n<=2?'easy':n<=4?'moderate':n<=6?'steady':n<=8?'hard':'max';item.disabled=!ready;item.setAttribute('aria-label',n+' sur 10 · '+label(n));item.onclick=()=>{score=n;rpeDraft={id:a.id,score:n};refreshScore()};group.append(item)}b.onclick=()=>{if(score!==null&&prior?.r!==score){if(saveJournal({...journal,rpe:{...journal.rpe,[a.id]:{d:a.date,r:score}}}))rpeDraft=null}};refreshScore();r.append(current,scale,group,b,feedback);if(prior){const b=el('button','Supprimer cette note','textbtn');b.type='button';b.onclick=()=>{const rpe={...journal.rpe};delete rpe[a.id];rpeDraft=null;saveJournal({...journal,rpe})};r.append(b)}}else if(!opts.length)r.append(el('p','Aucune activité importée ni séance validée sur les 60 derniers jours.','muted'));box.append(r);
 const status=el('p',!ready?'Connexion au carnet privé nécessaire.':journalNotice||'Les entrées sont sauvegardées dans ton carnet Google privé.','muted');status.setAttribute('role','status');box.append(status);
 const h=el('details','','daily-journal-section');h.append(el('summary','Historique de mon ressenti et de mes efforts'));const days=[...new Set([...Object.keys(journal.days),...Object.values(journal.rpe).map(v=>v.d),...Object.keys(journal.decisions)])].sort().reverse();h.append(el('p',days.length+' jour(s) documenté(s) · 30 derniers affichés.','muted'));
 for(const date of days.slice(0,30)){const v=journal.days[date],scores=Object.values(journal.rpe).filter(r=>r.d===date).map(r=>r.r),dec=journal.decisions[date],row=el('div','','daily-signal'),l=el('div'),r=el('div','','daily-signal-value');l.append(el('strong',day(date)),el('small',[FEEL[v?.f],MUSCLE[v?.m],dec?'Adaptation '+(dec.status==='accepted'?'acceptée':'refusée'):null].filter(Boolean).join(' · ')||'—'));r.append(el('strong',scores.length?'RPE '+scores.join(', ')+'/10':'—'));row.append(l,r);h.append(row)}box.append(h)
}

function renderDaily(){
 refreshRpeSync=null;
 const box=$('coachDaily'),home=$('coachDailyHome'),now=dateKey(new Date());
 if(feelingDay!==now){feeling='';feelingDay=now;}journal=readJournal();feeling=journal.days[now]?.f||'';
 box.replaceChildren();home.replaceChildren();
 const value=$('homeRecoveryValue'),detail=$('homeRecoveryDetail');value.textContent='—';detail.textContent='Données non chargées';value.dataset.level='unknown';
 const summary=el('div','','daily-advice-summary');
 if(!okA&&!okR&&!okP){summary.append(el('p','Connectez Google pour afficher votre avis du jour.','muted'));home.append(summary);box.append(summary.cloneNode(true));return;}
 const d=dailyAdvice(acts,rec,plan,now,feeling,{activities:okA,recovery:okR,planning:okP});
 value.textContent=d.level==='stable'?'Stable':d.level==='review'?'À alléger':d.level==='caution'?'Vigilance':'À construire';value.dataset.level=d.level;detail.textContent=d.measured+'/3 repères comparables'+(d.feeling?' · ressenti renseigné':'');
 function headline(){const h=el('div','','daily-advice-head '+d.level);h.append(el('small','AVIS DU '+day(now).toUpperCase()),el('h3',d.title),el('p',d.message));return h;}
 const brief=el('div','','home-coach-brief');brief.append(el('h3',d.title),el('p',d.message));const purpose=sessionPurpose(d.session);if(purpose&&!d.completed&&!d.rest){const why=el('details','','coach-purpose');why.append(el('summary','À quoi sert cette séance ?'),el('p',purpose));brief.append(why)}home.append(brief);const jump=el('button','Noter mon ressenti ›','textbtn');jump.type='button';jump.dataset.go='coach';jump.dataset.section='coachDaily';home.append(jump);
 box.append(headline());
 const todayBox=el('div','','daily-advice-plan');todayBox.append(el('small','SÉANCE DU JOUR'));todayBox.append(el('strong',d.session?(d.session.title||d.session.type)+(d.completed?' · validée':''):'Non renseignée'));if(d.session?.detail)todayBox.append(el('p',d.session.detail));if(purpose)todayBox.append(el('p','Intérêt de ce type de séance : '+purpose,'muted'));box.append(todayBox);
 const f=el('div','','daily-feeling');f.append(el('h3','Comment te sens-tu aujourd’hui ?'),el('p','Ton ressenti complète les mesures et est enregistré dans ton carnet privé. Il ne modifie pas automatiquement le planning.','muted'));const buttons=el('div','','daily-feeling-buttons');for(const [v,label]of [['good','En forme'],['normal','Normal'],['tired','Fatigué'],['very-tired','Très fatigué']]){const b=el('button','','road-feeling-card');const face=el('span',({good:'😊',normal:'🙂',tired:'😮‍💨','very-tired':'😴'})[v],'road-feeling-face');face.setAttribute('aria-hidden','true');b.append(face,el('span',label,'road-feeling-name'));b.type='button';b.dataset.feeling=v;b.setAttribute('aria-pressed',String(feeling===v));b.disabled=!store?.ready;b.onclick=()=>updateDay(now,{f:feeling===v?'':v});buttons.append(b)}f.append(buttons);box.append(f);journalUI(box,now,d);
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
for(const [event,apply]of [['road:activities',e=>{acts=e.detail;okA=true}],['road:recovery',e=>{rec=e.detail;okR=true}],['road:plan-history',e=>{plan=e.detail;okP=true}],['road:history-error',()=>{acts=[];okA=false}],['road:recovery-error',()=>{rec=[];okR=false}],['road:history-clear',()=>{acts=[];rec=[];plan=[];okA=okR=okP=false;feeling='';feelingDay='';journal=cleanJournal({});journalNotice='';selectedRpe='';rpeDraft=null}]])document.addEventListener(event,e=>{apply(e);render()});
document.addEventListener('road:save-state',()=>refreshRpeSync?.());document.addEventListener('road:private-state',()=>{journalNotice='';render();document.dispatchEvent(new Event('road:coach-journal'))});document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});render();
function openFeedback(){const btn=document.querySelector('[data-go="univers"][data-section="uCoach"]');if(btn)btn.click();else location.hash='univers';requestAnimationFrame(()=>document.querySelector('.daily-journal-section')?.scrollIntoView({block:'start'}));}
if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='road-open-feedback')openFeedback()});
const feedbackUrl=new URL(location.href);if(feedbackUrl.searchParams.get('feedback')==='1'){feedbackUrl.searchParams.delete('feedback');history.replaceState(null,'',feedbackUrl.href);openFeedback();}
})();
;(()=>{'use strict';
const key='road-coach-journal-v1';
function cleanRequests(raw){const seen=new Set(),out=[];for(const r of Array.isArray(raw)?raw:[]){if(!r||typeof r.id!=='string'||!r.id||r.id.length>100||seen.has(r.id)||typeof r.title!=='string'||!r.title.trim())continue;seen.add(r.id);out.push({id:r.id,title:r.title.trim().slice(0,120),detail:typeof r.detail==='string'?r.detail.trim().slice(0,600):'',sent:r.sent===true});if(out.length===40)break}return out}
globalThis.ROAD_COACH_REQUESTS={cleanRequests};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),store=window.roadPrivate;
const status=$('coachRequestsStatus'),body=$('coachRequestsBody'),form=$('coachRequestsForm');if(!status||!body||!form)return;
function read(){try{const j=JSON.parse(store?.getItem(key)||'{}');return j&&typeof j==='object'&&!Array.isArray(j)?j:{}}catch{return {}}}
function entries(){return cleanRequests(read().requests)}
function save(list){if(!store?.ready||!store.setItem(key,JSON.stringify({...read(),requests:cleanRequests(list)}))){status.textContent='Enregistrement impossible. Vérifie ton carnet privé.';return false}render();status.textContent='Liste mise à jour. Synchronisation du carnet en cours.';return true}
function button(label,action){const b=document.createElement('button');b.type='button';b.className='textbtn';b.textContent=label;b.addEventListener('click',action);return b}
function text(tag,value,cls){const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e}
function render(){const ready=!!store?.ready;body.hidden=!ready;status.textContent=ready?'Liste enregistrée dans ton carnet privé.':'Connecte ton compte pour accéder à ta liste privée.';const home=$('coachRequestsHomeCount'),pending=$('coachRequestsPending'),sent=$('coachRequestsSent');pending.replaceChildren();sent.replaceChildren();$('coachRequestsCount').textContent='';if(!ready){home.textContent='Retrouve les éléments à préparer.';return}const list=entries(),count=list.filter(r=>!r.sent).length;home.textContent=count?count+' élément'+(count===1?'':'s')+' en attente':'Aucun élément en attente';$('coachRequestsCount').textContent='('+count+')';if(!count)pending.append(text('p','Aucun élément à transmettre.','muted'));if(!list.some(r=>r.sent))sent.append(text('p','Aucun élément transmis.','muted'));for(const r of list){const row=document.createElement('div');row.className='coach-upcoming';row.append(text('strong',r.title));if(r.detail)row.append(text('p',r.detail));row.append(button(r.sent?'Remettre en attente':'Marquer comme transmis',()=>save(entries().map(x=>x.id===r.id?{...x,sent:!x.sent}:x))));row.append(button('Supprimer',()=>{if(confirm('Supprimer cet élément de ta liste ?'))save(entries().filter(x=>x.id!==r.id))}));(r.sent?sent:pending).append(row)}$('coachRequestsVideo').disabled=list.some(r=>r.id==='video-foulee')||list.length>=40}
function add(title,detail,id){const list=entries();if(list.length>=40){status.textContent='Liste pleine : supprime un ancien élément avant d’en ajouter un.';return false}return save([...list,{id,title,detail,sent:false}])}
form.addEventListener('submit',e=>{e.preventDefault();const title=form.elements.title.value.trim();if(!title)return;if(add(title,form.elements.detail.value,crypto.randomUUID()))form.reset()});
$('coachRequestsVideo').addEventListener('click',()=>{if(!entries().some(r=>r.id==='video-foulee'))add('Bilan vidéo de ma foulée','Filmer au ralenti, de profil, de face et de dos, à allure facile puis soutenue, sur de courtes portions. Transmettre les vidéos au coach.','video-foulee')});
document.addEventListener('road:private-state',()=>{if(!store?.ready)form.reset();render()});
document.addEventListener('road:save-state',()=>{if(!store?.ready)return;if(store.saveState==='synced')status.textContent='Liste synchronisée dans ton carnet privé.';if(['error','conflict'].includes(store.saveState))status.textContent='Synchronisation à vérifier dans les réglages.'});
render();
})();
