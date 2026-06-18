import { ipcMain } from 'electron';
import { FeedService } from '@main/services/feedService';

export function registerFeedIpc(): void {
  const service = new FeedService();

  ipcMain.handle('feeds:list', () => service.listFeeds());
  ipcMain.handle('feeds:add', (_event, url: string) => service.addFeed(url));
  ipcMain.handle('feeds:remove', (_event, feedId: string) => service.removeFeed(feedId));
}
