// DeskMaid · 猫娘女仆桌宠（Rust + Tauri 2）
//
// 职责边界：
//   Rust 侧 = 窗口（透明/置顶/穿透）、托盘、设置持久化、系统数据采集（Magpie 配额、Now Playing）
//   前端    = 一切视觉与交互（复用 prototype/ 的原型）
//
// 设计文档：docs/design/prd-v2-rust-rewrite.md、prd-v3-plugins-and-integrations.md

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod settings;

use serde_json::{json, Value};
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_single_instance::init as single_instance;

use settings::{config_dir, load, save, Settings};

struct AppState {
    settings: Mutex<Settings>,
    ignore_cursor: Mutex<bool>,
    magpie: Mutex<String>,   // "on" | "off" | "error"
    music: Mutex<String>,    // "on" | "denied" | "off"
    bus: Mutex<Vec<String>>, // 最近事件类型
    diag: Mutex<Value>,      // 前端自报状态
}

fn now_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

fn push_bus(state: &AppState, kind: &str) {
    if let Ok(mut bus) = state.bus.lock() {
        bus.push(kind.to_string());
        while bus.len() > 5 {
            bus.remove(0);
        }
    }
}

pub(crate) fn emit_event(app: &AppHandle, state: &AppState, kind: &str, data: Value) {
    push_bus(state, kind);
    let _ = app.emit(
        "deskmaid-event",
        json!({ "type": kind, "ts": now_ms(), "data": data }),
    );
}

/// 把当前真实状态写到 status.json，供外部验收（本机 screencapture 不可用）。
pub(crate) fn write_status(app: &AppHandle, state: &AppState) {
    let win = app.get_webview_window("main");
    let (mut x, mut y, mut w, mut h) = (0.0, 0.0, 0.0, 0.0);
    if let Some(win) = &win {
        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.inner_size()) {
            x = pos.x as f64;
            y = pos.y as f64;
            w = size.width as f64;
            h = size.height as f64;
        }
    }
    let s = state.settings.lock().map(|g| g.clone()).unwrap_or_default();
    let payload = json!({
        "ts": now_ms(),
        "window": { "x": x, "y": y, "w": w, "h": h },
        "scale": s.scale,
        "opacity": s.opacity,
        "volume": s.volume,
        "muted": s.muted,
        "ignoreCursor": *state.ignore_cursor.lock().unwrap_or_else(|e| e.into_inner()),
        "magpie": *state.magpie.lock().unwrap_or_else(|e| e.into_inner()),
        "music": *state.music.lock().unwrap_or_else(|e| e.into_inner()),
        "busEvents": state.bus.lock().map(|b| b.clone()).unwrap_or_default(),
        "settingsPath": settings::settings_path().to_string_lossy(),
        "trayReady": true,
        "frontend": state.diag.lock().map(|d| d.clone()).unwrap_or_else(|_| json!({}))
    });
    let _ = std::fs::write(
        config_dir().join("status.json"),
        serde_json::to_string_pretty(&payload).unwrap_or_default(),
    );
}


// ---------- 窗口几何 ----------

/// 桌宠窗口尺寸：宠物基准 200×252，按缩放放大，另留气泡/装饰的余量。
fn pet_window_size(scale: f64) -> (f64, f64) {
    let s = scale.clamp(0.6, 2.0);
    ((200.0 * s + 80.0).round(), (252.0 * s + 120.0).round())
}

fn monitor_bounds(app: &AppHandle) -> (f64, f64, f64, f64) {
    if let Ok(Some(m)) = app.primary_monitor() {
        let sf = m.scale_factor();
        return (
            m.position().x as f64 / sf,
            m.position().y as f64 / sf,
            m.size().width as f64 / sf,
            m.size().height as f64 / sf,
        );
    }
    (0.0, 0.0, 1440.0, 900.0)
}

fn default_pet_position(app: &AppHandle, scale: f64) -> (f64, f64) {
    let (mw, mh, sw, sh) = monitor_bounds(app);
    let (w, h) = pet_window_size(scale);
    (mw + sw - w - 24.0, mh + sh - h - 24.0)
}

fn panel_size(mode: &str) -> (f64, f64) {
    if mode == "detail" { (780.0, 760.0) } else { (340.0, 700.0) }
}

