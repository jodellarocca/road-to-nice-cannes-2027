(()=>{'use strict';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined&&text!==null)a.textContent=String(text);if(cls)a.className=cls;return a},fmt=v=>Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2}),day=d=>new Date(d+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Paris'}),today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
let epoch=0,controller=null,loggingOut=false;
document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';
$('supporterTheme').onclick=()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'};
function clear(){for(const id of ['supporterRaces','supporterMembers'])$(id).replaceChildren();$('supporterData').hidden=true;$('supporterRefresh').hidden=true;$('supporterLogout').hidden=true}
function render(x){
 clear();const now=today(),days=Math.max(0,Math.round((Date.parse('2027-05-23')-Date.parse(now))/86400000));
 const race=(title,sub,extra)=>{const a=el('article',null,'supporter-race');a.append(el('h2',title),el('strong',sub),el('p',extra,'muted'));return a};
 $('supporterRaces').append(race('adidas 10K Paris',days?days+' jours':'23 mai 2027','23 mai 2027 · objectif commun du projet'),race('Marathon Nice–Cannes','42,195 km','Novembre 2027 · date exacte à confirmer'));
 const list=$('supporterMembers');
 const entry=(box,title,sub,extra)=>{const a=el('div',null,'supporter-entry');a.append(el('strong',title),el('small',sub));if(extra)a.append(el('small',extra));box.append(a);return a};
 const members=Array.isArray(x.members)?x.members:[];
 for(const m of members){const a=el('article',null,'supporter-member');a.append(el('h2',m.name));
 const metrics=el('div',null,'supporter-metrics');for(const s of m.stats||[]){const tile=el('div',null,'supporter-metric');tile.append(el('small',s.sport),el('strong',s.km===null?s.sessions+' séance(s)':fmt(s.km)+' km'),el('small',s.sessions+' séance(s) partagée(s) · '+fmt(s.minutes)+' min'));metrics.append(tile)}if(!metrics.childElementCount)metrics.append(el('p','Pas encore de performance partagée.','muted'));a.append(metrics);
 if(m.goals?.length){a.append(el('h3','Objectifs et compétitions'));for(const g of m.goals)entry(a,g.title,day(g.date)+(g.done?' · Réalisé !':''),g.target)}
 if(m.events?.length){a.append(el('h3','Sorties communes à venir'));for(const e of m.events)entry(a,e.sport,day(e.date),e.duration?e.duration+' min':'')}
 if(m.challenges?.length){a.append(el('h3','Défis collectifs'));for(const c of m.challenges){const z=entry(a,c.title,day(c.start)+' – '+day(c.end),fmt(c.progress.value)+' / '+fmt(c.target)+' '+(c.unit==='km'?'km':'séances')+' · participants visibles uniquement');const p=el('progress');p.max=100;p.value=c.progress.percent;p.setAttribute('aria-label','Progression '+c.title);z.append(p)}}
 if(m.recent?.length){const d=el('details');d.append(el('summary','Dernières performances partagées'));for(const p of m.recent)entry(d,p.sport,day(p.date),[p.km===null?'':fmt(p.km)+' km',fmt(p.minutes)+' min'].filter(Boolean).join(' · '));a.append(d)}list.append(a)}
 if(!members.length)list.append(el('p','Les sportifs n’ont pas encore activé leur partage supporter.','muted'));
 $('supporterData').hidden=false;$('supporterRefresh').hidden=false;$('supporterLogout').hidden=false;$('supporterStatus').textContent=members.length+' sportif(s) participant(s)'+(x.unavailable?' · Certains carnets sont momentanément indisponibles.':'.');
}
async function load(){if(document.hidden||loggingOut)return;controller?.abort();const id=++epoch;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),15000);
 try{const r=await fetch('/api/supporter',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(id!==epoch)return;if(!r.ok){clear();$('supporterStatus').textContent=r.status===401?'Connecte-toi avec ton compte Google autorisé.':r.status===403?'Ce compte ne dispose pas d’un accès supporter. Choisis le compte autorisé.':'Espace momentanément indisponible.';return}const x=await r.json();if(id!==epoch||document.hidden)return;if(!Array.isArray(x.members))throw Error();render(x)}catch{if(id===epoch){clear();$('supporterStatus').textContent='Impossible de vérifier le partage. Reviens sur cette page ou reconnecte-toi.'}}finally{clearTimeout(timeout)}}
$('supporterRefresh').onclick=load;
$('supporterLogout').onclick=async()=>{loggingOut=true;epoch++;controller?.abort();clear();try{const r=await fetch('/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'});$('supporterStatus').textContent=r.ok?'Tu es déconnecté.':'Déconnexion non confirmée. Ferme cette page ou réessaie.';if(!r.ok)$('supporterLogout').hidden=false}catch{$('supporterStatus').textContent='Déconnexion non confirmée. Ferme cette page ou réessaie.';$('supporterLogout').hidden=false}};
function hide(){epoch++;controller?.abort();clear()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();else load()});window.addEventListener('pagehide',hide);window.addEventListener('pageshow',e=>{if(e.persisted)load()});setInterval(()=>{if(!document.hidden&&!loggingOut)load()},60000);load();
})();
