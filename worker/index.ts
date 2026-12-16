import {publicApply} from './apply.ts';
import {configured,currentMember,json,login,logout,clearCookie,type Env} from './auth';
import {getLive,postLive} from './live';
import {alertSettings} from './alerts';
import {photos} from './photos';
import {scopedMember} from './venues';
import {acceptInvite,inviteInfo} from './invitations';
export default {
 async fetch(req:Request,env:Env):Promise<Response>{
  const pathname=new URL(req.url).pathname;
  if(!pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
  try{
   if(!configured(env))return json({error:'HauntDesk Live is not configured yet.'},503);
   if(pathname==='/api/apply')return await publicApply(req,env);
   if(pathname==='/api/invitations/info'&&req.method==='POST')return await inviteInfo(req,env);
   if(pathname==='/api/invitations/accept'&&req.method==='POST')return await acceptInvite(req,env);
   if(pathname==='/api/auth/login'&&req.method==='POST')return await login(req,env);
   if(pathname==='/api/auth/logout'&&req.method==='POST')return await logout(req,env);
   if(!['/api/auth/session','/api/live','/api/alerts','/api/photos'].includes(pathname))return json({error:'Not found'},404);
   const member=await currentMember(req,env);
   if(!member)return json({error:'Please sign in.'},401,{'Set-Cookie':clearCookie()});
   if(pathname==='/api/auth/session'&&req.method==='GET')return json({ok:true});
   if(pathname==='/api/alerts')return await alertSettings(req,env,member);
   const venue=new URL(req.url).searchParams.get('venue')||'terror';
   const scoped=await scopedMember(env.DB,member,venue);if(!scoped)return json({error:'Venue access denied.'},403);
   if(pathname==='/api/photos')return await photos(req,env,scoped,venue);
   if(pathname==='/api/live'&&req.method==='GET')return await getLive(env.DB,scoped,venue);
   if(pathname==='/api/live'&&req.method==='POST')return await postLive(req,env.DB,scoped,env,venue);
   return json({error:'Method not allowed'},405);
  }catch{return json({error:'Service temporarily unavailable. Try again.'},503)}
 }
}
