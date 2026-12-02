(()=>{'use strict';
const getSession=()=>{try{return localStorage.getItem('ngbc365session')||''}catch{return ''}};
window.NGBCSync=function(root,options){
const session=getSession();let enabled=false,records={},pending=Promise.resolve(),generation=0;
const kinds=options.kinds||[];
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
const box=el('details');box.style.cssText='background:#fff;border:1px solid #dfd0b4;border-radius:12px;padding:10px 13px;margin:10px 0;font-size:13px';
box.append(el('summary','Moj NGBC • sinhronizacija rezultata'));
const note=el('p','Sačuvajte rezultate samoprocena i završene dane na svom nalogu, za pristup na drugim uređajima. Privatni dnevnik, finansijski iznosi i slobodni odgovori ostaju na uređaju. Mentor ne dobija pristup sinhronizovanim podacima, osim rezultata koje posebno podelite.');box.append(note);
const status=el('p');status.setAttribute('role','status');
const link=el('a','Prijavi se na Moj NGBC');link.href='/moj-ngbc.html';
const btn=el('button','Preuzmi postojeće rezultate sa naloga');btn.type='button';
const checkbox=el('input');checkbox.type='checkbox';checkbox.style.cssText='width:18px;height:18px;vertical-align:middle;accent-color:#513b64;margin-right:7px';
const label=el('label');label.style.cssText='display:block;font-weight:600;margin:8px 0';label.append(checkbox,document.createTextNode('Želim sinhronizaciju rezultata sa svojim nalogom.'));
const upload=el('button','Prenesi i stare rezultate sa ovog uređaja');upload.type='button';
const del=el('button','Obriši sinhronizovanu istoriju ovog programa');del.type='button';del.className='alt';
if(!session){box.append(link,status);root.append(box);return {active:()=>false,records:()=>[],put:()=>Promise.resolve(false)}}
box.append(label,btn,upload,del,status);root.append(box);
function update(){btn.disabled=!enabled;upload.disabled=!enabled;del.disabled=!enabled;checkbox.checked=enabled}
function notify(){if(options.onChange)options.onChange()}
async function api(body){if(getSession()!==session)throw Error('Nalog je promenjen. Osvežite stranicu.');const r=await fetch('/api/account-sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session,...body}),cache:'no-store',signal:AbortSignal.timeout(20000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Sinhronizacija nije potvrđena.');return d}
function apply(d){for(const k of kinds)if(Array.isArray(d.records?.[k]))records[k]=d.records[k];notify()}
function queue(fn){const job=pending.then(fn);pending=job.catch(()=>{});return job}
function report(e){status.textContent=e.message+' Lokalni podaci nisu obrisani.';box.open=true}
async function load(){const g=generation;try{await queue(async()=>{const d=await api({action:'load'});if(enabled&&g===generation){apply(d);status.textContent='Istorija naloga je učitana.'}})}catch(e){report(e);throw e}}
function put(kind,list){if(!enabled||!kinds.includes(kind)||!list.length)return Promise.resolve(false);const g=generation;return queue(async()=>{if(!enabled||g!==generation)return false;for(let i=0;i<list.length;i+=50){const d=await api({action:'put',kind,records:list.slice(i,i+50),consent:true});if(enabled&&g===generation)apply(d)}status.textContent='Sačuvano na NGBC nalogu.';return true}).catch(e=>{report(e);return false})}
checkbox.onchange=()=>{enabled=checkbox.checked;generation++;try{sessionStorage.setItem('ngbc-sync-enabled:'+session,enabled?'1':'0')}catch{}update();if(enabled){status.textContent='Učitavanje istorije…';load().catch(()=>{})}else{records={};notify();status.textContent='Sinhronizacija je isključena na ovom uređaju.'}};
btn.onclick=()=>load().catch(()=>{});
upload.onclick=async()=>{if(!confirm('Prenesi prethodne rezultate samo ako svi pripadaju vama. Nastaviti?'))return;for(const k of kinds){const list=options.local?.(k)||[];if(list.length&&!(await put(k,list)))return}status.textContent='Prenos je završen.'};
del.onclick=async()=>{if(!enabled||!confirm('Trajno obrisati sinhronizovane rezultate ovog programa sa naloga? Lokalni podaci ostaju.'))return;try{await queue(async()=>{for(const kind of kinds)await api({action:'delete',kind});records={};notify();status.textContent='Sinhronizovana istorija je obrisana.'})}catch(e){report(e)}};
window.addEventListener('storage',e=>{if(e.key==='ngbc365session'&&getSession()!==session){enabled=false;generation++;records={};update();notify();status.textContent='Nalog je promenjen. Osvežite stranicu.'}});
update();try{if(sessionStorage.getItem('ngbc-sync-enabled:'+session)==='1'){enabled=true;update();load().catch(()=>{})}}catch{}
return {active:()=>enabled,records:kind=>enabled?(records[kind]||[]):[],put};
};
})();