import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAPI} from '../server/api.js';
import {verifyUser} from '../server/firebase.js';
const env={FIREBASE_PROJECT_ID:'test',FIREBASE_API_KEY:'test',FIREBASE_AUTH_DOMAIN:'test',FIREBASE_APP_ID:'app',FIREBASE_SERVICE_ACCOUNT_JSON:'{}',ADMIN_UIDS:'first, owner'};
const call=(path,user,method='GET')=>handleAPI(new Request('https://local.test/api/'+path,{method,...(method==='GET'?{}:{headers:{'content-type':'application/json'},body:'{}'})}),env,{db:{},...(user?{verify:async()=>user}:{})});
test('every admin route rejects signed-out, unverified and non-admin users before dispatch',async()=>{
 for(const path of ['admin/session','admin/data','admin/seed','admin/questions/import','admin/quality/list','admin/corrections/preview','admin/certificates/transaction','admin/certificates/revoke','admin/unknown']){
  const method=['admin/session','admin/data'].includes(path)?'GET':'POST';
  assert.equal((await call(path,null,method)).status,401);
  for(const user of [{admin:true,emailVerified:false},{admin:false,emailVerified:true},{admin:'true',emailVerified:true}])
   assert.equal((await call(path,user,method)).status,403,path);
 }
});
test('only verified admins receive setup status and their own session identity',async()=>{
 const config=await (await call('config')).json();
 assert.deepEqual(Object.keys(config).sort(),['firebase','ready','recoveryConfigured']);
 const result=await call('admin/session',{uid:'owner',emailVerified:true,admin:true,authTime:Math.floor(Date.now()/1000)});
 assert.equal(result.headers.get('cache-control'),'no-store');
 assert.deepEqual(await result.json(),{uid:'owner',admin:true,adminConfigured:true,aiConfigured:false});
});
test('verified account lookup enforces revocation time and exact server UID membership',async()=>{
 const lookup=(uid,auth_time)=>verifyUser(new Request('https://local.test',{headers:{authorization:'Bearer x.'+Buffer.from(JSON.stringify({sub:uid,aud:'test',iss:'https://securetoken.google.com/test',auth_time})).toString('base64url')+'.x'}}),env,async()=>Response.json({users:[{localId:uid,validSince:'100',emailVerified:true}]}));
 for(const time of [99,undefined])await assert.rejects(lookup('owner',time),e=>e.status===401);
 assert.equal((await lookup('owner',100)).admin,true);
 assert.equal((await lookup('own',100)).admin,false);
});
test('saved admin sessions must have recent Firebase authentication for reads and writes',async()=>{
 for(const authTime of [undefined,Math.floor(Date.now()/1000)-901,Math.floor(Date.now()/1000)+90]){
  const user={uid:'owner',emailVerified:true,admin:true,authTime};
  for(const path of ['admin/session','admin/data','admin/seed','admin/certificates/revoke']){
   assert.equal((await call(path,user,path.endsWith('seed')||path.endsWith('revoke')?'POST':'GET')).status,401);
  }
 }
});
