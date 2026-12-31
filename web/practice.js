import {ctx,html as h,cap,icon,btn,data,toggle,duration,modal,close,notice,persist} from './store.js';
import {shuffled,validateSets,skill,associationQuestions} from './engine.js';
let clockMark=0;
const current=()=>ctx.s.active;
const item=()=>current()?.items[current().pos];
export const correct=(i,q)=>i.selected===q.answer;
export function accrue(){
  if(!clockMark)return;
  const now=Date.now(),s=current();
  if(s&&ctx.s.view==='practice')item().time+=Math.max(0,Math.min(now,s.deadline||now)-clockMark);
  clockMark=now;
}
export function arm(){clockMark=current()&&ctx.s.view==='practice'&&!document.hidden?Date.now():0;}
export function disarm(){accrue();clockMark=0;persist();}
export function start(ids,settings=ctx.s.settings,mode='drill'){
  if(!ids.length||ids.some(id=>!ctx.byId[id])||ids.length>100)throw Error('The requested questions are unavailable.');
  if(current())throw Error('Resume and finish the active drill before starting another.');
  if(settings.timed&&(!Number.isInteger(settings.minutes)||settings.minutes<1||settings.minutes>600))throw Error('Choose a time limit from 1 to 600 whole minutes.');
  const order=settings.randomQuestions?shuffled(ids):[...ids],before={};
  for(const area of ctx.bank.areas)before[area]=skill(ctx.s.attempts.filter(a=>a.area===area)).level;
  const s={id:crypto.randomUUID(),mode,pos:0,started:Date.now(),settings:structuredClone(settings),before,
    deadline:settings.timed?Date.now()+settings.minutes*60000:null,
    items:order.map(id=>({id,order:settings.randomChoices?shuffled([0,1,2,3]):[0,1,2,3],selected:null,checked:false,eliminated:[],highlights:[],flagged:ctx.s.flags.includes(id),time:0}))};
  ctx.s.active=s;ctx.s.view='practice';ctx.highlight=false;arm();persist();window.scrollTo(0,0);
}
function logAttempt(s,i){
  if(i.selected===null)return;
  const q=ctx.byId[i.id],key=s.id+'/'+q.id;
  const old=ctx.s.attempts.find(a=>a.key===key);
  if(old){old.time=i.time;return;}
  ctx.s.attempts.push({key,id:q.id,group:q.group,area:q.area,topic:q.topic,difficulty:q.difficulty,correct:correct(i,q),answer:i.selected,time:i.time,at:Date.now()});
}
function finish(){
  const s=current();accrue();
  for(const i of s.items){i.checked=i.selected!==null;logAttempt(s,i);}
  s.ended=Date.now();
  s.after=Object.fromEntries(ctx.bank.areas.map(a=>[a,skill(ctx.s.attempts.filter(x=>x.area===a)).level]));
  if(s.mode!=='association'){ctx.s.sets=[];ctx.s.editing=null;}
  ctx.resultId=s.id;ctx.s.sessions.push(s);ctx.s.active=null;ctx.s.view='results';ctx.reviewFilter='all';clockMark=0;close();persist();window.scrollTo(0,0);
}
function completePrompt(){
  const s=current(),empty=s.items.filter(i=>i.selected===null).length,flags=s.items.filter(i=>i.flagged).length;
  modal('<h2>Finish this drill?</h2><p>'+empty+' unanswered · '+flags+' flagged for review.</p><p>Finishing saves your current answers and opens the results.</p><div class="actions">'+btn('close','Keep practicing')+btn('finish-confirm','Finish Drill','primary')+'</div>');
}
function flagged(i){return i.flagged?'Flagged for review':'Flag for review';}
function explanation(q,i){
  const order=i.order,letter=index=>String.fromCharCode(65+order.indexOf(index)),right=correct(i,q),blank=i.selected===null;
  if(q.sourceRationale && Array.isArray(q.reviewNotes)){
    const note=q.reviewNotes.length?'<p class="key-note"><strong>Source review note</strong><br>'+q.reviewNotes.map(h).join('<br>')+'</p>':'';
    const choices=order.map((idx,n)=>{
      const detail=q.why[idx]===q.sourceRationale?'':('<br>'+h(q.why[idx]));
      return '<p><b>'+String.fromCharCode(65+n)+'. '+h(q.choices[idx])+'</b> · '+(idx===q.answer?'Keyed answer':'Distractor')+detail+'</p>';
    }).join('');
    return '<section class="feedback '+(right?'good':blank?'neutral':'bad')+'"><b>'+(right?'Correct answer':blank?'Unanswered':'Incorrect answer')+'</b><p><strong>Exam key · '+letter(q.answer)+'. '+h(q.choices[q.answer])+'</strong></p>'+
      (!right&&!blank?'<p>Your choice · '+letter(i.selected)+'. '+h(q.choices[i.selected])+'</p>':'')+
      '<p>'+h(q.sourceRationale)+'</p>'+note+'<details><summary>Explain every choice</summary>'+choices+'</details><small>'+h(q.source)+' · Q'+q.number+' · Key p. '+q.keyPage+' · '+h(q.pi)+'</small></section>';
  }
  return '<section class="feedback '+(right?'good':blank?'neutral':'bad')+'"><b>'+(right?'Correct answer':blank?'Unanswered':'Incorrect answer')+'</b><p><strong>'+letter(q.answer)+'. '+h(q.choices[q.answer])+'</strong></p><p>'+h(q.why[q.answer])+'</p>'+(!right&&!blank?'<p><strong>Your choice · '+letter(i.selected)+'</strong> '+h(q.why[i.selected])+'</p>':'')+
  '<details><summary>Explain every choice</summary>'+order.map((idx,n)=>'<p><b>'+String.fromCharCode(65+n)+'. '+h(q.choices[idx])+'</b><br>'+h(q.why[idx])+'</p>').join('')+'</details><small>'+h(q.concept)+' · '+h(q.pi)+' · '+(q.sourceType==='original'?'Original explanation':'Reviewed explanation')+'</small></section>';
}
function highlights(i,key,content){
  let offset=0,out='';
  const spans=i.highlights.filter(r=>r.key===key).sort((a,b)=>a.start-b.start);
  for(const r of spans){out+=h(content.slice(offset,r.start))+'<mark data-act="unmark" '+data('id',r.id)+' title="Remove highlight">'+h(content.slice(r.start,r.end))+'</mark>';offset=r.end;}
  return out+h(content.slice(offset));
}
export function applySelection(){
  if(!ctx.highlight||ctx.s.view!=='practice')return false;
  const sel=getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return false;
  const range=sel.getRangeAt(0),parent=n=>n.nodeType===1?n:n.parentElement;
  const block=parent(range.startContainer).closest('[data-passage]');
  if(!block||block!==parent(range.endContainer).closest('[data-passage]'))return false;
  const lead=range.cloneRange();lead.selectNodeContents(block);lead.setEnd(range.startContainer,range.startOffset);
  const key=block.dataset.passage,start=lead.toString().length,end=start+range.toString().length,i=item();
  let lo=start,hi=end;
  i.highlights=i.highlights.filter(r=>{if(r.key!==key||r.end<start||r.start>end)return true;lo=Math.min(lo,r.start);hi=Math.max(hi,r.end);return false;});
  i.highlights.push({id:crypto.randomUUID(),key,start:lo,end:hi});sel.removeAllRanges();persist();return true;
}
export function timerText(){
  const s=current();if(!s)return '';
  return s.deadline?duration(Math.max(0,s.deadline-Date.now())):duration(s.items.reduce((t,i)=>t+i.time,0));
}
export function tick(){
  const s=current();if(!s)return false;
  accrue();
  if(s.deadline&&Date.now()>=s.deadline){finish();notice('Time limit reached. Your answers have been saved.');return true;}
  const timer=document.querySelector('#timer');if(timer)timer.textContent=timerText();return false;
}
export function practice(){
  const s=current(),i=item(),q=ctx.byId[i.id],immediate=s.settings.feedback==='immediate',show=i.checked&&immediate;
  const heading='<div class="practicehead"><div><span class="cluster">'+icon('brief',13)+' Marketing Cluster</span><h1>'+h(q.area)+'</h1></div><div class="toolrow"><span class="timer">'+icon('clock')+'<b id="timer">'+timerText()+'</b></span>'+btn('exit','Exit Drill','quiet')+'</div></div>';
  const tools='<div class="line"><span class="kicker">Question '+String(s.pos+1).padStart(2,'0')+' / '+s.items.length+'</span><div class="toolrow">'+btn('highlighter',icon('pen')+' Highlight',ctx.highlight?'tint':'quiet','aria-pressed="'+ctx.highlight+'"')+(i.highlights.length?btn('clearHighlights','Clear marks','link'):'')+'</div></div>';
  const passage=q.scenario?'<div class="passage panel"><div class="section-title"><span class="tile purple">'+icon('book')+'</span><h2>Scenario</h2></div><p data-passage="scenario">'+highlights(i,'scenario',q.scenario)+'</p></div>':'';
  const answers=i.order.map((idx,n)=>{
    const eliminated=i.eliminated.includes(idx),selected=i.selected===idx,seen=show&&q.answer===idx?'good':show&&selected?'bad':'';
    return '<div class="answer '+(eliminated?'eliminated ':'')+(selected?'selected ':'')+seen+'">'+btn('choice','<span class="letter">'+String.fromCharCode(65+n)+'</span><span>'+h(q.choices[idx])+'</span>','pick',data('idx',idx)+' aria-pressed="'+selected+'" '+(i.checked||eliminated?'disabled':''))+btn('eliminate',icon('close',14),'eliminate',data('idx',idx)+' aria-label="'+(eliminated?'Restore':'Eliminate')+' answer '+String.fromCharCode(65+n)+'" aria-pressed="'+eliminated+'" '+(i.checked?'disabled':''))+'</div>';
  }).join('');
  return heading+'<div class="progressline"><i style="width:'+100*s.items.filter(i=>i.checked).length/s.items.length+'%"></i></div><div class="practicegrid '+(q.scenario?'hascase':'single')+'">'+passage+'<section class="panel question">'+tools+
    (ctx.highlight?'<small>Select text in the question or scenario to highlight it. Click a highlight to remove it.</small>':'')+'<h2 data-passage="stem">'+highlights(i,'stem',q.stem)+'</h2><div class="answers">'+answers+'</div><div class="questiontools">'+btn('flag',icon('flag')+' '+flagged(i),i.flagged?'tint':'quiet')+btn('bookmark',icon('bookmark')+' '+(ctx.s.bookmarks.includes(q.id)?'Bookmarked':'Bookmark'),ctx.s.bookmarks.includes(q.id)?'tint':'quiet')+'</div>'+
    (show?explanation(q,i):btn('check',i.checked?'Answer recorded':immediate?'Check Answer':'Save Answer','primary',i.checked||i.selected===null?'disabled':''))+
    '<small class="source">'+(q.sourceType==='original'?'Original DECA-style question':h(q.source)+' · Q'+q.number+' · p. '+q.page)+' · '+cap(q.difficulty)+'</small></section></div>'+
    '<nav class="bottom"><div>'+btn('prev','← Previous','quiet',s.pos===0?'disabled':'')+btn('navigator',icon('grid')+' '+(s.pos+1)+' / '+s.items.length,'quiet')+(s.pos===s.items.length-1?btn('finish','Finish Drill '+icon('check'),'primary'):btn('next','Next '+icon('arrow'),'primary'))+'</div></nav>';
}
function nav(){
  const s=current();
  modal('<div class="line"><h2>Question navigation</h2>'+btn('close',icon('close'),'quiet','aria-label="Close"')+'</div><div class="navgrid">'+s.items.map((v,n)=>{
    const state=v.checked&&s.settings.feedback==='immediate'?(correct(v,ctx.byId[v.id])?'good':'bad'):v.selected!==null?'answered':'';
    return btn('jump',''+(n+1)+(v.flagged?' ⚑':''),state+(s.pos===n?' current':''),data('n',n)+' aria-label="Question '+(n+1)+(v.flagged?', flagged':'')+', '+(state||'unanswered')+'"');
  }).join('')+'</div><p>⚑ Flagged · Filled tiles have an answer.</p>'+btn('finish','Finish Drill','primary'));
}
export function practiceAction(act,el){
  const s=current(),i=item(),idx=Number(el.dataset.idx);
  if(act==='association'){
    try{
      const ids=associationQuestions(ctx.bank.questions,ctx.s);
      start(ids,{...ctx.s.settings,randomQuestions:true,feedback:'delayed'},'association');
    }catch(e){notice(e.message);}
    return;
  }
  if(act==='begin'){
    try{validateSets(ctx.bank.questions,ctx.s.sets,ctx.s);start(ctx.s.sets.flatMap(set=>set.ids));}catch(e){notice(e.message);}
    return;
  }
  if(act==='resume'){ctx.s.view='practice';arm();persist();window.scrollTo(0,0);return;}
  if(!s)return;
  accrue();
  if(act==='choice'&&!i.checked&&!i.eliminated.includes(idx))i.selected=idx;
  if(act==='eliminate'&&!i.checked){i.eliminated=toggle(i.eliminated,idx);if(i.eliminated.includes(i.selected))i.selected=null;}
  if(act==='check'&&!i.checked&&i.selected!==null){i.checked=true;if(s.settings.feedback==='immediate')logAttempt(s,i);}
  if(act==='flag'){i.flagged=!i.flagged;ctx.s.flags=ctx.s.flags.filter(id=>id!==i.id);if(i.flagged)ctx.s.flags.push(i.id);}
  if(act==='bookmark')ctx.s.bookmarks=toggle(ctx.s.bookmarks,i.id);
  if(act==='highlighter')ctx.highlight=!ctx.highlight;
  if(act==='unmark')i.highlights=i.highlights.filter(r=>r.id!==el.dataset.id);
  if(act==='clearHighlights')i.highlights=[];
  if(act==='navigator'){nav();return;}
  if(act==='jump'||act==='prev'||act==='next'){
    s.pos=Math.max(0,Math.min(s.items.length-1,act==='jump'?Number(el.dataset.n):s.pos+(act==='next'?1:-1)));close();window.scrollTo(0,0);
  }
  if(act==='finish'){completePrompt();return;}
  if(act==='finish-confirm'){finish();return;}
  if(act==='exit'){ctx.s.view='builder';clockMark=0;window.scrollTo(0,0);}
  persist();
}
export {explanation};
