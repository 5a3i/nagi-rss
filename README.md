# nagi RSS

macOS向けのローカル完結RSSパーソナル通知アプリです。Electron + React + TypeScriptで構成し、SQLiteに記事と埋め込みベクトルを保存し、Ollama経由で関連記事推薦を行います。

## セットアップ

```bash
npm install
```

## 開発起動

```bash
npm run dev
```

## Ollamaセットアップ

1. [Ollama](https://ollama.com/) をインストール
2. モデルを取得

```bash
ollama pull gemma:e4b
ollama pull nomic-embed-text
```

3. Ollamaを起動

```bash
ollama serve
```

4. 接続確認

```bash
curl http://localhost:11434/api/chat \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "gemma:e4b",
    "stream": false,
    "think": false,
    "messages": [{"role": "user", "content": "OKとだけ返してください"}]
  }'
```

アプリの設定画面からも `接続確認` を実行できます。

## 主な機能

- RSS/Atomフィードの登録・削除
- RSS記事の取得とSQLite保存
- 新着記事一覧表示
- ユーザープロファイルJSON編集
- SQLite保存の埋め込みベクトルと総当たり類似度検索による関連記事クラスタリング
- 推薦理由生成
- macOS通知と通知クリックからのクラスタ詳細遷移

## ディレクトリ構成

```text
src/
  main/
    db/
    ipc/
    services/
  renderer/
    components/
    routes/
    lib/
  shared/
```

## トラブルシューティング

### Ollamaに接続できない

- `ollama serve` が起動しているか確認してください
- 設定画面の `Ollama endpoint` が `http://localhost:11434/api/chat` になっているか確認してください
- ファイアウォールやローカルネットワーク制限を確認してください

### `gemma:e4b` または `nomic-embed-text` が見つからない

```bash
ollama pull gemma:e4b
ollama pull nomic-embed-text
```

その後、設定画面で `接続確認` を実行してください。

### RSS取得に失敗する

- フィードURLが有効なRSS/Atom URLか確認してください
- 一部サイトはBotアクセスを制限する場合があります
- エラー詳細はアプリUIとElectronログに表示されます

### 通知が出ない

- 設定画面で通知がONになっているか確認してください
- macOSのシステム設定でこのアプリの通知権限を確認してください
- 既存記事しかなく、新しいクラスタが作成されていない場合は通知されません

## 補足

- 完全ローカル動作を前提としており、外部LLM APIキーは不要です
- DBファイルはElectronの `userData` 配下に保存されます
