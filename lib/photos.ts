import type {Member,State} from './haunt-model';
import {canReadIncident,canManageIncident} from './expansion.ts';
import {canReadIssue,canResolve,issueCategory,can,canReadProfile} from './staff-suite.ts';
export const PHOTO_MAX_BYTES=320*1024;
export const PHOTO_TOTAL_BYTES=100*1024*1024;
export const PHOTO_TOTAL_COUNT=1000;
export type PhotoTarget='costume'|'profile'|'issue'|'incident';
export type PhotoKind='costume'|'condition'|'headshot'|'reference'|'report'|'repair'|'incident';
export type PhotoInfo={id:string;target:PhotoTarget;entity_id:string;kind:PhotoKind;slot:number;created_at:string;size:number};
export const photoLimit=(kind:PhotoKind)=>kind==='headshot'?1:4;
export function validKind(target:PhotoTarget,kind:unknown):kind is PhotoKind{return target==='costume'?(kind==='costume'||kind==='condition'):target==='profile'?(kind==='headshot'||kind==='reference'):target==='issue'?(kind==='report'||kind==='repair'):target==='incident'&&kind==='incident'}
export function canAccessPhoto(s:State,m:Member,target:PhotoTarget,entity:string,kind:PhotoKind,write=false){
 if(!validKind(target,kind))return false;
 if(target==='costume'){
  const item=s.costumes?.find(c=>c.id===entity);if(!item)return false;
  if(can(s,m,'costumes'))return true;
  return !write&&kind==='costume'&&!!m.crew_id&&item.assigned===m.crew_id;
 }
 if(target==='issue'){
  const i=s.issues.find(x=>x.id===entity);if(!i||issueCategory(i)!=='maintenance'||!canReadIssue(s,m,i))return false;
  return !write||(kind==='repair'?canResolve(s,m,i):i.status==='open'&&(i.reporter===m.id||canResolve(s,m,i)));
 }
 if(target==='incident'){
  const i=s.incidents?.find(x=>x.id===entity);return !!i&&canReadIncident(s,m,i)&&(!write||i.status!=='resolved'&&(i.reporter===m.id||canManageIncident(s,m)));
 }
 if(!s.crew.some(c=>c.id===entity))return false;
 return canReadProfile(s,m,entity);
}
// A bounded baseline/progressive JPEG; reject obvious non-image and metadata-bearing
// uploads. Normal browser canvas export already re-encodes and removes EXIF.
export function validJpeg(b:Uint8Array){
 if(b.length<32||b.length>PHOTO_MAX_BYTES||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
 let i=2,frame=false,scan=false;
 while(i<b.length-2){
  if(b[i++]!==255)return false;
  while(b[i]===255)i++;
  const marker=b[i++];if(i+1>=b.length)return false;
  if(marker===0xe1||marker===0xed||marker===0xfe)return false;
  if(marker===0xd9||marker===0xd8||marker===0||marker>=0xd0&&marker<=0xd7)return false;
  const len=(b[i]<<8)|b[i+1];if(len<2||i+len>b.length-2)return false;
  if(marker===0xc0||marker===0xc2){
   if(len<11||b[i+2]!==8)return false;
   const h=(b[i+3]<<8)|b[i+4],w=(b[i+5]<<8)|b[i+6];
   if(w<1||h<1||w>1600||h>1600||b[i+7]<1||b[i+7]>3)return false;
   frame=true;
  }
  if(marker===0xda){scan=true;break}
  i+=len;
 }
 return frame&&scan;
}
