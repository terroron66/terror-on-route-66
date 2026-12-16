import {hashToken,json,sameOriginJSON,type Env} from './auth.ts';
const LIFE=48*60*60;
const TOKEN=/^[0-9a-f]{64}$/;
const now=()=>Math.floor(Date.now()/1000);
export const enrollmentConfigured=(env:Env)=>typeof env.SUPABASE_SECRET_KEY==='string'&&env.SUPABASE_SECRET_KEY.startsWith('sb_secret_');
type Invitation={email:string;name:string;role:'manager'|'actor';crew_id:string|null};
type LinkRecord=Invitation&{expires_at:number;used_at:number|null};
const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export async function issueLink(req:Request,env:Env,i:Invitation){
 if(!enrollmentConfigured(env))throw Error('Invitation enrollment needs its server key.');
 const token=newToken(),hash=await hashToken(token),expires=now()+LIFE;
 // The authorization and the replacement link are created in one D1 transaction.
 await env.DB.batch([
  env.DB.prepare('INSERT INTO invitations(email,name,role,crew_id) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role,crew_id=excluded.crew_id').bind(i.email,i.name,i.role,i.crew_id),
  env.DB.prepare('INSERT INTO invite_links(email,token_hash,expires_at,used_at) VALUES(?,?,?,NULL) ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,used_at=NULL').bind(i.email,hash,expires)
 ]);
 const link=new URL('/',req.url);link.hash='invite='+token;
 return {url:link.href,expiresAt:new Date(expires*1000).toISOString(),name:i.name,email:i.email};
}
const getLink=async(env:Env,hash:string)=>env.DB.prepare(
 "SELECT i.email,i.name,i.role,i.crew_id,l.expires_at,l.used_at FROM invite_links l JOIN invitations i ON i.email=l.email WHERE l.token_hash=? AND l.expires_at>? AND l.used_at IS NULL AND i.role IN ('manager','actor') AND NOT EXISTS (SELECT 1 FROM members WHERE email=i.email)"
).bind(hash,now()).first<LinkRecord>();
async function readBody(req:Request){
 if(!sameOriginJSON(req))return null;
 try{const raw=await req.text();if(raw.length>4096)return null;const data=JSON.parse(raw);return data&&typeof data==='object'?data as Record<string,unknown>:null}catch{return null}
}
const unavailable=()=>json({error:'This invitation has expired, was already used, or was removed. Ask your haunt owner for a new link.'},410);
export async function inviteInfo(req:Request,env:Env){
 if(!enrollmentConfigured(env))return json({error:'Invitation enrollment is not available. Contact your haunt owner.'},503);
 const body=await readBody(req);if(!body||typeof body.token!=='string'||!TOKEN.test(body.token))return json({error:'Invalid invitation request.'},400);
 const i=await getLink(env,await hashToken(body.token));if(!i)return unavailable();
 return json({name:i.name,email:i.email,role:i.role,expiresAt:new Date(i.expires_at*1000).toISOString()});
}
export async function acceptInvite(req:Request,env:Env){
 if(!enrollmentConfigured(env))return json({error:'Invitation enrollment is not available. Contact your haunt owner.'},503);
 const body=await readBody(req);
 if(!body||typeof body.token!=='string'||!TOKEN.test(body.token))return json({error:'Invalid invitation request.'},400);
 if(typeof body.password!=='string'||body.password.length<12||new TextEncoder().encode(body.password).length>72)return json({error:'Use at least 12 characters and no more than 72 bytes for your password.'},400);
 const hash=await hashToken(body.token),i=await getLink(env,hash);
 if(!i)return unavailable();
 // Atomic claim: even two requests using the same link cannot both call the admin API.
 const claimed=await env.DB.prepare("UPDATE invite_links SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM invitations WHERE email=invite_links.email AND role IN ('manager','actor')) AND NOT EXISTS(SELECT 1 FROM members WHERE email=invite_links.email)").bind(now(),hash,now()).run();
 if(claimed.meta.changes!==1)return unavailable();
 // Only the owner-assigned email is used. This invite is proof of possession of a private
 // owner-delivered link, not independent proof of control of an email inbox.
 // Do not follow redirects or expose the admin credential to browsers.
 let result:Response;
 try{
  result=await fetch(env.SUPABASE_URL+'/auth/v1/admin/users',{
   method:'POST',redirect:'manual',
   headers:{apikey:env.SUPABASE_SECRET_KEY!,'Content-Type':'application/json','User-Agent':'HauntDesk-Live/1.1'},
   body:JSON.stringify({email:i.email,password:body.password,email_confirm:true})
  });
 }catch{return json({error:'Could not finish account setup. Try signing in with the password you chose. If that fails, ask your owner for a fresh link.'},503)}
 if(!result.ok){
  // Never overwrite an existing account's password, even with a valid invitation.
  if(result.status===409||result.status===422)return json({error:'Account setup did not complete. If you already have an account, sign in with your existing password. Otherwise ask your owner for a new invite.'},409);
  return json({error:'Could not finish account setup. Ask your haunt owner for a fresh link.'},503);
 }
 // Account creation and authorization are deliberately separate. Revoking an invitation
 // during signup can leave an Auth account, but it cannot gain app access.
 return json({ok:true,email:i.email});
}
