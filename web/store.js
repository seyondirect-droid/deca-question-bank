import {defaultState} from './engine.js';
export const ctx={bank:null,byId:{},s:null,version:0,search:'',filters:false,settings:false,reviewFilter:'all',notice:'',highlight:false};
const journal='deca.practice.pending.v1';
const offlineKey='deca.marketing.offline.v1';
const offline=!!document.getElementById('offline-catalog');
let dirty=false,running=false,blocked=false,retry=null;
const saved=t=>{document.querySelector('#save').textContent=t;};
export async function init(){
  if(offline){
    ctx.bank=JSON.parse(document.getElementById('offline-catalog').textContent);
    ctx.byId=Object.fromEntries(ctx.bank.questions.map(q=>[q.id,q]));
    const stored=JSON.parse(localStorage.getItem(offlineKey)||'null');
    ctx.version=stored?.version||0;ctx.s=stored?.state||defaultState();saved('Saved in this browser');return;
  }
  const [cat,res]=await Promise.all([fetch('/api/catalog'),fetch('/api/progress')]);
  if(!cat.ok||!res.ok)throw Error('The local database could not be opened.');
  ctx.bank=await cat.json();ctx.byId=Object.fromEntries(ctx.bank.questions.map(q=>[q.id,q]));
  const data=await res.json();ctx.version=data.version;ctx.s=data.state||defaultState();
  const raw=localStorage.getItem(journal),pending=raw?JSON.parse(raw):null;
  if(pending&&pending.version===ctx.version){ctx.s=pending.state;persist();}
  else if(pending && pending.version+1===ctx.version && pending.previous===JSON.stringify(data.state)){ctx.s=pending.state;persist();}
  else localStorage.removeItem(journal);
  if(!ctx.bank.questions.length)throw Error('The catalog has no verified practice questions. Rebuild it with tools/database.py.');
}
let inflight=null;
function checkpoint(){
  try{localStorage.setItem(journal,JSON.stringify({version:ctx.version,state:ctx.s,previous:inflight}));}
  catch{saved('Browser cache full · saving to database');}
}
export function persist(){
  if(blocked)return;
  if(offline){
    try{
      const prior=JSON.parse(localStorage.getItem(offlineKey)||'null');
      if((prior?.version||0)!==ctx.version){blocked=true;document.querySelector('#app').inert=true;notice('Another window saved newer progress. Reload to continue.');saved('Save conflict · reload');return;}
      localStorage.setItem(offlineKey,JSON.stringify({version:ctx.version+1,state:ctx.s}));ctx.version++;saved('Saved in this browser');
    }catch{saved('Save failed · browser storage unavailable');}
    return;
  }
  dirty=true;checkpoint();void flush();
}
async function flush(){
  if(running||blocked)return;
  running=true;clearTimeout(retry);
  try{
    while(dirty){
      dirty=false;inflight=JSON.stringify(ctx.s);checkpoint();saved('Saving…');
      const res=await fetch('/api/progress',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:ctx.version,state:JSON.parse(inflight)})});
      if(res.status===409){
        const latest=await (await fetch('/api/progress')).json();
        if(JSON.stringify(latest.state)===inflight){ctx.version=latest.version;inflight=null;continue;}
        blocked=true;localStorage.removeItem(journal);saved('Save conflict · reload');
        const el=document.querySelector('#app');el.inert=true;
        document.querySelector('#notice').textContent='Another window saved newer progress. Reload this window to use that version.';
        return;
      }
      if(!res.ok)throw Error('Database save failed');
      ctx.version=(await res.json()).version;inflight=null;
    }
    localStorage.removeItem(journal);saved('Saved locally');
  }catch{dirty=true;checkpoint();saved('Save failed · retrying');retry=setTimeout(flush,2500);}
  finally{running=false;}
}
export const html=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
export const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
export const duration=ms=>{const sec=Math.floor(Math.max(0,ms)/1000);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');};
export const toggle=(list,x)=>list.includes(x)?list.filter(v=>v!==x):[...list,x];
export const D=()=>ctx.s.draft;
export const app=()=>document.querySelector('#app');
export const modal=(body)=>{const d=document.querySelector('#dialog');document.querySelector('#dialog-body').innerHTML=body;if(!d.open)d.showModal();};
export const close=()=>document.querySelector('#dialog').close();
export const notice=msg=>{const box=document.querySelector('#notice');box.textContent=msg;clearTimeout(notice.timer);notice.timer=setTimeout(()=>box.textContent='',5500);};
const paths={
 book:'M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3z M12 6v15',layers:'m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
 target:'M21 11a9 9 0 1 1-8-8 M17 11a5 5 0 1 1-4-4 M12 12l8-8 M17 4h3v3',
 search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',chev:'m9 6 6 6-6 6',
 arrow:'M4 12h15m-6-6 6 6-6 6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2',
 sliders:'M3 7h8m4 0h6M3 17h3m4 0h11 M11 4v6 M7 14v6',chart:'M4 20h16 M6 16v-4m5 4V8m5 8V4',
 flag:'M5 21V4q4-2 7 0t7 0v9q-4 2-7 0t-7 0',bookmark:'M6 3h12v18l-6-4-6 4z',pen:'m4 16-1 5 5-1L20 8l-4-4z M13 7l4 4',
 stack:'M4 8h16v12H4z M7 5h10 M9 2h6',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 check:'m4 12 5 5L20 6',minus:'M5 12h14',plus:'M5 12h14 M12 5v14',close:'m6 6 12 12 M18 6 6 18',
 bolt:'m14 2-11 12h8l-1 8L21 9h-8z',brief:'M3 8h18v12H3z M8 8V4h8v4 M3 13q9 4 18 0',switch:'m7 4-4 4 4 4 M3 8h14 M17 20l4-4-4-4 M21 16H7'
};
export const icon=(name,size=16)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
export const btn=(action,label,cls='',attrs='')=>'<button type="button" class="'+cls+'" data-act="'+action+'" '+attrs+'>'+label+'</button>';
export const data=(name,val)=>'data-'+name+'="'+html(val)+'"';
export const options=(list,value)=>list.map(([v,label])=>'<option value="'+html(v)+'" '+(value===v?'selected':'')+'>'+html(label)+'</option>').join('');
