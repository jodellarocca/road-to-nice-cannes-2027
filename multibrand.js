(()=>{'use strict';
const providers=['Non précisée','Garmin','ICE-WATCH','COROS','Strava','Apple Santé','Apple Watch','Polar','Suunto','Samsung Health','Amazfit','Autre'],sports={RUNNING:'Course à pied',WALKING:'Marche',CYCLING:'Vélo',LAP_SWIMMING:'Natation piscine',SWIMMING:'Natation',STRENGTH_TRAINING:'Renforcement',OTHER:'Autre sport'};
const mapping={Run:'RUNNING',TrailRun:'RUNNING',VirtualRun:'RUNNING',Walk:'WALKING',Hike:'WALKING',Ride:'CYCLING',VirtualRide:'CYCLING',MountainBikeRide:'CYCLING',GravelRide:'CYCLING',EBikeRide:'CYCLING',Swim:'SWIMMING',WeightTraining:'STRENGTH_TRAINING'};
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
function csvRows(raw){
 if(typeof raw!=='string'||raw.length>3000000)throw Error('CSV trop volumineux.');
 const s=raw.replace(/^\uFEFF/,''),rows=[];let row=[],cell='',quoted=false,closed=false;
 function push(){row.push(cell);cell='';closed=false;if(row.length>250)throw Error('Trop de colonnes CSV.')}
 function line(){push();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>5001)throw Error('CSV limité à 5 000 activités.')}
 for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}if(c===','){push();continue}if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;line();continue}if(closed)throw Error('Guillemets CSV mal placés.');if(c==='"'&&!cell){quoted=true;continue}if(c==='"')throw Error('Guillemets CSV invalides.');cell+=c}
 if(quoted)throw Error('CSV tronqué.');if(row.length||cell||closed)line();return rows
}
function stravaDate(raw){
 const s=String(raw||'').trim();if(validDate(s))return s;
 const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
 const m=s.match(/^([A-Za-z]{3}) (\d{1,2}), (\d{4})(?:, \d{1,2}:\d{2}:\d{2} (?:AM|PM))?$/i);
 if(!m)return null;const idx=months.indexOf(m[1].toLowerCase());if(idx<0)return null;const date=m[3]+'-'+String(idx+1).padStart(2,'0')+'-'+m[2].padStart(2,'0');return validDate(date)?date:null
}
const number=v=>v!==undefined&&v!==null&&/^\d+(?:\.\d+)?$/.test(String(v).trim())?Number(v):null;
function validate(x,today){return validDate(x.date)&&x.date>='1990-01-01'&&x.date<=today&&Number.isFinite(x.seconds)&&x.seconds>=1&&x.seconds<=604800&&(x.km===null||Number.isFinite(x.km)&&x.km>=0&&x.km<=5000)&&(x.hr===null||Number.isFinite(x.hr)&&x.hr>=20&&x.hr<=250)&&(x.elevation===null||Number.isFinite(x.elevation)&&x.elevation>=0&&x.elevation<=100000)}
function stravaCSV(raw,{from='',to='',today}){
 if(!validDate(today)||from&&!validDate(from)||to&&!validDate(to)||from&&to&&from>to)throw Error('Période invalide.');
 const rows=csvRows(raw),h=rows.shift()?.map(v=>v.trim())||[];
 const index=k=>{const a=h.map((v,i)=>v===k?i:-1).filter(i=>i>=0);return a.length===1?a[0]:-1};
 const id=index('Activity ID'),date=index('Activity Date'),name=index('Activity Name'),type=index('Activity Type'),moving=index('Moving Time'),hr=index('Average Heart Rate'),elevation=index('Elevation Gain'),ds=h.map((v,i)=>v==='Distance'?i:-1).filter(i=>i>=0);
 if([id,date,name,type,moving].some(i=>i<0)||ds.length!==2||ds[0]>=moving||ds[1]<=moving)throw Error('Format Strava non reconnu : export activities.csv en anglais avec deux colonnes Distance et Moving Time.');
 const result=[],errors=[];let outside=0;const seen=new Set();
 for(const [i,r] of rows.entries()){
  const line=i+2,d=stravaDate(r[date]),sourceId=r[id]?.trim(),sec=number(r[moving]);
  if(!d){errors.push({line,reason:'Date non reconnue'});continue}if(from&&d<from||to&&d>to){outside++;continue}
  if(r.length!==h.length||!/^\d{1,24}$/.test(sourceId||'')||!r[name]?.trim()||sec===null||sec<=0){errors.push({line,reason:'Identifiant, nom ou durée active manquants'});continue}
  if(seen.has(sourceId)){errors.push({line,reason:'Identifiant répété dans le CSV'});continue}seen.add(sourceId);
  const a=number(r[ds[0]]),b=number(r[ds[1]]),km=a===null&&b===null?null:a!==null&&b!==null&&Math.abs(a-b/1000)<=Math.max(.02,a*.005)?b/1000:undefined;
  if(km===undefined){errors.push({line,reason:'Unités de distance non confirmées ou incohérentes'});continue}
  const x={sourceId,date:d,name:r[name].trim().slice(0,120),sport:mapping[r[type]]||'',provider:'Strava',format:'STRAVA_CSV',seconds:sec,km,hr:number(r[hr]),elevation:number(r[elevation]),detail:'Durée en mouvement Strava ; date telle qu’indiquée dans l’export (fuseau non déduit).'};
  if(!validate(x,today)){errors.push({line,reason:'Mesure ou date hors limites'});continue}result.push(x)
 }
 if(result.length>100)throw Error('Plus de 100 activités dans cette période : réduis les dates avant de relire le CSV.');
 return {entries:result,errors,outside}
}
globalThis.ROAD_MULTIBRAND={csvRows,stravaDate,stravaCSV,validate};
if(typeof document==='undefined')return;
const $=i=>document.getElementById(i),priv=window.roadPrivate,api=window.ROAD_IMPORT,file=$('batchSportFiles'),root=$('batchSportPreview'),status=$('batchSportStatus'),submit=$('batchSportApply'),consent=$('batchSportConsent'),source=$('batchSportProvider'),from=$('batchSportFrom'),to=$('batchSportTo');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),el=(tag,t,c)=>{const a=document.createElement(tag);if(t)a.textContent=t;if(c)a.className=c;return a},fmt=n=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2});
let epoch=0,account='',busy=false,reading=false,items=[],notice='',errors=[];
function render(){const ready=!!priv?.ready&&!busy&&!reading;for(const x of [file,source,from,to,$('batchSportClear')])x.disabled=!ready;const pending=items.filter(x=>x.checked&&x.status==='ready');consent.disabled=!ready||!pending.length;submit.disabled=!ready||!pending.length||pending.length>20||!consent.checked||pending.some(x=>!sports[x.sport]||!validDate(x.date)||x.date>today()||x.date<'1990-01-01');submit.textContent='Importer '+pending.length+' activité(s) sélectionnée(s)';status.textContent=notice||(!priv?.ready?'Connecte ton compte Google.':'Sélectionne 20 fichiers sportifs au maximum, ou un CSV Strava.');
 root.replaceChildren();
 if(errors.length){const d=el('details');d.append(el('summary',errors.length+' fichier(s) ou ligne(s) non importables'));for(const e of errors.slice(0,100))d.append(el('p',e,'muted'));if(errors.length>100)d.append(el('p','Autres erreurs non affichées.','muted'));root.append(d)}
 for(const x of items){const a=el('article','','team-item'),l=el('label'),check=el('input');check.type='checkbox';check.checked=x.checked;check.disabled=!ready||x.status!=='ready';check.onchange=()=>{x.checked=check.checked;consent.checked=false;render()};l.append(check,el('span',x.name));a.append(l,el('p',x.date+' · '+x.format+' · '+fmt(x.seconds/60)+' min · '+(x.km===null?'Distance inconnue':fmt(x.km)+' km'),'muted'),el('p',x.detail,'muted'));
 const dateInput=el('input');dateInput.type='date';dateInput.min='1990-01-01';dateInput.max=today();dateInput.value=x.date;dateInput.setAttribute('aria-label','Date locale de '+x.name);dateInput.disabled=!ready||x.status!=='ready';dateInput.onchange=()=>{x.date=dateInput.value;consent.checked=false;render()};const select=el('select');select.setAttribute('aria-label','Sport de '+x.name);const empty=el('option','Choisir le sport');empty.value='';select.append(empty);for(const [v,label]of Object.entries(sports)){const opt=el('option',label);opt.value=v;select.append(opt)}select.value=x.sport;select.disabled=!ready||x.status!=='ready';select.onchange=()=>{x.sport=select.value;consent.checked=false;render()};a.append(dateInput,select,el('p',x.provider+' · '+({ready:'À vérifier',saved:'Enregistrée',duplicate:'Doublon probable — exclue',uncertain:'Enregistrement non confirmé — vérifier l’historique'}[x.status]),'muted'));root.append(a)}
}
function clear(){epoch++;items=[];errors=[];notice='';consent.checked=false;file.value='';busy=false;reading=false;render()}
function state(){const current=priv?.account||'';if(!priv?.ready||current!==account){account=current;source.value='Non précisée';from.value=to.value='';clear()}else render()}
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
file.onchange=async()=>{if(!priv?.ready||busy||reading)return;const fs=Array.from(file.files);if(!fs.length)return;const v=++epoch,acct=priv.account,chosen=source.value,dates={from:from.value,to:to.value,today:today()};items=[];errors=[];reading=true;consent.checked=false;notice='Analyse locale des fichiers…';render();const next=[],bad=[];try{if(fs.length>20||fs.reduce((s,f)=>s+f.size,0)>60*1024*1024)throw Error('Limite : 20 fichiers, 60 Mo au total.');
 const csv=fs.some(f=>/\.csv$/i.test(f.name));
 if(csv){if(fs.length!==1||fs[0].size>3000000)throw Error('Choisis un seul activities.csv (3 Mo maximum).');const result=stravaCSV(await fs[0].text(),dates);for(const x of result.entries){const {sourceId,...data}=x;next.push({...data,id:'import-'+await hash(new TextEncoder().encode('strava-archive:'+sourceId))})}for(const e of result.errors)bad.push('Ligne '+e.line+' : '+e.reason);notice=result.outside+' activité(s) hors période.'}
 else{for(const f of fs){if(v!==epoch||acct!==priv.account)return;try{const format=f.name.split('.').at(-1).toUpperCase();if(!['FIT','GPX','TCX'].includes(format)||!f.size||f.size>20*1024*1024)throw Error('Format ou taille non pris en charge.');const buf=await f.arrayBuffer(),id='import-'+await hash(buf),x=format==='FIT'?api.parseFit(buf):format==='GPX'?api.parseGpx(new TextDecoder().decode(buf)):api.parseTcx(new TextDecoder().decode(buf));if(!validate(x,dates.today))throw Error('Mesures ou date hors limites.');if(dates.from&&x.date<dates.from||dates.to&&x.date>dates.to){bad.push(f.name+' : hors période');continue}if(next.some(r=>r.id===id)){bad.push(f.name+' : fichier identique déjà sélectionné');continue}next.push({...x,id,format,name:f.name.replace(/\.[^.]+$/,'').slice(0,120)||'Activité',provider:chosen})}catch(e){bad.push(f.name+' : '+e.message)}}}
 if(v!==epoch||acct!==priv.account)return;items=next.map((x,i)=>({...x,checked:i<20,status:'ready'}));errors=bad;notice=items.length+' activité(s) à vérifier. '+(csv?notice+' ':'')+'Sélectionne 20 activités au maximum par envoi. Vérifie dates locales et sports.';
 }catch(e){if(v===epoch&&acct===priv.account)notice=e.message}finally{if(v===epoch&&acct===priv.account){reading=false;file.value='';render()}}};
