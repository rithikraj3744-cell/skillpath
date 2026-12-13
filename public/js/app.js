import {certificatesView,mountCertificates,showCertificate} from './certificates.js';
import {mountSignup} from './signup-ui.js';
import {explorerHTML,mountExplorer} from './career-explorer.js';
import {landingHTML,mountLanding} from './landing.js';
import {mountRecovery} from './recovery-ui.js';
import {$,esc,logo,heading,empty,shell,toast,busy,installDialog,resetShell} from './ui.js';
import {initAuth,getUser,login,loginWithGoogle,register,logout,resetPassword,authError} from './auth.js';
import {api} from './api.js';
import {setup} from './setup.js';
import {helpView} from './help.js';
import * as learner from './learner.js';
import {adminView,mountAdmin,resetAdmin} from './admin.js';
let config=null,data=null,booting=true,loadError='',generation=0;
installDialog();
$('.skip-link').onclick=e=>{e.preventDefault();const target=$('#main-content')||$('#auth-form')||$('#app');target.setAttribute('tabindex','-1');target.focus();};
async function refresh(){const uid=getUser()?.uid;if(!uid)return;const fresh=await api('bootstrap');if(getUser()?.uid!==uid)return;data=fresh;loadError='';render();}
function authView(mode){const registering=mode==='register',reset=mode==='reset';$('#app').innerHTML=`<div class="auth-page auth-launch"><div class="auth-brand">${logo.replace('#dashboard','#home')}<a class="link" href="#help">Help & data use</a></div><div class="auth-layout"><section class="auth-story"><div class="eyebrow">YOUR NEXT CHAPTER STARTS HERE</div><h1>A clear path.<br>A more capable you.</h1><p>Choose your career direction. Learn with a connected roadmap, free resources, and AI guidance that responds to your progress.</p><figure class="auth-visual"><img src="/assets/learning-journey.webp" width="1536" height="1024" fetchpriority="high" alt="A student learning on a laptop beside an ascending path of connected skills"><figcaption>One skill today. More possibilities tomorrow.</figcaption></figure><div class="auth-features"><span>Explore career paths</span><span>Learn at your pace</span><span>See your progress</span></div></section><form class="card auth-form" id="auth-form"><h1>${reset?'Reset your password':registering?'Create your account':'Welcome back'}</h1><p>${reset?'We’ll send a password reset link to your email.':registering?'Start your personalized learning journey.':'Sign in to continue your learning journey.'}</p>${reset?'':'<button type="button" class="google-button" id="google-signin"><img src="/google.svg" width="20" height="20" alt="">Continue with Google</button><small class="google-note">Sign in or create an account with your Google account.</small><div class="auth-divider"><span>or continue with email</span></div>'}${registering?'<label class="field">Full name<input name="name" autocomplete="name" required maxlength="100"></label>':''}<label class="field">Email address<input name="email" type="email" autocomplete="email" required></label>${reset?'':`<label class="field">Password<input name="password" type="password" autocomplete="${registering?'new-password':'current-password'}" ${registering?'minlength="8"':''} required id="auth-password"></label><button class="password-toggle link" type="button" id="show-password" aria-controls="auth-password" aria-pressed="false">Show password</button>${registering?'<label class="field">Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" required></label><small>Use at least 8 characters. Keep this password unique.</small>':''}`}<p id="form-error" class="form-error" role="alert"></p><button class="primary">${reset?'Send reset link':registering?'Create account':'Sign in'}</button><div class="auth-links">${reset?'<a href="#login">Back to sign in</a>':registering?'<span>Already learning with us?</span> <a href="#login">Sign in</a>':'<a href="#reset">Forgot password?</a><a href="#register">Create account</a>'}</div></form></div></div>`;
 if(reset){mountRecovery(config);return;}
 const google=$('#google-signin');
 if(google)google.onclick=()=>busy(google,async()=>{try{const result=await loginWithGoogle();location.hash=result.isNewUser?'profile':'dashboard';}catch(error){throw new Error(authError(error));}});
 const toggle=$('#show-password');if(toggle)toggle.onclick=()=>{const input=$('#auth-password'),show=input.type==='password';input.type=show?'text':'password';toggle.textContent=show?'Hide password':'Show password';toggle.setAttribute('aria-pressed',String(show));};
 $('#auth-form').onsubmit=e=>{e.preventDefault();const form=Object.fromEntries(new FormData(e.target));busy(e.submitter,async()=>{try{if(reset){await resetPassword(form.email);toast('If this email is registered, a reset link will arrive shortly.');return;}if(registering){if(form.password!==form.confirmPassword)throw new Error('The passwords do not match.');await register(form.name,form.email,form.password);render();}else await login(form.email,form.password);location.hash='dashboard';}catch(error){throw new Error(authError(error));}});};
}
import {unlockView} from './admin-unlock.js';
let viewVersion=0,lockTimer;
function redirect(page){
 history.replaceState(null,'','#'+page);
 render();
}
async function render(approval=null){
 clearTimeout(lockTimer);
 const version=++viewVersion;
 resetAdmin();
 resetShell();
 const [rawPage,part]=(learner.activeAssessmentRoute()||location.hash.slice(1)).split('/');const page=rawPage||'dashboard';
 const restricted=page==='admin'||page==='setup'||page==='manage-certificate';
 if(restricted){
  document.title='SkillPath';
  $('#app').innerHTML='<div class="app-loading">Checking access…</div>';
  if(booting)return;
  const user=getUser();
  if(!user)return redirect('login');
  if(!user.emailVerified||loadError)return redirect('dashboard');
  if(!data)return;
  if(data.user?.uid!==user.uid||data.user.admin!==true)return redirect('dashboard');
  const hash=location.hash;
  const current=()=>version===viewVersion&&getUser()===user&&location.hash===hash;
  if(approval!==user){
   unlockView(user,()=>{if(current())render(user);});
   $('#unlock-logout').onclick=()=>logout().catch(e=>toast(e.message));
   return;
  }
  try{
   const session=await api('admin/session');
   if(!current())return;
   if(session?.admin!==true||session.uid!==user.uid)throw new Error('Access denied');
   lockTimer=setTimeout(()=>{if(current()){if($('#dialog')?.open)$('#dialog').close();render();}},15*60*1000);
   if(page==='manage-certificate'){showCertificate(part,true);return;}
   if(page==='setup'){
    document.title='Setup · SkillPath';
    $('#app').innerHTML=setup({...config,...session});
    return;
   }
  }catch{
   if(!current())return;
   data.user.admin=false;
   redirect('dashboard');
   toast('Unable to confirm administrator access. Sign in again.');
   return;
  }
 }
 document.title=({certificates:'Certificates',verify:'Verify Certificate',dashboard:'Dashboard',journey:'My Journey',graph:'Knowledge Graph',learning:'Learning Modules',assessment:'Assessments',profile:'My Profile',progress:'Progress',admin:'Admin Studio',help:'Help',register:'Create Account',login:'Sign In'}[page]||'Learning Workspace')+' · SkillPath';
 if(page==='home'||(!rawPage&&!getUser())){$('#app').innerHTML=landingHTML();document.title='SkillPath — Turn Your Potential Into Real Progress';mountLanding(part);return;}
 if(page==='verify'){showCertificate(part,false);return;}
 if(page==='help'){$('#app').innerHTML=helpView(!!getUser());return;}
 if(!config){$('#app').innerHTML='<div class="app-loading">Connecting to SkillPath…</div>';return;}
 if(!config.ready){$('#app').innerHTML='<main class="setup-page">SkillPath is not configured. Please contact the administrator.</main>';return;}
 if(booting){$('#app').innerHTML='<div class="app-loading">Restoring your session…</div>';return;}
 if(!getUser()){authView(['register','reset'].includes(page)?page:'login');return;}
 if(!getUser().emailVerified){document.title='Verify Email · SkillPath';mountSignup(config,refresh);return;}
 if(loadError){$('#app').innerHTML=`<div class="setup-page">${logo}${empty('We couldn’t load your workspace',esc(loadError),'<button class="primary" id="retry">Try again</button>')}<button class="secondary" id="error-signout">Sign out</button></div>`;$('#retry').onclick=e=>busy(e.currentTarget,refresh);$('#error-signout').onclick=()=>logout();return;}
 if(!data){$('#app').innerHTML='<div class="app-loading">Loading your learning workspace…</div>';return;}
 if((!data.profile.careerId&&!data.user.admin)||page==='careers'){document.title='Explore Careers · SkillPath';$('#app').innerHTML=explorerHTML(data);mountExplorer(data,refresh);return;}
 const allowed=['dashboard','journey','graph','learning','assessment','profile','progress','admin','certificates'];const route=allowed.includes(page)?page:'dashboard';
 const views={dashboard:learner.dashboard,journey:learner.journey,graph:learner.graph,learning:learner.learning,assessment:learner.assessment,profile:learner.profile,progress:learner.progress};
 const content=route==='certificates'?certificatesView():route==='admin'?adminView():(views[route]||learner.dashboard)(data,part);
 shell(data,route,content);$('#logout').onclick=()=>logout().catch(e=>toast(e.message));if(route==='certificates')mountCertificates(data).catch(e=>toast(e.message));else if(route==='admin'&&data.user.admin===true)mountAdmin();else learner.mountLearner(route,part,data,refresh,render).catch(e=>toast(e.message));
}
window.addEventListener('pagehide',()=>{
 if(/^#(admin|setup|manage-certificate)(\/|$)/.test(location.hash)){
  ++viewVersion;
  resetAdmin();
  if($('#dialog')?.open)$('#dialog').close();
  $('#app').replaceChildren();
 }
});
window.addEventListener('pageshow',event=>{if(event.persisted)render();});
window.addEventListener('admin-denied',()=>{
 if(!data)return;
 data.user.admin=false;
 if($('#dialog')?.open)$('#dialog').close();
 if(/^#(admin|setup|manage-certificate)(\/|$)/.test(location.hash))redirect('dashboard');
});
window.addEventListener('hashchange',()=>{if($('#dialog')?.open)$('#dialog').close();render();$('#main-content')?.focus({preventScroll:true});window.scrollTo(0,0);});
window.addEventListener('offline',()=>{document.body.classList.add('is-offline');toast('You are offline. Reconnect before saving or submitting an assessment.');});
window.addEventListener('online',()=>{document.body.classList.remove('is-offline');toast('Connection restored. You can try your last action again.');});
async function start(){render();try{const response=await fetch('/api/config',{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Server configuration could not be loaded.');config=await response.json();if(!config.ready){booting=false;render();return;}await initAuth(config.firebase,async user=>{const seq=++generation;data=null;loadError='';learner.clearLearner();resetAdmin();if($('#dialog').open)$('#dialog').close();booting=false;render();if(user?.emailVerified){try{const fresh=await api('bootstrap');if(seq===generation){data=fresh;render();}}catch(e){if(seq===generation){loadError=e.message;render();}}}});}catch(error){$('#app').innerHTML=`<div class="setup-page">${logo}${empty('Connection unavailable',esc(error.message),'<button class="primary" id="reload">Retry</button>')}</div>`;$('#reload').onclick=()=>location.reload();}}
start();
