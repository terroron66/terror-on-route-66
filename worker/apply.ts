import {json,type Env} from './auth.ts';
import {submitApplicant,defaultRecruitment,type Applicant} from '../lib/expansion.ts';
import type {State} from '../lib/haunt-model.ts';
async function body(req:Request){
 if(!req.body)throw Error('Missing application.');
 const reader=req.body.getReader();const chunks:Uint8Array[]=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>6000){await reader.cancel();throw Error('Application too large.')}chunks.push(value)}}finally{reader.releaseLock()}
 const all=new Uint8Array(n);let pos=0;for(const c of chunks){all.set(c,pos);pos+=c.length}return JSON.parse(new TextDecoder().decode(all));
}
export async function publicApply(req:Request,env:Env){
 const url=new URL(req.url),id=url.searchParams.get('venue')||'terror',db=env.DB;
 if(id!=='terror'&&!/^[a-f0-9-]{36}$/.test(id))return json({error:'Applications unavailable.'},404);
 const venue=await db.prepare('SELECT name FROM venues WHERE id=?').bind(id).first<{name:string}>();if(!venue)return json({error:'Applications unavailable.'},404);
 const read=()=>db.prepare('SELECT version,data FROM workspace WHERE id=?').bind(id).first<{version:number;data:string}>();
 const row=await read();if(!row)return json({error:'Applications unavailable.'},404);const settings=(JSON.parse(row.data) as State).recruitment??defaultRecruitment;
 if(req.method==='GET')return json({name:venue.name,enabled:settings.enabled,positions:settings.enabled?settings.positions:[],demo:true});
 if(req.method!=='POST')return json({error:'Method not allowed.'},405);
 if(req.headers.get('origin')!==url.origin||!req.headers.get('content-type')?.includes('application/json'))return json({error:'Invalid request.'},403);
 if(!settings.enabled)return json({error:'Applications are not open.'},403);
 const day=Math.floor(Date.now()/86400000),ip=req.headers.get('CF-Connecting-IP')??'unknown',secret=env.SUPABASE_SECRET_KEY;
 const digest=secret?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret+'|'+id+'|'+day+'|'+ip))),x=>x.toString(16).padStart(2,'0')).join(''):'unknown';
 const limit=async(key:string,max:number)=>{const r=await db.prepare('INSERT INTO notification_limits(member_id,action,bucket,attempts) VALUES(?,?,?,1) ON CONFLICT(member_id,action,bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(key,'apply',day).first<{attempts:number}>();return !!r&&r.attempts<=max};
 if(!await limit('apply:'+id+':'+digest,8)||!await limit('apply-global:'+id,100))return json({error:'Application limit reached. Try again tomorrow.'},429);
 let input;try{input=await body(req)}catch{return json({error:'Invalid or oversized application.'},400)}
 for(let i=0;i<4;i++){const r=await read();if(!r)return json({error:'Applications unavailable.'},404);const state=JSON.parse(r.data) as State;try{submitApplicant(state,input)}catch(e){return json({error:e instanceof Error?e.message:'Invalid application.'},400)}
 const result=await db.prepare('UPDATE workspace SET data=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(state),id,r.version).run();if(result.meta.changes)return json({ok:true},201);}
 return json({error:'Please try again.'},409);
}
