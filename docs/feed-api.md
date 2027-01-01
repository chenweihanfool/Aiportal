# 泛用 feed（P1-7）

新資料不再各開一張表＋一支端點＋一套前端型別：先走這條。既有的專用 feed（`hermes-places`、`hermes-trips`、`hermes-ideas` 等）不搬。

## 新增一種資料的步驟
1. 在 `artifacts/api-server/src/feeds/registry.ts` 的 `FEED_REGISTRY` 加一筆：名稱（`^[a-z][a-z0-9-]{1,39}$`）、`version`、`label`（給人看的中文名，不含英文代號；「AI」可以）、`page`（所屬頁面：一片海／知識／想法／心得／時間／生活／工作／系統）、`description`、`maxBytes`（選填，預設 1 MiB）、JSON Schema。推送健康頁會自動讀 `label` 與 `page`，不用改前端。
2. `UPDATE_SCHEMAS=1 pnpm --filter @workspace/api-server test` 重新輸出 `schemas/feeds/<名稱>.v<版本>.schema.json`（給推送端用；測試保證它與登記表一致，不漂移）。
3. 推送端：`kbcore.portal_push.push_feed(名稱, 版本, payload)`。
4. 前端讀 `GET /api/feed/<名稱>`。

不需要新資料表、新路由、新 migration。

## POST /api/admin/feed/:name
標頭 `x-admin-password`（管理員權限，同其他 admin 端點）。整份覆寫，每種 feed 只留最新一份。

```json
{ "schemaVersion": 1, "generatedAt": "2026-10-16", "payload": { "items": [ { "label": "a", "value": 1.5 } ] } }
```
| 狀況 | 回應 |
|---|---|
| 成功 | 200 `{"success":true,"name":"example","version":1}` |
| 名稱不合法、本文不是物件、缺 `payload`、`generatedAt` 不是真的日期（`YYYY-MM-DD`／null／省略）、payload 不符 schema | 400（`message` 說明哪一欄） |
| 沒登記的名稱 | 404 |
| `schemaVersion` 與伺服器登記的不同 | 409（升版時推送端要跟著改，避免舊格式寫進來） |
| payload 超過 `maxBytes` | 413 |
| 沒有管理員權限 | 403 |

## GET /api/feed/:name
標頭 `x-admin-password`（解鎖權杖）。還沒推送過：`{"available":false,"name":…,"schemaVersion":…,"payload":null,…}`；有資料：`{"available":true,"name","schemaVersion","payload","generatedAt","receivedAt"}`。沒登記的名稱回 404。

`receivedAt` 是「確認到什麼時候」：推送端每輪都會重算並確認內容一樣，沒重送不代表舊；payload 自帶的 `computedAt` 也跟著換成確認時間。`changedAt` 是內容最後一次真的不同（還沒有收件紀錄時是 null）。

## 先問再送：POST /api/admin/push-check
整份覆寫的資料送出前先問 `{"feed":"feed-topics","digest":"<內容的 sha1>"}`，回 `{"need":true|false,"reason":…}`。**要不要重送由入口網決定**，推送端不必知道入口網改了什麼：

| reason | 意思 |
|---|---|
| `new` | 沒有收件紀錄 |
| `changed` | 內容跟上次收下的不同 |
| `portal-updated` | api-server 改版過（build 不同）。改 schema、改解析方式後重建容器，每種資料會在下一輪自動重送一次，不必請人手動補推 |
| `daily` | 距離上次整份收下超過 24 小時，保險起見重送 |
| `null` | 不必送；同時把「確認時間」更新成現在 |

真的送的時候在原本的 POST 多帶 `x-push-feed`、`x-push-digest` 兩個標頭，回 2xx 才記進 `push_receipt`。不帶標頭的推送照舊可用，同時把那種資料的收件紀錄作廢，下一輪推送端會再整份送一次。推送端問不到（舊版入口網、逾時）就照送。新資料種類不必為這件事做任何登記。

## 沒變的內容不重傳
所有 `GET /api/*` 的 JSON 回應帶 `x-content-version`；前端帶 `x-have-version` 來問，一樣就回 204。由 `lib/contentVersion.ts` 與 `gis-portal/src/contentCache.ts` 統一處理，新端點、新頁面照平常寫就有。
只是「確認到什麼時候」的時間不算內容：路由用 `setClocks(res, …)` 標出來，204 時新的時間放在 `x-content-clocks`，前端換上。
內容只記在頁面的記憶體，不寫瀏覽器磁碟快取（`Cache-Control` 仍是 `no-store`）。

