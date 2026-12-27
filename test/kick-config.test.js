'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {readConfig,parseConfig,SCHEMA,MAX}=require('../src/desktop/kick-config');
const ID='01JXXXXXXXXXXXXXXXXXXXXXXX',APP='01JAAAAAAAAAAAAAAAAAAAAAAA',SECRET='fixture-local-secret-123456789';
const config={schema:SCHEMA,client_id:ID,app_id:APP,client_secret:SECRET};
const bytes=v=>Buffer.from(JSON.stringify(v));
const refused=e=>e.message==='The selected Kick registered app configuration was refused.';
test('exact bounded owner-created registered app schema, no provider export assumption, URLs, user tokens or duplicate keys',()=>{
 assert.deepEqual(parseConfig(bytes(config)),{clientId:ID,appId:APP,clientSecret:SECRET});
 for(const v of [{...config,endpoint:'https://evil.invalid'},{...config,access_token:'fixture-bearer'},{...config,client_secret:ID},{...config,app_id:'prefix'+SECRET},
   {...config,client_secret:'short'},{...config,schema:'unknown'},[config],{installed:config},null]){
   assert.throws(()=>parseConfig(bytes(v)),refused);
 }
 for(const b of [Buffer.from([0xff]),Buffer.from('\ufeff'+JSON.stringify(config)),Buffer.alloc(MAX+1),
   Buffer.from(JSON.stringify(config).replace('"app_id":','"app_\\u0069d":"first","app_id":'))])assert.throws(()=>parseConfig(b),refused);
});
test('actual local bounded regular file only: no symlink, ancestor symlink, hardlink, directory, oversize, noncanonical path',t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'kick-registered-config-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const selected=path.join(root,'selected.json');fs.writeFileSync(selected,bytes(config),{mode:0o600});
 const before=fs.readFileSync(selected);assert.deepEqual(readConfig(selected),{clientId:ID,appId:APP,clientSecret:SECRET});assert.deepEqual(fs.readFileSync(selected),before);
 const oversized=path.join(root,'oversized.json');fs.writeFileSync(oversized,Buffer.alloc(MAX+1));
 const dir=path.join(root,'dir.json');fs.mkdirSync(dir);
 const extension=path.join(root,'selected.txt');fs.writeFileSync(extension,before);
 for(const f of [oversized,dir,extension,'selected.json',root+path.sep+'.'+path.sep+'selected.json',selected+'\0x','https://evil.invalid/file.json'])assert.throws(()=>readConfig(f),refused);
 if(process.platform!=='win32'){
   const alias=path.join(root,'alias.json');fs.symlinkSync(selected,alias);assert.throws(()=>readConfig(alias),refused);
   const sub=path.join(root,'sub');fs.mkdirSync(sub);const nested=path.join(sub,'app.json');fs.writeFileSync(nested,before);
   const linked=path.join(root,'link');fs.symlinkSync(sub,linked);assert.throws(()=>readConfig(path.join(linked,'app.json')),refused);
   const hard=path.join(root,'hard.json');fs.linkSync(selected,hard);assert.throws(()=>readConfig(hard),refused);assert.throws(()=>readConfig(selected),refused);
 }
});
