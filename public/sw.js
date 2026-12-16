// Private staff app: never cache authenticated pages, staff records, API responses or credentials.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
 // Network-only; an offline launch cannot show stale staff data or record a fake check-in.
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HauntDesk Live</title><body style="background:#101114;color:#fff;font:16px system-ui;padding:24px"><h1>HauntDesk Live</h1><p>You are offline. Reconnect and reopen the app, or contact your manager. No attendance actions can be saved offline.</p><a href="/" style="color:#ff896d">Try again</a></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
// Preview payloads are encrypted by Web Push. Missing or invalid payloads are generic.
self.addEventListener('push',event=>{
 let title='HauntDesk Live',body='There is a new staff update. Open the app to view it.';
 try{const data=event.data?.json();if(typeof data?.title==='string'&&data.title.trim()&&data.title.length<=160&&typeof data.body==='string'&&data.body.length<=480){title=data.title;body=data.body}}catch{/* use generic notice */}
 event.waitUntil(self.registration.showNotification(title,{body,icon:'/icons/icon-192.png',data:{url:'/'}}));
});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const win of windows){if(new URL(win.url).origin===self.location.origin){await win.focus();return}}await self.clients.openWindow('/')})())});
