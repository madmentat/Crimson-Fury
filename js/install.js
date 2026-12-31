'use strict';

MK.Install=(()=>{
  const button=document.getElementById('installGame');
  const label=document.getElementById('installStatus');
  if(!button||!label)return null;
  let promptEvent, worker, ready=false, inMenu=false, busy=false, installed=false;

  function refresh() {
    const canPrompt=!!promptEvent||typeof navigator.install==='function';
    const standalone=installed||window.matchMedia?.('(display-mode: standalone)')?.matches;
    button.hidden=!worker||!inMenu||(ready&&(standalone||!canPrompt));
    label.hidden=!inMenu||!label.textContent;
    button.disabled=busy;
    button.textContent=ready?'Установить игру':'Скачать для офлайн-игры';
  }
  function status(text) {
    label.textContent=text;
    refresh();
  }
  function message(type,receive) {
    const channel=new MessageChannel();
    channel.port1.onmessage=({data})=>{
      receive(data);
      if(!('total' in data))channel.port1.close();
    };
    worker.postMessage(type,[channel.port2]);
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    promptEvent=event;
    refresh();
  });
  window.addEventListener('appinstalled',()=>{
    installed=true;
    promptEvent=null;
    status('Игра установлена');
  });

  button.addEventListener('click',async ()=>{
    if(!worker||busy)return;
    if(!ready) {
      busy=true;
      status('Подготовка офлайн-игры…');
      message('offline-download',result=>{
        if(result.total) {
          status('Скачивание игры · '+Math.floor(100*result.done/result.total)+'%');
          return;
        }
        busy=false;
        ready=!!result.ready;
        status(ready?'Доступно офлайн':'Скачивание прервалось. Можно повторить.');
      });
      return;
    }
    try {
      if(promptEvent) {
        const install=promptEvent;
        promptEvent=null;
        await install.prompt();
        const choice=await install.userChoice;
        installed=choice.outcome==='accepted';
      } else if(typeof navigator.install==='function') {
        await navigator.install();
      }
    } catch { /* Prompt dismissed or the browser controls installation. */ }
    refresh();
  });
  if('serviceWorker' in navigator&&location.protocol!=='file:') {
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready)
      .then(registration=>{
        worker=registration.active;
        message('offline-status',result=>{ready=!!result.ready;refresh();});
        refresh();
      }).catch(console.warn);
  }
  return {show(value){if(value!==inMenu){inMenu=value;refresh();}}};
})();
