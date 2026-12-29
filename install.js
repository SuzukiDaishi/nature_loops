const $=id=>document.getElementById(id);
let invitation,added=false;
const standalone=matchMedia('(display-mode: standalone)');
const installed=()=>added||standalone.matches||navigator.standalone===true;
function installation(){
  $('installPanel').querySelector('h3').textContent=installed()?'アプリの状態':'ホーム画面で使う';
  $('installApp').hidden=installed()||!invitation;
  $('installHelp').hidden=installed()||!!invitation;
}
if(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)){
  $('installHelp').textContent='Safariの共有メニューから「ホーム画面に追加」を選択し、「ウェブアプリとして開く」をオンにして追加します。';
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  invitation=event;
  installation();
});
window.addEventListener('appinstalled',()=>{added=true;invitation=null;installation()});
standalone.addEventListener('change',installation);
$('installApp').onclick=async()=>{
  const event=invitation;
  if(!event)return;
  invitation=null;
  try{await event.prompt();await event.userChoice}
  catch{$('installHelp').textContent='ブラウザのメニューからホーム画面に追加してください。'}
  finally{installation()}
};
installation();

const status=$('offlineStatus');
async function prepare(){
  if(!('serviceWorker' in navigator)){
    status.textContent='このブラウザではオンラインでご利用ください。';
    return;
  }
  try{
    const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    const report=()=>{
      status.textContent=registration.waiting&&registration.active
        ?'更新の準備ができました。演奏を保存してから、すべてのNature Loops画面を閉じて開き直してください。'
        :registration.active?'オフラインで使用できます。':'オフライン用のファイルを準備中…';
    };
    const watch=()=>registration.installing?.addEventListener('statechange',event=>{
      if(event.target.state==='redundant'&&!registration.active)status.textContent='オフラインの準備ができませんでした。接続を確認して開き直してください。';
      else report();
    });
    registration.addEventListener('updatefound',watch);
    watch();report();
    await navigator.serviceWorker.ready;
    report();
  }catch{status.textContent='オフラインでの起動は利用できません。'}
}
prepare();
