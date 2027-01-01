'use strict';
// Account-based mentorship, separate from manually entered BP trees.
const crypto=require('node:crypto');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const K='ngbc:planner:v1:',G=K+'mentorGraph:v1';
function ancestors(g,id){const a=[],seen=new Set([id]);let p=g[id]?.parent;while(p){if(seen.has(p)||!g[p])return null;seen.add(p);a.push(p);p=g[p].parent}return a}
function desc(g,actor,target){const chain=ancestors(g,target);return !!(chain&&chain.includes(actor))}
function view(x){return {id:x.id,name:x.name,parent:x.parent||'',pendingParent:x.pendingParent??null,approved:x.approved===true,requested:x.requested===true,share:x.share===true,joined:x.joined}}
module.exports=async function mentorship({b,res,fail,redis,read,user,admin,limit,ip,id,u}){
 const isAdmin=b.action.startsWith('adminMentor');
 if(isAdmin){if(!await limit('mentoradmin:'+ip,40,60)||!await admin(b.password))return fail(401,'Prijava nije uspela.')}
 else if(!u||!valid(id))return fail(401,'Prijavi se na Moj NGBC.');
 const raw=await redis('GET',G),graph=JSON.parse(raw||'{}');
 const own=graph[id];
 async function live(rows){const result=new Set();for(let i=0;i<rows.length;i+=50){const batch=rows.slice(i,i+50),data=await redis('MGET',...batch.map(x=>'ngbc365:user:'+x.uid));batch.forEach((x,j)=>{if(!data?.[j])return;try{const z=JSON.parse(data[j]);if(z.salt&&sha(x.uid+':'+sha(z.salt))===x.id)result.add(x.id)}catch{}})}return result}
 async function save(){const code=await redis('EVAL',"local v=redis.call('GET',KEYS[1]); if (v or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1",1,G,raw||'',JSON.stringify(graph));if(Number(code)!==1)return fail(409,'Struktura je u međuvremenu promenjena. Osveži i pokušaj ponovo.');return res.json({ok:true})}
 async function canRead(target){if(!valid(target)||!graph[target])return false;const chain=ancestors(graph,target);if(!chain)return false;if(!isAdmin&&(!own?.approved||!graph[target].share||!desc(graph,id,target)))return false;const active=await live([graph[target],...chain.map(x=>graph[x])]);return active.has(target)&&(isAdmin||chain.every(x=>active.has(x)))}
 async function profileDetails(target){const profile=await read(K+'profile:'+target);const ds=await redis('ZRANGE',K+'dates:'+target,-120,-1)||[],entries=[];for(let i=0;i<ds.length;i+=40){const vals=await redis('MGET',...ds.slice(i,i+40).map(d=>K+'day:'+target+':'+d));for(const v of vals||[])if(v){const e=JSON.parse(v);const {note,...rest}=e;entries.push({...rest,tasks:(e.tasks||[]).map(t=>({text:t.text,time:t.time,done:t.done===true}))})}}
 const network=await read(K+'network:'+target);
 // Only explicitly shared network, never customer contact details or personal finances.
 const catalogs=network?.mentorShare===true?(network.catalogs||[]).map(c=>({name:c.name,start:c.start,end:c.end,target:c.target,goals:c.goals,nodes:(c.nodes||[]).map(n=>({name:n.name,id:n.id,parent:n.parent,bp:n.bp,status:n.status}))})):[];
 return {person:view(graph[target]),goals:profile?.goals||{},entries,catalogs,growth:network?.mentorShare===true?network.growth:null,networkShared:network?.mentorShare===true,updated:profile?.updated||null}
 }
 if(b.action==='teamHome'){
 const approved=Object.values(graph).filter(x=>x.approved&&x.id!==id),active=await live(approved);
 const mentors=approved.filter(x=>active.has(x.id)&&!desc(graph,id,x.id)).map(x=>({id:x.id,name:x.name})).sort((a,b)=>a.name.localeCompare(b.name,'sr'));
 const visible=own?.approved?Object.values(graph).filter(x=>x.id!==id&&((x.share&&desc(graph,id,x.id))||x.pendingParent===id)):[],activeRows=await live([...new Map([...visible,...visible.flatMap(x=>(ancestors(graph,x.id)||[]).map(y=>graph[y]))].map(x=>[x.id,x])).values()]);
 const members=visible.filter(x=>activeRows.has(x.id)&&(x.pendingParent===id||(ancestors(graph,x.id)||[]).every(y=>activeRows.has(y)))).map(x=>({...view(x),depth:desc(graph,id,x.id)?ancestors(graph,x.id).indexOf(id)+1:0,pending:!desc(graph,id,x.id)}));
 return res.json({own:own?view(own):null,mentors,members});
 }
 if(b.action==='teamJoin'){
 if(b.consent!==true)return fail(400,'Potvrdi deljenje poslovnih podataka i uvid mentora iznad tebe.');
 const parent=b.parent||'';if(parent&&(!valid(parent)||parent===id||!graph[parent]?.approved||desc(graph,id,parent)||!(await live([graph[parent]])).has(parent)))return fail(400,'Mentor nije dostupan.');
 const row=own||{id,uid:u.uid,name:(u.first+' '+u.last).trim(),parent:'',pendingParent:null,approved:false,requested:false,share:false,joined:Date.now()};
 if(!own&&Object.keys(graph).length>=5000)return fail(409,'Dostignut je kapacitet mentorskog sistema.');
 row.share=true;
 if(parent!==row.parent)row.pendingParent=parent;else row.pendingParent=null;
 if(b.request===true&&!row.approved)row.requested=true;
 graph[id]=row;return save();
 }
 if(b.action==='teamWithdraw'){if(!own)return res.json({ok:true});own.share=false;own.pendingParent=null;own.requested=false;return save()}
 if(b.action==='teamDetail'||b.action==='adminMentorDetail'){if(!await canRead(b.id))return fail(403,'Nemaš dozvolu za ovaj poslovni profil.');return res.json(await profileDetails(b.id))}
 if(b.action==='adminMentorList'){
 const rows=Object.values(graph),active=await live(rows);
 return res.json({members:rows.filter(x=>active.has(x.id)).map(view)});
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
