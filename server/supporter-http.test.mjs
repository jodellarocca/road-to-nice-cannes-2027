import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {once} from 'node:events';
test('real HTTP role boundary: supporter cookie cannot access athlete API or write',async()=>{
 const secret='fixture-secret-not-a-real-credential-12345',origin='https://road.example.test';
 Object.assign(process.env,{PORT:'0',APP_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture',SESSION_SECRET:secret,ROAD_ACCOUNTS_JSON:JSON.stringify({'a@gmail.com':'a'.repeat(25),'b@gmail.com':'b'.repeat(25)}),GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',client_email:'fixture@example.test',private_key:'not-used'}),ROAD_TEAM_JSON:JSON.stringify(['a@gmail.com','b@gmail.com']),ROAD_SUPPORTERS_JSON:JSON.stringify(['fan@gmail.com'])});
 const {start}=await import('./server.mjs');const server=start();if(!server.listening)await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 const cookie=email=>{const body=Buffer.from(JSON.stringify({kind:'session',email,sub:'fixture',exp:Date.now()+60000})).toString('base64url');return '__Host-road_session='+body+'.'+createHmac('sha256',secret).update(body).digest('base64url')};
 const request=(path,email,method='GET')=>fetch(base+path,{method,redirect:'manual',headers:{...(email?{cookie:cookie(email)}:{}),origin,'content-type':'application/json'},...(method==='POST'?{body:'{}'}:{})});
 try{
  assert.equal((await request('/api/supporter')).status,401);assert.equal((await request('/api/supporter','a@gmail.com')).status,403);
  for(const path of ['/api/session','/api/carnet','/api/team','/api/coach-link','/api/sheets/values/Planning%21A1%3AG','/api/plan','/api/plan-import','/api/coach-adjust','/api/plan-day','/api/sport-import','/api/manual-recovery','/api/ideas','/api/push/subscription'])for(const method of ['GET','POST'])assert.equal((await request(path,'fan@gmail.com',method)).status,403,path+' '+method);
  assert.equal((await request('/api/supporter','fan@gmail.com','POST')).status,405);assert.equal((await request('/api/session','a@gmail.com')).status,200);assert.equal((await request('/api/session','unknown@gmail.com')).status,401);const redirect=await request('/','fan@gmail.com');assert.equal(redirect.status,303);assert.equal(redirect.headers.get('location'),'/supporter');
  assert.equal((await request('/auth/logout','fan@gmail.com','POST')).status,200);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
