const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');

let win = null;
let tray = null;

function createWindow() {
  const { width, height, x, y } = screen.getPrimaryDisplay().bounds;

  win = new BrowserWindow({
    width, height, x, y,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, '..', 'prototype', 'desktop-pet-prototype.html'), {
    search: 'embed=1',
  });

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'trayTemplate.png');
  let icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) {
    icon = icon.resize({ width: 18, height: 18 });
    icon.setTemplateImage(true);
  }
  tray = new Tray(icon);
  tray.setToolTip('DeskMaid · 猫娘女仆桌宠');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示 / 隐藏桌宠', click: () => {
        if (!win) return createWindow();
        win.isVisible() ? win.hide() : win.show();
      } },
    { label: '重新加载', click: () => win && win.reload() },
    { type: 'separator' },
    { label: '退出 DeskMaid', click: () => app.quit() },
  ]));
}

ipcMain.on('ignore', (_e, ignore) => {
  if (!win) return;
  win.setIgnoreMouseEvents(!!ignore, { forward: true });
});

app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  createWindow();
  createTray();

  app.on('activate', () => {
    if (!win) createWindow();
  });
});

app.on('window-all-closed', (e) => {
  // 桌宠常驻，关闭窗口不退出
  e.preventDefault();
});
