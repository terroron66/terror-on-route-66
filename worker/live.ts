import {canSeeRecruitment} from '../lib/expansion.ts';
import {can} from '../lib/staff-suite.ts';
import {projectOperations} from '../lib/operations.ts';
import {venues,venuePeople,venueAction} from './venues.ts';
import {deliver,operationalPush} from './alerts.ts';
import {seed,mutate,normalizeSections, type State,type Member} from '../lib/haunt-model.ts';
import {projectSuite, suiteLog} from '../lib/staff-suite.ts';
import {enrollmentConfigured,issueLink} from './invitations.ts';
import type {Env} from './auth.ts';
const response=(obj:unknown,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store, private'}});
const canonical=(s:string)=>s.trim().toLowerCase();
async function readState(db:D1Database,id='terror'){let row=await db.prepare("SELECT version,data FROM workspace WHERE id=?").bind(id).first<{version:number;data:string}>();if(!row&&id==='terror'){await db.prepare("INSERT OR IGNORE INTO workspace(id,version,data) VALUES ('terror',0,?)").bind(JSON.stringify(seed())).run();row=await db.prepare("SELECT version,data FROM workspace WHERE id=?").bind(id).first<{version:number;data:string}>();}if(!row)throw Error('Workspace unavailable');return {version:row.version,state:normalizeSections(JSON.parse(row.data) as State)}}
async function view(db:D1Database,m:Member,id='terror'){const {version,state:original}=await readState(db,id);const {state,permissions,departments}=projectSuite(original,m);if(m.role==='actor'){state.crew=state.crew.filter(c=>c.id===m.crew_id);state.nights=state.nights.map(n=>({...n,notes:'',sectionOps:undefined,tasks:undefined,briefing:n.phase==='draft'?undefined:n.briefing,briefingBy:n.phase==='draft'?undefined:n.briefingBy,briefingAt:n.phase==='draft'?undefined:n.briefingAt,slots:n.phase==='draft'?[]:n.slots.filter(s=>s.assignment===m.crew_id)}));state.issues=state.issues.filter(i=>i.reporter===m.id);state.log=[]}
 if(m.role==='manager'&&!permissions.some(p=>['team','schedule','attendance','show','paperwork','communications','costumes','payroll'].includes(p)))state.crew=state.crew.filter(c=>c.id===m.crew_id);
 if(m.role==='manager'&&!permissions.some(p=>['schedule','attendance','show','payroll'].includes(p)))state.nights=state.nights.map(n=>({...n,slots:n.phase==='draft'?[]:n.slots.filter(x=>x.assignment===m.crew_id&&m.crew_id),notes:'',tasks:undefined,sectionOps:undefined}));
 projectOperations(original,m,state);
 let access=null;
 if(m.role==='owner'){
  const members=await venuePeople(db,id);
  let invitations;
  try{invitations=id==='terror'?(await db.prepare('SELECT i.email,i.name,i.role,i.crew_id,l.expires_at,l.used_at FROM invitations i LEFT JOIN invite_links l ON l.email=i.email ORDER BY i.email').all()).results:[]}
  catch(e){if(!(e instanceof Error&&e.message.includes('no such table')&&e.message.includes('invite_links')))throw e;invitations=(await db.prepare('SELECT email,name,role,crew_id FROM invitations ORDER BY email').all()).results;}
  access={members,invitations};
 }
 const recruitManagers=canSeeRecruitment(original,m)&&can(original,m,'recruitManage')?(await venuePeople(db,id)).filter(x=>canSeeRecruitment(original,x)&&can(original,x,'recruitContact')).map(x=>({id:x.id,name:x.name})):undefined;
 const venueConfigured=original.checkMethod==='pin'||original.checkMethod==='qr'||Boolean(original.checkInVenue);if(m.role!=='owner')delete state.checkInVenue;
 const availableVenues=await venues(db,m);
 const allAccounts=m.role==='owner'?(await db.prepare('SELECT id,name,role FROM members ORDER BY name').all()).results:undefined;
 return {version,state,member:m,access,permissions,departments,recruitManagers,venueConfigured,venues:availableVenues,venue:availableVenues.find(v=>v.id===id),allAccounts,serverTime:new Date().toISOString()};}
export async function getLive(db:D1Database,member:Member,id='terror'){try{return response(await view(db,member,id));}catch(e){console.error('HauntDesk Live read failed',e);return response({error:'Unable to connect to the shared database. Try again.'},503)}}
export async function postLive(req:Request,db:D1Database,m:Member,env:Env,id='terror'){try{const origin=req.headers.get('origin');if(origin!==new URL(req.url).origin)return response({error:'Invalid request origin'},403);if(!req.headers.get('content-type')?.includes('application/json'))return response({error:'Expected JSON'},415);const body=await req.text();if(body.length>15000)return response({error:'Request too large'},413);let cmd;try{cmd=JSON.parse(body)}catch{return response({error:'Invalid JSON'},400)}
 if(['venueCreate','venueGrant','venueRemove'].includes(cmd.type)){try{await venueAction(env,m,id,cmd,(await readState(db,id)).state);return response(await view(db,m,id))}catch(e){return response({error:e instanceof Error?e.message:'Venue action failed'},400)}}
 if(cmd.type==='invite'||cmd.type==='revoke'){
  if(id!=='terror')return response({error:'Create or revoke global accounts in Terror Account Access; grant venue access separately.'},403);
  if(m.role!=='owner')return response({error:'Owner permission required'},403);const email=canonical(typeof cmd.email==='string'?cmd.email:'');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||email===m.email)return response({error:'Enter another valid account email'},400);
  if(cmd.type==='revoke'){await db.batch([db.prepare('DELETE FROM invitations WHERE email=?').bind(email),db.prepare("DELETE FROM sessions WHERE member_id IN (SELECT id FROM members WHERE email=? AND role!='owner')").bind(email),db.prepare("DELETE FROM members WHERE email=? AND role!='owner'").bind(email)]);return response(await view(db,m,id))}
  if(!['manager','actor'].includes(cmd.role)||typeof cmd.name!=='string'||!cmd.name.trim()||cmd.name.length>80)return response({error:'Enter a name and valid access role'},400);
  const {state}=await readState(db,id);const crewId=typeof cmd.crewId==='string'&&cmd.crewId?cmd.crewId:null;if((cmd.role==='actor'||crewId)&&!state.crew.some(c=>c.id===crewId))return response({error:'Select a crew record for actor access'},400);
  const existing=await db.prepare('SELECT * FROM members WHERE email=?').bind(email).first<Member>();if(existing)return response({error:'Account already active; revoke before changing its role'},409);
  if(crewId){const linked=await db.prepare('SELECT email FROM invitations WHERE crew_id=? AND email!=? UNION SELECT email FROM members WHERE crew_id=? AND email!=?').bind(crewId,email,crewId,email).first();if(linked)return response({error:'Crew record is already linked to another account'},409)}
  if(!enrollmentConfigured(env))return response({error:'Invitation setup is not activated yet. Ask the owner to finish the Cloudflare secret configuration.'},503);
  const inviteLink=await issueLink(req,env,{email,name:cmd.name.trim(),role:cmd.role,crew_id:crewId});
  return response({...await view(db,m,id),inviteLink});
 }
 if(cmd.type==='accessRule'){if(m.role!=='owner')return response({error:'Owner permission required'},403);const email=canonical(typeof cmd.email==='string'?cmd.email:'');const target=await db.prepare("SELECT role FROM members WHERE email=? UNION SELECT role FROM invitations WHERE email=?").bind(email,email).first<{role:string}>();if(!target||target.role!=='manager')return response({error:'Choose an authorized manager'},400);if(id!=='terror'&&!(await venuePeople(db,id)).some(x=>x.email===email&&x.role==='manager'))return response({error:'Manager is not assigned to this venue'},400);cmd.email=email;}
 if(cmd.type==='checkin'&&m.role==='actor'){const bucket=Math.floor(Date.now()/300000);const a=await db.prepare('INSERT INTO check_attempts(member_id,venue_id,bucket,attempts) VALUES(?,?,?,1) ON CONFLICT(member_id,venue_id,bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(m.id,id,bucket).first<{attempts:number}>();if(!a||a.attempts>10)return response({error:'Too many attempts. Wait five minutes or ask a manager.'},429);}
 const channels=cmd.type==='messageSend'&&m.role!=='actor'&&Array.isArray(cmd.channels)?[...new Set<string>(cmd.channels.filter((x:unknown)=>x==='sms'||x==='push'))]:[];
 for(let i=0;i<4;i++){const {state,version}=await readState(db,id);try{if(cmd.type==='recruitAction'&&cmd.action==='assign'){const candidate=(await venuePeople(db,id)).find(x=>x.id===cmd.managerId);if(!candidate||!canSeeRecruitment(state,candidate)||!can(state,candidate,'recruitContact'))throw Error('Choose an authorized recruitment manager.');cmd.managerName=candidate.name;}mutate(state,m,cmd)}catch(e){return response({error:e instanceof Error?e.message:'Invalid action'},400)}const result=await db.prepare("UPDATE workspace SET data=?,version=version+1 WHERE id=? AND version=?").bind(JSON.stringify(state),id,version).run();if(result.meta.changes===1){let delivery; try{if(channels.length&&state.messages?.[0])delivery=await deliver(env,id,state,m,state.messages[0],channels,new URL(req.url).origin,cmd.pushPreview===true);else delivery=await operationalPush(env,id,state,m,cmd,new URL(req.url).origin)}catch{delivery={accepted:0,failed:1,skipped:0}}return response({...await view(db,m,id),delivery});}}
 return response({error:'Another manager updated this record. Please retry.'},409);
 }catch(e){console.error('HauntDesk Live write failed',e);return response({error:'Shared database write failed. No success was recorded.'},503)}}
