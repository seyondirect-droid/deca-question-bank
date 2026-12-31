import {ctx,D,html as h,cap,icon,btn,data,options,toggle,modal,close,notice,persist} from './store.js';
import {unique,levels,difficulties,defaultDraft,available,buckets,allocate,validateSets,distinct,historyMatches,skill,weakest} from './engine.js';
const preset=[5,10,15,20,25,30,50,75,100];
const history=[['all','All questions'],['new','Never attempted'],['incorrect','Previously incorrect'],['correct','Previously correct'],['flagged','Flagged questions'],['bookmarked','Bookmarked questions']];
const setSize=()=>ctx.s.sets.reduce((n,v)=>n+v.ids.length,0);
const restSets=()=>ctx.s.sets.filter(x=>x.id!==ctx.s.editing);
const reserved=()=>new Set(restSets().flatMap(x=>x.ids.map(id=>ctx.byId[id]?.group)));
const remaining=()=>100-restSets().reduce((n,x)=>n+x.ids.length,0);
const mastery=a=>skill(ctx.s.attempts.filter(x=>x.area===a));
const masteryName=st=>st.level===0&&st.attempts?'Gathering data':levels[st.level];
const sum=(a,b)=>a+b;
const quantity=d=>d.difficulty!=='custom'?d.quantity:buckets([],d).flatMap(b=>difficulties.map(l=>d.matrix[b.key]?.[l]||0)).reduce(sum,0);
const pill=(stats,a)=>btn('skill', '<i class="dot l'+stats.level+'"></i>'+masteryName(stats),'mastery',data('area',a));
function overview(){
  const counts=levels.map((_,i)=>ctx.bank.areas.filter(a=>mastery(a).level===i).length);
  const gathering=ctx.bank.areas.filter(a=>{const st=mastery(a);return st.level===0&&st.attempts>0;}).length;
  return '<section class="panel skills"><div class="line"><div class="section-title"><span class="tile purple">'+icon('chart',19)+'</span><h2>Your Skills</h2></div>'+btn('weak',icon('target')+' Pick My Weakest','tint')+'</div><div class="masterbar" aria-label="Mastery distribution">'+counts.map((n,i)=>n?'<i class="l'+i+'" style="flex:'+n+'"></i>':'').join('')+'</div><div class="legend">'+[5,4,3,2,1,0].map(i=>'<span><i class="dot l'+i+'"></i><b>'+(i===0?counts[i]-gathering:counts[i])+'</b> '+levels[i]+'</span>').join('')+(gathering?'<span><i class="dot l0"></i><b>'+gathering+'</b> Gathering data</span>':'')+'</div></section>';
}
function tree(){
  const d=D(),query=ctx.search.trim().toLowerCase(),omitted=reserved();
  const pool=ctx.bank.questions.filter(q=>!omitted.has(q.group)&&historyMatches(q,d,ctx.s));
  const topics=ctx.bank.areas.filter(area=>area.toLowerCase().includes(query));
  return topics.map(area=>{
    const count=distinct(pool.filter(q=>q.area===area));
    const checked=d.selected.includes(area)?'checked':'';
    return '<div class="area"><div class="area-row"><label><input type="checkbox" data-act="area" '+data('area',area)+' '+checked+'><span>'+h(area)+'</span></label><span class="num" title="Unique questions available for this drill">'+count+' <small>Q</small></span>'+pill(mastery(area),area)+'</div></div>';
  }).join('')||'<div class="emptyline">No matching topics.</div>';
}
function filters(){
  const d=D(),sources=unique(ctx.bank.questions.filter(q=>q.sourceType==='imported').map(q=>q.source)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  return '<div class="fields two"><label>Question history<select data-field="history">'+options(history,d.history)+'</select></label><label>Question source<select data-field="source">'+options([['all','All available questions'],['imported','Imported examination questions'],['original','Original DECA-style questions'],...sources.map(s=>[s,s+' · '+ctx.bank.questions.filter(q=>q.source===s).length+' questions'])],d.source)+'</select></label></div>';
}
function distribution(counts){
  const total=counts.reduce(sum,0);
  return '<div class="distbar">'+counts.map((n,i)=>n?'<i class="'+difficulties[i]+'" style="flex:'+n+'"></i>':'').join('')+'</div><div class="legend">'+difficulties.map((l,i)=>'<span><i class="dot '+l+'"></i>'+cap(l)+' <b>'+counts[i]+'</b></span>').join('')+'<span>Total <b>'+total+'</b></span></div>';
}
function customTable(){
  const d=D(),pool=available(ctx.bank.questions,d,ctx.s,reserved()),rows=buckets(pool,d),total=quantity(d);
  const counts=difficulties.map(l=>rows.map(b=>d.matrix[b.key]?.[l]||0).reduce(sum,0));
  return '<div class="custom"><div class="line"><h3>Difficulty distribution</h3></div>'+distribution(counts)+
    (rows.length?'<div class="matrix"><div class="matrixrow head"><b>Topic</b>'+difficulties.map(l=>'<b>'+cap(l)+'</b>').join('')+'<b>Total</b></div>'+rows.map(b=>'<div class="matrixrow"><span>'+h(b.label)+'</span>'+difficulties.map(l=>{
      const n=d.matrix[b.key]?.[l]||0,max=Math.min(distinct(b.pool.filter(q=>q.difficulty===l)),Math.max(0,remaining()-total+n)),attrs=data('key',b.key)+' '+data('level',l);
      return '<div class="stepwrap"><div class="step">'+btn('minus','−','',attrs+' aria-label="Decrease '+h(b.label)+' '+l+'" '+(n===0?'disabled':''))+'<input type="number" min="0" max="'+max+'" step="1" data-field="matrix" '+attrs+' value="'+n+'" aria-label="'+h(b.label)+' '+l+' quantity">'+btn('plus','+','',attrs+' aria-label="Increase '+h(b.label)+' '+l+'" '+(n>=max?'disabled':''))+'</div><small>of '+distinct(b.pool.filter(q=>q.difficulty===l))+'</small></div>';
    }).join('')+'<b>'+difficulties.map(l=>d.matrix[b.key]?.[l]||0).reduce(sum,0)+'</b></div>').join('')+'</div>':'<p>Select a topic to set its quantities.</p>')+'</div>';
}
function config(){
  const d=D(),pool=available(ctx.bank.questions,d,ctx.s,reserved()),cnt=quantity(d),possible=distinct(pool.filter(q=>d.difficulty==='custom'||q.difficulty===d.difficulty));
  const invalid=d.selected.length&&cnt>possible?'Only '+possible+' matching questions remain. Reduce the quantity or change the filters.':cnt>remaining()?'This drill has room for '+remaining()+' more questions.':'';
  return '<section class="panel builder"><div class="line"><div class="section-title"><span class="tile">'+icon('sliders',18)+'</span><h2>'+(ctx.s.editing?'Edit question set':'Build Your Drill')+'</h2></div>'+btn('filters',icon('sliders',14)+' Filters'+(d.source!=='all'||d.history!=='all'?' •':''),'quiet')+'</div>'+
    (ctx.filters?filters():'')+'<label class="search">'+icon('search',17)+'<input id="query" placeholder="Find a topic" aria-label="Find a topic" value="'+h(ctx.search)+'"></label>'+
    '<div class="line listcaption"><b>Topics</b><div>'+btn('selectall',d.selected.length===ctx.bank.areas.length?'Deselect all':'Select all','link')+'</div></div><div class="tree" id="tree">'+tree()+'</div>'+
    '<div class="fieldhead"><h3>Difficulty</h3><small>Estimated level</small></div><div class="segments">'+[...difficulties,'custom'].map(l=>btn('difficulty',(l==='custom'?icon('sliders',14):'<i class="dot '+l+'"></i>')+' '+cap(l),l===d.difficulty?'selected':'',data('level',l)+' aria-pressed="'+(l===d.difficulty)+'"')).join('')+'</div>'+
    (d.difficulty==='custom'?customTable():'<div class="fieldhead"><h3>Question quantity</h3><small>'+possible+' available</small></div><div class="presets">'+preset.map(n=>btn('preset',n,n===d.quantity?'on':'',data('n',n))).join('')+'<label>Custom <input data-field="quantity" type="number" min="1" max="100" value="'+h(d.quantity)+'"></label></div>')+
    '<div class="selection"><div><strong>'+cnt+' question'+(cnt===1?'':'s')+'</strong><small>'+d.selected.length+' topic'+(d.selected.length===1?'':'s')+' selected</small></div>'+btn('add',icon('plus',16)+(ctx.s.editing?' Save changes':' Add Questions to Drill'),'primary')+'</div>'+
    (ctx.s.editing?btn('cancelEdit','Cancel edit','link'):'')+'<div class="validation" role="status">'+h(ctx.notice||invalid)+'</div></section>';
}
function settings(){
  const st=ctx.s.settings;
  return '<div class="settingsfields"><label><input type="checkbox" data-setting="timed" '+(st.timed?'checked':'')+'>Timed practice</label>'+(st.timed?'<label>Minutes <input type="number" min="1" max="600" data-setting="minutes" value="'+h(st.minutes)+'"></label>':'')+'<label>Answer feedback<select data-setting="feedback">'+options([['immediate','Immediately after checking'],['delayed','After finishing the drill']],st.feedback)+'</select></label>'+[['randomQuestions','Shuffle questions'],['randomChoices','Shuffle answer choices']].map(([k,t])=>'<label><input type="checkbox" data-setting="'+k+'" '+(st[k]?'checked':'')+'>'+t+'</label>').join('')+'</div>';
}
function sidebar(){
  const s=ctx.s,n=setSize(),qs=s.sets.flatMap(set=>set.ids.map(id=>ctx.byId[id]).filter(Boolean)),counts=difficulties.map(l=>qs.filter(q=>q.difficulty===l).length);
  let error='';if(n)try{validateSets(ctx.bank.questions,s.sets,s);}catch(e){error=e.message;}
  return '<aside id="sidebar" class="'+(ctx.mobileOpen?'mobile-open':'')+'">'+btn('sidebar',icon('layers')+' Your Drill · '+n+' / 100 '+icon('chev',13),'mobile-summary','aria-expanded="'+!!ctx.mobileOpen+'"')+'<div class="panel side"><div class="line"><div class="section-title"><span class="tile orange">'+icon('layers',19)+'</span><h2>Your Drill</h2></div>'+(n?btn('clear','Clear all','link'):'')+'</div><div class="capacity"><b>'+String(n).padStart(2,'0')+'</b><span>/ 100 questions</span></div><div class="meter"><i style="width:'+Math.min(100,n)+'%"></i></div>'+
    (n?'<div class="setlist">'+s.sets.map((set,i)=>'<article><div class="line"><strong>Set '+(i+1)+'</strong><span class="num">'+set.ids.length+' Q</span></div><p>'+h(set.config.selected.join(', '))+'</p><small>'+difficulties.map(l=>set.ids.filter(id=>ctx.byId[id]?.difficulty===l).length+' '+cap(l)).join(' · ')+'</small><div>'+btn('edit','Edit','link',data('id',set.id))+btn('remove','Remove','link',data('id',set.id))+'</div></article>').join('')+'</div><div class="areaBreak">'+unique(qs.map(q=>q.area)).map(a=>'<span>'+h(a)+' <b>'+qs.filter(q=>q.area===a).length+'</b></span>').join('')+'</div>'+distribution(counts):
    '<div class="emptyset"><span class="emptyicon">'+icon('stack',26)+'</span><strong>No question sets yet</strong><small>Add a set from the drill builder.</small></div>')+
    '<div class="estimate">'+icon('clock')+'<span>Estimated time</span><b>'+(n?Math.ceil(n*0.8)+' min':'—')+'</b></div>'+btn('settings',icon('sliders')+' Drill settings '+icon('chev',13),'settingstoggle','aria-expanded="'+ctx.settings+'"')+(ctx.settings?settings():'')+
    (error?'<p class="validation">'+h(error)+'</p>':'')+btn('begin','Begin Drill '+icon('arrow'),'primary begin',!n||error||s.editing?'disabled':'')+'</div></aside>';
}
export function builder(){
  const s=ctx.s,bank=ctx.bank.questions;
  const exams=bank.filter(q=>q.sourceType==='imported').length;
  const fmt=n=>n.toLocaleString('en-US');
  return '<div class="pagehead"><div><h1>Question Bank</h1><div class="subtitle"><span class="cluster">'+icon('brief',13)+' Marketing Cluster</span><span class="splitdot">·</span><span>'+fmt(bank.length)+' questions</span></div><p class="catalog-counts">'+fmt(exams)+' exam questions + '+fmt(bank.length-exams)+' originals · '+fmt(distinct(bank))+' unique for practice</p></div>'+btn('sidebar','Your Drill · '+setSize(),'mobile-drill')+'</div>'+
  (s.active?'<div class="resume"><strong>Unfinished drill · '+s.active.items.length+' questions</strong>'+btn('resume','Resume drill '+icon('arrow'),'tint')+'</div>':'')+
  (!s.active&&s.sessions.length?'<div class="lastresult">'+btn('lastresult','Review last drill '+icon('arrow',13),'link')+'</div>':'')+
  '<div class="columns"><div class="maincol"><section class="panel association-panel"><div><h2>Association Practice Test</h2><p>100 Medium questions using the Association category mix.</p></div>'+btn('association','Start Association Test '+icon('arrow'),'primary',s.active?'disabled':'')+'</section>'+overview()+config()+'</div>'+sidebar()+'</div>';
}
export function setMatrix(key,level,n){
  const d=D(),b=buckets(available(ctx.bank.questions,d,ctx.s,reserved()),d).find(b=>b.key===key);
  if(!b)return;
  const old=d.matrix[key]?.[level]||0;
  const max=Math.min(distinct(b.pool.filter(q=>q.difficulty===level)),remaining()-quantity(d)+old);
  if(!Number.isInteger(n)||n<0||n>max){ctx.notice='Choose a whole number from 0 to '+Math.max(max,0)+' for '+b.label+' · '+level+'.';return;}
  d.matrix[key]??={};d.matrix[key][level]=n;
}
export function builderAction(act,el){
  const s=ctx.s,d=D(),{key,area,level,id}=el.dataset;
  ctx.notice='';
  if(act==='area')d.selected=toggle(d.selected,area);
  if(act==='selectall')d.selected=d.selected.length===ctx.bank.areas.length?[]:[...ctx.bank.areas];
  if(act==='difficulty')d.difficulty=level;
  if(act==='preset')d.quantity=Number(el.dataset.n);
  if(act==='filters')ctx.filters=!ctx.filters;
  if(act==='settings')ctx.settings=!ctx.settings;
  if(act==='plus'||act==='minus')setMatrix(key,level,(d.matrix[key]?.[level]||0)+(act==='plus'?1:-1));
  if(act==='weak'){const r=weakest(ctx.bank,s);d.selected=r.keys;notice(r.message);}
  if(act==='add'){
    try{
      const ids=allocate(ctx.bank.questions,d,s,reserved(),remaining()),set={id:s.editing||crypto.randomUUID(),ids,config:structuredClone(d)};
      if(s.editing)s.sets=s.sets.map(x=>x.id===s.editing?set:x);else s.sets.push(set);
      s.editing=null;s.draft=defaultDraft();notice(ids.length+' question'+(ids.length===1?'':'s')+' added to your drill.');
    }catch(e){ctx.notice=e.message;}
  }
  if(act==='edit'){const set=s.sets.find(x=>x.id===id);s.editing=id;s.draft=structuredClone(set.config);ctx.search='';document.querySelector('.builder')?.scrollIntoView({block:'start'});}
  if(act==='cancelEdit'){s.editing=null;s.draft=defaultDraft();}
  if(act==='remove'){s.sets=s.sets.filter(x=>x.id!==id);if(s.editing===id){s.editing=null;s.draft=defaultDraft();}}
  if(act==='clear'){modal('<h2>Clear your drill?</h2><p>Remove all '+s.sets.length+' question sets from this builder.</p><div class="actions">'+btn('close','Keep sets')+btn('clear-confirm','Clear sets','primary')+'</div>');return;}
  if(act==='clear-confirm'){s.sets=[];s.editing=null;s.draft=defaultDraft();close();}
  if(act==='skill'){
    const log=s.attempts.filter(a=>a.area===area),st=skill(log);
    const detail=difficulties.map(l=>{const sub=skill(log.filter(a=>a.difficulty===l));return '<li>'+cap(l)+' · '+sub.correct+' / '+sub.attempts+' correct</li>';}).join('');
    modal('<h2>'+h(area)+'</h2><p>'+masteryName(st)+' · '+st.unique+' unique questions · '+st.attempts+' attempts</p><p>'+st.correct+' correct · '+st.incorrect+' incorrect · '+st.repeats+' repeated misses · '+Math.round(st.time/1000)+' seconds practiced</p><ul>'+detail+'</ul><p>Recent accuracy (last 10) · '+(log.length?Math.round(100*skill(log.slice(-10)).accuracy)+'%':'—')+'</p><p>Levels begin after three unique questions. Recent answers contribute 40% of the score. Mastery requires at least ten unique questions and twelve attempts.</p>'+btn('close','Done','primary'));return;
  }
  if(act==='sidebar'){ctx.mobileOpen=!ctx.mobileOpen;requestAnimationFrame(()=>document.querySelector('#sidebar').scrollIntoView({behavior:'smooth'}));return;}
  persist();
}
export function builderField(el){
  const s=ctx.s,d=D(),field=el.dataset.field,setting=el.dataset.setting;ctx.notice='';
  if(setting){s.settings[setting]=el.type==='checkbox'?el.checked:setting==='minutes'?Number(el.value):el.value;}
  else if(field==='matrix')setMatrix(el.dataset.key,el.dataset.level,Number(el.value));
  else if(field==='quantity')d.quantity=Number(el.value);
  else if(field){d[field]=el.value;}
  persist();
}
export function refreshTree(){const el=document.querySelector('#tree');el.innerHTML=tree();}
