import {localAudioTrimPanel,CLIP_NAME,inspectCanonicalWav} from './local-audio-trim.mjs';
// Dream Radio lives in the renderer. Only files picked in this session are held,
// and only the current track gets a blob URL. Closing settings leaves it playing.
export const GENRES = Object.freeze([
  'Commercial Vaporwave', 'Mallsoft', 'Weatherwave', 'Synthwave', 'Eccojams',
  'Broken Transmission', 'Slushwave', 'Frutiger Aero', 'Dreampunk', 'Bossa Nova',
]);

export function createRadio(refresh, makeAudio = url => new Audio(url), beforePlay = () => {}) {
  const queues = new Map(GENRES.map(name => [name, { files: [], at: 0 }]));
  let genre = GENRES[0], volume = 35, current = null, state = 'Ready', revision=0;
  let clipScope=Object.freeze({genre}),speechScope=Object.freeze({}),speechPending=null;
  const revokeSpeech=()=>{speechPending=null;speechScope=Object.freeze({});};
  const clipFiles=new Set(),invalidateClip=()=>{clipScope=Object.freeze({genre});};
  const notify=refresh;
  const queue = () => queues.get(genre);
  function release() {
    revision++;
    const old = current;
    current = null;
    state = 'Ready';
    if (!old) return;
    try {old.audio.pause();old.audio.removeAttribute('src');old.audio.load();}
    finally {URL.revokeObjectURL(old.url);}
  }
  function play() {
    revokeSpeech();
    if(current?.speech)release();
    const { files, at } = queue();
    if (!files.length) return;
    beforePlay();
    if (!current) {
      const url = URL.createObjectURL(files[at]);
      let audio;
      try { audio = makeAudio(url); } catch { URL.revokeObjectURL(url); state='Playback failed. Try another file'; notify(); return; }
      current = { url, audio };
      audio.volume = volume / 100;
      audio.onended = () => { if (current?.audio === audio && active()) next(true); };
      audio.onerror = () => fail(audio);
      audio.onplaying = () => {
        if (current?.audio === audio && active() && !audio.paused) { state = 'Playing'; notify(); }
        else if(current?.audio!==audio||!active())audio.pause();
      };
    }
    const { audio } = current;
    const token=++revision;
    state = 'Loading';
    notify();
    let pending;
    try { pending=audio.play(); } catch { fail(audio); return; }
    Promise.resolve(pending).then(()=>{if(current?.audio!==audio||!active())audio.pause();},()=>{
      if (token===revision && current?.audio === audio && state === 'Loading') fail(audio);
      else if(current?.audio!==audio||!active()) audio.pause();
    });
  }
  function fail(audio) {
    if (current?.audio !== audio) return;
    release();
    state = 'Playback failed. Try another file';
    notify();
  }
  function next(resume = active()) {
    revokeSpeech();
    const speech=!!current?.speech;
    if(speech){release();resume=false;}
    const q = queue();
    if (!q.files.length){if(speech)notify();return;}
    release();
    q.at = (q.at + 1) % q.files.length;
    if (resume) play();
    else notify();
  }
  const active = () => state === 'Playing' || state === 'Loading';
  let addingClips=false;
  function addClips(batch,scope){
    if(scope!==clipScope||addingClips)return false;
    addingClips=true;
    try{
      if(!Array.isArray(batch))return false;
      // Snapshot a bounded dense data-only list once. Browser code cannot
      // identify every Proxy; a trap may run but cannot enlarge this loop or
      // reenter the clip add. No ordinary length/index getter is invoked.
      const length=Object.getOwnPropertyDescriptor(batch,'length'),count=length?.value;
      if(!Number.isSafeInteger(count)||count<1||count>4||length.enumerable)return false;
      const keys=Reflect.ownKeys(batch);
      if(keys.length!==count+1||!keys.includes('length'))return false;
      const inputs=[];
      for(let i=0;i<count;i++){
        const key=String(i),d=Object.getOwnPropertyDescriptor(batch,key);
        if(!keys.includes(key)||!d||!d.enumerable||!('value' in d))return false;
        inputs.push(d.value);
      }
      if(scope!==clipScope)return false;
      const files=[];let bytes=0;
      for(const input of inputs){
        const info=inspectCanonicalWav(input);
        bytes+=info.bytes;
        if(bytes>16*1024*1024)return false;
        const file=new File([input],CLIP_NAME,{type:'audio/wav',lastModified:0});
        if(file.size!==info.bytes||file.type!=='audio/wav'||file.name!==CLIP_NAME||file.lastModified!==0)return false;
        files.push(file);
      }
      if(scope!==clipScope||clipFiles.size+files.length>16||
         [...clipFiles].reduce((n,f)=>n+f.size,0)+bytes>32*1024*1024)return false;
      // All files validated before touching the one existing queue. Consume
      // the exact station session once before any renderer notification.
      invalidateClip();
      for(const file of files)clipFiles.add(file);
      queue().files.push(...files);
      try{notify();}catch{} // A failed redraw cannot undo the actual add.
      return true;
    }catch{return false;}
    finally{addingClips=false;}
  }
  // A private one-shot preview uses this same audio owner and URL lifecycle,
  // never a genre queue. The old station index and volume are untouched.
  function playSpeech(buffer,permit){
    if(permit!==speechScope)return false;
    let info,blob;
    try{info=inspectCanonicalWav(buffer);if(info.channels!==1||info.sampleRate!==16000||info.frames>240000||!new Uint8Array(buffer,44).some(v=>v!==0))return false;blob=new Blob([buffer],{type:'audio/wav'});if(blob.size!==info.bytes)return false;}catch{return false;}
    if(permit!==speechScope)return false;
    // Consume the old permit but keep its in-progress ownership explicitly.
    // A cancellation at release/beforePlay/createURL/makeAudio/notify can
    // revoke exactly this reservation without invalidating a newer permit.
    revokeSpeech();const pending={permit};speechPending=pending;
    const valid=()=>speechPending===pending;
    let url,audio,installed=false;
    try{
      release();if(!valid())return false;
      beforePlay();if(!valid())return false;
      url=URL.createObjectURL(blob);if(!valid())return false;
      audio=makeAudio(url);if(!valid())return false;
      current={url,audio,speech:permit};installed=true;audio.volume=volume/100;
      const owns=()=>valid()&&current?.audio===audio;
      if(!owns())return false;
      audio.onended=()=>{if(current?.audio===audio){release();notify();}};
      audio.onerror=()=>fail(audio);
      audio.onplaying=()=>{if(current?.audio===audio&&active()&&!audio.paused){state='Playing';notify();}else if(current?.audio!==audio||!active())audio.pause();};
      if(!owns())return false;
      const token=++revision;state='Loading';notify();
      if(!owns()||!active())return false;
      const started=audio.play();
      Promise.resolve(started).then(()=>{if(current?.audio!==audio||!active())audio.pause();},()=>{if(token===revision&&current?.audio===audio)fail(audio);else audio.pause();});
      return owns();
    }catch{
      if(current?.audio===audio&&audio){try{release();}catch{}}
      // A superseding reservation or normal playback owns its own state.
      if(valid()&&!current){state='Playback failed. Try another file';try{notify();}catch{}}
      return false;
    }finally{
      if(valid())speechPending=null;
      // Before installation this call alone owns its temporary resources.
      // After installation the shared release path owns them, including
      // reentrant clear/supersession; never revoke a replacement player's URL.
      if(!installed&&url){try{if(audio){audio.pause();audio.removeAttribute('src');audio.load();}}catch{}finally{URL.revokeObjectURL(url);}}
    }
  }
  function clearSpeech(permit){
    if(permit===speechScope)speechScope=Object.freeze({});
    if(speechPending?.permit===permit)speechPending=null;
    if(current?.speech===permit&&permit){release();notify();}
  }
  return {
    stop(){invalidateClip();revokeSpeech();release();notify();},
    speechScope:()=>speechScope,
    playSpeech,
    clearSpeech,

    clipScope:()=>clipScope,
    addClip:(bytes,scope)=>addClips([bytes],scope),
    addClips,
    snapshot() {
      const { files, at } = queue();
      return { genre, volume, state, active: active(), count: files.length, at, name: current?.speech?'Local speech preview':files[at]?.name, ...(current?.speech?{speech:true}:{}) };
    },
    tune(name) {
      if (!queues.has(name) || name === genre) return;
      release();
      genre = name;invalidateClip();revokeSpeech();
      notify();
    },
    add(files) {
      for (const file of files) {
        if (file instanceof File && file.size && file.type.startsWith('audio/')) queue().files.push(file);
      }
      notify();
    },
    toggle() {
      if(current?.speech){release();revokeSpeech();notify();return;}
      revokeSpeech();
      if (!active()) return play();
      revision++;
      state = 'Paused';
      current.audio.pause();
      notify();
    },
    next: () => next(),
    setVolume(value) {
      if (!Number.isFinite(value) || value < 0 || value > 100) return;
      volume = value;
      if (current) current.audio.volume = value / 100;
      notify();
    },
    clear() {
      invalidateClip();revokeSpeech();release();
      for(const file of queue().files)clipFiles.delete(file);
      queues.set(genre, { files: [], at: 0 });
      notify();
    },
  };
}

