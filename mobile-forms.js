(()=>{'use strict';
// Only short, explicitly selected single-choice fields. The original form control
// owns validation, values and change events. Native select remains the fallback.
const entries=[];
function enhance(select){const label=select.closest('label');if(!label||select.multiple||select.required||select.options.length<2||select.options.length>8||Array.from(select.options).some(o=>o.disabled||o.hidden||!o.value))return;
 const group=document.createElement('div');group.className='road-choice-grid';group.setAttribute('role','group');const text=Array.from(label.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim();group.setAttribute('aria-label',text||'Choix');if(Array.from(select.options).some(o=>o.text.length>35))group.dataset.columns='one';const buttons=[];
 function sync(){const disabled=select.disabled||!!select.closest('[inert]')||!!select.closest('fieldset[disabled]');for(const b of buttons){if(b.disabled!==disabled)b.disabled=disabled;const pressed=String(select.value===b.dataset.value);if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)}const hidden=label.hidden||select.hidden;if(group.hidden!==hidden)group.hidden=hidden}
 for(const option of select.options){const b=document.createElement('button');b.type='button';b.dataset.value=option.value;const t=document.createElement('span');t.textContent=option.text;const mark=document.createElement('span');mark.textContent='✓';mark.className='road-choice-mark';mark.setAttribute('aria-hidden','true');b.append(t,mark);b.onclick=()=>{if(b.disabled)return;select.value=option.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));sync()};buttons.push(b);group.append(b)}
 label.after(group);select.classList.add('road-choice-source');select.tabIndex=-1;select.setAttribute('aria-hidden','true');label.addEventListener('click',e=>{if(e.target===label){e.preventDefault();(buttons.find(b=>b.dataset.value===select.value)||buttons[0]).focus()}});select.addEventListener('change',sync);select.addEventListener('input',sync);select.form?.addEventListener('reset',()=>setTimeout(sync,0));new MutationObserver(sync).observe(select,{attributes:true,attributeFilter:['disabled','hidden']});sync();entries.push(sync);
}
document.querySelectorAll('select[data-road-choice]').forEach(enhance);
function refresh(){for(const sync of entries)sync()}
for(const event of ['road:private-state','road:history-clear','road:activities','road:plan-history','visibilitychange'])document.addEventListener(event,refresh);
window.addEventListener('hashchange',refresh);setInterval(()=>{if(!document.hidden)refresh()},500);
})();
