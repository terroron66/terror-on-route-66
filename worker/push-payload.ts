// RFC 8291 / RFC 8188 single-record aes128gcm Web Push payloads.
// Separate ephemeral ECDH keys from the long-lived VAPID signing key.
const utf8=new TextEncoder();
export type Preview={title:string;body:string};
export type PushKeys={p256dh:string;auth:string};
export const decode64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function concat(...parts:Uint8Array[]):Uint8Array<ArrayBuffer>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length}return out}
export async function validKeys(v:unknown):Promise<boolean>{
 if(!v||typeof v!=='object')return false;
 const {p256dh,auth}=v as PushKeys;if(typeof p256dh!=='string'||typeof auth!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth))return false;
 try{const point=decode64(p256dh);if(point.length!==65||point[0]!==4||decode64(auth).length!==16)return false;
  await crypto.subtle.importKey('raw',point,{name:'ECDH',namedCurve:'P-256'},false,[]);return true;
 }catch{return false}
}
async function hkdf(ikm:Uint8Array<ArrayBuffer>,salt:Uint8Array<ArrayBuffer>,info:Uint8Array<ArrayBuffer>,length:number){
 const k=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,length*8));
}
export async function encryptPush(keys:PushKeys,preview:Preview):Promise<Uint8Array<ArrayBuffer>>{
 const ua=decode64(keys.p256dh),auth=decode64(keys.auth);
 const peer=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']) as CryptoKeyPair;
 const pub=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:peer},pair.privateKey,256));
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const ikm=await hkdf(shared,auth,concat(utf8.encode('WebPush: info\0'),ua,pub),32);
 const key=await hkdf(ikm,salt,utf8.encode('Content-Encoding: aes128gcm\0'),16);
 const nonce=await hkdf(ikm,salt,utf8.encode('Content-Encoding: nonce\0'),12);
 const plaintext=concat(utf8.encode(JSON.stringify(preview)),new Uint8Array([2]));
 if(plaintext.length+16>=4096||plaintext.length+16+86>4096)throw Error('Push preview too long');
 const aes=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},aes,plaintext));
 const header=new Uint8Array(21);header.set(salt);new DataView(header.buffer).setUint32(16,4096);header[20]=pub.length;
 return concat(header,pub,cipher)
}
