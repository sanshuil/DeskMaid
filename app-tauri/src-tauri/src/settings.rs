use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Settings {
    pub scale: f64,
    pub opacity: f64,
    pub volume: f64,
    pub muted: bool,
    pub mode: String,
    pub decor: String,
    /// Live2D 模型名（prototype/vendor/live2d/models/<名>）；空字符串表示用 PNG 精灵
    pub live2d: String,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub integrations: Integrations,
    pub plugins: Plugins,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Integrations {
    pub magpie: bool,
    pub music: bool,
}

impl Default for Integrations {
    fn default() -> Self {
        Self { magpie: true, music: true }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Plugins {
    pub enabled: bool,
    pub allow_remote: bool,
}

impl Default for Plugins {
    fn default() -> Self {
        Self { enabled: true, allow_remote: true }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            scale: 1.0,
            opacity: 1.0,
            volume: 0.4,
            muted: false,
            mode: "陪伴".into(),
            decor: "none".into(),
            live2d: "Wanko".into(),
            x: None,
            y: None,
            integrations: Integrations::default(),
            plugins: Plugins::default(),
        }
    }
}

impl Settings {
    /// 钳制到 PRD 规定的范围，避免脏数据把宠物搞没。
    pub fn clamp(&mut self) {
        self.scale = self.scale.clamp(0.6, 2.0);
        self.opacity = self.opacity.clamp(0.3, 1.0);
        self.volume = self.volume.clamp(0.0, 1.0);
    }
}

pub fn config_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
    let dir = PathBuf::from(home)
        .join("Library")
        .join("Application Support")
        .join("DeskMaid");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn settings_path() -> PathBuf {
    config_dir().join("settings.json")
}

pub fn load() -> Settings {
    match fs::read_to_string(settings_path()) {
        Ok(s) => {
            let mut v: Settings = serde_json::from_str(&s).unwrap_or_default();
            v.clamp();
            v
        }
        Err(_) => Settings::default(),
    }
}

pub fn save(s: &Settings) {
    let path = settings_path();
    let tmp = path.with_extension("json.tmp");
    if let Ok(text) = serde_json::to_string_pretty(s) {
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, &path);
        }
    }
}
