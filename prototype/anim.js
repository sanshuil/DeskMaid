/* DeskMaid 动画引擎
   - 状态 → clip：每个状态有自己的连续运动（呼吸/弹跳/抖动…），不再是"换图"
   - 有帧序列素材（assets/sprites/clips.json 里声明）时优先播帧，否则用程序动效
   - 只动 transform / opacity，走 GPU 合成 */
(function () {
  var art = document.getElementById('petArt');
  if (!art) return;

  /* ---------- 结构：给宠物包一层专门做动画的容器 ---------- */
  var stage = document.createElement('div');
  stage.className = 'dm-anim';
  while (art.firstChild) stage.appendChild(art.firstChild);
  art.appendChild(stage);

  var style = document.createElement('style');
  style.textContent = `
    .dm-anim{position:relative;width:100%;height:100%;transform-origin:50% 100%;
      will-change:transform}
    /* 关掉图片自带的呼吸/跳跃动画，避免和 clip 叠加 */
    .dm-anim .pet-img{animation:none !important}
    @keyframes dmBlinkQ{0%{transform:scaleY(1)}50%{transform:scaleY(.965)}100%{transform:scaleY(1)}}
    .pet-img.dm-blink{animation:dmBlinkQ 120ms ease-in-out !important}
    @keyframes dmBreathe{
      0%,100%{transform:scaleY(1) translateY(0)}
      50%{transform:scaleY(1.018) translateY(-1.5px)}
    }
    @keyframes dmBreatheSlow{
      0%,100%{transform:scaleY(1) translateY(0)}
      50%{transform:scaleY(1.032) translateY(-2.5px)}
    }
    @keyframes dmSway{
      0%,100%{transform:rotate(-0.8deg)}
      50%{transform:rotate(0.8deg)}
    }
    @keyframes dmBounce{
      0%{transform:translateY(0) scaleY(1)}
      35%{transform:translateY(-8px) scaleY(1.04)}
      70%{transform:translateY(0) scaleY(.96)}
      100%{transform:translateY(0) scaleY(1)}
    }
    @keyframes dmShake{
      0%,100%{transform:translateX(0)}
      20%{transform:translateX(-2.5px) rotate(-1deg)}
      40%{transform:translateX(2.5px) rotate(1deg)}
      60%{transform:translateX(-2px)}
      80%{transform:translateX(2px)}
    }
    @keyframes dmSink{
      0%{transform:translateY(0)}
      100%{transform:translateY(4px) rotate(-1.2deg)}
    }
    @keyframes dmFloat{
      0%{transform:translateY(0)}
      50%{transform:translateY(-6px)}
      100%{transform:translateY(0)}
    }
    @keyframes dmTilt{
      0%{transform:rotate(0)}
      45%{transform:rotate(4deg)}
      100%{transform:rotate(0)}
    }
    @keyframes dmWave{
      0%,100%{transform:rotate(-3.5deg)}
      50%{transform:rotate(3.5deg)}
    }
    @keyframes dmWiggle{
      0%,100%{transform:scale(1) rotate(0)}
      25%{transform:scale(.98) rotate(-1.5deg)}
      75%{transform:scale(.98) rotate(1.5deg)}
    }
    @keyframes dmYawn{
      0%{transform:rotate(0) translateY(0)}
      40%{transform:rotate(-2deg) translateY(-3px) scaleY(1.03)}
      100%{transform:rotate(0) translateY(0)}
    }
  `;
  document.head.appendChild(style);

  /* ---------- clip 表：状态 → 运动 ---------- */
  var CLIPS = {
    idle:        { name: 'dmBreathe',     dur: 2600, iter: 'infinite', easing: 'ease-in-out' },
    sleep:       { name: 'dmBreatheSlow', dur: 4200, iter: 'infinite', easing: 'ease-in-out' },
    sleepy:      { name: 'dmBreatheSlow', dur: 3400, iter: 'infinite', easing: 'ease-in-out' },
    tail:        { name: 'dmBreathe',     dur: 2600, iter: 'infinite', easing: 'ease-in-out' },
    cheer:       { name: 'dmBounce',      dur: 520,  iter: 2,          easing: 'ease-out' },
    ear:         { name: 'dmBreathe',     dur: 2600, iter: 'infinite', easing: 'ease-in-out' },
    crouch:      { name: 'dmBreathe',     dur: 3200, iter: 'infinite', easing: 'ease-in-out' },
    back:        { name: 'dmBreathe',     dur: 3000, iter: 'infinite', easing: 'ease-in-out' },
    box:         { name: 'dmBreathe',     dur: 3400, iter: 'infinite', easing: 'ease-in-out' },
    peek:        { name: 'dmBreathe',     dur: 3000, iter: 'infinite', easing: 'ease-in-out' },
    happy:       { name: 'dmBounce',      dur: 520,  iter: 2,          easing: 'ease-out' },
    love:        { name: 'dmFloat',       dur: 900,  iter: 2,          easing: 'ease-in-out' },
    excited:     { name: 'dmBounce',      dur: 300,  iter: 3,          easing: 'ease-out' },
    angry:       { name: 'dmShake',       dur: 560,  iter: 1,          easing: 'linear' },
    sad:         { name: 'dmSink',        dur: 800,  iter: 1,          easing: 'ease-out', fill: 'forwards' },
    shy:         { name: 'dmWiggle',      dur: 1200, iter: 1,          easing: 'ease-in-out' },
    curious:     { name: 'dmTilt',        dur: 900,  iter: 1,          easing: 'ease-in-out' },
    wave:        { name: 'dmWave',        dur: 550,  iter: 3,          easing: 'ease-in-out' },
    play:        { name: 'dmBounce',      dur: 700,  iter: 'infinite', easing: 'ease-in-out' },
    yawn:        { name: 'dmYawn',        dur: 1100, iter: 1,          easing: 'ease-in-out' },
    market_up:   { name: 'dmFloat',       dur: 800,  iter: 1,          easing: 'ease-out' },
    market_down: { name: 'dmShake',       dur: 900,  iter: 1,          easing: 'ease-in-out' },
    content:     { name: 'dmBreathe',     dur: 2800, iter: 'infinite', easing: 'ease-in-out' }
  };

  /* ---------- 帧序列（有素材才播，没有就静默降级） ---------- */
  var frames = {};        // state -> { fps, loop, list: [url...] }
  var gifs = {};          // state -> gif 路径（有就直接当动图播）
  var frameTimer = null;
  var framesLoaded = false;

  function loadManifest() {
    fetch('assets/sprites/clips.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (!json) return;
        Object.keys(json).forEach(function (k) {
          var c = json[k];
          if (!c) return;
          if (c.gif) { gifs[k] = c.gif; return; }
          if (c.webp) { gifs[k] = c.webp; return; }
          if (!c.count) return;
          var list = [];
          for (var i = 0; i < c.count; i++) {
            list.push('assets/sprites/frames/' + k + '/' + k + '_' + String(i).padStart(3, '0') + '.png');
          }
          frames[k] = { fps: c.fps || 10, loop: c.loop !== false, list: list };
        });
        framesLoaded = true;
        /* manifest 到了：如果当前状态有帧素材，重新应用，把程序动效换成真帧 */
        if (current && (frames[current] || gifs[current])) apply(current);
      })
      .catch(function () { /* 没有 clips.json：用程序动效 */ });
  }
  loadManifest();

  function playFrames(state) {
    var f = frames[state];
    if (!f) return false;
    clearInterval(frameTimer);
    clearTimeout(fadeTimer);
    var ghostEl = document.getElementById('petGhost');
    if (ghostEl) ghostEl.style.opacity = '0';
    var imgs = f.list.map(function (u) { var im = new Image(); im.src = u; return im; });
    var i = 0;
    var pet = document.getElementById('pet');
    var ghost = document.getElementById('petGhost');
    var target = pet || ghost;
    if (!target) return false;
    var step = function () {
      target.src = imgs[i % imgs.length].src;
      i++;
      if (!f.loop && i >= imgs.length) clearInterval(frameTimer);
    };
    step();
    frameTimer = setInterval(step, Math.round(1000 / f.fps));
    return true;
  }


  /* ---------- 统一换图：ghost 在上层淡入，避免切换突兀 ---------- */
  var fadeTimer = null;
  var shownUrl = '';
  function setImage(url, fade) {
    if (!url || url === shownUrl) return;
    shownUrl = url;
    var pet = document.getElementById('pet');
    var ghost = document.getElementById('petGhost');
    if (!pet || !ghost) return;
    clearTimeout(fadeTimer);
    var ms = fade == null ? 280 : fade;
    if (ms <= 0) {
      pet.src = url; ghost.style.opacity = '0'; return;
    }
    ghost.style.transition = 'none';
    ghost.style.opacity = '0';
    ghost.src = url;
    void ghost.offsetWidth;
    ghost.style.transition = 'opacity ' + ms + 'ms cubic-bezier(.22,1,.36,1)';
    ghost.style.opacity = '1';
    fadeTimer = setTimeout(function () {
      pet.src = url;
      ghost.style.opacity = '0';
    }, ms + 20);
  }

  /* ---------- 应用 ---------- */
  var current = '';
  function apply(state) {
    if (state === current) return;
    current = state;

    // 0) GIF 优先（有就用动图，最省事）
    if (gifs[state]) {
      var petImg = document.getElementById('pet');
      var ghostImg = document.getElementById('petGhost');
      setImage(gifs[state], 280);
      stage.style.animation = '';
      return;
    }

    // 1) 帧序列优先
    if (framesLoaded && playFrames(state)) {
      stage.style.animation = '';
      return;
    }

    // 2) 程序动效
    clearInterval(frameTimer);
    var appReduced = false;
    try { appReduced = localStorage.getItem('deskmaid.reduceMotion') === 'on'; } catch (e) {}
    if (appReduced || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      stage.style.animation = '';
      return;
    }
    var clip = CLIPS[state] || CLIPS.idle;
    stage.style.animation = '';
    void stage.offsetWidth;
    stage.style.animation = clip.name + ' ' + clip.dur + 'ms ' + clip.easing + ' ' +
      (clip.iter === 'infinite' ? 'infinite' : clip.iter) + ' ' +
      (clip.fill === 'forwards' ? 'forwards' : 'none');
  }

  /* 真眨眼：每 4-9 秒一次，90-120ms 的轻微 squish，不换姿态 */
  var blinkTimer = null;
  function scheduleBlink() {
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(function () {
      var wrap = document.getElementById('petWrap');
      var pose = wrap ? wrap.dataset.state : '';
      var sleeping = pose === 'sleep' || (wrap && wrap.classList.contains('hidden'));
      var appReduced = false;
      try { appReduced = localStorage.getItem('deskmaid.reduceMotion') === 'on'; } catch (e) {}
      var reduced = appReduced || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (!sleeping && !reduced && pose === 'idle') {
        if (frames.blink) {
          /* 真帧眨眼：睁→半→闭→半，12fps 一次性播放后回待机 */
          var prev = current;
          apply('blink');
          setTimeout(function () { apply(prev || 'idle'); }, 380);
        } else {
          var imgs = document.querySelectorAll('#pet, #petGhost');
          imgs.forEach(function (img) {
            img.classList.remove('dm-blink');
            void img.offsetWidth;
            img.classList.add('dm-blink');
          });
          setTimeout(function(){ imgs.forEach(function(i){ i.classList.remove('dm-blink'); }); }, 160);
        }
      }
      scheduleBlink();
    }, 4000 + Math.random() * 5000);
  }
  scheduleBlink();

  window.DeskMaidAnim = { apply: apply, setImage: setImage, clips: CLIPS, frames: frames, blink: scheduleBlink };
  apply('idle');
})();
