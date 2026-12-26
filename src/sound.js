// 16-bit style sound: every tune and effect is played by code (Web Audio), no audio files.
// The game rules never depend on this file. Tunes are note:length lists, one bar between each "|".
(function (root) {
'use strict';
const NS = (root.AshBogiron = root.AshBogiron || {});
const N={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const pc=s=>N[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
const midi=s=>pc(s)+12*(+s.slice(-1)+1);
const chord=s=>{const m=s.endsWith('m'),r=pc(s);return [r,r+(m?3:4),r+7];};
const TRACKS={
 dungeon:{bpm:80,len:8,lead:'flute',arp:'harp',pat:[0,1,2,3,2,1,2,1],
  chords:'Dm Dm Bb Gm Dm C Bb A Gm Dm Eb A Gm Dm A Dm',
  mel:'A4:4 D5:3 E5:1|F5:4 E5:2 D5:2|D5:6 C5:2|Bb4:6 -:2|A4:4 D5:3 E5:1|G5:4 E5:4|F5:3 E5:1 D5:4|C#5:6 -:2|Bb4:2 D5:2 G5:4|F5:3 E5:1 D5:4|Eb5:3 D5:1 Bb4:4|A4:6 -:2|Bb4:2 D5:2 G5:4|A5:4 F5:4|E5:3 D5:1 C#5:4|D5:6 -:2',drum:'k.......'},
 village:{bpm:112,len:6,lead:'flute',arp:'harp',pat:[0,2,1,2,3,2],
  chords:'F C Dm Bb F Bb C F Dm Am Bb F Gm Dm Bb C',
  mel:'A4:2 C5:2 F5:2|E5:3 D5:1 C5:2|D5:2 F5:2 A5:2|G5:3 F5:1 D5:2|C5:2 F5:2 A5:2|Bb5:3 A5:1 G5:2|G5:2 E5:2 C5:2|F5:4 -:2|A5:3 G5:1 F5:2|E5:4 C5:2|D5:2 Bb4:2 D5:2|C5:4 A4:2|Bb4:2 D5:2 G5:2|F5:3 E5:1 D5:2|D5:2 F5:2 Bb5:2|G5:4 -:2',drum:'k.h.h.'},
 marsh:{bpm:68,len:8,lead:'reed',arp:'harp',pat:[0,-1,2,-1,3,-1,1,-1],
  chords:'Em Em F Em Am Em F B Em Em F Em Am G B Em',
  mel:'E4:6 F4:2|G4:4 E4:4|A4:3 G4:1 F4:4|E4:6 -:2|C5:4 B4:2 A4:2|B4:4 G4:4|A4:2 G4:2 F4:4|D#4:6 -:2|B4:6 C5:2|B4:4 G4:4|C5:3 A4:1 F4:4|E4:8|A4:2 C5:2 E5:4|D5:3 B4:1 G4:4|F#4:4 D#4:4|E4:6 -:2',drum:'b....b..'},
 boss:{bpm:152,len:8,lead:'brass',arp:'pulse',pat:[0,0,2,0,3,0,2,1],drive:true,
  chords:'Cm Cm Ab Bb Cm Cm Ab G Fm Cm Db G Fm Ab G G',
  mel:'C5:3 D5:1 Eb5:2 C5:2|G5:6 F5:1 Eb5:1|Eb5:3 C5:1 Ab4:4|Bb4:2 D5:2 F5:4|C5:3 D5:1 Eb5:2 G5:2|C6:6 Bb5:1 G5:1|Ab5:3 G5:1 F5:2 Eb5:2|D5:4 B4:4|Ab5:4 F5:2 C5:2|G5:4 Eb5:4|F5:3 Eb5:1 Db5:4|D5:2 G4:2 B4:2 D5:2|F5:2 Ab5:2 C6:4|C6:3 Bb5:1 Ab5:2 Eb5:2|D5:2 Eb5:2 F5:2 D5:2|G5:6 -:2',drum:'k.s.kks.'},
 forest:{bpm:92,len:8,lead:'reed',arp:'harp',pat:[0,2,1,2,3,2,1,2],
  chords:'Am Am F G Am C F E F G Am Em F Dm E Am',
  mel:'A4:3 B4:1 C5:4|E5:4 D5:2 C5:2|A4:4 C5:2 F5:2|D5:6 B4:2|A4:3 B4:1 C5:4|G5:4 E5:4|F5:3 E5:1 C5:4|B4:4 G#4:4|A5:4 F5:4|G5:3 F5:1 D5:4|E5:4 C5:2 A4:2|B4:6 -:2|C5:2 F5:2 A5:4|F5:3 E5:1 D5:4|E5:2 D5:2 B4:2 G#4:2|A4:6 -:2',drum:'k..hk.h.'},
 title:{bpm:88,len:8,lead:'brass',arp:'harp',pat:[0,1,2,3,2,1,2,1],
  chords:'Dm Bb C Dm Gm Dm A A F C Dm Bb Gm Dm A Dm',
  mel:'D5:4 A4:2 D5:2|F5:4 E5:2 D5:2|E5:3 D5:1 C5:4|A4:6 -:2|Bb4:2 D5:2 G5:4|F5:3 E5:1 D5:4|E5:4 C#5:4|A4:6 -:2|A5:4 F5:2 C5:2|G5:3 F5:1 E5:4|F5:2 E5:2 D5:4|D5:2 F5:2 Bb5:4|Bb5:3 A5:1 G5:4|A5:4 F5:4|E5:2 F5:2 E5:2 C#5:2|D5:6 -:2',drum:'k...k...'},
 victory:{bpm:120,len:8,lead:'brass',arp:'harp',pat:[0,1,2,3,2,1,2,1],
  chords:'D G A D Bm Em A D',
  mel:'D5:2 F#5:2 A5:4|B5:3 A5:1 G5:4|E5:2 A5:2 C#6:4|D6:6 -:2|D6:3 C#6:1 B5:4|G5:2 B5:2 E6:4|C#6:3 B5:1 A5:4|D6:6 -:2',drum:'k.s.k.s.'}
};
function compile(tr){
 const e=60/tr.bpm/2,ev=[],bars=tr.mel.split('|'),ch=tr.chords.split(' ');
 if(bars.length!==ch.length)throw Error('bar count '+bars.length+' vs '+ch.length);
 bars.forEach((b,i)=>{
  const t0=i*tr.len*e,c=chord(ch[i]);let p=0;
  b.split(' ').forEach(x=>{const [n,l]=x.split(':');if(n!=='-')ev.push({t:t0+p*e,d:l*e,i:tr.lead,n:midi(n),v:.2});p+=+l;});
  if(p!==tr.len)throw Error('bar '+(i+1)+' has '+p);
  const root=c[0]%12,low=36+(root<0?root+12:root);
  if(tr.drive)for(let k=0;k<tr.len;k++)ev.push({t:t0+k*e,d:e*.8,i:'bass',n:low+(k%4===3?12:0),v:.3});
  else {ev.push({t:t0,d:e*tr.len*.6,i:'bass',n:low,v:.3});ev.push({t:t0+e*(tr.len-2),d:e*1.8,i:'bass',n:low+7,v:.2});}
  c.forEach(n=>ev.push({t:t0,d:e*tr.len,i:'strings',n:n+(n<5?60:48),v:.05}));
  tr.pat.forEach((k,j)=>{if(k>=0)ev.push({t:t0+j*e,d:e*1.5,i:tr.arp,n:(k===3?c[0]+12:c[k])+60,v:tr.drive?.05:.11});});
  [...tr.drum].forEach((k,j)=>{if(k!=='.')ev.push({t:t0+j*e,d:.1,i:k,n:0,v:tr.drive?.5:.25});});
 });
 return {ev:ev.sort((a,b)=>a.t-b.t),length:bars.length*tr.len*e};
}
function create(ctx,dest){
 const G=v=>{const g=ctx.createGain();g.gain.value=v;return g;};
 const out=G(1),lim=ctx.createDynamicsCompressor(),tone=ctx.createBiquadFilter();
 tone.type='lowpass';tone.frequency.value=9500;out.connect(tone);tone.connect(lim);lim.connect(dest||ctx.destination);
 const musicVol=G(1),fxVol=G(1),music=G(.42),fx=G(.8),echo=ctx.createDelay(1),fb=G(.34),wet=G(.3);
 musicVol.connect(out);fxVol.connect(out);music.connect(musicVol);fx.connect(fxVol);echo.delayTime.value=.19;music.connect(echo);echo.connect(fb);fb.connect(echo);echo.connect(wet);wet.connect(musicVol);
 const nb=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),nd=nb.getChannelData(0);let s=7;for(let i=0;i<nd.length;i++){s=(s*16807)%2147483647;nd[i]=s/1073741823.5-1;}
 const live=new Set();
 function voice(to,{type='square',f,f2,t,d,v,a=.005,r=.05,cut,det=0,vib,pluck}){
  const g=G(0),o=type==='noise'?ctx.createBufferSource():ctx.createOscillator();
  if(type==='noise'){o.buffer=nb;o.loop=true;}else{o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);o.detune.value=det;}
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);
  const end=t+Math.max(d,a+.01)+r;
  if(pluck)g.gain.exponentialRampToValueAtTime(.0005,end);
  else{g.gain.setValueAtTime(v,t+Math.max(d,a+.01));g.gain.linearRampToValueAtTime(0,end);}
  let last=o;if(cut){const q=ctx.createBiquadFilter();q.type=cut[0];q.frequency.setValueAtTime(cut[1],t);if(cut[2])q.frequency.exponentialRampToValueAtTime(cut[2],end);o.connect(q);last=q;}
  if(vib){const l=ctx.createOscillator(),lg=G(vib);l.frequency.value=5.2;l.connect(lg);lg.connect(o.detune);l.start(t+.15);l.stop(end);}
  last.connect(g);g.connect(to);o.start(t);o.stop(end+.01);if(to===music)live.add(o);o.onended=()=>{live.delete(o);g.disconnect();};
 }
 const hz=n=>440*2**((n-69)/12);
 const INST={
  flute:(t,d,f,v)=>{voice(music,{type:'triangle',f,t,d:d*.92,v,a:.04,r:.1,vib:9});voice(music,{type:'sine',f:f*2,t,d:d*.9,v:v*.18,a:.05,r:.08});},
  reed:(t,d,f,v)=>voice(music,{type:'square',f,t,d:d*.92,v:v*.65,a:.06,r:.14,vib:8,cut:['lowpass',1100]}),
  brass:(t,d,f,v)=>[-6,6].forEach(det=>voice(music,{type:'sawtooth',f,t,d:d*.88,v:v*.5,a:.02,r:.05,det,cut:['lowpass',3000,1500]})),
  harp:(t,d,f,v)=>voice(music,{type:'triangle',f,t,d,v,pluck:1,r:.3}),
  pulse:(t,d,f,v)=>voice(music,{f,t,d:d*.5,v,pluck:1,cut:['lowpass',3500]}),
  bass:(t,d,f,v)=>{voice(music,{type:'triangle',f,t,d:d*.9,v,r:.08});voice(music,{type:'square',f,t,d:d*.9,v:v*.2,r:.08,cut:['lowpass',500]});},
  strings:(t,d,f,v)=>[-8,8].forEach(det=>voice(music,{type:'sawtooth',f,t,d,v:v*.6,a:.25,r:.35,det,cut:['lowpass',1400]})),
  k:(t,d,f,v)=>voice(music,{type:'sine',f:130,f2:42,t,d:.12,v,pluck:1}),
  s:(t,d,f,v)=>voice(music,{type:'noise',t,d:.1,v:v*.5,pluck:1,cut:['highpass',1200]}),
  h:(t,d,f,v)=>voice(music,{type:'noise',t,d:.03,v:v*.18,pluck:1,cut:['highpass',6000]}),
  b:(t,d,f,v)=>voice(music,{type:'sine',f:190,f2:520,t,d:.09,v:v*.45,pluck:1})};
 const note=(e,t)=>INST[e.i](t,e.d,hz(e.n),e.v);
 let k=1;const BOOST={sword:1.8,crossbow:3.2,fire:1.7,hurt:2.8,kill:2.6,item:1.7,silver:2.2,stairs:2.2,clank:5,slash:1.6,chain:2.4,volley:2.6,ring:1.5,reload:1.6,swap:5,boom:1.5,aim:1.6,click:2.5,step:1.8,step_marsh:1.8};const V=o=>voice(fx,{...o,v:o.v*k});const hit=(n,t)=>{k=BOOST[n]||1;FX[n](t);};
 const FX={
  sword:t=>{V({type:'noise',t,d:.07,v:.35,pluck:1,cut:['bandpass',4500,900]});V({f:210,f2:70,t:t+.05,d:.08,v:.3,pluck:1});},
  crossbow:t=>{V({f:900,f2:160,t,d:.06,v:.25,pluck:1});V({type:'noise',t:t+.02,d:.16,v:.25,pluck:1,cut:['bandpass',2500,700]});},
  fire:t=>{V({type:'noise',t,d:.55,v:.6,a:.05,pluck:1,cut:['lowpass',2600,200]});V({type:'sawtooth',f:160,f2:45,t,d:.4,v:.22,pluck:1,cut:['lowpass',700]});},
  hurt:t=>{V({f:330,f2:95,t,d:.16,v:.3,pluck:1,cut:['lowpass',2200]});V({type:'noise',t,d:.06,v:.25,pluck:1});},
  kill:t=>{V({type:'sawtooth',f:260,f2:38,t,d:.32,v:.3,pluck:1,cut:['lowpass',1600]});V({type:'noise',t:t+.05,d:.22,v:.2,pluck:1,cut:['lowpass',1800,300]});},
  potion:t=>[72,76,79,84].forEach((n,i)=>V({type:'triangle',f:hz(n),t:t+i*.06,d:.12,v:.3,pluck:1,r:.15})),
  item:t=>[79,86].forEach((n,i)=>V({f:hz(n),t:t+i*.07,d:.1+i*.12,v:.16,pluck:1,r:.1})),
  silver:t=>[88,93].forEach((n,i)=>V({f:hz(n),t:t+i*.05,d:.06+i*.16,v:.13,pluck:1})),
  stairs:t=>[0,1,2,3].forEach(i=>V({type:'noise',t:t+i*.13,d:.05,v:.4-i*.07,pluck:1,cut:['lowpass',900-i*150]})),
  warning:t=>[0,.18].forEach(x=>[57,63].forEach(n=>V({type:'sawtooth',f:hz(n),t:t+x,d:.12,v:.17,cut:['lowpass',1800]}))),
  clank:t=>{V({f:620,f2:560,t,d:.05,v:.12,pluck:1});V({f:930,f2:900,t,d:.1,v:.09,pluck:1});},
  slash:t=>{V({type:'noise',t,d:.2,v:.42,a:.03,pluck:1,cut:['bandpass',900,5200]});V({f:300,f2:70,t:t+.1,d:.14,v:.26,pluck:1});},
  chain:t=>{[0,.05,.1,.15].forEach((x,i)=>V({f:1500+i*170,f2:1100,t:t+x,d:.03,v:.09,pluck:1}));V({f:180,f2:60,t:t+.2,d:.12,v:.24,pluck:1});},
  volley:t=>[0,.055,.11].forEach(x=>{V({f:950,f2:170,t:t+x,d:.06,v:.2,pluck:1});V({type:'noise',t:t+x+.02,d:.1,v:.16,pluck:1,cut:['bandpass',2600,800]});}),
  ring:t=>{V({type:'noise',t,d:.7,v:.55,a:.03,pluck:1,cut:['lowpass',500,3800]});V({type:'sawtooth',f:70,f2:240,t,d:.35,v:.24,a:.03,pluck:1,cut:['lowpass',900]});},
  reload:t=>[0,.09].forEach((x,i)=>V({type:'noise',t:t+x,d:.03,v:.3,pluck:1,cut:['bandpass',1500+i*900]})),
  swap:t=>V({type:'triangle',f:900,f2:1900,t,d:.12,v:.16,pluck:1}),
  boom:t=>{V({type:'noise',t,d:.45,v:.5,pluck:1,cut:['lowpass',1500,120]});V({type:'sine',f:120,f2:35,t,d:.35,v:.45,pluck:1});},
  aim:t=>[0,.09].forEach(x=>V({f:740,t:t+x,d:.04,v:.12,pluck:1})),
  bell:t=>[69,76,81.4].forEach((n,i)=>V({type:'sine',f:hz(n),t,d:1.1,v:.24/(i+1),pluck:1,r:.3})),
  roar:t=>{V({type:'sawtooth',f:95,f2:48,t,d:.7,v:.4,a:.08,cut:['lowpass',900,300]});V({type:'noise',t,d:.6,v:.3,a:.08,cut:['lowpass',700,200]});},
  levelup:t=>[67,71,74,79].forEach((n,i)=>V({f:hz(n),t:t+i*.07,d:i===3?.4:.07,v:.15,pluck:1,r:.2})),
  click:t=>V({f:700,f2:520,t,d:.025,v:.1,pluck:1}),
  relic:t=>[62,66,69,74,78,81].forEach((n,i)=>V({type:'triangle',f:hz(n),t:t+i*.08,d:i===5?.7:.15,v:.26,pluck:1,r:.3})),
  death:t=>[62,61,58,50].forEach((n,i)=>V({type:'sawtooth',f:hz(n),t:t+i*.24,d:i===3?1:.22,v:.24,pluck:i===3,cut:['lowpass',1300]})),
  step:t=>{V({type:'noise',t,d:.05,v:.16,pluck:1,cut:['bandpass',700,350]});V({type:'sine',f:110,f2:60,t,d:.04,v:.1,pluck:1});},
  step_marsh:t=>{V({type:'noise',t,d:.09,v:.14,a:.01,pluck:1,cut:['lowpass',1600,300]});V({type:'sine',f:180,f2:420,t:t+.02,d:.05,v:.07,pluck:1});},
  step_forest:t=>[0,.035].forEach(x=>V({type:'noise',t:t+x,d:.03,v:.13,pluck:1,cut:['highpass',2200]})),
  splash:t=>{V({type:'noise',t,d:.5,v:.4,a:.04,pluck:1,cut:['lowpass',3000,250]});V({type:'sine',f:140,f2:60,t,d:.25,v:.25,pluck:1});},
  hiss:t=>V({type:'noise',t,d:.6,v:.22,a:.12,pluck:1,cut:['highpass',3500]}),
  summon:t=>[45,51,57].forEach((n,i)=>V({type:'sawtooth',f:hz(n),f2:hz(n+1),t:t+i*.08,d:.3,v:.16,a:.05,pluck:1,cut:['lowpass',1200]}))};
 // The bed under each place: a low drone, moving air, and now and then a crackle or a drip
 let bed=null;
 function makeBed(name,t){
  const a=AMBIENCE[name],g=G(0),src=[];let s2=11,next=t+.5;const rnd=()=>(s2=(s2*16807)%2147483647)/2147483647;
  g.connect(fxVol);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.4,t+1.2);
  [-4,4].forEach(det=>{const o=ctx.createOscillator(),v=G(a.drone[1]);o.type='triangle';o.frequency.value=a.drone[0];o.detune.value=det;o.connect(v);v.connect(g);src.push(o);});
  const n=ctx.createBufferSource(),q=ctx.createBiquadFilter(),v=G(a.air[1]);n.buffer=nb;n.loop=true;q.type='lowpass';q.frequency.value=a.air[0];n.connect(q);q.connect(v);v.connect(g);src.push(n);
  src.forEach(o=>o.start(t));
  const schedule=until=>{while(next<until){
    if(a.pop==='crackle'){const c=1+Math.floor(rnd()*4);for(let i=0;i<c;i++)voice(g,{type:'noise',t:next+i*(.02+rnd()*.07),d:.012,v:.04+rnd()*.07,pluck:1,r:.02,cut:['highpass',1800+rnd()*2500]});}
    else{const f=500+rnd()*500;voice(g,{type:'sine',f,f2:f*1.9,t:next,d:.07,v:.05+rnd()*.04,pluck:1,r:.12});}
    next+=a.every*(.4+rnd()*1.2);}};
  return {g,src,schedule};
 }
 let bedTimer=null;
 function ambience(name){
  clearInterval(bedTimer);bedTimer=null;
  if(bed){const old=bed,t=ctx.currentTime;old.g.gain.cancelScheduledValues(t);old.g.gain.setTargetAtTime(0,t,.15);old.src.forEach(o=>o.stop(t+.8));setTimeout(()=>old.g.disconnect(),1000);bed=null;}
  if(!AMBIENCE[name])return;
  bed=makeBed(name,ctx.currentTime+.05);
  const step=()=>bed.schedule(ctx.currentTime+.6);step();bedTimer=setInterval(step,150);
 }
 let timer=null;
 function stop(){clearInterval(timer);timer=null;const t=ctx.currentTime;music.gain.cancelScheduledValues(t);music.gain.setTargetAtTime(0,t,.03);const old=[...live];setTimeout(()=>old.forEach(o=>{try{o.stop();}catch(e){}}),150);}
 function play(name){stop();const c=compile(TRACKS[name]);let i=0,base=ctx.currentTime+.3;music.gain.setValueAtTime(.42,base-.02);
  const step=()=>{while(base+c.ev[i].t<ctx.currentTime+.6){const at=base+c.ev[i].t;if(at>=ctx.currentTime)note(c.ev[i],at);if(++i===c.ev.length){i=0;base+=c.length;}}};
  step();timer=setInterval(step,120);}
 return {play,stop,ambience,renderAmbience:(n,dur)=>makeBed(n,0).schedule(dur),sfx:(n,wait)=>hit(n,ctx.currentTime+.02+(wait||0)),setVolumes:(m,f)=>{musicVol.gain.value=m;fxVol.gain.value=f;},names:Object.keys(FX),out,renderAll:(n,t=0)=>{const c=compile(TRACKS[n]);c.ev.forEach(e=>note(e,t+e.t));},sfxAt:hit};
}

