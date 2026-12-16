// QR Code Model 2, version 4-L, byte mode, fixed mask 0. No external QR services.
export function qrMatrix(text:string):boolean[][]{
 const bytes=new TextEncoder().encode(text);if(bytes.length>78)throw Error('QR link is too long');
 const bits:number[]=[];const put=(v:number,n:number)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1)};
 put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);put(0,Math.min(4,640-bits.length));while(bits.length%8)bits.push(0);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<80;i++)data.push(i%2?0x11:0xec);
 const mul=(a:number,b:number)=>{let r=0;while(b){if(b&1)r^=a;b>>>=1;a=(a<<1)^((a&128)?0x11d:0)}return r};
 let g=[1],alpha=1;for(let i=0;i<20;i++){const n=Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){n[j]^=g[j];n[j+1]^=mul(g[j],alpha)}g=n;alpha=mul(alpha,2)}
 const rem=[...data,...Array(20).fill(0)];for(let i=0;i<80;i++){const x=rem[i];for(let j=0;j<g.length;j++)rem[i+j]^=mul(g[j],x)}
 const stream=[...data,...rem.slice(80)].flatMap(b=>Array.from({length:8},(_,i)=>(b>>>(7-i))&1));
 const size=33,mat=Array.from({length:size},()=>Array(size).fill(false)),used=mat.map(r=>r.slice());
 const set=(x:number,y:number,v:boolean)=>{if(x>=0&&y>=0&&x<size&&y<size){mat[y][x]=v;used[y][x]=true}};
 for(const [cx,cy] of [[3,3],[29,3],[3,29]])for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}
 for(let i=8;i<size-8;i++){set(i,6,i%2===0);set(6,i,i%2===0)}
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(26+x,26+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 // Format information: L=01, mask 0 => 0x77C4.
 const format=0x77c4,f=(i:number)=>!!((format>>>i)&1);
 for(let i=0;i<=5;i++)set(8,i,f(i));set(8,7,f(6));set(8,8,f(7));set(7,8,f(8));for(let i=9;i<15;i++)set(14-i,8,f(i));
 for(let i=0;i<8;i++)set(size-1-i,8,f(i));for(let i=8;i<15;i++)set(8,size-15+i,f(i));set(8,size-8,true);
 let i=0;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++){const y=((right+1)&2)===0?size-1-vert:vert;for(let j=0;j<2;j++){const x=right-j;if(used[y][x])continue;mat[y][x]=!!((stream[i++]??0)^((x+y)%2===0?1:0))}}}
 return mat;
}
