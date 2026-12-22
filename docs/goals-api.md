# 目標（goals）API

MERIDIAN 改版（2026-12-14）新增的「目標」：總體方向。串接過去（根據：人生觀／判準／心得／想法）與現在（有沒有往那裡走）。
本人在入口網直接編輯；AI 提案由 kb-pipeline 推泛用 feed `goal-ai`（v1，schema 見 `schemas/feeds/goal-ai.v1.schema.json`），**使用者按 ✓ 才套用**。

## 資料表（migration `0040`，只新增表）
| 表 | 說明 |
|---|---|
| `goals` | `code`（`G-01` 起依序，`^G-[0-9]{2,3}$`）、`title`（1～80 字）、`detail`（0～300 字）、`status`（`active`／`paused`／`done`／`dropped`）、`dims`（面向 key 子集：`lifeFreedom fitness calm mind social travel`） |
| `goal_title_history` | 方向句改字歷程，只新增。`source`：`user`（本人改）／`ai`（✓ 收下 AI 改寫） |
| `goal_checkpoints` | 檢查點：`text` 1～80、`due`（可空）、`doneAt`（有值＝已完成）、`sort` |
| `goal_links` | 根據：`kind`＝`view`／`principle`／`insight`／`idea`，`ref` 格式依 kind（`V2`／`P12`／`INS-2026-12-01-0123abcd`／`IDEA-0007`），`source`＝`user`／`ai`；同 goal＋kind＋ref 唯一 |
| `goal_proposal_verdicts` | AI 提案的 ✓（yes）／✕（no），只新增；`proposalId` 唯一（同一提案只能判一次） |

同時 `active` 的目標最多 3 個：新增、或把非 active 的目標改回 active 會超過時回 409。

## API
全部看標頭 `x-admin-password`（或登入 session），不對回 401；body 驗證錯 400（只接受規格列的欄位，多一個鍵就 400）；找不到 404。
`/goals/verdicts` 在路由裡先於 `/goals/:code` 註冊，不會被吃掉。

| 方法 路徑 | 說明 |
|---|---|
| `GET /api/goals` | `{ goals: Goal[] }`。管線也用這支（帶原始管理密碼） |
| `POST /api/goals` | `{title, detail?, dims?}` → 201 Goal；寫一筆 `titleHistory` source=user；第 4 個 active 回 409 |
| `PATCH /api/goals/:code` | `{title?, detail?, status?, dims?}` → 200 Goal；title 變了才加 `titleHistory`（source=user） |
| `POST /api/goals/:code/checkpoints` | `{text, due?}`（`due`＝`YYYY-MM-DD` 或 null）→ 201 檢查點 |
| `PATCH /api/goals/:code/checkpoints/:id` | `{text?, due?, done?}` → 200 檢查點；`done: true` 設 `doneAt`、`false` 清空 |
| `DELETE /api/goals/:code/checkpoints/:id` | 204 |
| `POST /api/goals/:code/links` | `{kind, ref}`（source=user）→ 201；重複 409 |
| `DELETE /api/goals/:code/links/:id` | 204 |
| `POST /api/goals/verdicts` | `{proposalId, goalCode, verdict: "yes"｜"no"}` → 201。見下節 |
| `GET /api/goals/verdicts?after=<id>` | `{ verdicts: [{id, proposalId, goalCode, verdict, createdAt}] }`，`id > after`、遞增、最多 500 筆；`after` 不合法 400（同人生觀判決的寫法） |

### Goal 形狀
```json
{ "id": 1, "code": "G-01", "title": "…", "detail": "", "status": "active", "dims": ["fitness"],
  "createdAt": "ISO", "updatedAt": "ISO",
  "checkpoints": [{ "id": 1, "text": "…", "due": "2026-12-31", "done": false, "doneAt": null, "sort": 0, "createdAt": "ISO" }],
  "links": [{ "id": 1, "kind": "view", "ref": "V2", "source": "ai", "createdAt": "ISO" }],
  "titleHistory": [{ "id": 1, "title": "…", "source": "user", "createdAt": "ISO" }],
  "alignment": { "angle": -12, "band": "drift", "parts": { "dims": 0.3, "ideas": null, "checkpoints": -1, "evidence": 0.5 }, "note": "…" } }
```

