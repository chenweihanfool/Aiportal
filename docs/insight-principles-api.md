# 你的判準（insight-principles）API

心得由 kb-pipeline 一輪輪精煉成最多 9 條判準，推進泛用 feed `insight-principles`（v1，schema 見 `schemas/feeds/insight-principles.v1.schema.json`）。
一條判準有 `rounds[]`：`text` 空字串＝這輪沒有改字；`by` 空字串＝起始時的試寫，非空＝實際跑出來的模型。
有這份資料時，首頁心得島嶼的編織 UI 改顯示判準；沒有就照舊顯示燈塔／橋／張力／交織（`insight-weave`）。

## 說歪了
資料表 `insight_principle_notes`（migration `0035`）只新增、不修改、不刪除。兩個端點都看標頭 `x-admin-password`，不對回 401。

- `GET /api/insights/principles/notes?after=<id>`：`id > after`、遞增、最多 500 筆；`after` 不合法回 400。200：`{"notes":[{"id","principleId","text","createdAt"}]}`。
- `POST /api/insights/principles/notes`：只接受 `principleId`（`^P[0-9]{1,4}$`）與 `text`（壓空白後 1～200 字）；不合規回 400，成功回 201 與新增的那一筆。

管線每輪用 `after` 增量拉取，下一輪照那句話改該條判準；改不成會寫進 feed 的 `lastRun.notes`。入口網不反向寫回知識庫。
