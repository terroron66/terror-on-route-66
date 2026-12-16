/** Check-in policy is evaluated on the server using the event's Central Time and receipt time. */
export type VenueCheckIn={latitude:number;longitude:number;radiusMeters:number};
export type CheckInWindow={callTime:string;earlyMinutes:number};
export type CheckInVerification={method:'location'|'manager'|'qr'|'pin';by:string;at:string;reason?:string};
export const DEFAULT_EARLY_MINUTES=15;
const ZONE='America/Chicago';
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function wallParts(time:number){const p=Object.fromEntries(formatter.formatToParts(new Date(time)).map(p=>[p.type,p.value]));return [Number(p.year),Number(p.month),Number(p.day),Number(p.hour),Number(p.minute),Number(p.second)];}
export function centralCallTime(date:string,time:string):number {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))throw Error('Choose a valid event date and staff call time');
 const [y,m,d]=date.split('-').map(Number),[h,min]=time.split(':').map(Number);
 if(y<2000||y>2100||m<1||m>12||d<1||d>31||h>23||min>59)throw Error('Choose a valid event date and staff call time');
 const target=Date.UTC(y,m-1,d,h,min,0);let guess=target;
 for(let i=0;i<4;i++){const [wy,wm,wd,wh,wmin,ws]=wallParts(guess);const wall=Date.UTC(wy,wm-1,wd,wh,wmin,ws);const delta=target-wall;if(!delta)break;guess+=delta;}
 if(wallParts(guess).slice(0,5).join(',')!==[y,m,d,h,min].join(','))throw Error('This call time is invalid in Central Time');
 return guess;
}
export function validateVenue(value:unknown):VenueCheckIn {
 const {latitude,longitude,radiusMeters}=(value??{}) as Record<string,unknown>;
 if(typeof latitude!=='number'||!Number.isFinite(latitude)||latitude< -90||latitude>90||typeof longitude!=='number'||!Number.isFinite(longitude)||longitude< -180||longitude>180)throw Error('Enter valid venue coordinates');
 if(typeof radiusMeters!=='number'||!Number.isInteger(radiusMeters)||radiusMeters<50||radiusMeters>500)throw Error('Choose a boundary from 50 to 500 meters');
 return {latitude,longitude,radiusMeters};
}
export function validateWindow(date:string,value:unknown):CheckInWindow {
 const {callTime,earlyMinutes}=(value??{}) as Record<string,unknown>;
 if(typeof callTime!=='string')throw Error('Choose a staff call time');centralCallTime(date,callTime);
 if(typeof earlyMinutes!=='number'||!Number.isInteger(earlyMinutes)||earlyMinutes<0||earlyMinutes>120)throw Error('Choose a check-in allowance from 0 to 120 minutes');
 return {callTime,earlyMinutes};
}
export function checkInTimes(date:string,window:CheckInWindow){const validated=validateWindow(date,window);const call=centralCallTime(date,validated.callTime);return {call,opens:call-validated.earlyMinutes*60_000,closes:call+12*60*60_000};}
export function distanceMeters(lat1:number,lon1:number,lat2:number,lon2:number){const rad=Math.PI/180;const dLat=(lat2-lat1)*rad,dLon=(lon2-lon1)*rad;const a=Math.sin(dLat/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLon/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));}
export function checkInStatus(venueConfigured:boolean,date:string,window:CheckInWindow|undefined,now:number):{allowed:boolean;message:string}{
 if(!venueConfigured||!window)return {allowed:false,message:'Self Check-In is not configured. Ask a manager to verify your arrival.'};
 const {opens,closes}=checkInTimes(date,window);
 if(now<opens)return {allowed:false,message:'Check-In has not opened yet.'};
 if(now>=closes)return {allowed:false,message:'Check-In window has closed. Ask a manager to verify your arrival.'};
 return {allowed:true,message:'Check-In is open. Verify your location when you arrive.'};
}
export function verifyActorLocation(venue:VenueCheckIn|undefined,date:string,window:CheckInWindow|undefined,reading:unknown,now:number):void{
 const status=checkInStatus(Boolean(venue),date,window,now);if(!status.allowed)throw Error(status.message);
 const loc=validateVenue(venue);const {latitude,longitude,accuracy,timestamp}=(reading??{}) as Record<string,unknown>;
 if(typeof latitude!=='number'||!Number.isFinite(latitude)||latitude< -90||latitude>90||typeof longitude!=='number'||!Number.isFinite(longitude)||longitude< -180||longitude>180||typeof accuracy!=='number'||!Number.isFinite(accuracy)||accuracy<=0||typeof timestamp!=='number'||!Number.isFinite(timestamp))throw Error('Location required. Enable precise location, then try again or ask a manager.');
 if(timestamp<now-60_000||timestamp>now+10_000)throw Error('Location reading expired. Try again.');
 if(accuracy>Math.min(50,loc.radiusMeters/2))throw Error('Location is too imprecise. Move outside or ask a manager to verify your arrival.');
 if(distanceMeters(loc.latitude,loc.longitude,latitude,longitude)+accuracy>loc.radiusMeters)throw Error('Location is outside or too close to the edge of the check-in area. Move closer to the check-in point or ask a manager.');
}
