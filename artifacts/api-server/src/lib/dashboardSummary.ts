// /api/dashboard 的快取。登記作品、相處、標記後要清掉，首頁的「今天 ▲」才會當次上升。
import { createStaleWhileRevalidate } from "./dashboardCache";
import { fetchFreshSummaries } from "./summarySources";

export const summaryCache = createStaleWhileRevalidate(fetchFreshSummaries, { freshMs: 60_000, maxStaleMs: 10 * 60_000 });