// drone: [Hz, level]; air: [lowpass Hz, level]; pop: what breaks the quiet, about every N seconds
const AMBIENCE = {
 dungeon:{drone:[55,.07],air:[260,.05],pop:'crackle',every:1.1},
 marsh:{drone:[49,.07],air:[500,.05],pop:'drip',every:1.8},
 forest:{drone:[65,.045],air:[900,.06],pop:'crackle',every:.7},
 village:{drone:[73,.025],air:[350,.03],pop:'crackle',every:.5},
 house:{drone:[82,.025],air:[420,.025],pop:'crackle',every:2.2}
};
// Which bed and which footstep a place has; a boss floor keeps its own area's
function placeFor(track, floor) {
 if (floor > 12 && track !== 'village') return AMBIENCE[track] || track === 'boss' ? 'house' : null;
 if (track === 'boss') return floor >= 10 ? 'forest' : floor >= 6 ? 'marsh' : 'dungeon';
 return AMBIENCE[track] ? track : null;
}

// ---- Which sound goes with what happened in a turn (pure, no audio needed) ----
const EVENT_SFX = {
 player_shoot:'crossbow', fire_cone:'fire', blade_swap:'swap', descend:'stairs', levelup:'levelup', death:'death',
 slinger_aim:'aim', toad_aim:'aim', bounty_aim:'aim', wisp_mark:'aim',
 root_warn:'warning', ferry_hook_aim:'warning', flood_warn:'warning', smith_slam_warn:'warning', smith_shackle_aim:'warning',
 root_snap:'boom', gas_explode:'boom', wisp_burst:'boom', smith_slam:'boom', trough_burst:'boom',
 office_mark:'warning', office_blow:'boom', copyist_order:'aim', wax_seal:'clank', wax_crack:'silver', paper_ignite:'fire',
 bell_ring:'bell', captain_order:'warning', boss_phase2:'roar',
 grass_ignite:'fire', flood_resolve:'splash', gas_rise:'hiss', summon:'summon'
};
// What the player did sounds at once; what the monsters answer comes a moment later.
const DELAY = {hurt:.12, aim:.2, warning:.2, boom:.1, bell:.15, roar:.25, kill:.06, relic:.3, item:.05, levelup:.25, death:.2};
// Quiet things give way when a lot happens in one turn.
const ORDER = ['death','relic','warning','roar','hurt','boom','splash','summon','hiss','bell','levelup','kill','ring','slash','volley','chain','fire','crossbow','clank','sword','silver','stairs','aim','potion','item','reload','swap','step'];
const MAX_PER_TURN = 5;
function soundsForTurn(events, action, acted) {
 const got = new Set(), list = events || [];
 list.forEach((e, i) => {
  if (EVENT_SFX[e.type]) got.add(EVENT_SFX[e.type]);
  else if (e.type === 'player_attack') {
   const hit = list.slice(i + 1).find(x => x.type === 'monster_hit' && x.monsterId === e.monsterId);
   got.add(hit && hit.effective !== false ? 'sword' : 'clank');
  }
  else if (e.type === 'skill_used') got.add(e.skill);
  else if (e.type === 'player_hit') got.add('hurt');
  else if (e.type === 'monster_die') { got.add('kill'); if (e.isBoss) got.add('relic'); }
  else if (e.type === 'pickup') got.add(e.itemType === 'gear' ? 'relic' : 'item');
 });
 if (acted && action) {
  if (action.type === 'move' && !got.has('sword') && !got.has('clank') && !got.has('stairs')) got.add('step');
  if (action.type === 'potion') got.add('potion');
  if (action.type === 'oil') got.add('swap');
  if (action.type === 'crossbow' && !got.has('crossbow')) got.add('reload');
 }
 if (got.has('death')) got.delete('hurt');
 if (got.has('volley')) got.delete('crossbow');
 return ORDER.filter(n => got.has(n)).slice(0, MAX_PER_TURN).map(name => ({name, wait: DELAY[name] || 0}));
}
const AREA_TRACK = {drowned_marsh:'marsh', ash_forest:'forest'};
function trackFor(state, onTitle, area) {
 if (onTitle || !state) return 'title';
 if (state.status === 'dead') return null;
 if (state.status === 'victory') return 'victory';
 if (state.status === 'village' || state.status === 'route') return 'village';
 if (state.isTutorial || !area) return 'dungeon';
 if (area.bossKind && state.floor === area.lastFloor) return 'boss';
 return AREA_TRACK[area.id] || 'dungeon';
}

