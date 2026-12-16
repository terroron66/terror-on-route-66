import type {State,Member,Night,Slot} from './haunt-model.ts';
import {can,suiteLog} from './staff-suite.ts';
import {checkInStatus} from './check-in.ts';
export type CheckMethod='location'|'qr'|'pin';
export type CheckCode={method:'qr'|'pin';value:string;expires:number};
export type Costume={id:string;name:string;tag:string;size:string;condition:'ready'|'cleaning'|'repair'|'retired';assigned?:string;issuedAt?:string;notes:string};
export type PayrollReview={unpaid:number[];note:string;by:string;at:string};
export type Operations={costumes?:Costume[];checkMethod?:CheckMethod;sectionNames?:string[]};
const str=(v:unknown,max:number,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Enter valid details');return v.trim()};
const requirePermission=(s:State,m:Member,p:'costumes'|'payroll'|'attendance')=>{if(!can(s,m,p))throw Error('Permission required: '+p)};
export function newCode(method:'qr'|'pin',now:number):CheckCode{
 const value=method==='qr'?Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join(''):String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
 return {method,value,expires:now+10*60_000};
}
export function verifyCode(s:State,n:Night,code:unknown,now:number){
 const status=checkInStatus(true,n.date,n.checkInWindow,now);if(!status.allowed)throw Error(status.message);
 const c=n.checkCode;if(!c||c.method!==(s.checkMethod??'location')||c.expires<=now||typeof code!=='string'||code!==c.value)throw Error('Invalid or expired arrival code. Ask the check-in desk for a new code.');
}
export function timeSummary(slot:Slot,now=Date.now()){
 const start=Date.parse(slot.checkIn??''),end=slot.checkOut?Date.parse(slot.checkOut):now;
 const valid=Number.isFinite(start)&&Number.isFinite(end)&&end>=start;
 let breaks=0,unpaid=0,previous=start,validBreaks=valid;
 for(const [i,b] of (slot.breaks??[]).entries()){
  const a=Date.parse(b.start),z=Date.parse(b.end);
  if(!valid||!Number.isFinite(a)||!Number.isFinite(z)||a<previous||z<a||z>end){validBreaks=false;continue}previous=z;breaks+=z-a;
  if(slot.payrollReview?.unpaid.includes(i)&&z-a>=30*60_000)unpaid+=z-a;
 }
 if(slot.breakStart){const a=Date.parse(slot.breakStart);if(valid&&a>=previous&&a<=end)breaks+=end-a;else validBreaks=false}
 const gross=valid?end-start:0;
 return {gross,breaks,unpaid,paid:gross-unpaid,complete:valid&&validBreaks&&slot.status==='out'&&!!slot.checkOut&&!slot.breakStart,valid:valid&&validBreaks};
}
export function handleOperations(s:State,m:Member,c:any,now:number):boolean{
 const log=(t:string)=>suiteLog(s,m,t,{ownerOnly:c.type==='payrollReview'});
 const night=s.nights.find(n=>n.id===c.night);
 switch(c.type){
 case 'checkMethod': if(m.role!=='owner')throw Error('Owner permission required');if(!['location','qr','pin'].includes(c.method))throw Error('Invalid check-in method');s.checkMethod=c.method;for(const n of s.nights)delete n.checkCode;log('Updated Check-In Method: '+c.method);return true;
 case 'rotateCode': requirePermission(s,m,'attendance');if(!night||!['published','open'].includes(night.phase)||!night.checkInWindow)throw Error('Publish the event and configure call time first');if(s.checkMethod!=='qr'&&s.checkMethod!=='pin')throw Error('Select QR or PIN in Owner Check-In Settings');night.checkCode=newCode(s.checkMethod,now);log('Rotated event arrival code');return true;
 case 'costumeSave': {
  requirePermission(s,m,'costumes');const list=s.costumes??=[];const old=list.find(x=>x.id===c.id);if(c.id&&!old)throw Error('Costume not found');
  const name=str(c.name,80,true),tag=str(c.tag,40,true),size=str(c.size??'',40),notes=str(c.notes??'',250);
  if(list.some(x=>x.id!==old?.id&&x.tag.toLowerCase()===tag.toLowerCase()))throw Error('Inventory tag already exists');
  if(!['ready','cleaning','repair','retired'].includes(c.condition))throw Error('Choose a condition');
  if(old?.assigned&&c.condition!=='ready')throw Error('Return the assigned costume before changing its condition');
  if(old)Object.assign(old,{name,tag,size,notes,condition:c.condition});else{if(list.length>=1000)throw Error('Inventory limit reached');list.push({id:crypto.randomUUID(),name,tag,size,notes,condition:c.condition})}log('Saved Costume: '+name);return true;
 }
 case 'costumeAssign': {
  requirePermission(s,m,'costumes');const item=s.costumes?.find(x=>x.id===c.id);if(!item)throw Error('Costume not found');
  if(c.crewId===null){delete item.assigned;delete item.issuedAt;if(c.condition&&['ready','cleaning','repair'].includes(c.condition))item.condition=c.condition;log('Returned Costume: '+item.name);return true}
  if(item.condition!=='ready'||item.assigned)throw Error('Costume must be available and ready');
  const person=s.crew.find(x=>x.id===c.crewId);if(!person)throw Error('Staff member not found');
  item.assigned=person.id;item.issuedAt=new Date(now).toISOString();log('Assigned Costume: '+item.name+' to '+person.name);return true;
 }
 case 'payrollReview':{
  requirePermission(s,m,'payroll');const slot=night?.slots.find(x=>x.id===c.slot);if(!slot||!slot.assignment||!timeSummary(slot,now).complete)throw Error('Only complete time sheets can be reviewed');
  if(!Array.isArray(c.unpaid)||!c.unpaid.every((i:unknown)=>Number.isInteger(i)&&Number(i)>=0&&Number(i)<(slot.breaks??[]).length))throw Error('Invalid break selections');
  const unpaid=[...new Set<number>(c.unpaid)];for(const i of unpaid){const b=slot.breaks![i];if(Date.parse(b.end)-Date.parse(b.start)<30*60_000)throw Error('Short breaks must remain paid in this pilot')}
  if(unpaid.length&&c.mealConfirmed!==true)throw Error('Confirm fully relieved, qualifying unpaid meal periods');const note=str(c.note??'',250,unpaid.length>0);
  slot.payrollReview={unpaid,note,by:m.name,at:new Date(now).toISOString()};log('Reviewed timesheet: '+slot.assignment+' · '+night!.title);return true;
 }
 default:return false;
 }
}
export function projectOperations(s:State,m:Member,projected:State){
 const costumes=can(s,m,'costumes');projected.costumes=(s.costumes??[]).filter(x=>costumes||x.assigned===m.crew_id).map(x=>costumes?{...x}:{...x,notes:''});
 projected.nights=projected.nights.map(n=>({...n,checkCode:can(s,m,'attendance')?n.checkCode:undefined,slots:n.slots.map(slot=>({...slot,payrollReview:can(s,m,'payroll')||slot.assignment===m.crew_id?slot.payrollReview:undefined}))}));
}
