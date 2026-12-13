import {startGoogleSignIn} from './google-auth.js';
let sdk,auth;
export async function initAuth(config,callback){
 const [app,authSDK]=await Promise.all([import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js')]);
 sdk=authSDK;auth=sdk.getAuth(app.initializeApp(config));await sdk.setPersistence(auth,sdk.browserLocalPersistence);sdk.onAuthStateChanged(auth,callback);
}
export const getUser=()=>auth?.currentUser||null;
export const getToken=async()=>auth?.currentUser?auth.currentUser.getIdToken():null;
export async function login(email,password){return sdk.signInWithEmailAndPassword(auth,email,password);}
export function loginWithGoogle(){return startGoogleSignIn(sdk,auth);}
export async function register(name,email,password){const result=await sdk.createUserWithEmailAndPassword(auth,email,password);await sdk.updateProfile(result.user,{displayName:name});return result;}
export const logout=()=>sdk.signOut(auth);
export const resetPassword=email=>sdk.sendPasswordResetEmail(auth,email);
export function authError(error){const messages={'auth/invalid-credential':'Email or password is incorrect.','auth/email-already-in-use':'This email is already registered. Please sign in.','auth/weak-password':'Use at least 8 characters for your password.','auth/invalid-email':'Enter a valid email address.','auth/too-many-requests':'Too many attempts. Please wait and try again.','auth/network-request-failed':'Unable to connect. Check your internet connection.','auth/operation-not-allowed':'This sign-in method is not enabled. Ask the administrator to enable it in Firebase Authentication.', 'auth/popup-blocked':'Your browser blocked Google sign-in. Allow pop-ups for this site and try again.', 'auth/popup-closed-by-user':'Google sign-in was cancelled. Try again when you are ready.', 'auth/cancelled-popup-request':'A sign-in window is already open. Complete it or try again.', 'auth/account-exists-with-different-credential':'This email uses another sign-in method. Sign in using that method to access your existing account.', 'auth/user-disabled':'This account is disabled. Contact your course administrator.','auth/unauthorized-domain':'Add this website domain to Firebase Authentication’s authorized domains.'};return messages[error.code]||error.message||'Unable to sign in. Try again.';}

export async function reloadUser(){await sdk.reload(auth.currentUser);await auth.currentUser.getIdToken(true);return auth.currentUser;}

// Refreshing an ID token alone does not prove the account holder is present.
export async function confirmAdminIdentity(user,method,password){
 if(!user||user!==getUser())throw new Error('Sign in again.');
 if(method==='google'){
  const provider=new sdk.GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account',login_hint:user.email});
  await sdk.reauthenticateWithPopup(user,provider);
 }else{
  await sdk.reauthenticateWithCredential(user,sdk.EmailAuthProvider.credential(user.email,password));
 }
 if(user!==getUser())throw new Error('Session changed.');
 await user.getIdToken(true);
}
