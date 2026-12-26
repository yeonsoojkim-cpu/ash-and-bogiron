// Headless bot: plays whole runs by simple rules, one process per call. Start it through sim.js.
// It measures difficulty between versions; it is no guide to how good a real player is.
// Everything it does is seeded per run, so one seed always replays the same way.
const vm=require('vm'),fs=require('fs');const [dir,N,mode]=[process.argv[2],+process.argv[3],process.env.PICK||''];const BOW=process.argv[4]==='bow',DODGE=process.argv[5]!=='nododge',FROM=+(process.argv[6]||0);
globalThis.window=globalThis;
const mods=[...fs.readFileSync(dir+'/index.html','utf8').matchAll(/src\/([a-z0-9-]+)\.js/g)].map(m=>m[1]).filter(f=>!/app|renderer|sprite|sound|decor|shoreline|cutscene-art|tutorial/.test(f));for(const f of mods)vm.runInThisContext('(function(module){'+fs.readFileSync(dir+'/src/'+f+'.js','utf8')+'\n})()');
const NS=AshBogiron,E=NS.Engine,M=NS.MapGen;const MM=NS.Content.MONSTERS;eval(process.env.TUNE||'');const D=[[1,0],[-1,0],[0,1],[0,-1]];
const mdist=(m,x,y)=>{const s=m.size||1;return Math.max(m.x-x,0,x-m.x-s+1)+Math.max(m.y-y,0,y-m.y-s+1)};
const vis=(s,m)=>E.isMonsterVisible?E.isMonsterVisible(s,m):E.isVisible(s,m.x,m.y);
const BF=s=>s.floor===5||s.floor===9||s.floor===12||s.floor===15;let rs=1;const rnd=()=>(rs=(rs*48271)%2147483647)/2147483647;
function path(s,goal,avoid,thru){const DD=rnd()<.5?D:D.slice().reverse();if(rnd()<.3)DD===D||DD.push(DD.shift());const p=s.player,mp=s.map,w=mp.width,prev=new Map([[p.y*w+p.x,null]]),q=[[p.x,p.y]];
 while(q.length){const [x,y]=q.shift();if((x!==p.x||y!==p.y)&&goal(x,y)){let k=y*w+x,l=k;while(prev.get(k)!==null){l=k;k=prev.get(k)}return[l%w-p.x,(l/w|0)-p.y]}
 for(const[a,b]of DD){const nx=x+a,ny=y+b,k=ny*w+nx;if(prev.has(k)||(NS.Props&&NS.Props.solidAt(mp,nx,ny))||(s.floor>5&&s.floor<10&&!thru&&mp.tiles[k]===M.TILE.WATER&&!p.gear.includes('waders'))||!M.isWalkableTile(mp.tiles[k])||(!thru&&E.monsterAt(s,nx,ny))||(avoid&&avoid(nx,ny)))continue;prev.set(k,y*w+x);q.push([nx,ny])}}return null}