/// 面板贴着宠物放：优先左边，放不下就右边；再夹到屏幕内。
fn panel_position(app: &AppHandle, w: f64, h: f64) -> (f64, f64) {
    let (mx, my, sw, sh) = monitor_bounds(app);
    let (mut px, mut py) = (mx + 40.0, my + 40.0);
    if let Some(pet) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size)) = (pet.outer_position(), pet.inner_size()) {
            let sf = pet.scale_factor().unwrap_or(1.0);
            let px0 = pos.x as f64 / sf;
            let py0 = pos.y as f64 / sf;
            let pw0 = size.width as f64 / sf;
            let ph0 = size.height as f64 / sf;
            px = px0 - w - 10.0;
            if px < mx + 8.0 {
                px = px0 + pw0 + 10.0;
            }
            py = py0 + ph0 - h;
        }
    }
    px = px.clamp(mx + 8.0, (mx + sw - w - 8.0).max(mx + 8.0));
    py = py.clamp(my + 8.0, (my + sh - h - 8.0).max(my + 8.0));
    (px, py)
}

fn create_panel(app: &AppHandle, mode: &str) -> tauri::Result<()> {
    if let Some(p) = app.get_webview_window("panel") {
        let _ = p.show();
        return Ok(());
    }
    let (w, h) = panel_size(mode);
    let (x, y) = panel_position(app, w, h);
    WebviewWindowBuilder::new(
        app,
        "panel",
        WebviewUrl::App("desktop-pet-prototype.html?panel=1".into()),
    )
    .title("DeskMaid 面板")
    .inner_size(w, h)
    .position(x, y)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .visible(true)
    .build()?;
    Ok(())
}

fn resize_panel(app: &AppHandle, mode: &str) {
    if let Some(p) = app.get_webview_window("panel") {
        let (w, h) = panel_size(mode);
        let (x, y) = panel_position(app, w, h);
        let _ = p.set_size(tauri::LogicalSize::new(w, h));
        let _ = p.set_position(tauri::LogicalPosition::new(x, y));
    }
}

/// 缩放时保持右下角不动，避免宠物"跳"。
fn apply_pet_window(app: &AppHandle, scale: f64) {
    if let Some(w) = app.get_webview_window("main") {
        let (ow, oh) = (w.inner_size().map(|s| s.width as f64).unwrap_or(0.0),
                        w.inner_size().map(|s| s.height as f64).unwrap_or(0.0));
        let sf = w.scale_factor().unwrap_or(1.0);
        let (nw, nh) = pet_window_size(scale);
        let old_pos = w.outer_position().ok();
        let _ = w.set_size(tauri::LogicalSize::new(nw, nh));
        if let Some(pos) = old_pos {
            let nx = pos.x as f64 / sf + (ow / sf - nw);
            let ny = pos.y as f64 / sf + (oh / sf - nh);
            let _ = w.set_position(tauri::LogicalPosition::new(nx, ny));
        }
    }
}

// ---------- 命令 ----------

#[tauri::command]
fn get_settings(state: State<AppState>) -> Settings {
    state.settings.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
fn set_settings(app: AppHandle, state: State<AppState>, patch: Value) -> Settings {
    let mut s = state.settings.lock().map(|g| g.clone()).unwrap_or_default();
    let mut base = serde_json::to_value(&s).unwrap_or_else(|_| json!({}));
    if let (Some(map), Some(p)) = (base.as_object_mut(), patch.as_object()) {
        for (k, v) in p {
            map.insert(k.clone(), v.clone());
        }
    }
    if let Ok(next) = serde_json::from_value::<Settings>(base) {
        s = next;
    }
    s.clamp();
    save(&s);
    if let Ok(mut guard) = state.settings.lock() {
        *guard = s.clone();
    }
    write_status(&app, &state);
    s
}

#[tauri::command]
fn set_ignore_cursor(app: AppHandle, state: State<AppState>, ignore: bool) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_ignore_cursor_events(ignore);
    }
    if let Ok(mut g) = state.ignore_cursor.lock() {
        *g = ignore;
    }
    write_status(&app, &state);
}

#[tauri::command]
fn pet_scale(app: AppHandle, state: State<AppState>, value: f64) -> f64 {
    let v = value.clamp(0.6, 2.0);
    if let Ok(mut s) = state.settings.lock() {
        s.scale = v;
        save(&s);
    }
    apply_pet_window(&app, v);
    write_status(&app, &state);
    v
}

