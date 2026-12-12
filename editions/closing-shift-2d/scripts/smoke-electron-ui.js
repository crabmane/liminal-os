const { _electron } = require('playwright');
const fs=require('fs'),path=require('path'),os=require('os');
// Drives the real Electron window: walking, Export patch (Save As stubbed in main), receipt reopen.
// Linux: xvfb-run -a node scripts/smoke-electron-ui.js  (needs playwright on NODE_PATH and npm ci done)
// It does not open the native OS Save As dialog; check that by hand on Windows.
const APP=path.resolve(__dirname,'..');
const SHOTS=process.env.SMOKE_SHOTS||os.tmpdir();
const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs2d-')), out=fs.mkdtempSync(path.join(os.tmpdir(),'cs2d-out-'));
const launch=()=>_electron.launch({executablePath:APP+'/node_modules/electron/dist/'+(process.platform==='win32'?'electron.exe':'electron'),args:['--no-sandbox',APP],cwd:APP,env:{...process.env,LIMINAL_2D_PROFILE:prof}});
const log=(k,v)=>console.log('RESULT',k,JSON.stringify(v));
const click=async(p,name)=>{await p.getByRole('button',{name,exact:true}).first().click({timeout:8000});await p.waitForTimeout(400);};
const walker=async p=>p.evaluate(()=>{const r=document.getElementById('walker')?.getBoundingClientRect();return r&&[Math.round(r.x),Math.round(r.y)];});
const heading=async p=>p.evaluate(()=>[...document.querySelectorAll('h1,h2')].map(h=>h.textContent).join(' | '));
(async()=>{
  let app=await launch(); let p=await app.firstWindow(); await p.waitForTimeout(1500);
  p.on('pageerror',e=>log('pageerror',e.message));
  await p.screenshot({path:path.join(SHOTS,'cs2d-1-start.png')});
  // --- manual walking (synthetic key events through the real window)
  await p.mouse.click(5,5); // focus window body
  const w0=await walker(p);
  await p.keyboard.press('w'); const w1=await walker(p);
  await p.keyboard.press('ArrowLeft'); const w2=await walker(p);
  log('walk',{start:w0,afterW:w1,afterLeft:w2,moved:JSON.stringify(w0)!==JSON.stringify(w1)&&JSON.stringify(w1)!==JSON.stringify(w2)});
  // try reaching storefront [3,4] from atrium [5,8]: path attempts
  for(const k of ['w','w','w','a','a','w','w','a','a','w'])await p.keyboard.press(k);
  await p.keyboard.press('e'); await p.waitForTimeout(400);
  log('walkThenE',{heading:await heading(p),walker:await walker(p)});
  await p.screenshot({path:path.join(SHOTS,'cs2d-2-walked.png')});
  // --- main flow via directory
  await click(p,'02 Storefront'); await p.waitForTimeout(2500);
  await click(p,'Claim sample'); await click(p,'03 Arcade QA'); await p.waitForTimeout(2500); await click(p,'Approve and run local check');
  await p.waitForTimeout(1500);
  log('afterRun',await heading(p));
  // --- Save As: stub native dialog in main process
  const target=path.join(out,'x.patch');
  await app.evaluate(({dialog},t)=>{globalThis.__calls=[];dialog.showSaveDialog=async(w,o)=>{globalThis.__calls.push(o);return {canceled:false,filePath:t};};},target);
  await click(p,'Export patch…'); await p.waitForTimeout(500);
  const status1=await p.evaluate(()=>document.body.innerText.match(/Patch exported\.|Choose a new name[^\n]*|Export cancelled\./g));
  log('export1',{status:status1,exists:fs.existsSync(target),bytes:fs.existsSync(target)&&fs.statSync(target).size,opts:await app.evaluate(()=>globalThis.__calls)});
  const before=fs.readFileSync(target,'utf8');
  await click(p,'Export patch…'); await p.waitForTimeout(500);
  log('export2-same-name',{status:await p.evaluate(()=>document.body.innerText.match(/Patch exported\.|Choose a new name[^\n]*|Export cancelled\./g)),unchanged:fs.readFileSync(target,'utf8')===before});
  await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>({canceled:true});});
  await click(p,'Export patch…'); await p.waitForTimeout(500);
  log('export3-cancel',await p.evaluate(()=>document.body.innerText.match(/Patch exported\.|Choose a new name[^\n]*|Export cancelled\./g)));
  const receiptText=await p.evaluate(()=>document.querySelector('main,body').innerText);
  await app.close();
  // --- reopen
  app=await launch(); p=await app.firstWindow(); await p.waitForTimeout(1500);
  await click(p,'04 Customer Service'); await p.waitForTimeout(2500);
  await click(p,'Open latest receipt'); await p.waitForTimeout(800);
  const reopened=await p.evaluate(()=>document.querySelector('main,body').innerText);
  log('reopen',{heading:await heading(p),hasPatch:/Export patch/.test(reopened),sameReceiptId:(receiptText.match(/#\d+/)||[])[0]===(reopened.match(/#\d+/)||[])[0],id:(reopened.match(/#\d+/)||[])[0]});
  await p.screenshot({path:path.join(SHOTS,'cs2d-3-reopened.png')});
  await app.close();
  console.log('PROFILE',prof,'OUT',out);
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