source.onchange=()=>{for(const x of items)if(x.format!=='STRAVA_CSV'&&x.status==='ready')x.provider=source.value;consent.checked=false;render()};
consent.onchange=render;$('batchSportClear').onclick=clear;
submit.onclick=async()=>{if(!priv?.ready||busy||reading||!consent.checked)return;const pending=items.filter(x=>x.checked&&x.status==='ready');if(!pending.length||pending.length>20||pending.some(x=>!sports[x.sport]||!validate(x,today())))return;if(!confirm('Importer '+pending.length+' activités vérifiées dans ton historique individuel ?'))return;const v=epoch,acct=priv.account;busy=true;notice='Import en cours…';consent.checked=false;render();let saved=0,dup=0,stopped=false;
 try{for(const x of pending){if(v!==epoch||acct!==priv.account||!priv.ready)return;const {id,format,date,km,seconds,hr,elevation,name,sport,provider}=x;let r,y;try{r=await fetch('/api/sport-import',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-Road-Account':acct,'Content-Type':'application/json'},body:JSON.stringify({id,format,date,km,seconds,hr,elevation,name,sport,provider})});y=await r.json()}catch{if(v===epoch){x.status='uncertain';stopped=true}break}
 if(v!==epoch||acct!==priv.account||!priv.ready)return;if(r.ok&&y.ok===true&&y.id===id){x.status='saved';saved++}else if(r.status===409&&y.error==='possible duplicate'){x.status='duplicate';dup++}else{x.status='uncertain';stopped=true;break}x.checked=false;notice=saved+' enregistrée(s), '+dup+' doublon(s).';render()}}
 finally{if(v===epoch&&acct===priv.account){busy=false;notice=saved+' enregistrée(s), '+dup+' doublon(s). '+(stopped?'Import interrompu : vérifie ton historique avant de relancer.':'Import terminé. Les activités non sélectionnées restent en attente.');if(saved||stopped)$('googleRefresh').click();render()}}};
document.addEventListener('road:private-state',state);document.addEventListener('road:history-clear',()=>{if(!priv?.ready)clear()});state();
})();