#[tauri::command]
fn pet_opacity(app: AppHandle, state: State<AppState>, value: f64) -> f64 {
    let v = value.clamp(0.3, 1.0);
    if let Ok(mut s) = state.settings.lock() {
        s.opacity = v;
        save(&s);
    }
    write_status(&app, &state);
    v
}

#[tauri::command]
fn set_volume(app: AppHandle, state: State<AppState>, value: f64) -> f64 {
    let v = value.clamp(0.0, 1.0);
    if let Ok(mut s) = state.settings.lock() {
        s.volume = v;
        save(&s);
    }
    write_status(&app, &state);
    v
}

#[tauri::command]
fn set_muted(app: AppHandle, state: State<AppState>, value: bool) -> bool {
    if let Ok(mut s) = state.settings.lock() {
        s.muted = value;
        save(&s);
    }
    write_status(&app, &state);
    value
}

/// 前端启动时主动拉一次当前配额，避免错过启动瞬间的事件。
#[tauri::command]
fn get_quota() -> Value {
    match fetch_quota() {
        Some((window, remaining, provider, resets)) => json!({
            "window": window, "remaining": remaining, "provider": provider, "resetsAt": resets
        }),
        None => Value::Null,
    }
}

/// 前端启动后自报：宠物元素在不在、HUD 有没有建起来、缩放变量有没有生效。
#[tauri::command]
fn frontend_ready(app: AppHandle, state: State<AppState>, info: Value) {
    if let Ok(mut d) = state.diag.lock() {
        match (d.as_object_mut(), info.as_object()) {
            (Some(obj), Some(new)) => {
                for (k, v) in new {
                    obj.insert(k.clone(), v.clone());
                }
            }
            _ => *d = info,
        }
    }
    write_status(&app, &state);
}


#[tauri::command]
fn start_drag(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.start_dragging();
    }
}

#[tauri::command]
fn save_window_pos(app: AppHandle, state: State<AppState>) {
    if let Some(w) = app.get_webview_window("main") {
        if let Ok(pos) = w.outer_position() {
            let sf = w.scale_factor().unwrap_or(1.0);
            if let Ok(mut s) = state.settings.lock() {
                s.x = Some(pos.x as f64 / sf);
                s.y = Some(pos.y as f64 / sf);
                save(&s);
            }
        }
    }
    write_status(&app, &state);
}

#[tauri::command]
fn toggle_panel(app: AppHandle) {
    if let Some(p) = app.get_webview_window("panel") {
        if p.is_visible().unwrap_or(false) {
            let _ = p.hide();
        } else {
            let _ = p.show();
            let _ = p.set_focus();
        }
        return;
    }
    let _ = create_panel(&app, "compact");
}

#[tauri::command]
fn close_panel(app: AppHandle) {
    if let Some(p) = app.get_webview_window("panel") {
        let _ = p.hide();
    }
}

