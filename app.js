import { mountEffects } from './effects.js?v=rack08';
const $ = id => document.getElementById(id);
const paths = {
  grid:'M3 4h7v6H3z M14 4h7v6h-7z M3 14h7v6H3z M14 14h7v6h-7z',
  sliders:'M5 3v9m0 5v4M12 3v3m0 5v10M19 3v12m0 5v1M2 12h6v5H2zM9 6h6v5H9zM16 15h6v5h-6z',
  history:'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v5l3 2',
  gear:'M9 3h6l.7 2.3 2.1 1.3 2.3-.4 2.2 4-1.7 1.8v2l1.2 1.6-2.6 4-2.1-.5-1.9 1.1-.6 1.8H9.4l-.6-1.8-1.9-1.1-2.1.5-2.6-4L3.4 14v-2l-1.7-1.8 2.2-4 2.3.4 2.1-1.3z M15.5 12.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6',
  folder:'M2 5h7l3 3h10v12H2zM2 11h20',
  download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  volume:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12',
  mute:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m-6 0 6-6',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  play:'M6 4v16l14-8z', pause:'M6 4h4v16H6z M14 4h4v16h-4z',stop:'M5 5h14v14H5z',
  repeat:'M4 11V6h16m-4-4 4 4-4 4m4 3v5H4m4 4-4-4 4-4',
  accent:'M4 20V14m5 6V9m6 11V5m5 15V2',close:'M5 5l14 14M5 19 19 5',
  hold:'M4 10h16v11H4zM7 10V7a5 5 0 0 1 10 0v3',
  back:'M20 6H4m5-4L4 6l5 4M4 18h16m-5-4 5 4-5 4'
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','pause','stop'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const colors=['#59d6bc','#b9e977','#83bafb','#c6a0f7','#ffaf7c','#ef89aa'];
const RATE=48000;
let worker, module, ctx, deck, gain, analyser, stream, micSource, audition, audioStart;
let mix=null, playing=false, pos=0, length=0, currentRev=0, activePage='seq', selected=1;
let loading=true, recording=false, held=false, source='デモ音源', requesting=false, capture=0, ticket=0, accent=false;
let micLevel=0, lastVolume=48, waveImage, effects, fxPending=false, activeEdits=0, micQueue=0;
let desiredTempo=+$('tempo').value, appliedTempo=desiredTempo, tempoBusy=false;
let closing;
const pending=new Map();
const opts=()=>({policy:$('policy').value,sensitivity:+$('sensitivity').value/100});
let messageTimer;
function notice(text, error=false) {
  clearTimeout(messageTimer);
  $('notice').textContent=text; $('notice').hidden=!text;
  $('notice').classList.toggle('error',error);
  if(text) messageTimer=setTimeout(()=>{$('notice').hidden=true},error?8500:3200);
}
function fail(error) {notice(error?.message || String(error),true)}
function request(command, extras={}) {
  return new Promise((resolve,reject)=>{
    const id=++ticket;
    pending.set(id,{resolve,reject});
    const transfers=[];
    if(extras.bytes) transfers.push(extras.bytes);
    if(extras.input) transfers.push(extras.input.buffer);
    worker.postMessage({id,command,...extras},transfers);
  });
}
function initWorker() {
  worker=new Worker('./engine.js');
  worker.onmessage=({data:{id,result}})=>{
    const task=pending.get(id); pending.delete(id);
    if(result.error)task.reject(new Error(result.error));else task.resolve(result);
  };
  worker.onerror=()=>{for(const task of pending.values())task.reject(new Error('音声処理に失敗しました。ページを再読み込みしてください。'));pending.clear();releaseMic()};
}
// Keep one set of controls and event handlers when rotating the device.
const phone=matchMedia('(max-width:650px), (pointer:coarse) and (max-width:960px)');
const playback=document.querySelector('.playback'),navigation=document.querySelector('nav');
function layout(){
  const small=phone.matches;
  document.documentElement.classList.toggle('handheld',small);
  if(small){
    $('dockControls').append(playback,$('captureControls'));
    $('mobileDock').append(navigation);
  }else{
    document.querySelector('.transport-controls').prepend(playback);
    document.querySelector('.choices').append($('captureControls'));
    document.querySelector('.actions').before(navigation);
  }
  waveImage=null;
}
phone.addEventListener('change',layout);
layout();
document.body.dataset.page=activePage;
$('mixToggle').onclick=()=>{
  const open=$('mixToggle').getAttribute('aria-expanded')!=='true';
  $('mixToggle').setAttribute('aria-expanded',open);
  waveImage=null;
};
function selectPage(page) {
  activePage=page;
  document.body.dataset.page=page;
  for(const id of ['seq','fx','log'])$(id).hidden=id!==page;
  for(const b of document.querySelectorAll('.tab')){
    b.classList.toggle('active',b.dataset.page===page);
    b.setAttribute('aria-pressed',String(b.dataset.page===page));
  }
  if(page==='fx')effects?.show();
  if(phone.matches)window.scrollTo(0,0);
}
for(const b of document.querySelectorAll('.tab'))b.onclick=()=>selectPage(b.dataset.page);
$('settings').onclick=()=>$('options').showModal();
for(const id of ['policy','sensitivity','echo','volume']){
  const el=$(id);
  try{
    const val=localStorage.getItem('nl.'+id);
    if(val!==null) {if(id==='echo')el.checked=val==='true';else if(id!=='policy'||['Change','Continuous'].includes(val))el.value=val}
  }catch{}
  el.addEventListener('change',()=>{try{localStorage.setItem('nl.'+id,id==='echo'?el.checked:el.value)}catch{}});
}
function sendCycle(reset=false,refresh=false) {
  if(!deck||!mix)return;
  const pcm=mix.pcm.slice();
  deck.port.postMessage({pcm,rev:mix.rev,cycles:mix.cycles,clear:reset,refresh},[pcm.buffer]);
}
function monitorVolume(){
  const v=+$('volume').value;
  if(gain)gain.gain.setTargetAtTime(v/100,ctx.currentTime,.012);
  $('mute').innerHTML=icon(v?'volume':'mute');
}
$('volume').oninput=monitorVolume;
$('mute').onclick=()=>{const el=$('volume');if(+el.value){lastVolume=el.value;el.value=0}else el.value=lastVolume;monitorVolume()};
function releaseMic(){
  capture++;
  recording=false;
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null;micSource?.disconnect();micSource=null;
  deck?.port.postMessage({capture:0});
  micLevel=0;
}
async function consume(data){
  if (data.capture!==capture||!recording)return;
  let peak=0;
  for(const v of data.input)peak=Math.max(peak,Math.abs(v));
  micLevel=peak;
  if(micQueue>=24){notice('処理負荷が高いため入力を一部スキップしました。',true);return}
  micQueue++;
  try {
    const res=await request({op:'feed'},{input:data.input});
    if(res.frames&&data.capture===capture)applyMix(res);
  } catch(e){fail(e)}finally{micQueue--}
}
async function audio(){
  if(!ctx){
    ctx=new AudioContext({sampleRate:RATE,latencyHint:'interactive'});
    audioStart=(async()=>{
      if(!ctx.audioWorklet||ctx.sampleRate!==RATE)throw Error('48 kHzのAudioWorkletを使えるブラウザで開いてください。');
      await ctx.audioWorklet.addModule('./deck.js?v=dynamics1');
      deck=new AudioWorkletNode(ctx,'loop-deck',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{module}});
      deck.onprocessorerror=()=>{releaseMic();playing=false;update();fail('再生エンジンを開始できません。ページを再読み込みしてください。')};
      deck.port.onmessage=({data})=>{
        if(data.end){
          if(closing?.id===data.end)closing.resolve(data.tail);
          return;
        }
        if(data.input && data.capture===closing?.id){
          request({op:'feed'},{input:data.input}).catch(fail);return;
        }
        if(data.input){consume(data);return}
        if(playing||(data.sync&&data.rev===mix?.rev)){pos=data.pos;length=data.length;currentRev=data.rev}
      };
      gain=ctx.createGain();analyser=ctx.createAnalyser();analyser.fftSize=4096;
      deck.connect(analyser).connect(gain).connect(ctx.destination);
      monitorVolume();sendCycle(true);
    })();
  }
  await Promise.all([ctx.resume(),audioStart]);
}
function run(active){
  playing=active;
  deck?.port.postMessage({running:playing});
  update();
}
function stopAudition(){
  if(audition){audition.onended=null;audition.stop();audition=null;deck?.port.postMessage({running:playing})}
}
async function toggle(){
  try{
    stopAudition();
    await audio();
    run(!playing);
  }catch(e){fail(e)}
}
$('play').onclick=toggle;
$('stop').onclick=()=>{
  stopAudition();
  run(false);pos=0;length=mix?.frames||0;currentRev=mix?.rev||0;
  sendCycle(true);
};
document.addEventListener('keydown',event=>{
  if (event.code==='Space'&&!event.repeat&&!['INPUT','SELECT','BUTTON','TEXTAREA'].includes(event.target.tagName)&&!$('options').open&&!$('play').disabled){event.preventDefault();toggle()}
});
function update(){
  $('play').innerHTML=icon(playing?'pause':'play');
  $('play').setAttribute('aria-label',playing?'一時停止':'再生');
  $('play').title=(playing?'一時停止':'再生')+'（スペース）';
  document.querySelectorAll('.needs').forEach(el=>el.disabled=loading||!mix);
  $('export').disabled=loading||!mix||fxPending||tempoBusy||!!activeEdits||requesting;
  $('end').disabled=requesting;
  $('tempoControls').setAttribute('aria-busy',String(tempoBusy));
  for(const id of ['minus','plus','tempo','tempoSlider'])$(id).disabled=loading||requesting;
  $('mic').disabled=loading||requesting;
  $('mic').innerHTML=icon(recording?'hold':'mic')+(recording?'ループを固定':held?'録音を再開':'マイクで録音');
  $('mic').classList.toggle('recording',recording);
  $('recordHint').hidden=!recording;
  $('end').hidden=!recording&&!held;
  $('end').textContent=recording?'録音終了':'固定を終了';
  $('demo').disabled=loading||requesting||recording;
  $('import').disabled=loading||requesting||recording;
  $('source').textContent=source;
  $('light').classList.toggle('live',recording);
  $('mood').textContent=loading?'解析中…':recording?'録音中':held?'固定中':mix?.mood||'待機中';
  $('scope-label').hidden=!!mix&&!loading;
  $('scope-label').textContent=loading?'音源を解析中…':recording?'周囲の音を待っています':'マイクまたはWAVから開始';
  $('count').textContent=mix?mix.tracks.length+' トラック  /  2 小節':'';
  $('edit-tip').textContent=recording?'ループを固定すると編集できます':'クリックで発音を切替 ・ 右クリックで強弱';
  $('accent').disabled=recording||!mix;
  $('peak').textContent=mix?(20*Math.log10(Math.max(.00001,mix.peak))).toFixed(1)+' dB':'';
  $('peak').classList.toggle('clip',mix?.peak>1);
  $('length').textContent='/ '+format(patternLength(mix));
  $('export').title=mix?'WAV保存（'+mix.cycles*2+'小節）':'WAV保存';
  $('grid').classList.toggle('locked',recording);
}
const patternLength=m=>m?m.frames/m.cycles:0;
function applyMix(res,reset=false,refresh=false){
  const previous=mix;
  const retime=!reset&&previous&&patternLength(previous)!==patternLength(res);
  const resize=!reset&&previous&&previous.cycles!==res.cycles;
  mix=res;waveImage=null;
  if((retime||resize)&&!playing&&length){
    pos=Math.floor(pos*patternLength(res)/patternLength(previous))%res.frames;
    length=res.frames;currentRev=res.rev;
  }else if(reset||!playing||!previous){pos=0;length=res.frames;currentRev=res.rev}
  sendCycle(reset||(!playing&&!retime&&!resize),refresh);
  // A tempo-only revision leaves the pattern untouched. A mic capture
  // completed during release can also be included in this snapshot.
  if(!refresh&&(!retime||res.rev!==previous.rev+1)){
    if(!mix.tracks.some(t=>t.edit.lane===selected))selected=mix.tracks[0].edit.lane;
    drawGrid();drawEvents();
  }
  update();
}
async function openFile(file=null){
  if(file&&file.size>96*1024*1024){fail('96 MB以下のWAVを選択してください。');return}
  const running=playing;
  loading=true;update();
  try{
    const extras=file?{bytes:await file.arrayBuffer()}:{};
    const res=await request({op:file?'file':'demo',...opts()},extras);
    stopAudition();held=false;source=file?file.name:'デモ音源';
    selected=1;applyMix(res,true);
    if(running)run(true);
  }catch(e){fail(e)}finally{loading=false;update()}
}
$('import').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)openFile(f)};
$('demo').onclick=()=>openFile();
async function finish(hold){
  const wasRecording=recording;
  const tail=wasRecording && new Promise(resolve=>{
    closing={id:capture,resolve};
    setTimeout(()=>resolve(new Float32Array()),350);
  });
  releaseMic();held=hold;requesting=true;update();
  try{
    if(wasRecording){
      const input=await tail;closing=null;
      const res=await request({op:'finish'},{input});
      if(res.frames&&mix?.rev!==res.rev)applyMix(res);
    }
    if(!mix){held=false;run(false);notice('音を検出できませんでした。もう一度お試しください。')}
    if(!held)source='録音した音';
  }catch(e){fail(e)}finally{requesting=false;drawGrid();update()}
}
$('end').onclick=()=>finish(false);
$('mic').onclick=async()=>{
  if(recording)return finish(true);
  requesting=true;update();
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('マイクはHTTPSで開いたブラウザでご利用ください。');
    await audio();
    const id=++capture;
    const s=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:$('echo').checked,noiseSuppression:false,autoGainControl:false}});
    if(id!==capture){s.getTracks().forEach(t=>t.stop());return}
    stream=s;
    micSource=ctx.createMediaStreamSource(stream);
    stopAudition();
    await request({op:'listen',clear:!held,...opts()});
    if(id!==capture)return;
    if(!held){
      deck.port.postMessage({clear:true});
      mix=null;waveImage=null;pos=0;length=0;currentRev=0;drawEvents();
    }
    held=false;recording=true;source='マイク入力';
    stream.getAudioTracks()[0].onended=()=>{if(recording)finish(false)};
    micSource.connect(deck);deck.port.postMessage({capture:id});
    drawGrid();run(true);
  }catch(e){
    releaseMic();
    if(e.name==='NotAllowedError')fail('マイクの使用が許可されていません。ブラウザのサイト設定をご確認ください。');
    else if(e.name==='NotFoundError')fail('使用できるマイクが見つかりません。');
    else fail(e);
  }finally{requesting=false;update()}
};
window.addEventListener('pagehide',()=>{if(recording)held=true;releaseMic();run(false);stopAudition();ctx?.suspend()});
$('export').onclick=async()=>{
  try{
    const {wav}=await request({op:'export'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
    link.download='nature-loops-'+mix.bpm+'bpm.wav';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch(e){fail(e)}
};
async function edit(control,value,lane=selected){
  if(recording||!mix||loading||requesting)return;
  activeEdits++;update();
  try{
    const res=await request({op:'edit',lane,control,value});
    applyMix(res);
  }catch(e){fail(e)}
  finally{activeEdits--;update()}
}
$('accent').onclick=()=>{accent=!accent;$('accent').setAttribute('aria-pressed',String(accent))};
function showTempo(bpm){
  desiredTempo=bpm;
  $('tempo').value=bpm;
  $('tempoSlider').value=bpm;
  $('quickTempo').textContent=bpm+' BPM';
}
async function setTempo(value){
  const bpm=Number.isFinite(value)?Math.round(value):desiredTempo;
  showTempo(Math.min(+$('tempoSlider').max,Math.max(+$('tempoSlider').min,bpm)));
  if(tempoBusy||desiredTempo===appliedTempo)return;
  // Keep only one render in flight. The thumb always follows the latest input.
  tempoBusy=true;update();
  try{
    while(desiredTempo!==appliedTempo){
      const res=await request({op:'tempo',bpm:desiredTempo});
      appliedTempo=res.bpm;
      if(res.frames)applyMix(res);
    }
  }catch(e){showTempo(appliedTempo);fail(e)}
  finally{tempoBusy=false;update()}
}
$('tempoSlider').oninput=e=>setTempo(e.target.valueAsNumber);
$('tempo').onchange=e=>setTempo(e.target.valueAsNumber);
$('tempo').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
for(const [id,d] of [['plus',1],['minus',-1]])$(id).onclick=()=>setTempo(desiredTempo+d);
async function sample(raw,lane=selected){
  try{
    stopAudition();await audio();
    const res=await request({op:'sample',lane,raw});
    const buf=ctx.createBuffer(1,res.samples,RATE);
    buf.copyToChannel(res.preview,0);
    stopAudition();audition=ctx.createBufferSource();audition.buffer=buf;
    audition.connect(gain);deck.port.postMessage({running:false});
    audition.onended=()=>{audition=null;deck.port.postMessage({running:playing})};
    audition.start();
  }catch(e){fail(e)}
}
function spark(peaks){
  const top=Math.max(...peaks,.001);
  const path=peaks.map((v,i)=>{const h=Math.max(0.4,13*v/top);return 'M'+i+' '+(14-h)+'v'+2*h}).join('');
  return '<svg class="spark" viewBox="0 0 72 28" preserveAspectRatio="none"><path stroke="currentColor" stroke-width=".75" d="'+path+'"/></svg>';
}
const parts=[...$('parts').children];
function choosePart(i){
  $('grid').dataset.part=i;
  parts.forEach((el,j)=>el.setAttribute('aria-pressed',i===j));
}
parts.forEach((b,i)=>{
  b.onclick=()=>choosePart(i);
  // Some touch browsers suppress the compatibility click after a fast swipe.
  // Commit on release inside the button as well. A scroll sends pointercancel.
  b.onpointerup=e=>{
    if(e.pointerType==='touch'&&e.isPrimary&&document.elementFromPoint(e.clientX,e.clientY)===b)choosePart(i);
  };
});
choosePart(0);
// Horizontal swipes change the visible 8 steps. A drag must never edit the
// step underneath the finger, and vertical pans remain browser scrolling.
const pattern=$('grid');
let gesture=null,ignoreTap=false;
pattern.addEventListener('pointerdown',e=>{
  ignoreTap=false;
  gesture=phone.matches&&e.isPrimary&&e.pointerType!=='mouse'?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
});
pattern.addEventListener('pointercancel',()=>{gesture=null});
pattern.addEventListener('pointerup',e=>{
  if(gesture?.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  gesture=null;
  if(Math.abs(dx)<32||Math.abs(dx)<Math.abs(dy)*1.4)return;
  ignoreTap=true;
  const i=Math.max(0,Math.min(3,+pattern.dataset.part+(dx<0?1:-1)));
  choosePart(i);
});
pattern.addEventListener('click',e=>{
  if(ignoreTap&&e.detail){e.preventDefault();e.stopPropagation()}
  ignoreTap=false;
},true);
function drawGrid(){
  const grid=$('grid'), panel=$('inspector');
  if(!mix){
    grid.innerHTML='<div class="empty">音を拾うと、ここにトラックが加わります。</div>';panel.replaceChildren();return;
  }
  const indices=Array.from({length:32},(_,i)=>i);
  const steps=(fn)=>indices.map(fn).join('');
  const bar=(n)=>'0'+n;
  const left=grid.scrollLeft;
  grid.innerHTML='<div class="board"><div class="lane ruler"><small>トラック</small><div class="ticks">'+
    steps(i=>'<span data-col="'+i+'">'+(i%4?'·':bar(i/4+1))+'</span>')+'</div></div>'+
    mix.tracks.map(({edit:e,wave})=>{
      const lane=e.lane;
      let body;
      if(e.mode==='loop'){
        body='<div class="bed">'+spark(wave)+'<span>LOOP</span></div>';
      }else{
        body=steps(i=>{
          const hit=e.steps.indexOf(i),v=hit===-1?0:e.strengths[hit];
          return `<button class="step ${hit>=0?'hit':''}" data-step="${i}" data-col="${i}" data-lane="${lane}" aria-label="${e.label} ステップ ${i+1}" aria-pressed="${hit>=0}" style="--vel:${v}" ${recording?'disabled':''}></button>`;
        });
      }
      return `<div class="lane ${lane===selected?'selected':''}" style="--c:${colors[lane]}">
       <button class="track" data-pick="${lane}"><span class="index">${bar(lane+1)}</span><b>${e.label}</b>${spark(wave)}</button>
       <div class="ticks">${body}</div></div>`
    }).join('')+'</div>';
  grid.scrollLeft=left;
  for(const b of grid.querySelectorAll('[data-pick]')) b.onclick=()=>{
    selected=+b.dataset.pick;drawGrid();
    if(phone.matches)panel.scrollIntoView({block:'nearest'});
  };
  for(const b of grid.querySelectorAll('.step')){
    const act=strong=>{selected=+b.dataset.lane;edit(strong?'accent':'step',+b.dataset.step)};
    b.onclick=e=>act(accent||e.shiftKey);
    b.oncontextmenu=e=>{e.preventDefault();if(e.pointerType!=='touch')act(true)};
  }
  const t=mix.tracks.find(t=>t.edit.lane===selected);
  if(!t){panel.replaceChildren();return}
  const e=t.edit;
  panel.style.setProperty('--c',colors[selected]);
  panel.innerHTML=`<div class="chosen">${spark(t.wave)}<div><b>${e.label}</b><small>${t.ms} ms</small></div></div>
  <div class="group audition"><button id="raw" class="compact">${icon('play')}原音</button><button id="cut" class="compact">${icon('play')}加工後</button></div>
  <label>音量<input id="trackGain" type="range" min="-30" max="0" step="0.5" value="${e.db}"><output>${e.db} dB</output></label>
  <label>速度<input id="speed" type="range" min=".5" max="2" step=".01" value="${e.speed}"><output>${e.speed.toFixed(2)}×</output></label>
  <button id="reverse" class="compact" aria-pressed="${e.reverse}">${icon('back')}逆再生</button>`;
  $('raw').onclick=()=>sample(true);$('cut').onclick=()=>sample(false);
  $('reverse').onclick=()=>edit('reverse',0);
  for(const el of [$('trackGain'),$('speed'),$('reverse')])el.disabled=recording;
  for(const [id,control] of [['trackGain','gain'],['speed','speed']]){
    const el=$(id);
    el.oninput=()=>{el.nextElementSibling.textContent=control==='gain'?el.value+' dB':(+el.value).toFixed(2)+'×'};
    el.onchange=()=>edit(control,+el.value);
  }
  playColumn=-1;
}
function drawEvents(){
  $('events').innerHTML=mix?.history.map(h=>{
    const t=mix.tracks.find(t=>t.clip===h.id);
    return `<div class="event"><b>#${h.id}</b><span>${h.at.toFixed(2)} s</span><span>${h.ms} ms</span><span>打音 ${h.attacks}</span>
      <span class="salience"><span style="width:${Math.min(100,h.salience*14)}%"></span></span><span>${h.mood}</span>
      <span>${t?t.edit.label:'—'}</span>${t?'<button class="compact" data-listen="'+t.edit.lane+'">原音を聴く</button>':''}</div>`;
  }).join('') || '<div class="empty">検出した音がここに並びます。</div>';
  for(const el of $('events').querySelectorAll('button'))el.onclick=()=>sample(true,+el.dataset.listen);
}
const format=f=>'0:'+(f/RATE).toFixed(1).padStart(4,'0');
function fit(canvas){
  const scale=Math.min(2,window.devicePixelRatio||1);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
  }
  const c=canvas.getContext('2d');c.setTransform(scale,0,0,scale,0,0);
  return [c,w,h]
}
function drawWave(pattern,offset){
  const [c,w,h]=fit($('wave'));
  if(!w||!h)return;
  if(!waveImage||waveImage.offset!==offset||waveImage.width!==c.canvas.width||waveImage.height!==c.canvas.height){
    const scale=Math.min(2,window.devicePixelRatio||1);
    waveImage=document.createElement('canvas');
    waveImage.offset=offset;
    waveImage.width=c.canvas.width;waveImage.height=c.canvas.height;
    const p=waveImage.getContext('2d');p.scale(scale,scale);
    const mid=h*.56;
    for(let i=0;i<32;i++){
      const x=Math.round(i*w/32);
      if(i%8<4){p.fillStyle='#ffffff03';p.fillRect(x,0,w/32,h)}
      p.fillStyle=i%4===0?'#344141':'#202a2a';p.fillRect(x,0,1,h);
      if(i%4===0){p.fillStyle='#9ab0ac';p.font='11px monospace';p.fillText('0'+(i/4+1),x+7,17)}
    }
    p.fillStyle='#385550';p.fillRect(0,mid,w,1);
    if(mix){
      const grad=p.createLinearGradient(0,20,0,h);
      for(const [stop,col] of [[0,'#c6ff9d'],[.43,'#5fe7bd'],[.58,'#58dcbf'],[1,'#248a8e']])grad.addColorStop(stop,col);
      p.fillStyle=grad;
      const dx=w<600?2:2.5;
      for(let x=0;x<w;x+=dx){
        let peak=0;
        for(let i=offset+Math.floor(x/w*pattern);i<offset+Math.min(pattern,Math.floor((x+dx)/w*pattern));i++)peak=Math.max(peak,Math.abs(mix.pcm[2*i]),Math.abs(mix.pcm[2*i+1]));
        const a=Math.max(1,(h*.398)*Math.pow(peak/Math.max(.01,mix.peak),.63));
        p.fillRect(x,mid-a,dx*.72,2*a);
      }
    }
  }
  c.clearRect(0,0,w,h);c.drawImage(waveImage,0,0,w,h);
  const x=Math.max(1,pattern?(pos%pattern)/pattern*w:0);
  c.fillStyle='#c4ff8012';c.fillRect(0,0,x,h);c.fillStyle='#d4fb89';c.fillRect(x-1,0,2,h);
  c.beginPath();c.moveTo(x-6,0);c.lineTo(x+6,0);c.lineTo(x,8);c.fill();
  if(recording){c.fillStyle='#ff8376';c.fillRect(0,h-3,w*Math.min(1,micLevel*2),3)}
}
function drawLevel(){
  const [c,w,h]=fit($('levels'));
  c.clearRect(0,0,w,h);
  for(let ch=0;ch<2;ch++){
    let peak=0;
    if(playing&&mix&&currentRev===mix.rev){
      for(let i=pos;i<Math.min(pos+1200,mix.frames);i+=3)peak=Math.max(peak,Math.abs(mix.pcm[2*i+ch]));
    }
    for(let i=0;i<32;i++){
      c.fillStyle=i<32*Math.sqrt(peak)?(i>28?'#ffb872':'#c8f977'):'#33403f';
      c.fillRect(w*i/32,ch*h/2,w/32-1,h/2-2);
    }
  }
}
let playColumn=-1,last=0,fft=new Uint8Array(2048);
function animate(t){
  requestAnimationFrame(animate);
  if(t-last<25)return;
  last=t;
  const pattern=patternLength(mix);
  const cycle=pattern?Math.floor(pos/pattern)%mix.cycles:0;
  drawWave(pattern,cycle*pattern);
  drawLevel();
  $('clock').textContent=format(pattern?pos%pattern:0);
  if(activePage==='seq'){
    const col=playing&&pattern?Math.floor(32*(pos%pattern)/pattern):-1;
    if(col!==playColumn){
      parts.forEach((b,i)=>b.classList.toggle('playing',i===Math.floor(col/8)));
      document.querySelectorAll('.now').forEach(el=>el.classList.remove('now'));
      document.querySelectorAll('[data-col="'+col+'"]').forEach(el=>el.classList.add('now'));
      playColumn=col;
    }
  }
  if(activePage==='fx'&&effects){
    if(analyser&&playing)analyser.getByteFrequencyData(fft);else fft.fill(0);
    effects.draw(fft,mix,pos,playing);
  }
}
window.addEventListener('resize',()=>{waveImage=null});
async function start(){
  showTempo(desiredTempo);
  update();monitorVolume();requestAnimationFrame(animate);
  try{
    initWorker();
    const response=await fetch('./nature.wasm?v=rack08');
    if(!response.ok)throw Error('エンジンを読み込めませんでした。');
    module=await WebAssembly.compile(await response.arrayBuffer());
    const {defaults,divisions}=await request({op:'init'},{module});
    effects=mountEffects({$,fit,request,defaults,divisions,fail,apply:res=>{if(res.frames)applyMix(res,false,true)},busy:b=>{fxPending=b;update()}});
    if(activePage==='fx')effects.show();
    await openFile();
  } catch(e){$('scope-label').textContent='読み込みに失敗しました。ページを再読み込みしてください。';fail(e)}
}
start();