let LK='',SAME=0,WIN=[],COM=0,COMS=0;function stalled(s){const k=s.floor+'|'+s.map.items.length+'|'+s.map.monsters.length+'|'+s.map.monsters.reduce((a,m)=>a+m.hp,0)+'|'+s.player.level;WIN.push([k,s.player.x+','+s.player.y]);if(WIN.length>40)WIN.shift();if(k!==LK){LK=k;SAME=0}else SAME++;if(SAME>=150){SAME=0;return true}return WIN.length===40&&WIN.every(q=>q[0]===k)&&new Set(WIN.map(q=>q[1])).size<=12}
// Which things on the floor the bot walks up to, and what it picks there. SKIP=kind,kind leaves some alone
const SKIP=(process.env.SKIP||'').split(',');const tried={};
function wantProp(s,ms){return NS.Props.list(s.map).find(q=>!q.used&&!SKIP.includes(q.kind)&&!tried[s.seed+s.floor+q.id]&&BOTWANT(s,q))||null}
function BOTWANT(s,q){const p=s.player,h=p.hp/p.maxHp;if(q.kind==='bog_post')return false;if(['trapdoor','audit_desk','cedar_drawer','dead_drawer','filing_cage'].includes(q.kind))return true;const CU=NS.Curios&&NS.Curios.CONFIG.kinds[q.kind];if(CU)return process.env.CURIO!=='0'&&h>.5&&!(CU.needsTox&&p.toxicity<20);if(q.kind==='scale')return h>+(process.env.SCALEHP||.5);if(q.kind==='marfa')return h>.6;if(q.kind==='fare')return (p.coins||0)>=+(process.env.FAREMIN||0);if(q.kind==='captive')return process.env.CAPT==='key'?!!s.story.captainDead:p.potions>0;return false}
function BOTPICK(s,o){if(process.env.RELIC&&/drawer/.test(o.kind)){const k=o.choices.findIndex(c=>c.gearId===process.env.RELIC);if(k>=0)return k}if(NS.Curios&&NS.Curios.CONFIG.kinds[o.kind]){const g=process.env.CURIO==='gamble';return !g&&!o.choices[0].disabled?0:o.choices[1].disabled?-1:1}if(o.kind==='captive'&&process.env.CAPT==='key')return 1;const i=o.choices.findIndex(c=>!c.disabled);return i}
function act(s){if(COM>0)COM--;else if(stalled(s)){COM=60;COMS++;WIN=[]}const p=s.player,st=E.getStats(p),ms=s.map.monsters.filter(m=>m.hp>0&&vis(s,m));
 const tr=new Set();for(const r of s.pendingRoots)for(const t of (r.tiles||[r]))tr.add(t.x+','+t.y);
 if(DODGE)for(const a of s.pendingAims||[])for(const t of a.tiles)tr.add(t.x+','+t.y);for(const b of s.pendingBursts||[])for(const t of b.tiles)tr.add(t.x+','+t.y);const FR=NS.ForestRules,mp0=s.map;if(FR&&mp0.fire)for(let y=p.y-7;y<=p.y+7;y++)for(let x=p.x-9;x<=p.x+9;x++)if(FR.hasFireAt(mp0,x,y)||FR.willGrassCatchAt(mp0,x,y))tr.add(x+','+y);
 if(mp0.office){for(const q of mp0.office.shelves.concat(mp0.office.stacks))if(q.burn)for(const[a,b]of D)tr.add((q.x+a)+','+(q.y+b))}
 const bad=(x,y)=>tr.has(x+','+y);const W=M.TILE.WATER,inW=s.map.tiles[p.y*s.map.width+p.x]===W;
 if(!COM&&bad(p.x,p.y)&&!p.rootedTurns){const d=path(s,(x,y)=>!bad(x,y));if(d)return{type:'move',dx:d[0],dy:d[1]}}
 if(p.hp<p.maxHp*.45&&p.potions&&p.toxicity+st.potionTox<=st.toxThreshold+15)return{type:'potion'};
 if(COM&&!ms.some(m=>mdist(m,p.x,p.y)===1)){const boss=mp0.monsters.find(m=>m.isBoss),T=M.TILE.STAIRS;if(!BF(s)&&mp0.tiles[p.y*mp0.width+p.x]===T)return{type:'stairs'};const g=BF(s)?(x,y)=>boss&&mdist(boss,x,y)===1:(x,y)=>mp0.tiles[y*mp0.width+x]===T;const d=COMS%2===0&&path(s,g,null,true)||path(s,g,bad)||path(s,g)||path(s,g,null,true);if(d)return{type:'move',dx:d[0],dy:d[1]}}
 const sm=ms.find(m=>m.kind==='smith');if(process.env.LURE!=='0'&&sm&&!(sm.cooledTurns>0)&&!p.rootedTurns){const near=(x,y)=>mp0.troughs.some(t=>!(t.refillTurns>0)&&Math.max(Math.abs(t.x-x),Math.abs(t.y-y))===1);if(!near(p.x,p.y)&&!(s.pendingBursts||[]).length){const d=path(s,(x,y)=>near(x,y),bad);if(d)return{type:'move',dx:d[0],dy:d[1]}}}
 if(process.env.SKILL==='1'){const q=NS.Skills.getStatus(s,E);if(q&&!q.reason){const T=q.aim.targets,d=mdist(T[0],p.x,p.y),bs=T.some(m=>m.isBoss);if(q.id==='chain'?(!T[0].isBoss&&(d>1||p.stamina>=6)):(T.length>=2||(bs&&p.stamina>=q.cost+3)))return{type:'skill'}}}
 if(mp0.vigil&&mp0.vigil.on){const gs=ms.filter(m=>m.guest),far=m=>Math.min(...mp0.vigil.candles.filter(c=>c.lit).map(c=>Math.abs(c.x-m.x)+Math.abs(c.y-m.y)));const g=gs.sort((a,b)=>far(a)-far(b))[0];if(g){if(p.blade!=='silver')return{type:'swap_blade',blade:'silver'};if(mdist(g,p.x,p.y)>1){const d=path(s,(x,y)=>mdist(g,x,y)===1,bad);if(d)return{type:'move',dx:d[0],dy:d[1]}}else for(const[a,b]of D)if(E.monsterAt(s,p.x+a,p.y+b)===g)return{type:'move',dx:a,dy:b}}}
 const adj=ms.filter(m=>mdist(m,p.x,p.y)===1).sort((a,b)=>a.hp-b.hp);const boss=ms.find(m=>m.isBoss);
 const sl=ms.filter(m=>m.kind==='slinger'||m.kind==='bounty').sort((a,b)=>mdist(a,p.x,p.y)-mdist(b,p.x,p.y))[0];
 if(BOW&&!p.crossbowLoaded&&p.bolts&&!ms.some(m=>mdist(m,p.x,p.y)<=3&&m.awake))return{type:'crossbow'};
 if(BOW&&p.crossbowLoaded){for(let i=1;i<=st.crossbowRange;i++){const x=p.x+p.facing.dx*i,y=p.y+p.facing.dy*i;if(!M.isWalkableTile(s.map.tiles[y*s.map.width+x]))break;const q=E.monsterAt(s,x,y);if(q&&!q.intangibleTurns){if(i>1||q.isBoss)return{type:'crossbow'};break}}}
 const t=adj[0]||ms.slice().sort((a,b)=>mdist(a,p.x,p.y)-mdist(b,p.x,p.y))[0];
 if(t&&p.stamina>=st.fireCost&&!inW&&!(FR&&FR.wouldFireCatchNearPlayer(s))&&!(t.kind==='hound')&&!(t.kind==='smith'&&!t.cooledTurns)&&!(NS.MarshRules&&NS.MarshRules.wouldFireHurtPlayerWithGas(s))){const hit=new Set(E.getFireConeTiles(s).map(c=>E.monsterAt(s,c.x,c.y)).filter(m=>m&&!m.intangibleTurns&&m.elite!=='smoldering'&&!(FR&&FR.isFireImmune&&FR.isFireImmune(m))).map(m=>m.id));if(hit.size>=2||(hit.size&&(boss||p.stamina>=st.fireCost+3)))return{type:'fire'}}
 if(mp0.office&&p.stamina>=st.fireCost&&E.getFireConeTiles(s).some(c=>mp0.office.stacks.some(q=>!q.burn&&!q.gone&&q.x===c.x&&q.y===c.y)))return{type:'fire'};
 if(t){const want=t.category==='beast'||(s.floor>12&&t.category==='human')?'steel':'silver';if(mdist(t,p.x,p.y)<=2&&p.blade!==want)return{type:'swap_blade',blade:want};
  if(boss&&p.blade==='silver'&&p.oils&&!p.oilCharges.silver&&mdist(boss,p.x,p.y)<=3)return{type:'oil'}}
 if(adj[0]){for(const[a,b]of D)if(E.monsterAt(s,p.x+a,p.y+b)===adj[0])return{type:'move',dx:a,dy:b}}
 if(t&&!(t.fleeing)){if(mdist(t,p.x,p.y)===2&&!t.isBoss&&t.kind!=='slinger'&&t.kind!=='wisp'&&t.kind!=='toad'&&t.kind!=='bounty')return{type:'wait'};if(t.isBoss||mdist(t,p.x,p.y)<=6){const d=path(s,(x,y)=>mdist(t,x,y)===1,bad);if(d)return{type:'move',dx:d[0],dy:d[1]}}}
 if(!ms.length&&(p.stamina<st.maxStamina&&BF(s)&&p.toxicity>0))return{type:'wait'};
 const R=mp0.strongroom;if(R&&!R.taken&&p.oils>0){if(p.y===R.y+1&&p.x>=R.x&&p.x<R.x+4)return{type:'move',dx:0,dy:-1};const g=path(s,(x,y)=>y===R.y+1&&x>=R.x&&x<R.x+4,bad);if(g)return{type:'move',dx:g[0],dy:g[1]}}
 if(mp0.vigil&&mp0.vigil.on&&!ms.length)return{type:'wait'};
 const it=s.map.items.filter(i=>i.type!=='bolts'||(BOW&&(i.boltType&&i.boltType!=='normal'?p[i.boltType==='fire'?'boltsFire':'boltsBarbed']<9:p.bolts<10)));let d=it.length&&path(s,(x,y)=>it.some(i=>i.x===x&&i.y===y),bad);if(d)return{type:'move',dx:d[0],dy:d[1]};
 const P=NS.Props&&wantProp(s,ms);if(P){if(mdist(P,p.x,p.y)===1)return{type:'move',dx:P.x-p.x,dy:P.y-p.y};const g=path(s,(x,y)=>Math.abs(x-P.x)+Math.abs(y-P.y)===1,bad);if(g)return{type:'move',dx:g[0],dy:g[1]}}
 if(!BF(s)){if(s.map.tiles[p.y*s.map.width+p.x]===M.TILE.STAIRS)return{type:'stairs'};d=path(s,(x,y)=>s.map.tiles[y*s.map.width+x]===M.TILE.STAIRS)}
 else{const b=s.map.monsters.find(m=>m.isBoss);d=b&&path(s,(x,y)=>mdist(b,x,y)===1,bad)}
 if(!d)d=path(s,!BF(s)?(x,y)=>s.map.tiles[y*s.map.width+x]===M.TILE.STAIRS:(x,y)=>{const b=s.map.monsters.find(m=>m.isBoss);return mdist(b,x,y)===1},null,true);
 return d?{type:'move',dx:d[0],dy:d[1]}:{type:'wait'}}

