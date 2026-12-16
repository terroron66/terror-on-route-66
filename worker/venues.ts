import type {Member,State} from '../lib/haunt-model.ts';
import {canonicalSection} from '../lib/haunt-model.ts';
import type {Env} from './auth.ts';
export type Venue={id:string;name:string};
export async function venues(db:D1Database,m:Member):Promise<Venue[]>{
 const result=m.role==='owner'?await db.prepare('SELECT id,name FROM venues ORDER BY id=\'terror\' DESC,name').all<Venue>():await db.prepare("SELECT v.id,v.name FROM venues v WHERE v.id='terror' OR EXISTS(SELECT 1 FROM venue_members vm WHERE vm.venue_id=v.id AND vm.member_id=?) ORDER BY v.id='terror' DESC,v.name").bind(m.id).all<Venue>();
 return result.results;
}
export async function scopedMember(db:D1Database,m:Member,id:string):Promise<Member|null>{
 if(id==='terror')return m;
 if(!/^[a-f0-9-]{36}$/.test(id))return null;
 if(m.role==='owner')return await db.prepare('SELECT id FROM venues WHERE id=?').bind(id).first()?{...m,crew_id:null}:null;
 const row=await db.prepare('SELECT vm.crew_id FROM venue_members vm JOIN venues v ON v.id=vm.venue_id WHERE vm.venue_id=? AND vm.member_id=?').bind(id,m.id).first<{crew_id:string|null}>();
 return row?{...m,crew_id:row.crew_id}:null;
}
export async function venuePeople(db:D1Database,id:string):Promise<Member[]>{
 const sql=id==='terror'?'SELECT id,email,name,role,crew_id FROM members':"SELECT m.id,m.email,m.name,m.role,vm.crew_id FROM members m LEFT JOIN venue_members vm ON vm.member_id=m.id AND vm.venue_id=? WHERE m.role='owner' OR vm.venue_id IS NOT NULL";
 return (await (id==='terror'?db.prepare(sql):db.prepare(sql).bind(id)).all<Member>()).results;
}
export async function venueAction(env:Env,m:Member,id:string,cmd:any,s:State){
 if(m.role!=='owner')throw Error('Owner permission required');
 const db=env.DB;
 if(cmd.type==='venueCreate'){
  if(typeof cmd.name!=='string'||!cmd.name.trim()||cmd.name.length>80||!Array.isArray(cmd.sections))throw Error('Enter a venue name and sections');
  const sectionNames=[...new Set<string>(cmd.sections.map((x:unknown)=>typeof x==='string'?canonicalSection(x.trim()):''))];
  if(!sectionNames.length||sectionNames.length>20||sectionNames.some(x=>!x||x.length>60||['__proto__','constructor','prototype'].includes(x)))throw Error('Enter 1–20 distinct section names');
  const venue=crypto.randomUUID(),state:State={crew:[],nights:[],issues:[],log:[],sectionNames};
  await db.batch([db.prepare('INSERT INTO venues(id,name) VALUES(?,?)').bind(venue,cmd.name.trim()),db.prepare('INSERT INTO workspace(id,version,data) VALUES(?,0,?)').bind(venue,JSON.stringify(state))]);return;
 }
 if(id==='terror')throw Error('Terror access is managed through Account Access');
 const person=await db.prepare("SELECT id,role FROM members WHERE id=? AND role!='owner'").bind(cmd.memberId).first<{id:string;role:string}>();
 if(!person)throw Error('Select an existing staff account');
 if(cmd.type==='venueRemove'){await db.prepare('DELETE FROM venue_members WHERE venue_id=? AND member_id=?').bind(id,person.id).run();return;}
 const crew=cmd.crewId||null;if((person.role==='actor'||crew)&&!s.crew.some(c=>c.id===crew))throw Error('Link a local staff record');
 await db.prepare('INSERT INTO venue_members(venue_id,member_id,crew_id) VALUES(?,?,?) ON CONFLICT(venue_id,member_id) DO UPDATE SET crew_id=excluded.crew_id').bind(id,person.id,crew).run();
}