## 改 schema 的規則
- 欄位只增不改、不刪；不相容的改動升 `version`（舊版本推送會被 409 擋下，直到推送端跟上）。
- 資料表 `feed_snapshot(name pk, version, payload jsonb, generated_at, received_at)`，migration `0024`；部署要先跑 `docker compose --profile migrate run --build --rm db-migrate`，再重建 api-server。

## 目前登記的 feed
| 名稱 | 版本 | 用途 |
|---|---|---|
| `example` | 1 | 範例（示範格式，沒有畫面使用；第一個真的新 feed 進來時可以刪） |
| `kb-arch-stats` | 1 | 知識庫架構頁各節點的處理數字（kb-pipeline `arch-stats-pusher.py`） |
| `vikunja-gantt` | 1 | 從容面板的任務甘特圖（kb-pipeline `vikunja-gantt-pusher.py`，每 10 分鐘唯讀 Vikunja） |
| `repo-tree` | 1 | 倉庫問題樹的分類、說明與依賴（一次性 seed，HERMES 推；見 `docs/github-repo-tree.md`） |
| `hermes-reports` | 1 | 原本只發 Telegram 的報告，目前是明日報告（kb-pipeline `report-publish.py`） |
| `companion` | 1 | 首頁陪伴區塊：歷年今天、很久沒聯絡的人、每天的家人朋友互動（kb-pipeline `companion-pusher.py`，每 10 分鐘只讀） |
| `topics` | 1 | 知識頁（#knowledge）：知識庫長出來的主題、頁面內容、成長紀錄與相關題目（kb-pipeline 每週推送）。2.75.0 起含知識樹 |
| `topic-nudges` | 1 | 首頁主動推播主題知識：「今天」卡、明日報告區塊、陪伴區塊的「一年前的這時候」（kb-pipeline `vikunja-gantt-pusher.py`，每 10 分鐘） |
| `calendar-today` | 1 | 今天的行程：只有標題、開始／結束時間、地點文字；不含與會者、描述、會議連結（台北日期，私領域） |
| `templates` | 1 | 公文範本索引：檔名、家族、類別、文件類型、版本、別名與檔案位置（`root`＋`rel`）；下載走 `GET /api/templates/:id/file`（3.9.0） |
| `insight-weave` | 1 | 心得 AI 編織層：燈塔／橋／張力／知識庫交織（kb-pipeline 每週）；使用者確認／否決走 `GET`／`POST /api/insights/weave/verdicts`（見 `docs/insight-weave-api.md`） |
| `way-steps` | 1 | 做法的每一句（知識頁帳本的編號）落在業務哪個步驟（kb-pipeline `sea-ties.py`，每晚一次） |
| `insight-ties` | 1 | 每一則心得接著以前哪幾則、怎麼變的（kb-pipeline `insight-ties.py`，每晚） |
| `idea-ties` | 1 | 還沒做的想法怎麼來的、會用在業務哪一步、跟哪句心得有關（同上） |
| `gemini-usage` | 1 | Gemini 付費額度：知識庫自己記的當月用量、上限、上一次用成了沒（kb-pipeline `feed-pusher.py gemini-usage`，內容有變才推） |
| `idea-map` | 1 | 想法地圖：脈絡、想法歸屬與關聯（kb-pipeline `idea-map-pusher.py`，內容有變才推）；✓／✕ 走同一組 verdicts 端點（項目 id `R-…`） |
| `idea-collisions` | 1 | 可能的想法：想法×心得×知識撞出來的卡片（kb-pipeline `idea-collisions-pusher.py`，內容有變才推）；收下走同一組 verdicts 端點（項目 id `X-…`，沒有否決） |

## topics 的 sources 選填欄位（v1 只加選填，舊 payload 照常通過）
`sources[]` 每筆除了 `id`、`title`、`month`，還可帶：
- `type`：`pdf|word|excel|image|text|diary|note|event|other`（L4 事件看原檔副檔名；日記事件 `diary`；`AI/…` 筆記 `note`；找不到原檔的事件 `event`）
- `case`：`string|null`，≤60 字（事件 frontmatter 的 case，去掉 `[[ ]]`）
- `date`：`YYYY-MM-DD|null`（事件 frontmatter 的 date；筆記是 null）

