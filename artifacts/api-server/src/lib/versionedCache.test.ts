import { describe, expect, it, vi } from "vitest";
import { versionedCache } from "./versionedCache";

describe("versionedCache", () => {
  it("版本沒變只讀一次，版本變了就重讀", async () => {
    let v = "1";
    const load = vi.fn(async () => ({ version: v, value: `資料${v}` }));
    const get = versionedCache(async () => v, load, "空");
    expect(await get()).toBe("資料1");
    expect(await get()).toBe("資料1");
    expect(load).toHaveBeenCalledTimes(1);
    v = "2";
    expect(await get()).toBe("資料2");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("同時進來的請求共用同一次讀取", async () => {
    const load = vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); return { version: "1", value: "A" }; });
    const get = versionedCache(async () => "1", load, "空");
    expect(await Promise.all([get(), get(), get()])).toEqual(["A", "A", "A"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("沒有資料回空值，之後有資料就讀得到；讀取失敗不會被記住", async () => {
    let v: string | null = null;
    let bad = true;
    const get = versionedCache(async () => v, async () => { if (bad) throw new Error("斷線"); return { version: "1", value: "A" }; }, "空");
    expect(await get()).toBe("空");
    v = "1";
    await expect(get()).rejects.toThrow("斷線");
    bad = false;
    expect(await get()).toBe("A");
  });

  it("問完版本才有新推送時，記的是資料自己的版本，下次不會誤用", async () => {
    const seen = ["1", "2", "2"];
    const load = vi.fn(async () => ({ version: "2", value: "新" }));
    const get = versionedCache(async () => seen.shift()!, load, "空");
    expect(await get()).toBe("新");
    expect(await get()).toBe("新");
    expect(load).toHaveBeenCalledTimes(1);
  });
});
