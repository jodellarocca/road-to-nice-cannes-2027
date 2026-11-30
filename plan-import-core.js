(function(root){'use strict';
const categories=['Repos','Endurance','Sortie longue','Natation','Renforcement','Soutenu','Course officielle','Vélo','Football','Marche','Trail','Autre'];
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const norm=x=>String(x??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const template='Date;Catégorie;Séance;Consignes\n2027-01-04;Endurance;Footing facile;40 min en aisance respiratoire\n2027-01-05;Natation;Piscine;45 min à intensité modérée\n2027-01-06;Repos;Repos;';
const prompt='Convertis mon programme existant sans inventer ni modifier les séances. Retourne uniquement un CSV UTF-8 séparé par des points-virgules, avec les quatre colonnes Date;Catégorie;Séance;Consignes. Dates exactes AAAA-MM-JJ, une ligne par date, regroupe les séances du même jour dans Consignes sans en supprimer. Catégorie parmi : '+categories.join(', ')+'. Si la catégorie est incertaine, utilise Autre. Séance : maximum 150 caractères ; Consignes : maximum 4000. Entoure de guillemets les cellules contenant des séparateurs ou des retours à la ligne et double les guillemets internes. N’invente pas de date ; signale toute date absente ou ambiguë avant de générer le CSV.';
function parseTable(raw,delimiter){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 const pushCell=()=>{row.push(cell);cell='';closed=false};const pushRow=()=>{pushCell();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>367)throw Error('Maximum 366 journées par import.')};
 for(let i=0;i<raw.length;i++){const c=raw[i];if(quoted){if(c==='"'){if(raw[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
 if(c===delimiter){pushCell();continue}if(c==='\r'||c==='\n'){if(c==='\r'&&raw[i+1]==='\n')i++;pushRow();continue}
 if(closed)throw Error('Guillemets CSV mal placés.');if(c==='"'&&cell===''){quoted=true;continue}if(c==='"')throw Error('Guillemets CSV non échappés.');cell+=c}
 if(quoted)throw Error('Une cellule CSV contient des guillemets non fermés.');if(row.length||cell||closed)pushRow();return rows;
}
function tableEntries(raw){
 let parsed;
 for(const d of ['\t',';',',','|']){try{const t=parseTable(raw,d),h=t[0]?.map(norm)||[];if(h.length===4&&['date','date (aaaa-mm-jj)'].includes(h[0])&&h[1]==='categorie'&&h[2]==='seance'&&h[3]==='consignes'){parsed=t;break}}catch(e){if(raw.split(/\r?\n/)[0].includes(d))throw e}}
 if(!parsed)throw Error('En-têtes attendus : Date;Catégorie;Séance;Consignes (dans cet ordre).');
 return parsed.slice(1).map((r,i)=>{if(r.length!==4)throw Error('Ligne '+(i+2)+' : quatre colonnes attendues.');return {date:r[0],type:r[1],title:r[2],detail:r[3]}})
}
function icsText(s){return s.replace(/\\[nN]/g,'\n').replace(/\\([,;\\])/g,'$1')}
function icsDate(value,params){
 if(/^\d{8}$/.test(value)){const d=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8);if(!date(d))throw Error('Date ICS invalide.');return {date:d,time:''}}
 const m=value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
 if(!m||Number(m[4])>23||Number(m[5])>59||Number(m[6])>59)throw Error('Date/heure ICS non prise en charge.');
 const d=m[1]+'-'+m[2]+'-'+m[3];if(!date(d))throw Error('Date ICS invalide.');
 const tz=params.match(/(?:^|;)TZID=([^;]+)/i)?.[1]?.replace(/^"|"$/g,'');
 if(tz&&tz!=='Europe/Paris'&&tz!=='UTC')throw Error('Fuseau ICS non pris en charge : '+tz+'. Exporte en Europe/Paris ou UTC.');
 if(m[7]||tz==='UTC'){const t=new Date(d+'T'+m[4]+':'+m[5]+':'+m[6]+'Z');return {date:t.toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),time:t.toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})}}
 return {date:d,time:m[4]+':'+m[5]};
}
function calendarEntries(raw){
 const lines=raw.replace(/\r\n/g,'\n').replace(/\n[ \t]/g,'').split('\n'),out=[];let e=null,sub=0;
 if(!lines.some(l=>l.trim()==='BEGIN:VCALENDAR'))throw Error('Calendrier ICS non reconnu.');
 for(const line of lines){if(line==='BEGIN:VEVENT'){if(e)throw Error('Événement imbriqué.');e={};sub=0;continue}if(!e)continue;
 if(line==='END:VEVENT'){if(sub)throw Error('Événement ICS incomplet.');if(e.STATUS?.value==='CANCELLED'){e=null;continue}if(e.RRULE||e.RDATE||e.EXDATE||e['RECURRENCE-ID'])throw Error('Les événements récurrents doivent être exportés comme événements individuels.');if(!e.DTSTART||!e.SUMMARY)throw Error('Événement sans date ou titre.');const d=icsDate(e.DTSTART.value,e.DTSTART.params);let detail=icsText(e.DESCRIPTION?.value||'');if(d.time)detail='Horaire prévu : '+d.time+(detail?'\n'+detail:'');out.push({date:d.date,type:'Autre',title:icsText(e.SUMMARY.value),detail});if(out.length>366)throw Error('Maximum 366 journées par import.');e=null;continue}
 if(line.startsWith('BEGIN:')){sub++;continue}if(line.startsWith('END:')){sub--;continue}if(sub)continue;
 const at=line.indexOf(':');if(at<1)continue;const key=line.slice(0,at).split(';')[0].toUpperCase();if(['DTSTART','SUMMARY','DESCRIPTION','RRULE','RDATE','EXDATE','RECURRENCE-ID','STATUS'].includes(key)){if(e[key])throw Error('Propriété ICS dupliquée : '+key);e[key]={value:line.slice(at+1),params:line.slice(key.length,at)}}}
 if(e)throw Error('Événement ICS incomplet.');return out;
}
function parse(raw){
 if(typeof raw!=='string'||raw.length>750000)throw Error('Fichier trop volumineux (750 000 caractères maximum).');
 raw=raw.replace(/^\uFEFF/,'').replace(/^(?:\r?\n)+/,'').replace(/(?:\r?\n)+$/,'');if(!raw.trim())throw Error('Ajoute un programme.');
 let rows;if(raw.trimStart().startsWith('BEGIN:VCALENDAR'))rows=calendarEntries(raw.trim());else if(/^[\[{]/.test(raw.trimStart())){let x;try{x=JSON.parse(raw)}catch{throw Error('JSON non valide.')}rows=Array.isArray(x)?x:x?.entries;if(!Array.isArray(rows))throw Error('JSON : tableau de séances attendu.');}else rows=tableEntries(raw);
 if(!rows.length||rows.length>366)throw Error('Import limité à 1–366 journées.');
 const seen=new Set(),entries=[];
 for(const [i,r] of rows.entries()){if(!r||typeof r.date!=='string'||typeof r.type!=='string'||typeof r.title!=='string'||typeof r.detail!=='string')throw Error('Séance '+(i+1)+' : date, type, title, detail requis.');
 const d=r.date.trim(),type=categories.find(c=>norm(c)===norm(r.type)),title=r.title.trim(),detail=r.detail.trim();
 if(!date(d))throw Error('Date invalide à la séance '+(i+1)+' : format AAAA-MM-JJ attendu.');
 if(!type)throw Error(d+' : catégorie inconnue (« '+r.type.slice(0,80)+' »).');
 if(!title||title.length>150||detail.length>4000)throw Error(d+' : titre (1–150 caractères) ou consignes (4 000 caractères maximum) invalides.');
 if(seen.has(d))throw Error(d+' : plusieurs séances le même jour. Regroupe-les dans les consignes sans en supprimer.');seen.add(d);entries.push({date:d,type,title,detail,base:null})}
 return entries.sort((a,b)=>a.date.localeCompare(b.date))
}
function preview(entries,existing,today){const dates=new Set(existing.map(r=>r.date)),max=shift(today,730);return entries.map(e=>({...e,status:e.date<today?'past':e.date>max?'far':dates.has(e.date)?'occupied':'new'}))}
root.ROAD_PLAN_IMPORT={parse,preview,categories,template,prompt,shift};
})(globalThis);
