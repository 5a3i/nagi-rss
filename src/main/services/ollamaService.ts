import log from 'electron-log/main';
import type {
  AppSettings,
  ClusteringModelResponse,
  OllamaHealth,
  OperationResult
} from '@shared/types';
import { SettingsService } from './settingsService';

function ok<T>(data: T): OperationResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string, detail?: string): OperationResult<T> {
  return { ok: false, error: { message, detail } };
}

function extractJson(raw: string): string {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('JSONらしき本文が見つかりません。');
  }
  return raw.slice(start, end + 1);
}

export class OllamaService {
  constructor(private readonly settingsService = new SettingsService()) {}

  private getSettingsOrThrow(): AppSettings {
    const result = this.settingsService.getSettings();
    if (!result.ok) {
      throw new Error(result.error.message);
    }
    return result.data;
  }

  async chat(prompt: string): Promise<string> {
    const settings = this.getSettingsOrThrow();
    const response = await fetch(settings.ollamaEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: settings.ollamaModel,
        stream: false,
        think: false,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Ollama API error: ${response.status} ${text}`);
    }

    const payload = (await response.json()) as {
      message?: { content?: string };
      error?: string;
    };

    if (payload.error) {
      throw new Error(payload.error);
    }

    const content = payload.message?.content?.trim();
    if (!content) {
      throw new Error('Ollamaから応答本文を取得できませんでした。');
    }

    return content;
  }

  async clustering(prompt: string): Promise<ClusteringModelResponse> {
    const raw = await this.chat(prompt);

    try {
      return JSON.parse(extractJson(raw)) as ClusteringModelResponse;
    } catch (error) {
      log.error('Failed to parse clustering response', { raw, error });
      throw new Error(`LLMレスポンスのJSON parseに失敗しました: ${String(error)}`);
    }
  }

  async healthCheck(): Promise<OperationResult<OllamaHealth>> {
    try {
      await this.chat('Reply with OK only.');
      return ok({
        reachable: true,
        modelReady: true,
        message: 'Ollamaに接続できました。モデルも利用可能です。'
      });
    } catch (error) {
      return fail(
        'Ollamaに接続できません。Ollamaが起動しているか、モデル gemma:e4b がpull済みか確認してください。',
        String(error)
      );
    }
  }
}
