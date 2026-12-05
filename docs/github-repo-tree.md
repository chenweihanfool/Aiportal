# 倉庫問題樹（#repos，4.8.0）

GitHub 倉庫依「每個倉庫要解決什麼問題」分類成樹（根 → 領域 → 子問題 → 倉庫），加上倉庫之間的事實依賴與近 12 週熱度。
倉庫名稱屬個資（含私有倉庫）：**分類、說明、依賴一律不進這個公開 repo**，只存在資料庫；所有端點都要解鎖（`x-admin-password`）。

## 資料來源
| 東西 | 存哪 | 誰寫 |
|---|---|---|
| 倉庫清單 | GitHub API（既有 `/api/github/repos`，30 分鐘快取） | 伺服器 |
| 分類樹（領域、子問題、每個倉庫的一句說明、依賴） | feed `repo-tree` v1（`feed_snapshot`） | 一次性 seed（Claude 產生、HERMES 推送）；之後要整份改分類或依賴就重推 |
| 使用者按的 ✓ 與換分類 | 表 `repo_tree_overrides`（migration `0037`） | 頁面側欄 |
| 熱度 | GitHub `stats/participation`（2 小時快取） | 伺服器 |
| AI 自動分類（4.9.0） | 表 `repo_tree_ai`（migration `0038`） | api-server 定時工作 `jobs/repoTreeAiJob.ts` |

合成規則（`repoTreeModel.ts` 的 `buildTree`）：覆寫（領域／子問題還存在才算）＞ feed 分類 ＞ AI 自動分類 ＞「待分類」（AI 放不進的帶著 AI 說明留在待分類）。fork、封存又沒分類的不顯示；feed 列了但 GitHub 已沒有的略過；依賴兩端都要在。

## feed `repo-tree` v1
Schema：`schemas/feeds/repo-tree.v1.schema.json`（權威定義在 `feeds/registry.ts`）。範例（名字是編的）：
```json
{
  "schemaVersion": 1, "generatedAt": "2026-12-05",
  "payload": {
    "domains": [
      { "id": "work", "name": "工作", "problem": "讓工作更快", "color": "#2bb59c", "subs": [{ "id": "maps", "name": "圖資" }] },
      { "id": "early", "name": "早期練習", "problem": "建議封存", "color": "#6f7e84", "old": true, "subs": [{ "id": "all", "name": "全部" }] }
    ],
    "repos": [{ "name": "map-tool", "domain": "work", "sub": "maps", "why": "把圖套好", "unsure": false }],
    "deps": [{ "from": "map-tool", "to": "viewer", "type": "data", "label": "輸出給檢視器", "sure": true }],
    "autoCommit": ["notes-backup"]
  }
}
```
- `old: true` 的領域排最後、預設收起，不進「最近更新／熱度」清單。
- `unsure`：AI 拿不準，卡片標黃；使用者按 ✓ 後不再顯示。
- `deps.type`：`data` 資料流、`deploy` 部署、`api` API 呼叫、`db` 共用資料庫、`history` 舊歷史；`sure: false` 畫虛線、標「待確認」。
- `autoCommit`：自動提交的倉庫（例如備份），熱度排名排最後。
- 推送：`POST /api/admin/feed/repo-tree`（同 `docs/feed-api.md`），或 kb-pipeline `push_feed("repo-tree", 1, payload)`。

## 端點
### GET /api/github/repo-tree
`{ available, tree, generatedAt, receivedAt, overrides: [{ name, domain, sub, confirmed, updatedAt }] }`；還沒推 feed 時 `available:false, tree:null`（頁面全部放「待分類」）。

### PUT /api/github/repo-tree/overrides/:name
本文 `{ "domain": "work", "sub": "maps", "confirmed": true }`。名稱要符合 `^[A-Za-z0-9._-]{1,100}$`，domain／sub 必須存在於目前的 feed；還沒推 feed 回 400。成功回存好的那列。一個倉庫一列（upsert）。

### GET /api/github/repos/activity
`{ status: "ok" | "unavailable", weeks: { <倉庫>: [12 個整數，舊→新] }, pending: [...], fetchedAt, message?, ageSec, stale }`。
- 只查 84 天內有推送、沒封存的倉庫，其他直接回 12 個 0。
- GitHub 第一次算統計會回 202：列進 `pending`，伺服器等 3 秒補抓一次，還沒好就等下次快取更新。
- 全部 401／403／404＝token 權限不夠，`status: "unavailable"`：fine-grained token 要加 **Contents: Read-only**（目前只有 Metadata）。頁面會標示並把「熱度」排列退回最近更新。

## AI 自動分類（4.9.0）
使用者 2026-12-05：「我想讓AI自動分類」，並同意把倉庫名稱、GitHub 說明、語言送到 DeepSeek 官方 API（不送程式碼）。
- 對象：不是 fork、沒封存、feed 沒列、`repo_tree_overrides` 沒有、`repo_tree_ai` 也還沒判斷過的倉庫；最近推送的先，一輪最多 15 個。
- 時機：api-server 啟動 2 分鐘後一次，之後每 6 小時；`POST /api/github/repo-tree/ai-run`（要解鎖）立刻跑一輪，回 `{status:"ok", asked, classified, unplaced, remaining}` 或 `{status:"skipped", reason}`，失敗 502。同時只跑一輪。
- 模型：`https://api.deepseek.com/chat/completions` JSON 模式，金鑰 `DEEPSEEK_API_KEY`（與付費服務卡共用），模型預設 `deepseek-flash`，可用 `REPO_TREE_AI_MODEL` 覆寫。沒有金鑰或還沒推 feed 就不跑。
- 規則：只能選 feed 裡既有的領域／子問題 id；回覆的 id 不存在＝放不進（null，unsure）。AI 沒回到的倉庫不寫列，下一輪再判斷。每個倉庫只判斷一次；使用者按 ✓／換分類後以覆寫為準。
- `GET /api/github/repo-tree` 多回 `ai: [{name, domain, sub, why, unsure, model, createdAt}]`、`aiEnabled`、`aiModel`。
- log 只記數量，不記倉庫名。

## 部署
1. 先跑 migration（`docker compose --profile migrate run --build --rm db-migrate`），再重建 api-server 與 gis-portal。
2. 推 seed：`POST /api/admin/feed/repo-tree`（seed JSON 由 Claude 經控制頻道交給 HERMES，不進任何公開 repo）。
3. 熱度要 token 加 Contents 讀取權限（使用者自己到 GitHub 設定改；沒改也能用，只是沒有熱度）。
