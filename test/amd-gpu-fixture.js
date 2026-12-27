'use strict';
// Actual disposable directories/symlinks/file descriptors; only filesystem
// magic is synthesized. No call to host /sys or GPU hardware in a test.
const fs=require('node:fs');
const path=require('node:path');
const {tempDir}=require('./tempdir');
const {SYSFS_MAGIC}=require('../src/core/amd-gpu-busy');
function fixture(){
  const root=tempDir('liminal-amdgpu-fixture-'),sys=path.join(root,'sys');
  fs.mkdirSync(path.join(sys,'class/drm'),{recursive:true});
  fs.mkdirSync(path.join(sys,'bus/pci/drivers/amdgpu'),{recursive:true});
  fs.mkdirSync(path.join(sys,'bus/pci/drivers/i915'),{recursive:true});
  fs.mkdirSync(path.join(sys,'devices'),{recursive:true});
  const translate=p=>{
    if(p!=='/sys'&&!p.startsWith('/sys/'))throw Error('Test adapter refuses path outside fixed /sys namespace');
    return path.join(sys,p.slice(4));
  };
  const virtual=p=>p===sys?'/sys':p.startsWith(sys+path.sep)?'/sys/'+path.relative(sys,p).split(path.sep).join('/'):p;
  const symlink=(from,to)=>fs.symlinkSync(path.relative(path.dirname(from),to),from);
  const probes=[],reads=[],opens=[],closes=[],dirs=[];
  const overrides={};
  const io={
    async lstat(p,o){probes.push(['lstat',p]);if(overrides.lstat)await overrides.lstat(p);return fs.promises.lstat(translate(p),o);},
    async realpath(p){probes.push(['realpath',p]);return virtual(await fs.promises.realpath(translate(p)));},
    async readlink(p){probes.push(['readlink',p]);return fs.promises.readlink(translate(p));},
    async statfs(p){probes.push(['statfs',p]);await fs.promises.statfs(translate(p));return {type:overrides.magic??SYSFS_MAGIC};},
    async opendir(p,o){
      probes.push(['opendir',p]);const d=await fs.promises.opendir(translate(p),o);
      dirs.push(p);
      return {read:()=>d.read(),close:()=>d.close()};
    },
    async open(p,flags){
      opens.push(p);if(overrides.beforeOpen)await overrides.beforeOpen(p);
      const h=await fs.promises.open(translate(p),flags);
      return {
        stat:o=>h.stat(o),
        async read(buffer,offset,length,position){
          reads.push({path:p,length,position});
          if(overrides.beforeRead)await overrides.beforeRead(p,position);
          const r=await h.read(buffer,offset,length,position);
          if(overrides.afterRead)await overrides.afterRead(p,position);
          return r;
        },
        async close(){await h.close();closes.push(p);if(overrides.closeFailure)throw Error('synthetic uncertain cleanup');}
      };
    }
  };
  function card(n,body='40\n',{driver='amdgpu',devicePath=null}={}){
    const device=devicePath??path.join(sys,'devices','pci0000:00',`0000:00:${String(n).padStart(2,'0')}.0`);
    const realCard=path.join(device,'drm','card'+n);
    fs.mkdirSync(realCard,{recursive:true});
    const classCard=path.join(sys,'class/drm','card'+n);
    symlink(classCard,realCard);
    symlink(path.join(realCard,'device'),device);
    const driverLink=path.join(device,'driver');
    if(driver&&!fs.existsSync(driverLink))symlink(driverLink,path.join(sys,'bus/pci/drivers',driver));
    const attr=path.join(device,'gpu_busy_percent');
    if(body!==null&&!fs.existsSync(attr)){fs.writeFileSync(attr,body);fs.chmodSync(attr,0o444);}
    return {device,realCard,classCard,driverLink,attr,virtualAttr:virtual(attr)};
  }
  return {root,sys,io,card,probes,reads,opens,closes,dirs,overrides,translate,virtual,symlink};
}
module.exports={fixture};
