# 案件狀態回寫 API

使用者在入口網把案件標成已結案（`closed`）或進行中（`active`）。入口網只收下與保存，不主動寫回知識庫；kb-pipeline 帶管理密碼來 GET，自己套用。

## 為什麼只新增、不修改、不刪除
狀態變更是原始資料：保留每一筆可回溯，也讓管線可用 `after` 增量拉取、重跑得到相同結果。反悔不是刪除，而是再新增一筆反向狀態；每個案件以 `id` 最大的一筆為準。因此沒有 PUT／PATCH／DELETE。

資料表 `case_status_changes`（migration `0041`）：`id` serial 主鍵、`case_name`、`status`（`closed`／`active`）、`created_at`（timestamptz，預設 now）。

## 驗證
兩個端點都看標頭 `x-admin-password`；沒帶或不對回 **401** `{"message":"需要管理員權限"}`，且在讀 body／query 之前檢查。

## GET /api/case-status
- 不帶 `after`：200 `{"latest":[{"id","caseName","status","createdAt"}]}`，每個 `caseName` 只留 `id` 最大的一筆，依 `caseName` 排序。
- 帶 `after=<非負整數>`：200 `{"changes":[…]}`，只回 `id > after`，依 `id` 遞增，最多 500 筆（給 kb-pipeline 分頁拉取）。
- `after` 不合法（負數、小數、空字串、非數字、重複參數）回 **400** `{"message":…}`。
- `createdAt` 為 ISO 8601 字串。

## POST /api/case-status
body `{ "caseName": string, "status": "closed" | "active" }`，只接受這兩個鍵。
- `caseName`：去頭尾空白後 1–200 字、不含換行。
- `status`：只能是 `closed` 或 `active`。
- 驗證不過回 **400** `{"message":…}`（繁體中文）；成功回 **201** `{ id, caseName, status, createdAt }`。

## 回應碼一覽
| 狀況 | 回應 |
|---|---|
| 成功讀取 | 200 |
| 成功新增 | 201 |
| 參數或本文不合法 | 400 |
| 沒有管理員權限 | 401 |

## 另：`GET /api/hermes-graph` 事件帶 `domain`
`graph.events[]` 多一個 `domain`：kb-pipeline 從 Events frontmatter `domain:` 帶上來，去引號、小寫後是 `work`／`life`／`system` 才輸出，其餘（含缺值）為 `null`。
