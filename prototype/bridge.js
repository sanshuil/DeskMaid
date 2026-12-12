/* Tauri 桥接层：把 window.deskmaid 映射到 Rust 命令。
   普通浏览器里（没有 window.__TAURI__）什么都不做，原型照常运行。 */
(function () {
  var T = window.__TAURI__;
  if (!T || !T.core || !T.core.invoke) return;

  var invoke = T.core.invoke;

  window.deskmaid = {
    tauri: true,

    /* 桌宠窗口只有宠物那么大，不需要点击穿透；保留空实现兼容原型的 embed 逻辑。 */
    setIgnore: function () {},

    getSettings: function () { return invoke('get_settings'); },
    setSettings: function (patch) { return invoke('set_settings', { patch: patch }); },

    setScale: function (v) { return invoke('pet_scale', { value: v }); },
    setOpacity: function (v) { return invoke('pet_opacity', { value: v }); },
    setVolume: function (v) { return invoke('set_volume', { value: v }); },
    setMuted: function (b) { return invoke('set_muted', { value: !!b }); },

    /* 窗口拖动：由系统接管，手感与原生窗口一致 */
    startDrag: function () { return invoke('start_drag'); },
    savePosition: function () { return invoke('save_window_pos'); },

    /* 面板是独立窗口 */
    togglePanel: function () { return invoke('toggle_panel'); },
    closePanel: function () { return invoke('close_panel'); },
    panelResize: function (mode) { return invoke('panel_resize', { mode: mode }); },

    musicToggle: function () { return invoke('music_toggle'); },
    musicNext: function () { return invoke('music_next'); },
    getQuota: function () { return invoke('get_quota'); },
    quit: function () { invoke('quit_app'); }
  };
})();
