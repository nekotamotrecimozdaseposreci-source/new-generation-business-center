(()=>{'use strict';
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('sr').replace(/đ/g,'dj').trim();
const matches=(name,query)=>norm(query).split(/\s+/).filter(Boolean).every(word=>norm(name).includes(word));
let seq=0;
window.ngbcNamePicker=function(select){
if(select._ngPicker)select._ngPicker.remove();
const wrap=document.createElement('div');select._ngPicker=wrap;wrap.className='ng-name-picker';wrap.style.cssText='min-width:0;max-width:100%;width:100%;margin:4px 0 10px';select.after(wrap);select.hidden=true;
const label=select.labels?.[0]?.textContent?.trim()||'Izaberi osobu';
const current=document.createElement('p');current.style.cssText='margin:4px 0 6px;font-size:14px;overflow-wrap:anywhere';wrap.append(current);
const update=()=>{current.textContent='Izabrano: '+(select.selectedOptions[0]?.textContent||'Nije izabrano')};update();
if(select.disabled)return;
const search=document.createElement('input');search.type='search';search.placeholder='Ukucaj ime ili prezime';search.autocomplete='off';search.setAttribute('aria-label',label+' – pretraga');search.style.cssText='width:100%;max-width:100%;margin:0 0 6px';
const list=document.createElement('div');list.id='ng-name-results-'+(++seq);list.setAttribute('role','group');list.setAttribute('aria-label','Predlozi');search.setAttribute('aria-controls',list.id);
const note=document.createElement('div');note.setAttribute('aria-live','polite');note.style.cssText='font-size:12px;color:#6a6071;margin:3px 0';
const more=document.createElement('button');more.type='button';more.className='alt';more.style.cssText='width:100%;margin:4px 0;padding:8px';more.textContent='Učitaj još';
const toggle=document.createElement('button');toggle.type='button';toggle.className='alt';toggle.textContent='Zatvori izbor';toggle.style.cssText='width:100%;margin:3px 0;padding:9px';toggle.setAttribute('aria-expanded','true');
const box=document.createElement('div');box.append(search,note,list,more);wrap.append(toggle,box);
let limit=5;
function setOpen(open){box.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'Zatvori izbor':'Promeni izbor'}
function render(){const all=Array.from(select.options).filter(o=>!o.disabled&&matches(o.textContent,search.value));list.replaceChildren();for(const o of all.slice(0,limit)){const b=document.createElement('button');b.type='button';b.className='alt';b.textContent=(o.value===select.value?'✓ ':'')+o.textContent;b.setAttribute('aria-pressed',String(o.value===select.value));b.style.cssText='display:block;width:100%;text-align:left;margin:3px 0;padding:9px 10px;white-space:normal;overflow-wrap:anywhere';b.onclick=()=>{select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));update();setOpen(false);toggle.focus()};list.append(b)}note.textContent=all.length?'Prikazano '+Math.min(limit,all.length)+' od '+all.length:'Nema rezultata. Proveri ime ili prezime.';more.hidden=all.length<=limit}
search.addEventListener('input',()=>{limit=5;render()});search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(list.children.length===1)list.firstChild.click()}});
more.onclick=()=>{limit+=5;render()};toggle.onclick=()=>{const open=box.hidden;setOpen(open);if(open){search.value='';limit=5;render();search.focus()}};render();if(select.value)setOpen(false);
};})();