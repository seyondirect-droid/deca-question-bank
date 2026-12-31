import {ctx,html as h,cap,icon,btn,data,duration,options,toggle,notice,persist} from './store.js';
import {levels,unique,defaultDraft,shuffled} from './engine.js';
import {start,explanation,correct} from './practice.js';
const session=()=>ctx.s.sessions.find(s=>s.id===ctx.resultId)||ctx.s.sessions.at(-1);
const wrong=i=>i.selected!==null&&!correct(i,ctx.byId[i.id]);
function breakdown(items,field){
  return unique(items.map(i=>ctx.byId[i.id][field])).map(key=>{
    const sub=items.filter(i=>ctx.byId[i.id][field]===key),right=sub.filter(i=>correct(i,ctx.byId[i.id])).length;
    return '<div class="breakrow"><span>'+h(cap(key))+'</span><span>'+right+' / '+sub.length+'</span><div class="meter"><i style="width:'+100*right/sub.length+'%"></i></div></div>';
  }).join('');
}
function similar(s){
  const missed=s.items.filter(wrong),seed=(missed.length?missed:s.items).map(i=>ctx.byId[i.id]);
  const done=new Set(s.items.map(i=>ctx.byId[i.id].group)),pis=new Set(seed.map(q=>q.pi)),topics=new Set(seed.map(q=>q.area+'|'+q.topic));
  const eligible=shuffled(ctx.bank.questions.filter(q=>q.status==='verified'&&!done.has(q.group)&&(pis.has(q.pi)||topics.has(q.area+'|'+q.topic))));
  const attempted=new Set(ctx.s.attempts.map(a=>a.group||a.id));
  eligible.sort((a,b)=>Number(pis.has(b.pi))-Number(pis.has(a.pi))||Number(attempted.has(a.group))-Number(attempted.has(b.group)));
  const ids=[];for(const q of eligible){if(!done.has(q.group)){ids.push(q.id);done.add(q.group);}if(ids.length===seed.length)break;}
  return ids;
}
export function results(){
  const s=session(),items=s.items,all=items.length,correctCount=items.filter(i=>correct(i,ctx.byId[i.id])).length,missed=items.filter(wrong).length,blank=all-correctCount-missed,time=items.reduce((t,i)=>t+i.time,0),pct=Math.round(100*correctCount/all);
  const flags=items.filter(i=>i.flagged).length;
  const choices=[['all','All questions'],['correct','Correct'],['incorrect','Incorrect'],['unanswered','Unanswered'],['flagged','Flagged'],['bookmarked','Bookmarked']];
  const match=i=>({all:true,correct:correct(i,ctx.byId[i.id]),incorrect:wrong(i),unanswered:i.selected===null,flagged:i.flagged,bookmarked:ctx.s.bookmarks.includes(i.id)})[ctx.reviewFilter];
  const review=items.map((i,n)=>{
    if(!match(i))return '';
    const q=ctx.byId[i.id],good=correct(i,q),status=i.selected===null?'Unanswered':good?'Correct':'Incorrect';
    return '<details class="review"><summary><span class="result-dot '+(good?'easy':i.selected===null?'l0':'hard')+'"></span><b>Q'+(n+1)+'</b><span>'+h(q.concept)+'</span><small>'+status+'</small></summary><div><small>'+h(q.area)+' · '+cap(q.difficulty)+' · '+duration(i.time)+' · '+(i.flagged?'Flagged':'Unflagged')+'</small>'+(q.scenario?'<p>'+h(q.scenario)+'</p>':'')+'<h3>'+h(q.stem)+'</h3><p>Your answer · '+(i.selected===null?'Unanswered':h(q.choices[i.selected]))+'</p>'+explanation(q,i)+btn('reviewBookmark',icon('bookmark')+' '+(ctx.s.bookmarks.includes(i.id)?'Bookmarked':'Bookmark'),'quiet',data('id',i.id))+'</div></details>';
  }).join('');
  const changes=Object.keys(s.before).filter(a=>s.before[a]!==s.after[a]);
  return '<div class="pagehead"><div><h1>Drill Results</h1><div class="subtitle"><span class="cluster">'+icon('check',14)+' Completed drill</span><span>'+all+' questions</span></div></div>'+'<div class="toolrow resultheadtools">'+(ctx.s.sessions.length>1?'<select data-field="resultId" aria-label="Completed drill">'+options(ctx.s.sessions.map((run,index)=>[run.id,'Drill '+(index+1)+' · '+run.items.length+' Q']),s.id)+'</select>':'')+btn('bank','Return to Question Bank','quiet')+'</div>'+'</div><div class="results-top"><section class="panel"><div class="line"><h2>Performance</h2><span class="fine">'+flags+' flagged</span></div><div class="score"><b>'+pct+'<small>%</small></b><span>Overall accuracy</span></div><div class="distbar">'+[[correctCount,'easy'],[missed,'hard'],[blank,'l0']].map(([n,c])=>n?'<i class="'+c+'" style="flex:'+n+'"></i>':'').join('')+'</div><div class="legend"><span><i class="dot easy"></i>'+correctCount+' correct</span><span><i class="dot hard"></i>'+missed+' incorrect</span><span><i class="dot l0"></i>'+blank+' unanswered</span></div><div class="estimate">'+icon('clock')+' Total '+duration(time)+' · Average '+duration(time/all)+' per question</div></section>'+
  '<section class="panel"><h2>Continue practicing</h2><div class="nextsteps">'+btn('retry','Retry Incorrect Questions · '+missed,'quiet',missed?'':'disabled')+btn('similar','Practice Similar Questions','quiet',similar(s).length?'':'disabled')+btn('another','Create Another Drill '+icon('arrow'),'primary')+'</div>'+(similar(s).length?'':'<small>No other verified questions match these concepts.</small>')+'</section></div><section class="panel breakdown"><h2>Skill breakdown</h2><div class="breakgrid">'+[['area','Topic'],['difficulty','Difficulty']].map(([field,name])=>'<div><h3>'+name+'</h3>'+breakdown(items,field)+'</div>').join('')+'</div><div class="masterchange"><b>Mastery changes</b><span>'+(changes.length?changes.map(a=>h(a)+' · '+levels[s.before[a]]+' → '+levels[s.after[a]]).join('<br>'):'No mastery level changes in this drill.')+'</span></div></section><section class="panel"><div class="line"><h2>Question review</h2><select aria-label="Filter question review" data-field="reviewFilter">'+options(choices,ctx.reviewFilter)+'</select></div>'+ (review||'<p>No questions match this review filter.</p>')+'</section>';
}
export function resultAction(act,el){
  const s=session();
  if(act==='lastresult'){ctx.resultId=null;ctx.s.view='results';ctx.reviewFilter='all';}
  if(act==='retry'||act==='similar'){
    const ids=act==='retry'?s.items.filter(wrong).map(i=>i.id):similar(s);
    try{start(ids,s.settings);}catch(e){notice(e.message);}return;
  }
  if(act==='reviewBookmark')ctx.s.bookmarks=toggle(ctx.s.bookmarks,el.dataset.id);
  if(act==='bank'||act==='another'){ctx.s.view='builder';if(act==='another'){ctx.s.draft=defaultDraft();ctx.s.editing=null;}window.scrollTo(0,0);}
  persist();
}
