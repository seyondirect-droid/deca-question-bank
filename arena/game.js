const screen = document.querySelector('#screen');
const message = document.querySelector('#message');
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const invite = new URL(location.href).searchParams.get('join')?.toUpperCase();
let session = JSON.parse(sessionStorage.getItem('arena-session') || 'null');
let pendingAction, reveal, revealTimer;
let state, busy = false, deadline = 0, lastView = '';
const button = (action,label,style='') => '<button class="'+style+'" data-action="'+action+'">'+label+'</button>';
function updateStanding(){
  const header=document.querySelector('header');
  const playing=state?.phase==='playing';
  header.classList.toggle('in-match',playing);
  const label=playing ? 'Rank #'+(state.rank ?? '—')+' · '+state.score+(state.score===1?' point':' points') : 'Marketing Cluster';
  const badge=header.querySelector('span');
  if(badge.textContent!==label){
    badge.textContent=label;
    if(playing && !matchMedia('(prefers-reduced-motion: reduce)').matches)badge.animate([{transform:'scale(.96)'},{transform:'scale(1.05)'},{transform:'scale(1)'}],{duration:240});
  }
}
function home(){
  updateStanding();
  lastView='';
  screen.innerHTML=`
    <section class="hero home-hero">
      <div class="intro"><h1>DECA <em>Arena<span>.</span></em></h1></div>
      <div class="deck" aria-hidden="true">
        <div class="playing-card bolt"><i class="pip">ϟ</i><div class="portrait"><div class="figure"></div><div class="face"></div></div><i class="pip last">ϟ</i></div>
        <div class="playing-card comet"><i class="pip">✦</i><div class="portrait"><div class="figure"></div><div class="face"></div></div><i class="pip last">✦</i></div>
        <div class="playing-card ace"><i class="pip">◆</i><div class="portrait"><div class="figure"></div><div class="face"></div></div><i class="pip last">◆</i></div>
        <i class="spark s1">✧</i><i class="spark s2">✦</i>
      </div>
    <div class="cards home-actions">
      <button class="card host" data-action="create"><span class="tile" aria-hidden="true">＋</span><span><strong>Create game</strong><span class="detail">Set the timer and invite your players.</span></span><b aria-hidden="true">↗</b></button>
      <button class="card join" data-action="join"><span class="tile" aria-hidden="true">#</span><span><strong>Enter game code</strong><span class="detail">Join a friend's room.</span></span><b aria-hidden="true">↗</b></button>
    </div></section>`;
  const deck=screen.querySelector('.deck');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  deck.addEventListener('pointermove',event=>{
    if(reduce.matches || event.pointerType==='touch')return;
    const rect=deck.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width-.5;
    const y=(event.clientY-rect.top)/rect.height-.5;
    deck.style.setProperty('--tilt',x*12+'deg');
    deck.style.setProperty('--lift',-y*14+'deg');
    deck.style.setProperty('--gaze',x*9+'px');
  });
  deck.addEventListener('pointerleave',()=>deck.removeAttribute('style'));
}
const defaultColor='#ac91ff';
const palette=[defaultColor,'#ff91be','#ff985b','#ffd664','#86dda6','#72cfff'];
function safeColor(value){return /^#[0-9a-f]{6}$/i.test(value)?value:defaultColor;}
const styles = {
  Shape: ['block','bean','cat','star'],
  Face: ['smile','wink','happy','cool'],
  Extra: ['plain','crown','bow','sprout']
};
function parts(look){
  const selected=String(look).split('-');
  return Object.values(styles).map((choices,i)=>choices.includes(selected[i])?selected[i]:choices[0]);
}
function avatar(color,look){
  const [shape,face,extra]=parts(look);
  color=safeColor(color);
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const dark=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]<.18;
  return `<span class="avatar shape-${shape} mood-${face} extra-${extra}" aria-hidden="true" style="--coat:${color};--features:${dark?'#fff':'#211932'}"><i></i><u></u><b></b></span>`;
}
const colorNames=['Lavender','Bubblegum','Peach','Marigold','Mint','Sky'];
const colorPattern=/^#[0-9a-f]{6}$/i;
function colorShades(color){
  const base=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  return [
    base.map(v=>Math.round(v+(255-v)*.62)),
    base.map(v=>Math.round(v+(255-v)*.32)),
    base,
    base.map(v=>Math.round(v*.76)),
    base.map(v=>Math.round(v*.48))
  ].map(rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join(''));
}
function shadeButtons(base,current){
  return colorShades(base).map((c,i)=>`<button type="button" data-shade="${c}" aria-label="${['Lightest','Light','Original','Deep','Darkest'][i]} ${c}" aria-pressed="${c===current}" style="--coat:${c}"></button>`).join('');
}
function iconPicker(color=safeColor(localStorage.getItem('arena-icon')).toLowerCase(), look=localStorage.getItem('arena-look')){
  const selected=parts(look);
  const controls=Object.entries(styles).map(([label,choices],i)=>`
    <div class="look-row"><strong>${label}</strong><div>${choices.map(choice=>`<button type="button" data-part="${i}" data-option="${choice}" aria-pressed="${selected[i]===choice}">${choice}</button>`).join('')}</div></div>`).join('');
  return `<fieldset class="icon-picker avatar-studio">
    <legend>Avatar studio</legend>
    <div class="studio-stage"><span class="studio-star one" aria-hidden="true">✦</span><span class="studio-star two" aria-hidden="true">✧</span><div id="icon-preview">${avatar(color,look)}</div></div><input type="hidden" name="look" value="${selected.join('-')}">
    <div class="studio-tools">${controls}
      <div class="studio-tool-heading"><strong>Color presets</strong><button type="button" class="shuffle" data-shuffle aria-label="Randomize avatar color"><span aria-hidden="true">⤨</span> Surprise me</button></div>
      <div class="swatches">${palette.map((c,i)=>`<button type="button" data-color="${c}" aria-label="${colorNames[i]}, ${c}" aria-pressed="${c===color}" style="--coat:${c}"></button>`).join('')}</div>
      <div class="studio-shade"><strong>Shades</strong><div class="swatches" id="studio-shades">${shadeButtons(color,color)}</div></div>
      <div class="studio-custom"><label class="custom-color">Custom color <input type="color" name="color" value="${color}"></label><label class="hex-control">Hex <input id="avatar-hex" type="text" value="${color.toUpperCase()}" maxlength="7" spellcheck="false" pattern="#?[0-9a-fA-F]{6}"></label></div>
    </div>
  </fieldset>`;
}
function previewColor(color,{fromShade=false,animate=false,fromHex=false}={}){
  color=safeColor(color).toLowerCase();
  const studio=screen.querySelector('.avatar-studio');
  studio.querySelector('input[name=color]').value=color;
  if(!fromHex)studio.querySelector('#avatar-hex').value=color.toUpperCase();
  const preview=studio.querySelector('#icon-preview');
  const look=studio.querySelector('[name=look]').value;
  preview.innerHTML=avatar(color,look);
  if(!studio.closest('dialog'))localStorage.setItem('arena-look',look);
  studio.querySelectorAll('[data-color]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.color===color));
  if(fromShade){
    studio.querySelectorAll('[data-shade]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.shade===color));
  }else{
    studio.querySelector('#studio-shades').innerHTML=shadeButtons(color,color);
  }
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    preview.firstElementChild.animate([
      {transform:'translateY(2px) rotate(-8deg) scale(1.07,.91)',offset:0},
      {transform:'translateY(-17px) rotate(9deg) scale(.94,1.07)',offset:.46},
      {transform:'translateY(1px) rotate(-2deg) scale(1.04,.96)',offset:.78},
      {transform:'none',offset:1}
    ],{duration:490,easing:'cubic-bezier(.22,.78,.3,1)'});
  }
  if(!studio.closest('dialog'))localStorage.setItem('arena-icon',color);
}
screen.addEventListener('input',e=>{
  if(e.target.name==='color')previewColor(e.target.value);
  if(e.target.id==='avatar-hex'){
    const value='#'+e.target.value.replace(/^#/,'');
    if(colorPattern.test(value))previewColor(value,{fromHex:true});
  }
});
function leaderboard(rows){
  const accuracy=p=>p.accuracy==null?'—':p.accuracy+'%';
  const stats=p=>`<div class="pod-stats"><span><b>${p.total??"—"}</b> score</span><span><b>${p.points}</b> pts</span><span><b>${accuracy(p)}</b> accuracy</span></div>`;
  const ranks=[2,1,3].filter(rank=>rows.some(p=>p.rank===rank));
  const steps=ranks.map(rank=>{
    const players=rows.filter(p=>p.rank===rank);
    return `<section class="step place-${rank}"><div class="pod-icons">${players.map(p=>avatar(p.color,p.look)).join('')}</div><div class="plinth"><div class="place-number"><span>#</span>${rank}</div>${players.map(p=>`<div class="medalist"><strong>${escapeHTML(p.name)}</strong>${stats(p)}</div>`).join('')}</div></section>`;
  }).join('');
  const confetti=Array.from({length:26},(_,i)=>`<i style="--x:${(i*37)%100}%;--delay:${(i%7)*.09}s;--spin:${i%2?230:-200}deg;--coat:${palette[i%6]}"></i>`).join('');
  return `<section class="ceremony"><div class="stage"><div class="confetti" aria-hidden="true">${confetti}</div><small>Final results</small><h1>Match podium</h1><div class="podium">${steps}</div></div><div class="scoreboard"><h2>Full standings</h2><p>Accuracy earns up to 80 score. Points earn up to 20, relative to the most points in the room.</p><table><thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">Score</th><th scope="col">Points</th><th scope="col">Accuracy</th></tr></thead><tbody>${rows.map(p=>`<tr><td>#${p.rank}</td><th scope="row"><div>${avatar(p.color,p.look)}<span>${escapeHTML(p.name)}</span></div></th><td>${p.total??"—"}</td><td>${p.points}</td><td title="${p.points} correct out of ${p.answered??0} answered">${accuracy(p)}</td></tr>`).join('')}</tbody></table>${button('done','Back to home','primary')}</div></section>`;
}
function timeSelector(){
  const times=[5,10,20,30,'custom'];
  const choices=times.map((time,i)=>`
    <label class="time-choice">
      <input type="radio" name="duration" value="${time}" ${i===0?'checked':''}>
      <span>${time==='custom'?'Custom time':time+' minutes'}</span>
    </label>`).join('');
  return `<fieldset class="time-picker">
    <legend>Match duration</legend>${choices}
    <label id="custom" hidden>Minutes (1–120)<input name="minutes" type="number" value="5" min="1" max="120" required disabled></label>
  </fieldset>`;
}
function form(mode){
  const create=mode==='create';
  screen.innerHTML=`<section class="panel setup-screen ${mode}-screen">
    <form data-mode="${mode}" class="setup-form">
      <div class="setup-fields">
        <button type="button" data-action="home" class="back">← Home</button>
        <div class="setup-header"><span aria-hidden="true">${create?'＋':'↗'}</span><h1>${create?'Create game':'Join game'}</h1></div>
        ${create?'':'<label>Game code<input name="code" value="'+escapeHTML(invite||'')+'" placeholder="A1T6P2" pattern="([A-Za-z][0-9]){3}" maxlength="6" required></label>'}
        <label>Your nickname<input name="name" placeholder="Nickname" maxlength="24" required></label>
        ${create?timeSelector():''}
      </div>
      ${iconPicker()}
      <button class="primary setup-submit">${create?'Create lobby':'Join lobby'} <span aria-hidden="true">→</span></button>
    </form>
  </section>`;
  window.scrollTo(0,0);
  if(matchMedia('(pointer:fine)').matches)screen.querySelector('.setup-fields input').focus({preventScroll:true});
}
async function request(action, fields={}){
  if(busy){
    if(action!=='state' && !pendingAction)pendingAction={action,fields};
    return;
  }
  busy=true;
  try{
    const base=window.ARENA_SERVER || (location.protocol==='file:'?'http://127.0.0.1:8732':'');
    const res=await fetch(base+'/api/arena/'+action,{method:'POST',body:JSON.stringify({...session,...fields}),signal:AbortSignal.timeout(10000)});
    if(res.status===410){session=null;state=null;sessionStorage.removeItem('arena-session');home();}
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Game server unavailable. Open Start DECA Arena.cmd or connect the hosted server.');
    const data=await res.json();
    if(!res.ok)throw Error(data.error);
    if(action==='create'||action==='join'){
      session={code:data.code,token:data.token};
      sessionStorage.setItem('arena-session',JSON.stringify(session));
    }
    if(action==='answer' && data.phase==='playing' && data.lastAnswer?.pos===fields.pos && state.question){
      clearTimeout(revealTimer);
      reveal={...data.lastAnswer, question:state.question};
      revealTimer=setTimeout(()=>{reveal=null;if(state?.phase==='playing'){render();clock();}},reveal.correct===reveal.selected?1150:2400);
    }
    if(data.phase!=='playing'){clearTimeout(revealTimer);reveal=null;}
    if(action==='style'){
      localStorage.setItem('arena-look',fields.look);
      localStorage.setItem('arena-icon',fields.color);
      screen.querySelector('dialog')?.close();
    }
    state=data; deadline=Date.now()+data.remaining*1000;
    message.textContent='';
    updateStanding();
    const key=JSON.stringify({...data,remaining:0,rank:0});
    if(key!==lastView){lastView=key;render();}
    clock();
  }catch(err){if(action==='answer'&&!reveal&&state?.phase==='playing')render();message.textContent=err instanceof TypeError?'Could not reach the game server. Check your connection and try again.':err.message;}
  finally{
    busy=false;
    const next=pendingAction;pendingAction=null;
    if(next && session)request(next.action,next.fields);
  }
}
function renderRoom(s){
  let room=screen.querySelector('.room');
  if(!room){
    screen.innerHTML=`<section class="room">
      <div class="invite-strip">
        <div class="room-qr"></div>
        <div class="room-address"><small>Join at</small><strong>${escapeHTML(location.host)}</strong>
        ${button('invite','Copy invite link','share-link')}</div>
        <button data-action="copy" class="room-number" aria-label="Copy game code ${s.code}"><small>Game code</small><span class="code">${s.code}</span></button>
      </div>
      <div class="room-bar"><div class="room-count" aria-live="polite"></div>
      <h1>Lobby</h1>
      ${s.host?button('start','Start game →','launch'): '<span class="waiting">Waiting for host</span>'}</div>
      <div class="room-grid"></div>
      <div class="room-tools">${button('edit-avatar','Edit avatar','edit-look')}<span>${s.minutes} min</span></div>
      <dialog class="panel room-editor"></dialog>
    </section>`;
    room=screen.querySelector('.room');
    const link=new URL(location.href);
    link.searchParams.set('join',s.code);
    const qr=qrcode(0,'M');
    qr.addData(link.href);
    qr.make();
    room.querySelector('.room-qr').innerHTML=qr.createImgTag(5,20,'Scan to join');
  }
  const grid=room.querySelector('.room-grid');
  room.querySelector('.room-count').textContent=s.players.length+(s.players.length===1?' player':' players');
  s.players.forEach((name,i)=>{
    let tile=grid.children[i];
    if(!tile){
      tile=document.createElement('div');
      tile.className='player-tile'+(i===s.me?' mine':'');
      tile.innerHTML=`<div class="player-icon"></div><strong>${escapeHTML(name)}</strong>${i===s.me?'<small>You</small>':''}`;
      grid.append(tile);
    }
    const key=s.colors[i]+s.looks[i];
    if(tile.dataset.look!==key){
      tile.querySelector('.player-icon').innerHTML=avatar(s.colors[i],s.looks[i]);
      tile.dataset.look=key;
    }
  });
}
function render(){
  const s=state;
  if(s.phase==='lobby'){
    renderRoom(s);
  }else if(s.phase==='playing'){
    const q=reveal?.question??s.question;
    const right=reveal && reveal.selected===reveal.correct;
    function answerChoice(choice,i){
      const correct=reveal?.correct===i, wrong=reveal?.selected===i && !correct;
      const mark=correct?'✓ Correct':wrong?'✕ Your choice':'';
      return `<button data-choice="${i}" class="${correct?'correct-choice':wrong?'wrong-choice':''}" ${reveal?'disabled':''}><b>${String.fromCharCode(65+i)}</b><span>${escapeHTML(choice)}</span>${mark?`<em>${mark}</em>`:''}</button>`;
    }
    screen.innerHTML='<section class="panel question-panel'+(right?' correct-panel':'')+'"><div class="status"><span>Time left</span><strong id="clock"></strong></div>'+
      (reveal && s.feedback?'<p role="status" class="feedback">'+escapeHTML(s.feedback)+'</p>':'')+
      (q?'<small>QUESTION '+((reveal?.pos??s.pos)+1)+' · '+escapeHTML(q.area)+'</small>'+(q.scenario?'<p>'+escapeHTML(q.scenario)+'</p>':'')+'<h2>'+escapeHTML(q.stem)+'</h2><div class="answers">'+q.choices.map(answerChoice).join('')+'</div>':'<h2>All questions answered</h2><p>Rankings appear when time runs out.</p>')+'</section>';
  }else{
    let rank=0;
    const rows=s.standings??s.leaders.map(([name,points],i)=>{
      if(!i||points!==s.leaders[i-1][1])rank=i+1;
      return {rank,name,points};
    });
    screen.innerHTML=leaderboard(rows);
  }
}
function clock(){
  const el=document.querySelector('#clock');
  if(!el)return;
  const sec=Math.max(0,Math.ceil((deadline-Date.now())/1000));
  el.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  if(!sec)request('state');
}
screen.addEventListener('change',e=>{
  if(e.target.name==='duration'){
    const custom=document.querySelector('#custom');custom.hidden=e.target.value!=='custom';custom.querySelector('input').disabled=custom.hidden;
  }
});
screen.addEventListener('submit',e=>{
  e.preventDefault();
  const fields=Object.fromEntries(new FormData(e.target));
  fields.minutes=Number(fields.duration==='custom'?fields.minutes:fields.duration);
  request(e.target.dataset.mode,fields);
});
screen.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.option){
    const studio=b.closest('.avatar-studio');
    const field=studio.querySelector('[name=look]');
    const selected=parts(field.value);
    selected[Number(b.dataset.part)]=b.dataset.option;
    field.value=selected.join('-');
    b.parentElement.querySelectorAll('button').forEach(option=>option.setAttribute('aria-pressed',option===b));
    previewColor(studio.querySelector('[name=color]').value,{animate:true,fromShade:true});
    return;
  }
  if(b.dataset.color){previewColor(b.dataset.color,{animate:true});return;}
  if(b.dataset.shade){previewColor(b.dataset.shade,{fromShade:true,animate:true});return;}
  if(b.hasAttribute('data-shuffle')){
    const color='#'+Math.floor(Math.random()*0x1000000).toString(16).padStart(6,'0');
    previewColor(color,{animate:true});return;
  }
  const a=b.dataset.action;
  if(b.dataset.choice!==undefined){if(reveal||b.disabled)return;screen.querySelectorAll('[data-choice]').forEach(el=>el.disabled=true);await request('answer',{pos:state.pos,choice:Number(b.dataset.choice)});if(!busy&&!reveal&&state?.phase==='playing')render();return;}
  if(a==='copy'||a==='invite'){
    const url=new URL(location.href);url.searchParams.set('join',state.code);
    const value=a==='copy'?state.code:url.href;
    try{await navigator.clipboard.writeText(value);message.textContent='Copied.';}catch{window.prompt('Copy to share',value);}return;
  }
  if(a==='edit-avatar'){
    const editor=screen.querySelector('dialog');
    editor.innerHTML='<form data-mode="style">'+iconPicker(state.colors[state.me],state.looks[state.me])+'<button class="primary">Save avatar</button><button type="button" data-action="cancel-edit">Cancel</button></form>';
    editor.showModal();
    return;
  }
  if(a==='cancel-edit'){b.closest('dialog').close();return;}
  if(a==='start'){await request('start');return;}
  if(a==='done'){sessionStorage.removeItem('arena-session');session=null;state=null;history.replaceState(null,'',location.pathname);}
  if(a==='home'||a==='done'){message.textContent='';home();}
  if(a==='join'||a==='create'){message.textContent='';form(a);}
});
if(session&&(!invite||invite===session.code)){request('state');}
else{session=null;if(invite)form('join');else home();}
setInterval(()=>{if(session&&state?.phase!=='finished')request('state');},1500);
setInterval(clock,250);