### 對準度（`alignment`）
由純函式 `lib/goalAlignment.ts` 計算（資料讀取在 `routes/goals.ts`，數學與資料庫分開）。輸入：目標的 `dims`、近 28 天 `happiness_index_history` 該些面向分數（`v4Dims` 有值優先）、掛在目標上的想法（對 `hermes_ideas_snapshot`）、`goal-ai` feed 裡該目標的 `evidence`（扣掉使用者說「不對」的）。

- `dims`（0.4）：相關面向近期的水準與趨勢。
- `evidence`（0.3）：近 14 天 (aligned − drift) / max(總數, 1)。
- `ideas`（0.1）：掛載的想法近 14 天有前進（狀態歷程或最後提及落在近 14 天）的比例 ×2 − 1；沒掛想法＝null。
- `checkpoints`：6.0.0 起停用，固定 null（使用者 2026-12-22：不要自己打勾，由知識庫判斷）。資料表與 API 保留，畫面不再使用。
- 缺資料的項目（`parts` 為 null）不計入，權重在其餘項目間重分；score ∈ [−1, 1]，`angle = round((1 − score) / 2 × 45)`，0～45、不分正負，0＝正對。`contrib` 是各項加權後對 score 的貢獻。
- `band`：|angle| ≤ 10 `aligned`、≤ 25 `drift`、否則 `off`；三項都沒有資料 → `unknown`（angle 0）。

## Feed `goal-ai`（v1）
kb-pipeline 每晚整份覆寫推上來（`POST /api/admin/feed/goal-ai`）。
```json
{ "generatedAt": "ISO", "goals": [ {
  "code": "G-01",
  "proposals": [ { "id": "a1b2c3d4", "type": "root", "kind": "view|principle|insight|idea", "ref": "V2", "why": "≤120字" },
                 { "id": "e5f6g7h8", "type": "retitle", "text": "≤80字", "why": "≤120字" } ],
  "evidence": [ { "date": "YYYY-MM-DD", "stance": "aligned|drift", "dim": "fitness|…|null", "text": "≤80字", "source": "diary|idea|trip|insight" } ]
} ] }
```
選填（6.0.0）：目標的 `conclusion: { text ≤160 字, date }`＝知識庫寫的一句結論；出處的 `ref`（≤60 字）＝那則想法／遊記／心得的 id，給畫面直接連過去。

上限：goals ≤ 10、proposals ≤ 8／目標、evidence ≤ 20／目標。`root` 的 `ref` 必須符合 `kind` 的格式。前端已判過的 `proposalId` 不顯示。

## 判決流程
1. 管線推 `goal-ai`；前端 `GET /api/feed/goal-ai` 讀提案，過濾掉已判的 `proposalId`（`GET /api/goals/verdicts`）。
2. 使用者按 ✓／✕ → `POST /api/goals/verdicts`。伺服器在**同一個資料庫交易**裡：確認目標存在（否則 404）→ 確認 `proposalId` 沒判過（409）→ 從**最新**的 `goal-ai` feed 找到該目標底下的 `proposalId`（找不到 404，例如已被新一輪取代）→ `yes` 時套用（`root`：加一筆 `goal_links` source=`ai`，已存在就略過；`retitle`：改 `goals.title`、加一筆 `goal_title_history` source=`ai`）→ 寫判決。任一步失敗整筆回滾，不會留下只有判決沒套用的狀態。
3. `no` 只寫判決，不改目標。
4. 出處的「不對」（6.0.0）：出處沒有 id，用內容算 `ev`＋14 位十六進位（`lib/goals.ts` 與前端 `goalsModel.ts` 的 `evidenceId`，兩邊測試釘同一組答案），同一支 `POST /api/goals/verdicts` 只收 `no`（`yes` 回 400；不在最新 feed 裡 404；重複 409）。記下後該出處不再列入對準度。管線讀回後不再提同一則、同一天換句話說的、同一天出自同一個來源的（kb-pipeline `docs/goals-ai.md`）。
5. 管線用 `GET /api/goals/verdicts?after=<上次最大 id>` 增量拉取：已判 `no` 的 (goalCode, kind, ref) 與 retitle 文字不再提。

## 部署順序
1. 先部署 api-server（含 migration `0040`，見 `docs/deploy-migrate.md`）。
2. 再部署 kb-pipeline 的 `goals-ai`（它 `GET /api/goals`，沒有目標時推空 `goals` 陣列）。
3. 最後部署前端。舊版 api-server 沒有 `goal-ai` feed 登記，推送會被 404 擋下，所以管線一定要在 api-server 之後。
