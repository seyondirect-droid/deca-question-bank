/* Run with Playwright available and BROWSER_EXE pointing to a Chromium executable. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {mkdtempSync,mkdirSync}=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
mkdirSync(path.join(root,'.qa'),{recursive:true});
const dir=mkdtempSync(path.join(root,'.qa','browser-'));
const base='http://127.0.0.1:18731';
const server=spawn(process.env.PYTHON_EXE||'python',['-u','app.py','--port','18731','--profile',path.join(dir,'test.sqlite3')],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
async function run(){
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('Test server exited '+code)));});
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    const p=await browser.newPage({viewport:{width:1360,height:900}}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const act=(s)=>p.locator('[data-act="'+s+'"]').first(),click=s=>act(s).click(),field=s=>p.locator('[data-field="'+s+'"]').first();
    const state=()=>p.evaluate(async()=>JSON.parse(JSON.stringify((await import('/store.js')).ctx.s)));
    await p.goto(base);await p.getByRole('heading',{name:'Question Bank',exact:true}).waitFor();
    await p.screenshot({path:path.join(dir,'desktop.png'),fullPage:true});
    assert.equal(await p.locator('.area-row').count(),20);assert(await act('begin').isDisabled());
    assert.match(await p.locator('.pagehead').innerText(),/1,576 questions/);
    assert.match(await p.locator('.catalog-counts').innerText(),/1,400 exam questions \+ 176 originals · 1,531 unique/);
    const perExam=await p.evaluate(async()=>{
      const {ctx}=await import('/store.js'),{allocate,validateSets}=await import('/engine.js');
      const rows=[];
      for(const source of new Set(ctx.bank.questions.filter(q=>q.sourceType==='imported').map(q=>q.source))){
        const subset=ctx.bank.questions.filter(q=>q.source===source);
        const config={...ctx.s.draft,source,difficulty:'custom',selected:[...new Set(subset.map(q=>q.area))],matrix:{}};
        for(const q of subset){const counts=config.matrix[q.area]??={};counts[q.difficulty]=(counts[q.difficulty]||0)+1;}
        const ids=allocate(ctx.bank.questions,config,ctx.s);
        validateSets(ctx.bank.questions,[{ids,config}],ctx.s);
        rows.push([source,ids.map(id=>ctx.byId[id].number).sort((a,b)=>a-b)]);
      }
      return rows;
    });
    assert.equal(perExam.length,14);
    for(const [name,numbers] of perExam)assert.deepEqual(numbers,Array.from({length:100},(_,i)=>i+1),name);
    await click('weak');assert((await state()).draft.selected.length);
    await click('selectall');await click('selectall');
    await p.locator('#query').fill('marketing-information');assert.equal(await p.locator('.area-row').count(),1);
    await p.locator('.area-row input').check();await p.locator('#query').fill('zzzznonexistent');assert(await p.getByText('No matching topics.').count());await p.locator('#query').fill('');
    await p.locator('[data-act=difficulty][data-level=custom]').click();
    assert.equal(await p.locator('.matrixrow:not(.head)').count(),1);
    assert.match(await p.locator('.matrixrow:not(.head)').innerText(),/Marketing-Information Management/);
    assert.equal(await p.locator('[data-act=expand], [data-field=granularity], .child').count(),0);
    await p.locator('[data-act=plus]:enabled').first().click();await click('add');
    await click('edit');assert.equal((await state()).draft.difficulty,'custom');await click('add');await click('remove');
    await click('selectall');await click('filters');await field('source').selectOption('test-14.pdf');
    assert.equal(await field('source').locator('option').count(),17);
    await p.locator('[data-field=quantity]').fill('2');await p.locator('[data-field=quantity]').press('Tab');await click('add');
    assert.equal((await state()).sets[0].ids.length,2);
    await click('settings');await p.locator('[data-setting=randomChoices]').check();await click('begin');
    await p.locator('.question h2').waitFor();
    const original=await state(),i=original.active.items[0],cat=await (await p.request.get(base+'/api/catalog')).json(),q=cat.questions.find(q=>q.id===i.id);
    assert.equal(q.source,'test-14.pdf');assert.equal(q.sourceType,'imported');
    const wrong=i.order.find(v=>v!==q.answer);
    await p.locator('[data-act=choice][data-idx="'+wrong+'"]').click();
    await p.locator('[data-act=eliminate][data-idx="'+wrong+'"]').click();assert.equal((await state()).active.items[0].selected,null);
    await p.locator('[data-act=eliminate][data-idx="'+wrong+'"]').click();
    await p.keyboard.press('f');await click('bookmark');await click('highlighter');
    await p.locator('[data-passage=stem]').evaluate(el=>{const range=document.createRange();range.setStart(el.firstChild,0);range.setEnd(el.firstChild,3);getSelection().removeAllRanges();getSelection().addRange(range);el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
    await p.locator('mark').waitFor();await click('highlighter');
    await p.keyboard.press(String.fromCharCode(65+i.order.indexOf(wrong)));await click('check');assert(await p.locator('.feedback.bad').count());assert((await p.locator('.feedback').innerText()).includes(q.sourceRationale));
    await click('next');await click('prev');assert(await p.locator('mark').count());await click('navigator');await p.locator('[data-act=jump][data-n="1"]').click();
    await p.reload();await p.locator('.question').waitFor();const resumed=await state();assert.deepEqual(resumed.active.items.map(x=>x.order),original.active.items.map(x=>x.order));assert.equal(resumed.active.pos,1);assert.equal(resumed.attempts.length,1);assert(resumed.active.items[0].flagged);
    await click('exit');await click('resume');await click('prev');await p.screenshot({path:path.join(dir,'practice.png'),fullPage:true});await click('unmark');assert.equal(await p.locator('mark').count(),0);
    await click('next');await click('finish');assert.match(await p.locator('dialog').innerText(),/1 unanswered · 1 flagged/);await click('finish-confirm');
    await p.getByRole('heading',{name:'Drill Results'}).waitFor();assert.equal((await state()).attempts.length,1);
    await field('reviewFilter').selectOption('flagged');assert.equal(await p.locator('.review').count(),1);await p.locator('.review summary').first().click();await p.getByText('Explain every choice').first().click();
    await p.screenshot({path:path.join(dir,'results.png'),fullPage:true});
    await click('retry');await p.locator('.question').waitFor();assert.equal((await state()).active.items.length,1);await click('finish');await click('finish-confirm');
    if(await act('similar').isEnabled()){await click('similar');assert(!(await state()).active.items.some(x=>x.id===i.id));await click('navigator');await p.locator('dialog [data-act=finish]').click();await click('finish-confirm');}
    await click('another');await click('selectall');await field('quantity').fill('1');await field('quantity').press('Tab');await click('add');
    if(!await p.locator('[data-setting=feedback]').count())await click('settings');await p.locator('[data-setting=feedback]').selectOption('delayed');
    await click('begin');await click('choice');await click('check');assert.equal(await p.locator('.feedback').count(),0);
    await click('finish');await click('finish-confirm');assert((await state()).attempts.length===2);
    await click('bank');await p.setViewportSize({width:375,height:812});await p.screenshot({path:path.join(dir,'mobile.png'),fullPage:true});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await p.locator('.mobile-drill').click();assert(await p.locator('.side').isVisible());await p.locator('.mobile-summary').click();assert(!await p.locator('.side').isVisible());
    const {pathToFileURL}=require('node:url');
    await p.goto(pathToFileURL(path.join(root,'Open Question Bank.html')).href);await p.locator('.area-row').first().waitFor();assert.equal(await p.locator('.area-row').count(),20);assert.match(await p.locator('.pagehead').innerText(),/1,576 questions/);
    await click('selectall');await field('quantity').fill('1');await field('quantity').press('Tab');await click('add');
    await p.locator('.mobile-drill').click();await click('settings');await p.locator('[data-setting=timed]').check();await p.locator('[data-setting=minutes]').fill('1');await p.locator('[data-setting=minutes]').press('Tab');
    await p.clock.install();await click('begin');await p.locator('.question').waitFor();await click('flag');await p.reload();await p.locator('.question').waitFor();
    assert.match(await act('flag').innerText(),/Flagged/);await p.clock.fastForward(61000);await p.getByRole('heading',{name:'Drill Results'}).waitFor();
    await click('bank');await p.reload();await p.locator('.mobile-drill').waitFor();assert.equal(await act('lastresult').count(),1);
    const offlineProfile=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('deca.marketing.offline.v1')).state);
    const completeAssociation=async()=>{
      await click('association');await p.locator('.question').waitFor();
      const run=(await offlineProfile()).active;
      assert.equal(run.mode,'association');assert.equal(run.items.length,100);
      assert.equal(run.settings.randomQuestions,true);assert.equal(run.settings.feedback,'delayed');
      await click('navigator');await p.locator('dialog [data-act=finish]').click();await click('finish-confirm');
      await click('bank');await p.reload();await act('association').waitFor();
      return run.items.map(item=>item.id);
    };
    const first=await completeAssociation(),second=await completeAssociation();
    const firstGroups=new Set(first.map(id=>cat.questions.find(q=>q.id===id).group));
    assert(second.every(id=>!firstGroups.has(cat.questions.find(q=>q.id===id).group)));
    assert.deepEqual(errors,[]);console.log('Browser checks passed. Screenshots: '+dir);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
