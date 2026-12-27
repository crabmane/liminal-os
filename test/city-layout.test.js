'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('canonical city spatial registry is identical in both packages; only Central and bounded Memory/Technology/Agent/Research/Enterprise/Retail/Curtain/Transit/Broadcast source spaces are playable', ()=>{
  const root = path.resolve(__dirname, '..');
  const canonical = fs.readFileSync(path.join(root,'src/core/city-layout.json'));
  const copy = fs.readFileSync(path.join(root,'editions/godot-3d/city-layout.json'));
  assert.deepEqual(copy,canonical);
  assert.deepEqual(fs.readFileSync(path.join(root,'editions/godot/data/city-layout.json')),canonical);
  const two=fs.readFileSync(path.join(root,'editions/godot/export_presets.cfg'),'utf8');
  const twoIncludes=[...two.matchAll(/^include_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  assert.equal(twoIncludes.length,4);
  for(const names of twoIncludes) assert.deepEqual(names.sort(),['data/*.json','data/radio/skylight-at-887.wav.raw'].sort());
  const omitted=[...two.matchAll(/^exclude_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  assert.equal(omitted.length,4);
  for(const names of omitted) {
    assert.ok(names.includes('addons/sealed_export/*'),'editor build hook is excluded from runtime resource packs');
    for(const suffix of ['.gd','.gd.uid','.py']) assert.ok(names.includes('tests/city_directory_smoke'+suffix));
    for(const path of ['tests/dream_radio.gd','tests/dream_radio.gd.uid','tests/dream_radio_invalid_smoke.py']) assert.ok(names.includes(path));
  }
  const hash=require('node:crypto').createHash('sha256').update(canonical).digest('hex');
  assert.ok(fs.readFileSync(path.join(root,'editions/godot/src/city_directory.gd'),'utf8').includes('const DIGEST := "'+hash+'"'));
  assert.ok(fs.readFileSync(path.join(root,'editions/godot-3d/city.gd'),'utf8').includes('const REGISTRY_SHA256 := "'+hash+'"'));
  const r=JSON.parse(canonical);
  assert.equal(r.version,10);
  assert.equal(r.id,'liminal-infinite-city');
  assert.equal(r.defaultSeed,42);
  assert.equal(r.districts.length,12);
  assert.equal(new Set(r.districts.map(d=>d.id)).size,12);
  assert.deepEqual(r.districts.filter(d=>d.status==='playable-source').map(d=>d.id),['central','enterprise','agent','research','memory','technology','commercial','entertainment','transit','forgotten']);
  assert.equal(r.districts.filter(d=>d.status==='planned').length,2);
  assert.deepEqual(r.buildings.map(b=>b.id),['central.archive','central.core','central.crew','central.update','memory.notebook','technology.core','agent.crew','research.evidence','enterprise.operations','commercial.assets','forgotten.reflection','transit.station','entertainment.broadcast']);
  assert.deepEqual(r.buildings.map(b=>b.service),['archive','core','crew','update','notebook','core-observer','crew-workplace','evidence-review','operations-report','asset-catalogue','reflection-journal','visitor-transfer','broadcast-status']);
  assert.equal(new Set(r.buildings.map(b=>b.x+':'+b.z)).size,13);
  assert.ok(r.buildings.slice(0,4).every(b=>b.district==='central'&&[-6,6].includes(b.x)&&[60,72].includes(b.z)));
  assert.deepEqual(r.buildings[4],{id:'memory.notebook',district:'memory',name:'Memory annex notebook',service:'notebook',x:34,z:118});
  assert.deepEqual(r.buildings[5],{id:'technology.core',district:'technology',name:'Technology CORE observer',service:'core-observer',x:-34,z:118});
  assert.deepEqual(r.buildings[6],{id:'agent.crew',district:'agent',name:'Agent crew workplace',service:'crew-workplace',x:-4,z:152});
  assert.deepEqual(r.buildings[7],{id:'research.evidence',district:'research',name:'Research evidence desk',service:'evidence-review',x:10,z:152});
  assert.deepEqual(r.buildings[8],{id:'enterprise.operations',district:'enterprise',name:'Enterprise operations report',service:'operations-report',x:40,z:150});
  assert.deepEqual(r.buildings[9],{id:'commercial.assets',district:'commercial',name:'Retail bundled asset catalogue',service:'asset-catalogue',x:36,z:22});
  assert.deepEqual(r.buildings[10],{id:'forgotten.reflection',district:'forgotten',name:'Curtain reflection desk',service:'reflection-journal',x:-36,z:22});
  assert.deepEqual(r.buildings[11],{id:'transit.station',district:'transit',name:'Transit transfer desk',service:'visitor-transfer',x:24,z:97});
  assert.deepEqual(r.buildings[12],{id:'entertainment.broadcast',district:'entertainment',name:'Broadcast local status desk',service:'broadcast-status',x:28,z:70});
  const presets=fs.readFileSync(path.join(root,'editions/godot-3d/export_presets.cfg'),'utf8');
  const include=[...presets.matchAll(/^include_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  const exact=['city-layout.json','city_assets/manifest.json','broadcast_assets/manifest.json','broadcast_assets/BROADCAST_CRT.glb.raw','curtain_assets/manifest.json','curtain_assets/CURTAIN_DRAPE.glb.raw','seating_assets/manifest.json','seating_assets/CURTAIN_BANQUETTE.glb.raw','retail_fascia_assets/manifest.json','retail_fascia_assets/RETAIL_FASCIA.glb.raw','calculator_assets/manifest.json','calculator_assets/ATRIUM_CALCULATOR.glb.raw','archive_catalogue_assets/MEMORY_CATALOGUE.glb.raw','archive_catalogue_assets/manifest.json','data/radio/skylight-at-887.wav.raw','radio_assets/LOUNGE_RADIO.glb.raw','radio_assets/manifest.json','surface_maps/atrium_terrazzo_512_albedo.png.raw','surface_maps/atrium_terrazzo_512_normal.png.raw','surface_maps/atrium_terrazzo_512_roughness.png.raw','surface_maps/manifest.json',...['CITY_OfficeTower','CITY_HotelFacade','CITY_SubwayEntrance','CITY_StreetModule'].map(id=>'city_assets/'+id+'.glb.raw')].sort();
  assert.equal(include.length,3);
  for(const names of include) assert.deepEqual(names.sort(),exact);
  const excluded=[...presets.matchAll(/^exclude_filter="([^"]+)"$/gm)].map(m=>m[1].split(','));
  assert.equal(excluded.length,3);
  for(const names of excluded) for(const prefix of ['smoke_blender_receipt','smoke_city','smoke_city_navigation','smoke_city_assets','smoke_city_census','smoke_city_overview','smoke_city_atmosphere','smoke_city_memory','smoke_research_panel','smoke_operations_panel','smoke_broadcast_panel','smoke_retail_expedition','smoke_retail_scenario','smoke_broadcast_assets','smoke_curtain_assets','smoke_seating_assets','smoke_retail_share','smoke_retail_fascia','smoke_curtain_dream','smoke_room_ambience','smoke_notebook_recovery','smoke_calculator','smoke_time_tracker_history','smoke_calculator_asset','smoke_device_resources','smoke_archive_catalogue_asset','smoke_dream_radio','smoke_lounge_radio']){
    assert.ok(names.includes(prefix+'.gd'));
    assert.ok(names.includes(prefix+'.gd.uid'));
  }
});
