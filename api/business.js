const crypto=require('node:crypto');
const {NGBCSurvey:S}=require('../ngbc-business-questions.js');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const K='ngbc:business:v1:';
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
function safeUrl(x){if(!x)return '';try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex, nofollow');
const fail=(code,error)=>res.status(code).json({error});
if(!['POST','GET'].includes(req.method))return fail(405,'Metod nije podržan.');
if(req.method==='POST'&&(req.headers.origin!=='https://'+req.headers.host||!String(req.headers['content-type']||'').startsWith('application/json')))return fail(403,'Neispravan zahtev.');
res.setHeader('Referrer-Policy','no-referrer');
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL||process.env.STORAGE_REST_API_URL||process.env.STORAGE_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN||process.env.STORAGE_REST_API_TOKEN||process.env.STORAGE_REST_TOKEN;
if(!url||!token)return fail(503,'Skladište podataka nije podešeno.');
async function redis(...args){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7000)});const j=await r.json();if(!r.ok||j.error)throw Error('storage');return j.result}
const read=async k=>JSON.parse(await redis('GET',k)||'null');
const write=(k,v)=>redis('SET',k,JSON.stringify(v));
const ip=sha(String(req.headers['x-forwarded-for']||'unknown').split(',')[0]);
async function limit(name,max,sec){const k=K+'rate:'+name+':'+Math.floor(Date.now()/(sec*1000));const n=await redis('INCR',k);if(n===1)await redis('EXPIRE',k,sec*2);return n<=max}
async function user(session){if(typeof session!=='string'||!/^[a-f0-9]{64}$/.test(session))return null;const uid=await redis('GET','ngbc365:session:'+sha(session));if(!uid||!/^[a-f0-9]{64}$/.test(uid))return null;const u=await read('ngbc365:user:'+uid);return u&&u.salt?{uid,identity:sha(u.salt),first:clean(u.first,100),last:clean(u.last,100),phone:clean(u.phone,40)}:null}
async function admin(password){if(typeof password!=='string'||password.length>256)return false;const stored=await read('ngbc365:admin-password-v2');if(stored){const actual=crypto.scryptSync(crypto.createHmac('sha256',token).update(password).digest(),stored.salt,32);const expected=Buffer.from(stored.hash,'hex');return expected.length===32&&crypto.timingSafeEqual(actual,expected)}const configured=process.env.NGBC365_ADMIN_PASSWORD;if(!configured)return false;return crypto.timingSafeEqual(Buffer.from(sha(password),'hex'),Buffer.from(sha(configured),'hex'))}
const config=async()=>({invite:'https://shop.oriflame.com/RS-tamarapavlovicc/cMHOb4RxF',...((await read(K+'settings'))||{})});
const list=async(key,limit=250)=>{const ids=await redis('ZREVRANGE',K+key,0,limit-1)||[];if(!ids.length)return[];const rows=await redis('MGET',...ids.map(x=>K+key+':'+x));return rows.filter(Boolean).map(JSON.parse)};
const eventKinds=['join','qr','tap','ngbc'];
if(req.method==='GET'){
 const params=new URL(req.url,'https://ngbc.invalid').searchParams;
 const kinds=eventKinds.filter(k=>params.has(k));if(kinds.length!==1)return fail(400,'Neispravan link.');
 const kind=kinds[0],id=params.get(kind);if(!/^[a-f0-9-]{36}$/.test(id))return fail(400,'Neispravan link.');
 let dest;try{dest=kind==='ngbc'?'/moj-ngbc.html':safeUrl((await config()).invite)}catch{return fail(503,'Pozivni link trenutno nije dostupan.')}
 if(!dest)return fail(404,'Pozivni link nije podešen.');
 try{const row=await read(K+'surveys:'+id);if(row&&!row.profile?.declined&&row.consent===true&&row.trackConsent===true&&!/prefetch|prerender/i.test(String(req.headers['sec-purpose']||'')+' '+String(req.headers.purpose||''))){const now=Date.now(),key=K+'event:'+kind;await redis('ZADD',key,'NX',now,id);await redis('ZREMRANGEBYSCORE',key,'-inf',now-7776000000)}}catch{}
 res.setHeader('Location',dest);return res.status(302).end();
}
try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||JSON.stringify(b).length>45000)return fail(400,'Neispravan zahtev.');
if(b.action==='public'){const c=await config();return res.json({invite:safeUrl(c.invite),welcome:safeUrl(c.welcome),terms:clean(c.terms,4000),contact:clean(c.contact,40)})}
if(b.action==='submit'){
if(b.consent!==true)return fail(400,'Potrebna je saglasnost za čuvanje i pregled odgovora.');
if(!await limit('submit:'+ip,12,900))return fail(429,'Previše pokušaja. Pokušaj kasnije.');
const a=b.answers;if(!a||typeof a!=='object'||Array.isArray(a))return fail(400,'Nedostaju odgovori.');
const answers={};for(const q of S.questions(a)){const v=a[q.id];if(!Array.isArray(v)||!v.length||new Set(v).size!==v.length||v.some(i=>!Number.isInteger(i)||i<0||i>=q.options.length)||(q.limit&&v.length>q.limit)||(v.some(i=>q.exclusive.includes(i))&&v.length>1))return fail(400,'Proveri odgovor: '+q.id);answers[q.id]=v}
const profile=S.profile(answers);
const id=crypto.randomUUID(),now=Date.now(),u=await user(b.session);
const contactIntent=b.contactIntent===undefined?'':clean(b.contactIntent,20);
if(b.contactIntent!==undefined&&!['yes','info','alone','no'].includes(contactIntent))return fail(400,'Izaberi da li želiš kontakt.');
const wantsContact=['yes','info'].includes(contactIntent),contactMethod=clean(b.contactMethod,20);
if(wantsContact&&(b.contactConsent!==true||!clean(b.phone,40)||!['viber','call','whatsapp'].includes(contactMethod)))return fail(400,'Za kontakt su potrebni broj telefona, način kontakta i saglasnost.');
const phone=contactIntent&&!wantsContact?'':clean(b.phone,40),email=contactIntent?'':clean(b.email,120);if(phone&&(!/^[+0-9 ()-]+$/.test(phone)||phone.replace(/\D/g,'').length<6||phone.replace(/\D/g,'').length>16))return fail(400,'Proveri broj telefona.');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail(400,'Proveri mejl adresu.');
const row={id,created:now,route:profile.route,profile,answers:S.questions(answers).map(q=>({id:q.id,question:q.title,selected:answers[q.id].map(i=>q.options[i])})),name:contactIntent&&!wantsContact?'':clean(b.name,120),referrerName:clean(b.referrerName,120),contact:contactIntent?phone:(clean(b.contact,120)||phone||email),phone,email,contactIntent,contactMethod:wantsContact?contactMethod:'',contactConsent:wantsContact&&b.contactConsent===true,trackConsent:b.trackConsent===true,consent:true,status:contactIntent?(wantsContact?'Novo':'Ne želi kontakt'):(profile.declined?'Ne želi kontakt':'Novo'),uid:contactIntent?null:(u?.uid||null)};
await redis('SET',K+'surveys:'+id,JSON.stringify(row),'EX',7776000);await redis('ZADD',K+'surveys',now,id);await redis('ZREMRANGEBYSCORE',K+'surveys','-inf',now-7776000000);return res.json({id,saved:true});
}
if(['academy','requestAccess','complete'].includes(b.action)){
const u=await user(b.session);if(!u)return fail(401,'Prijavi se na Moj NGBC.');const key=K+'access:'+u.uid;const record=await read(key);const approved=record&&record.identity===u.identity&&['kupac','saradnik','lider'].includes(record.role);
if(b.action==='requestAccess'){if(!await limit('request:'+u.uid,5,900))return fail(429,'Pokušaj kasnije.');if(approved)return res.json({role:record.role});const member=clean(b.member,50);if(!member)return fail(400,'Unesi svoj Oriflame broj.');const row={id:u.uid,identity:u.identity,first:u.first,last:u.last,phone:u.phone,member,role:'pending',created:Date.now()};await write(key,row);await write(K+'requests:'+u.uid,row);await redis('ZADD',K+'requests',Date.now(),u.uid);return res.json({role:'pending'})}
const c=await config(),lessons=(await list('lessons',500)).filter(x=>x.active&&(x.access==='all'||approved&&(x.access==='buyer'||x.access==='partner'&&['saradnik','lider'].includes(record.role)||x.access==='leader'&&record.role==='lider')));
const doneKey=K+'done:'+u.uid+':'+u.identity;
if(b.action==='complete'){if(!lessons.some(x=>x.id===b.id))return fail(403,'Edukacija nije dostupna.');await redis(b.done===true?'SADD':'SREM',doneKey,b.id);return res.json({ok:true})}
return res.json({role:approved?record.role:record?.identity===u.identity?record.role:'none',contact:clean(c.contact,40),lessons,done:await redis('SMEMBERS',doneKey)||[]})
}
if(!String(b.action||'').startsWith('admin'))return fail(400,'Nepoznata radnja.');
if(!await limit('admin-ip:'+ip,100,900))return fail(429,'Previše zahteva.');const failureKey=K+'admin-fail:'+ip+':'+Math.floor(Date.now()/900000);if(Number(await redis('GET',failureKey)||0)>=5)return fail(429,'Previše pokušaja prijave.');
if(!await admin(b.password)){const n=await redis('INCR',failureKey);if(n===1)await redis('EXPIRE',failureKey,1800);return fail(401,'Administratorska prijava nije potvrđena.')}
if(b.action==='adminLoad'){const surveys=await list('surveys',500),ids=surveys.map(x=>x.id),events={};for(const kind of eventKinds){const scores=ids.length?await redis('ZMSCORE',K+'event:'+kind,...ids):[];events[kind]=0;surveys.forEach((row,i)=>{row.events=row.events||{};row.events[kind]=scores?.[i]!=null;if(row.events[kind])events[kind]++})}return res.json({surveys,events,lessons:await list('lessons',500),requests:await list('requests',500),settings:await config()})}
if(b.action==='adminSettings'){const c={invite:safeUrl(b.invite),welcome:safeUrl(b.welcome),terms:clean(b.terms,4000),contact:clean(b.contact,40)};if((b.invite&&!c.invite)||(b.welcome&&!c.welcome))return fail(400,'Link mora biti HTTPS.');if(c.invite&&Buffer.byteLength(c.invite,'utf8')>106)return fail(400,'Pozivni link može imati najviše 106 bajtova zbog QR koda.');await write(K+'settings',c);return res.json({ok:true})}
if(b.action==='adminLesson'){const id=clean(b.id,64)||crypto.randomUUID();if(!/^[a-f0-9-]{36}$/.test(id))return fail(400,'Neispravan ID.');const rawManuals=Array.isArray(b.manuals)?b.manuals:[];if(rawManuals.length>12||rawManuals.some(x=>!x||!clean(x.title,180)||!safeUrl(x.url)))return fail(400,'Za svaki priručnik unesi naziv i HTTPS link (najviše 12).');const manuals=rawManuals.map(x=>({title:clean(x.title,180),url:safeUrl(x.url)}));const lesson={id,category:clean(b.category,120),title:clean(b.title,180),url:safeUrl(b.url),pass:b.url?clean(b.pass,180):'',manuals,description:clean(b.description,2500),duration:clean(b.duration,50),access:clean(b.access,20),active:b.active===true,created:Date.now()};if(!lesson.title||!lesson.category||(b.url&&!lesson.url)||(!lesson.url&&!manuals.length)||!['all','buyer','partner','leader'].includes(lesson.access))return fail(400,'Unesi naziv, kategoriju, najmanje jedan priručnik ili HTTPS video link i nivo pristupa.');await write(K+'lessons:'+id,lesson);await redis('ZADD',K+'lessons',Date.now(),id);return res.json({ok:true})}
if(b.action==='adminDeleteLesson'){await redis('DEL',K+'lessons:'+clean(b.id,64));await redis('ZREM',K+'lessons',clean(b.id,64));return res.json({ok:true})}
if(b.action==='adminApprove'){const id=clean(b.id,64);if(!/^[a-f0-9]{64}$/.test(id)||!['pending','kupac','saradnik','lider','denied'].includes(b.role))return fail(400,'Neispravan zahtev.');const r=await read(K+'requests:'+id);if(!r)return fail(404,'Zahtev nije pronađen.');r.role=b.role;await write(K+'access:'+id,r);await write(K+'requests:'+id,r);return res.json({ok:true})}
if(b.action==='adminSurvey'){const id=clean(b.id,64),r=await read(K+'surveys:'+id);if(!r)return fail(404,'Anketa nije pronađena.');if(b.delete===true){await redis('DEL',K+'surveys:'+id);await redis('ZREM',K+'surveys',id);for(const kind of eventKinds)await redis('ZREM',K+'event:'+kind,id)}else{r.status=clean(b.status,80);r.note=clean(b.note,2000);await redis('SET',K+'surveys:'+id,JSON.stringify(r),'KEEPTTL')}return res.json({ok:true})}
return fail(400,'Nepoznata radnja.');
}catch(e){return fail(503,'NGBC servis trenutno nije dostupan. Pokušaj ponovo.')}
};
