import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, expect, it } from "vitest";
import { contentVersion, setClocks } from "./contentVersion";

let server: Server, base = "", at = "T1", n = 1, status = 200;
beforeAll(async () => {
  const app = express();
  app.use(contentVersion);
  app.all("/x", (_req, res) => { setClocks(res, at); res.status(status).json({ at, n }); });
  await new Promise<void>((r) => { server = app.listen(0, "127.0.0.1", () => r()); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/x`;
});
afterAll(() => new Promise((r) => server.close(r)));

it("只有確認時間不同就回 204 並帶新時間；內容不同、失敗、寫入都回全文", async () => {
  const first = await fetch(base);
  const v = first.headers.get("x-content-version")!;
  expect([await first.json(), first.headers.get("content-type")]).toEqual([{ at: "T1", n: 1 }, "application/json; charset=utf-8"]);
  const have = { headers: { "x-have-version": v } };
  at = "T2";
  const same = await fetch(base, have);
  expect([same.status, same.headers.get("x-content-clocks")]).toEqual([204, "T2"]);
  expect((await fetch(base, { ...have, method: "POST" })).status).toBe(200);
  n = 2;
  expect(await (await fetch(base, have)).json()).toEqual({ at: "T2", n: 2 });
  status = 403;
  expect((await fetch(base, have)).headers.get("x-content-version")).toBeNull();
});
