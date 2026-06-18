export const DEFAULT_SETTINGS = {
  ollamaEndpoint: 'http://localhost:11434/api/chat',
  ollamaModel: 'gemma:e4b',
  ollamaEmbeddingModel: 'nomic-embed-text',
  notificationsEnabled: true,
  maxArticlesPerRun: 20
} as const;

export const DEFAULT_PROFILE = {
  interests: [
    '不動産SaaS',
    'PdM',
    'ローカルLLM',
    'Macアプリ',
    'キャリア支援',
    '育児',
    'サッカー'
  ],
  currentProjects: ['nagi', 'ローカルLLMを使ったIME', '仕事を滑らかにするツール'],
  preferredNotificationStyle: '要点だけ。自分に関係ある理由を添える',
  avoid: ['単なるニュース羅列', '長すぎる要約']
} as const;