// ---- The game's one player. Browsers allow sound only after a click or key press. ----
let ctx = null, synth = null, want = null, playing = null, place = null, bedded = null, settings = {on:true, volume:100, music:60, fx:60};
const level = v => (v / 60) * (settings.volume / 100);
function apply() {
 if (!synth) return;
 synth.setVolumes(settings.on ? level(settings.music) : 0, settings.on ? level(settings.fx) : 0);
 const air = settings.on && settings.fx > 0 && settings.volume > 0 ? place : null;
 if (air !== bedded) { bedded = air; synth.ambience(air); }
 const next = settings.on && settings.music > 0 && settings.volume > 0 ? want : null;
 if (next === playing) return;
 playing = next;
 if (next) synth.play(next); else synth.stop();
}
function unlock() {
 const AC = root.AudioContext || root.webkitAudioContext;
 if (!AC || !settings.on || (root.document && root.document.hidden)) return;
 try {
  if (!ctx) { ctx = new AC(); synth = create(ctx); }
  if (ctx.state === 'suspended') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  apply();
 } catch (err) { ctx = synth = null; }
}
function setSettings(next) { settings = {on:!!next.on, volume:next.volume, music:next.music, fx:next.fx}; apply(); }
function setTrack(name, floor) {
 const next = placeFor(name, floor);
 if (name !== want || next !== place) { want = name; place = next; apply(); }
}
function sfx(name, wait) { if (synth && settings.on && settings.fx > 0 && ctx.state === 'running') synth.sfx(name, wait); }
function playTurn(events, action, acted) { soundsForTurn(events, action, acted).forEach(x => sfx(x.name === 'step' && (place === 'marsh' || place === 'forest') ? 'step_' + place : x.name, x.wait)); }
function onHidden(hidden) { if (!ctx) return; if (hidden) ctx.suspend(); else if (settings.on) ctx.resume(); }

NS.Sound = {create, compile, TRACKS, AMBIENCE, placeFor, EVENT_SFX, DELAY, ORDER, MAX_PER_TURN, soundsForTurn, trackFor, unlock, setSettings, setTrack, sfx, playTurn, onHidden,
 debug: () => ({want, playing, place, bedded, state: ctx ? ctx.state : 'none', settings})};
if (typeof module !== 'undefined' && module.exports) module.exports = NS.Sound;
})(typeof globalThis !== 'undefined' ? globalThis : window);
