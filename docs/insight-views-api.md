# 我的人生觀（insight-views）API

判準（`docs/insight-principles-api.md`）由 kb-pipeline 往上收成幾個人生面向，每個面向一句主張，推進泛用 feed `insight-views`（v1，schema 見 `schemas/feeds/insight-views.v1.schema.json`）。
有這份資料時，首頁心得區塊改名「我的人生觀」、島嶼上方顯示面向卡；沒有就照舊叫「我的心得」。

- `faces[].rounds[]`：`text` 空字串＝這輪沒有改字；`by`＝`你點頭` 是使用者 ✓ 後換上的，空字串是起始時的試寫。
- `faces[].proposal`：AI 提的新版，**還不是主張**。使用者 ✓ 之後由管線下一輪（每晚 23:00）換上。
- `faces[].ev`：撐住這個面向的心得 id（舊到新），文字由前端從 `/api/insights` 帶入。

## ✓／✕
資料表 `insight_view_verdicts`（migration `0036`）只新增、不修改、不刪除。兩個端點都看標頭 `x-admin-password`，不對回 401。

- `GET /api/insights/views/verdicts?after=<id>`：`id > after`、遞增、最多 500 筆；`after` 不合法回 400。200：`{"verdicts":[{"id","faceId","proposalId","verdict","createdAt"}]}`。
- `POST /api/insights/views/verdicts`：只接受 `faceId`（`^V[0-9]{1,3}$`）、`proposalId`（`^[a-z0-9]{6,16}$`）、`verdict`（`yes`／`no`）；不合規回 400，成功回 201 與新增的那一筆。

管線每輪用 `after` 增量拉取；`proposalId` 對不上現存提案（舊提案、已處理過）就略過。入口網不反向寫回知識庫。
