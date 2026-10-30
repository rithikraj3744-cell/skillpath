import test from 'node:test';
import assert from 'node:assert/strict';
import {AppError,fingerprint} from '../server/engine.js';
import {certificateRoute,certificateChainProof} from '../server/certificates.js';
import {CERT_ABI} from '../public/js/certificate-abi.js';
class DB{
 constructor(){this.docs=new Map();this.serial=0;}
 async get(p){return structuredClone(this.docs.get(p)||null);}
 async list(p,{limit=100,pageToken=''}={}){let rows=[...this.docs].filter(([k])=>k.startsWith(p+'/')&&k.split('/').length===p.split('/').length+1).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>k>pageToken);let chunk=rows.slice(0,limit);return {items:chunk.map(([k,v])=>({...structuredClone(v),id:k.split('/').pop()})),nextPageToken:rows.length>limit?chunk.at(-1)[0]:null};}
 async all(p){return (await this.list(p,{limit:10000})).items;}
 write(p,data,previous){return {p,data,previous};}
 async commit(ws){for(const w of ws){const c=this.docs.get(w.p);if(w.previous!==undefined&&(w.previous===null?!!c:w.previous._updateTime!==c?._updateTime))throw new AppError(409,'Concurrent update');}for(const w of ws)this.docs.set(w.p,{...structuredClone(w.data),_updateTime:String(++this.serial)});}
 async put(p,d,old){return this.commit([this.write(p,d,old)]);}
}

const learner={uid:'alice',name:'Alice',admin:false};
const admin={uid:'admin',admin:true};
async function fixture(){const db=new DB();await db.put('users/alice',{name:'Alice'});await db.put('competencies/js',{name:'JavaScript'});await db.put('users/alice/history/attempt1',{id:'attempt1',competencyId:'js',score:75,marks:30,passed:true,completion:'submitted',questionCount:40,createdAt:'2026-10-01T00:00:00Z'});return db;}
const call=(db,path,body={},user=learner)=>certificateRoute(path,body,{db,user});
const issue=db=>call(db,'certificates/issue',{historyId:'attempt1',publicConsent:true});
test('issues one credential per evidence version and public verification excludes private identifiers',async()=>{
 const db=await fixture(),a=await issue(db),b=await issue(db);assert.equal(a.id,b.id);
 const verified=await call(db,'certificates/verify',{id:a.id},null);assert.equal(verified.status,'valid');assert.equal(verified.blockchain.status,'not-configured');assert.equal(verified.payload.learnerName,'Alice');assert.equal(verified.uid,undefined);assert.equal(verified.historyId,undefined);assert.equal(verified.payload.email,undefined);
 assert.equal((await call(db,'certificates/list')).items.length,1);assert.equal((await call(db,'certificates/list',{}, {uid:'bob'})).items.length,0);
});
test('rejects fabricated, failing, interrupted and foreign assessment claims',async()=>{
 const db=await fixture();await assert.rejects(call(db,'certificates/issue',{historyId:'attempt1',publicConsent:false}));
 await assert.rejects(call(db,'certificates/issue',{historyId:'../alice',publicConsent:true}));
 await assert.rejects(call(db,'certificates/issue',{historyId:'attempt1',publicConsent:true},{uid:'bob'}),e=>e.status===403);
 for(const patch of [{passed:false},{completion:'exit-limit'},{questionCount:39},{score:59},{manualCorrectionId:'review'}]){const old=await db.get('users/alice/history/attempt1');await db.put('users/alice/history/attempt1',{...old,...patch});await assert.rejects(issue(db),e=>e.status===403);await db.put('users/alice/history/attempt1',old);}
});
test('corrections suspend and supersede old certificates, and tampering fails verification',async()=>{
 const db=await fixture(),{id}=await issue(db);await db.put('metadata/corrections',{active:'job'});assert.equal((await call(db,'certificates/verify',{id})).status,'under-review');await assert.rejects(issue(db),e=>e.status===409);await db.put('metadata/corrections',{});
 const h=await db.get('users/alice/history/attempt1');await db.put('users/alice/history/attempt1',{...h,score:80});assert.equal((await call(db,'certificates/verify',{id})).status,'superseded');assert.notEqual((await issue(db)).id,id);
 const c=await db.get('certificates/'+id);await db.put('certificates/'+id,{...c,payload:{...c.payload,learnerName:'Mallory'}});assert.equal((await call(db,'certificates/verify',{id})).status,'tampered');
});
test('only administrators revoke or prepare blockchain transactions',async()=>{
 const db=await fixture(),{id}=await issue(db);await assert.rejects(call(db,'admin/certificates/revoke',{id,reason:'Invalid result'}),e=>e.status===403);await assert.rejects(call(db,'admin/certificates/transaction',{id}),e=>e.status===403);await call(db,'admin/certificates/revoke',{id,reason:'Invalid result'},admin);assert.equal((await call(db,'certificates/verify',{id})).status,'revoked');await assert.rejects(issue(db),e=>e.status===409);
});
test('blockchain verification checks chain, configured issuer, confirmation block and matching digest',async()=>{
 const c={id:'a'.repeat(64),digest:'b'.repeat(64)},issuer='0x'+'1'.repeat(40),env={CERTIFICATE_RPC_URL:'https://rpc.example',CERTIFICATE_CONTRACT_ADDRESS:'0x'+'2'.repeat(40),CERTIFICATE_ISSUER_ADDRESS:issuer};
 let bad=false,revoked=false,wrongIssuer=false;
 const rpc=async(_url,opts)=>{const q=JSON.parse(opts.body);let result;if(q.method==='eth_chainId')result=bad?'0x1':'0xaa36a7';else if(q.method==='eth_blockNumber')result='0x10';else {assert.equal(q.params[1],'0xe');result=q.params[0].data===CERT_ABI.issuer?'0x'+'0'.repeat(24)+(wrongIssuer?'3'.repeat(40):issuer.slice(2)):'0x'+c.digest+'0'.repeat(63)+(revoked?'1':'0');}return {ok:true,json:async()=>({result})};};
 assert.equal((await certificateChainProof(c,env,rpc)).status,'anchored');revoked=true;assert.equal((await certificateChainProof(c,env,rpc)).status,'revoked');bad=true;assert.equal((await certificateChainProof(c,env,rpc)).status,'unavailable');bad=false;wrongIssuer=true;assert.equal((await certificateChainProof(c,env,rpc)).status,'unavailable');
});

