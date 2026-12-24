# 思想脈絡（thought-context）API

入口網 `#thought` 頁：想法從哪來、哪些會落地、怎麼思考、對外留下什麼、傳遞出的思想。資料由 kb-pipeline 每週整理，推進泛用 feed `thought-context`（v1，schema 見 `schemas/feeds/thought-context.v1.schema.json`）。沒有資料（`available:false`、404、讀不到）時頁面只顯示「還沒有資料」一行。

## payload
- `generatedAt`／`updatedAt`／`trackSince`：推送日、AI 整理檔日期、KPI 起算日（`YYYY-MM-DD`）。
- `sources`：固定 6 類（`k` ∈ A～F，`name` ≤ 8、`d` ≤ 30）。
- `kpi`：`ideas`、`land`、`medianDays`、`sameDay`、`within5Pct`（只算 `trackSince` 之後出生的想法；前端不重算）。
- `byOrigin`：依來源（`k` ∈ A～F 或 `?`）的 `total`／`land`／`drop`／`open`／`rate`（0～100 整數，分母 0 時為 0）。`byEffort`：同樣統計，`e` 1～5。
- `months`：每月新想法數，`counts` 的鍵 ∈ A～F、`?`。
- `ideas`（≤ 600）：`id`、`t`（≤ 80）、`w`（≤ 120）、`o`（來源）、`b`（`land`／`drop`／`open`）、`born`、`e`（費力度，可為 null）。選用：`s`（想法庫的原狀態，如 `new`／`doing`／`done`／`shelved`／`dropped`／`absorbed`，≤ 16）、`f`（接著哪個想法，1～3 個 id）。兩欄 2026-12-24 加入，沒有時前端照 `b` 顯示。**推送端要等 api-server 上線後才能送。**
- `returns`（≤ 8）：反覆回來的想法，`chain` 為 2～5 個想法 id。前端把它和 `ideas[].f` 合併成「回來過的」念頭（`thoughtSeaModel.ts` 的 `threadsOf`）。
- `moves`（≤ 8）：思考動作，`q` 1～5 句原話（`date`、`text` ≤ 120）。
- `repos`（≤ 60）：公開作品，`to` ∈ 同行／同事／任何人／自己。
- `claims`（≤ 5）：候選句，`id` 符合 `^c[0-9a-f]{8}$`，`link` ∈ s1～s4（對應頁面五段的錨點）。

## ✓／✕
資料表 `thought_claim_verdicts`（migration `0039`）只新增、不修改、不刪除。兩個端點都看標頭 `x-admin-password`，不對回 401。

- `GET /api/thought/claims/verdicts?after=<id>`：`id > after`、遞增、最多 500 筆；`after` 不合法回 400。200：`{"verdicts":[{"id","claimId","verdict","createdAt"}]}`。
- `POST /api/thought/claims/verdicts`：只接受 `claimId`（`^c[0-9a-f]{8}$`）、`verdict`（`yes`／`no`）；不合規回 400，成功回 201 與新增的那一筆。

前端載入時 GET 全部判決，同一 `claimId` 以最後一筆（id 最大）為準；已判的句子顯示「已收下／已退回」並停用按鈕。管線每輪用 `after` 增量拉取。入口網不反向寫回知識庫。
