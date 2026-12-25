'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('canonical city spatial registry is identical in both packages; only Central source is playable', ()=>{
  const root = path.resolve(__dirname, '..');
  const canonical = fs.readFileSync(path.join(root,'src/core/city-layout.json'));
  const copy = fs.readFileSync(path.join(root,'editions/godot-3d/city-layout.json'));
  assert.deepEqual(copy,canonical);
  const r=JSON.parse(canonical);
  assert.equal(r.version,1);
  assert.equal(r.id,'liminal-infinite-city');
  assert.equal(r.defaultSeed,42);
  assert.equal(r.districts.length,12);
  assert.equal(new Set(r.districts.map(d=>d.id)).size,12);
  assert.deepEqual(r.districts.filter(d=>d.status==='playable-source').map(d=>d.id),['central']);
  assert.equal(r.districts.filter(d=>d.status==='planned').length,11);
  assert.deepEqual(r.buildings.map(b=>b.id),['central.archive','central.core','central.crew','central.update']);
  assert.deepEqual(r.buildings.map(b=>b.service),['archive','core','crew','update']);
  assert.equal(new Set(r.buildings.map(b=>b.x+':'+b.z)).size,4);
  assert.ok(r.buildings.every(b=>b.district==='central'&&[-6,6].includes(b.x)&&[60,72].includes(b.z)));
  const presets=fs.readFileSync(path.join(root,'editions/godot-3d/export_presets.cfg'),'utf8');
  const include=[...presets.matchAll(/^include_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  const exact=['city-layout.json','city_assets/manifest.json',...['CITY_OfficeTower','CITY_HotelFacade','CITY_SubwayEntrance','CITY_StreetModule'].map(id=>'city_assets/'+id+'.glb.raw')].sort();
  assert.equal(include.length,3);
  for(const names of include) assert.deepEqual(names.sort(),exact);
  const excluded=[...presets.matchAll(/^exclude_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  assert.equal(excluded.length,3);
  for(const names of excluded) for(const prefix of ['smoke_city','smoke_city_navigation','smoke_city_assets','smoke_city_census','smoke_city_overview','smoke_city_atmosphere']){
    assert.ok(names.includes(prefix+'.gd'));
    assert.ok(names.includes(prefix+'.gd.uid'));
  }
});
