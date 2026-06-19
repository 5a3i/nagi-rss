import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ClusterDetail,
  ClusterGenerationSummary,
  Feed,
  OllamaHealth,
  OperationResult,
  RefreshSummary,
  UserProfile,
  Article,
  Cluster
} from '@shared/types';

const api = {
  feeds: {
    list: (): Promise<OperationResult<Feed[]>> => ipcRenderer.invoke('feeds:list'),
    add: (url: string): Promise<OperationResult<Feed>> => ipcRenderer.invoke('feeds:add', url),
    remove: (feedId: string): Promise<OperationResult<void>> => ipcRenderer.invoke('feeds:remove', feedId)
  },
  articles: {
    list: (): Promise<OperationResult<Article[]>> => ipcRenderer.invoke('articles:list'),
    refresh: (): Promise<OperationResult<RefreshSummary>> => ipcRenderer.invoke('articles:refresh')
  },
  clusters: {
    list: (): Promise<OperationResult<Cluster[]>> => ipcRenderer.invoke('clusters:list'),
    get: (clusterId: string): Promise<OperationResult<ClusterDetail>> =>
      ipcRenderer.invoke('clusters:get', clusterId),
    regenerate: (): Promise<OperationResult<ClusterGenerationSummary>> =>
      ipcRenderer.invoke('clusters:regenerate')
  },
  profile: {
    get: (): Promise<OperationResult<UserProfile>> => ipcRenderer.invoke('profile:get'),
    save: (profile: UserProfile): Promise<OperationResult<UserProfile>> =>
      ipcRenderer.invoke('profile:save', profile)
  },
  settings: {
    get: (): Promise<OperationResult<AppSettings>> => ipcRenderer.invoke('settings:get'),
    save: (settings: AppSettings): Promise<OperationResult<AppSettings>> =>
      ipcRenderer.invoke('settings:save', settings),
    testConnection: (): Promise<OperationResult<OllamaHealth>> =>
      ipcRenderer.invoke('settings:test-ollama')
  },
  shell: {
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url)
  },
  navigation: {
    onClusterRequested: (callback: (clusterId: string) => void) => {
      const listener = (_event: unknown, clusterId: string) => callback(clusterId);
      ipcRenderer.on('navigation:cluster', listener);
      return () => ipcRenderer.removeListener('navigation:cluster', listener);
    }
  }
};

contextBridge.exposeInMainWorld('nagiApi', api);
