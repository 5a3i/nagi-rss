import { ipcMain } from 'electron';
import { ArticleService } from '@main/services/articleService';

export function registerArticleIpc(): void {
  const service = new ArticleService();

  ipcMain.handle('articles:list', () => service.listArticles());
  ipcMain.handle('articles:refresh', () => service.refreshArticles());
}
