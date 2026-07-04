(function(){
  "use strict";

  /* ================= IMAGES =================
     Reemplaza estos archivos en la carpeta /images
     manteniendo el mismo nombre, o cambia las rutas
     de abajo si usas otros nombres de archivo.
  ============================================= */
  const IMG_SRC = {
    dog:            "images/dog.png",
    dogDuck:        "images/dog_duck.png",
    fence:          "images/obstacle_fence.png",
    rock:           "images/obstacle_rock.png",
    bird:           "images/obstacle_bird.png",
    bone:           "images/bone.png",
    doghouse:       "images/doghouse.png"
  };

  const IMAGES = {};
  let imagesLoaded = 0;
  const imageKeys = Object.keys(IMG_SRC);

  function loadImages(callback){
    imageKeys.forEach(key=>{
      const img = new Image();
      img.onload = ()=>{
        imagesLoaded++;
        if(imagesLoaded === imageKeys.length) callback();
      };
      img.onerror = ()=>{
        // si una imagen falla, no bloquea el juego
        imagesLoaded++;
        console.warn("No se pudo cargar:", IMG_SRC[key]);
        if(imagesLoaded === imageKeys.length) callback();
      };
      img.src = IMG_SRC[key];
      IMAGES[key] = img;
    });
  }

  /* ================= CONFIG: LEVELS ================= */
  const LEVELS = [
    { id:0, name:"Jardín Soleado",   skyTop:"#8fd0f0", skyBot:"#d9f2fc", ground:"#8fbf6b", groundDark:"#6ea34f", speed:5.2,  spawnMin:70, spawnMax:110, target:150, weather:"none",  hills:"#79b95c" },
    { id:1, name:"Tarde de Otoño",   skyTop:"#f2a35c", skyBot:"#fbd9a8", ground:"#c98d5b", groundDark:"#a86f43", speed:6.4,  spawnMin:62, spawnMax:100, target:260, weather:"leaves",hills:"#d98a4a" },
    { id:2, name:"Noche Estrellada", skyTop:"#1b2447", skyBot:"#3a4a7a", ground:"#2e3a59", groundDark:"#212a42", speed:7.6,  spawnMin:56, spawnMax:92,  target:370, weather:"stars", hills:"#2a3560" },
    { id:3, name:"Día de Tormenta",  skyTop:"#5c677d", skyBot:"#8a95a8", ground:"#4a5568", groundDark:"#37404f", speed:8.8,  spawnMin:50, spawnMax:84,  target:480, weather:"rain",  hills:"#465066" },
    { id:4, name:"Nieve de Diciembre", skyTop:"#c9dcea", skyBot:"#eef4f9", ground:"#eef2f6", groundDark:"#cddae4", speed:10.2, spawnMin:44, spawnMax:76,  target:620, weather:"snow",  hills:"#dbe6ee" },
  ];

  const GROUND_Y_RATIO = 0.82;
  const W = 960, H = 540;

  /* ================= STATE ================= */
  let unlocked = [true,false,false,false,false];
  let bestStars = [0,0,0,0,0];
  let state = "menu"; // menu, levels, playing, paused, complete, over
  let currentLevel = 0;

  let dog, obstacles, particles, decor, ambient;
  let frame = 0, score = 0, lives = 3, nextSpawn = 0, distance = 0, invuln = 0;
  let raf = null;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  /* ================= DOM ================= */
  const el = id => document.getElementById(id);
  const screens = {
    start: el('screenStart'), levels: el('screenLevels'), pause: el('screenPause'),
    complete: el('screenComplete'), over: el('screenOver')
  };
  const hud = el('hud'), progressWrap = el('progressWrap'), progressBar = el('progressBar');

  function showOnly(name){
    Object.values(screens).forEach(s=>s.classList.add('hidden'));
    if(name && screens[name]) screens[name].classList.remove('hidden');
  }

  function setState(s){
    state = s;
    if(s==='playing'){
      hud.classList.remove('hidden');
      progressWrap.classList.remove('hidden');
      showOnly(null);
    } else if(s==='paused'){
      showOnly('pause');
    } else {
      hud.classList.add('hidden');
      progressWrap.classList.add('hidden');
      showOnly(s==='menu' ? 'start' : s);
    }
  }

  /* ================= LEVEL MAP UI ================= */
  function buildLevelsMap(){
    const map = el('levelsMap');
    map.innerHTML = '';
    LEVELS.forEach((lvl, i)=>{
      const btn = document.createElement('button');
      btn.className = 'level-node' + (unlocked[i] ? '' : ' locked');
      const stars = bestStars[i];
      btn.innerHTML = `
        <div class="house">${unlocked[i] ? (i+1) : '🔒'}</div>
        <div class="stars-mini">${unlocked[i] ? '★'.repeat(stars)+'☆'.repeat(3-stars) : ''}</div>
        <div class="label">${lvl.name}</div>
      `;
      if(unlocked[i]){
        btn.addEventListener('click', ()=> startLevel(i));
      }
      map.appendChild(btn);
    });
  }

  /* ================= GAME ENTITIES ================= */
  function groundY(){ return H*GROUND_Y_RATIO; }

  function makeDog(){
    return {
      x: 120, y: groundY()-56, w: 70, h: 56,
      vy: 0, onGround: true, ducking:false,
      jumpCount:0, maxJumps:1
    };
  }

  function resetRun(levelIndex){
    currentLevel = levelIndex;
    dog = makeDog();
    obstacles = [];
    particles = [];
    ambient = [];
    frame = 0; score = 0; lives = 3; distance = 0; invuln = 0;
    nextSpawn = randSpawnGap();
    const lvl = LEVELS[levelIndex];
    for(let i=0;i<40;i++){
      ambient.push(makeAmbientParticle(lvl, true));
    }
    
  }

  function randSpawnGap(){
    const lvl = LEVELS[currentLevel];
    return lvl.spawnMin + Math.random()*(lvl.spawnMax-lvl.spawnMin);
  }

  function makeAmbientParticle(lvl, initial){
    if(lvl.weather==='rain'){
      return { x: Math.random()*W, y: initial? Math.random()*H : -10, len: 14+Math.random()*10, spd: 9+Math.random()*4 };
    } else if(lvl.weather==='snow'){
      return { x: Math.random()*W, y: initial? Math.random()*H : -10, r: 2+Math.random()*3, spd: 1+Math.random()*1.6, drift: Math.random()*2-1 };
    } else if(lvl.weather==='stars'){
      return { x: Math.random()*W, y: Math.random()*H*0.55, r: Math.random()*1.6+0.4, tw: Math.random()*Math.PI*2 };
    } else if(lvl.weather==='leaves'){
      return { x: Math.random()*W, y: initial? Math.random()*H*0.6 : -10, r: 4+Math.random()*3, spd: 1+Math.random()*1.2, drift: Math.random()*2-1, rot: Math.random()*Math.PI*2 };
    }
    return null;
  }

  function makeObstacle(){
    const lvl = LEVELS[currentLevel];
    const roll = Math.random();
    const gY = groundY();
    if(roll < 0.55){
      const kind = Math.random()<0.5 ? 'fence' : 'rock';
      const h = kind==='fence' ? 60 : 46;
      const w = kind==='fence' ? 30 : 48;
      return { type:'ground', kind, x: W+20, y: gY-h, w, h, passed:false };
    } else if(roll < 0.85){
      const h = 40, w = 56;
      const y = gY - 100 - Math.random()*20;
      return { type:'air', kind:'bird', x: W+20, y, w, h, passed:false };
    } else {
      const y = gY - (Math.random()<0.5 ? 40 : 120);
      return { type:'bone', kind:'bone', x: W+20, y, w:34, h:17, passed:false };
    }
  }

  /* ================= INPUT ================= */
  function jump(){
    if(state!=='playing') return;
    if(dog.jumpCount < dog.maxJumps){
      dog.vy = -13.4;
      dog.onGround = false;
      dog.jumpCount++;
      spawnPuff(dog.x+10, groundY());
    }
  }
  function duckStart(){ if(state==='playing') dog.ducking = true; }
  function duckEnd(){ dog.ducking = false; }

  window.addEventListener('keydown', e=>{
    if(e.code==='Space' || e.code==='ArrowUp'){ e.preventDefault(); jump(); }
    else if(e.code==='ArrowDown'){ e.preventDefault(); duckStart(); }
    else if(e.code==='KeyP'){ togglePause(); }
  });
  window.addEventListener('keyup', e=>{
    if(e.code==='ArrowDown') duckEnd();
  });

  el('touchJump').addEventListener('touchstart', e=>{ e.preventDefault(); jump(); }, {passive:false});
  canvas.addEventListener('mousedown', jump);

  function togglePause(){

  if(state==='playing'){

        music.pause();

        setState('paused');

        cancelAnimationFrame(raf);

    }else if(state==='paused'){

        music.play().catch(()=>{});

        setState('playing');

        loop();

    }

}
  

  /* ================= PARTICLES / FX ================= */
  function spawnPuff(x,y){
    for(let i=0;i<5;i++){
      particles.push({x, y, vx:(Math.random()-0.5)*2, vy:-Math.random()*1.5, life:20, r:3+Math.random()*2, color:'rgba(255,255,255,0.7)'});
    }
  }
  function spawnBurst(x,y,color){
    for(let i=0;i<10;i++){
      const ang = Math.random()*Math.PI*2;
      particles.push({x,y, vx:Math.cos(ang)*3, vy:Math.sin(ang)*3, life:24, r:2+Math.random()*2, color});
    }
  }

  /* ================= UPDATE ================= */
  function update(){
    frame++;
    distance++;
    const lvl = LEVELS[currentLevel];
    const speed = lvl.speed + Math.min(distance/1400, 3.2);

    const gY = groundY();
    dog.vy += 0.72;
    dog.y += dog.vy;
    const standH = 56, duckH = 34;
    dog.h = dog.ducking && dog.onGround ? duckH : standH;
    const floor = gY - dog.h;
    if(dog.y >= floor){
      dog.y = floor;
      dog.vy = 0;
      if(!dog.onGround) spawnPuff(dog.x+10, gY);
      dog.onGround = true;
      dog.jumpCount = 0;
    } else {
      dog.onGround = false;
    }

    if(invuln>0) invuln--;

    nextSpawn--;
    if(nextSpawn<=0){
      obstacles.push(makeObstacle());
      nextSpawn = randSpawnGap();
    }

    for(let i=obstacles.length-1;i>=0;i--){
      const o = obstacles[i];
      o.x -= speed;
      const dogBox = { x: dog.x+12, y: dog.y+6, w: dog.w-24, h: dog.h-10 };
      const oBox = { x:o.x, y:o.y, w:o.w, h:o.h };
      const hit = dogBox.x < oBox.x+oBox.w && dogBox.x+dogBox.w > oBox.x &&
                  dogBox.y < oBox.y+oBox.h && dogBox.y+dogBox.h > oBox.y;

      if(o.type==='bone'){
        if(hit){
          score += 10;
          spawnBurst(o.x+o.w/2, o.y+o.h/2, 'rgba(242,177,52,0.9)');
          obstacles.splice(i,1);
          continue;
        }
      } else if(hit && invuln<=0){
        loseLife();
      } else if(!o.passed && o.x+o.w < dog.x){
        o.passed = true;
        score += 5;
      }

      if(o.x < -60) obstacles.splice(i,1);
    }

    ambient.forEach(p=>{
      if(!p) return;
      if(lvl.weather==='rain'){ p.y+=p.spd; p.x-=speed*0.3; if(p.y>H){ p.y=-10; p.x=Math.random()*W; } }
      else if(lvl.weather==='snow'){ p.y+=p.spd; p.x+=p.drift*0.5; if(p.y>H){ p.y=-10; p.x=Math.random()*W; } }
      else if(lvl.weather==='leaves'){ p.y+=p.spd; p.x+=Math.sin(frame*0.02+p.rot)*0.8 - speed*0.2; p.rot+=0.02; if(p.y>H){ p.y=-10; p.x=Math.random()*W; } }
      else if(lvl.weather==='stars'){ p.tw+=0.05; }
    });

    for(let i=particles.length-1;i>=0;i--){
      const p = particles[i];
      p.x+=p.vx; p.y+=p.vy; p.vy+=0.08; p.life--;
      if(p.life<=0) particles.splice(i,1);
    }

    const pct = Math.min(100, (score/lvl.target)*100);
    progressBar.style.width = pct+'%';
    el('scoreVal').textContent = score;

    if(score >= lvl.target){
      completeLevel();
    }
  }

  function loseLife(){
    lives--;
    invuln = 70;
    spawnBurst(dog.x+dog.w/2, dog.y+dog.h/2, 'rgba(224,86,63,0.85)');
    renderLives();
    if(lives<=0){
      setTimeout(()=> gameOver(), 250);
    }
  }

  function renderLives(){
    const row = el('livesRow');
    row.innerHTML = '';
    for(let i=0;i<3;i++){
      const span = document.createElement('span');
      span.className='heart';
      span.textContent = i<lives ? '🦴' : '·';
      row.appendChild(span);
    }
  }

  function completeLevel(){
    cancelAnimationFrame(raf);
    const lvl = LEVELS[currentLevel];
    const ratio = score/lvl.target;
    let stars = 1;
    if(ratio>=1.5) stars = 3; else if(ratio>=1.15) stars = 2;
    bestStars[currentLevel] = Math.max(bestStars[currentLevel], stars);
    if(currentLevel+1 < LEVELS.length) unlocked[currentLevel+1] = true;

    el('completeEyebrow').textContent = lvl.name;
    el('completeTitle').textContent = "¡Misión cumplida!";
    el('completeStars').textContent = '★'.repeat(stars)+'☆'.repeat(3-stars);
    el('completeScore').textContent = score;
    el('completeLevelNum').textContent = (currentLevel+1);
    el('btnNextLevel').style.display = (currentLevel+1 < LEVELS.length) ? 'inline-block' : 'none';
    setState('complete');
  }

  function gameOver(){
    cancelAnimationFrame(raf);
    el('overScore').textContent = score;
    setState('over');
    music.pause();
  }

  /* ================= RENDER ================= */
  function drawBackground(lvl){
    const g = ctx.createLinearGradient(0,0,0,H*GROUND_Y_RATIO);
    g.addColorStop(0, lvl.skyTop);
    g.addColorStop(1, lvl.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0,0,W,H*GROUND_Y_RATIO);

    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = lvl.weather==='stars' ? '#f4f1e0' : (lvl.weather==='rain' ? '#dfe6ee' : '#fff2c9');
    ctx.beginPath();
    ctx.arc(W-120, 90, lvl.weather==='stars'?26:40, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();

    if(lvl.weather==='stars'){
      ambient.forEach(p=>{
        if(!p) return;
        ctx.globalAlpha = 0.5+0.5*Math.sin(p.tw);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = lvl.hills;
    ctx.beginPath();
    ctx.moveTo(0, H*GROUND_Y_RATIO);
    for(let x=0;x<=W;x+=40){
      const y = H*GROUND_Y_RATIO - 30 - 18*Math.sin((x+frame*0.4)*0.01);
      ctx.lineTo(x,y);
    }
    ctx.lineTo(W,H*GROUND_Y_RATIO);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = lvl.ground;
    ctx.fillRect(0, H*GROUND_Y_RATIO, W, H-H*GROUND_Y_RATIO);
    ctx.fillStyle = lvl.groundDark;
    for(let x=-(frame*(lvl.speed))%40; x<W; x+=40){
      ctx.fillRect(x, H*GROUND_Y_RATIO+4, 22, 6);
    }

    if(lvl.weather==='rain'){
      ctx.strokeStyle = 'rgba(220,230,245,0.55)';
      ctx.lineWidth = 2;
      ambient.forEach(p=>{
        if(!p) return;
        ctx.beginPath();
        ctx.moveTo(p.x,p.y); ctx.lineTo(p.x-3,p.y+p.len); ctx.stroke();
      });
    } else if(lvl.weather==='snow'){
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ambient.forEach(p=>{
        if(!p) return;
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
      });
    } else if(lvl.weather==='leaves'){
      ambient.forEach(p=>{
        if(!p) return;
        ctx.save();
        ctx.translate(p.x,p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = '#d98a4a';
        ctx.beginPath(); ctx.ellipse(0,0,p.r,p.r*0.6,0,0,Math.PI*2); ctx.fill();
        ctx.restore();
      });
    }
  }

  function drawDoghouse(){
    const x = 30 - (frame*0.6)%W;
    const y = groundY()-100;
    ctx.save();
    ctx.globalAlpha = 0.95;
    if(IMAGES.doghouse && IMAGES.doghouse.complete && IMAGES.doghouse.naturalWidth){
      ctx.drawImage(IMAGES.doghouse, x, y, 90, 90);
    }
    ctx.restore();
  }

  function drawDog(){
    const {x,y,w,h,ducking,onGround} = dog;
    ctx.save();
    if(invuln>0 && Math.floor(invuln/5)%2===0){ ctx.globalAlpha = 0.35; }

    const sprite = (ducking && onGround) ? IMAGES.dogDuck : IMAGES.dog;
    if(sprite && sprite.complete && sprite.naturalWidth){
      ctx.drawImage(sprite, x, y, w, h);
    } else {
      // respaldo simple si la imagen no cargó
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x,y,w,h);
    }
    ctx.restore();
  }

  function drawObstacle(o){
    ctx.save();
    let sprite = null;
    if(o.kind==='fence') sprite = IMAGES.fence;
    else if(o.kind==='rock') sprite = IMAGES.rock;
    else if(o.kind==='bird') sprite = IMAGES.bird;
    else if(o.kind==='bone') sprite = IMAGES.bone;

    if(sprite && sprite.complete && sprite.naturalWidth){
      ctx.drawImage(sprite, o.x, o.y, o.w, o.h);
    } else {
      ctx.fillStyle = o.type==='bone' ? '#f2b134' : '#8a5a3a';
      ctx.fillRect(o.x, o.y, o.w, o.h);
    }
    ctx.restore();
  }

  function drawParticles(){
    particles.forEach(p=>{
      ctx.globalAlpha = Math.max(p.life/24,0);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function render(){
    const lvl = LEVELS[currentLevel];
    ctx.clearRect(0,0,W,H);
    drawBackground(lvl);
    drawDoghouse();
    obstacles.forEach(drawObstacle);
    drawDog();
    drawParticles();
  }

  /* ================= LOOP ================= */
  function loop(){
    if(state!=='playing') return;
    update();
    render();
    raf = requestAnimationFrame(loop);
  }

  /* ================= FLOW ================= */
  function startLevel(i){

    music.volume = 0.4;

    music.play().catch(()=>{});

    resetRun(i);

    renderLives();

    setState('playing');

    loop();

}
  const music = document.getElementById("bgMusic");

  el('btnPlay').addEventListener('click', () => {
      music.play();
      startLevel(0);
      music.volume = 0.4;
  });
  el('btnLevels').addEventListener('click', ()=>{ buildLevelsMap(); setState('levels'); });
  el('btnBackFromLevels').addEventListener('click', ()=> setState('menu'));
  el('btnResume').addEventListener('click', togglePause);
  el('btnQuitToMenu').addEventListener('click', ()=> setState('menu'));
  el('btnNextLevel').addEventListener('click', ()=> startLevel(currentLevel+1));
  el('btnBackToMap').addEventListener('click', ()=>{ buildLevelsMap(); setState('levels'); });
  el('btnRetry').addEventListener('click', ()=> startLevel(currentLevel));
  el('btnOverToMap').addEventListener('click', ()=>{ buildLevelsMap(); setState('levels'); });
  el('pauseBtn').addEventListener('click', togglePause);

  // Espera a que las imágenes carguen antes de mostrar el menú
  loadImages(()=>{
    setState('menu');
  });
})();

// =====================================
// LOADER
// =====================================

const loader = document.getElementById("loaderScreen");

const loadingFill = document.getElementById("loadingFill");

let percent = 0;

const loading = setInterval(()=>{

    percent++;

    loadingFill.style.width = percent+"%";

    if(percent>=100){

        clearInterval(loading);

        setTimeout(()=>{

            loader.style.opacity="0";

            loader.style.transition=".8s";

            setTimeout(()=>{

                loader.remove();

            },800);

        },500);

    }

},25);