const stuckRuns=[],rooms={},gearN=[],deep=[],setsF={};const F={},add=(f,k,v)=>{const q=F[f]=F[f]||{n:0};q[k]=(q[k]||0)+v};let runs=0,win=0,perkEmpty=0,spent=0;const lvEnd=[],turnsEnd=[];
for(let i=+(process.env.FROM||0);i<N;i++){WIN=[];COM=0;COMS=0;LK='';SAME=0;/*seeded*/rs=[...((process.env.PRE||'s')+'-'+i)].reduce((h,c)=>(h*31+c.charCodeAt(0))%2147483646,7)+1;let s=E.createGame((process.env.PRE||'s')+'-'+i,{unlocked:['kit_swordsman','kit_firekeeper','kit_crossbowman'],kit:process.env.KIT||'prisoner',trapdoor:process.env.ACT4==='1',difficulty:process.env.DIFF});let lt=0,lk=0;runs++;let last=1;let fs0={hp:42};
for(let k=0;k<4500&&!['dead','victory'].includes(s.status);k++){
if(s.status==='shrine2'){for(const c of [i%3,2,0])if(E.chooseShrine2(s,c,0).ok&&s.status!=='shrine2')break;if(s.status==='shrine2')E.chooseShrine2(s,0);continue}
if(s.status==='strongroom'){const o=s.map.strongroom.relics,best='whetstone_gloves,boarhide_vest,bog_lantern,ash_cloak,charcoal_ward,flint_ring,salt_charm,silver_medallion,bog_boots,quenched_tongs,beaked_mask,waders'.split(',');const c=process.env.CHOICE==='best'?o.map((x,k)=>[best.indexOf(x),k]).sort((a,b)=>a[0]-b[0])[0][1]:i%o.length;const q=E.chooseStrongroom(s,c);if(!q.ok)throw Error(q.reason);rooms[s.floor]=(rooms[s.floor]||0)+1;continue}
if(s.status==='prop'){const o=NS.Props.getOffer(s);tried[s.seed+s.floor+o.id]=1;const c=BOTPICK(s,o);add('prop',o.kind+(c<0?' left':' '+o.choices[c].id),1);if(c<0||!E.stepTurn(s,{type:'prop',index:c}).acted)NS.Props.leave(s);continue}
if(s.status==='waypoint'){E.chooseWaypoint(s,i%3);continue}
if(s.status==='levelup'){const L=s.pendingPerks.length;if(!L)perkEmpty++;E.choosePerk(s,0);continue}
if(s.status==='village'){add('village','n',1);add('village','coins',s.player.coins);const V=NS.Village;if(process.env.UP&&NS.Skills.getOffer)NS.Skills.chooseUpgrade(s,+process.env.UP[NS.Skills.getOffer(s).tier]);V.buyShopItem(s,'inn_rest');for(const id of 'steel_edge,armour_plate,shop_potion,shop_potion,shop_barbed_bolts'.split(','))V.buyShopItem(s,id);add('village','left',s.player.coins);V.leaveVillage(s,{route:(process.env.ROUTE||'ss')[s.floor===5?0:1]==='r'?'risky':'safe'});continue}
const f=s.floor,g=s.player.gear.length,l=s.player.level,po=s.player.potions;const a=act(s);const t0=s.turns;const e=E.stepTurn(s,a);if(!e.acted)E.stepTurn(s,{type:'wait'});
add(f,'turns',s.turns-t0);if(a.type==='potion')add(f,'potUsed',1);if(a.type==='skill')add(f,'skill',1);if(a.type==='fire')add(f,'fire',1);if(a.type==='crossbow')add(f,'bow',1);if(a.type==='swap_blade')add(f,'swap',1);
if(s.player.gear.length>g)add(f,'gear',s.player.gear.length-g);add(f,'lv',s.player.level-l);for(const v of e.events)if(v.type==='player_hit')add(f,'dmg',v.amount);
if(s.status==='dead')add(f,'dead',1);
if(s.map.vigil&&!s.map.vigil.on&&s.story.vigil&&f===7&&!tried[s.seed+'v']){tried[s.seed+'v']=1;add('prop','vigil lit '+(s.story.rested||0),1)}
if(s.floor!==f||s.status==='village'||s.status==='victory'){add(f,'n',1);add(f,'hpEnd',s.player.hp/s.player.maxHp);add(f,'pots',s.player.potions);add(f,'lvl',s.player.level)}}
deep.push(s.floor);if(!['dead','victory'].includes(s.status))stuckRuns.push((process.env.PRE||'s')+'-'+i+' floor '+s.floor);gearN.push(s.player.gear.length);if(s.floor>=10||s.status==='victory'){setsF[s.player.gear.slice().sort().join()]=1}turnsEnd.push(s.turns);if(s.status==='victory'){win++;lvEnd.push(s.player.level)}}
console.log('JSON'+JSON.stringify({stuck:stuckRuns,win,runs,deep,gearN,rooms,sets:Object.keys(setsF),by:F}));if(0)console.log('runs',runs,'win',win,'avg turns win/all',turnsEnd.reduce((a,b)=>a+b)/N|0,'lvl at win',(lvEnd.reduce((a,b)=>a+b,0)/lvEnd.length).toFixed(1),'levelups without perks',perkEmpty);
for(const f in F){const q=F[f];const o={cleared:q.n,dead:q.dead||0};for(const k of ['turns','dmg','potUsed','fire','bow','swap','skill','gear','lv'])o[k]=+(((q[k]||0)/((q.n||0)+(q.dead||0)||1)).toFixed(1));for(const k of ['hpEnd','pots','lvl','coins','left'])if(q[k]!==undefined)o[k]=+(q[k]/q.n).toFixed(2);console.log(f.padEnd(8),JSON.stringify(o))}
