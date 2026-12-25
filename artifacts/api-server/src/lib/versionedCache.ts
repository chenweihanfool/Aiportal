// 「資料沒變就不重讀」的小快取：每次先問版本（便宜），版本一樣就用上次整理好的結果。
// 給整包很大、但很少更新的快照用（例如關係圖事件）；同時進來的請求共用同一次讀取。

export interface Versioned<T> { version: string; value: T }

export function versionedCache<T>(readVersion: () => Promise<string | null>, load: () => Promise<Versioned<T> | null>, empty: T): () => Promise<T> {
  let hit: Versioned<T> | null = null;
  let running: { version: string; job: Promise<T> } | null = null;
  return async () => {
    const version = await readVersion();
    if (version === null) { hit = null; return empty; }
    if (hit?.version === version) return hit.value;
    if (running?.version === version) return running.job;
    const job = load().then((got) => {
      // 版本以「跟資料同一次查詢拿到的」為準：問版本之後剛好又有新推送，也不會把新資料記成舊版本
      if (got) hit = got;
      return got ? got.value : empty;
    });
    const mine = { version, job };
    running = mine;
    try { return await job; } finally { if (running === mine) running = null; }
  };
}
