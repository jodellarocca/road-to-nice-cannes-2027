(()=>{'use strict';
const $=i=>document.getElementById(i),priv=window.roadPrivate,api=window.ROAD_PLAN_IMPORT,box=$('planImportPreview'),source=$('planImportText'),file=$('planImportFile');
let account='',epoch=0,planning=[],loaded=false,busy=false,entries=null,notice='',reading=false;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),el=(tag,t,c)=>{const a=document.createElement(tag);if(t)a.textContent=t;if(c)a.className=c;return a};
const status={new:'À ajouter',occupied:'Date déjà occupée — exclue',past:'Date passée — exclue',far:'Au-delà de 2 ans — exclue'};
function render(){const ready=!!priv?.ready&&loaded&&!busy&&!reading;for(const id of ['planImportFile','planImportText','planImportAnalyze','planImportClear'])$(id).disabled=!ready;
 const rows=entries?api.preview(entries,planning,today()):[],fresh=rows.filter(r=>r.status==='new');
 $('planImportApply').hidden=!entries;$('planImportApply').disabled=!ready||!fresh.length||!$('planImportConfirm').checked;$('planImportConfirm').disabled=!ready||!fresh.length;$('planImportConsent').hidden=!entries;
 $('planImportStatus').textContent=notice||(!priv?.ready?'Connecte ton compte Google.':!loaded?'Chargement du planning individuel…':'Aucun programme n’est écrit sans prévisualisation et confirmation.');
 box.replaceChildren();if(!entries)return;box.append(el('strong',fresh.length+' journée(s) à ajouter · '+(rows.length-fresh.length)+' exclue(s)'));const list=el('div','','plan-import-list');for(const r of rows){const a=el('article','','team-item');a.append(el('small',r.date+' · '+status[r.status],r.status==='new'?'plan-import-new':'muted'),el('strong',r.title),el('small',r.type,'muted'));if(r.detail){const d=el('details');d.append(el('summary','Consignes'),el('p',r.detail));a.append(d)}list.append(a)}box.append(list)
}
function invalidate(){entries=null;$('planImportConfirm').checked=false;notice='';render()}
source.addEventListener('input',invalidate);
file.onchange=async()=>{if(!priv?.ready||!loaded||busy||reading)return;const f=file.files[0];if(!f)return;const v=epoch,acct=priv.account;source.value='';invalidate();reading=true;notice='Lecture locale…';render();try{let result;if(/\.(xlsx|docx|pdf)$/i.test(f.name)){result=await window.ROAD_PLAN_DOCUMENT.read(f)}else{if(!/\.(csv|tsv|txt|json|ics)$/i.test(f.name))throw Error('Format non pris en charge.');if(f.size>1500000)throw Error('Fichier trop volumineux.');result={text:await f.text(),structured:true}}if(v!==epoch||priv.account!==acct)return;source.value=result.text;notice=result.structured?'Fichier chargé. Lance la prévisualisation.':'Texte PDF extrait : mets-le au format des quatre colonnes avant de prévisualiser.'}catch(e){if(v===epoch)notice=e.message}finally{if(v===epoch){reading=false;file.value='';render()}}};
$('planImportAnalyze').onclick=()=>{if(!priv?.ready||!loaded||busy||reading)return;invalidate();try{entries=api.parse(source.value);notice='Vérifie chaque séance et les dates exclues.'}catch(e){notice=e.message}render()};
$('planImportConfirm').onchange=render;
$('planImportClear').onclick=()=>{source.value='';file.value='';invalidate()};
$('planImportTemplate').onclick=()=>{const blob=new Blob(['\uFEFF',api.template],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='road-modele-exemple.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
$('planImportCopy').onclick=async()=>{try{await navigator.clipboard.writeText(api.prompt);notice='Consigne copiée.'}catch{notice='Sélectionne et copie la consigne affichée.'}render()};
$('planImportPrompt').textContent=api.prompt;
$('planImportApply').onclick=async()=>{if(!priv?.ready||!loaded||busy||reading||!entries||!$('planImportConfirm').checked)return;
 const payload=api.preview(entries,planning,today()).filter(r=>r.status==='new').map(({status,...r})=>r),body=JSON.stringify({entries:payload});if(!payload.length)return;if(new TextEncoder().encode(body).length>1000000){notice='Programme trop volumineux. Divise-le en plusieurs imports.';render();return}
 if(!confirm('Ajouter '+payload.length+' journées libres à ton planning personnel ? Les autres dates ne seront pas modifiées.'))return;
 const acct=priv.account,v=epoch;busy=true;notice='Enregistrement du programme…';render();
 try{const r=await fetch('/api/plan-import',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-Road-Account':acct,'Content-Type':'application/json'},body}),x=await r.json();if(v!==epoch||priv.account!==acct)return;if(r.status===409){notice='Le planning a changé ou la session a expiré. Actualise puis prévisualise de nouveau.';entries=null;$('planImportConfirm').checked=false;loaded=false;$('googleRefresh').click();return}if(!r.ok||x.ok!==true||x.count!==payload.length)throw Error('Écriture non confirmée. Actualise ton planning avant de recommencer.');entries=null;$('planImportConfirm').checked=false;source.value='';loaded=false;notice=x.count+' journées enregistrées et vérifiées. Actualisation du planning…';$('googleRefresh').click()}
 catch(e){if(v===epoch){notice=e.message||'Import non confirmé. Actualise avant de réessayer.';entries=null;$('planImportConfirm').checked=false;loaded=false;$('googleRefresh').click()}}finally{if(v===epoch){busy=false;render()}}
};
function reset(){epoch++;account=priv?.account||'';planning=[];loaded=false;busy=reading=false;entries=null;source.value=file.value='';$('planImportConfirm').checked=false;notice='';render()}
document.addEventListener('road:private-state',()=>{if(!priv?.ready||account!==priv.account)reset();else render()});
document.addEventListener('road:plan-history',e=>{planning=Array.isArray(e.detail)?e.detail:[];loaded=true;$('planImportConfirm').checked=false;render()});
document.addEventListener('road:history-clear',reset);reset();
})();