// Settings may build a candidate panel then discard it to preserve focus.
// Keep the mounted view and the newest candidate in sync.
const views = new Map();
const redrawRadioViews=()=>{for(const [panel,draw] of views){if(panel.isConnected)draw();else views.delete(panel);}};
const standaloneRadio=createRadio(redrawRadioViews);
export {redrawRadioViews};

export function radioPanel({ node, button, row, text, localRadio=standaloneRadio, isCurrent=()=>true,trimCurrent=()=>true }) {
  const radio=localRadio;
  for (const panel of views.keys()) if (!panel.isConnected) views.delete(panel);
  const panel = node('fieldset', null, { 'data-setting': 'radio' });
  const current=()=>{if(!panel.isConnected||!isCurrent())return false;for(let el=panel;el;el=el.parentElement)if(el.inert||el.hasAttribute('inert'))return false;return true;};
  const genre = node('select', null, { id: 'radio-genre' });
  for (const name of GENRES) genre.append(node('option', name, { value: name }));
  genre.addEventListener('change', () => {if(current())radio.tune(genre.value);});
  const picker = node('input', null, { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
  const add = button('Add music', () => {if(current())picker.click();});
  picker.addEventListener('change', () => {
    if(!current()){picker.value='';return;}
    const before = radio.snapshot().count;
    radio.add(picker.files);
    picker.value = '';
    if (radio.snapshot().count === before) status.textContent = 'Choose a nonempty audio file.';
  });
  const status = node('p', null, { role: 'status', class: 'readout' });
  const play = button('Play', ()=>{if(current())radio.toggle();}, true);
  const next = button('Next', ()=>{if(current())radio.next();});
  const clear = button('Clear station', ()=>{if(current())radio.clear();});
  const volume = node('input', null, { id: 'radio-volume', type: 'range', min: 0, max: 100 });
  volume.addEventListener('input', () => {if(current())radio.setVolume(Number(volume.value));});
  panel.append(node('legend', 'Dream Radio'),
    text('Choose a genre and add your local tracks. Each station loops until paused. Playlists clear when you quit.', true),
    row(node('label', 'Genre', { for: genre.id }), genre, add, picker), status,
    row(play, next, clear), row(node('label', 'Radio volume', { for: volume.id }), volume));
  const clip=localAudioTrimPanel({node,button,row,text,radio,isCurrent:()=>current()&&trimCurrent()});
  panel.append(clip.section);
  function draw() {
    clip.refresh();
    const s = radio.snapshot();
    if (genre.value !== s.genre) genre.children[GENRES.indexOf(s.genre)].selected = true;
    volume.value = String(s.volume);
    play.textContent = s.speech ? 'Stop speech' : s.active ? 'Pause' : 'Play';
    play.disabled = !s.count&&!s.speech;clear.disabled=!s.count;
    next.disabled = !!s.speech || s.count < 2;
    status.textContent = s.speech ? s.state+' · Local speech preview (not a station track)' : s.state.startsWith('Playback failed') ? s.state : s.count
      ? `${s.state} · ${s.at + 1}/${s.count} · ${s.name}`
      : `${s.genre} · No tracks yet`;
  }
  views.set(panel, draw);
  draw();
  return panel;
}
