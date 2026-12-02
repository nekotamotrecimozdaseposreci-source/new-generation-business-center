const crypto=require('node:crypto');
const quizNames=['preduzetnistvo','liderstvo','komunikacija','emocije','samopouzdanje','disciplina','promene'];
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
const fail=(status,error)=>res.status(status).json({error});
if(req.method!=='POST')return fail(405,'Metod nije podržan.');
if(req.headers.origin!=='https://'+req.headers.host||!String(req.headers['content-type']||'').startsWith('application/json'))return fail(403,'Neispravan zahtev.');
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL||process.env.STORAGE_REST_API_URL||process.env.STORAGE_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN||process.env.STORAGE_REST_API_TOKEN||process.env.STORAGE_REST_TOKEN;
if(!url||!token)return fail(503,'Sinhronizacija trenutno nije dostupna.');
async function redis(...a){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(a),signal:AbortSignal.timeout(5000)});const j=await r.json();if(!r.ok||j.error)throw Error('storage');return j.result}
try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body;
if(!b||JSON.stringify(b).length>16000)return fail(400,'Neispravan zahtev.');
if(typeof b.session!=='string'||!/^[a-f0-9]{64}$/.test(b.session))return fail(401,'Prijavite se na Moj NGBC.');
const uid=await redis('GET','ngbc365:session:'+sha(b.session));
if(!uid||!/^[a-f0-9]{64}$/.test(uid))return fail(401,'Prijava je istekla.');
const userKey='ngbc365:user:'+uid,raw=await redis('GET',userKey);if(!raw)return fail(401,'Nalog nije dostupan.');
const u=JSON.parse(raw);if(typeof u.salt!=='string')return fail(401,'Nalog nije dostupan.');
const k='ngbc:sync:'+uid+':'+sha(u.salt);
const types=['ability','life','day'];
if(b.action==='delete'){if(b.kind&&!types.includes(b.kind))return fail(400,'Neispravna oblast.');if(b.kind)await redis('DEL',k+':'+b.kind);else await redis('DEL',...types.map(t=>k+':'+t));return res.json({deleted:true})}
if(b.action==='put'){
if(b.consent!==true||!types.includes(b.kind)||!Array.isArray(b.records)||b.records.length<1||b.records.length>50)return fail(400,'Potrebna je saglasnost i važeći rezultat.');
const items=[],valid=(v,n,max)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=max);
for(const r of b.records){
if(!r||typeof r!=='object')return fail(400,'Neispravan rezultat.');
let data,id;
if(b.kind==='day'){if(!Number.isInteger(r.day)||r.day<1||r.day>30)return fail(400,'Neispravan dan.');data={day:r.day};id=String(r.day)}
else{if(!Number.isSafeInteger(r.date)||r.date<Date.UTC(2025,0,1)||r.date>Date.now()+86400000)return fail(400,'Neispravan datum.');if(b.kind==='ability'){if(!quizNames.includes(r.quiz)||!valid(r.scores,8,4))return fail(400,'Neispravan kviz.');data={date:r.date,quiz:r.quiz,scores:r.scores,total:r.scores.reduce((a,b)=>a+b,0)}}else{if(!valid(r.values,8,10)&&!valid(r.values,9,10))return fail(400,'Neispravna procena.');data={date:r.date,values:r.values}}id=sha(JSON.stringify(data))}
items.push(id,JSON.stringify(data))}
const lua="if redis.call('GET',KEYS[1])~=ARGV[1] then return -1 end; local n=redis.call('HLEN',KEYS[2]); local extra=0; for i=2,#ARGV,2 do if redis.call('HEXISTS',KEYS[2],ARGV[i])==0 then extra=extra+1 end end; if n+extra>1000 then return -2 end; for i=2,#ARGV,2 do redis.call('HSET',KEYS[2],ARGV[i],ARGV[i+1]) end; return 1";
const ok=Number(await redis('EVAL',lua,2,userKey,k+':'+b.kind,raw,...items));
if(ok===-1)return fail(401,'Nalog nije dostupan.');if(ok===-2)return fail(409,'Dostignut je limit istorije. Preuzmite ili obrišite stare rezultate.');if(ok!==1)throw Error('write');
}else if(b.action!=='load')return fail(400,'Neispravan zahtev.');
const wanted=b.kind?[b.kind]:types;if(wanted.some(t=>!types.includes(t)))return fail(400,'Neispravna oblast.');
const result={};for(const t of wanted){const vals=await redis('HVALS',k+':'+t);result[t]=(vals||[]).map(x=>JSON.parse(x)).sort((a,b)=>t==='day'?a.day-b.day:a.date-b.date)}
return res.json({records:result});
}catch{return fail(503,'Sinhronizacija nije potvrđena. Pokušajte ponovo.')}
};