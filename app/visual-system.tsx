import {House,Church,Drama,FlaskConical,Wrench,MapPin} from 'lucide-react';
import {canonicalSection} from '../lib/haunt-model';
const sectionVisuals = {
 House:{tone:'house',Icon:House},
 'Cemetery/Church':{tone:'cemetery',Icon:Church},
 Clown:{tone:'clown',Icon:Drama},
 Lab:{tone:'lab',Icon:FlaskConical},
 Junkyard:{tone:'junkyard',Icon:Wrench}
} as const;
function visual(section:string){
 return sectionVisuals[canonicalSection(section) as keyof typeof sectionVisuals]??{tone:'unknown',Icon:MapPin};
}
export const sectionTone=(section:string)=>visual(section).tone;
export function SectionEmblem({section}:{section:string}){
 const {tone,Icon}=visual(section);
 return <span className="section-emblem" data-section={tone} aria-hidden="true"><Icon size={20} strokeWidth={2}/></span>;
}
export function SectionTag({section}:{section:string}){
 const {tone,Icon}=visual(section);
 return <span data-section={tone} className="section-tag"><Icon size={14} strokeWidth={2.2} aria-hidden="true"/><span>{canonicalSection(section)}</span></span>;
}
const areaMap:Record<string,string>={Home:'show',Staff:'team',Crew:'team',Profile:'team',Availability:'team',Schedule:'schedule',Events:'schedule',Departments:'departments',Messages:'messages',Briefing:'messages',Issues:'issues',Checklist:'checklist',Activity:'activity',Team:'settings',Wardrobe:'costume',Payroll:'team',Notifications:'messages',Venues:'settings',Incidents:'issues',Recruitment:'team',Managers:'settings',More:'settings',Share:'settings',SignOut:'settings'};
export const areaTone=(area:string)=>areaMap[area]??'settings';
const departmentMap:Record<string,string>={'Show Control':'show','Actor Operations':'team','Section Leads':'schedule','Maintenance':'maintenance','Costume & Makeup':'costume','Guest Services':'departments','Recruitment / HR':'team','Safety & Incidents':'issues','Payroll':'team','Communications':'messages','Owner':'private'};
export const departmentTone=(department:string)=>departmentMap[department]??'settings';
