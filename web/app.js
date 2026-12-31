import {ctx,init,app,html as h,close,notice,persist} from './store.js';
import {migrateTopicSelections} from './engine.js';
import {builder,builderAction,builderField,refreshTree} from './builder.js';
import {practice,practiceAction,applySelection,arm,disarm,tick} from './practice.js';
import {results,resultAction} from './results.js';
function render(){
  const focus=document.activeElement,previousAction=focus?.outerHTML,scroll=document.querySelector('#tree')?.scrollTop||0;
  const reviews=[...document.querySelectorAll('.review[open] summary>b')].map(e=>e.textContent);
  app().innerHTML=ctx.s.view==='practice'&&ctx.s.active?practice():ctx.s.view==='results'&&ctx.s.sessions.length?results():builder();
  if(document.querySelector('#tree'))document.querySelector('#tree').scrollTop=scroll;
  if(previousAction&&focus.matches?.('button,input,select'))[...app().querySelectorAll('button,input,select')].find(e=>e.outerHTML===previousAction)?.focus({preventScroll:true});
  document.querySelectorAll('.review').forEach(e=>{if(reviews.includes(e.querySelector('summary>b').textContent))e.open=true;});
}
function handle(act,el){
  if(act==='close'){close();return;}
  if(act==='association'||act==='begin'||act==='resume'||ctx.s.view==='practice')practiceAction(act,el);
  else if(act==='lastresult'||ctx.s.view==='results')resultAction(act,el);
  else builderAction(act,el);
  render();
}
document.addEventListener('click',e=>{
  if(e.target.closest('.brand')){e.preventDefault();if(!ctx.s)return;if(ctx.s.view==='practice')disarm();ctx.s.view='builder';persist();render();window.scrollTo(0,0);return;}
  const el=e.target.closest('[data-act]');if(!el||el.disabled)return;
  if(el.tagName==='INPUT')return;
  handle(el.dataset.act,el);
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset.act){handle(el.dataset.act,el);return;}
  if(el.dataset.field==='resultId'){ctx.resultId=el.value;ctx.reviewFilter='all';}
  else if(el.dataset.field==='reviewFilter')ctx.reviewFilter=el.value;
  else if(el.dataset.field||el.dataset.setting)builderField(el);
  else return;
  render();
});
document.addEventListener('input',e=>{
  const input=e.target;
  if(input.id==='query'){ctx.search=input.value;refreshTree();return;}
  if(!['quantity','matrix'].includes(input.dataset.field)||!input.value)return;
  const {field,key,level}=input.dataset;
  builderField(input);render();
  [...app().querySelectorAll('input[type=number]')].find(el=>el.dataset.field===field&&el.dataset.key===key&&el.dataset.level===level)?.focus({preventScroll:true});
});
document.addEventListener('pointerup',()=>{if(ctx.s?.view==='practice'&&ctx.highlight)setTimeout(()=>{if(applySelection())render();},0);});
document.addEventListener('keydown',e=>{
  if(!ctx.s||ctx.s.view!=='practice'||document.querySelector('dialog').open||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  const k=e.key.toLowerCase(),s=ctx.s.active;
  const map={arrowleft:'prev',arrowright:'next',f:'flag',enter:'check'};
  if(k==='enter'&&e.target.closest('button')&&!e.target.closest('.pick'))return;
  const letter='abcd'.indexOf(k);
  if(k.length===1&&letter>=0){e.preventDefault();handle('choice',{dataset:{idx:s.items[s.pos].order[letter]}});}
  else if(map[k]){e.preventDefault();handle(map[k],{dataset:{}});}
});
document.addEventListener('visibilitychange',()=>{if(ctx.s&&ctx.s.active){if(document.hidden)disarm();else{arm();if(tick())render();}}});
window.addEventListener('pagehide',()=>{if(ctx.s?.active)disarm();});
async function boot(){
  await init();
  if(migrateTopicSelections(ctx.s))persist();
  if(ctx.s.active?.items.some(i=>!ctx.byId[i.id])){ctx.s.view='builder';notice('A saved question is missing from the catalog. Restore its database to resume the drill.');}
  else if(ctx.s.active){if(ctx.s.view==='practice')arm();tick();}
  render();
  let ticks=0;setInterval(()=>{if(!ctx.s.active)return;if(tick())render();else if(++ticks%5===0&&!document.hidden&&ctx.s.view==='practice')persist();},1000);
}
boot().catch(e=>{app().innerHTML='<section class="panel"><h1>Question bank unavailable</h1><p>'+h(e.message)+'</p><button id="reload">Try again</button></section>';document.querySelector('#reload').onclick=()=>location.reload();});
