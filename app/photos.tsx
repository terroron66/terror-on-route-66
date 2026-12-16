import {useCallback,useEffect,useRef,useState} from 'react';
import {Camera,ImagePlus,Image as ImageIcon,Trash2,X,UserRound} from 'lucide-react';
import {PHOTO_MAX_BYTES,photoLimit,type PhotoInfo,type PhotoKind,type PhotoTarget} from '../lib/photos';
const venue=()=>new URLSearchParams(location.search).get('venue')||'terror';
const url=(p:Record<string,string>)=>'/api/photos?'+new URLSearchParams({venue:venue(),...p}).toString();
const imageUrl=(id:string,target:PhotoTarget)=>url({id,target});
const labels:Record<PhotoKind,string>={costume:'Costume Photos',condition:'Condition Photos',headshot:'Profile Picture',reference:'Character & Makeup References',report:'Problem Photos',repair:'Repair Photos',incident:'Incident Photos'};
async function response(r:Response){if(!r.ok){let msg='Photo storage is unavailable. Ask the owner to finish setup.';try{msg=(await r.json() as {error?:string}).error||msg}catch{}throw Error(msg)}return r.json()}
export function usePhotoLibrary(target:PhotoTarget,entity='',scope=''){
 const [photos,setPhotos]=useState<PhotoInfo[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const sequence=useRef(0);
 const refresh=useCallback(async()=>{
  const n=++sequence.current;
  try{const r=await response(await fetch(url({target,...(entity?{entity}:{})}),{cache:'no-store'})) as {photos:PhotoInfo[]};if(n===sequence.current){setPhotos(r.photos);setError('')}}
  catch(e){if(n===sequence.current){setPhotos([]);setError(e instanceof Error?e.message:'Unable to load photos')}}
  finally{if(n===sequence.current)setLoading(false)}
 },[target,entity,scope]);
 useEffect(()=>{setPhotos([]);setLoading(true);void refresh();const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},20000);const visible=()=>{if(document.visibilityState==='visible')void refresh()};document.addEventListener('visibilitychange',visible);return()=>{sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',visible)}},[refresh]);
 return {photos,error,loading,refresh};
}
export async function compressedPhoto(file:File):Promise<Blob>{
 if(file.size>25*1024*1024)throw Error('Choose a photo under 25 MB.');
 const local=URL.createObjectURL(file);try{
  const img=new Image();await new Promise<void>((ok,no)=>{img.onload=()=>ok();img.onerror=()=>no(Error('This photo format cannot be opened. Try a JPG or use Take Photo.'));img.src=local});
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>64_000_000)throw Error('Photo resolution is too large.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Photo processing is unavailable on this device.');
  let max=1400;
  for(let i=0;i<5;i++){
   const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',i===0?.82:.69));
   if(blob&&blob.type==='image/jpeg'&&blob.size<=PHOTO_MAX_BYTES)return blob;
   max=Math.round(max*.76)
  }
  throw Error('Unable to compress this photo. Choose a smaller image.');
 }finally{URL.revokeObjectURL(local)}
}
export function PhotoGallery({target,entity,kind,library,editable}:{target:PhotoTarget;entity:string;kind:PhotoKind;library:ReturnType<typeof usePhotoLibrary>;editable:boolean}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[opened,setOpened]=useState<string|null>(null);
 const camera=useRef<HTMLInputElement>(null),picker=useRef<HTMLInputElement>(null);
 const photos=library.photos.filter(p=>p.entity_id===entity&&p.kind===kind).sort((a,b)=>a.slot-b.slot);
 const limit=photoLimit(kind),head=kind==='headshot',canAdd=editable&&!busy&&!library.loading&&!library.error&&(head||photos.length<limit);
 async function upload(files:FileList|null){
  if(!files?.length||busy)return;setBusy(true);setStatus('');
  let complete=0;const occupied=new Set(photos.map(p=>p.slot));
  try{
   const selected=Array.from(files).slice(0,head?1:limit-occupied.size);
   for(const f of selected){
    const slot=head?0:[0,1,2,3].find(n=>!occupied.has(n));if(slot===undefined)break;
    const blob=await compressedPhoto(f);
    await response(await fetch(url({target,entity,kind,slot:String(slot)}),{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob}));
    occupied.add(slot);complete++
   }
   setStatus(complete===1?'Photo saved.':complete+' photos saved.');
  }catch(e){setStatus((complete?complete+' saved. ':'')+(e instanceof Error?e.message:'Upload failed.'))}
  finally{await library.refresh();setBusy(false)}
 }
 async function remove(id:string){
  if(busy||!confirm('Remove this photo?'))return;
  setBusy(true);setStatus('');
  try{await response(await fetch(url({id,target}),{method:'DELETE'}));setOpened(null);setStatus('Photo removed.')}
  catch(e){setStatus(e instanceof Error?e.message:'Could not remove photo')}
  finally{await library.refresh();setBusy(false)}
 }
 return <div className={'photo-gallery '+(head?'headshot-gallery':'')}>
  <div className="row"><h3>{labels[kind]}</h3>{!head&&editable&&<small>{photos.length}/{limit}</small>}</div>
  {library.loading?<p className="hint">Loading photos…</p>:library.error?<div className="photo-empty"><p>{library.error}</p><button className="quiet" onClick={()=>void library.refresh()}>Retry</button></div>:photos.length?<div className={'photo-grid '+(head?'single-photo':'')}>{photos.map((p,i)=><div key={p.id} className="photo-tile">
   <button className="photo-image-button" aria-label={'View '+labels[kind]+' '+(i+1)} onClick={()=>setOpened(p.id)}><img src={imageUrl(p.id,target)} alt={labels[kind]+' '+(i+1)} loading="lazy" decoding="async"/></button>
   {kind==='condition'&&<small>{new Date(p.created_at).toLocaleDateString()}</small>}
   {editable&&<button className="photo-remove" disabled={busy} onClick={()=>void remove(p.id)} aria-label={'Remove '+labels[kind]+' '+(i+1)}><Trash2 size={15}/><span>Remove</span></button>}
  </div>)}</div>:<div className="photo-empty">{head?<UserRound size={24}/>:<ImageIcon size={22}/>}<p>{head?'No Profile Picture Yet':'No Photos Yet'}</p></div>}
  {editable&&!library.error&&<><input ref={camera} className="photo-input" type="file" accept="image/*" capture={head?'user':'environment'} onChange={e=>{const files=e.currentTarget.files;if(files)void upload(files);e.currentTarget.value=''}}/><input ref={picker} className="photo-input" type="file" accept="image/*" multiple={!head} onChange={e=>{const files=e.currentTarget.files;if(files)void upload(files);e.currentTarget.value=''}}/><div className="photo-actions"><button type="button" disabled={!canAdd} className="primary" onClick={()=>camera.current?.click()}><Camera size={18}/>{busy?'Saving…':'Take Photo'}</button><button type="button" disabled={!canAdd} onClick={()=>picker.current?.click()}><ImagePlus size={18}/>{head&&photos.length?'Replace Picture':'Choose '+(head?'Photo':'Photos')}</button></div></>}
  {status&&<p role="status" className="photo-status">{status}</p>}
  {opened&&photos.some(p=>p.id===opened)&&<div className="overlay photo-overlay" onClick={()=>setOpened(null)}><section className="dialog photo-dialog" role="dialog" aria-modal="true" aria-label={labels[kind]} onClick={e=>e.stopPropagation()}><div className="row"><h2>{labels[kind]}</h2><button aria-label="Close photo" onClick={()=>setOpened(null)}><X size={20}/></button></div><img src={imageUrl(opened,target)} alt={labels[kind]}/></section></div>}
 </div>
}

export function DraftPhotos({files,setFiles}:{files:File[];setFiles:(f:File[])=>void}){
 return <div className="photo-gallery"><h3>Attach Photos (Optional)</h3><label className="file-choice">Take or Choose Photos<input type="file" accept="image/*" multiple onChange={e=>{setFiles([...files,...Array.from(e.target.files??[])].slice(0,4));e.target.value=''}}/></label>{files.map((f,i)=><div className="row" key={i}><small>{f.name}</small><button type="button" onClick={()=>setFiles(files.filter((_,k)=>k!==i))}>Remove</button></div>)}<small>Up to four demo photos. Do not upload identifying guest images, minors or medical records.</small></div>
}
export async function uploadDraftPhotos(files:File[],target:'issue'|'incident',entity:string){
 let failed=0;for(let i=0;i<files.length;i++){try{const blob=await compressedPhoto(files[i]);await response(await fetch(url({target,entity,kind:target==='issue'?'report':'incident',slot:String(i)}),{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob}))}catch{failed++}}return failed;
}
function LoadedReportPhotos({target,entity,kind,editable}:{target:'issue'|'incident';entity:string;kind:'report'|'repair'|'incident';editable:boolean}){
 const library=usePhotoLibrary(target,entity);return <PhotoGallery target={target} entity={entity} kind={kind} editable={editable} library={library}/>;
}

export function ReportPhotos(props:{target:'issue'|'incident';entity:string;kind:'report'|'repair'|'incident';editable:boolean}){
 const [open,setOpen]=useState(false);return <details className="condition-photos" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{props.editable?'View / Add ':'View '}{labels[props.kind]}</summary>{open&&<LoadedReportPhotos {...props}/>}</details>
}
