import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import log from 'electron-log/main';
import { getDb } from './db';
import { registerFeedIpc } from './ipc/feeds';
import { registerArticleIpc } from './ipc/articles';
import { registerClusterIpc } from './ipc/clusters';
import { registerSettingsIpc } from './ipc/settings';
import { registerShellIpc } from './ipc/shell';
import { setMainWindow } from './window';

log.initialize();
const moduleDir = fileURLToPath(new URL('.', import.meta.url));

function createWindow(): BrowserWindow {
  const preloadPath = join(moduleDir, '../preload/preload.cjs');

  const window = new BrowserWindow({
    width: 1360,
    height: 920,
    minWidth: 1100,
    minHeight: 760,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#f5f0e8',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: false
    }
  });

  setMainWindow(window);

  window.webContents.on('did-finish-load', () => {
    void window.webContents
      .executeJavaScript('typeof window.nagiApi')
      .then((value) => {
        log.info('window.nagiApi type:', value);
      })
      .catch((error) => {
        log.error('Failed to inspect window.nagiApi', error);
      });
  });

  window.on('closed', () => {
    setMainWindow(null);
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    window.loadFile(join(moduleDir, '../renderer/index.html'));
  }

  return window;
}

app.whenReady().then(() => {
  getDb();
  registerFeedIpc();
  registerArticleIpc();
  registerClusterIpc();
  registerSettingsIpc();
  registerShellIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
