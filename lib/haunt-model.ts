import {handleExpansion,availabilityNights,isUuid,type Expansion} from './expansion.ts';
import {handleOperations,verifyCode,type Operations,type CheckCode,type PayrollReview} from './operations.ts';
import {validateVenue,validateWindow,verifyActorLocation,type VenueCheckIn,type CheckInWindow,type CheckInVerification} from './check-in.ts';
import {categories, can, canResolve, issueDepartment, handleSuiteAction, suiteLog, type Category, type SuiteState, type RoutedDepartment, type Permission} from './staff-suite.ts';
export const sections=['House','Cemetery/Church','Clown','Lab','Junkyard'];
const legacySectionNames:Record<string,string>={
 'Dead Inn Motel':'House',
 'St. Lucian’s Chapel & Cemetery':'Cemetery/Church',
 'Hansley Bros Carnival':'Clown',
 'Dr. Hansley’s Biomedical Lab':'Lab',
 'Hansley Co. Junkyard':'Junkyard',
};
export const canonicalSection=(name:string)=>Object.hasOwn(legacySectionNames,name)?legacySectionNames[name]:name;
export type Role='owner'|'manager'|'actor';
export type Member={id:string;email:string;name:string;role:Role;crew_id:string|null};
export type Crew={id:string;name:string;skills:string[];preferred:string;available:string[];demo:boolean};
export type Slot={id:string;section:string;assignment:string|null;status:'open'|'assigned'|'confirmed'|'in'|'break'|'out'|'callout';checkIn?:string;checkInVerification?:CheckInVerification;checkOut?:string;replacement?:string|null;breakStart?:string;breaks?:{start:string;end:string}[];payrollReview?:PayrollReview};
export type SectionStatus='pending'|'ready'|'hold';
export type SectionOps={status:SectionStatus;by:string;at:string};
export type TaskPhase='opening'|'live'|'closing';
export type ShowTask={id:string;title:string;phase:TaskPhase;done:boolean;by?:string;at?:string};
export type Night={id:string;title:string;date:string;start:string;phase:'draft'|'published'|'open'|'closed';checkInWindow?:CheckInWindow;checkCode?:CheckCode;slots:Slot[];notes:string;sectionOps?:Record<string,SectionOps>;tasks?:ShowTask[];briefing?:string;briefingBy?:string;briefingAt?:string;archivedAt?:string;archivedBy?:string};
export const taskTemplates:ShowTask[]=[
 {id:'open-brief',title:'Event Announcement Completed',phase:'opening',done:false},
 {id:'open-makeup',title:'Costumes and makeup checked',phase:'opening',done:false},
 {id:'open-radio',title:'Radios distributed and checked',phase:'opening',done:false},
 {id:'open-effects',title:'Lighting, audio and props walkthrough',phase:'opening',done:false},
 {id:'open-positions',title:'Section leads report their positions ready',phase:'opening',done:false},
 {id:'live-coverage',title:'Review section staffing and breaks',phase:'live',done:false},
 {id:'live-reset',title:'Review props and reset needs',phase:'live',done:false},
 {id:'close-gear',title:'Collect radios and shared equipment',phase:'closing',done:false},
 {id:'close-costumes',title:'Return costumes and props',phase:'closing',done:false},
 {id:'close-maintenance',title:'Record outstanding maintenance and reset work',phase:'closing',done:false},
];
export const showTasks=(night:Night)=>night.tasks??taskTemplates.map(t=>({...t}));
export const activeSections=(night:Night)=>[...new Set(night.slots.map(s=>s.section))];
export const onSite=(s:Slot)=>s.status==='in'||s.status==='break';
export type Issue={id:string;night:string;reporter:string;reporterName:string;section:string;description:string;status:'open'|'resolved';created:string;category?:Category};
export type Log={id:string;time:string;who:string;detail:string;night:string;ownerOnly?:boolean;department?:RoutedDepartment};
export type State={checkInVenue?:VenueCheckIn;crew:Crew[];nights:Night[];issues:Issue[];log:Log[]}&SuiteState&Operations&Expansion;
// Upgrade old section keys on read, preserving the IDs, assignments, skills, status and history.
export function normalizeSections(state:State):State {
 for(const crew of state.crew){
  crew.skills=[...new Set(crew.skills.map(canonicalSection))];
  crew.preferred=canonicalSection(crew.preferred);
 }
 for(const night of state.nights){
  for(const slot of night.slots)slot.section=canonicalSection(slot.section);
  if(night.sectionOps){
   const renamed:Record<string,SectionOps>={};
   for(const [key,value] of Object.entries(night.sectionOps)){
    const name=canonicalSection(key);
    if(!renamed[name]||value.at>=renamed[name].at)renamed[name]=value;
   }
   night.sectionOps=renamed;
  }
  if(night.tasks)for(const task of night.tasks)if(task.id==='open-brief'&&task.title==='Crew briefing completed')task.title='Event Announcement Completed';
 }
 for(const issue of state.issues)issue.section=canonicalSection(issue.section);
 return state;
}
export const uid=()=>crypto.randomUUID();
export function seed():State {
 const nights:Night[]=[{id:'pilot-a',title:'Demo event A',date:'2026-12-18',start:'18:00',phase:'draft',slots:sections.map((section,i)=>({id:'a'+i,section,assignment:null,status:'open'})),notes:''},{id:'pilot-b',title:'Demo event B',date:'2026-12-19',start:'19:30',phase:'draft',slots:sections.map((section,i)=>({id:'b'+i,section,assignment:null,status:'open'})),notes:''}];
 const crew=['Demo Ash','Demo Blake','Demo Casey','Demo Drew','Demo Ember','Demo Frankie','Demo Gray'].map((name,i)=>({id:'demo-'+i,name,skills:[sections[i%5],sections[(i+1)%5]],preferred:sections[i%5],available:i===6?['pilot-b']:['pilot-a','pilot-b'],demo:true}));
 return {nights,crew,issues:[],log:[]};
}
export function generate(state:State,night:Night){
 // Maximum coverage by augmenting paths, with preferred roles tried first.
 const available=state.crew.filter(c=>c.available.includes(night.id));
 let byCrew=new Map<string,string>(); const bySlot=new Map<string,string>();
 const locked=new Set(night.slots.filter(s=>['in','break','out','confirmed'].includes(s.status)).map(s=>s.id));
 for(const s of night.slots)if(locked.has(s.id)&&s.assignment){byCrew.set(s.assignment,s.id);bySlot.set(s.id,s.assignment)}
 function fit(slot:Slot,visited:Set<string>):boolean {
  const candidates=available.filter(c=>c.skills.includes(slot.section)).sort((a,b)=>Number(b.preferred===slot.section)-Number(a.preferred===slot.section)||a.name.localeCompare(b.name));
  for(const c of candidates){if(visited.has(c.id))continue;visited.add(c.id);const previous=byCrew.get(c.id);if(previous&&locked.has(previous))continue;if(!previous||fit(night.slots.find(s=>s.id===previous)!,visited)){byCrew.set(c.id,slot.id);bySlot.set(slot.id,c.id);return true}}
  return false;
 }
 for(const s of night.slots)if(!locked.has(s.id))fit(s,new Set());
 for(const s of night.slots)if(!locked.has(s.id)){s.assignment=bySlot.get(s.id)||null;s.status=s.assignment?'assigned':'open';delete s.checkIn;delete s.checkInVerification;delete s.checkOut;delete s.replacement;}
}
export function mutate(state:State,member:Member,cmd:any,nowMs=Date.now()):void {
 // Older open browser tabs can continue using the legacy keys until refreshed.
 if(typeof cmd.section==='string')cmd={...cmd,section:canonicalSection(cmd.section)};
 if(typeof cmd.preferred==='string')cmd={...cmd,preferred:canonicalSection(cmd.preferred)};
 if(Array.isArray(cmd.skills))cmd={...cmd,skills:cmd.skills.map((skill:unknown)=>typeof skill==='string'?canonicalSection(skill):skill)};
 if(cmd.needs&&typeof cmd.needs==='object')cmd={...cmd,needs:Object.fromEntries(Object.entries(cmd.needs).map(([key,value])=>[canonicalSection(key),value]))};
 if(handleExpansion(state,member,cmd,nowMs)||handleOperations(state,member,cmd,nowMs)||handleSuiteAction(state,member,cmd))return;
 const sections=state.sectionNames??['House','Cemetery/Church','Clown','Lab','Junkyard'];
 const manager=member.role!=='actor'; const requireManager=(p:Permission)=>{if(!manager||!can(state,member,p))throw Error('Manager permission required: '+p)};
 const night=state.nights.find(n=>n.id===cmd.night);const slot=night?.slots.find(s=>s.id===cmd.slot);
 const addLog=(detail:string)=>suiteLog(state,member,detail,{night:night?.id});
 const needNight=()=>{if(!night)throw Error('Event not found');return night};
 const needSlot=()=>{if(!slot)throw Error('Assignment not found');return slot};
 const editable=()=>{if(needNight().phase==='closed')throw Error('This night is closed')};
 const mySlot=()=>{if(manager)requireManager('attendance');if(!manager&&needSlot().assignment!==member.crew_id)throw Error('That assignment is not yours')};
 const validName=(v:any)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=80;
 switch(cmd.type){
 case 'setCheckInVenue': {if(member.role!=='owner')throw Error('Owner permission required');state.checkInVenue=validateVenue(cmd.venue);addLog('Updated venue check-in boundary');break;}
 case 'setCheckInWindow': {requireManager('schedule');editable();needNight().checkInWindow=validateWindow(needNight().date,cmd.window);addLog('Updated staff call time and check-in window');break;}
 case 'newNight': {requireManager('schedule');if(!validName(cmd.title)||!/^\d{4}-\d\d-\d\d$/.test(cmd.date)||!/^\d\d:\d\d$/.test(cmd.start))throw Error('Enter a title, date and time');const slots:Slot[]=[];for(const section of sections){const count=Number(cmd.needs?.[section]||0);if(!Number.isInteger(count)||count<0||count>12)throw Error('Staff needs must be 0–12');for(let j=0;j<count;j++)slots.push({id:uid(),section,assignment:null,status:'open'})}if(!slots.length)throw Error('Add at least one position');state.nights.push({id:uid(),title:cmd.title.trim(),date:cmd.date,start:cmd.start,phase:'draft',slots,notes:'',...(cmd.window?{checkInWindow:validateWindow(cmd.date,cmd.window)}:{})});addLog('Created '+cmd.title);break}
 case 'crew': {requireManager('team');if(!validName(cmd.name))throw Error('Enter a name');const existing=state.crew.find(c=>c.id===cmd.crewId);if(cmd.crewId&&!existing)throw Error('Crew record not found');const skills=Array.isArray(cmd.skills)?sections.filter(s=>cmd.skills.includes(s)):[];const available=Array.isArray(cmd.available)?[...new Set([...availabilityNights(state.nights).filter(n=>cmd.available.includes(n.id)).map(n=>n.id),...(existing?.available??[]).filter(id=>state.nights.some(n=>n.id===id&&n.phase==='closed'))])]:[];const data={name:cmd.name.trim(),skills,preferred:skills.includes(cmd.preferred)?cmd.preferred:'',available};if(existing)Object.assign(existing,data);else state.crew.push({id:uid(),...data,demo:true});addLog('Updated crew: '+data.name);break}
 case 'availability':{const c=state.crew.find(c=>c.id===member.crew_id);if(!c)throw Error('No crew profile');c.available=[...new Set([...availabilityNights(state.nights).filter(n=>Array.isArray(cmd.available)&&cmd.available.includes(n.id)).map(n=>n.id),...c.available.filter(id=>state.nights.some(n=>n.id===id&&n.phase==='closed'))])];if(cmd.preferred===''||(sections.includes(cmd.preferred)&&c.skills.includes(cmd.preferred)))c.preferred=cmd.preferred;addLog('Updated availability');break}
 case 'generate': requireManager('schedule');if(needNight().phase!=='draft')throw Error('Generate scheduling on a draft night');generate(state,night!);addLog('Generated schedule');break;
 case 'assign': {requireManager('schedule');editable();const s=needSlot();if(s.status==='in'||s.status==='break'||s.status==='out')throw Error('Attendance already recorded');if(cmd.crewId===null){s.assignment=null;s.status='open';delete s.replacement;addLog('Reopened '+s.section);break}const c=state.crew.find(x=>x.id===cmd.crewId);if(!c||!c.available.includes(night!.id)||!c.skills.includes(s.section))throw Error('Actor must be available and trained for this section');if(night!.slots.some(x=>x.id!==s.id&&x.assignment===c.id&&x.status!=='callout'))throw Error('Actor already assigned this night');s.assignment=c.id;s.status='assigned';delete s.replacement;delete s.checkIn;delete s.checkInVerification;delete s.checkOut;addLog('Assigned '+c.name+' to '+s.section);break}
 case 'publish': requireManager('schedule');if(needNight().phase!=='draft')throw Error('Only a draft can be published');night!.phase='published';addLog('Published schedule');break;
 case 'open': requireManager('show');if(needNight().phase!=='published')throw Error('Publish schedule first');night!.phase='open';addLog('Opened event');break;
 case 'confirm': mySlot();editable();if(needNight().phase==='draft'||needSlot().status!=='assigned')throw Error('Assignment is not awaiting confirmation');slot!.status='confirmed';addLog('Confirmed '+slot!.section);break;
 case 'callout': mySlot();editable();if(needNight().phase==='draft'||!['assigned','confirmed'].includes(needSlot().status))throw Error('Cannot call out from this assignment');slot!.status='callout';addLog('Callout: '+slot!.section);break;
 case 'checkin': {mySlot();if(!['published','open'].includes(needNight().phase)||!['assigned','confirmed'].includes(needSlot().status))throw Error('Schedule must be published with an active assignment');const time=new Date(nowMs).toISOString();const staffName=state.crew.find(c=>c.id===slot!.assignment)?.name||'Staff member';if(manager){if(cmd.verifiedPresent!==true||typeof cmd.overrideReason!=='string'||cmd.overrideReason.trim().length<3||cmd.overrideReason.trim().length>200)throw Error('Confirm physical presence and enter a manager override reason (3–200 characters)');slot!.checkInVerification={method:'manager',by:member.name,at:time,reason:cmd.overrideReason.trim()};}else{const method=state.checkMethod??'location';if(method==='location')verifyActorLocation(state.checkInVenue,night!.date,night!.checkInWindow,cmd.location,nowMs);else verifyCode(state,night!,cmd.code,nowMs);slot!.checkInVerification={method,by:member.name,at:time};}slot!.status='in';slot!.checkIn=time;addLog('Checked in: '+staffName+' · '+slot!.section+(manager?' · Manager Override: '+slot!.checkInVerification.reason:' · '+slot!.checkInVerification.method.toUpperCase()+' Verified'));break;}
 case 'breakStart': mySlot();if(!['published','open'].includes(needNight().phase)||needSlot().status!=='in')throw Error('Check in before starting a break');slot!.status='break';slot!.breakStart=new Date(nowMs).toISOString();addLog('On break: '+slot!.section);break;
 case 'breakEnd': mySlot();if(!['published','open'].includes(needNight().phase)||needSlot().status!=='break')throw Error('Actor is not on break');slot!.status='in';if(slot!.breakStart)(slot!.breaks??=[]).push({start:slot!.breakStart,end:new Date(nowMs).toISOString()});delete slot!.breakStart;addLog('Returned from break: '+slot!.section);break;
 case 'checkout': mySlot();if(!['published','open'].includes(needNight().phase)||!onSite(needSlot()))throw Error('Check in first');if(slot!.breakStart)(slot!.breaks??=[]).push({start:slot!.breakStart,end:new Date(nowMs).toISOString()});delete slot!.breakStart;slot!.status='out';slot!.checkOut=new Date(nowMs).toISOString();addLog('Checked out: '+slot!.section);break;
 case 'sectionStatus': {requireManager('show');editable();if(!activeSections(night!).includes(cmd.section)||!['pending','ready','hold'].includes(cmd.status))throw Error('Choose an active section and valid status');(night!.sectionOps??={})[cmd.section]={status:cmd.status,by:member.name,at:new Date().toISOString()};addLog(cmd.section+': '+({pending:'Not ready',ready:'Ready',hold:'Hold'}[cmd.status as SectionStatus]));break;}
 case 'taskToggle': {requireManager('show');editable();if(typeof cmd.done!=='boolean')throw Error('Invalid completion status');const tasks=night!.tasks??=showTasks(night!);const task=tasks.find(t=>t.id===cmd.task);if(!task)throw Error('Task not found');task.done=cmd.done;if(cmd.done){task.by=member.name;task.at=new Date().toISOString()}else{delete task.by;delete task.at}addLog((cmd.done?'Completed: ':'Reopened: ')+task.title);break;}
 case 'taskAdd': {requireManager('show');editable();if(!validName(cmd.title)||!['opening','live','closing'].includes(cmd.phase))throw Error('Enter a task and choose a stage');const tasks=night!.tasks??=showTasks(night!);if(tasks.length>=60)throw Error('Maximum 60 tasks per event');tasks.push({id:uid(),title:cmd.title.trim(),phase:cmd.phase,done:false});addLog('Added task: '+cmd.title.trim());break;}
 case 'briefing': {requireManager('communications');editable();if(typeof cmd.text!=='string'||cmd.text.length>600)throw Error('Show notes must be under 600 characters');night!.briefing=cmd.text.trim();night!.briefingBy=member.name;night!.briefingAt=new Date().toISOString();addLog('Updated event announcement');break;}
 case 'issue': {editable();if(!sections.includes(cmd.section)||typeof cmd.description!=='string'||!cmd.description.trim()||cmd.description.length>350)throw Error('Enter a section and issue (max 350 characters)');const category=cmd.category??'maintenance';if(!Object.hasOwn(categories,category))throw Error('Choose an issue category');if(cmd.id!==undefined&&(!isUuid(cmd.id)||state.issues.some(i=>i.id===cmd.id)))throw Error('Invalid report identifier');const issue:Issue={id:cmd.id??uid(),night:night!.id,reporter:member.id,reporterName:member.name,section:cmd.section,description:cmd.description.trim(),status:'open',created:new Date().toISOString(),category};state.issues.unshift(issue);suiteLog(state,member,'Reported '+categories[category as Category].label,{night:night!.id,ownerOnly:category==='private',department:issueDepartment(issue)});break}
 case 'resolve': {const i=state.issues.find(i=>i.id===cmd.issue&&i.night===night?.id);if(!i||!canResolve(state,member,i))throw Error('Issue permission required');i.status='resolved';suiteLog(state,member,'Resolved '+categories[i.category??'maintenance'].label,{night:night!.id,ownerOnly:issueDepartment(i)==='Owner',department:issueDepartment(i)});break}
 case 'close':requireManager('show');if(needNight().phase!=='open')throw Error('Event is not open');if(night!.slots.some(onSite))throw Error('Check out all present actors before closing');night!.phase='closed';night!.notes=typeof cmd.notes==='string'?cmd.notes.slice(0,1000):'';addLog('Closed event');break;
 default:throw Error('Unknown action');
 }
}
