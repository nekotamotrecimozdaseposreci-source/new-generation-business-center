const crypto=require('node:crypto');

const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const K='ngbc:planner:v1:';
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
function safeUrl(x){if(!x)return '';try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex, nofollow');
const fail=(code,error)=>res.status(code).json({error});
if(req.method!=='POST')return fail(405,'Metod nije podržan.');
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

try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body;
if(!b||typeof b.action!=='string'||JSON.stringify(b).length>(b.action==='networkSave'?1800000:180000))return fail(400,'Neispravan zahtev.');
const fields=['contacts','calls','newContacts','talks','booked','meetings','accepted','declined','registrations','orders6000','bp','sales'];
const periods=['week','month','year','threeYears'];
const campaign=async()=>await read(K+'campaign')||{name:'Tenerife 2027',target:33,deadline:'2027-01-31',condition:'Kvalifikovani regruti prema pravilima kompanije'};
const dateOk=x=>typeof x==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(x)&&!isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const mentorGoals=async id=>(await read(K+'life:'+id)||[]).filter(g=>g.mentorShare===true).map(g=>({id:g.id,title:g.title,category:g.category,deadline:g.deadline,steps:g.steps,businessStep:g.businessStep,...(g.mentorBudget===true?{currency:g.currency,cost:g.cost,monthly:g.monthly,share:g.share}: {})}));
if(b.action.startsWith('admin')){
if(!await limit('admin:'+ip,30,60)||!await admin(b.password))return fail(401,'Prijava nije uspela.');
if(b.action==='adminCampaign'){
if(!dateOk(b.deadline)||!Number.isInteger(b.target)||b.target<1||b.target>100000||!clean(b.name,120))return fail(400,'Proveri cilj.');
await write(K+'campaign',{name:clean(b.name,120),target:b.target,deadline:b.deadline,condition:clean(b.condition,1000)});return res.json({ok:true});
}
if(b.action==='adminList'){
const ids=await redis('ZRANGE',K+'members',0,499)||[];const members=[];
for(let i=0;i<ids.length;i+=50){const rows=await redis('MGET',...ids.slice(i,i+50).map(id=>K+'profile:'+id));for(const row of rows||[])if(row){const p=JSON.parse(row);members.push(p)}}
const sharedIds=await redis('ZRANGE',K+'lifeMentorMembers',0,499)||[];
const known=new Set(members.map(p=>p.id));
for(let i=0;i<sharedIds.length;i+=40){const batch=sharedIds.slice(i,i+40).filter(id=>!known.has(id));if(!batch.length)continue;const rows=await redis('MGET',...batch.map(id=>K+'life:'+id));const names=await redis('MGET',...batch.map(id=>K+'lifeMentorName:'+id));for(let j=0;j<batch.length;j++){const goals=JSON.parse(rows[j]||'[]');if(goals.some(g=>g.mentorShare===true)&&names[j])members.push({id:batch[j],name:names[j],goals:{}})}}
return res.json({members,campaign:await campaign()});
}
if(b.action==='adminDetail'&&/^[a-f0-9]{64}$/.test(b.id)){let p=await read(K+'profile:'+b.id);const lifeGoals=await mentorGoals(b.id);if(!p){if(!lifeGoals.length)return fail(404,'Nema naloga ili podeljenih ciljeva.');const name=await redis('GET',K+'lifeMentorName:'+b.id);if(!name)return fail(404,'Nema naloga.');p={id:b.id,name,goals:{}}}const dates=await redis('ZRANGE',K+'dates:'+b.id,0,1095)||[];const entries=[];for(let i=0;i<dates.length;i+=50){const rows=await redis('MGET',...dates.slice(i,i+50).map(d=>K+'day:'+b.id+':'+d));entries.push(...rows.filter(Boolean).map(JSON.parse))}return res.json({profile:p,entries,lifeGoals});}
return fail(400,'Nepoznata akcija.');
}
const u=await user(b.session);if(!u)return fail(401,'Prijavi se na Moj NGBC.');
const id=sha(u.uid+':'+u.identity),pk=K+'profile:'+id;
if(!await limit('member:'+id,120,60))return fail(429,'Pokušaj kasnije.');
let p=await read(pk);
if(b.action==='load')return res.json({profile:p||null,campaign:await campaign(),name:u.first+' '+u.last});
if(b.action==='goals'){
if(b.consent!==true)return fail(400,'Potrebna je saglasnost za poslovni pregled administratora.');
const goals={};for(const k of periods)goals[k]=clean(b.goals?.[k],3000);
p={id,name:u.first+' '+u.last,goals,updated:Date.now()};await write(pk,p);await redis('ZADD',K+'members',Date.now(),id);return res.json({profile:p});
}
if(b.action==='lifeLoad')return res.json({goals:await read(K+'life:'+id)||[]});
if(b.action==='lifeSave'){
if(!Array.isArray(b.goals)||b.goals.length>20)return fail(400,'Najviše 20 ličnih ciljeva.');
const validAmount=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000000&&Math.abs(x*100-Math.round(x*100))<0.00001;
const goals=[];const ids=new Set();
for(const g of b.goals){if(!g||typeof g.id!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(g.id)||ids.has(g.id)||!clean(g.title,120)||!['RSD','EUR'].includes(g.currency)||!validAmount(g.cost)||!validAmount(g.saved)||!validAmount(g.netPerSale)||typeof g.share!=='number'||!Number.isInteger(g.share)||g.share<0||g.share>100||g.deadline&&!dateOk(g.deadline))return fail(400,'Proveri podatke o životnom cilju.');ids.add(g.id);goals.push({id:g.id,title:clean(g.title,120),category:clean(g.category,60),why:clean(g.why,500),deadline:g.deadline||'',currency:g.currency,cost:g.cost,saved:g.saved,netPerSale:g.netPerSale,share:g.share,source:clean(g.source,80),steps:clean(g.steps,1200),businessStep:clean(g.businessStep,200),mentorShare:g.mentorShare===true,mentorBudget:g.mentorShare===true&&g.mentorBudget===true,monthly:validAmount(g.monthly)?g.monthly:0,deposits:Array.isArray(g.deposits)?g.deposits.slice(0,240).filter(d=>d&&dateOk(d.date)&&validAmount(d.amount)&&d.amount>0).map(d=>({date:d.date,amount:d.amount,note:clean(d.note,100)})):[]});}
if(goals.some(g=>g.mentorShare)){await redis('SET',K+'lifeMentorName:'+id,u.first+' '+u.last);await redis('ZADD',K+'lifeMentorMembers',Date.now(),id)}
await write(K+'life:'+id,goals);
if(!goals.some(g=>g.mentorShare)){await redis('ZREM',K+'lifeMentorMembers',id);await redis('DEL',K+'lifeMentorName:'+id)}
return res.json({goals});
}
if(b.action==='networkLoad')return res.json({data:await read(K+'network:'+id)||null,name:u.first+' '+u.last});
if(b.action==='networkSave'){
const d=b.data;if(!d||!Array.isArray(d.catalogs)||d.catalogs.length>24||!Array.isArray(d.contacts)||d.contacts.length>500)return fail(400,'Najviše 24 kataloga i 500 zapisa.');
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(x),bp=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=10000000&&Math.abs(x*100-Math.round(x*100))<.00001;
const catalogs=[],seen=new Set();
for(const c of d.catalogs){
if(!c||!validId(c.id)||seen.has(c.id)||!clean(c.name,80)||!dateOk(c.start)||!Array.isArray(c.goals)||c.goals.length!==3||!c.goals.every(bp)||!bp(c.target)||!Array.isArray(c.nodes)||c.nodes.length<1||c.nodes.length>250)return fail(400,'Proveri katalog, ciljeve ili mrežu (najviše 250 osoba po katalogu).');
if(Math.abs(c.goals.reduce((a,b)=>a+b,0)-c.target)>.011)return fail(400,'Zbir nedeljnih ciljeva mora biti jednak cilju kataloga.');if(catalogs.some(x=>Math.abs(Date.parse(x.start)-Date.parse(c.start))<20*86400000))return fail(400,'Datumi kataloga se preklapaju.');seen.add(c.id);const nodes=[],ids=new Set();
for(const n of c.nodes){if(!n||(n.id!=='root'&&!validId(n.id))||ids.has(n.id)||!clean(n.name,80)||!Array.isArray(n.bp)||n.bp.length!==3||!n.bp.every(bp)||!['active','inactive'].includes(n.status)||!(n.parent===null||n.parent==='root'||validId(n.parent)))return fail(400,'Proveri članove mreže.');ids.add(n.id);nodes.push({id:n.id,parent:n.parent,name:n.id==='root'?u.first+' '+u.last:clean(n.name,80),bp:n.bp,status:n.id==='root'?'active':n.status})}
const map=new Map(nodes.map(n=>[n.id,n]));if(map.get('root')?.parent!==null)return fail(400,'Mreža mora imati jedan vrh.');
for(const n of nodes){if(n.id==='root')continue;let x=n,visited=new Set();while(x&&x.id!=='root'){if(visited.has(x.id)||!x.parent)return fail(400,'Nije dozvoljena kružna struktura.');visited.add(x.id);x=map.get(x.parent)}if(!x)return fail(400,'Nedostaje nadređeni član.')}
catalogs.push({id:c.id,name:clean(c.name,80),start:c.start,target:c.target,goals:c.goals,nodes});
}
const contacts=[],contactIds=new Set();for(const c of d.contacts){if(!c||!validId(c.id)||contactIds.has(c.id)||!clean(c.name,80)||!['prospect','customer'].includes(c.kind)||!['new','contacted','followup','interested','closed'].includes(c.stage)||c.next&&!dateOk(c.next))return fail(400,'Proveri evidenciju kontakata.');contactIds.add(c.id);contacts.push({id:c.id,name:clean(c.name,80),kind:c.kind,stage:c.stage,next:c.next||''})}
const old=await read(K+'network:'+id);if((old?.revision||0)!==b.revision)return fail(409,'Podaci su promenjeni na drugom uređaju. Ponovo učitaj stranicu pre izmene.');
let growth=null;if(d.growth){const g=d.growth;if(!clean(g.rank,80)||!bp(g.target)||g.target<=0||!bp(g.base)||!bp(g.avg)||!Number.isInteger(g.cycles)||g.cycles<1||g.cycles>24||!Number.isInteger(g.active)||g.active<1||g.active>250||!Number.isFinite(g.conv)||g.conv<0||g.conv>100)return fail(400,'Proveri plan statusa.');growth={rank:clean(g.rank,80),target:g.target,base:g.base,avg:g.avg,cycles:g.cycles,active:g.active,conv:g.conv};}const data={catalogs,contacts,growth,revision:(old?.revision||0)+1};await write(K+'network:'+id,data);return res.json({data});
}
if(!p)return fail(400,'Prvo sačuvaj ciljeve i saglasnost.');
if(b.action==='day'||b.action==='saveDay'){
if(!dateOk(b.date))return fail(400,'Neispravan datum.');
const k=K+'day:'+id+':'+b.date;
if(b.action==='day')return res.json({entry:await read(k)});
const entry={date:b.date};for(const f of fields){const n=b.entry?.[f]??0;if(!Number.isInteger(n)||n<0||n>100000000)return fail(400,'Neispravan broj.');entry[f]=n}
entry.note=clean(b.entry?.note,2000);if(b.entry?.tasks!==undefined){if(!Array.isArray(b.entry.tasks)||b.entry.tasks.length>30)return fail(400,'Najviše 30 obaveza dnevno.');entry.tasks=b.entry.tasks.map(t=>({text:clean(t?.text,200),time:/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(t?.time||'')?t.time:'',done:t?.done===true})).filter(t=>t.text)}else{entry.tasks=(await read(k))?.tasks||[]}entry.updated=Date.now();await write(k,entry);await redis('ZADD',K+'dates:'+id,Date.parse(b.date),b.date);return res.json({entry});
}
if(b.action==='month'){if(typeof b.month!=='string'||!/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(b.month))return fail(400,'Neispravan mesec.');const start=Date.parse(b.month+'-01'),end=Date.UTC(Number(b.month.slice(0,4)),Number(b.month.slice(5,7)),1)-1;const dates=await redis('ZRANGEBYSCORE',K+'dates:'+id,start,end)||[];const rows=dates.length?await redis('MGET',...dates.map(d=>K+'day:'+id+':'+d)):[];return res.json({entries:rows.filter(Boolean).map(JSON.parse)})}
if(b.action==='summary'){const dates=await redis('ZRANGE',K+'dates:'+id,0,1095)||[];const entries=[];for(let i=0;i<dates.length;i+=50){const rows=await redis('MGET',...dates.slice(i,i+50).map(d=>K+'day:'+id+':'+d));entries.push(...rows.filter(Boolean).map(JSON.parse))}return res.json({entries});}
return fail(400,'Nepoznata akcija.');
}catch(e){return fail(503,'Servis trenutno nije dostupan.')}
};
