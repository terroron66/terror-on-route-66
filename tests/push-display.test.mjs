import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const handlers={},displayed=[];
vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self:{addEventListener:(name,fn)=>{handlers[name]=fn},registration:{showNotification:async(title,opts)=>displayed.push({title,...opts})}}});
async function send(data){await new Promise((resolve,reject)=>handlers.push({data,waitUntil:p=>p.then(resolve,reject)}));return displayed.at(-1)}
assert.match((await send(null)).body,/Open the app/);
assert.match((await send({json(){throw Error('Bad payload')}})).body,/Open the app/);
assert.equal((await send({json:()=>({title:'Maintenance · House',body:'Fog machine needs repair.'})})).body,'Fog machine needs repair.');
assert.match((await send({json:()=>({title:'Spoof',body:'x'.repeat(1000)})})).body,/Open the app/);
console.log('PASS: service worker renders encrypted preview data, falls back for empty or malformed payloads');
