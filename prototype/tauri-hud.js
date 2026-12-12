/* DeskMaid · Tauri 运行时扩展
   1) 应用 Rust 侧设置（缩放 / 透明度 / 音量）
   2) 桌宠头顶 HUD：Magpie 配额环 + 正在播放
   3) 事件仲裁（防打扰）与合成音效
   只在 Tauri 里生效；浏览器打开原型时这段代码直接返回。 */
(function () {
  var dm = window.deskmaid;
  if (!dm || !dm.tauri || !window.__TAURI__) return;

  var T = window.__TAURI__;

  /* ---------------- 面板模式（独立窗口） ---------------- */
  if (new URLSearchParams(location.search).has('panel')) {
    document.body.classList.add('panel-mode');
    var opened = false;
    var timer = setInterval(function () {
      if (window.__deskmaidPanel && !opened) {
        opened = true;
        clearInterval(timer);
        window.__deskmaidPanel.open('compact');
        var closeBtn = document.getElementById('panelClose');
        if (closeBtn) closeBtn.addEventListener('click', function () { dm.closePanel(); });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') dm.closePanel();
        });
        document.querySelectorAll('[data-go]').forEach(function (b) {
          b.addEventListener('click', function () { dm.panelResize(b.dataset.go); });
        });
        var blurTimer = null;
        window.addEventListener('blur', function () {
          clearTimeout(blurTimer);
          blurTimer = setTimeout(function () { dm.closePanel(); }, 3000);
        });
        window.addEventListener('focus', function () { clearTimeout(blurTimer); });
        T.core.invoke('frontend_ready', {
          info: { panel: true, mode: 'compact', w: innerWidth, h: innerHeight }
        });
      }
    }, 60);
    return;
  }

  var pet = document.getElementById('petWrap');
  var petArt = document.getElementById('petArt');
  if (!pet || !petArt) return;

  var S = { scale: 1, opacity: 1, volume: 0.4, muted: false };
  var quota = null;
  var track = null;
  var quiet = false;   // 离开/全屏时不打扰

  /* ---------------- 样式 ---------------- */
  var css = document.createElement('style');
  css.textContent = `
    #petWrap { opacity: var(--pet-opacity, 1); transition: opacity .6s ease; }
    #petWrap.hidden { opacity: 0 !important; }
    .dm-hud {
      position: fixed; z-index: 90; display: flex; flex-direction: column;
      align-items: center; gap: 6px; pointer-events: none;
      opacity: 0; transition: opacity .25s ease;
    }
    .dm-hud.on { opacity: 1; }
    .dm-quota { width: 36px !important; height: 36px !important; }
    .dm-quota b { font-size: 10px !important; }
    .dm-quota {
      position: relative; width: 44px; height: 44px; border-radius: 50%;
      background: rgba(255, 252, 247, .92);
      box-shadow: 0 6px 16px rgba(120, 70, 40, .18);
      display: flex; align-items: center; justify-content: center;
      pointer-events: auto; cursor: pointer;
    }
    .dm-quota svg { position: absolute; inset: 0; transform: rotate(-90deg); }
    .dm-quota b { font-size: 11px; font-weight: 700; color: #6a4f44; font-variant-numeric: tabular-nums; }
    .dm-quota.low b { color: #d9822b; }
    .dm-quota.crit b { color: #d64545; }
    .dm-pill {
      max-width: 240px; padding: 5px 12px; border-radius: 999px;
      background: rgba(255, 252, 247, .94);
      border: 1px solid rgba(205, 150, 118, .3);
      box-shadow: 0 6px 16px rgba(120, 70, 40, .14);
      font-size: 11.5px; color: #6a4f44; white-space: nowrap; overflow: hidden;
      text-overflow: ellipsis; pointer-events: auto; cursor: pointer;
      display: none;
    }
    .dm-pill.on { display: block; }
    .dm-ctx{
      position:fixed;z-index:120;min-width:150px;padding:6px;border-radius:13px;
      background:rgba(255,252,247,.97);border:1px solid rgba(205,150,118,.32);
      box-shadow:0 16px 36px rgba(110,60,35,.2);display:none;
      backdrop-filter:blur(20px);
    }
    .dm-ctx.on{display:block;animation:dmCtxIn .16s cubic-bezier(.22,1,.36,1)}
    @keyframes dmCtxIn{from{opacity:0;transform:translateY(6px) scale(.97)}to{opacity:1;transform:none}}
    .dm-ctx button{
      display:flex;align-items:center;gap:9px;width:100%;padding:8px 10px;border-radius:9px;
      font:inherit;font-size:12px;color:var(--ink,#4a3a33);text-align:left;
    }
    .dm-ctx button:hover{background:rgba(242,138,76,.12)}
    .dm-ctx hr{border:0;border-top:1px solid rgba(205,150,118,.18);margin:5px 4px}
    .dm-pill i { font-style: normal; margin-right: 4px; color: #e0864f; }
    .dm-pop {
      position: fixed; z-index: 95; width: 232px; padding: 12px 14px;
      border-radius: 16px; background: rgba(255, 252, 247, .97);
      border: 1px solid rgba(205, 150, 118, .32);
      box-shadow: 0 16px 36px rgba(110, 60, 35, .2);
      font-size: 12px; color: #4a3a33; display: none;
    }
    .dm-pop.on { display: block; }
    .dm-pop h4 { font-size: 12px; margin: 0 0 8px; color: #a08a7e; font-weight: 600; }
    .dm-row { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; }
    .dm-row span:last-child { font-variant-numeric: tabular-nums; color: #6a4f44; }
  `;
  document.head.appendChild(css);

  /* ---------------- HUD ---------------- */
  var hud = document.createElement('div');
  hud.className = 'dm-hud';
  hud.innerHTML = `
    <div class="dm-quota" id="dmQuota" title="Magpie 配额">
      <svg viewBox="0 0 44 44">
        <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(205,150,118,.22)" stroke-width="4"/>
        <circle id="dmArc" cx="22" cy="22" r="18" fill="none" stroke="#f0a36b" stroke-width="4"
                stroke-linecap="round" stroke-dasharray="113.1" stroke-dashoffset="0"/>
      </svg>
      <b id="dmPct">--</b>
    </div>
    <div class="dm-pill" id="dmTrack"><i>♪</i><span></span></div>
  `;
  document.body.appendChild(hud);
  var quotaEl = hud.querySelector('#dmQuota');
  var arcEl = hud.querySelector('#dmArc');
  var pctEl = hud.querySelector('#dmPct');
  var trackEl = hud.querySelector('#dmTrack');

  var pop = document.createElement('div');
  pop.className = 'dm-pop';
  document.body.appendChild(pop);

  var CIRC = 2 * Math.PI * 18;

  function centerPet() {
    if (!pet) return;
    var w = pet.offsetWidth, h = pet.offsetHeight;
    if (!w || !h) return;
    pet.style.left = Math.round((window.innerWidth - w) / 2) + 'px';
    pet.style.top = Math.round(window.innerHeight - h - 8) + 'px';
  }
  centerPet();
  window.addEventListener('resize', centerPet);

  function layout() {
    var r = pet.getBoundingClientRect();
    var img = document.getElementById('pet');
    var head = r.top;
    if (img && img.naturalHeight) {
      var ir = img.getBoundingClientRect();
      var ratio = Math.min(ir.width / img.naturalWidth, ir.height / img.naturalHeight);
      head = ir.bottom - img.naturalHeight * ratio;   // 图片内容（猫头）的实际上沿
    }
    hud.style.left = Math.round(r.left + r.width / 2) + 'px';
    hud.style.top = Math.max(8, Math.round(head - 6)) + 'px';
    hud.style.setProperty('transform', 'translate(-50%, -100%)');
    pop.style.left = Math.round(r.left - 240) + 'px';
    pop.style.top = Math.round(r.top + 20) + 'px';
    if (pop.classList.contains('on')) {
      var pr = pop.getBoundingClientRect();
      if (pr.left < 8) pop.style.left = '8px';
      if (pr.top + pr.height > window.innerHeight - 8) {
        pop.style.top = Math.max(8, window.innerHeight - pr.height - 8) + 'px';
      }
    }
  }
  setInterval(layout, 500);
  window.addEventListener('resize', layout);

  var hovering = false;
  function updateHud() {
    var bubble = document.getElementById('bubble');
    var speaking = bubble && bubble.classList.contains('show');
    var low = quota && quota.remaining < 30;
    hud.classList.toggle('on', !!quota && !speaking && (hovering || low));
  }
  pet.addEventListener('mouseenter', function () { hovering = true; updateHud(); });
  pet.addEventListener('mouseleave', function () { hovering = false; updateHud(); });
  setInterval(updateHud, 400);

  function renderQuota() {
    if (!quota) { quotaEl.style.display = 'none'; updateHud(); return; }
    quotaEl.style.display = 'flex';
    var pct = Math.max(0, Math.min(100, quota.remaining));
    pctEl.textContent = Math.round(pct) + '%';
    arcEl.style.strokeDashoffset = String(CIRC * (1 - pct / 100));
    arcEl.style.stroke = pct < 10 ? '#d64545' : pct < 20 ? '#e29a3c' : '#f0a36b';
    quotaEl.classList.toggle('low', pct < 20 && pct >= 10);
    quotaEl.classList.toggle('crit', pct < 10);
    updateHud();
  }

  function renderTrack() {
    if (!track || !track.title) { trackEl.classList.remove('on'); return; }
    trackEl.classList.add('on');
    trackEl.querySelector('span').textContent =
      (track.playing ? '' : '⏸ ') + track.title + (track.artist ? ' — ' + track.artist : '');
  }

  quotaEl.addEventListener('click', function (e) {
    e.stopPropagation();
    pop.classList.toggle('on');
    if (pop.classList.contains('on')) {
      pop.innerHTML = quota
        ? `<h4>Magpie 配额</h4>
           <div class="dm-row"><span>${quota.window || quota.provider}</span><span>${Math.round(quota.remaining)}%</span></div>
           <div class="dm-row"><span>供应商</span><span>${quota.provider || '-'}</span></div>
           <div class="dm-row"><span>重置</span><span>${(quota.resetsAt || '-').replace('T', ' ').slice(5, 16)}</span></div>`
        : `<h4>Magpie</h4><div class="dm-row"><span>未运行</span><span>—</span></div>`;
      layout();
    }
  });

  trackEl.addEventListener('click', function (e) {
    e.stopPropagation();
    dm.musicToggle();
  });
  document.addEventListener('click', function (e) {
    if (!pop.contains(e.target) && e.target !== quotaEl) pop.classList.remove('on');
  });

  /* ---------------- 音效（程序合成，无素材） ---------------- */
  var ac = null;
  var lastPlay = {};
  function ctx() {
    if (S.muted || S.volume <= 0) return null;
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
    }
    return ac;
  }
  function beep(freq, dur, type, gain) {
    var a = ctx();
    if (!a) return;
    var o = a.createOscillator();
    var g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, a.currentTime);
    g.gain.setValueAtTime(0.0001, a.currentTime);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * S.volume), a.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + dur + 0.02);
  }
  function play(name) {
    var now = Date.now();
    if (lastPlay[name] && now - lastPlay[name] < 2000) return;
    lastPlay[name] = now;
    if (name === 'meow') { beep(720, 0.16, 'sine', 0.5); setTimeout(function () { beep(980, 0.12, 'sine', 0.35); }, 90); }
    else if (name === 'feed') { beep(420, 0.09, 'triangle', 0.4); setTimeout(function () { beep(620, 0.1, 'triangle', 0.3); }, 110); }
    else if (name === 'up') { beep(660, 0.12, 'sine', 0.4); setTimeout(function () { beep(990, 0.16, 'sine', 0.35); }, 120); }
    else if (name === 'down') { beep(360, 0.18, 'triangle', 0.35); setTimeout(function () { beep(240, 0.24, 'triangle', 0.3); }, 130); }
    else if (name === 'agent') { beep(880, 0.1, 'sine', 0.4); setTimeout(function () { beep(1180, 0.14, 'sine', 0.3); }, 130); }
  }

  /* ---------------- 事件仲裁 ---------------- */
  var PRIORITY = { 'quota.change': 80, 'music.track': 30, 'agent.session': 50, 'market.tick': 60 };
  var lastBubble = 0;
  var lowWarned = false;

  function handle(type, data) {
    if (type === 'quota.change') {
      quota = data;
      renderQuota();
      reportSoon();
      if (data.remaining < 10 && !lowWarned) {
        lowWarned = true;
        var speak = window.__deskmaidPet && window.__deskmaidPet.say;
        if (!quiet && !document.hidden && speak) speak('配额快见底啦！' + data.window + ' 只剩 ' + Math.round(data.remaining) + '% 了喵…', 3800);
      }
      if (data.remaining >= 20) lowWarned = false;
    } else if (type === 'music.track') {
      track = data;
      renderTrack();
      reportSoon();
    } else if (type === 'settings.scale') {
      S.scale = data.scale; applyScale();
    } else if (type === 'settings.opacity') {
      S.opacity = data.opacity; applyOpacity(S.opacity);
    } else if (type === 'settings.muted') {
      S.muted = data.muted;
    }
  }

  /* ---------------- 应用设置 ---------------- */
  function applyScale() {
    petArt.style.setProperty('--s', String(S.scale));
    layout();
  }
  function applyOpacity(v) {
    pet.style.setProperty('--pet-opacity', String(v));
  }

  // 悬停提亮：看不清的宠物也要点得到
  pet.addEventListener('mouseenter', function () {
    pet.style.setProperty('--pet-opacity', String(Math.max(S.opacity, 0.85)));
  });
  pet.addEventListener('mouseleave', function () {
    setTimeout(function () { pet.style.setProperty('--pet-opacity', String(S.opacity)); }, 1200);
  });

  // 点击/投喂音效（不干扰原有交互）
  pet.addEventListener('pointerup', function () { play('meow'); });
  pet.addEventListener('dblclick', function () { play('feed'); });

  // 缩放：⌘ + 滚轮 / 捏合
  pet.addEventListener('wheel', function (e) {
    if (!(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    var next = Math.min(2, Math.max(0.6, S.scale + (e.deltaY < 0 ? 0.05 : -0.05)));
    next = Math.round(next * 20) / 20;
    S.scale = next;
    applyScale();
    dm.setScale(next);
  }, { passive: false });

  // 透明度：⌘⇧ + 滚轮
  document.addEventListener('wheel', function (e) {
    if (!(e.metaKey && e.shiftKey)) return;
    e.preventDefault();
    var next = Math.min(1, Math.max(0.3, S.opacity + (e.deltaY < 0 ? 0.05 : -0.05)));
    next = Math.round(next * 20) / 20;
    S.opacity = next;
    applyOpacity(next);
    dm.setOpacity(next);
  }, { passive: false });


  /* ---------------- 首次引导 ---------------- */
  function initOnboarding() {
    if (localStorage.getItem('deskmaid.onboarded')) return;
    var api = window.__deskmaidPet;
    if (!api || !api.say) return;
    var lines = [
      '主人好～按住喵桃可以把我拖到喜欢的地方哦！',
      '点一下喵桃，我会打招呼，还会打开面板呢～',
      '右键点我，可以缩放、调透明度、静音和退出喵！'
    ];
    lines.forEach(function (line, i) {
      setTimeout(function () { if (!quiet && !document.hidden) api.say(line, 4200); }, 1400 + i * 4400);
    });
    setTimeout(function () { localStorage.setItem('deskmaid.onboarded', '1'); }, 16500);
  }

  /* ---------------- 猫猫看光标（全局光标驱动） ----------------
     窗口只有宠物大，页面拿不到窗口外的 mousemove，所以位置来自 Rust 的
     deskmaid-cursor 事件（窗口内坐标，可为负/超出）。行为只做三件能看懂的事：
     1) 光标在左/右侧超过 60px → 转身朝向光标（有 0.5s 迟滞，避免来回翻）
     2) 光标在头顶上方 → 微微抬头；在下方 → 微微低头
     3) 光标进入 160px 范围 → 停下手上的小动作，看着你                    */
  function initMouseChase() {
    var face = 1, faceAt = 0, near = false;
    function onCursor(x, y) {
      if (localStorage.getItem('deskmaid.mouseFollow') === 'off') return;
      var panelOpen = document.getElementById('panel') &&
        document.getElementById('panel').classList.contains('show');
      if (panelOpen) return;
      var r = petArt.getBoundingClientRect();
      if (!r.width) return;
      var cx = r.left + r.width / 2;
      var headY = r.top + r.height * 0.28;
      var dx = x - cx, dy = y - headY;
      var now = Date.now();

      // 1) 转身
      var want = dx < -60 ? -1 : dx > 60 ? 1 : face;
      if (want !== face && now - faceAt > 500) {
        face = want; faceAt = now;
        pet.style.setProperty('--face', String(face));
      }
      // 2) 抬头 / 低头：只按竖直方向，幅度 ±2.5°，朝向翻转后符号自动跟随
      var tilt = Math.max(-1, Math.min(1, dy / 260)) * -2.5;
      petArt.style.setProperty('--lookr', tilt.toFixed(2) + 'deg');
      petArt.style.setProperty('--lookx', '0px');
      petArt.style.setProperty('--looky', (Math.max(-1, Math.min(1, dy / 260)) * 1.5).toFixed(1) + 'px');
      pet.style.setProperty('--cx', '0px');
      pet.style.setProperty('--cy', '0px');
      pet.style.setProperty('--trackr', '0deg');

      // 3) 注意到：靠近时打断随机小动作，回到待机看着你
      var dist = Math.hypot(dx, dy);
      var isNear = dist < 160;
      if (isNear && !near) {
        var api = window.__deskmaidPet;
        var pose = api && api.state ? api.state.pose : 'idle';
        var ambient = ['play','relax','curious','tail','ear','back','crouch','box','yawn'];
        if (api && ambient.indexOf(pose) >= 0) api.setPose('idle', 0);
      }
      near = isNear;
    }
    T.event.listen('deskmaid-cursor', function (e) {
      var p = e.payload || {};
      if (typeof p.x === 'number') onCursor(p.x, p.y);
    });
    // 浏览器里预览原型时，退回页面内 mousemove
    document.addEventListener('mousemove', function (e) {
      if (!window.__deskmaidCursorSeen) onCursor(e.clientX, e.clientY);
    }, { passive: true });
    T.event.listen('deskmaid-cursor', function () { window.__deskmaidCursorSeen = true; });
  }

  /* ---------------- 自定义右键菜单 ---------------- */
  function initContextMenu() {
    var menu = document.createElement('div');
    menu.className = 'dm-ctx';
    var items = [
      ['放大 +', function () { S.scale = Math.min(2, Math.round((S.scale + 0.1) * 10) / 10); applyScale(); dm.setScale(S.scale); }],
      ['缩小 −', function () { S.scale = Math.max(0.6, Math.round((S.scale - 0.1) * 10) / 10); applyScale(); dm.setScale(S.scale); }],
      ['恢复 100%', function () { S.scale = 1; applyScale(); dm.setScale(1); }],
      ['—'],
      ['半透明 / 不透明', function () {
        S.opacity = S.opacity < 1 ? 1 : 0.55;
        applyOpacity(S.opacity); dm.setOpacity(S.opacity);
      }],
      ['静音 / 取消静音', function () { S.muted = !S.muted; dm.setMuted(S.muted); }],
      ['—'],
      ['摸摸头', function () {
        var api = window.__deskmaidPet;
        if (api) api.setPose('happy', 3000, '嘿嘿～被主人摸头了，好开心！');
        play('meow');
      }],
      ['打开面板', function () { dm.togglePanel(); }]
    ];
    items.forEach(function (it) {
      if (it[0] === '—') { menu.appendChild(document.createElement('hr')); return; }
      var b = document.createElement('button');
      b.textContent = it[0];
      b.addEventListener('click', function () { it[1](); menu.classList.remove('on'); });
      menu.appendChild(b);
    });
    document.body.appendChild(menu);

    pet.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) return; // Shift+右键：原型的探头彩蛋
      var x = Math.min(e.clientX, window.innerWidth - 170);
      var y = Math.min(e.clientY, window.innerHeight - 260);
      menu.style.left = Math.max(8, x) + 'px';
      menu.style.top = Math.max(8, y) + 'px';
      menu.classList.add('on');
    });
    document.addEventListener('pointerdown', function (e) {
      if (!menu.contains(e.target)) menu.classList.remove('on');
    }, true);
    window.addEventListener('blur', function () { menu.classList.remove('on'); });
  }

  /* ---------------- 拖拽倾角 ---------------- */
  function initDragFeel() {
    var pressing = false;
    pet.addEventListener('pointerdown', function () { pressing = true; });
    window.addEventListener('pointermove', function (e) {
      if (!pressing) return;
      pet.style.setProperty('--dragrot', '-3deg');
    });
    window.addEventListener('pointerup', function () {
      pressing = false;
      pet.style.setProperty('--dragrot', '0deg');
    });
    window.addEventListener('blur', function () {
      pressing = false;
      pet.style.setProperty('--dragrot', '0deg');
    });
  }

  /* ---------------- 长按摸头 ---------------- */
  function spawnHeart(i) {
    var r = pet.getBoundingClientRect();
    var el = document.createElement('img');
    el.src = 'assets/components/heart_red_big.png';
    el.style.cssText = 'position:fixed;z-index:95;pointer-events:none;width:22px;left:' +
      Math.round(r.left + 55 + i * 18) + 'px;top:' + Math.round(r.top + 12) +
      'px;opacity:1;transition:transform 1.1s ease-out,opacity 1.1s';
    document.body.appendChild(el);
    requestAnimationFrame(function () {
      el.style.transform = 'translateY(-62px) scale(1.25)';
      el.style.opacity = '0';
    });
    setTimeout(function () { el.remove(); }, 1200);
  }

  function initLongPress() {
    var timer = null;
    function stop() { clearTimeout(timer); timer = null; }
    pet.addEventListener('pointerdown', function () {
      stop();
      timer = setTimeout(function () {
        if (quiet || document.hidden) return;
        var api = window.__deskmaidPet;
        if (api && api.setPose) api.setPose('happy', 3000, '呼噜呼噜～喵桃好舒服…');
        play('meow');
        for (var i = 0; i < 4; i++) spawnHeart(i);
      }, 1000);
    });
    pet.addEventListener('pointerup', stop);
    pet.addEventListener('pointerleave', stop);
    window.addEventListener('blur', stop);
  }

  /* ---------------- ESC 关闭独立面板 ---------------- */
  function initEsc() {
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') dm.closePanel();
    });
  }

  /* ---------------- 离开静默 ---------------- */
  function initQuiet() {
    window.addEventListener('blur', function () { quiet = true; });
    window.addEventListener('focus', function () { quiet = false; });
    document.addEventListener('visibilitychange', function () {
      quiet = document.hidden;
    });
  }

  /* ---------------- 启动 ---------------- */
  dm.getQuota = function () { return T.core.invoke('get_quota'); };
  dm.getQuota().then(function (q) {
    if (q) { handle('quota.change', q); }
  }).catch(function () {});

  dm.getSettings().then(function (s) {
    S.scale = s.scale; S.opacity = s.opacity; S.volume = s.volume; S.muted = s.muted;
    applyOpacity(S.opacity);
    applyScale();
    try { layout(); } catch (err) { console.warn('layout failed', err); }
    initMouseChase();
    initContextMenu();
    initDragFeel();
    initEsc();
    initLongPress();
    initQuiet();
    initOnboarding();
    setTimeout(report, 900); // 等过渡结束再自报，避免读到动画中途的值
  }).catch(function () {});

  var listening = false;
  T.event.listen('deskmaid-event', function (e) {
    listening = true;
    var p = e.payload || {};
    if (p.type) handle(p.type, p.data || {});
  }).then(function () { listening = true; reportSoon(); });

  // 市场演示按钮也给个声音，方便验收音效链路
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-demo');
      play(k === 'up' ? 'up' : k === 'down' ? 'down' : k === 'agent' ? 'agent' : 'meow');
    });
  });

  // 自报状态，供无截屏环境下验收
  var reportTimer = null;
  function report() {
    var petEl = document.getElementById('petWrap');
    var art = document.getElementById('petArt');
    T.core.invoke('frontend_ready', {
      info: {
        hud: !!document.getElementById('dmQuota'),
        pet: !!petEl,
        sprites: document.querySelectorAll('img[src*="assets/sprites"]').length,
        scaleVar: art ? getComputedStyle(art).getPropertyValue('--s') : '',
        petOpacity: petEl ? getComputedStyle(petEl).opacity : '',
        targetOpacity: S.opacity,
        opacityVar: petEl ? petEl.style.getPropertyValue('--pet-opacity') : '',
        hudText: (document.getElementById('dmPct') || {}).textContent || '',
        track: (document.getElementById('dmTrack') || {}).textContent || '',
        listening: listening,
        anim: (function(){ var st=document.querySelector('.dm-anim'); return st ? getComputedStyle(st).animationName : ''; })(),
        frameSrc: (function(){ var p=document.getElementById('pet'); return p ? String(p.getAttribute('src')||'').split('/').pop() : ''; })()
      }
    });
  }
  setTimeout(report, 1200);
  function reportSoon() {
    if (reportTimer) return;
    reportTimer = setTimeout(function () { reportTimer = null; report(); }, 800);
  }

  window.__deskmaidHud = { handle: handle, play: play, state: S };
})();
