(function(root){'use strict';
const categories=['Repos','Endurance','Sortie longue','Natation','Renforcement','Soutenu','Course officielle','Vélo','Football','Marche','Trail','Autre'];
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const signature=r=>[String(r.type??''),String(r.title??''),String(r.detail??'')];
const prompt='Agis comme mon coach sportif personnel Road 2027. Consulte uniquement mon carnet Google Sheets dont je te donne le lien. Lis Planning, Historique Garmin (historique multimarque), Récupération Garmin, Récupération manuelle si présente et Bilans coach. Demande-moi mon profil, mes objectifs chronométriques, mes disponibilités, mes autres sports et mon RPE si nécessaire. Vérifie la couverture des données ; distingue mesures et déclarations. Ne lis pas les onglets techniques, sauvegardes, clés ou notifications. Mes objectifs communs sont adidas 10K Paris le 23 mai 2027 et Nice–Cannes en novembre 2027 (date exacte à confirmer). Ne fixe pas un chrono à ma place. Propose un bilan hebdomadaire et des ajustements prudents et motivés, sans modifier directement le fichier. Si données insuffisantes, demande-moi les éléments manquants. Retourne les adaptations de séances futures déjà existantes dans un JSON strict {"entries":[{"date":"AAAA-MM-JJ","type":"Endurance","title":"Titre","detail":"Consignes","base":["catégorie actuelle","titre actuel","consignes actuelles"],"reason":"Justification précise"}]}. Copie base EXACTEMENT depuis les colonnes B, C et D du planning. Maximum 14 dates, de demain aux 28 prochains jours, uniquement des séances non réalisées, sans supprimer ni modifier une compétition officielle. Catégories permises : '+categories.join(', ')+'. Aucun changement avant ma validation dans Road 2027. Pour créer de nouvelles dates, utilise plutôt le module Importer mon programme.';
function parse(raw,planning,today){
 if(typeof raw!=='string'||raw.length>60000)throw Error('Proposition trop volumineuse.');
 let x;try{let s=raw.trim();if(s.startsWith('```'))s=s.split('\n').slice(1,-1).join('\n');x=JSON.parse(s)}catch{throw Error('Colle le JSON complet proposé par ton coach.')}
 if(!Array.isArray(x?.entries)||!x.entries.length||x.entries.length>14)throw Error('Proposition : 1 à 14 séances existantes.');
 const map=new Map(planning.map(r=>[r.date,r])),seen=new Set(),out=[];
 for(const a of x.entries){if(!a||!day(a.date)||a.date<=today||a.date>shift(today,28)||seen.has(a.date))throw Error('Date invalide, dupliquée ou hors des 28 prochains jours.');
 const r=map.get(a.date);if(!r||r.done||r.type==='Course officielle'||a.type==='Course officielle')throw Error(a.date+' : séance absente, réalisée ou compétition protégée.');
 if(!categories.includes(a.type)||typeof a.title!=='string'||!a.title.trim()||a.title.length>150||typeof a.detail!=='string'||a.detail.length>4000||typeof a.reason!=='string'||!a.reason.trim()||a.reason.length>600)throw Error(a.date+' : catégorie, titre, consignes ou justification invalides.');
 if(JSON.stringify(a.base)!==JSON.stringify(signature(r)))throw Error(a.date+' : programme de référence différent. Demande une proposition actualisée.');
 seen.add(a.date);if(JSON.stringify([a.type,a.title.trim(),a.detail.trim()])===JSON.stringify(a.base))continue;
 out.push({date:a.date,type:a.type,title:a.title.trim(),detail:a.detail.trim(),base:a.base,reason:a.reason.trim()});
 }
 if(!out.length)throw Error('Aucun changement proposé.');return out.sort((a,b)=>a.date.localeCompare(b.date))
}
root.ROAD_AI_COACH={parse,prompt,shift};
})(globalThis);
