(()=>{'use strict';
// Only short, explicitly selected single-choice fields. The original form control
// owns validation, values and change events. Native select remains the fallback.
const entries=[];
const glyphs={
 run:'<circle cx="16" cy="4" r="2"/><path d="m12 22 3-7-4-4 3-4 3 4 4 1M3 19l5-1 3-5M4 10l5-3 4 1"/>',
 walk:'<circle cx="13" cy="4" r="2"/><path d="m12 22 1-7-4-4 2-4 4 5 4 1M5 22l4-7M5 12l4-5"/>',
 swim:'<path d="M2 18c2-3 4 3 6 0s4 3 6 0 4 3 8 0M2 22c2-3 4 3 6 0s4 3 6 0 4 3 8 0M5 14l5-4 4 3m-4-3 4-5 5 2"/><circle cx="19" cy="12" r="2"/>',
 bike:'<circle cx="5" cy="17" r="4"/><circle cx="19" cy="17" r="4"/><path d="m5 17 5-9 5 9H5m10 0 3-12h-3M8 8h4"/>',
 strength:'<path d="m8 16 8-8M3 12l9 9M12 3l9 9M5 10l9 9M10 5l9 9"/>',
 trail:'<path d="M2 20 9 7l4 7 3-5 6 11ZM7 11l2 2 2-2"/>',
 shoe:'<path d="M3 6v10l3 3h15v-4l-7-3-3-6-4 5-4-5ZM3 16h18M11 10l3 1M10 13l3 1"/>',
 watch:'<rect x="7" y="6" width="10" height="12" rx="3"/><path d="m9 6 1-4h4l1 4M9 18l1 4h4l1-4M12 9v3l2 1"/>',
 drink:'<path d="M9 2h6v4l3 3v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9l3-3ZM6 12h12M6 17h12"/>',
 fuel:'<path d="M7 3h10l2 18H5L7 3ZM7 7h10m-3 3-4 5h4l-2 3"/>',
 food:'<path d="M7 3v7a3 3 0 0 0 6 0V3m-3 0v19M20 3c-3 3-4 7-4 11h4m0-11v19"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 race:'<path d="M5 22V3h14l-3 5 3 5H5M5 8h11"/>',
 test:'<path d="M8 3h8v4H8zM7 5H4v17h16V5h-3M8 13l3 3 5-5"/>',
 coach:'<circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3M17 3l2-1 2 1v3"/>',
 mixed:'<path d="M3 12h18m-4-4 4 4-4 4M7 4 3 8l4 4"/>',
 self:'<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6ZM8 12l3 3 5-6"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 review:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
 other:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
};
function iconKind(select,option){const v=option.value.toLowerCase(),name=select.name;if(name==='sport'||name==='type'){if(/trail/.test(v)&&!/chaussures/.test(v))return 'trail';if(/chaussures/.test(v))return 'shoe';if(/running|course/.test(v))return 'run';if(/walking|marche/.test(v))return 'walk';if(/cycling|vélo|cyclisme/.test(v))return 'bike';if(/swimming|natation/.test(v))return 'swim';if(/strength|renforcement/.test(v))return 'strength';if(/montre/.test(v))return 'watch';if(/triathlon/.test(v))return 'race'}if(name==='km')return 'target';if(name==='mode')return ({coach:'coach',mixed:'mixed',self:'self'})[v]||'other';if(name==='kind'){if(v==='race')return 'race';if(v==='test')return 'test';if(/boisson|électrolytes/.test(v))return 'drink';if(/gel|compote|barre/.test(v))return 'fuel';if(/aliment/.test(v))return 'food'}if(['tested','taste','tolerance'].includes(name)){if(/^(bonne?|bien toléré)$/.test(v))return 'check';if(/à revoir|mauvaise|déplaisant|moyenn?e?$/.test(v))return 'review'}return 'other'}
function choiceIcon(kind){const shell=document.createElement('span');shell.className='road-choice-icon';shell.setAttribute('aria-hidden','true');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.innerHTML=glyphs[kind]||glyphs.other;shell.append(svg);return shell}
function enhance(select){const label=select.closest('label');if(!label||select.multiple||select.required||select.options.length<2||select.options.length>8||Array.from(select.options).some(o=>o.disabled||o.hidden||!o.value))return;
 const group=document.createElement('div');group.className='road-choice-grid road-illustrated-choices';group.setAttribute('role','group');const text=Array.from(label.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim();group.setAttribute('aria-label',text||'Choix');if(Array.from(select.options).some(o=>o.text.length>35))group.dataset.columns='one';const buttons=[];
 function sync(){const disabled=select.disabled||!!select.closest('[inert]')||!!select.closest('fieldset[disabled]');for(const b of buttons){if(b.disabled!==disabled)b.disabled=disabled;const pressed=String(select.value===b.dataset.value);if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)}const hidden=label.hidden||select.hidden;if(group.hidden!==hidden)group.hidden=hidden}
 for(const option of select.options){const b=document.createElement('button');b.type='button';b.dataset.value=option.value;const t=document.createElement('span');t.className='road-choice-name';t.textContent=option.text;const mark=document.createElement('span');mark.textContent='✓';mark.className='road-choice-mark';mark.setAttribute('aria-hidden','true');b.append(choiceIcon(iconKind(select,option)),t,mark);b.onclick=()=>{if(b.disabled)return;select.value=option.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));sync()};buttons.push(b);group.append(b)}
 label.after(group);select.classList.add('road-choice-source');select.tabIndex=-1;select.setAttribute('aria-hidden','true');label.addEventListener('click',e=>{if(e.target===label){e.preventDefault();(buttons.find(b=>b.dataset.value===select.value)||buttons[0]).focus()}});select.addEventListener('change',sync);select.addEventListener('input',sync);select.form?.addEventListener('reset',()=>setTimeout(sync,0));new MutationObserver(sync).observe(select,{attributes:true,attributeFilter:['disabled','hidden']});sync();entries.push(sync);
}
document.querySelectorAll('select[data-road-choice]').forEach(enhance);
function refresh(){for(const sync of entries)sync()}
for(const event of ['road:private-state','road:history-clear','road:activities','road:plan-history','visibilitychange'])document.addEventListener(event,refresh);
window.addEventListener('hashchange',refresh);setInterval(()=>{if(!document.hidden)refresh()},500);
})();
