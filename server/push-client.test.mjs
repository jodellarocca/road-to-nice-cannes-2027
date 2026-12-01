import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const script=readFileSync(new URL('../push-client.js',import.meta.url),'utf8');
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r))};
function fixture({permission='granted',serverActive=true}={}){
 const nodes=new Map(),events={},calls=[];let code=200,active=serverActive;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,hidden:false,dataset:{},addEventListener(){}});return nodes.get(id)};
 const sub={toJSON:()=>({endpoint:'https://web.push.apple.com/test',keys:{p256dh:'fake',auth:'fake'}}),unsubscribe:async()=>true};
 const reg={active:true,pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub}};
 const priv={account:'account-one',ready:true};
 const Notification={permission,requestPermission:async()=>Notification.permission};
 const navigator={serviceWorker:{getRegistration:async()=>reg,addEventListener(){}}};
 const window={roadPrivate:priv,PushManager:class{},Notification,isSecureContext:true};
 const document={getElementById:node,querySelector:()=>({textContent:'Interface 7.8'}),addEventListener:(name,fn)=>events[name]=fn};
 const fetch=async(url,opt)=>{calls.push({url,account:opt.headers['X-Road-Account']});let status=200,body={ok:true};if(url.endsWith('/config'))body={publicKey:'AA',schedulerConfigured:true};if(url.endsWith('/status'))body={ok:true,active,lastTest:'2026-12-01T10:00:00Z'};if(url.endsWith('/test')){status=code;body={ok:code===200,accepted:code===200}}if(url.endsWith('/subscribe')){active=true;body={ok:true,active:true}}if(url.endsWith('/unsubscribe'))active=false;return {status,ok:status===200,json:async()=>body}};
 vm.runInNewContext(script,{window,document,navigator,Notification,fetch,atob,Uint8Array,Date});
 return {node,events,priv,Notification,calls,setCode:c=>code=c};
}
test('push state is based on verified subscription, permission and current account',async()=>{const f=fixture();await settle();assert.equal(f.node('pushStateLabel').textContent,'Activées sur cet appareil');assert.equal(f.node('pushEnable').hidden,true);assert.equal(f.node('pushTest').disabled,false);assert.match(f.node('pushDiagnostic').textContent,/dernier essai de test/);f.setCode(429);await f.node('pushTest').onclick();assert.equal(f.node('pushStateLabel').textContent,'Activées sur cet appareil');assert.match(f.node('pushStatus').textContent,/une minute/);f.setCode(410);await f.node('pushTest').onclick();assert.equal(f.node('pushStateLabel').textContent,'État à vérifier');assert.equal(f.node('pushTest').disabled,true);f.priv.ready=false;f.priv.account='';f.events['road:private-state']();await settle();assert.equal(f.node('pushStateLabel').textContent,'Compte à connecter');assert.equal(f.node('pushDiagnostic').textContent,'');assert.equal(f.node('pushTest').disabled,true)});
test('blocked system permission is never displayed as active, even with a registered subscription',async()=>{const f=fixture({permission:'denied'});await settle();assert.equal(f.node('pushStateLabel').textContent,'Autorisation refusée');assert.equal(f.node('pushEnable').disabled,true);assert.equal(f.node('pushTest').disabled,true)});
