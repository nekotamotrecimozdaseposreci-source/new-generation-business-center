'use strict';
// Account-based mentorship, separate from manually entered BP trees.
const crypto=require('node:crypto');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const K='ngbc:planner:v1:',G=K+'mentorGraph:v1';
function ancestors(g,id){const a=[],seen=new Set([id]);let p=g[id]?.parent;while(p){if(seen.has(p)||!g[p])return null;seen.add(p);a.push(p);p=g[p].parent}return a}
function desc(g,actor,target){const chain=ancestors(g,target);return !!(chain&&chain.includes(actor))}
function view(x){return {id:x.id,name:x.name,parent:x.parent||'',pendingParent:x.pendingParent??null,approved:x.approved===true,requested:x.requested===true,share:x.share===true,combinedConsent:x.share===true&&x.consentVersion===2,joined:x.joined,rank:clean(x.rank,80),hasPhoto:x.hasPhoto===true}}
module.exports=async function mentorship({b,res,fail,redis,read,user,admin,limit,ip,id,u}){
 const isAdmin=b.action.startsWith('adminMentor');
 if(isAdmin){if(!await limit('mentoradmin:'+ip,40,60)||!await admin(b.password))return fail(401,'Prijava nije uspela.')}
 else if(!u||!valid(id))return fail(401,'Prijavi se na Moj NGBC.');
 const raw=await redis('GET',G),graph=JSON.parse(raw||'{}');
 const own=graph[id];
 const photoKey=x=>K+'mentorPhoto:'+x;
 function mayShareNetwork(row,network){return row?.share===true&&(row.consentVersion===2||(row.consentVersion===undefined&&network?.mentorShare===true))}
 function publicCatalog(c,allowed){return {name:c.name,start:c.start,end:c.end||'',target:c.target,goals:c.goals,customerGoal:c.customerGoal||0,recruitGoal:c.recruitGoal||0,nodes:(c.nodes||[]).map(n=>({id:n.id,name:n.name,parent:n.parent,bp:n.bp,status:n.status,rank:n.rank||'',bpUpdated:n.bpUpdated||null,accountId:allowed.has(n.accountId)?n.accountId:''}))}}

 const newRow=()=>({id,uid:u.uid,name:(u.first+' '+u.last).trim(),parent:'',pendingParent:null,approved:false,requested:false,share:false,joined:Date.now()});
 let photoChange=null;
 function validPhoto(s){if(typeof s!=='string'||s.length>65000||!/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.test(s))return false;const base=s.slice(23),buf=Buffer.from(base,'base64');return buf.length>=32&&buf.toString('base64')===base&&buf[0]===255&&buf[1]===216&&buf[2]===255&&buf.at(-2)===255&&buf.at(-1)===217}
 function editProfile(row){if(b.rank!==undefined){if(typeof b.rank!=='string'||b.rank.length>80)return false;row.rank=clean(b.rank,80)}if(b.photo!==undefined){if(b.photo!==''&&!validPhoto(b.photo))return false;row.hasPhoto=!!b.photo;photoChange=b.photo}return true}
 async function photoOf(x){if(!x?.hasPhoto)return '';const v=await redis('GET',photoKey(x.id));return validPhoto(v)?v:''}
 async function live(rows){const result=new Set();for(let i=0;i<rows.length;i+=50){const batch=rows.slice(i,i+50),data=await redis('MGET',...batch.map(x=>'ngbc365:user:'+x.uid));batch.forEach((x,j)=>{if(!data?.[j])return;try{const z=JSON.parse(data[j]);if(z.salt&&sha(x.uid+':'+sha(z.salt))===x.id)result.add(x.id)}catch{}})}return result}
 async function save(){const code=await redis('EVAL',"local v=redis.call('GET',KEYS[1]); if (v or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); if ARGV[3]=='set' then redis.call('SET',KEYS[2],ARGV[4]) elseif ARGV[3]=='delete' then redis.call('DEL',KEYS[2]) end; return 1",2,G,photoKey(id||'none'),raw||'',JSON.stringify(graph),photoChange===null?'keep':photoChange?'set':'delete',photoChange||'');if(Number(code)!==1)return fail(409,'Struktura je u međuvremenu promenjena. Osveži i pokušaj ponovo.');return res.json({ok:true})}
 async function canRead(target){if(!valid(target)||!graph[target])return false;const chain=ancestors(graph,target);if(!chain)return false;if(!isAdmin&&(!own?.approved||!graph[target].share||!desc(graph,id,target)))return false;const active=await live([graph[target],...chain.map(x=>graph[x])]);return active.has(target)&&(isAdmin||chain.every(x=>active.has(x)))}
 async function profileDetails(target){const profile=await read(K+'profile:'+target);const ds=await redis('ZRANGE',K+'dates:'+target,-120,-1)||[],entries=[];for(let i=0;i<ds.length;i+=40){const vals=await redis('MGET',...ds.slice(i,i+40).map(d=>K+'day:'+target+':'+d));for(const v of vals||[])if(v){const e=JSON.parse(v);const {note,...rest}=e;entries.push({...rest,tasks:(e.tasks||[]).map(t=>({text:t.text,time:t.time,done:t.done===true}))})}}
 const network=await read(K+'network:'+target);
 // Only explicitly shared network, never customer contact details or personal finances.
 const networkShared=mayShareNetwork(graph[target],network);
 const allowed=new Set(Object.values(graph).filter(x=>x.share&&desc(graph,target,x.id)&&(isAdmin||desc(graph,id,x.id))).map(x=>x.id));const catalogs=networkShared?(network?.catalogs||[]).map(c=>publicCatalog(c,allowed)):[];
 return {person:{...view(graph[target]),photo:await photoOf(graph[target])},goals:profile?.goals||{},entries,catalogs,growth:networkShared?network?.growth:null,networkShared,updated:profile?.updated||null}
 }
 if(b.action==='teamHome'){
 const approved=Object.values(graph).filter(x=>x.approved&&x.id!==id),active=await live(approved);
 const mentors=approved.filter(x=>active.has(x.id)&&!desc(graph,id,x.id)).map(x=>({id:x.id,name:x.name})).sort((a,b)=>a.name.localeCompare(b.name,'sr'));
 const visible=own?.approved?Object.values(graph).filter(x=>x.id!==id&&((x.share&&desc(graph,id,x.id))||x.pendingParent===id)):[],activeRows=await live([...new Map([...visible,...visible.flatMap(x=>(ancestors(graph,x.id)||[]).map(y=>graph[y]))].map(x=>[x.id,x])).values()]);
 const members=visible.filter(x=>activeRows.has(x.id)&&(x.pendingParent===id||(ancestors(graph,x.id)||[]).every(y=>activeRows.has(y)))).map(x=>({...view(x),depth:desc(graph,id,x.id)?ancestors(graph,x.id).indexOf(id)+1:0,pending:x.pendingParent===id}));
 const businessCatalogs={};if(typeof b.start==='string'&&typeof b.end==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(b.start)&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(b.end)){
 const allowed=new Set(members.filter(x=>x.depth>0&&x.share).map(x=>x.id));
 const ids=[...allowed];for(let i=0;i<ids.length;i+=25){const batch=ids.slice(i,i+25),values=await redis('MGET',...batch.map(x=>K+'network:'+x));for(let j=0;j<batch.length;j++){const target=batch[j],n=values?.[j]?JSON.parse(values[j]):null;if(!mayShareNetwork(graph[target],n))continue;const c=n?.catalogs?.find(x=>x.start===b.start&&(x.end||new Date(Date.parse(x.start)+19*86400000).toISOString().slice(0,10))===b.end);if(c)businessCatalogs[target]=publicCatalog(c,allowed);}}
 }
 return res.json({own:own?{...view(own),photo:await photoOf(own)}:null,name:(u.first+' '+u.last).trim(),mentors,members,businessCatalogs});
 }
 if(b.action==='teamProfile'){
 if(!own&&Object.keys(graph).length>=5000)return fail(409,'Dostignut je kapacitet mentorskog sistema.');
 const row=own||newRow();
 if(!editProfile(row))return fail(400,'Proveri zvanje i fotografiju (JPEG do 48 KB).');
 graph[id]=row;return save();
 }
 if(b.action==='teamJoin'){
 if(b.consent!==true)return fail(400,'Potvrdi deljenje poslovnih podataka i uvid mentora iznad tebe.');
 const parent=b.parent||'';if(parent&&(!valid(parent)||parent===id||!graph[parent]?.approved||desc(graph,id,parent)||!(await live([graph[parent]])).has(parent)))return fail(400,'Mentor nije dostupan.');
 const row=own||newRow();
 if(!own&&Object.keys(graph).length>=5000)return fail(409,'Dostignut je kapacitet mentorskog sistema.');
 if(!editProfile(row))return fail(400,'Proveri zvanje i fotografiju (JPEG do 48 KB).');
 row.share=true;
 if(b.consentVersion===2){row.consentVersion=2;row.consentAt=Date.now()}
 if(parent!==row.parent)row.pendingParent=parent;else row.pendingParent=null;
 if(b.request===true&&!row.approved)row.requested=true;
 graph[id]=row;return save();
 }
 if(b.action==='teamWithdraw'){if(!own)return res.json({ok:true});own.share=false;own.consentVersion=2;own.consentAt=null;own.pendingParent=null;own.requested=false;return save()}
 if(b.action==='teamPhotos'||b.action==='adminMentorPhotos'){
 if(!Array.isArray(b.ids)||b.ids.length>12||!b.ids.every(valid))return fail(400,'Neispravan izbor profila.');
 const candidates=[...new Set(b.ids)].filter(target=>graph[target]?.hasPhoto&&(target===id||isAdmin||(own?.approved&&graph[target].share&&desc(graph,id,target)))).map(target=>({target,chain:ancestors(graph,target)})).filter(x=>x.chain);
 const active=await live([...new Map(candidates.flatMap(x=>[x.target,...(isAdmin||x.target===id?[]:x.chain)]).map(x=>[x,graph[x]])).values()]);
 const allowed=candidates.filter(x=>active.has(x.target)&&(isAdmin||x.target===id||x.chain.every(y=>active.has(y)))).map(x=>x.target);
 const photos={};if(allowed.length){const vals=await redis('MGET',...allowed.map(photoKey));allowed.forEach((target,i)=>{if(validPhoto(vals?.[i]))photos[target]=vals[i]})}return res.json({photos});
 }
 if(b.action==='teamDetail'||b.action==='adminMentorDetail'){if(!await canRead(b.id))return fail(403,'Nemaš dozvolu za ovaj poslovni profil.');return res.json(await profileDetails(b.id))}
 if(b.action==='adminMentorList'){
 const rows=Object.values(graph),active=await live(rows);
 return res.json({members:rows.filter(x=>active.has(x.id)).map(view)});
 }
 if(b.action==='teamDecide'){
 if(!own?.approved)return fail(403,'Samo odobreni mentor može odlučiti o zahtevu.');
 const row=valid(b.id)&&graph[b.id];
 if(!row||row.pendingParent!==id||!row.share)return fail(409,'Zahtev više nije na čekanju kod tebe. Osveži pregled.');
 const active=await live([own,row]);if(!active.has(id)||!active.has(row.id))return fail(404,'Nalog nije dostupan.');
 if(b.change==='acceptParent'){if(row.id===id||desc(graph,row.id,id)||!ancestors(graph,id))return fail(400,'Povezivanje bi napravilo kružnu strukturu.');row.parent=id;row.pendingParent=null}
 else if(b.change==='rejectParent')row.pendingParent=null;
 else return fail(400,'Nepoznata odluka.');
 return save();
 }
 if(b.action==='adminMentorUpdate'){
 const row=valid(b.id)&&graph[b.id];if(!row||!(await live([row])).has(row.id))return fail(404,'Nalog nije dostupan.');
 if(b.change==='approve'){row.approved=true;row.requested=false}
 else if(b.change==='revoke'){row.approved=false;row.requested=false}
 else if(b.change==='acceptParent'){
 const p=row.pendingParent;if(p===null||p===undefined)return fail(400,'Nema zahteva.');
 if(p&&(!graph[p]?.approved||p===row.id||desc(graph,row.id,p)||!(await live([graph[p]])).has(p)))return fail(400,'Mentor nije dostupan ili bi nastala kružna struktura.');
 row.parent=p;row.pendingParent=null;
 }else if(b.change==='rejectParent')row.pendingParent=null;
 else return fail(400,'Nepoznata promena.');
 return save();
 }
 return fail(400,'Nepoznata mentorska akcija.');
};
module.exports.ancestors=ancestors;module.exports.desc=desc;
