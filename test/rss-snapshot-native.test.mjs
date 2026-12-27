import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('..',import.meta.url));
test('actual pinned Electron Chromium RSS parser and mounted offline publication comparison', {skip:process.env.LIMINAL_RSS_NATIVE!=='1'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-rss-native-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const electron=process.env.LIMINAL_RSS_ELECTRON||path.join(root,'node_modules/electron/dist/electron');
 const result=spawnSync(electron,['--no-sandbox','--headless','--ozone-platform=headless','--disable-gpu',path.join(root,'test/rss-snapshot-native-runner.cjs'),dir],{env:{...process.env,HOME:dir,XDG_CONFIG_HOME:dir,XDG_CACHE_HOME:dir,XDG_DATA_HOME:dir},encoding:'utf8',timeout:45000});
 assert.equal(result.status,0,result.error?.message+'\n'+result.stdout+'\n'+result.stderr);
 assert.match(result.stdout,/RSS_NATIVE_OK .*"externalRequests":0.*"actualMounted":true/);
});
