/* DeskMaid · Live2D 渲染层
   - 用 PixiJS 6 + pixi-live2d-display（Cubism 4）在透明画布上渲染 .model3.json 模型
   - 呼吸、眨眼、物理（耳朵/尾巴/衣摆）由模型自带参数驱动，不再靠换图
   - 看光标：头部 / 身体角度按全局光标平滑插值（Tauri 的 deskmaid-cursor 事件；浏览器下用 mousemove）
   - 点击：命中 Body 区域播放 TapBody 动作；状态事件映射到动作组 + 表情参数
   启用方式：URL 带 ?live2d=Wanko（或其它 models/ 下的模型名），或 localStorage deskmaid.live2d=Wanko */
(function () {
  var params = new URLSearchParams(location.search);
  if (params.has('panel')) return;            // 面板窗口不渲染宠物
  var direct = params.get('live2d') || (function () {
    try { return localStorage.getItem('deskmaid.live2d'); } catch (e) { return null; }
  })();
  if (direct) { start(direct); return; }
  var dm = window.deskmaid;
  if (dm && dm.getSettings) {
    dm.getSettings().then(function (s) { if (s && s.live2d) start(s.live2d); }).catch(function () {});
  }

function start(modelName) {
  if (!window.PIXI || !PIXI.live2d || !window.Live2DCubismCore) {
    console.warn('[live2d] 运行时缺失，回退到 PNG 渲染');
    return;
  }

  var MODEL_URL = 'vendor/live2d/models/' + modelName + '/' + modelName + '.model3.json';
  var art = document.getElementById('petArt');
  var petWrap = document.getElementById('petWrap');
  if (!art || !petWrap) return;

  document.body.classList.add('live2d-on');
  var style = document.createElement('style');
  style.textContent = [
    'body.live2d-on #pet, body.live2d-on #petGhost { visibility: hidden !important; }',
    'body.live2d-on .dm-anim { animation: none !important; }',
    '#l2dCanvas { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }'
  ].join('\n');
  document.head.appendChild(style);

  var canvas = document.createElement('canvas');
  canvas.id = 'l2dCanvas';
  art.appendChild(canvas);

  var app = new PIXI.Application({
    view: canvas,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
    width: art.clientWidth || 200,
    height: art.clientHeight || 196
  });

  var model = null;
  var target = { x: 0, y: 0 };      // 归一化视线目标 -1..1
  var current = { x: 0, y: 0 };
  var emotion = { tere: 0 };        // 脸红等表情参数
  var lastTap = 0;

  function fit() {
    if (!model) return;
    var w = art.clientWidth, h = art.clientHeight;
    app.renderer.resize(w, h);
    model.scale.set(1);
    var s = Math.min(w / model.width, h / model.height) * 0.98;
    model.scale.set(s);
    model.x = (w - model.width) / 2;
    model.y = h - model.height;          // 贴底，和 PNG 版落点一致
  }

  PIXI.live2d.Live2DModel.from(MODEL_URL, { autoInteract: false }).then(function (m) {
    model = m;
    app.stage.addChild(model);
    fit();
    window.addEventListener('resize', fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(art);

    // 表情参数（脸红）：在模型更新前写入；视线交给内置 focusController
    var core = model.internalModel.coreModel;
    var ids = {};
    try {
      Array.prototype.slice.call(core.getModel().parameters.ids).forEach(function (id) {
        ids[String(id).toLowerCase().replace(/[^a-z]/g, '')] = String(id);
      });
    } catch (e) {}
    function pid(name) { return ids[name.toLowerCase().replace(/[^a-z]/g, '')] || null; }
    var P = { blush: pid('ParamCheek') || pid('ParamTere') };
    model.internalModel.on('beforeModelUpdate', function () {
      if (emotion.tere > 0 && P.blush) {
        core.setParameterValueById(P.blush, emotion.tere);
        emotion.tere = Math.max(0, emotion.tere - 0.01);
      }
    });
    window.__deskmaidLive2DParams = P;

    window.__deskmaidLive2D = { model: model, motion: motion, look: look, ready: true };
    console.log('[live2d] 模型已加载:', modelName);
    var TT = window.__TAURI__;
    if (TT && TT.core && TT.core.invoke) {
      TT.core.invoke('frontend_ready', { info: { live2d: modelName, live2dReady: true } }).catch(function () {});
    }
  }).catch(function (err) {
    console.error('[live2d] 模型加载失败，回退到 PNG', err);
    document.body.classList.remove('live2d-on');
    canvas.remove();
  });

  /* ---------- 视线：参数为窗口内坐标（可在窗口外） ---------- */
  function look(x, y) {
    var r = art.getBoundingClientRect();
    if (!r.width) return;
    var cx = r.left + r.width / 2, cy = r.top + r.height * 0.35;
    // 用 400px 作为满偏距离，远处的光标也只是"看过去"而不是扭到极限
    target.x = Math.max(-1, Math.min(1, (x - cx) / 400));
    target.y = Math.max(-1, Math.min(1, (cy - y) / 400));
    if (model) model.internalModel.focusController.focus(target.x, target.y);
  }

  /* ---------- 动作 ---------- */
  function motion(group, priority) {
    if (!model) return;
    var groups = model.internalModel.motionManager.definitions || {};
    if (!groups[group]) group = groups.TapBody ? 'TapBody' : 'Idle';
    // 2 = NORMAL，3 = FORCE
    model.motion(group, undefined, priority == null ? 2 : priority);
  }

  /* 状态 → 动作组 / 表情。没有对应动作组的状态保持 Idle，只调表情 */
  var STATE_MAP = {
    happy: { motion: 'TapBody', tere: 0.8 },
    love: { motion: 'TapBody', tere: 1 },
    excited: { motion: 'TapBody' },
    cheer: { motion: 'TapBody' },
    shy: { tere: 1 },
    market_up: { motion: 'TapBody' },
    angry: {},
    sad: {},
    idle: {}
  };

  // 让原型里的 setPose 同时驱动 Live2D
  var hook = setInterval(function () {
    var api = window.__deskmaidPet;
    if (!api || !api.setPose || api.__l2dHooked) return;
    var orig = api.setPose;
    api.setPose = function (name, ms, line) {
      orig.apply(this, arguments);
      var m = STATE_MAP[name];
      if (m) {
        if (m.motion) motion(m.motion, 3);
        if (m.tere) emotion.tere = m.tere;
      }
    };
    api.__l2dHooked = true;
    clearInterval(hook);
  }, 100);

  /* ---------- 视线来源 ---------- */
  var T = window.__TAURI__;
  var cursorSeen = false;
  if (T && T.event && T.event.listen) {
    T.event.listen('deskmaid-cursor', function (e) {
      cursorSeen = true;
      var p = e.payload || {};
      if (typeof p.x === 'number') look(p.x, p.y);
    });
  }
  document.addEventListener('mousemove', function (e) {
    if (!cursorSeen) look(e.clientX, e.clientY);
  }, { passive: true });

  /* ---------- 点击身体：播放 TapBody（与原型的点击开面板并存） ---------- */
  petWrap.addEventListener('pointerup', function (e) {
    if (!model) return;
    var now = Date.now();
    if (now - lastTap < 600) return;   // 防连点
    lastTap = now;
    var r = art.getBoundingClientRect();
    var hit = model.hitTest(e.clientX - r.left, e.clientY - r.top);
    if (hit && hit.indexOf('Body') >= 0) motion('TapBody', 3);
  });
}
})();
