const names={ducking:'Ducking',gate:'Gate',eq:'EQ',dispersion:'Phase EQ',resonator:'Resonater',pitch:'Colorlizer',granular:'Granular',reverb:'リバーブ',saturation:'サチュレーター',compressor:'コンプ',limiter:'リミッター',delay:'Delay'};
const ids=Object.keys(names);
const colors=['#7edcf7','#97f3b9','#5edbc6','#7fbaff','#fbc469','#c3a3fa','#f998d0','#7fe0d7','#ffa56c','#caf67c','#ff8098','#9da9ff'];
const meterTap={eq:1,dispersion:2,resonator:3,pitch:4,granular:5,reverb:6,saturation:7,compressor:8,limiter:9,delay:10};
const gateParams=[['threshold','しきい値',-80,0,.1,'dB'],['attack','アタック',.1,100,.1,'ms'],['hold','ホールド',0,500,1,'ms'],['release','リリース',5,2000,1,'ms']];
const params={
  ducking:[['interval','間隔',1,8,1,'拍'],['first','開始拍',1,8,1,'拍目'],['depth','減衰量',0,48,.1,'dB'],['attack','アタック',.1,50,.1,'ms'],...gateParams.slice(2)],
  gate:gateParams,
  resonator:[['hz','共鳴周波数',40,2000,1,'Hz'],['decay','減衰',40,2000,1,'ms']],
  pitch:[],
  granular:[['density','密度',0,100,1,'%'],['min_ms','最短',1,1000,1,'ms'],['max_ms','最長',1,1000,1,'ms']],
  reverb:[['pre_delay','初期遅延',0,200,1,'ms'],['decay','残響時間',100,8000,1,'ms'],['damping','高域減衰',0,100,1,'%'],['width','広がり',0,100,1,'%']],
  saturation:[['drive','ドライブ',0,24,.1,'dB']],
  compressor:[['threshold','しきい値',-48,0,.1,'dB'],['ratio','レシオ',1,20,.1,':1'],['attack','アタック',.1,100,.1,'ms'],['release','リリース',10,800,1,'ms'],['makeup','メイク',0,18,.1,'dB']],
  limiter:[['gain','入力ゲイン',0,18,.1,'dB'],['ceiling','上限',-18,0,.1,'dB'],['release','リリース',10,500,1,'ms']]
};
const freq=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const scales={'メジャー':0xab5,'マイナー':0x5ad,'メジャーペンタ':0x295,'マイナーペンタ':0x4a9,'メジャーコード':0x091,'マイナーコード':0x089,'クロマチック':0xfff};
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
const clone=v=>JSON.parse(JSON.stringify(v));
const xHz=hz=>Math.log10(hz/20)/3;
const atHz=x=>Math.round(20*1000**clamp(x,0,1));
const empty=b=>b.shape==='Empty';
const inUse=b=>!empty(b);
const phase=id=>id==='dispersion';
const isEq=id=>id==='eq'||phase(id);
const key='nature-loops/web-v1';
const bandName={Bell:'Bell',LowShelf:'Low Shelf',HighShelf:'High Shelf',Pentatonic:'Pentatonic'};
export function mountEffects({$,fit,request,defaults,divisions,fail,apply,busy}){
  let fx=clone(defaults),zoom='',drag=null,version=0,timer,rendering=false,root=0;
  let focused='ducking';
  const handheld=()=>document.documentElement.classList.contains('handheld');
  const picker=$('fxPicker'), tiles=new Map();
  const labels={saturation:'サチュレート'};
  const numbered=n=>String(n+1).padStart(2,'0');
  const orderLabel=$('fx-order-label');
  function syncOrder(){
    fx.order.forEach((id,i)=>{
      const tile=tiles.get(id);
      tile.querySelector('.grip').textContent=numbered(i);
      if(picker.children[i]!==tile)picker.insertBefore(tile,picker.children[i]||null);
      const panel=$('effect-'+id);
      if(panel){
        panel.querySelector('.effect-name small').textContent=numbered(i);
        if(!zoom&&$('rack').children[i]!==panel)$('rack').insertBefore(panel,$('rack').children[i]||null);
      }
    });
    $('order-reset').disabled=fx.order.every((id,i)=>id===defaults.order[i]);
    selectEffect();
  }
  let orderTimer;
  function announceOrder(message){
    clearTimeout(orderTimer);
    orderLabel.textContent=message;
    orderTimer=setTimeout(()=>{orderLabel.textContent=handheld()?'番号をドラッグ':'処理順'},1800);
  }
  function moveEffect(id,to){
    const from=fx.order.indexOf(id);
    if(to<0||to>=ids.length||from===to)return;
    fx.order.splice(from,1);
    fx.order.splice(to,0,id);
    focused=id;
    if(zoom){zoom='';show()}else syncOrder();
    change(null,true);
    announceOrder(names[id]+' → '+numbered(to));
  }
  $('order-reset').onclick=()=>{
    fx.order=defaults.order.slice();
    syncOrder();change(null,true);
    announceOrder('順序を戻しました');
  };
  $('order-back').onclick=()=>moveEffect(focused,fx.order.indexOf(focused)-1);
  $('order-next').onclick=()=>moveEffect(focused,fx.order.indexOf(focused)+1);
  // Capture only the handle on touch screens. Scrolling on the name and
  // editing a graph or slider never begin a reorder.
  let moving=null;
  function bindOrder(node,id,card=false){
    let skipClick=false;
    node.addEventListener('click',e=>{
      if(skipClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();skipClick=false;}
    },true);
    node.addEventListener('pointerdown',e=>{
      skipClick=false;
      if(e.button!==0||!e.isPrimary||moving||zoom||(card&&handheld()))return;
      if(e.pointerType!=='mouse'&&!e.target.closest('.grip'))return;
      const x=e.clientX,y=e.clientY;
      const pid=e.pointerId;
      let ghost,hover,frame=0,last=e;
      const src=card?node.closest('.effect'):node;
      const clear=()=>{
        cancelAnimationFrame(frame);
        ghost?.remove();
        hover?.classList.remove('insert-left','insert-right');
        src.classList.remove('moving');
        node.removeEventListener('pointermove',move);
        node.removeEventListener('pointerup',drop);
        node.removeEventListener('pointercancel',clear);
        node.removeEventListener('lostpointercapture',clear);
        if(node.hasPointerCapture(pid))node.releasePointerCapture(pid);
        moving=null;
      };
      const locate=()=>{
        const {clientX:px,clientY:py}=last;
        ghost.style.left=clamp(px-ghost.offsetWidth/2,4,innerWidth-ghost.offsetWidth-4)+'px';
        ghost.style.top=Math.max(4,py-51)+'px';
        const over=document.elementFromPoint(px,py)?.closest(card?'#rack>.effect':'.fx-choice');
        if(hover===over)return;
        hover?.classList.remove('insert-left','insert-right');
        hover=over;
        if(!hover||hover===src)return;
        const dest=card?hover.dataset.stage:hover.dataset.effect;
        hover.classList.add(fx.order.indexOf(dest)<fx.order.indexOf(id)?'insert-left':'insert-right');
      };
      const scroll=()=>{
        if(!ghost)return;
        const bottom=handheld()?$('mobileDock').getBoundingClientRect().top:innerHeight;
        const d=last.clientY<40?-9:last.clientY>bottom-40?9:0;
        if(d){window.scrollBy(0,d);locate()}
        frame=requestAnimationFrame(scroll);
      };
      function move(ev){
        if(ev.pointerId!==pid)return;
        last=ev;
        if(!ghost){
          if(Math.hypot(ev.clientX-x,ev.clientY-y)<6)return;
          skipClick=true;
          ghost=document.createElement('div');ghost.className='fx-ghost';
          ghost.textContent=names[id];ghost.style.background=colors[ids.indexOf(id)];
          document.body.append(ghost);
          src.classList.add('moving');
          frame=requestAnimationFrame(scroll);
        }
        locate();
      }
      function drop(ev){
        if(ev.pointerId!==pid)return;
        if(ghost){last=ev;locate()}
        const target=card?hover?.dataset.stage:hover?.dataset.effect;
        clear();
        if(target)moveEffect(id,fx.order.indexOf(target));
      }
      moving=clear;
      node.setPointerCapture(pid);
      node.addEventListener('pointermove',move);
      node.addEventListener('pointerup',drop);
      node.addEventListener('pointercancel',clear);
      node.addEventListener('lostpointercapture',clear);
    });
  }
  window.addEventListener('blur',()=>moving?.());
  document.addEventListener('keydown',e=>{if(e.key==='Escape')moving?.()});
  for(const [i,id] of ids.entries()){
    const choice=button(labels[id]||names[id],()=>{
      focused=id;
      if(zoom){zoom='';show()}else selectEffect();
      if(!handheld())$('effect-'+id)?.scrollIntoView({block:'nearest'});
    },'fx-choice');
    const grip=document.createElement('span');grip.className='grip';
    grip.setAttribute('aria-hidden','true');
    choice.prepend(grip);
    choice.dataset.effect=id;
    choice.setAttribute('aria-controls','effect-'+id);
    choice.style.setProperty('--c',colors[i]);
    choice.title='ドラッグで並べ替え ・ Alt＋左右キーで移動';
    choice.onkeydown=e=>{
      if(e.altKey&&['ArrowRight','ArrowLeft'].includes(e.key)){
        e.preventDefault();
        moveEffect(id,fx.order.indexOf(id)+(e.key==='ArrowRight'?1:-1));
        choice.focus({preventScroll:true});
      }
    };
    bindOrder(choice,id);
    tiles.set(id,choice);
    picker.append(choice);
  }
  function selectEffect(){
    $('order-back').disabled=fx.order[0]===focused;
    $('order-next').disabled=fx.order.at(-1)===focused;
    for(const choice of picker.children){
      const id=choice.dataset.effect;
      choice.setAttribute('aria-pressed',String(id===focused));
      choice.classList.toggle('enabled',fx[id].on&&!fx.bypass);
      choice.setAttribute('aria-label',numbered(fx.order.indexOf(id))+' '+names[id]+(fx[id].on?' オン':' オフ'));
      $('effect-'+id)?.classList.toggle('focused',id===focused);
    }
  }
  const select={eq:1,dispersion:1},lines={},plots={},ranges={eq:18,dispersion:50};
  const bands=id=>phase(id)?fx.dispersion.curve.bands:fx.eq.bands;
  const active=id=>bands(id)[select[id]];
  function status(){
    selectEffect();
    $('fx-count').textContent=ids.filter(k=>fx[k].on).length+' / '+ids.length+'  ON';
    $('bypass').textContent=fx.bypass?'FXに戻す':'全体バイパス';
    $('bypass').setAttribute('aria-pressed',fx.bypass);
    $('rack').classList.toggle('bypassed',fx.bypass);
  }
  async function send(){
    if(rendering)return;
    rendering=true;
    const v=version;
    try{
      const r=await request({op:'fx',settings:fx});
      if(v===version){
        apply(r);
        try{localStorage.setItem(key,JSON.stringify(fx))}catch{}
      }
    }catch(e){fail(e)}
    finally{rendering=false;if(v!==version)send();else busy(false)}
  }
  function change(id,immediate=false){
    status();version++;busy(true);
    clearTimeout(timer);timer=setTimeout(send,immediate?0:95);
    if(isEq(id))curve(id);
  }
  const curveSeq={eq:0,dispersion:0};
  async function curve(id){
    const token=++curveSeq[id];
    try{
      const r=await request({op:'curve',settings:fx,phase:phase(id),index:select[id]});
      if(token===curveSeq[id])lines[id]=r.lines;
    }catch(e){fail(e)}
  }
  function button(text,fn,cls='compact'){
    const b=document.createElement('button');b.className=cls;b.textContent=text;b.onclick=fn;return b;
  }
  function slider(parent,obj,k,label,lo,hi,step,unit,id){
    const el=document.createElement('label');
    el.innerHTML=`<span>${label}</span><input type="range" aria-label="${label}" min="${lo}" max="${hi}" step="${step}"><output></output>`;
    const input=el.querySelector('input'),val=el.querySelector('output');
    input.dataset.param=k;
    const scale=unit==='%'?100:1, log=k==='hz'||k==='q'||k==='width_oct';
    if(log){input.min=0;input.max=1000;input.step=1}
    const display=()=>{
      const n=obj[k]*scale;
      input.value=log?Math.log(n/lo)/Math.log(hi/lo)*1000:n;
      val.textContent=n.toFixed(step<.1?2:step<1?1:0)+' '+unit;
    };
    input.oninput=()=>{
      const raw=log?lo*(hi/lo)**(+input.value/1000):+input.value;
      obj[k]=clamp(Math.round(raw/step)*step,lo,hi)/scale;
      display();change(id)
    };
    display();parent.append(el);
  }
  function mixControl(container,id){slider(container,fx[id],'mix','Mix',0,100,1,'%',id)}
  function show(){
    moving?.();
    $('rack').replaceChildren();syncOrder();status();
    orderLabel.textContent=handheld()?'番号をドラッグ':'処理順';
    $('rack').classList.toggle('zoom',!!zoom);
    for(const id of zoom?[zoom]:fx.order){
      const group=document.createElement('article'),i=ids.indexOf(id);
      group.className='panel effect '+id;
      group.id='effect-'+id;group.dataset.stage=id;
      group.classList.toggle('focused',id===focused);
      group.style.setProperty('--c',colors[i]);
      group.classList.toggle('on',fx[id].on);
      group.innerHTML=`<div class="effect-name"><small>${numbered(fx.order.indexOf(id))}</small><h3>${names[id]}</h3></div><div class="fxbody"></div>`;
      $('rack').append(group);
      const heading=group.firstElementChild;
      if(!zoom){
        heading.firstElementChild.classList.add('grip');
        bindOrder(heading.firstElementChild,id,true);
        bindOrder(heading.querySelector('h3'),id,true);
      }
      if(isEq(id)) heading.append(button(zoom?'一覧へ戻る':'拡大',()=>{
        focused=id;zoom=zoom?'':id;show();
        if(zoom)$('rack').scrollIntoView({block:handheld()?'start':'nearest'});
        else if(handheld())picker.scrollIntoView({block:'nearest'});
      }));
      const power=button(fx[id].on?'ON':'OFF',()=>{
        fx[id].on=!fx[id].on;
        group.classList.toggle('on',fx[id].on);power.textContent=fx[id].on?'ON':'OFF';
        power.setAttribute('aria-pressed',fx[id].on);change(id,true)
      },'power compact');
      power.setAttribute('aria-label',names[id]+' オン・オフ');
      power.setAttribute('aria-pressed',fx[id].on);
      heading.append(power);
      const body=group.lastElementChild;
      if(id==='pitch'){keys(body);continue}
      const panel=document.createElement('div');
      const canvas=document.createElement('canvas');
      canvas.className='plot';canvas.setAttribute('aria-label',names[id]+' グラフ');
      panel.append(canvas);body.append(panel);plots[id]=canvas;
      const controls=document.createElement('div');controls.className='fx-controls';body.append(controls);
      if(id==='delay'){
        delayControls(canvas,controls);
      }else if(isEq(id)){
        if(empty(active(id)))select[id]=Math.max(0,bands(id).findIndex(inUse));
        canvas.title='空白をダブルクリックして追加。点をドラッグして移動。右クリックで削除';
        if(zoom){
          const tips=document.createElement('div');tips.className='graph-tip';
          tips.textContent=handheld()?'空白をダブルタップで追加、点をドラッグで移動。左右のハンドルで幅を調整。':'ダブルクリックで追加 ・ ドラッグで移動 ・ ホイールで幅を調整';
          panel.append(tips);
        }
        const update=()=>inspector(id,controls);
        update();bindGraph(id,canvas,update);curve(id);
      }else{
        for(const args of params[id])slider(controls,fx[id],...args,id);
        if('mix' in fx[id])mixControl(controls,id)
        if(id==='granular'||id==='reverb')bindSpace(id,canvas,controls);
        if(id==='gate')bindThreshold(canvas,controls);
        if(id==='ducking'){
          const first=controls.querySelector('[data-param=first]');
          const updateFirst=()=>{
            const n=fx.ducking.interval;
            first.max=Math.max(2,n);
            first.disabled=n===1;
            if(fx.ducking.first>n){
              first.value=n;
              first.dispatchEvent(new Event('input'));
            }
          };
          controls.querySelector('[data-param=interval]').addEventListener('input',updateFirst);
          updateFirst();
          canvas.title='拍をクリックしてダッキングの開始拍を変更';
          canvas.onclick=e=>{
            const box=canvas.getBoundingClientRect();
            const beat=clamp(Math.floor(8*(e.clientX-box.left)/box.width),0,7);
            first.value=1+(8*(+canvas.dataset.pass||0)+beat)%fx.ducking.interval;
            first.dispatchEvent(new Event('input'));
          };
          const hint=document.createElement('div');hint.className='graph-tip';
          hint.textContent='対象の拍で鳴り始める音を残し、他の音を下げます。発音のない拍はスキップします。';
          panel.append(hint);
        }
      }
    }
  }
  function delayControls(canvas,controls){
    const d=fx.delay;
    const opts=document.createElement('div');opts.className='delay-mode';
    const unit=button('BPM同期',()=>{d.sync=true;refresh();change('delay')});
    const ms=button('ms',()=>{d.sync=false;refresh();change('delay')});
    const ping=button('Ping Pong',()=>{d.ping_pong=!d.ping_pong;refresh();change('delay')});
    opts.append(unit,ms,ping);
    const label=document.createElement('label');
    label.innerHTML='<span>音符</span><select aria-label="Delayの音符" data-param="division"></select>';
    const select=label.lastElementChild;
    divisions.forEach(([name],i)=>select.add(new Option(name,i)));
    select.value=d.division;
    select.onchange=()=>{d.division=+select.value;change('delay')};
    controls.append(opts,label);
    slider(controls,d,'time_ms','時間',1,2000,1,'ms','delay');
    const time=controls.lastElementChild;
    slider(controls,d,'feedback','反復量',0,90,1,'%','delay');
    mixControl(controls,'delay');
    function refresh(){
      unit.setAttribute('aria-pressed',d.sync);
      ms.setAttribute('aria-pressed',!d.sync);
      ping.setAttribute('aria-pressed',d.ping_pong);
      label.hidden=!d.sync;time.hidden=d.sync;
    }
    refresh();
    canvas.title='左右で時間・上下で反復量';
    function move(e){
      const r=canvas.getBoundingClientRect();
      const t=clamp((e.clientX-r.left)/r.width,0,1);
      const update=(key,v)=>{
        const input=controls.querySelector('[data-param="'+key+'"]');
        input.value=v;input.dispatchEvent(new Event('input'));
      };
      if(d.sync){select.value=d.division=Math.round(t*(divisions.length-1))}
      else update('time_ms',Math.round(1+1999*t));
      update('feedback',Math.round(100*clamp((r.bottom-e.clientY)/r.height,0,.9)));
    }
    canvas.onpointerdown=e=>{if(e.isPrimary&&e.button===0){canvas.setPointerCapture(e.pointerId);move(e)}};
    canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e)};
  }
  function echoPlot(c,w,h,d,mix,pos,color){
    const time=d.sync?divisions[d.division][1]*60000/(mix?.bpm||+$('tempo').value||100):d.time_ms;
    const span=Math.max(1000,time*4.4);
    const base=h-6;
    c.font='11px monospace';c.textAlign='left';c.fillStyle=color;
    c.fillText(time.toFixed(1)+' ms',9,16);
    c.textAlign='right';c.fillStyle='#e3ece7';
    c.fillText('FB  '+Math.round(d.feedback*100)+'%',w-9,16);c.textAlign='left';
    if(d.on&&d.mix>0&&!fx.bypass&&mix){
      c.fillStyle=color+'55';
      const count=mix.meters.length;
      const end=Math.floor(pos/768);
      for(let j=0;j<90;j++){
        const tap=mix.meters[(end+j-89+count*90)%count][0][10];
        c.fillRect(6+j*(w-12)/90,base,1.8,-(base-25)*Math.sqrt(Math.min(tap,1)));
      }
    }
    for(let i=1;i<=32&&time*i<=span;i++){
      const v=d.feedback**(i-1);
      if(v<.01)break;
      const x=8+time*i/span*(w-16),y=base-(base-26)*v;
      c.fillStyle=d.ping_pong&&i%2===0?'#ffcb73':color;
      c.fillRect(x-1.5,y,3,base-y);
      c.beginPath();c.arc(x,y,3.2,0,2*Math.PI);c.fill();
    }
  }
  function bindSpace(id,canvas,controls){
    const granular=id==='granular';
    const param=k=>controls.querySelector('[data-param="'+k+'"]');
    const update=(k,value)=>{
      const el=param(k);
      el.value=value;
      el.dispatchEvent(new Event('input'));
    };
    if(granular){
      for(const key of ['min_ms','max_ms']){
        param(key).addEventListener('input',()=>{
          const g=fx.granular;
          if(g.min_ms>g.max_ms)update(key==='min_ms'?'max_ms':'min_ms',g[key]);
        });
      }
    }
    canvas.title=granular?'左右で密度・上下でMix':'左右で残響時間・上下でMix';
    const move=e=>{
      const box=canvas.getBoundingClientRect();
      const x=clamp((e.clientX-box.left)/box.width,0,1);
      const y=clamp(1-(e.clientY-box.top)/box.height,0,1);
      if(granular)update('density',Math.round(x*100));
      else update('decay',Math.round(100+x*7900));
      update('mix',Math.round(y*100));
    };
    canvas.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      canvas.setPointerCapture(e.pointerId);move(e);
    };
    canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e)};
  }
  function keys(body){
    const controls=document.createElement('div');controls.className='fx-controls';
    const keyboard=document.createElement('div');keyboard.className='keyboard';body.append(keyboard,controls);
    const selectors=document.createElement('div');selectors.className='group';
    selectors.innerHTML='<select aria-label="キー">'+freq.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')+'</select><select aria-label="音階">'+Object.keys(scales).map(s=>'<option>'+s+'</option>').join('')+'<option>カスタム</option></select>';
    controls.append(selectors);
    const [base,scale]=selectors.children;base.value=root;
    const shifted=(v,n)=>((v<<n)|(v>>(12-n)))&4095;
    function refresh(){
      scale.value=Object.keys(scales).find(k=>shifted(scales[k],root)===fx.pitch.notes)||'カスタム';
      [...keyboard.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(!!(fx.pitch.notes&(1<<i)))));
    }
    freq.forEach((note,i)=>keyboard.append(button(note,()=>{
      const mask=fx.pitch.notes^(1<<i);if(mask)fx.pitch.notes=mask;
      refresh();change('pitch');
    },'key')));
    base.onchange=()=>{fx.pitch.notes=shifted(fx.pitch.notes,(12+Number(base.value)-root)%12);root=+base.value;refresh();change('pitch')};
    scale.onchange=()=>{if(scales[scale.value])fx.pitch.notes=shifted(scales[scale.value],root);refresh();change('pitch')};
    mixControl(controls,'pitch');refresh();
    const wet=fx.pitch.wet_gate;
    const section=document.createElement('section');
    section.className='wet-gate';
    section.innerHTML='<div class="wet-display"><div class="effect-name"><h3>Wet Gate</h3><small>加工音のみ</small></div><canvas class="plot" aria-label="Wet Gate グラフ"></canvas></div><div class="fx-controls"></div>';
    const power=button(wet.on?'ON':'OFF',()=>{
      wet.on=!wet.on;
      if(wet.on&&!fx.pitch.on)body.parentElement.querySelector('.power').click();
      power.setAttribute('aria-pressed',wet.on);power.textContent=wet.on?'ON':'OFF';
      change('pitch',true);
    },'compact wet-power');
    power.setAttribute('aria-label','Wet Gate オン・オフ');
    power.setAttribute('aria-pressed',wet.on);
    section.querySelector('.effect-name').append(power);
    const wetControls=section.lastElementChild;
    for(const args of gateParams)slider(wetControls,wet,...args,'pitch');
    plots.wet=section.querySelector('canvas');bindThreshold(plots.wet,wetControls);
    body.append(section);
  }

  function bindThreshold(canvas,controls){
    const input=controls.querySelector('[data-param=threshold]');
    canvas.title='上下にドラッグしてしきい値を変更';
    canvas.classList.add('threshold-plot');
    const move=e=>{
      const box=canvas.getBoundingClientRect();
      input.value=-80*clamp((e.clientY-box.top-26)/(box.height-35),0,1);
      input.dispatchEvent(new Event('input'));
    };
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);move(e);
    };
    canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))move(e)};
  }

  function add(id,hz,amount,source){
    const list=bands(id),n=list.findIndex(empty);
    if(n<0){fail('バンドは16個までです。');return}
    if(!hz){
      hz=[1000,300,3500,80,9000,600,1800,120,6000,35,15000,200,420,800,2750,4700,12000].find(f=>!list.some(b=>!empty(b)&&Math.abs(xHz(b.hz)-xHz(f))<.02))||1000
    }
    list[n]=source?{...source,hz}:{shape:'Bell',enabled:true,hz,...(phase(id)?{ms:amount??12,width_oct:1}:{db:amount??0,q:1})};
    select[id]=n;change(id);show()
  }
  function remove(id,n){
    bands(id)[n]=clone(phase(id)?defaults.dispersion.curve.bands[15]:defaults.eq.bands[15]);
    select[id]=Math.max(0,bands(id).findIndex(inUse));change(id);show();
  }
  function inspector(id,parent){
    const list=bands(id),b=active(id),delay=phase(id);
    parent.replaceChildren();
    const row=document.createElement('div');row.className='group band-row';
    parent.append(row);
    const count=list.filter(inUse).length;
    row.append('帯域 '+count+' / 16',button('＋ 追加',()=>add(id)));
    row.lastChild.disabled=count===16;
    if(zoom){
      const all=document.createElement('div');all.className='band-list';
      list.forEach((item,n)=>{
        const btn=button(String(n+1).padStart(2,'0'),()=>{select[id]=n;inspector(id,parent);curve(id)});
        btn.disabled=empty(item);btn.setAttribute('aria-pressed',n===select[id]&&!empty(item));all.append(btn);
      });parent.append(all);
    }
    if(!empty(b)){
      if(zoom){
        const shape=document.createElement('div');shape.className='group band-row';
        const sel=document.createElement('select');sel.setAttribute('aria-label','形状');
        for(const [name,label] of Object.entries(bandName))if(delay||name!=='Pentatonic')sel.add(new Option(label,name));
        sel.value=b.shape;
        sel.onchange=()=>{
          b.shape=sel.value;
          if(delay)b.width_oct=b.shape==='Pentatonic'?.07:1;else b.q=b.shape==='Bell'?1:Math.SQRT1_2;
          change(id);inspector(id,parent)
        };
        const on=button(b.enabled?'有効':'無効',()=>{b.enabled=!b.enabled;inspector(id,parent);change(id)});
        on.setAttribute('aria-pressed',b.enabled);
        shape.append(sel,on);parent.append(shape);
      }
      slider(parent,b,'hz','周波数',20,20000,1,'Hz',id);
      if(delay){
        slider(parent,b,'ms','遅延量',0,Math.max(ranges[id],b.ms),.1,'ms',id);
        slider(parent,b,'width_oct','幅',.01,b.shape==='Pentatonic'?.2:6,.01,'oct',id);
      }else{
        slider(parent,b,'db','ゲイン',-18,18,.1,'dB',id);
        slider(parent,b,'q','Q',.1,b.shape==='Bell'?16:1.5,.01,'',id);
      }
      if(zoom){
        const btns=document.createElement('div');btns.className='group';
        btns.append(button('複製',()=>add(id,null,null,b)),button('削除',()=>remove(id,select[id])));
        btns.firstChild.disabled=count===16;
        parent.append(btns)
      }
    }
    if(zoom){
      const other=document.createElement('div');other.className='group band-row';
      const range=document.createElement('select');range.setAttribute('aria-label','縦軸');
      for(const v of delay?[10,25,50,100,250,500,1000]:[6,12,18,36])range.add(new Option(delay?v+' ms':'±'+v+' dB',v));
      range.value=ranges[id];range.onchange=()=>{ranges[id]=+range.value;inspector(id,parent)};
      other.append(range,button('フラット',()=>{list.forEach(b=>b.shape='Empty');if(delay)fx.dispersion.curve.global_ms=0;change(id);show()}),
        button('初期値',()=>{fx[id]={...clone(defaults[id]),on:fx[id].on};ranges[id]=delay?50:18;select[id]=1;change(id);show()}));
      parent.append(other);
      if(delay)slider(parent,fx.dispersion.curve,'global_ms','全体遅延',0,Math.max(ranges[id],fx.dispersion.curve.global_ms),.1,'ms',id);
    }
    if(delay)mixControl(parent,id);
  }
  function axes(id,canvas){
    const delay=phase(id), max=ranges[id],min=delay?0:-max,base=delay?fx.dispersion.curve.global_ms:0;
    const l=zoom?40:24,r=canvas.clientWidth-14,t=zoom?30:12,b=canvas.clientHeight-22;
    const x=hz=>l+xHz(hz)*(r-l),y=v=>b-(b-t)*clamp((v-min)/(max-min),0,1);
    const node=item=>[x(item.hz),y(base+(delay?item.ms:item.db))];
    function width(item){
      const oct=delay?item.width_oct:2*Math.asinh(.5/item.q)/Math.LN2;
      return (zoom?16:9)+(r-l)*oct/(2*Math.log2(1000));
    }
    return {l,r,t,b,min,max,base,x,y,node,width,
      at:(px,py)=>[atHz((px-l)/(r-l)),Math.round(clamp((b-py)/(b-t)*(max-min)+min-base,delay?0:-18,delay?1000:18)*10)/10]};
  }
  function bindGraph(id,canvas,update){
    const delay=phase(id);
    const point=e=>{const box=canvas.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top]};
    function hit(e){
      const [x,y]=point(e),a=axes(id,canvas);
      let best={dist:e.pointerType==='touch'?(zoom?23:17):zoom?14:10,n:-1};
      const check=(d,n,handle)=>{if(d<best.dist)best={dist:d,n,handle}};
      for(const [i,b] of bands(id).entries()){
        if(empty(b))continue;
        const [u,v]=a.node(b);
        check(Math.hypot(x-u,y-v),i,false);
        if(i===select[id])check(Math.hypot(Math.abs(x-u)-a.width(b),y-v),i,true);
      }
      return best
    }
    let tap=null;
    canvas.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      const {n,handle}=hit(e);
      const [x,y]=point(e);
      if(n<0){
        if(tap&&performance.now()-tap.t<450&&Math.hypot(x-tap.x,y-tap.y)<20){
          add(id,...axes(id,canvas).at(x,y));tap=null
        }else tap={x,y,t:performance.now()};
        return;
      }
      tap=null;select[id]=n;update();curve(id);
      drag={canvas,handle,x,y};canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if(drag?.canvas!==canvas||!e.isPrimary)return;
      const [x,y]=point(e),a=axes(id,canvas),b=active(id);
      if(Math.hypot(x-drag.x,y-drag.y)<2)return;
      if(!drag.handle){
        const [hz,amount]=a.at(x,y);b.hz=hz;
        if(delay)b.ms=amount;else b.db=amount;
      }else{
        const oct=2*Math.max(0,Math.abs(a.x(b.hz)-x)-(zoom?16:9))*Math.log2(1000)/(a.r-a.l);
        if(delay)b.width_oct=clamp(oct,.01,b.shape==='Pentatonic'?.2:6);
        else b.q=clamp(.5/Math.sinh(oct*.5*Math.LN2),.1,b.shape==='Bell'?16:1.5);
      }
      update();change(id);
    };
    canvas.onlostpointercapture=()=>drag=null;
    canvas.oncontextmenu=e=>{e.preventDefault();if(e.pointerType==='touch'||handheld())return;const {n}=hit(e);if(n>=0)remove(id,n)};
    canvas.addEventListener('wheel',e=>{
      const b=active(id);if(empty(b)||(!zoom&&hit(e).n<0))return;
      e.preventDefault();
      const s=2**clamp(e.deltaY*.002,-.3,.3);
      if(delay)b.width_oct=clamp(b.width_oct*s,.01,b.shape==='Pentatonic'?.2:6);
      else b.q=clamp(b.q/s,.1,b.shape==='Bell'?16:1.5);
      update();change(id);
    },{passive:false});
  }
  function plotEq(id,canvas,c,w,h,fft,col){
    const a=axes(id,canvas),delay=phase(id);
    c.font=(zoom?'11':'9')+'px monospace';c.textAlign='center';
    for(const hz of zoom&&w>460?[20,50,100,200,500,1000,2000,5000,10000,20000]:[20,100,1000,10000]){
      const x=a.x(hz);c.fillStyle='#253131';c.fillRect(x,a.t,1,a.b-a.t);
      c.fillStyle='#92a6a5';c.fillText(hz<1000?hz:hz/1000+'k',x,h-6)
    }
    const ticks=zoom?(delay?5:6):2;
    c.textAlign='right';
    for(let j=0;j<=ticks;j++){
      const v=a.min+(a.max-a.min)*j/ticks,y=a.y(v);
      c.fillStyle=v===0?'#64726f':'#253131';c.fillRect(a.l,y,a.r-a.l,1);
      c.fillStyle='#9eafad';c.fillText(v.toFixed(0),a.l-5,y+3);
    }
    if(zoom)c.fillText(delay?'ms':'dB',a.l-5,15);
    c.beginPath();c.moveTo(a.l,a.b);
    for(let x=a.l;x<=a.r;x+=2){
      const k=Math.round(a.at(x,0)[0]/(RATE/4096));
      c.lineTo(x,a.b-fft[k]/255*(a.b-a.t)*.86);
    }
    c.lineTo(a.r,a.b);c.closePath();c.fillStyle=col+'29';c.fill();
    if(lines[id])for(const k of [1,0]){
      c.beginPath();
      lines[id].forEach((pair,i)=>c.lineTo(a.l+(a.r-a.l)*i/600,a.y(pair[k])));
      c.strokeStyle=k?'#ffd176a8':col;c.lineWidth=k?1:2;c.stroke();
      if(k){c.lineTo(a.r,a.y(a.base));c.lineTo(a.l,a.y(a.base));c.closePath();c.fillStyle='#ffcb5019';c.fill()}
    }
    c.textAlign='center';
    const list=bands(id),sel=select[id];
    for(const n of [...list.keys()].filter(n=>n!==sel).concat(sel)){
      const b=list[n];if(empty(b))continue;
      const [x,y]=a.node(b),focus=n===sel;
      const color=b.enabled?focus?'#ffd36b':colors[n%colors.length]:'#788886';
      if(focus){
        const half=a.width(b);
        c.fillStyle=color;
        c.fillRect(Math.max(x-half,a.l),y,Math.min(a.r,x+half)-Math.max(x-half,a.l),1);
        for(const px of [x-half,x+half])if(px>=a.l&&px<=a.r)c.fillRect(px-2,y-6,4,12);
        if(zoom){
          const label=b.hz+' Hz   '+(delay?b.ms:b.db).toFixed(1)+(delay?' ms':' dB');
          const tx=clamp(x,76,w-76),ty=y>h/2?y-26:y+26;
          c.fillStyle='#322d20';c.fillRect(tx-71,ty-13,142,21);c.fillStyle=color;c.fillText(label,tx,ty+1)
        }
      }
      c.beginPath();c.arc(x,y,zoom?10:5,0,2*Math.PI);c.fillStyle=color;c.fill();
      c.strokeStyle='#ffffffa0';c.lineWidth=1;c.stroke();
      if(zoom){c.fillStyle='#162021';c.fillText(n+1,x,y+4)}
    }
  }
  const RATE=48000;
  const tails=new Map();
  // Show the rendered reduction for the current two bars, including the
  // release from the previous pass. All three plots use the audio clock.
  function dynamics(id,canvas,mix,pos,playing,col){
    if(!canvas?.isConnected)return;
    const [c,w,h]=fit(canvas);if(!w)return;
    const duck=id==='ducking',wet=id==='wet';
    const cfg=wet?fx.pitch.wet_gate:fx[id];
    const enabled=cfg.on&&!fx.bypass&&(!wet||(fx.pitch.on&&fx.pitch.mix>0))&&(!duck||cfg.depth>0);
    const tap=duck?4:wet?3:2;
    const frames=mix?mix.frames/mix.cycles:1;
    const pass=mix?Math.floor(pos/frames)%mix.cycles:0;
    if(duck&&canvas.dataset.pass!==String(pass))canvas.dataset.pass=pass;
    const phase=pos%frames/frames;
    const meter=t=>mix?.meters[Math.floor((pass+t)*frames/768)];
    const t=26,b=h-(duck?22:9);
    const y=db=>t+clamp(-db/80,0,1)*(b-t);
    const gr=level=>enabled?(level?.[1][tap]||0):0;
    c.clearRect(0,0,w,h);
    c.font='11px monospace';
    for(let i=0;i<8;i++){
      const x=i*w/8;
      c.fillStyle='#253032';c.fillRect(x,t,1,b-t);
      if(duck){
        const target=(pass*8+i)%cfg.interval===cfg.first-1;
        const hit=target&&mix?.tracks.some(({edit:e})=>e.mode!=='loop'&&e.steps.includes(i*4));
        if(hit){
          c.fillStyle=col+'12';c.fillRect(x,t,w/8,b-t);
          c.fillStyle=col;c.fillRect(x,t,2,b-t);
        }
        c.fillStyle=hit?col:target?'#a9b7b9':'#627779';
        c.fillText(String(i+1).padStart(2,'0'),x+5,h-7);
      }
    }
    for(let i=0;i<=4;i++){c.fillStyle='#263335';c.fillRect(0,t+(b-t)*i/4,w,1)}
    c.beginPath();
    for(let x=0;x<w;x+=2){
      const m=meter(x/w);
      const level=wet?m?.[2][1]:duck?m?.[0][11]:enabled?m?.[2][0]:m?.[0][0];
      const value=20*Math.log10(Math.max(.0001,level||0));
      const top=duck?b-(b-t)*Math.min(1,Math.sqrt(level||0)):y(value);
      c.fillStyle=col+(enabled?'65':'39');c.fillRect(x,b,1.45,top-b);
      c.lineTo(x,t+(b-t)*Math.min(1,gr(m)/(duck?Math.max(12,cfg.depth*1.15):60)));
    }
    if(enabled){c.strokeStyle=col;c.lineWidth=1.8;c.stroke()}
    if(!duck){
      const threshold=y(cfg.threshold);
      c.fillStyle='#070c114d';c.fillRect(0,threshold,w,b-threshold);
      c.setLineDash([5,3]);c.strokeStyle='#ffc37d';c.lineWidth=1.4;
      c.beginPath();c.moveTo(0,threshold);c.lineTo(w,threshold);c.stroke();c.setLineDash([]);
      c.fillStyle='#ffc37d';c.fillRect(w-8,threshold-3,8,6);
    }
    const reduction=gr(meter(phase));
    c.fillStyle=col;c.textAlign='left';
    const loop=mix?.cycles>1?'  ·  '+(pass+1)+'/'+mix.cycles+' 周  ·  WAV '+2*mix.cycles+' 小節':'';
    c.fillText(duck?cfg.interval+' 拍ごと'+loop:wet?'WET':'INPUT',9,16,w-102);
    c.textAlign='right';
    c.fillStyle=enabled?'#e3f5ed':'#93a6a7';
    c.fillText(enabled?(reduction>70?'CLOSED':'GR  '+reduction.toFixed(1)+' dB'):'OFF',w-9,16);
    c.textAlign='left';
    if(playing&&mix){c.fillStyle='#f4fff0';c.fillRect(phase*w,t,1.5,b-t)}
  }
  // Use the render's actual L/R grain positions, including the previous lap.
  function space(id,c,w,h,state,mix,pos,color){
    const top=21, height=h-top-4;
    const granular=id==='granular';
    const enabled=state.on&&!fx.bypass&&state.mix>0;
    c.font='11px monospace';
    c.fillStyle=color;
    c.fillText(granular?'L / R   '+state.min_ms+'–'+state.max_ms+' ms':'RT60  '+(state.decay/1000).toFixed(2)+' s',9,15);
    c.textAlign='right';c.fillStyle='#e3ece7';
    c.fillText('Mix  '+Math.round(state.mix*100)+'%',w-9,15);c.textAlign='left';
    if(granular){
      if(enabled&&mix?.grains?.length){
        const frames=mix.frames, span=1.5*RATE;
        mix.grains.forEach(([at,len,ch],j)=>{
          const t=(at-pos+frames)%frames;
          for(const start of [t-frames,t]){
            const a=.5+start/span, b=a+len/span;
            if(b<=0||a>=1)continue;
            c.fillStyle=a<=.5&&b>=.5?color:color+'77';
            c.fillRect(a*w,top+(ch*10+j%10)*height/20,Math.max(1,(b-a)*w),2.4);
          }
        });
        c.fillStyle='#e3ece7';c.fillRect(w/2,top,1,height);
      }else{
        c.fillStyle=color+'9c';c.textAlign='center';
        c.fillText('密度  '+Math.round(state.density*100)+'%',w*.5,top+height*.5);c.textAlign='left';
      }
    }else{
      const span=state.pre_delay+state.decay;
      c.beginPath();
      for(let j=0;j<=144;j++){
        const t=j/144,x=w*t,elapsed=t*span-state.pre_delay;
        const response=elapsed<0?0:10**(-1.5*elapsed/state.decay);
        if(enabled&&mix){
          const frame=(pos-((1-t)*span*RATE/1000)%mix.frames+mix.frames)%mix.frames;
          const level=mix.meters[Math.floor(frame/768)]?.[0][6]||0;
          c.fillStyle=color+'77';
          c.fillRect(x,h-4,1.6,-height*Math.sqrt(Math.min(1,level)));
        }
        c.lineTo(x,h-4-height*response);
      }
      c.strokeStyle=color;c.stroke();
      c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.fillStyle=color+'20';c.fill();
    }
    const x=granular?state.density:(state.decay-100)/7900;
    c.beginPath();c.arc(clamp(x*w,5,w-5),clamp(h*(1-state.mix),5,h-5),4,0,2*Math.PI);
    c.fillStyle=color;c.fill();c.strokeStyle='#0b1112';c.stroke();
  }
  function draw(fft,mix,pos,playing){
    const meter=playing?mix?.meters[Math.floor(pos/768)]:null;
    for(const id of zoom?[zoom]:handheld()?[focused]:ids){
      const i=ids.indexOf(id),state=fx[id];
      if(id==='gate'||id==='ducking'){
        dynamics(id,plots[id],mix,pos,playing,colors[i]);continue;
      }
      if(id==='pitch'){
        dynamics('wet',plots.wet,mix,pos,playing,colors[i]);
        document.querySelectorAll('.key').forEach((btn,n)=>{
          let v=0;
          for(let j=3;j<=7;j++)v=Math.max(v,fft[Math.round(440*2**((j*12+n-69)/12)*4096/RATE)]||0);
          btn.style.setProperty('--energy',(v/255*85)+'%');
        });continue;
      }
      const canvas=plots[id];if(!canvas?.isConnected)continue;
      const [c,w,h]=fit(canvas);if(!w)return;
      const color=colors[i];
      c.clearRect(0,0,w,h);
      if(isEq(id)){plotEq(id,canvas,c,w,h,fft,color);continue}
      c.fillStyle='#202d2c';
      for(let j=1;j<8;j++)c.fillRect(j*w/8,0,1,h);
      for(let j=1;j<4;j++)c.fillRect(0,j*h/4,w,1);
      c.lineWidth=1.6;c.strokeStyle=color;
      const v=meter?.[0]?.[id==='saturation'?12:meterTap[id]]||0;
      if(id==='delay'){
        echoPlot(c,w,h,state,mix,pos,color);
      }else if(id==='granular'||id==='reverb'){
        space(id,c,w,h,state,mix,pos,color);
      }else if(id==='compressor'||id==='limiter'){
        if(!tails.has(id))tails.set(id,[]);
        const tail=tails.get(id),gr=meter?.[1]?.[id==='compressor'?0:1]||0;
        tail.push([v,gr]);if(tail.length>90)tail.shift();
        const db=id==='compressor'?state.threshold:state.ceiling;
        c.fillStyle=color+'99';c.fillRect(0,6-db*(h-10)/54,w,1);
        tail.forEach(([val,reduction],j)=>{
          const x=w-(tail.length-j)*w/90;
          c.fillStyle=color+'b0';c.fillRect(x,h,w/90-1,-h*val**.45);
          c.fillStyle='#ff8185';c.fillRect(x,0,w/90-1,h*reduction/24);
        });
        c.fillStyle='#cad8d4';c.font='11px monospace';c.fillText('GR '+gr.toFixed(1)+' dB',9,16);
      }else{
        c.beginPath();
        for(let x=0;x<w;x++){
          const t=x/w;
          const amount=id==='saturation'?Math.tanh((t*2-1)*10**(state.drive/20)):Math.sin(t*Math.sqrt(state.hz)*3.8)*Math.exp(-t*900/state.decay)*(.55+v);
          c.lineTo(x,h*.5-h*.42*amount)
        }
        c.stroke();
        if(id==='saturation'){
          c.fillStyle=color;c.beginPath();c.arc(w*(.5+v*.5),h*(.5-.42*Math.tanh(v*10**(state.drive/20))),4,0,2*Math.PI);c.fill()
        }
      }
    }
  }
  $('bypass').onclick=()=>{fx.bypass=!fx.bypass;change(null,true)};
  $('reset-fx').onclick=()=>{orderLabel.textContent='処理順';fx=clone(defaults);root=0;change(null,true);show()};
  document.addEventListener('keydown',e=>{
    if(!zoom||$('fx').hidden||$('options').open)return;
    if(e.key==='Escape'){zoom='';show()}
    else if(e.key==='Delete'&&!empty(active(zoom)))remove(zoom,select[zoom]);
  });
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved&&['eq','dispersion','resonator','pitch','saturation','compressor','limiter'].every(id=>typeof saved[id]?.on==='boolean')&&saved.eq.bands.length===16&&saved.dispersion.curve.bands.length===16){
      // Fill missing modules and the embedded gate when upgrading an older rack.
      fx=clone(defaults);
      fx.bypass=!!saved.bypass;
      for(const id of ids)Object.assign(fx[id],saved[id]);
      if(Array.isArray(saved.order)&&saved.order.length===ids.length&&ids.every(id=>saved.order.includes(id)))fx.order=saved.order;
      if(!divisions[fx.delay.division])fx.delay.division=defaults.delay.division;
      request({op:'fx',settings:fx}).catch(()=>{fx=clone(defaults);show()});
    }
  }catch{}
  return {show,draw};
}
