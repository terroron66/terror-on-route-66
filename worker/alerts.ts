import {json,sameOriginJSON,type Env} from './auth.ts';
import {canReadMessage,canReadIssue,can,issueCategory,categories, type Message} from '../lib/staff-suite.ts';
import type {State,Member} from '../lib/haunt-model.ts';
import {venuePeople} from './venues.ts';
import {encryptPush,validKeys,type Preview,type PushKeys} from './push-payload.ts';
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const text=(s:string)=>b64(new TextEncoder().encode(s));
function bytes(v:string){return Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(v.length/4)*4,'=')),c=>c.charCodeAt(0))}
function vapid(env:Env){try{const key=JSON.parse(env.VAPID_PRIVATE_JWK??'') as JsonWebKey;if(key.kty!=='EC'||key.crv!=='P-256'||!key.x||!key.y||!key.d||!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.VAPID_SUBJECT??''))return null;const x=bytes(key.x),y=bytes(key.y);if(x.length!==32||y.length!==32)return null;return {jwk:key,publicKey:b64(new Uint8Array([4,...x,...y]))}}catch{return null}}
const missingPreviews=(e:unknown)=>e instanceof Error&&e.message.includes('no such table')&&e.message.includes('push_previews');
const sms= (e:Env)=>/^AC[0-9a-f]{32}$/i.test(e.TWILIO_ACCOUNT_SID??'')&&!!e.TWILIO_AUTH_TOKEN&&/^MG[0-9a-f]{32}$/i.test(e.TWILIO_MESSAGING_SERVICE_SID??'')&&/^VA[0-9a-f]{32}$/i.test(e.TWILIO_VERIFY_SERVICE_SID??'');
export function validPushEndpoint(value:unknown):value is string{
 if(typeof value!=='string'||value.length>2048)return false;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.push.apple.com')||u.hostname.endsWith('.notify.windows.com'))&&u.pathname.length>1}catch{return false}
}
async function rate(env:Env,m:Member,action:string,max:number,minutes:number){
 const bucket=Math.floor(Date.now()/(minutes*60_000));const row=await env.DB.prepare('INSERT INTO notification_limits(member_id,action,bucket,attempts) VALUES(?,?,?,1) ON CONFLICT(member_id,action,bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(m.id,action,bucket).first<{attempts:number}>();return !!row&&row.attempts<=max;
}
async function twilio(env:Env,url:string,data:Record<string,string>){
 return fetch(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(7000),headers:{Authorization:'Basic '+btoa(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data)});
}
export async function alertSettings(req:Request,env:Env,m:Member):Promise<Response>{
 const key=vapid(env);
 if(req.method==='GET'){
  const contact=await env.DB.prepare('SELECT phone,consent_at FROM sms_contacts WHERE member_id=?').bind(m.id).first<{phone:string;consent_at:string}>();
  return json({smsConfigured:sms(env),smsPhone:contact?.phone??null,pushKey:key?.publicKey??null});
 }
 if(req.method!=='POST'||!sameOriginJSON(req))return json({error:'Invalid request'},403);
 const raw=await req.text();if(raw.length>5000)return json({error:'Request too large'},413);let c:any;try{c=JSON.parse(raw)}catch{return json({error:'Invalid request'},400)}
 if(c.action==='pushRemove'){if(validPushEndpoint(c.endpoint))await env.DB.prepare('DELETE FROM push_devices WHERE endpoint=? AND member_id=?').bind(c.endpoint,m.id).run();return json({ok:true})}
 if(c.action==='pushAdd'){
  if(!key||!validPushEndpoint(c.endpoint))return json({error:'Push is unavailable or unsupported on this device'},400);
  if(!await rate(env,m,'push',10,60))return json({error:'Too many device changes'},429);
  const register=()=>env.DB.prepare('INSERT INTO push_devices(endpoint,member_id,created_at) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET member_id=excluded.member_id,created_at=excluded.created_at').bind(c.endpoint,m.id,new Date().toISOString());
  try{await env.DB.batch([env.DB.prepare('DELETE FROM push_previews WHERE endpoint=? AND member_id<>?').bind(c.endpoint,m.id),register()])}
  catch(e){if(!missingPreviews(e))throw e;await register().run()}
  return json({ok:true});
 }
 if(c.action==='pushStatus'||c.action==='pushPreview'){
  if(!validPushEndpoint(c.endpoint))return json({error:'Invalid device'},400);
  const registered=await env.DB.prepare('SELECT 1 AS found FROM push_devices WHERE endpoint=? AND member_id=?').bind(c.endpoint,m.id).first();
  if(c.action==='pushStatus'){
   try{const preview=registered?await env.DB.prepare('SELECT 1 AS found FROM push_previews WHERE endpoint=? AND member_id=?').bind(c.endpoint,m.id).first():null;return json({registered:!!registered,preview:!!preview})}
   catch(e){if(!missingPreviews(e))throw e;return json({registered:!!registered,preview:false})}
  }
  if(!registered)return json({error:'Refresh Notification Registration first'},400);
  if(c.enabled===false){await env.DB.prepare('DELETE FROM push_previews WHERE endpoint=? AND member_id=?').bind(c.endpoint,m.id).run();return json({ok:true})}
  if(c.enabled!==true||!key||!await validKeys(c.keys))return json({error:'Unable to read device encryption keys'},400);
  if(!await rate(env,m,'pushPreview',10,60))return json({error:'Too many preview changes'},429);
  const result=await env.DB.prepare('INSERT INTO push_previews(endpoint,member_id,p256dh,auth) SELECT endpoint,member_id,?,? FROM push_devices WHERE endpoint=? AND member_id=? ON CONFLICT(endpoint) DO UPDATE SET member_id=excluded.member_id,p256dh=excluded.p256dh,auth=excluded.auth').bind(c.keys.p256dh,c.keys.auth,c.endpoint,m.id).run();
  return result.meta.changes?json({ok:true}):json({error:'Device registration changed'},409)
 }
 if(c.action==='smsRemove'){await env.DB.prepare('DELETE FROM sms_contacts WHERE member_id=?').bind(m.id).run();return json({ok:true})}
 if(!sms(env))return json({error:'SMS provider setup is not complete'},503);
 if(!/^\+1[2-9]\d{9}$/.test(c.phone??'')||c.consent!==true)return json({error:'Enter your own US mobile number and agree to receive work alerts'},400);
 if(!['smsStart','smsVerify'].includes(c.action))return json({error:'Unknown action'},400);
 if(!await rate(env,m,c.action,c.action==='smsStart'?3:5,30))return json({error:'Too many attempts. Try again later.'},429);
 const url='https://verify.twilio.com/v2/Services/'+env.TWILIO_VERIFY_SERVICE_SID;
 if(c.action==='smsStart'){
  const r=await twilio(env,url+'/Verifications',{To:c.phone,Channel:'sms'});return r.ok?json({ok:true}):json({error:'Verification could not be sent'},502);
 }
 if(!/^\d{4,10}$/.test(c.code??''))return json({error:'Enter the verification code'},400);
 const r=await twilio(env,url+'/VerificationCheck',{To:c.phone,Code:c.code});if(!r.ok||(await r.json() as {status:string}).status!=='approved')return json({error:'Verification failed or expired'},400);
 try{await env.DB.prepare('INSERT INTO sms_contacts(member_id,phone,consent_at) VALUES(?,?,?) ON CONFLICT(member_id) DO UPDATE SET phone=excluded.phone,consent_at=excluded.consent_at').bind(m.id,c.phone,new Date().toISOString()).run()}catch{return json({error:'This number is already registered to another account'},409)}
 return json({ok:true});
}
type Device={endpoint:string;member_id:string;p256dh:string|null;auth:string|null};
async function push(env:Env,device:Device,preview?:Preview){
 const {endpoint}=device;
 const key=vapid(env);if(!key||!validPushEndpoint(endpoint))return false;
 const origin=new URL(endpoint).origin;const header=text(JSON.stringify({typ:'JWT',alg:'ES256'}));const payload=text(JSON.stringify({aud:origin,exp:Math.floor(Date.now()/1000)+3600,sub:env.VAPID_SUBJECT}));
 const jwt=header+'.'+payload,privateKey=await crypto.subtle.importKey('jwk',key.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const signature=b64(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,new TextEncoder().encode(jwt))));
 const headers:Record<string,string>={Authorization:'vapid t='+jwt+'.'+signature+', k='+key.publicKey,TTL:'300',Urgency:'normal'};
 let body:Uint8Array<ArrayBuffer>|undefined;
 // Only opted-in devices receive encrypted preview content; errors fall back to a generic alert.
 if(preview&&device.p256dh&&device.auth){
  try{body=await encryptPush({p256dh:device.p256dh,auth:device.auth},preview);headers['Content-Encoding']='aes128gcm';headers['Content-Type']='application/octet-stream'}catch{/* no plaintext fallback */}
 }
 const res=await fetch(endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(7000),headers,body});
 if(res.status===410||res.status===404)await env.DB.prepare('DELETE FROM push_devices WHERE endpoint=?').bind(endpoint).run();
 return res.ok;
}
const clip=(v:string,max:number)=>{const chars=Array.from(v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim());return chars.length>max?chars.slice(0,max-1).join('')+'…':chars.join('')};
const preview=(title:string,body:string):Preview=>({title:clip(title,80),body:clip(body,240)});
export function operationPreview(s:State,cmd:any):Preview|undefined{
 const night=s.nights.find(n=>n.id===cmd.night);if(!night)return undefined;
 if(cmd.type==='issue'){
  const i=s.issues[0];if(!i||i.night!==night.id)return undefined;
  const category=issueCategory(i);
  if(!['maintenance','lead','costume','show'].includes(category))return undefined;
  return preview(categories[category].label+' · '+i.section,i.description);
 }
 if(cmd.type==='briefing'&&night.phase!=='draft')return preview('Event Announcement · '+night.title,night.briefing??'New event announcement');
 if(cmd.type==='publish')return preview('Schedule Published',night.title+' · '+night.date+' — View your assignments.');
 if(cmd.type==='callout'){
  const slot=night.slots.find(x=>x.id===cmd.slot);
  return slot?preview('Actor Callout · '+slot.section,night.title+' — Coverage needed.'):undefined;
 }
 return undefined;
}
export async function deliver(env:Env,venue:string,s:State,from:Member,msg:Message,channels:string[],url:string,showPreview=false){
 return deliverRecipients(env,venue,s,from,m=>canReadMessage(s,m,msg),channels,url,showPreview?preview(msg.senderName+' · '+msg.subject,msg.body):undefined);
}
export async function operationalPush(env:Env,venue:string,s:State,from:Member,cmd:any,url:string){
 if(!vapid(env)||!['issue','callout','briefing','publish'].includes(cmd.type))return undefined;
 const night=s.nights.find(n=>n.id===cmd.night);if(!night)return undefined;
 return deliverRecipients(env,venue,s,from,m=>{
  if(cmd.type==='issue')return !!s.issues[0]&&canReadIssue(s,m,s.issues[0]);
  if(cmd.type==='callout')return can(s,m,'attendance')||can(s,m,'schedule')||can(s,m,'show');
  if(cmd.type==='briefing'&&night.phase==='draft')return false;
  return m.role==='actor'?night.slots.some(slot=>slot.assignment===m.crew_id):can(s,m,'show')||can(s,m,'schedule');
 },['push'],url,operationPreview(s,cmd));
}
async function deliverRecipients(env:Env,venue:string,s:State,from:Member,eligible:(m:Member)=>boolean,channels:string[],url:string,content?:Preview){
 let accepted=0,failed=0,skipped=0;const summary=()=>({accepted,failed,skipped});
 if(!channels.length)return summary();
 if(!await rate(env,from,'send',6,10))return {accepted,failed,skipped,limited:true};
 const people=(await venuePeople(env.DB,venue)).filter(m=>m.id!==from.id&&eligible(m));
 // Hard cap per action so provider costs and Worker subrequests remain bounded.
 let budget=channels.length===2?30:40;
 const sends: (()=>Promise<boolean>)[]=[];
 const recipients=people.slice(0,40);skipped+=(people.length-recipients.length)*channels.length;
 const contacts=new Map<string,string>(),devices=new Map<string,Device[]>();
 if(recipients.length){const ids=recipients.map(x=>x.id),params=ids.map(()=>'?').join(',');
  if(channels.includes('sms')&&sms(env)){const rows=(await env.DB.prepare('SELECT member_id,phone FROM sms_contacts WHERE member_id IN ('+params+')').bind(...ids).all<{member_id:string;phone:string}>()).results;for(const row of rows)contacts.set(row.member_id,row.phone);}
  if(channels.includes('push')&&vapid(env)){let rows:Device[];try{rows=(await env.DB.prepare('SELECT d.member_id,d.endpoint,p.p256dh,p.auth FROM push_devices d LEFT JOIN push_previews p ON p.endpoint=d.endpoint AND p.member_id=d.member_id WHERE d.member_id IN ('+params+') ORDER BY d.created_at DESC').bind(...ids).all<Device>()).results}catch(e){if(!missingPreviews(e))throw e;rows=(await env.DB.prepare('SELECT member_id,endpoint,NULL AS p256dh,NULL AS auth FROM push_devices WHERE member_id IN ('+params+') ORDER BY created_at DESC').bind(...ids).all<Device>()).results}for(const row of rows){const list=devices.get(row.member_id)??[];if(list.length<5)list.push(row);devices.set(row.member_id,list);}}
 }
 for(const m of recipients){
  if(channels.includes('sms')){
   if(!sms(env)){skipped++;}else if(budget<=0){skipped++;}else{
    const phone=contacts.get(m.id);
    if(!phone){skipped++}else{budget--;sends.push(async()=>{const r=await twilio(env,'https://api.twilio.com/2010-04-01/Accounts/'+env.TWILIO_ACCOUNT_SID+'/Messages.json',{MessagingServiceSid:env.TWILIO_MESSAGING_SERVICE_SID!,To:phone,Body:'HauntDesk Live: New staff message. Sign in to view: '+url+' Reply STOP to opt out.'});return r.ok})}
   }
  }
  if(channels.includes('push')){
   if(!vapid(env)||budget<=0){skipped++;continue}
   const endpoints=devices.get(m.id)??[];
   if(!endpoints.length)skipped++;
   for(const device of endpoints){if(budget<=0){skipped++;continue}budget--;sends.push(()=>push(env,device,content))}
  }
 }
 for(let i=0;i<sends.length;i+=8){const settled=await Promise.allSettled(sends.slice(i,i+8).map(send=>send()));for(const r of settled){if(r.status==='fulfilled'&&r.value)accepted++;else failed++}}
 return summary();
}
