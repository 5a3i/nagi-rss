export type Feed = {
  id: string;
  title: string;
  url: string;
  createdAt: string;
  updatedAt: string;
};

export type Article = {
  id: string;
  feedId: string;
  feedTitle: string;
  title: string;
  url: string;
  publishedAt: string | null;
  summary: string | null;
  contentSnippet: string | null;
  fullContent: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Cluster = {
  id: string;
  title: string;
  summary: string | null;
  recommendationReason: string;
  articleIds: string[];
  createdAt: string;
};

export type ClusterDetail = {
  cluster: Cluster;
  articles: Article[];
};

export type UserProfile = {
  interests: string[];
  currentProjects: string[];
  preferredNotificationStyle: string;
  avoid: string[];
};

export type AppSettings = {
  ollamaEndpoint: string;
  ollamaModel: string;
  ollamaEmbeddingModel: string;
  notificationsEnabled: boolean;
  maxArticlesPerRun: number;
};

export type AppError = {
  message: string;
  detail?: string;
};

export type OperationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppError };

export type FeedInput = {
  url: string;
};

export type OllamaHealth = {
  reachable: boolean;
  modelReady: boolean;
  message: string;
};

export type RefreshSummary = {
  newArticlesCount: number;
  fetchedFeedsCount: number;
  clustersCreated: number;
};

export type ClusterGenerationSummary = {
  sourceArticlesCount: number;
  clustersCreated: number;
};

export type ClusteringModelResponse = {
  clusters: Array<{
    title: string;
    reason: string;
    articleIds: string[];
  }>;
};

export type NotificationPayload = {
  clusterId: string;
};