## topics 的 claims 選用欄位（v1 只加選填，舊 payload 照常通過）
2026-11-12 起每題可多帶三個選用欄位（不帶也合法）：
- `claims[]`：頁面上的每一條，最多 300 筆。每筆必填 `id`（`c` 加 3–5 位數字）、`section`（1–40 字）、`status`（`active|disputed`）、`origin`（`model|user`）、`pinned`（布林）、`firstSeen`／`lastChanged`（`YYYY-MM-DD`）、`text`（1–2000 字）。
- `claimStats`：`{active, retired, disputed, user}` 四個非負整數，必填。
- `appliedCorrections`：已套用的更正 id 陣列，最多 200 筆，每筆為 ≥ 1 的整數。
同時把每題 `sources` 上限由 40 放寬到 120；`maxBytes` 維持 4 MiB。更正的來源是 `knowledge_corrections` 表（管線用 `GET /api/knowledge/corrections` 讀，見 `docs/knowledge-corrections-api.md`）。

## thing-dims（事情影響到哪個面向，6.1.0）
- payload：`{generatedAt, things[]}`，schema 見 `schemas/feeds/thing-dims.v1.schema.json`。每筆 `kind`（`event｜insight`）、`id`（與 `hermes-graph` 事件 id、心得 id 相同）、`dims`（1～2 個面向 key，第一個最主要）、選填 `why`（≤40 字）。
- kb-pipeline 每晚整份覆寫（`docs/thing-dims.md`），只送有標到面向的，沒標的不送。最多 6000 筆。
- 前端用在事情頁的「影響到」與山上的光點；沒有這份 feed 時照舊顯示「知識庫還沒寫明」。

## templates（公文範本索引，3.9.0）
- payload：`{computedAt, total, problems, templates[]}`，schema 見 `schemas/feeds/templates.v1.schema.json`。每筆必填 `id`（`tpl_` 加 10 位小寫十六進位）、`name`、`family`、`category`、`docType`、`subject`、`version`（`YYYY-MM-DD` 或 null）、`latest`、`aliases`、`root`、`rel`、`ext`、`size`、`copies`。
- 檔案不進資料庫：`root` 是根目錄代號、`rel` 是該根目錄之下的相對路徑。api-server 用環境變數 `TEMPLATE_ROOTS` 對照，格式 `official=/a;office-pc=/b;vault-attach=/c`；**沒設定時**用實機預設值：
  - `official=/data/raw-nas/home-nas/cwh/SynologyDrive/通霄資料/參考資料/公文範本整合`
  - `office-pc=/data/raw-nas/home-nas/cwh/SynologyDrive/OneDrive/OfficePC/公文範本`
  - `vault-attach=/data/attachments`
  `official`、`office-pc` 在家中 NAS（經 VPN，可能斷線）；`vault-attach` 在 VPS 本機。
- 端點（都要 `x-admin-password`）：
  - `GET /api/templates/search?q=&limit=`：q 去頭尾空白後 1～50 字、limit 1～20（預設 5）。先去掉口語字樣（給我、幫我、範本、公文…）再用雙字詞相似度比對 family／檔名／別名／主旨／類別；只回 `latest=true`、分數 ≥0.3 的筆。回 `{items, clearWinner, ready}`；沒有快照時 `ready:false`。
  - `GET /api/templates/:id/versions`：同 family 的所有版本（新到舊）。
  - `GET /api/templates/:id/file`：下載檔案。id 格式錯 400；feed 沒有該 id 或檔案不存在 404；代號不在 `TEMPLATE_ROOTS`／根目錄不存在 503「範本資料夾尚未掛載」；`rel` 含 `..`、絕對路徑或 realpath 出了根目錄 400；副檔名只限 json、docx、doc、odt、pdf、xlsx。NAS 逾時與斷路器行為同 `/api/hermes-raw`（504，忙碌 429）。
- `/api/search` 最前面會多一組 `kind:"template"`（有 month／before 篩選時不出現）；`kind=template` 也可單獨查。

