import type { AppSettings, OperationResult, UserProfile } from '@shared/types';
import { getDb } from '@main/db';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from '@main/db/schema';

function ok<T>(data: T): OperationResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string, detail?: string): OperationResult<T> {
  return { ok: false, error: { message, detail } };
}

function cloneDefaultProfile(): UserProfile {
  return {
    interests: [...DEFAULT_PROFILE.interests],
    currentProjects: [...DEFAULT_PROFILE.currentProjects],
    preferredNotificationStyle: DEFAULT_PROFILE.preferredNotificationStyle,
    avoid: [...DEFAULT_PROFILE.avoid]
  };
}

export class SettingsService {
  getSettings(): OperationResult<AppSettings> {
    try {
      const db = getDb();
      const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
        key: string;
        value: string;
      }>;

      const settings: AppSettings = {
        ollamaEndpoint: DEFAULT_SETTINGS.ollamaEndpoint,
        ollamaModel: DEFAULT_SETTINGS.ollamaModel,
        ollamaEmbeddingModel: DEFAULT_SETTINGS.ollamaEmbeddingModel,
        notificationsEnabled: DEFAULT_SETTINGS.notificationsEnabled,
        maxArticlesPerRun: DEFAULT_SETTINGS.maxArticlesPerRun
      };

      for (const row of rows) {
        if (row.key === 'userProfile') continue;
        const value = JSON.parse(row.value);
        if (row.key in settings) {
          (settings as Record<string, unknown>)[row.key] = value;
        }
      }

      return ok(settings);
    } catch (error) {
      return fail('設定の取得に失敗しました。', String(error));
    }
  }

  saveSettings(settings: AppSettings): OperationResult<AppSettings> {
    try {
      const db = getDb();
      const stmt = db.prepare(`
        INSERT INTO settings (key, value)
        VALUES (@key, @value)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `);

      db.exec('BEGIN');
      try {
        for (const [key, value] of Object.entries(settings)) {
          stmt.run({
            key,
            value: JSON.stringify(value)
          });
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return ok(settings);
    } catch (error) {
      return fail('設定の保存に失敗しました。', String(error));
    }
  }

  getProfile(): OperationResult<UserProfile> {
    try {
      const db = getDb();
      const row = db
        .prepare("SELECT value FROM settings WHERE key = 'userProfile'")
        .get() as { value: string } | undefined;

      if (!row) {
        return ok(cloneDefaultProfile());
      }

      return ok(JSON.parse(row.value) as UserProfile);
    } catch (error) {
      return fail('プロフィールの取得に失敗しました。', String(error));
    }
  }

  saveProfile(profile: UserProfile): OperationResult<UserProfile> {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO settings (key, value)
        VALUES ('userProfile', @value)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run({ value: JSON.stringify(profile) });
      return ok(profile);
    } catch (error) {
      return fail('プロフィールの保存に失敗しました。', String(error));
    }
  }
}
