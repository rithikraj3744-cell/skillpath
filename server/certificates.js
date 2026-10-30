import {must,clean,fingerprint} from './engine.js';
import {CERT_ABI} from '../public/js/certificate-abi.js';
const certStrip=x=>{const {_updateTime,...v}=x||{};return v;};
const certId=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const certHistoryId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(x);
const certEligible=h=>h?.completion==='submitted'&&h.passed===true&&h.questionCount===40&&Number.isFinite(h.score)&&h.score>=60&&!h.manualCorrectionId;
export const certificateEvidence=h=>({id:h.id,competencyId:h.competencyId,score:h.score,marks:h.marks,questionCount:h.questionCount,passed:h.passed,completion:h.completion,corrections:h.corrections||[],manualCorrectionId:h.manualCorrectionId||null});
export function certificateChainConfig(env){
 const address=env.CERTIFICATE_CONTRACT_ADDRESS||'',issuer=env.CERTIFICATE_ISSUER_ADDRESS||'';
 return {ready:/^0x[0-9a-fA-F]{40}$/.test(address)&&/^0x[0-9a-fA-F]{40}$/.test(issuer)&&/^https:\/\//.test(env.CERTIFICATE_RPC_URL||''),chainId:'0xaa36a7',network:'Sepolia testnet',address,issuer};
}
async function certRPC(env,method,params,fetcher){
 const r=await fetcher(env.CERTIFICATE_RPC_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 must(r.ok,'Blockchain service unavailable.',503);const b=await r.json();must(!b.error&&typeof b.result==='string','Blockchain service returned an invalid response.',503);return b.result;
}
export async function certificateChainProof(c,env,fetcher=fetch){
 const cfg=certificateChainConfig(env);if(!cfg.ready)return {status:'not-configured',network:cfg.network};
 try{
 const chain=await certRPC(env,'eth_chainId',[],fetcher);must(BigInt(chain)===11155111n,'Wrong network.',503);
 const block=await certRPC(env,'eth_blockNumber',[],fetcher);const confirmed='0x'+(BigInt(block)>2n?BigInt(block)-2n:0n).toString(16);
 const owner=await certRPC(env,'eth_call',[{to:cfg.address,data:CERT_ABI.issuer},confirmed],fetcher);
 must(/^0x[0-9a-f]{64}$/i.test(owner)&&owner.slice(-40).toLowerCase()===cfg.issuer.slice(2).toLowerCase(),'Issuer mismatch.',503);
 const proof=await certRPC(env,'eth_call',[{to:cfg.address,data:CERT_ABI.proofs+c.id},confirmed],fetcher);
 must(/^0x[0-9a-f]{128}$/i.test(proof),'Invalid contract response.',503);
 const digest=proof.slice(2,66).toLowerCase(),revoked=BigInt('0x'+proof.slice(66))!==0n;
 return {status:revoked?'revoked':/^0+$/.test(digest)?'pending':digest===c.digest?'anchored':'mismatch',network:cfg.network,contract:cfg.address,issuer:cfg.issuer,confirmedBlock:confirmed};
 }catch{return {status:'unavailable',network:cfg.network};}
}
export async function verifyCertificate(db,c,env={},fetcher=fetch){
 const [h,meta,progress]=await Promise.all([db.get(`users/${c.uid}/history/${c.historyId}`),db.get('metadata/corrections'),db.get(`progress/${c.uid}`)]);
 let status=c.revoked?'revoked':meta?.active||progress?.correctionPending?'under-review':!certEligible(h)?'invalidated':await fingerprint(certificateEvidence(h))!==c.evidenceHash?'superseded':'valid';
 if(await fingerprint(c.payload)!==c.digest)status='tampered';
 const chain=await certificateChainProof(c,env,fetcher);
 if(['revoked','mismatch'].includes(chain.status))status=chain.status==='revoked'?'revoked':'tampered';
 return {id:c.id,payload:c.payload,digest:c.digest,status,blockchain:chain,revocationReason:c.revoked?c.revocationReason:undefined};
}
export async function certificateRoute(path,body,{db,user,env={},fetcher=fetch}){
 if(path==='certificates/verify'){
 must(certId(body.id),'Invalid certificate ID.');const c=await db.get(`certificates/${body.id}`);must(c,'Certificate not found.',404);return verifyCertificate(db,c,env,fetcher);
 }
 if(path.startsWith('admin/'))must(user.admin,'Administrator access is required.',403);
 if(path==='certificates/list'){
 const page=await db.list(`users/${user.uid}/certificates`,{limit:100,pageToken:typeof body.pageToken==='string'?body.pageToken:''});
 const items=await Promise.all(page.items.map(async r=>{const c=await db.get(`certificates/${r.id}`);return c?{id:c.id,payload:c.payload,revoked:!!c.revoked}:null;}));return {items:items.filter(Boolean),nextPageToken:page.nextPageToken||null,chain:certificateChainConfig(env)};
 }
 if(path==='certificates/issue'){
 must(body.publicConsent===true,'Agree to sharing your certificate name and achievement before issuing.');must(certHistoryId(body.historyId),'Invalid attempt.');
 const hp=`users/${user.uid}/history/${body.historyId}`;
 const [h,profile,meta,progress]=await Promise.all([db.get(hp),db.get(`users/${user.uid}`),db.get('metadata/corrections'),db.get(`progress/${user.uid}`)]);
 must(!meta?.active&&!progress?.correctionPending,'Corrections are pending. Try after review completes.',409);must(certEligible(h),'A completed, passing 40-question assessment is required.',403);
 const evidenceHash=await fingerprint(certificateEvidence(h));const ip=`users/${user.uid}/certificateIssues/${body.historyId}`;const existing=await db.get(ip);
 if(existing?.evidenceHash===evidenceHash){const c=await db.get(`certificates/${existing.id}`);must(c&&!c.revoked,'This certificate was revoked. Contact an administrator.',409);return {id:c.id};}
 const comp=await db.get(`competencies/${h.competencyId}`);must(comp,'Competency no longer available.',409);
 const id=await fingerprint({random:crypto.randomUUID(),random2:crypto.randomUUID()});
 const payload={schema:'skillpath-competency-v1',id,issuer:'SkillPath',learnerName:clean(profile?.name||user.name||'Learner',100),competencyId:h.competencyId,competencyName:comp.name,score:h.score,passingScore:60,questionCount:40,assessedAt:h.createdAt,issuedAt:new Date().toISOString(),evidenceHash};
 const c={id,uid:user.uid,historyId:body.historyId,payload,digest:await fingerprint(payload),evidenceHash,revoked:false};
 await db.commit([db.write(`certificates/${id}`,c,null),db.write(`users/${user.uid}/certificates/${id}`,{id},null),db.write(ip,{id,evidenceHash},existing),db.write(hp,certStrip(h),h),db.write('metadata/corrections',certStrip(meta),meta),db.write(`progress/${user.uid}`,certStrip(progress),progress)]);
 return {id};
 }
 must(certId(body.id),'Invalid certificate ID.');const p=`certificates/${body.id}`,c=await db.get(p);must(c,'Certificate not found.',404);
 if(path==='admin/certificates/revoke'){
 const reason=clean(body.reason,500);must(reason.length>=5,'Give a revocation reason (at least 5 characters).');
 if(!c.revoked)await db.put(p,{...certStrip(c),revoked:true,revocationReason:reason,revokedAt:new Date().toISOString(),revokedBy:user.uid},c);
 return {revoked:true};
 }
 if(path==='admin/certificates/transaction'){
 const cfg=certificateChainConfig(env);must(cfg.ready,'Configure the Sepolia contract, issuer wallet and RPC URL first.',503);
 must(['anchor','revoke'].includes(body.action),'Choose anchor or revoke.');const action=body.action;
 if(action==='anchor'){const verified=await verifyCertificate(db,c,env,fetcher);must(verified.status==='valid','Only a current, valid certificate can be anchored.',409);must(!['anchored','revoked','mismatch','unavailable'].includes(verified.blockchain.status),'Check the existing blockchain proof before proceeding.',409);}
 else must(c.revoked,'Revoke the certificate in SkillPath first.',409);
 return {chainId:cfg.chainId,from:cfg.issuer,to:cfg.address,data:action==='anchor'?CERT_ABI.anchor+c.id+c.digest:CERT_ABI.revoke+c.id,value:'0x0'};
 }
 must(false,'API route not found.',404);
}
