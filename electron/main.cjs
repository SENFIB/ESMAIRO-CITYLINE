// ESMAIRO: CITYLINE — Windows desktop shell (Electron).
// Serves the built game from the app bundle over a privileged app:// scheme,
// so ES modules and absolute asset paths work (file:// blocks them -> black screen).
const { app, BrowserWindow, protocol, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const SELFTEST = process.env.ESMAIRO_SELFTEST === '1';
const GAME_ROOT = path.join(app.getAppPath(), 'dist');
let logFile = null;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function log(line) {
  const msg = `[${new Date().toISOString()}] ${line}\n`;
  try {
    if (!logFile) {
      const dir = path.join(app.getPath('userData'), 'logs');
      fs.mkdirSync(dir, { recursive: true });
      logFile = path.join(dir, 'startup.log');
    }
    fs.appendFileSync(logFile, msg);
  } catch { /* logging must never crash the game */ }
  if (SELFTEST) console.log(line);
}

function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
function loadSettings() {
  try { return { fullscreen: false, ...JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) }; }
  catch { return { fullscreen: false }; } // missing or corrupted settings -> defaults
}
function saveSettings(s) {
  try { fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2)); } catch (e) { log('settings save failed: ' + e.message); }
}

function registerGameProtocol() {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(GAME_ROOT, rel));
    if (!file.startsWith(GAME_ROOT)) return new Response('forbidden', { status: 403 });
    if (!fs.existsSync(file)) {
      log('missing asset: ' + rel);
      return new Response('not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  const settings = loadSettings();
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    title: 'ESMAIRO: CITYLINE',
    backgroundColor: '#0b0e14',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setFullScreen(!!settings.fullscreen);

  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-fail-load', (_e, code, desc, url) => log(`did-fail-load ${code} ${desc} ${url}`));
  win.webContents.on('render-process-gone', (_e, d) => log('render-process-gone: ' + d.reason));
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) log(`console[${level}] ${message} (${source}:${line})`);
  });
  win.on('enter-full-screen', () => saveSettings({ ...loadSettings(), fullscreen: true }));
  win.on('leave-full-screen', () => saveSettings({ ...loadSettings(), fullscreen: false }));
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  win.loadURL('app://game/index.html');

  if (SELFTEST) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        let result = { ok: false, error: 'unknown' };
        try {
          result = await win.webContents.executeJavaScript(`(() => {
            const c = document.querySelector('#app canvas');
            const mode = document.getElementById('st-mode');
            const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
            const pxOk = (() => { if (!c) return false; const w=c.width, h=c.height; return w>0 && h>0; })();
            return { ok: !!c && !!mode && !!gl && pxOk, canvas: !!c, hud: mode ? mode.textContent : null, webgl: !!gl, size: c ? [c.width, c.height] : null };
          })()`);
        } catch (e) { result = { ok: false, error: e.message }; }
        const out = path.join(app.getPath('userData'), 'selftest.json');
        fs.writeFileSync(out, JSON.stringify(result, null, 2));
        console.log('SELFTEST ' + JSON.stringify(result));
        app.exit(result.ok ? 0 : 1);
      }, 8000);
    });
  }
}

app.whenReady().then(() => {
  if (!fs.existsSync(path.join(GAME_ROOT, 'index.html'))) {
    dialog.showErrorBox('ESMAIRO: CITYLINE',
      'فایل‌های بازی پیدا نشد (dist/index.html). برنامه را دوباره نصب یا از نو دانلود کنید.');
    app.exit(2);
    return;
  }
  registerGameProtocol();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
