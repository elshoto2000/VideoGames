(() => {
  'use strict';
  const host = document.getElementById('simon-game-container');
  if (!host || host.dataset.tycoonReady) return;
  host.dataset.tycoonReady = 'true';

  const SAVE_KEY = `michi_city_tycoon_v2_${(window.ARCADE_USER || 'jugador').toLocaleLowerCase()}`;
  const W = 1100, H = 620;
  const places = [
    { id:'cafe', name:'Café Michi', icon:'☕', color:'#f4a66d', roof:'#d97955', cost:0, income:2, x:260, y:330, w:175, h:155, desc:'Café y pastelitos' },
    { id:'bakery', name:'Panadería Miau', icon:'🥐', color:'#f2d17d', roof:'#e9a94e', cost:850, income:8, x:535, y:300, w:170, h:180, desc:'Pan recién horneado' },
    { id:'park', name:'Parque Gatuno', icon:'🌳', color:'#b7db8e', roof:'#80b875', cost:2400, income:22, x:820, y:328, w:178, h:155, desc:'Diversión y visitantes' },
    { id:'market', name:'Mercadito', icon:'🛍️', color:'#f3a6bc', roof:'#d7769d', cost:6000, income:55, x:400, y:160, w:165, h:145, desc:'Compras para el barrio' },
    { id:'hotel', name:'Hotel Bigotes', icon:'🏨', color:'#9ec9ed', roof:'#699ac8', cost:14000, income:120, x:700, y:145, w:185, h:155, desc:'Descanso de lujo' }
  ];
  const fresh = () => ({ cash:420, lifetime:0, level:1, places:{ cafe:{built:true,level:1} }, last:Date.now(), clicks:0, paused:false });
  let state;
  try {
    const s=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');
    state=s&&s.places?{...fresh(),...s,places:{...fresh().places,...s.places}}:fresh();
  } catch (_) { state=fresh(); }
  let canvas,ctx, last=performance.now(), lastSave=0, raf=0;
  let cats=Array.from({length:9},(_,i)=>({x:50+i*118,y:493+(i%3)*7,speed:18+(i%4)*7,phase:i*.9,color:['#f3b45b','#fff2dc','#48414d','#db8880','#a5b776'][i%5],dir:i%2?1:-1}));
  let floats=[]; let selected='cafe'; let width=W,height=H, dpr=1, offlineBonus=0;

  const cash=n=>'$'+Math.floor(Math.max(0,n)).toLocaleString('es-MX');
  const built=p=>!!state.places[p.id]?.built;
  const lvl=p=>state.places[p.id]?.level||0;
  const rate=()=>places.reduce((a,p)=>a+(built(p)?p.income*(1+(lvl(p)-1)*.7):0),0)*(1+Math.max(0,state.level-1)*.12);
  const awaySeconds=Math.min(8*60*60,Math.max(0,(Date.now()-Number(state.last||Date.now()))/1000));
  if(awaySeconds>30){offlineBonus=rate()*awaySeconds;state.cash+=offlineBonus;state.lifetime+=offlineBonus;}
  const save=()=>{state.last=Date.now();try{localStorage.setItem(SAVE_KEY,JSON.stringify(state));const e=document.getElementById('mc-save');if(e)e.textContent='● Guardado';}catch(_){}};
  const notify=msg=>{const n=document.getElementById('mc-toast');if(!n)return;n.textContent=msg;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),1800);};
  const roundRect=(c,x,y,w,h,r,fill,stroke)=>{c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}};
  const text=(t,x,y,size,color='#4a3d46',weight=600,align='left')=>{ctx.font=`${weight} ${size}px system-ui, sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(t,x,y);};
  function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));width=canvas.width;height=canvas.height;}
  function drawCloud(x,y,s){ctx.fillStyle='rgba(255,255,255,.64)';ctx.beginPath();ctx.arc(x,y,19*s,0,Math.PI*2);ctx.arc(x+24*s,y-9*s,26*s,0,Math.PI*2);ctx.arc(x+52*s,y,18*s,0,Math.PI*2);ctx.fill();}
  function drawTree(x,y,s=1){ctx.fillStyle='#a66f4f';ctx.fillRect(x-5*s,y-34*s,10*s,37*s);ctx.fillStyle='#5eae79';ctx.beginPath();ctx.arc(x,y-48*s,24*s,0,Math.PI*2);ctx.arc(x-16*s,y-36*s,17*s,0,Math.PI*2);ctx.arc(x+17*s,y-35*s,18*s,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(255,255,255,.2)';ctx.beginPath();ctx.arc(x-8*s,y-53*s,7*s,0,Math.PI*2);ctx.fill();}
  function drawCat(x,y,color,phase=0,scale=1){ctx.save();ctx.translate(x,y+Math.sin(phase)*2);ctx.scale(scale,scale);ctx.fillStyle='rgba(77,76,92,.15)';ctx.beginPath();ctx.ellipse(0,2,13,4,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(0,-10,11,10,0,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(-8,-16);ctx.lineTo(-10,-27);ctx.lineTo(-1,-20);ctx.fill();ctx.beginPath();ctx.moveTo(8,-16);ctx.lineTo(10,-27);ctx.lineTo(1,-20);ctx.fill();ctx.fillStyle='#554450';ctx.beginPath();ctx.arc(-4,-11,1.2,0,Math.PI*2);ctx.arc(4,-11,1.2,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#9d6874';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(-2,-7);ctx.lineTo(0,-6);ctx.lineTo(2,-7);ctx.stroke();ctx.restore();}
  function drawPlace(p,now){const have=built(p), z=have?1+(lvl(p)-1)*.035:1;const w=p.w*z,h=p.h*z,x=p.x-w/2,y=p.y-h/2;
    // little garden tile
    roundRect(ctx,x-18,y+h-6,w+36,30,12,have?'#a5d78c':'#b8d9a0');
    if(!have){roundRect(ctx,x,y+h-80,w,78,13,'#d9dfcf','#adc5a5');ctx.setLineDash([8,7]);ctx.strokeStyle='#8bb990';ctx.strokeRect(x+8,y+h-72,w-16,62);ctx.setLineDash([]);text('TERRENO LIBRE',x+w/2,y+h-42,12,'#718c75',750,'center');text('Construye aquí',x+w/2,y+h-22,11,'#829481',500,'center');return;}
    // building shadow, walls and roof
    ctx.fillStyle='rgba(90,91,108,.16)';ctx.beginPath();ctx.ellipse(x+w/2,y+h+3,w*.64,13,0,0,Math.PI*2);ctx.fill();
    roundRect(ctx,x,y+42,w,h-48,12,p.color,'#fff6df');
    ctx.fillStyle=p.roof;ctx.beginPath();ctx.moveTo(x-9,y+48);ctx.lineTo(x+w/2,y-8);ctx.lineTo(x+w+9,y+48);ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=3;ctx.stroke();
    roundRect(ctx,x+14,y+58,w-28,25,8,'#fff4d8');text(p.name,x+w/2,y+76,Math.max(11,Math.min(15,w/12)),'#594650',750,'center');
    const winY=y+99;for(let i=0;i<2;i++)roundRect(ctx,x+18+i*(w-58)/2,winY,38,39,7,'#a9dcec','#fff8e8');
    roundRect(ctx,x+w/2-18,y+h-40,36,40,8,'#8a655a');
    // awning stripes
    ctx.fillStyle='#fff6dc';for(let i=0;i<6;i++)ctx.fillRect(x+12+i*(w-24)/6,y+85,(w-24)/12,8);
    text(`Nv. ${lvl(p)}`,x+w-29,y+h-10,11,'#fffdf4',800,'center');
    // little sign with earnings
    roundRect(ctx,x+w-42,y-4,68,25,12,'#fffefa','#e8d8d1');text(`+${cash(p.income*(1+(lvl(p)-1)*.7))}/s`,x+w-8,y+13,10,'#6b9d5f',800,'center');
    // sparkle on built venue
    if(have&&Math.sin(now/450+p.x)>0.93){ctx.fillStyle='#fff5a6';ctx.font='18px sans-serif';ctx.fillText('✦',x+w+8,y+36);}
  }
  function draw(){if(!ctx)return;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);ctx.scale(width/W,height/H);
    const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#a7e2ed');sky.addColorStop(.68,'#d7f0d3');sky.addColorStop(1,'#bfe3a6');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
    drawCloud(140+Math.sin(performance.now()/5000)*28,85,.85);drawCloud(670,70,1.05);drawCloud(990,155,.65);
    // distant hills and sun
    ctx.fillStyle='#8ccf9c';ctx.beginPath();ctx.moveTo(0,295);ctx.quadraticCurveTo(170,190,360,293);ctx.quadraticCurveTo(550,205,730,290);ctx.quadraticCurveTo(900,205,1100,282);ctx.lineTo(1100,620);ctx.lineTo(0,620);ctx.fill();
    ctx.fillStyle='#f8d97d';ctx.beginPath();ctx.arc(950,88,38,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(255,255,255,.25)';ctx.beginPath();ctx.arc(937,75,10,0,Math.PI*2);ctx.fill();
    // winding road
    ctx.fillStyle='#e4cda7';ctx.beginPath();ctx.moveTo(0,460);ctx.quadraticCurveTo(250,420,420,474);ctx.quadraticCurveTo(650,535,1100,438);ctx.lineTo(1100,543);ctx.quadraticCurveTo(650,615,390,540);ctx.quadraticCurveTo(200,490,0,535);ctx.fill();
    ctx.strokeStyle='#fff1cf';ctx.lineWidth=4;ctx.setLineDash([18,18]);ctx.beginPath();ctx.moveTo(0,497);ctx.quadraticCurveTo(250,456,420,507);ctx.quadraticCurveTo(650,568,1100,489);ctx.stroke();ctx.setLineDash([]);
    // flower patches, plots and decorations
    for(let i=0;i<20;i++){const x=(i*137+47)%1080,y=300+(i*67)%310;if((x<180||x>940)&&y>365)continue;ctx.fillStyle=['#ffd982','#f5a7b7','#fff2d0'][i%3];ctx.beginPath();ctx.arc(x,y,3+(i%3),0,Math.PI*2);ctx.fill();}
    [[86,382,.9],[160,555,.74],[1000,365,1.05],[1020,565,.8],[610,530,.55],[930,235,.6]].forEach(a=>drawTree(...a));
    // decorative pond
    ctx.fillStyle='#8bd4dc';ctx.beginPath();ctx.ellipse(80,260,67,24,-.16,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#e8fbef';ctx.lineWidth=3;ctx.stroke();
    places.slice().sort((a,b)=>a.y-b.y).forEach(p=>drawPlace(p,performance.now()));
    cats.forEach((c,i)=>{if(!state.paused)c.x+=c.speed*c.dir/60;if(c.x<15||c.x>1085)c.dir*=-1;drawCat(c.x,c.y,c.color,performance.now()/250+c.phase,.78);});
    floats=floats.filter(f=>performance.now()-f.t<1100);floats.forEach(f=>{const q=(performance.now()-f.t)/1100;text(f.msg,f.x,f.y-q*45,18,'#fff',900,'center');ctx.strokeStyle='rgba(90,115,72,.55)';});
    // scene signage
    roundRect(ctx,25,23,245,64,18,'rgba(255,255,255,.86)','rgba(255,255,255,.7)');text('🐾  MICHI CITY',47,52,22,'#4b6f5a',850);text('Tu barrio, tus reglas',48,72,11,'#78907d',600);
    roundRect(ctx,770,24,300,52,17,'rgba(255,255,255,.83)','rgba(255,255,255,.75)');text('Toca los locales para ganar propinas',920,56,14,'#627a69',700,'center');
  }
  function loop(now){const dt=Math.min(.1,(now-last)/1000);last=now;if(!state.paused){const earn=rate()*dt;state.cash+=earn;state.lifetime+=earn;}draw();updateHud();if(now-lastSave>10000){save();lastSave=now;}raf=requestAnimationFrame(loop);}
  function updateHud(){const cashEl=document.getElementById('mc-cash');if(cashEl)cashEl.textContent=cash(state.cash);const inc=document.getElementById('mc-income');if(inc)inc.textContent=cash(rate())+'/s';const lv=document.getElementById('mc-level');if(lv)lv.textContent=`Barrio nivel ${state.level}`;host.querySelectorAll('[data-buy]').forEach(b=>{const p=places.find(x=>x.id===b.dataset.buy);if(!p)return;const exists=built(p);const cost=exists?Math.round(170*lvl(p)*Math.pow(1.8,lvl(p)-1)):p.cost;b.disabled=state.cash<cost||lvl(p)>=8;b.querySelector('.mc-cost').textContent=lvl(p)>=8?'MÁXIMO':exists?`Mejorar · ${cash(cost)}`:`Construir · ${cash(cost)}`;});}
  function clickPlace(p){if(!built(p)){selected=p.id;notify('Primero construye este local desde la barra de abajo.');return;}const gain=12+lvl(p)*8;state.cash+=gain;state.clicks++;floats.push({x:p.x,y:p.y-65,msg:`+${cash(gain)} ✨`,t:performance.now()});notify(`${p.name}: ¡propina de ${cash(gain)}!`);updateHud();save();}
  function buy(id){const p=places.find(x=>x.id===id);if(!p)return;const exists=built(p);const level=lvl(p);if(level>=8)return notify('¡Este local ya está al máximo!');const cost=exists?Math.round(170*level*Math.pow(1.8,level-1)):p.cost;if(state.cash<cost)return notify('Aún te faltan monedas.');state.cash-=cost;if(exists){state.places[id].level++;state.level=Math.max(state.level,Math.floor(state.lifetime/1200)+1);notify(`${p.name} mejorado al nivel ${state.places[id].level}!`);}else{state.places[id]={built:true,level:1};state.level=Math.max(state.level,Math.floor(state.lifetime/1200)+1);notify(`${p.name} abrió sus puertas. ¡Llegó un nuevo negocio!`);}selected=id;renderControls();updateHud();save();}
  function renderControls(){const list=host.querySelector('#mc-buildings');if(!list)return;list.innerHTML=places.map(p=>{const exists=built(p);const level=lvl(p);return `<button class="mc-build-card ${exists?'is-built':''} ${selected===p.id?'is-selected':''}" data-buy="${p.id}" aria-label="${exists?'Mejorar':'Construir'} ${p.name}"><span class="mc-build-icon">${p.icon}</span><span class="mc-build-name">${p.name}<small>${p.desc}${exists?` · Nv. ${level}`:''}</small></span><b class="mc-cost">${exists?`Mejorar · ${cash(170*level)}`:`Construir · ${cash(p.cost)}`}</b></button>`;}).join('');list.querySelectorAll('[data-buy]').forEach(b=>b.addEventListener('click',()=>buy(b.dataset.buy)));updateHud();}
  function onCanvasClick(ev){const rect=canvas.getBoundingClientRect();const x=(ev.clientX-rect.left)/rect.width*W,y=(ev.clientY-rect.top)/rect.height*H;for(const p of places){if(Math.abs(x-p.x)<p.w*.62&&Math.abs(y-p.y)<p.h*.62){clickPlace(p);return;}}const c=cats.find(a=>Math.hypot(a.x-x,a.y-y)<24);if(c){state.cash+=5;floats.push({x,y:y-12,msg:'+ $5',t:performance.now()});updateHud();}}
  host.innerHTML=`<section class="mc-game" id="ty-game"><header class="mc-topbar"><div class="mc-title"><span class="mc-paw">🐾</span><div><b>MICHI CITY</b><small>Idle Tycoon · construye un barrio feliz</small></div></div><div class="mc-resource"><span>🪙</span><div><small>TUS MONEDAS</small><b id="mc-cash">${cash(state.cash)}</b></div></div><div class="mc-resource mc-income"><span>💰</span><div><small>INGRESOS AUTOMÁTICOS</small><b id="mc-income">${cash(rate())}/s</b></div></div><div class="mc-level" id="mc-level">Barrio nivel ${state.level}</div><span id="mc-save">● Guardado</span><button class="mc-icon-btn" id="fs-btn" title="Pantalla completa" onclick="toggleFullscreen()">⛶</button><button class="mc-reset" data-reset>↻</button></header><div class="mc-world-wrap"><canvas class="mc-world" aria-label="Barrio interactivo. Toca los edificios para recibir propinas." role="img"></canvas><div class="mc-tip">👆 Toca un negocio para cobrar una propina</div><div class="mc-toast" id="mc-toast"></div></div><footer class="mc-buildbar"><div class="mc-build-heading"><b>🏗️ CRECE TU CIUDAD</b><span>Construye o mejora tus locales</span></div><div class="mc-buildings" id="mc-buildings"></div></footer></section>`;
  canvas=host.querySelector('canvas');ctx=canvas.getContext('2d');canvas.addEventListener('click',onCanvasClick);canvas.addEventListener('pointermove',ev=>{const r=canvas.getBoundingClientRect();const x=(ev.clientX-r.left)/r.width*W,y=(ev.clientY-r.top)/r.height*H;canvas.style.cursor=places.some(p=>Math.abs(x-p.x)<p.w*.62&&Math.abs(y-p.y)<p.h*.62)?'pointer':'default';});
  host.querySelector('[data-reset]').addEventListener('click',()=>{if(confirm('¿Empezar una partida nueva? Se borrará el progreso guardado.')){localStorage.removeItem(SAVE_KEY);state=fresh();renderControls();save();notify('¡Un nuevo barrio comienza!');}});
  renderControls();resize();window.addEventListener('resize',resize);document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});window.addEventListener('beforeunload',save);raf=requestAnimationFrame(loop);if(offlineBonus>0)setTimeout(()=>notify(`¡Bienvenido! El barrio generó ${cash(offlineBonus)} mientras no estabas.`),450);
})();
