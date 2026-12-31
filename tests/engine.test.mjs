import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {defaultState,skill,migrateTopicSelections,allocate,validateSets,weakest,distinct,historyMatches,associationQuestions} from '../web/engine.js';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url),'utf8').replace(/^\uFEFF/,''));
const inventory=read('inventory.json');
const reference=new Map(inventory.occurrences.map(r=>[r.pi,r]));
const bank=readdirSync(new URL('../data/',import.meta.url)).filter(p=>p.startsWith('original-')).flatMap(read).map(q=>{
  const {area,topic}=reference.get(q.pi);return {...q,area,topic,status:'verified',sourceType:'original',group:q.id};
});
const state=defaultState(),all={...state.draft,selected:[...new Set(bank.map(q=>q.area))]};
test('Association draws 100 Medium questions in the exact mix and avoids the previous test',()=>{
  const imported=read('supplied-exams.json').map(q=>({
    ...q,area:reference.get(q.pi).area,status:'verified',sourceType:'imported',group:q.duplicateGroup,
  }));
  const fullBank=[...bank,...imported];
  const byId=new Map(fullBank.map(q=>[q.id,q]));
  const expected=[2,6,4,2,5,8,0,5,0,4,4,1,14,5,4,13,5,11,7,0];
  const profile=defaultState();
  let previous=new Set();
  for(let run=0;run<6;run++){
    const ids=associationQuestions(fullBank,profile);
    const questions=ids.map(id=>byId.get(id));
    const groups=new Set(questions.map(q=>q.group));
    assert.equal(groups.size,100);
    assert(questions.every(q=>q.difficulty==='medium'&&!previous.has(q.group)));
    assert.deepEqual(Object.values(inventory.areas).map(area=>questions.filter(q=>q.area===area).length),expected);
    profile.sessions.push({mode:'association',items:ids.map(id=>({id}))});
    previous=groups;
  }
});
test('reconcile every source and its four choices, key, rationale, PI and taxonomy',()=>{
  assert.equal(inventory.sources.length,14);
  for(const s of inventory.sources){
    const r=inventory.occurrences.filter(q=>q.source===s.file);assert.deepEqual(r.map(q=>q.number),Array.from({length:100},(_,i)=>i+1));
    assert(r.every(q=>q.choiceCount===4&&q.hasRationale&&q.pi&&q.topic&&['easy','medium','hard'].includes(q.difficulty)&&q.page&&q.keyPage&&'ABCD'.includes(q.answer)));
  }
  assert.equal(new Set(bank.map(q=>q.area)).size,20);
  assert.equal(new Set(bank.map(q=>q.group)).size,bank.length);
});
test('exact 1–100 allocations with no cross-set overlap and reserved insufficient stock',()=>{
  const config={...all,difficulty:'custom',matrix:{}};let left=100;
  for(const area of Object.values(inventory.areas)){
    config.matrix[area]={};
    for(const d of ['easy','medium','hard']){
      const n=Math.min(left,bank.filter(q=>q.area===area&&q.difficulty===d).length);
      config.matrix[area][d]=n;left-=n;
    }
  }
  const ids=allocate(bank,config,state);assert.equal(left,0);assert.equal(new Set(ids).size,100);
  validateSets(bank,[{ids,config}],state);
  const group=new Set(ids);assert.throws(()=>allocate(bank,config,state,group,0),/room/);
  for(const difficulty of ['easy','medium','hard']){
    const c={...all,difficulty,quantity:5};const first=allocate(bank,c,state);
    const second=allocate(bank,c,state,new Set(first),95);assert.equal(new Set([...first,...second]).size,10);
    validateSets(bank,[{ids:first,config:c},{ids:second,config:c}],state);
    assert.throws(()=>validateSets(bank,[{ids:first,config:c},{ids:first,config:c}],state),/overlap/);
    assert.throws(()=>allocate(bank,{...c,quantity:100},state),/Only/);
  }
});
test('source and history filtering and unseen priority',()=>{
  const q=bank[0],s=defaultState();s.attempts.push({id:q.id,correct:false});s.flags=[q.id];s.bookmarks=[q.id];
  for(const [history,matches] of [['new',false],['incorrect',true],['correct',false],['bookmarked',true],['flagged',true]])assert.equal(historyMatches(q,{...all,history},s),matches);
  assert(!historyMatches(q,{...all,source:'imported'},s));assert(historyMatches({...q,source:'new.pdf',sourceType:'imported'},{...all,source:'new.pdf'},s));
  assert(!allocate(bank,{...all,difficulty:q.difficulty,quantity:3},s).includes(q.id));
  const c={...all,selected:[q.area],difficulty:q.difficulty,quantity:1,history:'incorrect'};
  assert.deepEqual(allocate(bank,c,s),[q.id]);
  assert.throws(()=>allocate([q,{...q,id:'copy'}],{...c,history:'all',quantity:2},s),/Only 1/);
});
test('custom topic quantities and validation',()=>{
  const q=bank[0],key=q.area,c={...all,selected:[key,key],difficulty:'custom',matrix:{[key]:{[q.difficulty]:1}}};
  const ids=allocate(bank,c,state);assert.equal(ids.length,1);validateSets(bank,[{ids,config:c}],state);
  for(const n of [-1,.5,101,NaN])assert.throws(()=>allocate(bank,{...all,quantity:n},state));
  assert.throws(()=>allocate(bank,{...all,selected:[]},state));
  assert.equal(distinct([q,{...q,id:'copy'}]),1);
});
test('mastery gates, recent weighting and weak-topic selection',()=>{
  const q=bank[0],attempt={area:q.area,topic:q.topic,difficulty:'medium',correct:true,time:2000};
  assert.equal(skill([{...attempt,id:'1'},{...attempt,id:'2'}]).level,0);
  const log=Array.from({length:12},(_,i)=>({...attempt,id:String(i)}));assert.equal(skill(log).level,5);
  const bad=log.map(a=>({...a,correct:false}));assert.equal(skill(bad).level,1);
  assert(skill([...bad,...log]).score>skill([...log,...bad]).score);
  const cat={areas:Object.values(inventory.areas),questions:bank,topics:Object.fromEntries(Object.values(inventory.areas).map(a=>[a,{}]))};
  const s=defaultState();assert.equal(weakest(cat,s).keys.length,3);s.attempts=bad;assert(weakest(cat,s).keys.some(key=>key===q.area));
});

test('older saved sets keep their questions and aggregate only selected subtopic rows',()=>{
  const q=bank[0],first=q.area+'|First',second=q.area+'|Second';
  const cfg={...all,selected:[first,second],difficulty:'custom',granularity:'topic',matrix:{
    [first]:{easy:2,hard:1},[second]:{medium:4,hard:2},[q.area+'|Deselected']:{hard:10}
  }};
  const s=defaultState();s.draft=structuredClone(cfg);
  s.sets=[{id:'saved',ids:[q.id],config:{...cfg,selected:[first],matrix:{[first]:{[q.difficulty]:1}}}}];
  assert(migrateTopicSelections(s));assert(!migrateTopicSelections(s));
  assert.deepEqual(s.draft.selected,[q.area]);
  assert.deepEqual(s.draft.matrix,{[q.area]:{easy:2,medium:4,hard:3}});
  validateSets(bank,s.sets,s);assert.deepEqual(s.sets[0].ids,[q.id]);
});
