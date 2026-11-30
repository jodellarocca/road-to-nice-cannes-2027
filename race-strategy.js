(()=>{'use strict';
const key='road-race-strategy-v1';
function parseTime(s){const m=String(s).match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/);return m?+m[1]*3600+ +m[2]*60+ +m[3]:0}
function time(s){s=Math.round(s);return Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function pace(s){s=Math.round(s);return Math.floor(s/60)+'′'+String(s%60).padStart(2,'0')+'″/km'}
const validDate=d=>d===''||typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
function calculate(p){
 if(!p||typeof p.km!=='number'||!Number.isFinite(p.km)||p.km<1||p.km>100||!Number.isInteger(p.seconds)||p.seconds<p.km*120||p.seconds>p.km*1800||!Number.isInteger(p.first)||!Number.isInteger(p.interval)||p.first<0||p.first>120||p.interval<0||p.interval>120||(p.first===0)!==(p.interval===0)||(p.first>0&&(p.first*60>=p.seconds||p.interval<10)))throw Error('Vérifie la distance, le chrono et les intervalles. Pour ne pas prévoir de rappels, laisse les deux champs à zéro.');
 const avg=p.seconds/p.km,step=p.km<=10?1:5,distances=[];
 for(let d=step;d<p.km;d+=step)distances.push(d);
 if(p.km>21&&p.km/2< p.km&&!distances.some(d=>Math.abs(d-p.km/2)<.00001))distances.push(p.km/2);
 distances.push(p.km);distances.sort((a,b)=>a-b);
 const splits=distances.map(d=>({km:d,seconds:Math.round(d*avg)})),reminders=[];
 if(p.first)for(let t=p.first*60;t<p.seconds;t+=p.interval*60)reminders.push({seconds:t,km:Math.round(t/avg*100)/100});
 return {avg,splits,reminders};
}
function valid(p){if(!p||typeof p.id!=='string'||p.id.length>100||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||!validDate(p.date)||typeof p.note!=='string'||p.note.length>600)return false;try{calculate(p);return true}catch{return false}}
globalThis.ROAD_RACE_STRATEGY={calculate,parseTime,time,pace,valid};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),priv=window.roadPrivate,form=$('raceStrategyForm'),el=(tag,t,c)=>{const a=document.createElement(tag);if(t)a.textContent=t;if(c)a.className=c;return a};
let editing='',account='',dirty=false,plans=[];
function read(){try{const x=JSON.parse(priv?.getItem(key)||'[]');return Array.isArray(x)?x.filter(valid).slice(0,20):[]}catch{return []}}
function goals(){try{const x=JSON.parse(priv?.getItem('road-universe-v1')||'{}');return Array.isArray(x.goals)?x.goals.filter(g=>g&&!g.done&&g.id&&typeof g.name==='string'&&g.sport==='Course à pied'&&validDate(g.date)&&Number(g.km)>=1&&Number(g.km)<=100):[]}catch{return []}}
function collect(){const x=Object.fromEntries(new FormData(form));return {id:editing||'preview',name:String(x.name||'').trim(),date:x.date||'',km:Number(x.km),seconds:parseTime(x.time),first:Number(x.first),interval:Number(x.interval),note:String(x.note||'').trim()}}
function show(p){const box=$('raceStrategyPreview');box.replaceChildren();let v;try{v=calculate(p)}catch(e){box.append(el('p',e.message,'muted'));return}
 const a=el('div','','strategy-metrics');for(const [label,value]of [['Allure moyenne',pace(v.avg)],['Vitesse moyenne',(3600/v.avg).toLocaleString('fr-FR',{maximumFractionDigits:2})+' km/h'],['Chrono cible',time(p.seconds)]]){const c=el('div','','u-tile');c.append(el('small',label),el('strong',value));a.append(c)}box.append(a,el('h3','Temps de passage à allure constante'));
 const table=el('table','','strategy-table'),head=el('thead'),hr=el('tr');for(const t of ['Distance','Temps cumulé']){const c=el('th',t);c.scope='col';hr.append(c)}head.append(hr);table.append(head);const body=el('tbody');for(const r of v.splits){const tr=el('tr');tr.append(el('td',r.km.toLocaleString('fr-FR',{maximumFractionDigits:4})+' km'),el('td',time(r.seconds)));body.append(tr)}table.append(body);box.append(table);
 if(v.reminders.length){box.append(el('h3','Repères de ravitaillement'));const l=el('ul','','strategy-reminders');for(const r of v.reminders)l.append(el('li',time(r.seconds)+' · vers '+r.km.toLocaleString('fr-FR')+' km'));box.append(l)}
 box.append(el('p','Simulation à allure constante : elle ne tient pas compte du relief, de la météo, des pauses ni des postes officiels. Les repères de ravitaillement sont ceux que tu as choisis, pas des doses ou des recommandations nutritionnelles.','muted'));
}
function status(s){$('raceStrategyStatus').textContent=s}
function refresh(){const ready=!!priv?.ready;const current=priv?.account||'';if(!ready||current!==account){account=current;editing='';dirty=false;form.reset();$('raceStrategyPreview').replaceChildren();status(ready?'Crée ta stratégie personnelle.':'Connecte ton compte pour enregistrer une stratégie.')}
 plans=ready?read():[];const sel=$('raceStrategyGoal'),old=sel.value;sel.replaceChildren();const blank=el('option','Choisir un objectif personnel');blank.value='';sel.append(blank);for(const g of goals()){const opt=el('option',g.name);opt.value=g.id;sel.append(opt)}if([...sel.options].some(o=>o.value===old))sel.value=old;
 sel.disabled=!ready;$('raceStrategySave').disabled=!ready;const list=$('raceStrategySaved');list.replaceChildren();for(const p of plans){const c=el('article','','team-item');c.append(el('strong',p.name),el('p',p.km.toLocaleString('fr-FR')+' km · '+time(p.seconds)+(p.date?' · '+p.date:''),'muted'));for(const [label,action]of [['Ouvrir',()=>load(p)],['Supprimer',()=>{if(!priv?.ready||!confirm('Supprimer uniquement cette stratégie ?'))return;persist(plans.filter(x=>x.id!==p.id));if(editing===p.id)reset()}]]){const b=el('button',label,'textbtn');b.type='button';b.onclick=action;c.append(b)}list.append(c)}
}
function persist(next){if(!priv?.ready||!priv.setItem(key,JSON.stringify(next))){status('Enregistrement impossible : carnet non disponible ou limite atteinte.');return false}dirty=false;refresh();status('Stratégie enregistrée dans le carnet · synchronisation automatique.');return true}
function load(p){if(dirty&&!confirm('Remplacer le brouillon actuel ?'))return;editing=p.id;dirty=false;for(const k of ['name','date','km','first','interval','note'])form.elements[k].value=p[k];form.elements.time.value=time(p.seconds);show(p);form.scrollIntoView({block:'start'});status('Stratégie ouverte.')}
function reset(){editing='';dirty=false;form.reset();$('raceStrategyGoal').value='';$('raceStrategyPreview').replaceChildren();status('Nouveau brouillon.')}
$('raceStrategyGoal').onchange=()=>{const g=goals().find(x=>x.id===$('raceStrategyGoal').value);if(!g)return;if(dirty&&!confirm('Remplacer le brouillon par cet objectif ?'))return;editing='';form.elements.name.value=g.name;form.elements.date.value=g.date||'';form.elements.km.value=g.km;form.elements.time.value=parseTime(g.time)?g.time:'';dirty=true;$('raceStrategyPreview').replaceChildren();status('Objectif repris. Vérifie le chrono et les repères de ravitaillement.')}
form.addEventListener('input',()=>{dirty=true;$('raceStrategyPreview').replaceChildren();status('Brouillon modifié.')});
form.onsubmit=e=>{e.preventDefault();show(collect())};
$('raceStrategySave').onclick=()=>{if(!priv?.ready||!form.reportValidity())return;const p=collect();if(!valid(p)){status('Vérifie les champs avant d’enregistrer.');return}if(!editing&&plans.length>=20){status('Limite de 20 stratégies. Supprime une ancienne stratégie avant d’en créer une autre.');return}p.id=editing||crypto.randomUUID();if(persist([...plans.filter(x=>x.id!==p.id),p])){editing=p.id;show(p)}};
$('raceStrategyNew').onclick=()=>{if(!dirty||confirm('Effacer le brouillon non enregistré ?'))reset()};
document.addEventListener('road:private-state',refresh);document.addEventListener('road:home-refresh',refresh);refresh();
})();