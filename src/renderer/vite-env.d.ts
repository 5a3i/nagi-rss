/// <reference types="vite/client" />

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

declare global {
  interface Window {
    nagiApi: {
      feeds: {
        list: () => Promise<OperationResult<Feed[]>>;
        add: (url: string) => Promise<OperationResult<Feed>>;
        remove: (feedId: string) => Promise<OperationResult<void>>;
      };
      articles: {
        list: () => Promise<OperationResult<Article[]>>;
        refresh: () => Promise<OperationResult<RefreshSummary>>;
      };
      clusters: {
        list: () => Promise<OperationResult<Cluster[]>>;
        get: (clusterId: string) => Promise<OperationResult<ClusterDetail>>;
        regenerate: () => Promise<OperationResult<ClusterGenerationSummary>>;
      };
      profile: {
        get: () => Promise<OperationResult<UserProfile>>;
        save: (profile: UserProfile) => Promise<OperationResult<UserProfile>>;
      };
      settings: {
        get: () => Promise<OperationResult<AppSettings>>;
        save: (settings: AppSettings) => Promise<OperationResult<AppSettings>>;
        testConnection: () => Promise<OperationResult<OllamaHealth>>;
      };
      shell: {
        openExternal: (url: string) => Promise<void>;
      };
      navigation: {
        onClusterRequested: (callback: (clusterId: string) => void) => () => void;
      };
    };
  }
}

export {};
