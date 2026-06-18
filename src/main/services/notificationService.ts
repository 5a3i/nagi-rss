import { BrowserWindow, Notification, app } from 'electron';

export class NotificationService {
  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  notifyCluster(clusterId: string, title: string, body: string): void {
    if (!Notification.isSupported()) {
      return;
    }

    const notification = new Notification({
      title,
      body
    });

    notification.on('click', () => {
      app.focus({ steal: true });
      const window = this.getWindow();
      if (!window) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      window.webContents.send('navigation:cluster', clusterId);
    });

    notification.show();
  }
}
