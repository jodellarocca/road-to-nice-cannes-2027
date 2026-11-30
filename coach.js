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
if(typeof document==='undefined'){globalThis.ROAD_COACH_COMPUTE=compute;return;}
const $=i=>document.getElementById(i),fmt=(x,n=1)=>Number(x).toLocaleString('fr-FR',{maximumFractionDigits:n}),day=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'}),el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
let acts=[],rec=[],plan=[],okA=false,okR=false,okP=false;
function render(){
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
for(const [event,apply]of [['road:activities',e=>{acts=e.detail;okA=true}],['road:recovery',e=>{rec=e.detail;okR=true}],['road:plan-history',e=>{plan=e.detail;okP=true}],['road:history-error',()=>{acts=[];okA=false}],['road:recovery-error',()=>{rec=[];okR=false}],['road:history-clear',()=>{acts=[];rec=[];plan=[];okA=okR=okP=false}]])document.addEventListener(event,e=>{apply(e);render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});render();
})();