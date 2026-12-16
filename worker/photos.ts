import {json,type Env} from './auth.ts';
import type {State,Member} from '../lib/haunt-model.ts';
import {canAccessPhoto,validJpeg,validKind,photoLimit,PHOTO_MAX_BYTES,PHOTO_TOTAL_BYTES,PHOTO_TOTAL_COUNT,type PhotoInfo,type PhotoTarget} from '../lib/photos.ts';
const fields='id,target,entity_id,kind,slot,created_at,size';
const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const denied=()=>json({error:'Photo not found or access denied.'},404);
async function limitedBytes(req:Request):Promise<Uint8Array<ArrayBuffer>|null>{
 const declared=req.headers.get('content-length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>PHOTO_MAX_BYTES))return null;
 if(!req.body)return null;
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let length=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value){length+=value.byteLength;if(length>PHOTO_MAX_BYTES){await reader.cancel().catch(()=>{});return null}chunks.push(value)}}}finally{reader.releaseLock()}
 const out=new Uint8Array(length);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength}return out;
}
export async function photos(req:Request,env:Env,member:Member,venue:string):Promise<Response>{
 const p=new URL(req.url),q=p.searchParams,id=q.get('id')??'';
 const db=env.DB;const targetHint=q.get('target');const table=targetHint==='issue'||targetHint==='incident'?'haunt_report_photos':'haunt_photos';
 // Every read, including the image itself, re-checks current workspace permissions.
 const workspace=await db.prepare('SELECT data FROM workspace WHERE id=?').bind(venue).first<{data:string}>();
 if(!workspace)return denied();const state=JSON.parse(workspace.data) as State;
 if(req.method==='GET'){
  if(id){
   if(!uuid(id))return denied();
   const row=await db.prepare('SELECT '+fields+' FROM '+table+' WHERE venue_id=? AND id=?').bind(venue,id).first<PhotoInfo>();
   if(!row||!canAccessPhoto(state,member,row.target,row.entity_id,row.kind))return denied();
   const img=await db.prepare('SELECT image FROM '+table+' WHERE venue_id=? AND id=?').bind(venue,id).first<{image:number[]|ArrayBuffer|Uint8Array}>();
   if(!img)return denied();
   const bytes=img.image instanceof ArrayBuffer?new Uint8Array(img.image):new Uint8Array(img.image);
   return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Content-Length':String(bytes.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Disposition':'inline'}});
  }
  const target=q.get('target') as PhotoTarget,entity=q.get('entity')??'';
  if(!['costume','profile','issue','incident'].includes(target))return json({error:'Choose a photo collection'},400);
  if(entity&&entity.length>100)return denied();
  const rows=entity?await db.prepare('SELECT '+fields+' FROM '+table+' WHERE venue_id=? AND target=? AND entity_id=? ORDER BY kind,slot').bind(venue,target,entity).all<PhotoInfo>():await db.prepare('SELECT '+fields+' FROM '+table+' WHERE venue_id=? AND target=? ORDER BY entity_id,kind,slot').bind(venue,target).all<PhotoInfo>();
  return json({photos:rows.results.filter(r=>canAccessPhoto(state,member,r.target,r.entity_id,r.kind))});
 }
 if(req.headers.get('origin')!==p.origin)return json({error:'Invalid request origin'},403);
 if(req.method==='DELETE'){
  if(!uuid(id))return denied();
  const row=await db.prepare('SELECT '+fields+' FROM '+table+' WHERE venue_id=? AND id=?').bind(venue,id).first<PhotoInfo>();
  if(!row||!canAccessPhoto(state,member,row.target,row.entity_id,row.kind,true))return denied();
  const r=await db.prepare('DELETE FROM '+table+' WHERE venue_id=? AND id=?').bind(venue,id).run();return r.meta.changes?json({ok:true}):denied();
 }
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(req.headers.get('content-type')?.split(';')[0].trim()!=='image/jpeg')return json({error:'Upload a compressed JPEG photo'},415);
 const target=q.get('target') as PhotoTarget,entity=q.get('entity')??'',kind=q.get('kind'),slotText=q.get('slot')??'';
 if(!['costume','profile','issue','incident'].includes(target)||!validKind(target,kind)||!entity||entity.length>100||!/^\d$/.test(slotText)||Number(slotText)>=photoLimit(kind))return json({error:'Invalid photo details'},400);
 if(!canAccessPhoto(state,member,target,entity,kind,true))return denied();
 // Existing rate-limit table; separate action from push/SMS limits.
 const bucket=Math.floor(Date.now()/3600000);
 const rate=await db.prepare('INSERT INTO notification_limits(member_id,action,bucket,attempts) VALUES(?,?,?,1) ON CONFLICT(member_id,action,bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(member.id,'photo-upload',bucket).first<{attempts:number}>();
 if(!rate||rate.attempts>30)return json({error:'Photo upload limit reached. Try again later.'},429);
 const b=await limitedBytes(req);if(!b)return json({error:'Photo is too large; maximum compressed size is 320 KB.'},413);
 if(!validJpeg(b))return json({error:'Photo format not supported. Select a standard photo and try again.'},400);
 const newId=crypto.randomUUID(),now=new Date().toISOString(),slot=Number(slotText);
 const conflict=kind==='headshot'?' ON CONFLICT(venue_id,target,entity_id,kind,slot) DO UPDATE SET id=excluded.id,uploaded_by=excluded.uploaded_by,created_at=excluded.created_at,size=excluded.size,image=excluded.image':' ON CONFLICT(venue_id,target,entity_id,kind,slot) DO NOTHING';
 // Storage and per-record slot limits are atomic with the write. The headshot is replaced in place.
 const result=await db.prepare('INSERT INTO '+table+'(id,venue_id,target,entity_id,kind,slot,uploaded_by,created_at,size,image) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(size),0) FROM haunt_photos)+(SELECT COALESCE(SUM(size),0) FROM haunt_report_photos)+?<=? AND (SELECT COUNT(*) FROM haunt_photos)+(SELECT COUNT(*) FROM haunt_report_photos)<?'+conflict).bind(newId,venue,target,entity,kind,slot,member.id,now,b.length,b,b.length,PHOTO_TOTAL_BYTES,PHOTO_TOTAL_COUNT).run();
 if(!result.meta.changes)return json({error:'Photo slot occupied or pilot photo storage limit reached. Remove an old photo and try again.'},409);
 return json({photo:{id:newId,target,entity_id:entity,kind,slot,created_at:now,size:b.length}},201);
}
