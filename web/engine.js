export const difficulties=['easy','medium','hard'];
export const levels=['Not Started','Weak','Developing','Proficient','Strong','Mastered'];
export const unique=items=>[...new Set(items)];
export function shuffled(items){
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}
export const defaultDraft=()=>({selected:[],difficulty:'medium',quantity:5,history:'all',source:'all',matrix:{}});
export const associationMix = Object.freeze({
  'Business Law': 2,
  'Channel Management': 6,
  'Communications': 4,
  'Customer Relations': 2,
  'Economics': 5,
  'Emotional Intelligence': 8,
  'Financial Analysis': 5,
  'Information Management': 4,
  'Market Planning': 4,
  'Marketing': 1,
  'Marketing-Information Management': 14,
  'Operations': 5,
  'Pricing': 4,
  'Product/Service Management': 13,
  'Professional Development': 5,
  'Promotion': 11,
  'Selling': 7,
});

export function associationQuestions(bank, state){
  const config={
    ...defaultDraft(),
    selected:Object.keys(associationMix),
    difficulty:'custom',
    matrix:Object.fromEntries(Object.entries(associationMix).map(([area, medium])=>[area,{medium}])),
  };
  const lastExam=state.sessions.findLast(session=>session.mode==='association');
  const previousIds=new Set(lastExam?.items.map(item=>item.id));
  const previousGroups=new Set(bank.filter(question=>previousIds.has(question.id)).map(question=>question.group));
  const ids=allocate(bank,config,state,new Set(),100,previousGroups);
  const nextIds=new Set(ids);
  if(bank.filter(question=>nextIds.has(question.id)).every(question=>previousGroups.has(question.group))){
    throw Error('There are too few eligible questions to build a different Association test.');
  }
  return ids;
}
export const defaultState=()=>({draft:defaultDraft(),sets:[],settings:{timed:false,minutes:15,feedback:'immediate',randomQuestions:true,randomChoices:false},bookmarks:[],flags:[],attempts:[],sessions:[],active:null,view:'builder',editing:null});
// Older profiles stored selections as "area|subtopic" and sometimes split the
// difficulty distribution across those keys. Only selected rows contributed.
export function migrateTopicSelections(state){
  let changed=false;
  for(const d of [state.draft,...state.sets.map(set=>set.config)]){
    if(!('granularity' in d)&&!d.selected.some(key=>key.includes('|')))continue;
    const selected=unique(d.selected);
    if(d.granularity==='topic'){
      const totals={};
      for(const key of selected){
        const area=key.split('|')[0];
        const counts=totals[area]??={};
        for(const level of difficulties)counts[level]=(counts[level]||0)+(d.matrix[key]?.[level]||0);
      }
      d.matrix=totals;
    }
    d.selected=unique(selected.map(key=>key.split('|')[0]));
    delete d.granularity;
    changed=true;
  }
  return changed;
}
export function historyMatches(q,d,s){
  if(d.source!=='all' && d.source!==q.sourceType && d.source!==q.source)return false;
  if(d.history==='bookmarked')return s.bookmarks.includes(q.id);
  if(d.history==='flagged')return s.flags.includes(q.id);
  const log=s.attempts.filter(a=>(a.group||a.id)===(q.group||q.id));
  return d.history==='all'||(d.history==='new'&&!log.length)||(d.history==='incorrect'&&log.some(a=>!a.correct))||(d.history==='correct'&&log.some(a=>a.correct));
}
export function available(bank,d,s,omit=new Set()){
  const selected=new Set(d.selected);
  return bank.filter(q=>q.status==='verified' && selected.has(q.area) && !omit.has(q.group) && historyMatches(q,d,s));
}
export function buckets(pool,d){
  return unique(d.selected).map(key=>({key,label:key,pool:pool.filter(q=>q.area===key)}));
}
export const distinct=pool=>unique(pool.map(q=>q.group)).length;
export function allocate(bank,d,s,reserved=new Set(),remaining=100,previous=new Set()){
  const pool=available(bank,d,s,reserved);
  if(!d.selected.length)throw Error('Select at least one topic.');
  const demands=d.difficulty==='custom'?buckets(pool,d).flatMap(b=>difficulties.map(level=>({pool:b.pool.filter(q=>q.difficulty===level),n:d.matrix[b.key]?.[level]??0,label:b.label+' · '+level}))):
    [{pool:pool.filter(q=>q.difficulty===d.difficulty),n:d.quantity,label:d.difficulty}];
  if(demands.some(c=>!Number.isInteger(c.n)||c.n<0))throw Error('Enter a whole number of questions.');
  const total=demands.reduce((a,c)=>a+c.n,0);
  if(total<1)throw Error('Choose at least one question.');
  if(total>remaining)throw Error('This drill has room for '+remaining+' more questions.');
  const seen=new Set(s.attempts.map(a=>a.group||a.id)),used=new Set(reserved),ids=[];
  for(const c of demands){
    const candidates=shuffled(c.pool).sort((a,b)=>
      Number(previous.has(a.group))-Number(previous.has(b.group)) ||
      Number(seen.has(a.group||a.id))-Number(seen.has(b.group||b.id)));
    const groups=new Map();
    for(const q of candidates)if(!used.has(q.group)&&!groups.has(q.group))groups.set(q.group,q);
    if(groups.size<c.n)throw Error('Requested '+c.n+' '+c.label+' questions. Only '+groups.size+' unique matches remain with these filters.');
    for(const q of [...groups.values()].slice(0,c.n)){used.add(q.group);ids.push(q.id);}
  }
  return ids;
}
export function validateSets(bank,sets,s){
  const byId=new Map(bank.map(q=>[q.id,q])),seen=new Set();
  for(const set of sets){
    const qs=set.ids.map(id=>byId.get(id));
    if(!qs.length||qs.some(q=>!q||q.status!=='verified'))throw Error('A saved question is unavailable. Edit or remove its set.');
    for(const q of qs){
      if(seen.has(q.group))throw Error('Two sets overlap. Edit a set to choose different questions.');
      seen.add(q.group);
    }
    const eligible=available(qs,set.config,s);
    if(eligible.length!==qs.length)throw Error('A set no longer matches its filters. Edit it to update the selection.');
    if(set.config.difficulty==='custom'){
      for(const b of buckets(qs,set.config))for(const d of difficulties)
        if(b.pool.filter(q=>q.difficulty===d).length!==(set.config.matrix[b.key]?.[d]??0))throw Error('Custom quantities changed. Edit this set.');
    }else if(qs.length!==set.config.quantity||qs.some(q=>q.difficulty!==set.config.difficulty))throw Error('The selected quantities no longer match. Edit this set.');
  }
  if(!seen.size||seen.size>100)throw Error('A drill needs between 1 and 100 unique questions.');
}
export function skill(log){
  const uniqueCount=new Set(log.map(a=>a.group||a.id)).size;
  const correct=log.filter(a=>a.correct).length;
  const weighted=entries=>{
    let score=0,total=0;
    for(const a of entries){const w={easy:1,medium:1.25,hard:1.5}[a.difficulty];total+=w;if(a.correct)score+=w;}
    return total?score/total:0;
  };
  const score=.6*weighted(log)+.4*weighted(log.slice(-10));
  let level=0;
  if(uniqueCount>=3)level=score<.45?1:score<.65?2:score<.80?3:4;
  if(uniqueCount>=10&&log.length>=12&&score>=.90)level=5;
  const misses=log.filter(a=>!a.correct);
  return {level,score,correct,incorrect:misses.length,unique:uniqueCount,attempts:log.length,accuracy:log.length?correct/log.length:null,repeats:misses.length-new Set(misses.map(a=>a.group||a.id)).size,time:log.reduce((t,a)=>t+a.time,0)};
}
export function weakest(catalog,s){
  const viable=unique(catalog.questions.map(q=>q.area));
  const ranked=viable.map(area=>{
    const log=s.attempts.filter(a=>a.area===area),stats=skill(log);
    const byDifficulty=difficulties.map(d=>skill(log.filter(a=>a.difficulty===d))).filter(st=>st.unique>=3);
    const lower=byDifficulty.length?Math.min(...byDifficulty.map(st=>st.score)):stats.score;
    const priority=.65*stats.score+.35*lower-Math.min(.15,stats.repeats*.03);
    const frequency=Object.values(catalog.topics[area]||{}).reduce((n,t)=>n+t.occurrences,0);
    return {key:area,stats,priority,frequency};
  });
  const practiced=ranked.filter(r=>r.stats.unique>=3&&r.stats.level<5).sort((a,b)=>a.priority-b.priority||b.frequency-a.frequency);
  if(practiced.length)return {keys:practiced.slice(0,3).map(r=>r.key),message:'Selected topics using your accuracy, recent attempts and repeated mistakes.'};
  return {keys:ranked.sort((a,b)=>a.stats.unique-b.stats.unique||b.frequency-a.frequency).slice(0,3).map(r=>r.key),message:'Selected your least-practiced topics, prioritizing those most frequent on the exams.'};
}
