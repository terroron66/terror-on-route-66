import type { Member } from '../lib/haunt-model';
export interface Env {
 DB:D1Database;
 ASSETS:Fetcher;
 SUPABASE_URL:string;
 SUPABASE_PUBLISHABLE_KEY:string;
 OWNER_USER_ID:string;
 SUPABASE_SECRET_KEY?:string;
 TWILIO_ACCOUNT_SID?:string;
 TWILIO_AUTH_TOKEN?:string;
 TWILIO_MESSAGING_SERVICE_SID?:string;
 TWILIO_VERIFY_SERVICE_SID?:string;
 VAPID_PRIVATE_JWK?:string;
 VAPID_SUBJECT?:string;
}
const SESSION_COOKIE='__Host-hauntdesk';
const TTL=12*60*60;
export const json=(value:unknown,status=200,extra?:HeadersInit)=>{const h=new Headers(extra);h.set('Cache-Control','no-store, private');h.set('Content-Type','application/json');return new Response(JSON.stringify(value),{status,headers:h})};
const canonical=(s:string)=>s.trim().toLowerCase();
const hex=(v:ArrayBuffer|Uint8Array)=>Array.from(v instanceof Uint8Array?v:new Uint8Array(v)).map(x=>x.toString(16).padStart(2,'0')).join('');
export const hashToken=async(token:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
const cookie=(token:string,age:number)=>`${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
export const clearCookie=()=>cookie('',0);
const sessionToken=(req:Request)=>{const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(SESSION_COOKIE+'='))?.slice(SESSION_COOKIE.length+1);return token&&/^[0-9a-f]{64}$/.test(token)?token:null};
export function configured(env:Env){return !!env.DB&&/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)&&env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(env.OWNER_USER_ID)}
export function sameOriginJSON(req:Request){return req.headers.get('origin')===new URL(req.url).origin&&req.headers.get('content-type')?.split(';')[0].trim()==='application/json'}
export async function currentMember(req:Request,env:Env):Promise<Member|null>{
 const token=sessionToken(req);if(!token||!configured(env))return null;
 return env.DB.prepare("SELECT m.id,m.email,m.name,m.role,m.crew_id FROM sessions s JOIN members m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>? AND (m.role!='owner' OR m.id=?)").bind(await hashToken(token),Math.floor(Date.now()/1000),env.OWNER_USER_ID).first<Member>();
}
async function admit(db:D1Database,user:{id:string;email:string},ownerId:string):Promise<Member|null>{
 const email=canonical(user.email);
 if(user.id===ownerId){
  await db.prepare("INSERT OR IGNORE INTO members(id,email,name,role,crew_id) VALUES(?,?,'Lynda · Owner','owner',NULL)").bind(user.id,email).run();
  return db.prepare("SELECT * FROM members WHERE id=? AND role='owner' AND email=?").bind(user.id,email).first<Member>();
 }
 await db.prepare("INSERT OR IGNORE INTO members(id,email,name,role,crew_id) SELECT ?,email,name,role,crew_id FROM invitations WHERE email=? AND role IN ('manager','actor') AND NOT EXISTS(SELECT 1 FROM members WHERE email=?)").bind(user.id,email,email).run();
 return db.prepare("SELECT * FROM members WHERE id=? AND email=? AND role IN ('manager','actor')").bind(user.id,email).first<Member>();
}
export async function login(req:Request,env:Env):Promise<Response>{
 if(!configured(env))return json({error:'The app has not been configured by its owner.'},503);
 if(!sameOriginJSON(req))return json({error:'Invalid request.'},403);
 let body:unknown;try{const raw=await req.text();if(raw.length>4096)return json({error:'Invalid request.'},400);body=JSON.parse(raw)}catch{return json({error:'Invalid request.'},400)}
 if(!body||typeof body!=='object')return json({error:'Invalid request.'},400);
 const {email,password}=body as Record<string,unknown>;
 if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email.trim())||typeof password!=='string'||password.length<1||password.length>1024)return json({error:'Enter your email and password.'},400);
 const authHeaders={'apikey':env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'};
 // Password is sent only to the configured Supabase authentication endpoint; it is never persisted or logged.
 const r=await fetch(env.SUPABASE_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:authHeaders,body:JSON.stringify({email:canonical(email),password}),redirect:'manual'});
 if(r.status===429)return json({error:'Too many sign-in attempts. Wait and try again.'},429);
 if(!r.ok)return json({error:'Sign in failed. Check your credentials or contact your manager.'},r.status>=500?503:401);
 const auth=await r.json() as {access_token?:string};if(!auth.access_token)return json({error:'Sign in could not be verified.'},401);
 const verified=await fetch(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+auth.access_token},redirect:'manual'});
 if(!verified.ok)return json({error:'Sign in could not be verified.'},401);
 const user=await verified.json() as {id?:string;email?:string;email_confirmed_at?:string;is_anonymous?:boolean};
 if(!user.id||!user.email||!user.email_confirmed_at||user.is_anonymous||canonical(user.email)!==canonical(email))return json({error:'A verified email is required.'},403);
 const member=await admit(env.DB,{id:user.id,email:user.email},env.OWNER_USER_ID);
 if(!member)return json({error:'Your account has not been authorized. Contact your manager.'},403);
 const old=sessionToken(req);if(old)await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hashToken(old)).run();
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 const now=Math.floor(Date.now()/1000);
 await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),env.DB.prepare('INSERT INTO sessions(token_hash,member_id,expires_at) VALUES(?,?,?)').bind(await hashToken(token),member.id,now+TTL)]);
 return json({ok:true},200,{'Set-Cookie':cookie(token,TTL)});
}
export async function logout(req:Request,env:Env){
 if(!sameOriginJSON(req))return json({error:'Invalid request.'},403);
 const token=sessionToken(req);if(token)await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hashToken(token)).run();
 return json({ok:true},200,{'Set-Cookie':clearCookie()});
}
