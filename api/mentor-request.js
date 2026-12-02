const crypto=require('node:crypto');
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
if(req.method!=='POST')return res.status(405).json({error:'Metod nije podržan.'});
const fail=(status,error)=>res.status(status).json({error});
if(!String(req.headers['content-type']||'').startsWith('application/json'))return fail(415,'Neispravan format.');
const host=String(req.headers.host||'');
if(req.headers.origin!=='https://'+host)return fail(403,'Neispravan izvor zahteva.');
const key=process.env.RESEND_API_KEY,from=process.env.NGBC_EMAIL_FROM;
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL||process.env.STORAGE_REST_API_URL||process.env.STORAGE_REST_URL;
const token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN||process.env.STORAGE_REST_API_TOKEN||process.env.STORAGE_REST_TOKEN;
if(!url||!token)return fail(503,'Evidencija trenutno nije dostupna. Pošaljite zahtev ručno.');
let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||JSON.stringify(b).length>8000)throw Error()}catch{return fail(400,'Neispravan zahtev.')}
const str=(k,max)=>typeof b[k]==='string'&&b[k].length<=max?b[k].trim():'';
if(b.consent!==true||str('website',200))return fail(400,'Potrebna je saglasnost za slanje.');
const name=str('name',100),phone=str('phone',30),email=str('email',160),date=str('date',10),time=str('time',20),preferred=str('preferred',100),goal=str('goal',100),hours=str('hours',100),business=str('business',100),communication=str('communication',100),notes=str('notes',600),id=str('id',80);
if(!name||!phone||!/^[0-9+ ()./-]{6,30}$/.test(phone)||!goal||!/^([a-f0-9-]{36})$/.test(id)|| (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return fail(400,'Proverite podatke za kontakt.');
if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return fail(400,'Izaberite datum.');
const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return fail(400,'Neispravan datum.');
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Belgrade',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=t=>Number(parts.find(x=>x.type===t).value);const today=Date.UTC(get('year'),get('month')-1,get('day'));const delta=(d.getTime()-today)/86400000;
const day=d.getUTCDay(),weekend=day===0||day===6;
if(delta<1||delta>35||(!weekend&&![2,3].includes(day))||(weekend?time!=='Po dogovoru'||!preferred:!/^(10|11|18|19|20):(00|30)$/.test(time)))return fail(400,'Izaberite važeći termin.');
async function redis(...args){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});const j=await r.json();if(!r.ok||j.error)throw Error('storage');return j.result}
try{
const ip=String(req.headers['x-forwarded-for']||'unknown').split(',')[0].trim();const hash=crypto.createHmac('sha256',token).update(ip).digest('hex');
const limits=[['ngbc:mentor:ip:'+hash+':'+Math.floor(Date.now()/3600000),8,7200],['ngbc:mentor:global:'+Math.floor(Date.now()/86400000),100,172800]];
for(const [k,max,ttl] of limits){const n=Number(await redis('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",1,k,ttl));if(n>max)return fail(429,'Previše zahteva. Pokušajte kasnije ili pošaljite poruku ručno.')}
const text=['NGBC – zahtev za besplatan mentorski razgovor','Datum: '+date,'Vreme: '+time+(weekend?' – '+preferred:''),'Ime i prezime: '+name,'Telefon: '+phone,'Željena promena: '+goal,...[['E-mail kandidata',email],['Radno vreme',hours],['Sopstveni posao',business],['Komunikacija',communication],['Cilj razgovora',notes]].filter(x=>x[1]).map(x=>x[0]+': '+x[1]),'Kandidat je potvrdio saglasnost za slanje podataka mentoru. Termin još nije potvrđen.'].join('\n');
const code=crypto.createHmac('sha256',token).update('mentor-delete:'+id).digest('hex'),recordKey='ngbc:shared:'+crypto.createHash('sha256').update(code).digest('hex');
const data={'Datum':date,'Vreme':time+(weekend?' – '+preferred:''),'Telefon':phone,'E-mail':email,'Željena promena':goal,'Radno vreme':hours,'Sopstveni posao':business,'Komunikacija':communication,'Cilj razgovora':notes,'Status':'Zahtev primljen – termin nije potvrđen'};
await redis('SET',recordKey,JSON.stringify({kind:'mentor',name,contact:phone,data,created:new Date().toISOString(),consentVersion:'mentor-v2'}),'EX',7776000,'NX');
if(!key||!from)return res.json({saved:true,sent:false,code});
const body={from,to:['newgeneration.business.centar@gmail.com'],subject:'NGBC – novi zahtev za besplatan mentorski razgovor',text,...(email?{reply_to:email}:{})};
let r;try{r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'ngbc-mentor/'+id},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});}catch{return res.json({saved:true,sent:false,code})}
return res.json({saved:true,sent:r.ok,code});
}catch{return fail(503,'Automatsko slanje nije potvrđeno. Pokušajte ponovo ili pošaljite zahtev ručno.')}
};