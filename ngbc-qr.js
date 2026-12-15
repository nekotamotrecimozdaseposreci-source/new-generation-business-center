/* QR Model 2, version 5-L, byte mode, mask 0. No remote service. */
(function(root){
function qrMatrix(value){
 const bytes=new TextEncoder().encode(value);if(bytes.length>106)throw Error('QR podržava link do 106 UTF-8 bajtova.');
 const bits=[];function put(n,len){for(let i=len-1;i>=0;i--)bits.push((n>>>i)&1)}
 put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);put(0,Math.min(4,864-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<108;i++)data.push(i%2?17:236);
 function mul(a,b){let v=0;while(b){if(b&1)v^=a;b>>>=1;a<<=1;if(a&256)a^=285}return v}
 let gen=[1],power=1;for(let i=0;i<26;i++){const next=Array(gen.length+1).fill(0);for(let j=0;j<gen.length;j++){next[j]^=gen[j];next[j+1]^=mul(gen[j],power)}gen=next;power=mul(power,2)}
 const work=data.concat(Array(26).fill(0));for(let i=0;i<data.length;i++){const f=work[i];for(let j=0;j<gen.length;j++)work[i+j]^=mul(gen[j],f)}
 const code=data.concat(work.slice(108)),n=37,m=Array.from({length:n},()=>Array(n).fill(null));const set=(r,c,v)=>{if(r>=0&&c>=0&&r<n&&c<n)m[r][c]=v?1:0};
 function finder(r,c){for(let y=-1;y<=7;y++)for(let x=-1;x<=7;x++)set(r+y,c+x,y>=0&&y<=6&&x>=0&&x<=6&&(y===0||y===6||x===0||x===6||(y>=2&&y<=4&&x>=2&&x<=4)))}
 finder(0,0);finder(0,n-7);finder(n-7,0);for(let i=8;i<n-8;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(30+y,30+x,Math.max(Math.abs(x),Math.abs(y))!==1);
 const fmt=0x77c4;for(let i=0;i<15;i++){const b=(fmt>>>i)&1;set(i<6?i:i<8?i+1:n-15+i,8,b);set(8,i<8?n-i-1:i<9?15-i:14-i,b)}set(n-8,8,1);
 let index=0,up=true;for(let c=n-1;c>0;c-=2){if(c===6)c--;for(let k=0;k<n;k++){const r=up?n-1-k:k;for(let x=c;x>=c-1;x--){if(m[r][x]!==null)continue;const b=index<code.length*8?(code[index>>>3]>>>(7-(index&7)))&1:0;m[r][x]=b^((r+x)%2===0?1:0);index++}}up=!up}return m;
}
function qrSvg(value){const m=qrMatrix(value),n=m.length+8;let d='';for(let y=0;y<m.length;y++)for(let x=0;x<m.length;x++)if(m[y][x])d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+n+' '+n+'" shape-rendering="crispEdges"><rect width="'+n+'" height="'+n+'" fill="white"/><path d="'+d+'" fill="black"/></svg>'}
root.NGBCQR={qrMatrix,qrSvg};
})(typeof module==='object'?module.exports:window);