## hermes-doc 的新 kind（內容層，`POST /api/admin/hermes-doc`，標頭 `x-admin-password`）
- `source`：一個主題來源一筆。`key` 是來源 id（可能含 `/`，例如 `AI/工作/x`），`bodyMd` 是原文全文（UTF-8 截到 64 KiB），`sourcePath` 是 vault 相對路徑。`meta`＝`{type, case, date, originName, rawPath, textFrom, evidence, topics}`，`textFrom` 為 `original|diary|note|event|none`。
- `topic`：一個已發布主題一筆。`key` 是主題 id，`bodyMd` 為空字串，`meta = {quotes: [{k, ref, text, fromOriginal, weak}]}`（`k` 是 feed `body` 裡第 k 個 `⟦n⟧` 標記）。
- `diary`：一整天的日記一筆（全文都收）。`key` 必須是真實日期 `YYYY-MM-DD`，`meta.date` 有給就必須等於 `key`；不符整批 400 拒收。
- 單筆查詢：`GET /api/hermes-doc/source/<encodeURIComponent(key)>`、`GET /api/hermes-doc/topic/<key>`，回 `{kind,key,title,bodyMd,truncated,updatedAt,meta,sourcePath}`；查無回 404。key 含 `/` 時前端一定要 `encodeURIComponent`。

## GET /api/hermes-doc-search（原文全文搜尋，標頭 `x-admin-password`）
- 參數：`q`（去頭尾空白後 1～50 字，空白或過長回 400）、`limit`（整數 1～50，預設 30，不合法回 400）。
- 只搜 `kind=source` 的 title 與 bodyMd，不分大小寫子字串，`% _ \` 已跳脫。
- 回 `{results: [{key, title, meta, snippet, hitAt}]}`，依 `meta.date` 新到舊，null 排最後。`snippet` 是 bodyMd 第一個命中處前後各 60 字；只有標題命中時是 bodyMd 前 120 字。`hitAt` 是 bodyMd 命中的字元位置（只有標題命中時為 null）。

## GET /api/hermes-raw?path=（原檔，標頭 `x-admin-password`）
- `path` 是 vault「人類/」之下的相對路徑（開頭的 `人類/` 可省略）。拒絕 `..`、絕對路徑、反斜線、空字串、隱藏檔（回 400）。
- 根目錄由環境變數 `HERMES_RAW_ROOT` 指定（預設 `/data/raw`，compose 以唯讀掛載 `RAW_DIR`）；根目錄不存在回 503「原檔資料夾尚未掛載」。realpath 必須仍在根目錄之內，symlink 逃逸回 400。
- 後備：`HERMES_RAW_ROOT` 找不到時，再到 `HERMES_RAW_NAS_ROOT`（預設 `/data/raw-nas`，compose 以唯讀掛載 `RAW_NAS_DIR`；主機端由 HERMES 以 cifs 唯讀掛載家中 NAS、經 VPN）找。NAS 上的相對路徑是去掉開頭 `_pulled-from-home/`、`_staging-from-home/` 之後的 `rel`（可重複去掉）。兩邊都有同名檔案時，以 VPS 的為準。
- NAS 根目錄不存在（沒掛）時行為與沒有這項功能相同：找不到回 404。NAS 的 realpath／stat 整段有逾時（`RAW_NAS_TIMEOUT_MS`，預設 8000 毫秒）；逾時或 NAS 回 EIO、EHOSTDOWN、ETIMEDOUT、ENOTCONN 等連線錯誤時回 **504** `{"message":"家中 NAS 暫時連不到（VPN 可能斷線）"}`。NAS 內的 junction／symlink 逃逸同樣回 400。
- 斷路器：NAS 逾時或回上述連線錯誤後，`RAW_NAS_COOLDOWN_MS`（預設 60000 毫秒）內不再碰 NAS、直接回 504；同時未真正結束的 NAS fs 呼叫達 `RAW_NAS_MAX_INFLIGHT`（預設 2）時回 429「家中 NAS 忙碌中，請幾秒後再試」（忙碌不等於斷線）。VPS 有檔時一律照常回，不受斷路器影響。
- inline：pdf、png、jpg、jpeg、gif、webp、txt、csv。attachment（強制下載）：doc、docx、xls、xlsx、ppt、pptx、tif、tiff。其他副檔名回 415；超過 50 MB 回 413。

## 旁邊的一支：GET /api/spend-rule
「開銷」的門檻與上限，一年一筆：`{"years":[{"year":2026,"min":10000,"cap":100000,"at":"2026-01-01"}]}`；重算過多 `redo`（日期）與 `was`（年初原本的上限）。沒解鎖 401。每 20 分鐘抓完 pf-cwh 摘要後順手檢查要不要鎖或重算；回應不含總資產。
