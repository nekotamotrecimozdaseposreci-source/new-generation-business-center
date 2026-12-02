const crypto=require('node:crypto');
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
if(req.method!=='POST')return res.status(405).json({error:'Metod nije podržan.'});
if(req.headers.origin!=='https://'+req.headers.host||!String(req.headers['content-type']||'').startsWith('application/json'))return res.status(403).json({error:'Neispravan zahtev.'});
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL||process.env.STORAGE_REST_API_URL||process.env.STORAGE_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN||process.env.STORAGE_REST_API_TOKEN||process.env.STORAGE_REST_TOKEN;
if(!url||!token)return res.status(503).json({error:'Evidencija trenutno nije dostupna.'});
async function redis(...a){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(a),signal:AbortSignal.timeout(5000)});const j=await r.json();if(!r.ok||j.error)throw Error('storage');return j.result}
try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||JSON.stringify(b).length>10000)return res.status(400).json({error:'Neispravan zahtev.'});
if(b.action==='delete'){if(typeof b.code!=='string'||!/^[a-f0-9]{64}$/.test(b.code))return res.status(400).json({error:'Neispravan kod.'});await redis('DEL','ngbc:shared:'+crypto.createHash('sha256').update(b.code).digest('hex'));return res.json({deleted:true})}
if(b.consent!==true||b.website)return res.status(400).json({error:'Potrebna je saglasnost.'});
let name=typeof b.name==='string'?b.name.trim():'',contact=typeof b.contact==='string'?b.contact.trim():'';
if(b.simple===true&&['ability','life','metrics','progress'].includes(b.kind)){
if(b.session){
if(typeof b.session!=='string'||!/^[a-f0-9]{64}$/.test(b.session))return res.status(401).json({error:'Prijavite se ponovo na Moj NGBC.'});
const uid=await redis('GET','ngbc365:session:'+crypto.createHash('sha256').update(b.session).digest('hex'));
const raw=uid&&await redis('GET','ngbc365:user:'+uid);
if(!raw)return res.status(401).json({error:'Prijava je istekla. Prijavite se ponovo na Moj NGBC.'});
const u=JSON.parse(raw);name=[u.first,u.last].join(' ').trim();contact=u.phone;
}else{name='Anonimni korisnik';contact='Bez kontakta';}
}
if(!name||name.length>125||!contact||contact.length>160)return res.status(400).json({error:'Unesite ime i kontakt.'});
const quizzes=['preduzetnistvo','liderstvo','komunikacija','emocije','samopouzdanje','disciplina','promene'];
let data;const scores=(v,n,max)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=max);
if(b.kind==='ability'&&quizzes.includes(b.quiz)&&scores(b.scores,8,4))data={quiz:b.quiz,scores:b.scores};
else if(b.kind==='life'&&(scores(b.scores,8,10)||scores(b.scores,9,10)))data={scores:b.scores};
else if(b.kind==='progress'&&Number.isInteger(b.completed)&&b.completed>=0&&b.completed<=30)data={completed:b.completed};
else if(b.kind==='metrics'&&Array.isArray(b.values)&&[18,20].includes(b.values.length)&&b.values.every(r=>Array.isArray(r)&&r.length===2&&r.every(x=>typeof x==='string'&&x.length<=200)))data={values:b.values};
else return res.status(400).json({error:'Neispravan rezultat.'});
const ip=crypto.createHmac('sha256',token).update(String(req.headers['x-forwarded-for']||'unknown').split(',')[0]).digest('hex');
for(const [k,max] of [['ngbc:share:ip:'+ip+':'+Math.floor(Date.now()/3600000),15],['ngbc:share:global:'+Math.floor(Date.now()/3600000),250]]){const n=await redis('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],7200) end; return n",1,k);if(Number(n)>max)return res.status(429).json({error:'Previše zahteva. Pokušajte kasnije.'})}
const code=crypto.randomBytes(32).toString('hex'),id=crypto.createHash('sha256').update(code).digest('hex');await redis('SET','ngbc:shared:'+id,JSON.stringify({kind:b.kind,name,contact,data,created:new Date().toISOString(),consentVersion:b.simple===true?'share-v2':'share-v1'}),'EX',7776000);
let notified=false;const mailKey=process.env.RESEND_API_KEY,from=process.env.NGBC_EMAIL_FROM;
if(mailKey&&from){try{const labels={ability:'Kviz sposobnosti',life:'Mapa životnog zadovoljstva',progress:'Napredak u programu',metrics:'Moj život u brojkama'};const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+mailKey,'Content-Type':'application/json','Idempotency-Key':'ngbc-share/'+id},body:JSON.stringify({from,to:['newgeneration.business.centar@gmail.com'],subject:'NGBC – novi podeljeni rezultat',text:'Korisnik je dobrovoljno podelio rezultat: '+labels[b.kind]+'.\nOtvorite zaštićenu administraciju: https://new-generation-business-center.vercel.app/api/admin365\nLični podaci i odgovori nisu uključeni u ovo obaveštenje.'}),signal:AbortSignal.timeout(5000)});notified=result.ok}catch{}}
return res.json({saved:true,code,notified});
}catch{return res.status(503).json({error:'Deljenje nije potvrđeno. Pokušajte kasnije.'})}
};