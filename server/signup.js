import {AppError,must} from './engine.js';
import {configuration,serviceToken} from './firebase.js';
const hex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hash(secret,value){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value))));}
function equal(a,b){if(typeof a!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function code(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294000000);return String(n%1000000).padStart(6,'0');}
export async function handleSignup(path,body,env,db,user,deps={}){
 must(['signup/start','signup/verify'].includes(path),'API route not found.',404);
 if(user.emailVerified)return {verified:true};
 must(user.email,'An email address is required.',400);
 must(configuration(env).recoveryConfigured,'Email verification is not configured. Contact the administrator to enable signup email codes.',503);
 const now=(deps.now||Date.now)(),secret=env.RECOVERY_SECRET,fetcher=deps.fetcher||fetch;
 const emailHash=await hash(secret,'signup-email|'+user.email.toLowerCase());
 const recordPath='signupChallenges/'+user.uid,ratePath='signupLimits/'+emailHash;
 const [record,rate]=await Promise.all([db.get(recordPath),db.get(ratePath)]);
 if(path==='signup/start'){
  const globalPath='signupLimits/global_'+Math.floor(now/86400000),global=await db.get(globalPath);
  const count=rate?.windowEnds>now?rate.count:0;
  must(!rate||now-rate.lastSent>=60000,'Wait 60 seconds before requesting another code.',429);
  must(count<5&&(global?.count||0)<100,'Email verification request limit reached. Please try later.',429);
  const challengeId=crypto.randomUUID(),otp=code();
  const next={challengeId,emailHash,status:'pending',attempts:0,expiresAt:now+600000,codeHash:await hash(secret,'signup|'+user.uid+'|'+challengeId+'|'+otp)};
  await db.commit([db.write(recordPath,next,record),db.write(ratePath,{count:count+1,lastSent:now,windowEnds:count?rate.windowEnds:now+3600000},rate),db.write(globalPath,{count:(global?.count||0)+1},global)]);
  try{
   const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.RESEND_API_KEY,'Idempotency-Key':challengeId},body:JSON.stringify({from:env.RECOVERY_FROM_EMAIL,to:[user.email],subject:'Verify your SkillPath account',text:`Your SkillPath signup code is ${otp}. It expires in 10 minutes. Never share it. If you did not create this account, ignore this email.`}),signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw new Error('mail');
  }catch{const current=await db.get(recordPath);if(current?.challengeId===challengeId)await db.put(recordPath,{...current,status:'failed',codeHash:''},current);throw new AppError(503,'Could not send your verification code. Please try again in 60 seconds.');}
  return {challengeId,expiresIn:600,resendAfter:60};
 }
 must(record&&record.emailHash===emailHash&&record.challengeId===body.challengeId&&record.expiresAt>now,'Code expired or replaced. Request a new code.');
 must(record.status==='pending'&&record.attempts<5,'Code already used or locked. Request a new code.');
 const otp=typeof body.code==='string'?body.code.trim():'';
 const valid=/^\d{6}$/.test(otp)&&equal(record.codeHash,await hash(secret,'signup|'+user.uid+'|'+record.challengeId+'|'+otp));
 if(!valid){await db.put(recordPath,{...record,attempts:record.attempts+1,status:record.attempts+1>=5?'locked':'pending'},record);throw new AppError(400,'Incorrect code. Maximum five attempts per code.');}
 // Reserve single use before the external Firebase mutation. A concurrent resend or verify conflicts.
 await db.put(recordPath,{...record,status:'verifying',codeHash:''},record);
 try{
  const token=await (deps.serviceToken||serviceToken)(env,'https://www.googleapis.com/auth/identitytoolkit');
  const r=await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({localId:user.uid,email:user.email,emailVerified:true}),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw new Error('firebase');
 }catch{throw new AppError(503,'Verification could not be confirmed. Refresh your session or request a new code.');}
 const current=await db.get(recordPath);if(current?.challengeId===record.challengeId)await db.put(recordPath,{status:'used',expiresAt:now,emailHash},current);
 return {verified:true};
}
