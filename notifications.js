(()=>{'use strict';
const key='road-notifications-v1',version='6.7',categories=['training','races','coach','updates','feedback','team'];
const defaults=()=>({read:[],prefs:{training:true,races:true,coach:true,updates:true,feedback:true,team:true}});
const dayKey=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const shift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const distance=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'));
function hash(s){let n=2166136261;for(let i=0;i<s.length;i++){n^=s.charCodeAt(i);n=Math.imul(n,16777619)}return (n>>>0).toString(36)}
function clean(x){const s=defaults();if(Array.isArray(x?.read))s.read=[...new Set(x.read.filter(v=>typeof v==='string'&&v.length<=120))].slice(-250);for(const k of categories)if(typeof x?.prefs?.[k]==='boolean')s.prefs[k]=x.prefs[k];return s;}
function build({today,plan=[],goals=[],reports=[],teamEvents=[],race='',state=defaults()}){
 const out=[],add=(category,id,title,body,date,go,section='',order=0)=>{if(state.prefs[category])out.push({category,id,title,body,date,go,section,order,read:state.read.includes(id)})};
 for(const p of plan){if(!validDay(p.date)||p.date<today||p.date>shift(today,1)||p.done===true||/repos|rest/i.test(String(p.type||'')))continue;
 const t=String(p.title||'Séance prévue');add('training','training:'+p.date+':'+hash(t+'|'+String(p.detail||'')),p.date===today?'Ta séance du jour':'Ta séance de demain',t,p.date,'planning','',p.date===today?10:20);}
 const active=goals.filter(g=>g&&g.done!==true&&validDay(g.date)&&g.date>=today);
 const races=active.map(g=>({id:String(g.id||g.name),name:String(g.name||'Compétition'),date:g.date,provisional:false}));
 if(validDay(race)&&race>=today&&!active.some(g=>g.date===race&&/marathon|nice.*cannes/i.test(g.name||'')))races.push({id:'marathon',name:'Marathon Nice–Cannes',date:race,provisional:true});
 for(const r of races){const n=distance(r.date,today);if(n<0||n>30)continue;const tier=n===0?0:n<=1?1:n<=7?7:30;const text=n===0?'C’est aujourd’hui !':n===1?'C’est demain !':'Dans '+n+' jours.';add('races','race:'+hash(r.id+'|'+r.date)+':'+tier,r.name,text+(r.provisional?' Date cible prévisionnelle.':''),r.date,r.provisional?'reglages':'univers',r.provisional?'':'uGoals',tier===0?5:tier===1?8:tier===7?30:40)}
 for(const r of reports){if(!Array.isArray(r)||!validDay(r[0])||r[0]<shift(today,-30)||r[0]>today)continue;const t=String(r[1]||'Bilan du coach');add('coach','coach:'+r[0]+':'+hash(JSON.stringify(r.slice(0,7))),t,'Un bilan est disponible dans ton espace Coach.',r[0],'univers','uCoach',25)}
 for(const e of teamEvents){if(!validDay(e.date)||e.date<today||e.date>shift(today,1)||e.response==='no')continue;add('team','team:'+hash(JSON.stringify([e.owner,e.id,e.date,e.time,e.title,e.response])),'Sortie de l’équipe',String(e.title||'Sortie commune')+(e.response==='yes'?' · participation confirmée':' · '+(e.response==='maybe'?'à confirmer':'réponse attendue')),e.date,'equipe','teamCalendarPanel',12)}
 add('updates','update:'+version,'Version '+version+' — Analyse de progression','Compare tes périodes, tes efforts faciles et tes chronos réels.','','performances','progressReviewPanel',50);
 return Array.from(new Map(out.map(x=>[x.id,x])).values()).sort((a,b)=>Number(a.read)-Number(b.read)||a.order-b.order||b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
if(typeof document==='undefined'){globalThis.ROAD_NOTIFICATIONS={build,clean,shift};return}
const $=i=>document.getElementById(i),priv=window.roadPrivate,store=priv||localStorage,dialog=$('notificationDialog'),bell=$('notificationOpen'),badge=$('notificationBadge'),list=$('notificationList'),status=$('notificationStatus');
let state=defaults(),goals=[],plan=[],reports=[],teamEvents=[],onlyUnread=false,loadedPlan=false,loadedReports=false,account='',notice='';
const formatDay=s=>s?new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'}):'Nouveauté';
const el=(tag,t,c)=>{const e=document.createElement(tag);e.textContent=t;if(c)e.className=c;return e};
function safeJSON(k,f){try{return JSON.parse(store.getItem(k)||'null')||f}catch{return f}}
function ready(){return priv?priv.ready:true}
function syncState(){const current=priv?.account||'';if(current!==account||!ready()){account=current;plan=[];reports=[];teamEvents=[];loadedPlan=loadedReports=false;onlyUnread=false;notice='';if(!ready()&&dialog.open)dialog.close()}state=ready()?clean(safeJSON(key,{})):defaults();const g=ready()?safeJSON('road-universe-v1',{}).goals:[];goals=Array.isArray(g)?g:[]}
function current(){return ready()?build({today:dayKey(Date.now()),plan,goals,reports,teamEvents,race:$('race')?.value||'',state}):[]}
function save(next){try{const s=clean(next);if(store.setItem(key,JSON.stringify(s))===false)throw Error();state=s;notice='';render();return true}catch{notice='Préférences non enregistrées : vérifie la connexion.';render();return false}}
function mark(ids){return save({...state,read:[...state.read,...ids]})}
function render(){const items=current(),unread=items.filter(x=>!x.read),isReady=ready();badge.hidden=!unread.length;badge.textContent=unread.length>99?'99+':String(unread.length);bell.setAttribute('aria-label','Notifications'+(unread.length?' : '+unread.length+' non lues':''));$('notificationReadAll').disabled=!unread.length||!isReady;$('notificationUnread').setAttribute('aria-pressed',String(onlyUnread));for(const c of categories){const input=$('notification'+c[0].toUpperCase()+c.slice(1));input.checked=state.prefs[c];input.disabled=!isReady}
 status.textContent=notice||(!isReady?'Connecte ton compte Google pour retrouver tes alertes privées.':unread.length+' notification(s) non lue(s)'+(priv&&(!loadedPlan||!loadedReports)?' · données en cours de chargement ou indisponibles.':'.'));
 list.replaceChildren();const visible=onlyUnread?unread:items;
 if(!visible.length){list.append(el('p',isReady?'Tu es à jour ! Aucune notification à afficher.':'Aucune donnée privée affichée.','muted'));return}
 for(const n of visible){const item=el('article','','notification-item'+(n.read?' is-read':'')),dot=el('span','','notification-dot');dot.setAttribute('aria-hidden','true');const content=el('div',''),kind=({training:'ENTRAÎNEMENT',races:'COMPÉTITION',coach:'COACH',updates:'APPLICATION',feedback:'RESSENTI',team:'ÉQUIPE'})[n.category];content.append(el('small',kind+' · '+formatDay(n.date)+(n.read?' · Lu':'')),el('h3',n.title),el('p',n.body));const actions=el('div','','notification-item-actions'),open=el('button','Consulter','textbtn');open.type='button';open.dataset.go=n.go;if(n.section)open.dataset.section=n.section;open.addEventListener('click',()=>{if(!n.read)mark([n.id]);dialog.close()});actions.append(open);
 if(!n.read){const b=el('button','Marquer comme lu','textbtn');b.type='button';b.onclick=()=>mark([n.id]);actions.append(b)}content.append(actions);item.append(dot,content);list.append(item)}
}
bell.onclick=()=>{syncState();render();if(!dialog.open)dialog.showModal()};$('notificationClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>bell.focus());$('notificationUnread').onclick=()=>{onlyUnread=!onlyUnread;render()};$('notificationReadAll').onclick=()=>mark(current().filter(x=>!x.read).map(x=>x.id));for(const c of categories)$('notification'+c[0].toUpperCase()+c.slice(1)).onchange=checked=>save({...state,prefs:{...state.prefs,[c]:checked.target.checked}});
document.addEventListener('road:team-events',e=>{teamEvents=ready()&&Array.isArray(e.detail)?e.detail:[];render()});document.addEventListener('road:private-state',()=>{syncState();render()});document.addEventListener('road:plan-history',e=>{plan=Array.isArray(e.detail)?e.detail:[];loadedPlan=true;render()});document.addEventListener('road:coach-reports',e=>{reports=Array.isArray(e.detail)?e.detail:[];loadedReports=true;render()});document.addEventListener('road:coach-reports-error',()=>{reports=[];loadedReports=false;render()});document.addEventListener('road:history-clear',()=>{plan=[];reports=[];goals=[];teamEvents=[];loadedPlan=loadedReports=false;render()});document.addEventListener('road:goal',()=>{syncState();render()});document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncState();render()}});
setInterval(()=>{if(!document.hidden){syncState();render()}},60000);syncState();render();
})();