import {confirmAdminIdentity} from './auth.js';
import {$,busy,esc,logo} from './ui.js';

export function unlockView(user,proceed){
 const providers=new Set(user.providerData.map(p=>p.providerId));
 const google=providers.has('google.com'),password=providers.has('password');
 $('#app').innerHTML=`<main class="setup-page">${logo}
 <section class="card" style="max-width:460px;margin:6vh auto;padding:28px">
 <h1>Confirm your identity</h1>
 <p>Verify ${esc(user.email)} to open administrator tools.</p>
 ${google?'<button class="google-button" id="confirm-google"><img src="/google.svg" alt="" width="20" height="20">Verify with Google</button>':''}
 ${password?'<form id="confirm-password"><label class="field">Password<input type="password" autocomplete="current-password" required></label><button type="submit" class="primary">Verify password</button></form>':''}
 ${!google&&!password?'<p>No supported sign-in method is linked. Contact the site owner.</p>':''}
 <p id="form-error" class="form-error" role="alert"></p>
 <a class="secondary" href="#dashboard">Back to dashboard</a>
 <button class="link" id="unlock-logout">Sign out</button>
 </section></main>`;
 const form=$('#confirm-password'),googleButton=$('#confirm-google');
 let pending=false;
 function check(button,method){
  if(pending)return;
  pending=true;
  busy(button,async()=>{
   const value=form?.querySelector('input').value;
   form?.reset();
   try{await confirmAdminIdentity(user,method,value);}
   catch{if(button.isConnected)throw new Error('Verification failed. Use the same account and try again.');return;}
   finally{pending=false;}
   if(button.isConnected)proceed();
  });
 }
 if(form)form.onsubmit=e=>{e.preventDefault();check(form.querySelector('button'),'password');};
 if(googleButton)googleButton.onclick=()=>check(googleButton,'google');
}