#[tauri::command]
fn panel_resize(app: AppHandle, mode: String) {
    resize_panel(&app, &mode);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// 只做代理：把命令转发给真正在放的播放器，绝不注册成 Now Playing 宿主。
#[tauri::command]
fn music_toggle() {
    let _ = osascript(r#"
if application "Music" is running then
  tell application "Music" to playpause
  return "ok"
end if
if application "Spotify" is running then
  tell application "Spotify" to playpause
  return "ok"
end if
return "none"
"#);
}

#[tauri::command]
fn music_next() {
    let _ = osascript(r#"
if application "Music" is running then
  tell application "Music" to next track
  return "ok"
end if
if application "Spotify" is running then
  tell application "Spotify" to next track
  return "ok"
end if
return "none"
"#);
}

// ---------- 外部集成 ----------

/// Magpie 网关地址：读它自己写下的 gateway.json，端口变了也不会错。
fn magpie_addr() -> Option<String> {
    let home = std::env::var("HOME").ok()?;
    let path = format!("{home}/.config/magpie/gateway.json");
    let text = std::fs::read_to_string(path).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    v.get("addr").and_then(|a| a.as_str()).map(|s| s.to_string())
}

fn http_get(addr: &str, path: &str) -> Option<String> {
    let out = Command::new("/usr/bin/curl")
        .args(["-s", "-m", "3", &format!("http://{addr}{path}")])
        .output()
        .ok()?;
    if !out.status.success() || out.stdout.is_empty() {
        return None;
    }
    String::from_utf8(out.stdout).ok()
}

/// 返回 (最紧张的窗口名, 剩余百分比, 供应商, 重置时间)
pub(crate) fn fetch_quota() -> Option<(String, f64, String, String)> {
    let addr = magpie_addr()?;
    let body = http_get(&addr, "/v1/magpie/quotas")?;
    let v: Value = serde_json::from_str(&body).ok()?;
    let mut best: Option<(String, f64, String, String)> = None;
    for item in v.get("data")?.as_array()? {
        let provider = item.get("provider").and_then(|x| x.as_str()).unwrap_or("?");
        let name = item.get("name").and_then(|x| x.as_str()).unwrap_or(provider);
        let plan = item.get("plan").and_then(|x| x.as_str()).unwrap_or("");
        // 免费计划且额度为 0 的账号是死账号，不该成为"最紧张"的那个
        let dead_free = plan.to_lowercase().contains("free");
        for w in item.get("windows").and_then(|x| x.as_array()).cloned().unwrap_or_default() {
            let wname = w.get("name").and_then(|x| x.as_str()).unwrap_or("");
            let remaining = w.get("remaining").and_then(|x| x.as_f64()).unwrap_or(100.0);
            let used = w.get("used").and_then(|x| x.as_f64()).unwrap_or(0.0);
            if (dead_free && remaining <= 0.0) || (used <= 0.0 && remaining <= 0.0) {
                continue;
            }
            let resets = w.get("resetsAt").and_then(|x| x.as_str()).unwrap_or("");
            let better = match &best {
                None => true,
                Some((_, r, _, _)) => remaining < *r,
            };
            if better {
                best = Some((
                    format!("{name} · {wname}"),
                    remaining,
                    provider.to_string(),
                    resets.to_string(),
                ));
            }
        }
    }
    best
}

/// Now Playing：只读 + 代理控制，不注册 MPNowPlayingInfoCenter，不碰媒体键。
/// 跑外部命令，超时就杀掉。TCC 授权弹窗会阻塞 osascript，绝不能让采集线程卡住。
fn run_with_timeout(program: &str, args: &[&str], secs: u64) -> Option<(bool, String, String)> {
    use std::process::Stdio;
    let mut child = Command::new(program)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .ok()?;
    let start = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let out = child.wait_with_output().ok()?;
                return Some((
                    status.success(),
                    String::from_utf8_lossy(&out.stdout).trim().to_string(),
                    String::from_utf8_lossy(&out.stderr).trim().to_string(),
                ));
            }
            Ok(None) => {
                if start.elapsed() > Duration::from_secs(secs) {
                    let _ = child.kill();
                    let _ = child.wait();
                    return None;
                }
                std::thread::sleep(Duration::from_millis(80));
            }
            Err(_) => return None,
        }
    }
}

fn osascript(script: &str) -> Result<String, String> {
    match run_with_timeout("/usr/bin/osascript", &["-e", script], 3) {
        Some((true, out, _)) => Ok(out),
        Some((false, _, err)) => Err(err),
        None => Err("timeout".into()),
    }
}

fn player_running() -> bool {
    for name in ["Music", "Spotify"] {
        if let Some((true, out, _)) = run_with_timeout("/usr/bin/pgrep", &["-x", name], 1) {
            if !out.is_empty() {
                return true;
            }
        }
    }
    false
}

fn fetch_now_playing() -> Option<(String, String, String, f64, f64)> {
    if !player_running() {
        return None;
    }
    let music = r#"
if application "Music" is running then
  tell application "Music"
    if player state is not stopped then
      return "Music|" & (player state as text) & "|" & (name of current track) & "|" & (artist of current track) & "|" & (player position as text) & "|" & (duration of current track as text)
    end if
  end tell
end if
return ""
"#;
    let spotify = r#"
if application "Spotify" is running then
  tell application "Spotify"
    if player state is not stopped then
      return "Spotify|" & (player state as text) & "|" & (name of current track) & "|" & (artist of current track) & "|" & (player position as text) & "|" & ((duration of current track) / 1000 as text)
    end if
  end tell
end if
return ""
"#;
    for script in [music, spotify] {
        match osascript(script) {
            Ok(line) if !line.is_empty() => {
                let parts: Vec<&str> = line.split('|').collect();
                if parts.len() >= 6 {
                    return Some((
                        parts[1].to_string(),
                        parts[2].to_string(),
                        parts[3].to_string(),
                        parts[4].parse().unwrap_or(0.0),
                        parts[5].parse().unwrap_or(0.0),
                    ));
                }
            }
            Ok(_) => {}
            Err(e) => {
                if e.contains("-1743") || e.contains("not allowed") {
                    return None;
                }
            }
        }
    }
    None
}