test('public verification API requires no login; issuance API requires login',async()=>{
 const {handleAPI}=await import('../server/api.js');const db=await fixture(),{id}=await issue(db);
 const env=Object.fromEntries(['FIREBASE_PROJECT_ID','FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_APP_ID','FIREBASE_SERVICE_ACCOUNT_JSON'].map(k=>[k,'test']));
 const deps={db,verify:async()=>{throw new AppError(401,'Sign in');}};
 const v=await handleAPI(new Request('https://skillpath.test/api/certificates/verify?id='+id),env,deps);assert.equal(v.status,200);assert.equal((await v.json()).status,'valid');
 const i=await handleAPI(new Request('https://skillpath.test/api/certificates/issue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({historyId:'attempt1',publicConsent:true})}),env,deps);assert.equal(i.status,401);
});

test('chain absence, digest mismatch, and RPC failure are never labelled anchored',async()=>{
 const c={id:'a'.repeat(64),digest:'b'.repeat(64)},issuer='0x'+'1'.repeat(40),env={CERTIFICATE_RPC_URL:'https://rpc.example',CERTIFICATE_CONTRACT_ADDRESS:'0x'+'2'.repeat(40),CERTIFICATE_ISSUER_ADDRESS:issuer};
 const rpc=digest=>async(_url,opts)=>{const q=JSON.parse(opts.body);const result=q.method==='eth_chainId'?'0xaa36a7':q.method==='eth_blockNumber'?'0x10':q.params[0].data===CERT_ABI.issuer?'0x'+'0'.repeat(24)+issuer.slice(2):'0x'+digest+'0'.repeat(64);return {ok:true,json:async()=>({result})};};
 assert.equal((await certificateChainProof(c,env,rpc('0'.repeat(64)))).status,'pending');
 assert.equal((await certificateChainProof(c,env,rpc('c'.repeat(64)))).status,'mismatch');
 assert.equal((await certificateChainProof(c,env,async()=>{throw new Error('offline');})).status,'unavailable');
});
test('only verified authenticated users can issue through the API',async()=>{
 const {handleAPI}=await import('../server/api.js');const db=await fixture();
 const env=Object.fromEntries(['FIREBASE_PROJECT_ID','FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_APP_ID','FIREBASE_SERVICE_ACCOUNT_JSON'].map(k=>[k,'test']));
 const request=()=>new Request('https://skillpath.test/api/certificates/issue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({historyId:'attempt1',publicConsent:true})});
 assert.equal((await handleAPI(request(),env,{db,verify:async()=>({...learner,emailVerified:false})})).status,403);
 assert.equal((await handleAPI(request(),env,{db,verify:async()=>({...learner,emailVerified:true})})).status,200);
});
test('anchor transaction contains only identifier and digest and revocation requires local revocation',async()=>{
 const db=await fixture(),{id}=await issue(db),c=await db.get('certificates/'+id),issuer='0x'+'1'.repeat(40),env={CERTIFICATE_RPC_URL:'https://rpc.example',CERTIFICATE_CONTRACT_ADDRESS:'0x'+'2'.repeat(40),CERTIFICATE_ISSUER_ADDRESS:issuer};
 const fetcher=async(_url,opts)=>{const q=JSON.parse(opts.body);return {ok:true,json:async()=>({result:q.method==='eth_chainId'?'0xaa36a7':q.method==='eth_blockNumber'?'0x10':q.params[0].data===CERT_ABI.issuer?'0x'+'0'.repeat(24)+issuer.slice(2):'0x'+'0'.repeat(128)})};};
 const ctx={db,user:admin,env,fetcher};
 const tx=await certificateRoute('admin/certificates/transaction',{id,action:'anchor'},ctx);
 assert.equal(tx.data,CERT_ABI.anchor+id+c.digest);assert.equal(tx.value,'0x0');assert.equal(tx.from,issuer);
 await assert.rejects(certificateRoute('admin/certificates/transaction',{id,action:'revoke'},ctx),e=>e.status===409);
 await call(db,'admin/certificates/revoke',{id,reason:'Evidence invalidated'},admin);
 assert.equal((await certificateRoute('admin/certificates/transaction',{id,action:'revoke'},ctx)).data,CERT_ABI.revoke+id);
 await assert.rejects(certificateRoute('admin/certificates/transaction',{id,action:'anchor'},ctx),e=>e.status===409);
});
