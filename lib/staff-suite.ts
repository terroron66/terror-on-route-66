import {canReadIncident,canReviewIncident,canSeeRecruitment} from './expansion.ts';
import type {State, Member, Issue} from './haunt-model';
export const departments=['Show Control','Actor Operations','Section Leads','Maintenance','Costume & Makeup','Guest Services','Recruitment / HR','Safety & Incidents','Payroll','Communications'] as const;
export type Department=typeof departments[number];
export const permissionLabels={show:'Show control & checklists',schedule:'Scheduling & events',attendance:'Check-ins & attendance',team:'Staff roster & training',paperwork:'Demo staff paperwork',issues:'Resolve department reports',communications:'Send announcements & messages',activity:'Team activity',costumes:'Costume inventory & assignments',payroll:'Review and export payroll time sheets',incidentView:'View confidential incidents',incidentManage:'Manage incident follow-up',recruitView:'View applications',recruitReview:'Review, note & approve interview',recruitContact:'Claim, contact & schedule auditions',recruitManage:'Assign, hire & decline applicants',emergencyContact:'Call emergency contacts'} as const;
export type Permission=keyof typeof permissionLabels;
export const permissions=Object.keys(permissionLabels) as Permission[];
export type AccessRule={departments:Department[];permissions:Permission[]};
export const categories={maintenance:{label:'Maintenance',department:'Maintenance'},customer:{label:'Customer issue',department:'Guest Services'},staff:{label:'Staff issue',department:'Actor Operations'},private:{label:'Private issue',department:'Owner'},lead:{label:'Request a section lead',department:'Section Leads'},costume:{label:'Costume / makeup',department:'Costume & Makeup'},show:{label:'Show operations',department:'Show Control'}} as const;
export type Category=keyof typeof categories;
export type RoutedDepartment=Department|'Owner';
export const issueCategory=(i:Issue):Category=>i.category&&categories[i.category]?i.category:'maintenance';
export const issueDepartment=(i:Issue):RoutedDepartment=>categories[issueCategory(i)].department;
export const profileGroups=[
 {title:'Personal details',fields:[['fullName','Full name'],['age','Age'],['address','Mailing address'],['email','Email'],['phone','Phone'],['social','Social media handles']]},
 {title:'Emergency contact',fields:[['emergencyName','Contact name'],['emergencyRelationship','Relationship'],['emergencyPhone','Contact phone']]},
 {title:'Actor & costume profile',fields:[['experience','Acting experience / skills'],['roles','Preferred roles'],['shirt','Shirt size'],['pants','Pants size'],['shoe','Shoe size'],['costume','Other costume sizing / notes']]}
] as const;
export const docNames={nda:'NDA',waiver:'Staff waiver',talent:'Talent agreement'} as const;
export type DocName=keyof typeof docNames;
export type PaperStatus='submitted'|'reviewed'|'changes';
export type StaffProfile={fields:Record<string,string>;docs:Partial<Record<DocName,{status:PaperStatus;at:string;by:string}>>;updated?:string};
export type Message={id:string;sender:string;senderName:string;audience:'all'|'department'|'person';department?:Department;recipient?:string;subject:string;body:string;created:string;readBy:string[]};
export type SuiteState={profiles?:Record<string,StaffProfile>;accessRules?:Record<string,AccessRule>;messages?:Message[]};
const all=[...departments];
export const defaultManagerAccess=():AccessRule=>({departments:all.filter(d=>!['Recruitment / HR','Safety & Incidents','Payroll','Communications'].includes(d)),permissions:permissions.filter(p=>!['paperwork','payroll','costumes','incidentView','incidentManage','recruitView','recruitReview','recruitContact','recruitManage','emergencyContact'].includes(p))});
export function accessFor(state:State,m:Member):AccessRule{
 if(m.role==='owner')return {departments:all,permissions};
 if(m.role==='actor')return {departments:[],permissions:[]};
 return state.accessRules?.[m.email.toLowerCase()]??defaultManagerAccess();
}
export const can=(s:State,m:Member,p:Permission)=>accessFor(s,m).permissions.includes(p);
export const canResolve=(s:State,m:Member,i:Issue)=>m.role==='owner'||(m.role==='manager'&&can(s,m,'issues')&&issueDepartment(i)!=='Owner'&&accessFor(s,m).departments.includes(issueDepartment(i) as Department));
export const canReadIssue=(s:State,m:Member,i:Issue)=>m.role==='owner'||i.reporter===m.id||canResolve(s,m,i);
export const canReadProfile=(s:State,m:Member,id:string)=>m.crew_id===id||can(s,m,'paperwork');
export function canReadMessage(s:State,m:Member,msg:Message){
 if(m.role==='owner'||msg.sender===m.id||msg.audience==='all')return true;
 if(msg.audience==='person')return Boolean(m.crew_id&&msg.recipient===m.crew_id);
 return m.role==='manager'&&accessFor(s,m).departments.includes(msg.department!);
}
const now=()=>new Date().toISOString();
const validText=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const blank=():StaffProfile=>({fields:{},docs:{}});
export function suiteLog(s:State,m:Member,detail:string,opts:{night?:string;ownerOnly?:boolean;department?:RoutedDepartment}={}){
 s.log.unshift({id:crypto.randomUUID(),time:now(),who:m.name,detail,night:opts.night||'',ownerOnly:opts.ownerOnly,department:opts.department});s.log=s.log.slice(0,1000);
}
export function handleSuiteAction(s:State,m:Member,c:any):boolean {
 switch(c.type){
 case 'accessRule': {
  if(m.role!=='owner')throw Error('Owner permission required');
  if(typeof c.email!=='string'||!Array.isArray(c.departments)||!Array.isArray(c.permissions))throw Error('Invalid permissions');
  (s.accessRules??={})[c.email.toLowerCase()]={departments:departments.filter(d=>c.departments.includes(d)),permissions:permissions.filter(p=>c.permissions.includes(p))};
  suiteLog(s,m,'Updated account permissions',{ownerOnly:true});return true;
 }
 case 'profileSave':case 'paperworkSubmit':case 'paperworkReview': {
  if(typeof c.crewId!=='string'||!s.crew.some(x=>x.id===c.crewId)||!canReadProfile(s,m,c.crewId))throw Error('Staff profile permission required');
  const p=(s.profiles??={})[c.crewId]??=blank();
  if(c.type==='profileSave'){
   if(c.demo!==true||!c.fields||typeof c.fields!=='object')throw Error('Confirm fictional demo data');
   const fields:Record<string,string>={};for(const group of profileGroups)for(const [key] of group.fields){const v=c.fields[key];if(v!==undefined){if(typeof v!=='string'||v.length>200)throw Error('Each field must be under 200 characters');fields[key]=v.trim()}}
   p.fields=fields;p.updated=now();suiteLog(s,m,'Updated demo staff profile',{ownerOnly:true});
  }else{
   if(!Object.hasOwn(docNames,c.doc))throw Error('Unknown document');
   if(c.type==='paperworkSubmit'){
    if(c.demo!==true)throw Error('Confirm this is a demo submission');
    p.docs[c.doc as DocName]={status:'submitted',at:now(),by:m.name};
   }else{
    if(!can(s,m,'paperwork'))throw Error('Paperwork review permission required');
    if(!p.docs[c.doc as DocName]||!['reviewed','changes'].includes(c.status))throw Error('Submit paperwork first');
    p.docs[c.doc as DocName]={status:c.status,at:now(),by:m.name};
   }
   suiteLog(s,m,c.type==='paperworkSubmit'?'Submitted demo paperwork':'Reviewed demo paperwork',{ownerOnly:true});
  }return true;
 }
 case 'messageSend':{
  if(!validText(c.subject,80)||!validText(c.body,600))throw Error('Enter a subject and message');
  if(!['all','department','person'].includes(c.audience))throw Error('Choose an audience');
  if(m.role==='actor'&&c.audience!=='department')throw Error('Actors can message a department');
  if(m.role!=='actor'&&!can(s,m,'communications'))throw Error('Communication permission required');
  if(c.audience==='department'&&!departments.includes(c.department))throw Error('Choose a department');
  if(c.audience==='person'&&!s.crew.some(x=>x.id===c.recipient))throw Error('Choose a staff member');
  (s.messages??=[]).unshift({id:crypto.randomUUID(),sender:m.id,senderName:m.name,audience:c.audience,department:c.audience==='department'?c.department:undefined,recipient:c.audience==='person'?c.recipient:undefined,subject:c.subject.trim(),body:c.body.trim(),created:now(),readBy:[m.id]});
  suiteLog(s,m,c.audience==='all'?'Posted an announcement':'Sent a targeted message',{ownerOnly:c.audience!=='all'});return true;
 }
 case 'messageRead':{
  const msg=s.messages?.find(x=>x.id===c.message);if(!msg||!canReadMessage(s,m,msg))throw Error('Message unavailable');
  if(!msg.readBy.includes(m.id))msg.readBy.push(m.id);return true;
 }
 default:return false;
 }
}
export function projectSuite(s:State,m:Member){
 const a=accessFor(s,m);
 const result={...s,applicants:canSeeRecruitment(s,m)?s.applicants:undefined,recruitment:canSeeRecruitment(s,m)?s.recruitment:undefined,incidents:s.incidents?.filter(i=>canReadIncident(s,m,i)).map(i=>canReviewIncident(s,m)?i:{...i,history:[]}),issues:s.issues.filter(i=>canReadIssue(s,m,i)),profiles:Object.fromEntries(Object.entries(s.profiles??{}).filter(([id])=>canReadProfile(s,m,id))),accessRules:m.role==='owner'?s.accessRules:undefined,messages:(s.messages??[]).filter(msg=>canReadMessage(s,m,msg)).map(msg=>({...msg,readBy:msg.readBy.includes(m.id)?[m.id]:[]})),log:m.role==='owner'?s.log:can(s,m,'activity')?s.log.filter(l=>!l.ownerOnly&&(!l.department||a.departments.includes(l.department as Department))):[]};
 return {state:result,permissions:a.permissions,departments:a.departments};
}
