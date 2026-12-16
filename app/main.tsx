import PublicApply from './public-apply';
import { useEffect, useState, type FormEvent } from 'react';
import {createRoot} from 'react-dom/client';
import Home from './page';
import InviteEnrollment from './invite-enrollment';
import './globals.css';
const scanned=new URLSearchParams(window.location.hash.slice(1)).get('checkin');
if(scanned&&/^[a-f0-9]{24}$/.test(scanned)){sessionStorage.setItem('arrival-code',scanned);window.history.replaceState(null,'',window.location.pathname+window.location.search)}
const receivedInvite=new URLSearchParams(window.location.hash.slice(1)).get('invite');
if(receivedInvite!==null)window.history.replaceState(null,'',window.location.pathname+window.location.search);
function LoginGate(){
 const [invite,setInvite]=useState(receivedInvite);
 const [phase,setPhase]=useState<'loading'|'login'|'app'>('loading');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState(false);
 useEffect(()=>{if(receivedInvite!==null)return;fetch('/api/auth/session',{cache:'no-store'}).then(r=>{if(r.ok)setPhase('app');else{setPhase('login');if(r.status!==401)setError('Unable to verify your session. Please sign in.');}}).catch(()=>{setPhase('login');setError('Cannot connect. Check your internet connection.');})},[invite]);
 async function login(e:FormEvent){e.preventDefault();setPending(true);setError('');try{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});const d=await r.json() as {error?:string};if(!r.ok)throw Error(d.error||'Sign in failed.');setPassword('');setPhase('app')}catch(e){setError(e instanceof Error?e.message:'Unable to sign in.')}finally{setPending(false)}}
 if(invite!==null)return <InviteEnrollment token={invite} onSignIn={value=>{setInvite(null);setEmail(value);setPhase('login');setError('')}}/>;
 if(phase==='app')return <Home/>;
 return <main className="standalone-login"><section className="panel login-card"><img src="/icons/icon-192.png" width="76" height="76" alt="HauntDesk Live"/><h1>HauntDesk Live</h1><p>Staff Login</p>{phase==='loading'?<p aria-live="polite">Checking your session…</p>:<form className="login-form" onSubmit={login}><label htmlFor="email">Email Address</label><input id="email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/>{error&&<p role="alert" className="login-error">{error}</p>}<button className="primary full" type="submit" disabled={pending}>{pending?'Signing In…':'Sign In'}</button><small>Invite-only access. Contact your manager to request an account or reset your password.</small></form>}</section></main>;
}
const appearance=()=>{const v=localStorage.getItem('hdl-theme')??'dark';document.documentElement.dataset.theme=v==='light'||v==='system'&&matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'};
appearance();window.addEventListener('hdl-theme',appearance);matchMedia('(prefers-color-scheme: light)').addEventListener('change',appearance);
const applyVenue=new URLSearchParams(location.search).get('apply');
createRoot(document.getElementById('root')!).render(applyVenue!==null?<PublicApply venue={applyVenue||'terror'}/>:<LoginGate/>);