// ---------- 启动 ----------

fn main() {
    let initial = load();

    tauri::Builder::default()
        .plugin(single_instance(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
            }
        }))
        .manage(AppState {
            settings: Mutex::new(initial.clone()),
            ignore_cursor: Mutex::new(true),
            magpie: Mutex::new("off".into()),
            music: Mutex::new("off".into()),
            bus: Mutex::new(Vec::new()),
            diag: Mutex::new(json!({})),
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_settings,
            set_ignore_cursor,
            pet_scale,
            pet_opacity,
            set_volume,
            set_muted,
            quit_app,
            frontend_ready,
            start_drag,
            save_window_pos,
            toggle_panel,
            close_panel,
            panel_resize,
            get_quota,
            music_toggle,
            music_next
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // 窗口只有宠物那么大（Shimeji / BongoCat 的做法）：
            // 不需要点击穿透，拖动直接交给系统移动窗口。
            let s0 = app.state::<AppState>().settings.lock().map(|g| g.clone()).unwrap_or_default();
            let (pw, ph) = pet_window_size(s0.scale);
            let (dx, dy) = default_pet_position(app.handle(), s0.scale);
            let px = s0.x.unwrap_or(dx);
            let py = s0.y.unwrap_or(dy);

            let win = WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::App("desktop-pet-prototype.html?embed=1".into()),
            )
            .title("DeskMaid")
            .inner_size(pw, ph)
            .position(px, py)
            .transparent(true)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .visible(true)
            .build()?;

            let _ = win.set_ignore_cursor_events(false);

            // 托盘
            let show = MenuItemBuilder::with_id("show", "显示 / 隐藏桌宠").build(app)?;
            let s100 = MenuItemBuilder::with_id("scale100", "缩放 100%").build(app)?;
            let s125 = MenuItemBuilder::with_id("scale125", "缩放 125%").build(app)?;
            let s150 = MenuItemBuilder::with_id("scale150", "缩放 150%").build(app)?;
            let opaque = MenuItemBuilder::with_id("opaque", "不透明").build(app)?;
            let half = MenuItemBuilder::with_id("half", "半透明").build(app)?;
            let mute = MenuItemBuilder::with_id("mute", "静音 / 取消静音").build(app)?;
            let l2d = MenuItemBuilder::with_id("live2d", "切换 Live2D / 图片").build(app)?;
            let reload = MenuItemBuilder::with_id("reload", "重新加载").build(app)?;
            let quit = MenuItemBuilder::with_id("quit", "退出 DeskMaid").build(app)?;
            let menu = MenuBuilder::new(app)
                .items(&[&show, &s100, &s125, &s150, &opaque, &half, &mute, &l2d, &reload, &quit])
                .build()?;

            let icon = tauri::image::Image::from_path(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("icons-tray-template.png"),
            )?;

            let _tray = TrayIconBuilder::with_id("main")
                .icon(icon)
                .icon_as_template(true)
                .tooltip("DeskMaid · 猫娘女仆桌宠")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    let state = app.state::<AppState>();
                    let id = event.id().as_ref().to_string();
                    match id.as_str() {
                        "show" => {
                            if let Some(w) = app.get_webview_window("main") {
                                if w.is_visible().unwrap_or(true) {
                                    let _ = w.hide();
                                } else {
                                    let _ = w.show();
                                }
                            }
                        }
                        "scale100" | "scale125" | "scale150" => {
                            let v = match id.as_str() {
                                "scale100" => 1.0,
                                "scale125" => 1.25,
                                _ => 1.5,
                            };
                            if let Ok(mut s) = state.settings.lock() {
                                s.scale = v;
                                save(&s);
                            }
                            apply_pet_window(app, v);
                            emit_event(app, &state, "settings.scale", json!({ "scale": v }));
                        }
                        "opaque" | "half" => {
                            let v = if id == "opaque" { 1.0 } else { 0.55 };
                            if let Ok(mut s) = state.settings.lock() {
                                s.opacity = v;
                                save(&s);
                            }
                            emit_event(app, &state, "settings.opacity", json!({ "opacity": v }));
                        }
                        "mute" => {
                            let mut muted = false;
                            if let Ok(mut s) = state.settings.lock() {
                                s.muted = !s.muted;
                                muted = s.muted;
                                save(&s);
                            }
                            emit_event(app, &state, "settings.muted", json!({ "muted": muted }));
                        }
                        "live2d" => {
                            if let Ok(mut s) = state.settings.lock() {
                                s.live2d = if s.live2d.is_empty() { "Wanko".into() } else { String::new() };
                                save(&s);
                            }
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.eval("location.reload()");
                            }
                        }
                        "reload" => {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.eval("location.reload()");
                            }
                        }
                        "quit" => app.exit(0),
                        _ => {}
                    }
                    write_status(app, &state);
                })
                .build(app)?;

            // 全局光标：窗口只有宠物大，页面收不到窗口外的 mousemove，
            // 所以由 Rust 每 50ms 读一次光标位置，换算成窗口内坐标后广播给前端。
            let cursor_handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut last: Option<(f64, f64)> = None;
                loop {
                    std::thread::sleep(Duration::from_millis(50));
                    let Some(win) = cursor_handle.get_webview_window("main") else { continue };
                    let (Ok(cur), Ok(pos)) = (win.cursor_position(), win.outer_position()) else { continue };
                    let sf = win.scale_factor().unwrap_or(1.0);
                    let x = (cur.x - pos.x as f64) / sf;
                    let y = (cur.y - pos.y as f64) / sf;
                    if let Some((lx, ly)) = last {
                        if (lx - x).abs() < 1.0 && (ly - y).abs() < 1.0 { continue; }
                    }
                    last = Some((x, y));
                    let _ = cursor_handle.emit_to("main", "deskmaid-cursor", json!({ "x": x, "y": y }));
                }
            });

            // 采集线程：Magpie 配额 60s / Now Playing 5s
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut last_quota: Option<(String, f64)> = None;
                let mut last_track = String::new();
                let mut music_fails: u32 = 0;
                let mut tick: u64 = 0;
                loop {
                    let state = handle.state::<AppState>();

                    if tick % 3 == 0 {
                        match fetch_quota() {
                            Some((name, remaining, provider, resets)) => {
                                *state.magpie.lock().unwrap() = "on".into();
                                let changed = match &last_quota {
                                    Some((n, r)) => n != &name || (*r - remaining).abs() > 0.5,
                                    None => true,
                                };
                                if changed || true {
                                    emit_event(
                                        &handle,
                                        &state,
                                        "quota.change",
                                        json!({
                                            "window": name, "remaining": remaining,
                                            "provider": provider, "resetsAt": resets
                                        }),
                                    );
                                    last_quota = Some((name, remaining));
                                }
                            }
                            None => {
                                *state.magpie.lock().unwrap() = "off".into();
                            }
                        }
                    }

                    let music_due = if music_fails >= 3 { tick % 12 == 0 } else { true };
                    let now_playing = if music_due { fetch_now_playing() } else { None };
                    match now_playing {
                        Some((player_state, title, artist, pos, dur)) => {
                            music_fails = 0;
                            *state.music.lock().unwrap() = "on".into();
                            let key = format!("{title}|{artist}|{player_state}");
                            if key != last_track {
                                emit_event(
                                    &handle,
                                    &state,
                                    "music.track",
                                    json!({
                                        "title": title, "artist": artist,
                                        "playing": player_state.to_lowercase().contains("playing"),
                                        "position": pos, "duration": dur
                                    }),
                                );
                                last_track = key;
                            }
                        }
                        None => {
                            if music_due {
                                music_fails += 1;
                            }
                            if let Ok(mut m) = state.music.lock() {
                                *m = "off".into();
                            }
                        }
                    }

                    write_status(&handle, &state);
                    tick += 1;
                    std::thread::sleep(Duration::from_secs(5));
                }
            });

            // 自检：DESKMAID_SELFTEST=1 时自动开一次面板，用于无输入环境验收
            if std::env::var("DESKMAID_SELFTEST").is_ok() {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(3));
                    let _ = create_panel(&h, "compact");
                    std::thread::sleep(Duration::from_secs(4));
                    if let Some(p) = h.get_webview_window("panel") {
                        let visible = p.is_visible().unwrap_or(false);
                        eprintln!("[selftest] panel visible = {visible}");
                    }
                });
            }

            // 首次运行就把默认设置落盘，避免"设置文件不存在"的困惑
            if !settings::settings_path().exists() {
                settings::save(&load());
            }

            let state = app.state::<AppState>();
            write_status(app.handle(), &state);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running DeskMaid");
}
