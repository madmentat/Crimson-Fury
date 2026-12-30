'use strict';
// Samples are signed 8-bit mono PCM. Embedded data works with file:// too.
MK.Sound = (() => {
  const buffers = new Map(), actors = new Map();
  const level = {menu:.63, battle:.55};
  let c, bus, music, announcer, track='menu', duckUntil=0;
  let loadingBank=false;
  let settings = {music:true, calls:true, fighters:true};
  try { Object.assign(settings,JSON.parse(localStorage.getItem('crimsonFury.sound') || localStorage.getItem('madKombat.sound'))); } catch {}
  function pageActive(){ return typeof MK.Audio.isActive !== 'function' || MK.Audio.isActive(); }
  function play(key,volume,rate=1,loop=false) {
    if (!c || !MK.Audio.isEnabled() || !MK.samples?.[key]) return;
    if (!loop && !pageActive()) return;
    if (!buffers.has(key)) {
      const [hz,encoded]=MK.samples[key], pcm=atob(encoded);
      const b=c.createBuffer(1,pcm.length,hz), data=b.getChannelData(0);
      for(let j=0;j<pcm.length;j++) data[j]=((pcm.charCodeAt(j)<<24)>>24)/128;
      buffers.set(key,b);
    }
    const node=c.createBufferSource(), gain=c.createGain(), now=c.currentTime;
    node.buffer=buffers.get(key);
    node.loop=loop;
    node.playbackRate.value=rate;
    node.connect(gain); gain.connect(bus);
    gain.gain.value=loop?0:volume;
    node.onended=()=>{node.disconnect();gain.disconnect()};
    node.start();
    return {gain:gain.gain,end:now+node.buffer.duration/rate,stop(fade=.015){
      const t=c.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0,t,fade/4);
      node.stop(t+fade);
    }};
  }
  function balance(){
    if(!music)return;
    const t=c.currentTime, g=music.gain, v=level[track];
    g.cancelScheduledValues(t);
    if(duckUntil>t){
      g.setTargetAtTime(v*.38,t,.025);
      g.setTargetAtTime(v,duckUntil,.12);
    }else g.setTargetAtTime(v,t,.08);
  }
  function sync(){
    if(!c)return;
    if(music){music.stop(.13);music=null}
    if(settings.music && MK.Audio.isEnabled())music=play(track,0,1,true);
    balance();
  }
  function silence(){
    announcer?.stop();announcer=null;duckUntil=0;
    for(const a of actors.values())a.stop();
    actors.clear();balance();
  }
  function scene(k){
    if(k===track)return;
    track=k;silence();sync();
  }
  function call(k){
    if(!c||!settings.calls||!MK.Audio.isEnabled()||!pageActive())return;
    announcer?.stop();announcer=play(k,.86);
    duckUntil=announcer?.end||0;balance();
  }
  function voice(f,k){
    if(!c||!settings.fighters||!MK.Audio.isEnabled()||!pageActive())return;
    const slot=f.inputKey||f, prev=actors.get(slot), now=c.currentTime;
    if(prev && now<prev.end && (k==='run'||(k==='attack'&&now<prev.start+.22)))return;
    const id=({yumi:'ninja',kenji:'samurai'})[f.char.id]||f.char.id;
    if(k==='attack' && Math.random()<.45)k='jab';
    const a=play(id+'_'+k,k==='run'?.22:k==='jab'||k==='attack'?.41:.62,.94+Math.random()*.13);
    if(!a)return;
    prev?.stop();a.start=now;actors.set(slot,a);
  }
  function unlock(){
    MK.Audio.resume();
    if(!pageActive())return;
    if(!MK.samples&&!loadingBank&&typeof document.createElement==='function'){
      const bank=document.createElement('script');
      loadingBank=true;
      bank.src='assets/audio/bank.js?v=2.4.0';
      bank.onload=()=>{loadingBank=false;sync();};
      bank.onerror=()=>{loadingBank=false;bank.remove();};
      document.head.append(bank);
    }
    if(c)return;
    const pair=MK.Audio.output();
    if(!pair)return;
    [c,bus]=pair;sync();
  }
  window.addEventListener('pointerdown',unlock);
  window.addEventListener('keydown',e=>{
    if(e.repeat)return;
    unlock();
    const key={F2:'music',F3:'calls',F4:'fighters'}[e.code];
    if(!key||e.altKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();settings[key]=!settings[key];
    try{localStorage.setItem('crimsonFury.sound',JSON.stringify(settings))}catch{}
    if(key==='music')sync();
    if(key==='calls'){
      if(settings.calls)call('fight');
      else {announcer?.stop();announcer=null;duckUntil=0;balance()}
    }
    if(key==='fighters'){
      for(const a of actors.values())a.stop();
      actors.clear();
      if(settings.fighters)voice({char:{id:'yumi'},inputKey:'test'},'attack');
    }
    const toast=document.createElement('div');
    toast.textContent=({music:'Музыка',calls:'Диктор',fighters:'Голоса бойцов'})[key]+(settings[key]?' · вкл':' · выкл');
    toast.style.cssText='position:fixed;top:12px;right:12px;z-index:1000;background:#15131e;color:#ffe4a0;padding:10px;font:16px monospace;pointer-events:none';
    document.body.append(toast);setTimeout(()=>toast.remove(),1200);
  });
  function setSetting(key, val) {
    if (key in settings) { settings[key] = val; try{localStorage.setItem("crimsonFury.sound",JSON.stringify(settings))}catch{}; if(key==="music")sync(); }
  }
  return {scene,voice,call,unlock,enabled(){silence();sync()},setSetting,round(n,decider){
    scene('battle');call(decider?'final':'round'+Math.min(n,3));
  }};
})();
