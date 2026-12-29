const names={eq:'EQ',dispersion:'Phase EQ',resonator:'Resonater',pitch:'Colorlizer',saturation:'サチュレーター',compressor:'コンプ',limiter:'リミッター'};
const ids=Object.keys(names);
const colors=['#5edbc6','#7fbaff','#fbc469','#c3a3fa','#ffa56c','#caf67c','#ff8098'];
const params={
  resonator:[['hz','共鳴周波数',40,2000,1,'Hz'],['decay','減衰',40,2000,1,'ms']],
  pitch:[],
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
export function mountEffects({$,fit,request,defaults,fail,apply,busy}){
  let fx=clone(defaults),zoom='',drag=null,version=0,timer,rendering=false,root=0;
  const select={eq:1,dispersion:1},lines={},plots={},ranges={eq:18,dispersion:50};
  const bands=id=>phase(id)?fx.dispersion.curve.bands:fx.eq.bands;
  const active=id=>bands(id)[select[id]];
  function status(){
    $('fx-count').textContent=ids.filter(k=>fx[k].on).length+' / 7  ON';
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
    const scale=k==='mix'?100:1, log=k==='hz'||k==='q'||k==='width_oct';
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
    $('rack').replaceChildren();status();
    $('rack').classList.toggle('zoom',!!zoom);
    for(const id of zoom?[zoom]:ids){
      const group=document.createElement('article'),i=ids.indexOf(id);
      group.className='panel effect '+id;
      group.style.setProperty('--c',colors[i]);
      group.classList.toggle('on',fx[id].on);
      group.innerHTML=`<div class="effect-name"><small>0${i+1}</small><h3>${names[id]}</h3></div><div class="fxbody"></div>`;
      $('rack').append(group);
      const heading=group.firstElementChild;
      if(isEq(id)) heading.append(button(zoom?'一覧へ戻る':'拡大',()=>{
        zoom=zoom?'':id;show();
        if(zoom) $('rack').scrollIntoView({block:'nearest'});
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
      if(isEq(id)){
        if(empty(active(id)))select[id]=Math.max(0,bands(id).findIndex(inUse));
        canvas.title='空白をダブルクリックして追加。点をドラッグして移動。右クリックで削除';
        if(zoom){
          const tips=document.createElement('div');tips.className='graph-tip';
          tips.textContent='ダブルクリックで追加 ・ ドラッグで移動 ・ ホイールで幅を調整';
          panel.append(tips);
        }
        const update=()=>inspector(id,controls);
        update();bindGraph(id,canvas,update);curve(id);
      }else{
        for(const args of params[id])slider(controls,fx[id],...args,id);
        if('mix' in fx[id])mixControl(controls,id)
      }
    }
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
      let best={dist:zoom?14:10,n:-1};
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
    canvas.oncontextmenu=e=>{e.preventDefault();const {n}=hit(e);if(n>=0)remove(id,n)};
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
  function draw(fft,meter){
    for(const id of zoom?[zoom]:ids){
      const i=ids.indexOf(id),state=fx[id];
      if(id==='pitch'){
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
      const v=meter?.[0]?.[i+1]||0;
      if(id==='compressor'||id==='limiter'){
        if(!tails.has(id))tails.set(id,[]);
        const tail=tails.get(id),gr=meter?.[1]?.[i-5]||0;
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
  $('reset-fx').onclick=()=>{fx=clone(defaults);root=0;change(null,true);show()};
  document.addEventListener('keydown',e=>{
    if(!zoom||$('fx').hidden||$('options').open)return;
    if(e.key==='Escape'){zoom='';show()}
    else if(e.key==='Delete'&&!empty(active(zoom)))remove(zoom,select[zoom]);
  });
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved&&ids.every(id=>typeof saved[id]?.on==='boolean')&&saved.eq.bands.length===16&&saved.dispersion.curve.bands.length===16){
      fx=saved;
      request({op:'fx',settings:saved}).catch(()=>{fx=clone(defaults);show()});
    }
  }catch{}
  return {show,draw};
}
