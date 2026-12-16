import type {State,Member,Night} from './haunt-model.ts';
import {accessFor,can,suiteLog} from './staff-suite.ts';
export const activeNights=(nights:Night[])=>nights.filter(n=>!n.archivedAt);
export const availabilityNights=(nights:Night[])=>activeNights(nights).filter(n=>n.phase!=='closed');
export const incidentTypes=['Injury / medical','Guest conduct','Staff conduct','Safety / near miss','Property damage','Other'] as const;
export type Incident={id:string;night:string;section:string;type:typeof incidentTypes[number];description:string;involved:string;witnesses:string;occurred:string;reporter:string;reporterName:string;created:string;status:'open'|'reviewing'|'resolved';history:{by:string;at:string;note:string}[]};
export type ApplicantStatus='new'|'review'|'waiting'|'contacted'|'interview'|'hold'|'hired'|'declined';
export const applicantLabels:Record<ApplicantStatus,string>={new:'New Application',review:'Under Review',waiting:'Awaiting Contact',contacted:'Contacted',interview:'Interview Scheduled',hold:'On Hold',hired:'Hired',declined:'Not Selected'};
export type ContactMethod='email'|'sms'|'phone';
export type Applicant={id:string;name:string;email:string;phone:string;method:ContactMethod;position:string;experience:string;availability:string;created:string;status:ApplicantStatus;revision:number;assigned?:{id:string;name:string};contactPending?:{by:string;at:string;method:ContactMethod};interview?:{date:string;location:string;interviewer:string};followUp?:string;crewId?:string;history:{at:string;by:string;kind:string;note:string}[]};
export type Expansion={incidents?:Incident[];applicants?:Applicant[];recruitment?:{enabled:boolean;positions:string[]}};
export const defaultRecruitment={enabled:false,positions:['Scare Actor','Costume & Makeup','Maintenance','Guest Services']};
export function isUuid(v:unknown):v is string{return typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)}
const requireManager=(s:State,m:Member,p:Parameters<typeof can>[2])=>{if(m.role==='actor'||!can(s,m,p))throw Error('Permission required: '+p)};
const clean=(v:unknown,max:number,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Enter valid details');return v.trim()};
const budget=(list:unknown,max=350000)=>{if(new TextEncoder().encode(JSON.stringify(list)).length>max)throw Error('Pilot record storage limit reached; ask the owner for help.')};
export const canReviewIncident=(s:State,m:Member)=>m.role==='owner'||m.role==='manager'&&can(s,m,'incidentView')&&accessFor(s,m).departments.includes('Safety & Incidents');
export const canManageIncident=(s:State,m:Member)=>canReviewIncident(s,m)&&can(s,m,'incidentManage');
export const canReadIncident=(s:State,m:Member,i:Incident)=>i.reporter===m.id||canReviewIncident(s,m);
export const canSeeRecruitment=(s:State,m:Member)=>m.role==='owner'||m.role==='manager'&&can(s,m,'recruitView')&&accessFor(s,m).departments.includes('Recruitment / HR');
export const canCallEmergency=(s:State,m:Member,crewId:string)=>m.role==='owner'||m.role==='manager'&&can(s,m,'paperwork')&&can(s,m,'emergencyContact')&&s.crew.some(c=>c.id===crewId);
export function dialNumber(raw:string){const x=raw.trim().replace(/[\s().-]/g,'');return /^\+?\d{7,15}$/.test(x)?x:null}
export function submitApplicant(s:State,c:any,now=Date.now()){
 const settings=s.recruitment??defaultRecruitment;if(!settings.enabled)throw Error('Applications are not open.');
 if(c.demo!==true||c.consent!==true||c.website)throw Error('Confirm the demo and contact permission.');
 const name=clean(c.name,80,true),email=clean(c.email??'',180).toLowerCase(),phone=clean(c.phone??'',30);
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a valid email.');
 if(phone&&!dialNumber(phone))throw Error('Enter a valid phone number.');
 if(!['email','sms','phone'].includes(c.method)||c.method==='email'&&!email||c.method!=='email'&&!phone)throw Error('Provide your preferred contact details.');
 if(!settings.positions.includes(c.position))throw Error('Choose an open position.');
 const list=s.applicants??=[];if(list.length>=150)throw Error('This pilot application inbox is full.');
 const a:Applicant={id:crypto.randomUUID(),name,email,phone,method:c.method,position:c.position,experience:clean(c.experience??'',600),availability:clean(c.availability??'',300),created:new Date(now).toISOString(),status:'new',revision:0,history:[]};
 list.unshift(a);budget(list);return a;
}
export function handleExpansion(s:State,m:Member,c:any,nowMs:number):boolean{
 const at=new Date(nowMs).toISOString();
 if(c.type==='archiveNight'||c.type==='restoreNight'){
  requireManager(s,m,'schedule');const n=s.nights.find(n=>n.id===c.night);if(!n||n.phase!=='closed'||n.slots.some(x=>x.status==='in'||x.status==='break'))throw Error('Only closed events can be archived.');
  if(c.confirm!==true)throw Error('Confirm this action.');
  if(c.type==='archiveNight'){if(n.archivedAt)throw Error('Already archived.');n.archivedAt=at;n.archivedBy=m.name;}else{if(!n.archivedAt)throw Error('Not archived.');delete n.archivedAt;delete n.archivedBy}
  suiteLog(s,m,(c.type==='archiveNight'?'Archived ':'Restored ')+n.title,{night:n.id});return true;
 }
 if(c.type==='emergencyCall'){
  if(!canCallEmergency(s,m,c.crewId)||c.confirm!==true||!dialNumber(s.profiles?.[c.crewId]?.fields.emergencyPhone??'')||c.number!==dialNumber(s.profiles?.[c.crewId]?.fields.emergencyPhone??''))throw Error('Emergency contact access or valid number required.');
  suiteLog(s,m,'Emergency contact dialer requested for '+(s.crew.find(x=>x.id===c.crewId)?.name??'staff member'),{ownerOnly:true});return true;
 }
 if(c.type==='incidentCreate'){
  const n=s.nights.find(x=>x.id===c.night);if(!n||!isUuid(c.id)||s.incidents?.some(x=>x.id===c.id))throw Error('Choose a valid event and report.');
  if(c.demo!==true||!incidentTypes.includes(c.incidentType)||!(s.sectionNames??['House','Cemetery/Church','Clown','Lab','Junkyard']).includes(c.section))throw Error('Choose a type and section; confirm demo information.');
  if(typeof c.occurred!=='string'||!Number.isFinite(Date.parse(c.occurred))||Date.parse(c.occurred)>nowMs+300000)throw Error('Enter the incident date and time.');
  const list=s.incidents??=[];if(list.length>=150)throw Error('Pilot incident limit reached.');
  list.unshift({id:c.id,night:n.id,section:c.section,type:c.incidentType,description:clean(c.description,1000,true),involved:clean(c.involved??'',300),witnesses:clean(c.witnesses??'',300),occurred:new Date(c.occurred).toISOString(),reporter:m.id,reporterName:m.name,created:at,status:'open',history:[]});budget(list);
  suiteLog(s,m,'Submitted confidential incident report',{night:n.id,ownerOnly:true});return true;
 }
 if(c.type==='incidentUpdate'){
  if(!canManageIncident(s,m))throw Error('Incident management permission required.');const i=s.incidents?.find(x=>x.id===c.id);if(!i||!['open','reviewing','resolved'].includes(c.status)||i.history.length>=50)throw Error('Invalid incident update.');
  i.history.unshift({by:m.name,at,note:clean(c.note,600,true)});i.status=c.status;budget(s.incidents);suiteLog(s,m,'Updated confidential incident report',{night:i.night,ownerOnly:true});return true;
 }
 if(c.type==='recruitSettings'){
  if(m.role!=='owner')throw Error('Owner permission required.');if(typeof c.enabled!=='boolean'||!Array.isArray(c.positions)||c.positions.length>12)throw Error('Choose open positions.');
  const positions=[...new Set<string>(c.positions.map((x:unknown)=>clean(x,60,true)))];if(c.enabled&&!positions.length)throw Error('Add at least one position.');
  s.recruitment={enabled:c.enabled,positions};suiteLog(s,m,'Updated demo application portal',{ownerOnly:true});return true;
 }
 if(c.type==='recruitAction'){
  if(!canSeeRecruitment(s,m))throw Error('Recruitment access required.');
  const a=s.applicants?.find(x=>x.id===c.id);if(!a||c.revision!==a.revision)throw Error('Applicant changed. Refresh and review the latest activity.');
  const event=(kind:string,note='')=>{if(a.history.length>=70)throw Error('Applicant history limit reached.');a.history.unshift({at,by:m.name,kind,note});a.revision++;budget(s.applicants)};
  const review=()=>requireManager(s,m,'recruitReview'),contact=()=>requireManager(s,m,'recruitContact'),manage=()=>requireManager(s,m,'recruitManage');
  const final=a.status==='hired'||a.status==='declined';
  switch(c.action){
   case 'review':review();if(final)throw Error('Applicant is finalized.');if(a.status==='new')a.status='review';event('Reviewed');break;
   case 'note':review();event('Internal Note',clean(c.note,500,true));break;
   case 'approve':review();if(c.confirm!==true||!['new','review','hold'].includes(a.status))throw Error('Confirm interview approval.');a.status='waiting';event('Approved for Interview','No notification sent');break;
   case 'claim':contact();if(!['waiting','contacted','interview'].includes(a.status)||a.assigned&&a.assigned.id!==m.id)throw Error('Applicant is being handled by another manager.');if(a.assigned)throw Error('Already assigned to you.');a.assigned={id:m.id,name:m.name};event('Assigned to '+m.name);break;
   case 'release':if(m.role!=='owner')manage();if(c.confirm!==true||!a.assigned)throw Error('Confirm release.');delete a.assigned;delete a.contactPending;event('Released assignment');break;
   case 'assign':manage();if(c.confirm!==true||typeof c.managerId!=='string'||typeof c.managerName!=='string'||final)throw Error('Confirm reassignment.');a.assigned={id:c.managerId,name:c.managerName};delete a.contactPending;event('Assigned to '+c.managerName);break;
   case 'contactStart':contact();if(c.confirm!==true||a.assigned?.id!==m.id||a.contactPending||!['waiting','contacted','interview'].includes(a.status))throw Error('Claim applicant and finish any pending contact first.');if(a.status!=='waiting'&&c.followup!==true)throw Error('Confirm a follow-up contact.');a.contactPending={by:m.id,at,method:a.method};event('Contact Initiated',a.method+' · delivery not confirmed');break;
   case 'contactOutcome':contact();if(a.assigned?.id!==m.id||a.contactPending?.by!==m.id)throw Error('No pending contact.');if(!['contacted','no response','not sent'].includes(c.outcome))throw Error('Choose contact outcome.');if(c.outcome==='contacted'||c.outcome==='no response')a.status=a.status==='interview'?'interview':'contacted';delete a.contactPending;event('Contact Outcome',c.outcome+(c.note?' · '+clean(c.note,400):''));break;
   case 'interview':contact();if(a.assigned?.id!==m.id||a.contactPending||!['contacted','interview'].includes(a.status)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.date))throw Error('Record contact and choose an interview time.');a.interview={date:c.date,location:clean(c.location,160,true),interviewer:clean(c.interviewer,80,true)};a.status='interview';event('Interview Scheduled',c.date+' CT');break;
   case 'followup':contact();if(a.assigned?.id!==m.id||final||!/^\d{4}-\d\d-\d\d$/.test(c.date))throw Error('Choose a follow-up date.');a.followUp=c.date;event('Follow-up Set',c.date);break;
   case 'hold':review();if(final||a.contactPending)throw Error('Finish pending contact first.');a.status='hold';event('Put on Hold');break;
   case 'decline':manage();if(c.confirm!==true||final||a.contactPending)throw Error('Confirm final decision and finish pending contact.');a.status='declined';event('Not Selected','No notification sent');break;
   case 'hire':manage();if(c.confirm!==true||a.status!=='interview'||a.contactPending)throw Error('Schedule the interview and confirm hiring.');a.status='hired';a.crewId=crypto.randomUUID();s.crew.push({id:a.crewId,name:a.name,skills:[],preferred:'',available:[],demo:true});event('Hired','Demo staff record created. Owner can send a separate invitation.');break;
   default:throw Error('Unknown applicant action.');
  }
  return true;
 }
 return false;
}
