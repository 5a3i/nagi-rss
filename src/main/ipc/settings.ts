import { ipcMain } from 'electron';
import type { AppSettings, UserProfile } from '@shared/types';
import { OllamaService } from '@main/services/ollamaService';
import { SettingsService } from '@main/services/settingsService';

export function registerSettingsIpc(): void {
  const settingsService = new SettingsService();
  const ollamaService = new OllamaService(settingsService);

  ipcMain.handle('settings:get', () => settingsService.getSettings());
  ipcMain.handle('settings:save', (_event, settings: AppSettings) =>
    settingsService.saveSettings(settings)
  );
  ipcMain.handle('profile:get', () => settingsService.getProfile());
  ipcMain.handle('profile:save', (_event, profile: UserProfile) =>
    settingsService.saveProfile(profile)
  );
  ipcMain.handle('settings:test-ollama', () => ollamaService.healthCheck());
}
