import type {
  AppSettings,
  Article,
  Cluster,
  ClusterDetail,
  ClusterGenerationSummary,
  Feed,
  OllamaHealth,
  OperationResult,
  RefreshSummary,
  UserProfile
} from '@shared/types';

function unavailable<T>(): Promise<OperationResult<T>> {
  return Promise.resolve({
    ok: false,
    error: {
      message: 'Electron APIに接続できません。Electron経由でアプリを起動してください。'
    }
  });
}

const fallbackApi = {
  feeds: {
    list: (): Promise<OperationResult<Feed[]>> => unavailable(),
    add: (): Promise<OperationResult<Feed>> => unavailable(),
    remove: (): Promise<OperationResult<void>> => unavailable()
  },
  articles: {
    list: (): Promise<OperationResult<Article[]>> => unavailable(),
    refresh: (): Promise<OperationResult<RefreshSummary>> => unavailable()
  },
  clusters: {
    list: (): Promise<OperationResult<Cluster[]>> => unavailable(),
    get: (): Promise<OperationResult<ClusterDetail>> => unavailable(),
    regenerate: (): Promise<OperationResult<ClusterGenerationSummary>> => unavailable()
  },
  profile: {
    get: (): Promise<OperationResult<UserProfile>> => unavailable(),
    save: (): Promise<OperationResult<UserProfile>> => unavailable()
  },
  settings: {
    get: (): Promise<OperationResult<AppSettings>> => unavailable(),
    save: (): Promise<OperationResult<AppSettings>> => unavailable(),
    testConnection: (): Promise<OperationResult<OllamaHealth>> => unavailable()
  },
  shell: {
    openExternal: async (): Promise<void> => undefined
  },
  navigation: {
    onClusterRequested: () => () => undefined
  }
};

export const ipcClient = window.nagiApi ?? fallbackApi;
