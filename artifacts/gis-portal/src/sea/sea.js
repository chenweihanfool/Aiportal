// 一片海的引擎：場景、鏡頭、標籤、搜尋、航程。由 SeaWorld.tsx 掛載，資料由 seaData.ts 整理好交進來，這裡不抓資料。
import {
  buildArchipelago,
  planVoyageRoute,
  countRouteLandCrossings,
  segIntersectsRect, SPREAD } from './chart.js';

import { Scene3D } from './scene3d.js';
import { World3D, buildThings, PLACES, riverAt } from './world3d.js';
import { HEART_FILTERS, IDEA_FILTERS, originLine } from './mind.js';
import { agoText, dayText, tiesOf } from './insightRise.js';
import { EYE, lookCam } from './sky.js';
import { judgesAt, useHome, useSummary } from './uses.js';
import { boardCam, boardMode, boardSum, ideaKind, ideaOpenCam } from './ideaBoard.js';
import { ideaPending, ideaSayRow, mountIdeaQuick } from './ideaSay.js';
import { WAY_KIND, WAY_ORDER, wayCamera, waySummary, waysAt, waysOf } from './ways.js';
import { CASE_FILTERS, caseSummary, joinThings, reportFilters, wakeCamera } from './wake.js';
import { viewsOf, flowOf, dayFlow, yearsFlow, paras } from './views.js';
import { readReport, reportItems, toLight } from './reportRead.js';
import { flowNote } from './flowNote.js';
import { textFull, textNav } from './textFull.js';
import { oilText, TOWER_FLOW, TOWER_TABS, tabOf, towerCamera, towerFrame, towerNote, towerSay } from './tower.js';
import { wakeLinks, wakeNote } from './wakeNote.js';
import { cargoCamera, cargoNote, spendSummary, wishSays } from './cargo.js';
import { aheadSummary } from './ahead.js';
import { TIME_LEVELS, LEVEL_BY_ID, timeRiverSummary } from './timeRiver.js';
import { daysCamera } from './dayWaves.js';
import { TAIWAN_FILTERS, TAIWAN_PLACE_CAM, WORK_KIND_ZH, isTaiwanTerrainBlocked, twToWorld } from './taiwanSea.js';
import { bodySummary } from './coral.js';
import { canonicalSeaPlaceHash, canonicalSeaTimeHash } from './seaRoute';
import { isMonthDay, pickDays, quotedDays, sameDays, sameDayText, stepMonthDay } from './sameDay';
import { pickBriefSentences, taipeiToday } from './seaTimeData';
import { matchTodayPhraseToStops, splitStopSentences } from './todayPhraseModel';
import { inTaiwanTerrain } from './seaLifeData';
import { distanceM } from '../foodMap';
import { filterCommands } from '../omniSearchModel';

const ISLES = '#isles';

/** 掛上這片海。env 的形狀見 sea.d.ts；回傳的 api 由外殼決定何時暫停、繼續、拆掉。 */
export function mountSea(root, env) {
const ctl = new AbortController();
let active = true, routing = false, routeNow = () => {};
/** 正在選字、外殼開著抽屜或對話、游標在海以外的輸入框時，按鍵歸它；Esc 已經被別人用掉也不再處理 */
const shellTakes = (e) => {
  if (e.isComposing || (e.key === 'Escape' && e.defaultPrevented) || document.querySelector('[aria-modal="true"]')) return true;
  const at = document.activeElement;
  if (at && !root.contains(at) && at.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return true;
  return e.key === 'Escape' && [...document.querySelectorAll('[role="dialog"]')].some((d) => d.getClientRects().length > 0);
};
/** 這份資料這次有沒有拿到；沒有的地方不列出來，網址指到就回今天 */
const hasPlace = (k) => (k === 'tower' ? !!LIFE.tower : k === 'find' ? true : k === 'heart' ? !!LIFE.heart : k === 'dims' ? !!LIFE.dims : k === 'body' ? !!LIFE.body : k === 'money' ? !!LIFE.money : k === 'spend' ? !!LIFE.spend : k === 'ahead' ? !!(LIFE.plan || LIFE.report) : k === 'ideas' ? !!(LIFE.ideas?.length || LIFE.maybes?.length || LIFE.moves?.length) : k === 'trips' ? !!(LIFE.taiwan || (Array.isArray(LIFE.trips) && LIFE.trips.length > 0)) : k === 'days' ? !!(LIFE.periods || (Array.isArray(LIFE.days) && LIFE.days.length > 0)) : k === 'year' ? !!LIFE.years?.length : k === 'cases' || k === 'reports' || k === 'uses' ? !!LIFE[k]?.length : k === 'reefs' || !Array.isArray(LIFE[k]) || LIFE[k].length > 0);
/** 全域事件：頁面不在這片海時不理，拆掉時一起移除 */
const on = (target, type, fn, opts) => target.addEventListener(type, (e) => { if (active && !(type === 'keydown' && shellTakes(e))) fn(e); }, { ...(typeof opts === 'object' ? opts : { capture: !!opts }), signal: ctl.signal });
const $ = (id) => root.querySelector('#' + id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(window.location.search);
const forceNoGL = params.has('nogl');

let DATA = null;
let ARCH = null;
let SEARCH_INDEX = [];
const ROUTE_CACHE = new Map();

const state = {
  mode: 'explore', // 'explore' | 'voyage' | 'isle'
  caseName: null,
  legIdx: 0,
  isleHarbourId: null,
  isleStopId: null,
  textView: false,
  textTab: 'archipelago', // 'archipelago' | 'voyages'
  mobile: window.innerWidth <= 768,
  use3D: false,
  query: '',
  allCasesOpen: false,
  mobileCasesOpen: false,
  autoSailing: false,
  expandedItemsLeg: -1,
  place: null, // 'today' | 'ideas' | 'days' | 'ahead' | 'trips' | 'people' | 'sun'
  thing: null, // 正在看的那一件
  timeLevel: 'day', // 'day' | 'week' | 'month' | 'quarter' | 'year'
  timePeriod: null, // 支流展開中的期別
  timeStopIdx: 0,
  _pendingTimeAnchor: null, // 帶錨點進單期但詳情尚未載完時暫存
  _pendingAt: null,          // 開始等的時候網址停在哪；變了就代表使用者走開了
  _pendingTimeHash: null,   // 背景列表尚未回來前暫存目標期別網址
  _pendingDoneKey: null,    // 點「已完成」但當天詳情尚未載完時，記住是哪一件
  _pendingTodayPhrase: null, // 點今日短句或帶 ?ph= 進單日但詳情尚未載完時暫存
  _phraseFocus: null,        // 命中多件事站點時標示對應句
  _phraseMiss: null,         // 比對不到時停在當天總覽並顯示提示
  wakeFilter: 'all',         // 案件、報告的篩選
  goalCode: null,            // 目標：正在看哪一個
  mindFilter: 'all',         // 心得篩選（存在 state，換資料重建 WORLD 不會丟）
  ideaSaid: new Map(),       // 這次跟 HERMES 說過的想法狀態（還沒寫進日記）
  ideaFilter: 'all',         // 想法篩選（存在 state，換資料重建 WORLD 不會丟）
  mindActed: env.mindActed || new Map(),      // 提案／可能想法／橋與拉扯的操作狀態
};
const HEART_FILTER_IDS = new Set(HEART_FILTERS.map((f) => f.id).filter((id) => id !== 'all'));
const IDEA_FILTER_IDS = new Set(IDEA_FILTERS.map((f) => f.id).filter((id) => id !== 'all'));

let scene3d = null;
let LIFE = null, THINGS = [], WORLD = null;
let autoTimer = 0;
let wheelLockUntil = 0;
let searchFrameTimer = 0;
let cachedHudObstacles = [];
let cachedFloatRect = null;
const labelMetrics = new Map();

const domCache = {
  harbourNodes: new Map(), // harbourId -> el
  stepNodes: new Map(),    // "hId/sId" -> el
  shipNodes: new Map(),    // voyageName -> el
  leaderLines: new Map(),  // key -> SVGLineElement
};

// ── 工具函式 ──
const canOpen = (f) => !!(f.href || f.tpl || f.raw);
/** 檔案連結：有網址就是一般連結；範本與原檔要帶登入資訊去拿，所以點下去才下載；只知道放在哪的不給點 */
function wireFile(el, f) {
  if (f.href) { el.href = f.href; el.target = '_blank'; el.rel = 'noopener noreferrer'; return; }
  if (!canOpen(f)) { el.classList.add('is-static'); el.title = `入口網拿不到這份，放在 ${f.where || '知識庫'}`; return; }
  el.href = window.location.hash || '#'; el.setAttribute('role', 'button');
  el.addEventListener('click', async (e) => {
    e.preventDefault(); if (el.classList.contains('is-busy')) return;
    el.classList.add('is-busy'); const err = await env.openFile(f); el.classList.remove('is-busy');
    el.querySelector('.file-err')?.remove(); if (err) { const n = document.createElement('span'); n.className = 'file-err'; n.setAttribute('role', 'alert'); n.textContent = ` ${err}`; el.appendChild(n); }
  });
}

function formatFileMeta(f, compact = false) {
  const ext = (f.ext || '').toLowerCase();
  const note = (f.note || '').trim();
  if (ext === 'json') {
    if (note === '函' || note === '簽' || note === '便簽' || note === '表單') return note;
    return '公文範本';
  }
  if (ext === 'pdf') return 'PDF';
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp') return '圖';
  if (ext === 'txt') return '文字檔';
  if (ext === 'doc' || ext === 'docx' || ext === 'odt') {
    if (f.kind === '範本' && (note === '便簽' || note === '表單' || note === '函' || note === '簽')) return note;
    return 'Word';
  }
  return compact ? '' : note;
}

function createFileAnchor(f, { compact = false } = {}) {
  const a = document.createElement('a');
  a.className = 'file-link';
  a.title = f.ver ? `${f.name}（版本 ${f.ver}）` : f.name;
  wireFile(a, f);

  if (f.kind === '範本') {
    const m = document.createElement('span');
    m.className = 'mark-tpl';
    m.textContent = '範';
    a.appendChild(m);
  } else if (f.kind === '工具') {
    const m = document.createElement('span');
    m.className = 'mark-tool';
    m.textContent = '具';
    a.appendChild(m);
  }

  const body = document.createElement('span');
  body.className = 'file-body';
  const metaText = formatFileMeta(f, compact);
  body.textContent = f.name;
  if (metaText) {
    const mt = document.createElement('span');
    mt.className = 'file-meta';
    mt.textContent = `\u00A0${metaText}`;
    body.appendChild(mt);
  }
  a.appendChild(body);
  return a;
}

function formatRuleHTML(text, from) {
  const m = /^如果[：:]\s*(.+?)\s*(?:→|->)\s*就[：:]\s*(.+)$/.exec(String(text || '').trim());
  const main = m
    ? `<span class="flt-cond">${esc(m[1])}</span>：${esc(m[2])}`
    : esc(text);
  const src = from ? `<span class="flt-from">${esc(from)}</span>` : '';
  return main + src;
}

function stopDisplayName(stopKey) {
  if (!stopKey) return '海上紀錄';
  const isl = ARCH?.islandByKey.get(stopKey);
  return isl ? isl.name : '主峰岸邊';
}

function formatLegDateRange(leg) {
  const items = leg?.items || [];
  if (!items.length) return '';
  const d0 = items[0].d || '';
  const d1 = items[items.length - 1].d || '';
  if (!d0) return '';
  if (!d1 || d0 === d1) return d0;
  return d0.slice(0, 4) === d1.slice(0, 4) ? `${d0} ～ ${d1.slice(5)}` : `${d0} ～ ${d1}`;
}

function getVoyageRoute(voyage) {
  if (!voyage) return null;
  if (!ROUTE_CACHE.has(voyage.name)) {
    ROUTE_CACHE.set(voyage.name, planVoyageRoute(ARCH, voyage));
  }
  return ROUTE_CACHE.get(voyage.name);
}

// ── 搜尋索引（檔案、案件、步驟、業務一起找） ──
function buildSearchIndex() {
  SEARCH_INDEX = [];
  for (const h of DATA.harbours) {
    for (const f of h.shelf || []) {
      SEARCH_INDEX.push({
        rank: 0,
        type: 'file',
        harbourId: h.id,
        stopId: null,
        islKey: h.id,
        path: `${h.name}・未歸步驟`,
        title: f.name,
        file: f,
        hay: [h.name, f.name, f.kind, f.note, f.cat, ...(f.alias || [])].filter(Boolean).join(' ').toLowerCase(),
      });
    }
    for (const s of h.route?.stops || []) {
      const key = `${h.id}/${s.id}`;
      for (const f of s.files || []) {
        SEARCH_INDEX.push({
          rank: 0,
          type: 'file',
          harbourId: h.id,
          stopId: s.id,
          islKey: key,
          path: `${h.name}・${s.name}`,
          title: f.name,
          file: f,
          hay: [h.name, s.name, f.name, f.kind, f.note, f.cat, ...(f.alias || [])].filter(Boolean).join(' ').toLowerCase(),
        });
      }
      const texts = [
        ...(s.how || []).map((x) => x.t),
        ...(s.watch || []).map((x) => x.t),
        ...(s.law || []).map((x) => x.t),
        ...(s.heads || []),
      ];
      SEARCH_INDEX.push({
        rank: 2,
        type: 'stop',
        harbourId: h.id,
        stopId: s.id,
        islKey: key,
        path: h.name,
        title: s.name,
        hay: [h.name, s.name, ...texts].filter(Boolean).join(' ').toLowerCase(),
      });
    }
    SEARCH_INDEX.push({
      rank: 3,
      type: 'harbour',
      harbourId: h.id,
      stopId: null,
      islKey: h.id,
      path: h.area === 'life' ? '生活' : '業務',
      title: h.name,
      hay: [h.name, ...(h.topics || []).map((tp) => `${tp.name} ${tp.why || ''}`)].filter(Boolean).join(' ').toLowerCase(),
    });
  }

  for (const v of DATA.voyages || []) {
    const hName = ARCH.harbourById.get(v.harbour)?.name || '';
    const legTexts = [];
    for (const lg of v.legs || []) {
      if (lg.stop) legTexts.push(stopDisplayName(lg.stop));
      for (const it of (lg.items || []).slice(0, 6)) legTexts.push(it.t);
    }
    SEARCH_INDEX.push({
      rank: 1,
      type: 'case',
      harbourId: v.harbour,
      caseName: v.name,
      path: hName ? `${hName}・案件` : '案件',
      title: v.name,
      hay: [v.name, hName, ...legTexts].filter(Boolean).join(' ').toLowerCase(),
    });
  }
}

function runSearch(rawQuery) {
  const terms = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return { items: [], matchedIslands: null, matchedShips: null, things: [] };

  const matchedIslands = new Set();
  const matchedShips = new Set();
  const matched = [];

  for (const entry of SEARCH_INDEX) {
    let ok = true;
    for (const term of terms) {
      if (!entry.hay.includes(term)) { ok = false; break; }
    }
    if (!ok) continue;
    matched.push(entry);
    if (entry.islKey) {
      matchedIslands.add(entry.islKey);
      matchedIslands.add(entry.harbourId);
    }
    if (entry.type === 'case') {
      matchedShips.add(entry.caseName);
      const ship = ARCH.shipByName.get(entry.caseName);
      if (ship?.anchorKey) matchedIslands.add(ship.anchorKey);
      matchedIslands.add(entry.harbourId);
    }
  }
  matched.sort((a, b) => a.rank - b.rank);
  // 海上的想法、日子、旅途、人：跟案件和檔案排在同一份結果裡
  const things = THINGS.filter((t) => t.hay && terms.every((x) => t.hay.includes(x)))
    .sort((a, b) => (terms.every((x) => b.full.toLowerCase().includes(x)) - terms.every((x) => a.full.toLowerCase().includes(x))) || String(b.d || '').localeCompare(String(a.d || '')));
  const pick = [], per = {};
  for (const t of things) { per[t.place] = (per[t.place] || 0) + 1; if (per[t.place] <= 3) pick.push(t); }
  const own = matched.slice(0, Math.max(5, 11 - pick.length));
  return { items: [...own, ...pick.slice(0, 11 - own.length).map((t) => ({ type: 'thing', thing: t, path: PLACES[t.place].name, title: t.d ? `${t.d.slice(5)} ${t.full}` : t.full }))], matchedIslands, matchedShips, things };
}

// ── 建立 3D 海面上的 DOM 標籤節點（只建一次，每幀只改 transform 與 opacity） ──
function buildWorldLabelDOM() {
  const world = $('world');
  const svg = $('leader-svg');
  world.innerHTML = '';
  svg.innerHTML = '';
  domCache.harbourNodes.clear();
  domCache.stepNodes.clear();
  domCache.shipNodes.clear();
  domCache.leaderLines.clear();

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const makeLine = (key) => {
    const ln = document.createElementNS(SVG_NS, 'line');
    ln.setAttribute('stroke', 'rgba(255, 217, 170, 0.58)');
    ln.setAttribute('stroke-width', '1');
    ln.setAttribute('stroke-linecap', 'round');
    ln.style.display = 'none';
    svg.appendChild(ln);
    domCache.leaderLines.set(key, ln);
  };

  // 1. 16 個業務主峰標籤
  for (const isl of ARCH.islands) {
    if (isl.isMain) {
      makeLine(isl.key);
      const node = document.createElement('div');
      node.className = 'map-label harbour-lbl'
        + (isl.harbourId === 'jj' ? ' is-jj' : '')
        + (isl.area === 'life' ? ' is-life' : '');
      node.style.opacity = '0';
      node.style.pointerEvents = 'none';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'harbour-btn';
      btn.textContent = isl.name;
      btn.addEventListener('click', () => navigateToIsle(isl.harbourId, null));
      markHover(btn, 'isle', isl.key);
      node.appendChild(btn);

      const caseCnt = (DATA.voyages || []).filter((v) => v.harbour === isl.harbourId).length;
      const sub = document.createElement('div');
      sub.className = 'harbour-sub';
      const jn = (LIFE.uses || []).filter((u) => useHome(u).split('/')[0] === isl.harbourId).length;
      sub.textContent = `${isl.harbour._stopCount} 站・${caseCnt} 案${jn ? `・${jn} 個判斷` : ''}`;
      node.appendChild(sub);

      world.appendChild(node);
      domCache.harbourNodes.set(isl.harbourId, node);
    } else {
      // 2. 步驟小島標籤（近景直接浮出檔案清單，兩下內拿到檔案）
      const node = document.createElement('div');
      node.className = 'map-label step-lbl is-files-hidden'
        + (isl.kind === 'end' ? ' is-end' : '');
      node.style.opacity = '0';
      node.style.pointerEvents = 'none';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'step-title-btn';
      btn.textContent = isl.name;
      markHover(btn, 'isle', isl.key);
      btn.addEventListener('click', () => navigateToIsle(isl.harbourId, isl.stopId));
      node.appendChild(btn);

      const tplCnt = isl.tplCount || 0;
      const vCnt = visitedCount(isl);
      const subParts = [], jn = judgesAt(LIFE.uses, isl.key).length;
      if (jn) subParts.push(`靠 ${jn} 個判斷`);
      if (tplCnt > 0) subParts.push(`範本 ${tplCnt}`);
      if (vCnt > 0) subParts.push(`${vCnt} 案來過`);
      if (subParts.length) {
        const sub = document.createElement('div');
        sub.className = 'step-sub';
        sub.textContent = subParts.join('・');
        node.appendChild(sub);
      }

      const files = isl.stop?.files || [];
      if (files.length) {
        const fw = document.createElement('div');
        fw.className = 'step-files';
        for (const f of files.slice(0, 3)) {
          fw.appendChild(createFileAnchor(f, { compact: true }));
        }
        if (files.length > 3) {
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'more-btn';
          more.textContent = `還有 ${files.length - 3} 份`;
          more.addEventListener('click', () => navigateToIsle(isl.harbourId, isl.stopId));
          fw.appendChild(more);
        }
        node.appendChild(fw);
      }

      world.appendChild(node);
      domCache.stepNodes.set(isl.key, node);
    }
  }

  // 3. 95 艘船名標籤（近景／搜尋符合時才顯示，點了直接上船）
  for (const ship of ARCH.ships) {
    const node = document.createElement('div');
    node.className = 'map-label ship-lbl' + (ship.litLevel < 0.2 ? ' is-dim-ship' : '');
    node.style.opacity = '0';
    node.style.pointerEvents = 'none';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ship-lbl-btn';
    const shortName = ship.name.length > 14 ? ship.name.slice(0, 14) + '…' : ship.name;
    btn.textContent = shortName;
    btn.setAttribute('aria-label', ship.name);
    markHover(btn, 'ship', ship.name);
    btn.addEventListener('click', () => navigateToCase(ship.name, 0));
    node.appendChild(btn);

    world.appendChild(node);
    domCache.shipNodes.set(ship.name, node);
  }
}

// ── 快取 HUD 障礙物與標籤尺寸（絕不在每幀讀 DOM layout！） ──
function refreshCachedMetrics() {
  const obs = [{ left: 0, top: 0, right: window.innerWidth, bottom: 56 }]; // 全站頂欄
  const ids = ['hud-top', 'case-dock', 'all-cases-panel', 'voyage-float', 'isle-float', 'timeline-bar', 'cam-controls', 'btn-toggle-text', 'places', 'time-bars', 'taiwan-bars', 'mind-bars'];
  for (const id of ids) {
    const el = $(id);
    if (!el || el.hidden) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      obs.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  cachedHudObstacles = obs;

  const vf = $('voyage-float');
  const isf = $('isle-float');
  const activeFloat = (!vf.hidden ? vf : (!isf.hidden ? isf : null));
  cachedFloatRect = activeFloat ? activeFloat.getBoundingClientRect() : null;

  const leftPanel = !$('all-cases-panel').hidden
    ? $('all-cases-panel')
    : (!$('case-dock').hidden && getComputedStyle($('case-dock')).display !== 'none' ? $('case-dock') : null);
  const leftRect = leftPanel ? leftPanel.getBoundingClientRect() : null;

  if (scene3d) {
    scene3d.scrimRect = cachedFloatRect;
    scene3d.leftScrimRect = leftRect;
  }

  labelMetrics.clear();
  for (const [, node] of domCache.harbourNodes) {
    labelMetrics.set(node, { w: node.offsetWidth || 100, h: node.offsetHeight || 42 });
  }
  for (const [, node] of domCache.stepNodes) {
    const wasHidden = node.classList.contains('is-files-hidden');
    if (wasHidden) node.classList.remove('is-files-hidden');
    const fullW = node.offsetWidth || 150;
    const fullH = node.offsetHeight || 60;
    const tb = node.querySelector('.step-title-btn');
    const titleW = tb ? (tb.offsetWidth || 92) : fullW;
    const titleH = tb ? (tb.offsetHeight || 28) : 28;
    if (wasHidden) node.classList.add('is-files-hidden');
    labelMetrics.set(node, { w: fullW, h: fullH, titleW, titleH });
  }
  for (const [, node] of domCache.shipNodes) {
    labelMetrics.set(node, { w: node.offsetWidth || 120, h: node.offsetHeight || 26 });
  }
}

// ── 滑過：名字、案件列、搜尋結果與海上的島／船是同一件事 ──
function markHover(el, type, key) {
  el.dataset.hovType = type;
  el.dataset.hovKey = key;
}

const hoverNote = { key: null, own: null, el: null, w: 0, h: 0 };
const lastMouse = { x: -1, y: -1, camSig: '', t: 0 };

function visitedCount(isl) {
  const vs = DATA.voyages || [];
  return vs.filter((v) => (isl.isMain
    ? v.harbour === isl.harbourId
    : (v.legs || []).some((g) => g.stop === isl.key))).length;
}

function hoverNoteText(h) {
  if (h.type === 'ship') {
    const v = h.ship.voyage;
    const lines = h.ship.name.length > 14 ? [h.ship.name] : [];
    lines.push((v.legs || []).length
      ? `${(v.to || '').slice(5)}・停在 ${v.at ? stopDisplayName(v.at) : '海上'}・${v.legs.length} 段`
      : '還沒有航程紀錄');
    return lines;
  }
  const isl = h.island;
  if (isl.isMain) {
    const n = ARCH.islands.filter((i) => i.harbourId === isl.harbourId && !i.isMain).reduce((a, i) => a + (i.fileCount || 0), 0);
    return [n ? `${n} 份檔案` : '還沒有檔案'];
  }
  const files = isl.fileCount ? `${isl.fileCount} 份檔案` : '沒有檔案';
  return [`${files}・${visitedCount(isl)} 案來過`];
}

function syncHoverNote() {
  let h = scene3d?.getEffectiveHover() || null;
  if (WORLD) WORLD.hot = h?.type === 'thing' ? h.thing : null;
  if (h?.type === 'thing') h = null;
  const key = h ? `${h.type}:${h.key}` : null;
  if (key === hoverNote.key) return h;
  hoverNote.own?.classList.remove('is-hot');
  hoverNote.key = key;
  hoverNote.own = null;
  if (!hoverNote.el) {
    hoverNote.el = document.createElement('div');
    hoverNote.el.id = 'hover-note';
    hoverNote.el.setAttribute('aria-hidden', 'true');
    $('stage').appendChild(hoverNote.el);
  }
  const el = hoverNote.el;
  if (!h) { el.style.opacity = '0'; return null; }
  hoverNote.own = h.type === 'ship'
    ? domCache.shipNodes.get(h.key)
    : (h.island.isMain ? domCache.harbourNodes.get(h.island.harbourId) : domCache.stepNodes.get(h.key));
  hoverNote.own?.classList.add('is-hot');
  el.innerHTML = hoverNoteText(h).map((t) => `<div>${esc(t)}</div>`).join('');
  hoverNote.w = el.offsetWidth;
  hoverNote.h = el.offsetHeight;
  return h;
}

// 畫面自己在動（航行、慣性）而滑鼠沒動時，重新認一次滑鼠底下是什麼
function repickUnderMouse() {
  if (lastMouse.x < 0 || !scene3d.hover3D || scene3d.pointers.size) return;
  const c = scene3d.cam;
  const sig = `${c.yaw.toFixed(1)}|${c.pitch.toFixed(1)}|${c.dist.toFixed(1)}|${c.target[0].toFixed(1)}|${c.target[2].toFixed(1)}`;
  const now = performance.now();
  if (sig === lastMouse.camSig || now - lastMouse.t < 90) return;
  lastMouse.camSig = sig;
  lastMouse.t = now;
  scene3d.hover3D = scene3d.pickObjectAt(lastMouse.x, lastMouse.y, scene3d.hover3D);
  scene3d.hoverAnimating = true;
  scene3d._updateCursor();
}

function bindHover() {
  const find = (t) => t?.closest?.('[data-hov-type]') || null;
  const set = (el, source) => scene3d?.setExternalHover(el ? { type: el.dataset.hovType, key: el.dataset.hovKey, source } : null);
  on(document, 'pointerover', (e) => {
    if (e.pointerType === 'touch' || scene3d?.pointers.size) return;
    set(find(e.target), 'ui');
  });
  on(document, 'pointermove', (e) => {
    if (e.pointerType !== 'touch') { lastMouse.x = e.clientX; lastMouse.y = e.clientY; }
  });
  on(document, 'pointerdown', (e) => {
    if (e.pointerType === 'touch') { lastMouse.x = -1; scene3d?.clearHover(); }
  });
  on(document.documentElement, 'pointerleave', () => { lastMouse.x = -1; scene3d?.clearHover(); });
  on(document, 'focusin', (e) => { if (e.target.matches?.(':focus-visible')) set(find(e.target), 'focus'); });
  on(document, 'focusout', () => { if (scene3d?.externalHover?.source === 'focus') set(null); });
}

function rectsOverlap(a, b, gap = 6) {
  return a.left < b.right + gap && a.right + gap > b.left
    && a.top < b.bottom + gap && a.bottom + gap > b.top;
}

// 現在看著哪一群：開船＝那條航線的群、點進島＝那一群，其他時候＝離鏡頭焦點最近的（要明顯更近才換，免得邊界上閃）
let focusId = null;
function focusHarbour() {
  if (state.mode === 'voyage') return (focusId = scene3d.activeVoyage?.harbour || focusId);
  if (state.mode === 'isle' && state.isleHarbourId) return (focusId = state.isleHarbourId);
  const [tx, , tz] = scene3d.cam.target;
  let best = null, bd = 1e9, cur = 1e9;
  for (const i of ARCH.islands) {
    if (!i.isMain) continue;
    const d = Math.hypot(i.wx - tx, i.wz - tz);
    if (d < bd) { bd = d; best = i.harbourId; }
    if (i.harbourId === focusId) cur = d;
  }
  if (cur > bd * 1.18 + 1) focusId = best;
  return focusId;
}

// ── 每幀連續 LOD 標籤更新（遠=16 業務名、中=步驟名＋船、近=檔案清單＋船名；零重疊、零半透明疊字） ──
function update3DLabels() {
  if (!state.use3D || !scene3d || state.textView || !ARCH) return;
  const W = scene3d.width;
  const H = scene3d.height;
  const pad = 10;
  const camH = scene3d.eye[1];
  const camDist = scene3d.cam.dist;

  // 遠／中／近連續門檻
  const showSteps = camH <= 38 * SPREAD || state.mode !== 'explore' || !!(scene3d.searchMatchedIslands?.size);
  const showFilesClose = camH <= 14.5 && state.mode === 'explore';
  // 開船模式不顯示其他路人船名，讓視線聚焦在正在航行的船與步驟島
  const showShips = (state.mode !== 'voyage' && camH <= 26 * SPREAD) || !!(scene3d.searchMatchedShips?.size);
  const searchActive = !!state.query.trim();
  const matchIslands = scene3d.searchMatchedIslands;
  const matchShips = scene3d.searchMatchedShips;
  const labelGap = state.mobile ? 5 : 11;
  const focus = focusHarbour();

  const placed = []; if (WORLD) WORLD.domPlaced = placed;
  const hitsObstacle = (r) => {
    if (r.left < pad || r.right > W - pad || r.top < pad || r.bottom > H - pad) return true;
    for (let i = 0; i < cachedHudObstacles.length; i++) {
      if (rectsOverlap(r, cachedHudObstacles[i], 8)) return true;
    }
    for (let i = 0; i < placed.length; i++) {
      if (rectsOverlap(r, placed[i], labelGap)) return true;
    }
    return false;
  };

  // 先全部收起，再依優先序放置（確保不會遺留殘影或疊字）
  const hideNode = (node, lineKey) => {
    if (node === hotNode) return;
    if (node.style.opacity !== '0') {
      node.style.opacity = '0';
      node.style.pointerEvents = 'none';
    }
    if (lineKey) {
      const ln = domCache.leaderLines.get(lineKey);
      if (ln && ln.style.display !== 'none') ln.style.display = 'none';
    }
  };

  // 滑到的物件：名字沿用原位（沒顯示過就放物件上方），說明放在名字旁；被蓋到的別人先淡出
  repickUnderMouse();
  const hov = syncHoverNote();
  const hotRects = [];
  let hotNode = null;
  const hitsHot = (r) => hotRects.some((q) => rectsOverlap(r, q, 4));
  const hudClear = (r) => r.left >= pad && r.right <= W - pad && r.top >= pad && r.bottom <= H - pad
    && !cachedHudObstacles.some((o) => rectsOverlap(r, o, 6));
  if (hov) {
    const o = hov.type === 'ship' ? hov.ship : hov.island;
    const isShip = hov.type === 'ship';
    const p = isShip ? scene3d.project(o.x, 0.95, o.z)
      : scene3d.project(o.wx, o.peakY + (o.isMain ? 0.42 : (o.kind === 'end' ? 1.15 : 0.35)), o.wz);
    const node = hoverNote.own;
    const sailing = isShip && state.mode === 'voyage' && scene3d.activeShip === o;
    let shown = false;
    if (p && p.inView && node && !sailing) {
      const was = node.style.opacity === '1' && node._box;
      const m = labelMetrics.get(node) || { w: 120, h: 28 };
      const noFiles = !isShip && !o.isMain && (!was || node.classList.contains('is-files-hidden'));
      const w = noFiles ? (m.titleW || m.w) : m.w;
      const h = noFiles ? (m.titleH || m.h) : m.h;
      const spots = was ? [[node._box.dx, node._box.dy]] : [];
      spots.push([-w / 2, -h - 6], [18, -h / 2], [-w - 18, -h / 2], [-w / 2, 22]);
      for (const [dx, dy] of spots) {
        const x = p.x + dx, y = p.y + dy;
        const r = { left: x, top: y, right: x + w, bottom: y + h };
        if (!hudClear(r)) continue;
        if (noFiles) node.classList.add('is-files-hidden');
        node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        node.style.opacity = '1';
        node.style.pointerEvents = 'auto';
        node._box = { dx, dy };
        hotNode = node;
        hotRects.push(r);
        if (was) placed.push(r);
        const nw = hoverNote.w, nh = hoverNote.h, cx = x + w / 2;
        for (const [nx, ny] of [[cx - nw / 2, y - nh - 1], [x + w + 8, y + (h - nh) / 2], [x - nw - 8, y + (h - nh) / 2], [cx - nw / 2, y + h + 2]]) {
          const q = { left: nx, top: ny, right: nx + nw, bottom: ny + nh };
          if (!hudClear(q)) continue;
          hoverNote.el.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0)`;
          hoverNote.el.style.opacity = '1';
          hotRects.push(q);
          shown = true;
          break;
        }
        break;
      }
    }
    if (!shown) hoverNote.el.style.opacity = '0';
  }

  updateThingNote();
  if (state.mode === 'place' && !(searchActive && state.searchIsles)) {
    // 在別的海域：群島只當遠景，名字收起來
    for (const [k, n] of domCache.harbourNodes) hideNode(n, k);
    for (const [k, n] of domCache.stepNodes) hideNode(n, k);
    for (const n of domCache.shipNodes.values()) hideNode(n);
    for (const ln of domCache.leaderLines.values()) if (ln.style.display !== 'none') ln.style.display = 'none';
    return;
  }

  for (const j of WORLD?.judgeAt?.L || []) { // 走到這一步靠什麼決定：寫在島前面的水上，先佔位置
    const p = j.node && scene3d.project(j.p[0], .14, j.p[1]), w = j.w || 200, h = j.h || 48, r = p && { left: p.x + 18, top: p.y - 17, right: p.x + 18 + w, bottom: p.y - 17 + h };
    const on = p && p.inView && r.left > pad && r.right < W - pad && r.bottom < H - pad && !cachedHudObstacles.some((o) => rectsOverlap(r, o, 4)); if (j.node && j.on !== !!on) { j.on = !!on; clearTimeout(WORLD.judgeAt.tm); WORLD.judgeAt.tm = setTimeout(sideJudges, 400); } if (j.node) { j.node.style.opacity = on ? '1' : '0'; j.node.style.pointerEvents = on ? 'auto' : 'none'; if (on) { j.node.style.transform = `translate3d(${r.left.toFixed(1)}px, ${r.top.toFixed(1)}px, 0)`; placed.push(r); } }
  }
  const candidates = [];
  const curVoyageStop = state.mode === 'voyage' ? scene3d.activeVoyage?.legs?.[scene3d.activeLegIdx]?.stop : null;

  // A. 16 個業務主峰標籤（遠景必顯、中近景在視野內且不與步驟重疊時顯示）
  for (const isl of ARCH.islands) {
    if (!isl.isMain) continue;
    const node = domCache.harbourNodes.get(isl.harbourId);
    if (!node) continue;
    if (searchActive && matchIslands && !matchIslands.has(isl.key)) {
      hideNode(node, isl.key);
      continue;
    }
    const p = scene3d.project(isl.wx, isl.peakY + 0.42, isl.wz);
    const m = labelMetrics.get(node) || { w: 100, h: 42 };
    if (!p || !p.inView || p.x < -m.w || p.x > W + m.w || p.y < -m.h || p.y > H + m.h) {
      hideNode(node, isl.key);
      continue;
    }
    const isJJ = isl.harbourId === 'jj';
    const isSel = state.mode === 'isle' && state.isleHarbourId === isl.harbourId && !state.isleStopId;
    const pri = isSel ? 0 : (isJJ ? 1 : (camH > 32 * SPREAD ? 2 : 4));
    candidates.push({ type: 'harbour', key: isl.key, isl, node, m, p, pri, depth: p.depth });
  }

  // B. 步驟小島標籤（中景顯示步驟名、拉近直接顯示檔案清單！）
  for (const isl of ARCH.islands) {
    if (isl.isMain) continue;
    const node = domCache.stepNodes.get(isl.key);
    if (!node) continue;
    const isMatch = !!(searchActive && matchIslands && matchIslands.has(isl.key));
    const isCurStop = isl.key === curVoyageStop;
    const isSelIsle = state.mode === 'isle' && isl.key === `${state.isleHarbourId}/${state.isleStopId}`;

    // 只有正在看的那一群亮出步驟名，其他群只留群名
    if ((!showSteps || (isl.harbourId !== focus && !searchActive)) && !isMatch && !isCurStop && !isSelIsle) {
      hideNode(node);
      continue;
    }
    // 遠距中景時只投影離相機焦點合理的島；開船模式優先顯示同業務或鄰近島，避免遠處無關站名搶眼
    const distToTgt = Math.hypot(isl.wx - scene3d.cam.target[0], isl.wz - scene3d.cam.target[2]);
    const maxStepDist = state.mode === 'voyage' ? 14.5 * SPREAD : Math.max(24 * SPREAD, camDist * 0.95);
    if (!isMatch && !isCurStop && !isSelIsle && distToTgt > maxStepDist) {
      hideNode(node);
      continue;
    }
    if (state.mode === 'voyage' && !isMatch && !isCurStop && isl.harbourId !== scene3d.activeVoyage?.harbour && distToTgt > 9.5 * SPREAD) {
      hideNode(node);
      continue;
    }
    const p = scene3d.project(isl.wx, isl.peakY + (isl.kind === 'end' ? 1.15 : 0.35), isl.wz);
    const m = labelMetrics.get(node) || { w: 150, h: 60, titleW: 92, titleH: 28 };
    if (!p || !p.inView || p.x < 0 || p.x > W || p.y < 0 || p.y > H) {
      hideNode(node);
      continue;
    }
    // 近距離且有檔案才嘗試展開檔案清單（最多最靠近鏡頭的幾座島）
    const wantFiles = showFilesClose && isl.fileCount > 0 && distToTgt < 12.5 && p.depth < 24;
    const pri = isCurStop || isSelIsle ? 0 : (isMatch ? 1 : (wantFiles ? 2 : 3));
    candidates.push({ type: 'step', key: isl.key, isl, node, m, p, pri, depth: p.depth, wantFiles, isCurStop, isSelIsle });
  }

  // C. 船名標籤（近景或搜尋符合或正在航行之船）
  for (const ship of ARCH.ships) {
    const node = domCache.shipNodes.get(ship.name);
    if (!node) continue;
    const isMatch = !!(searchActive && matchShips && matchShips.has(ship.name));
    const isSailingShip = state.mode === 'voyage' && scene3d.activeShip === ship;
    if ((!showShips || (ship.voyage?.harbour !== focus && !searchActive)) && !isMatch && !isSailingShip) {
      hideNode(node);
      continue;
    }
    // 正在開的船本身上方 HUD 已經有案名，不需要再浮一個重複標籤擋船
    if (isSailingShip) {
      hideNode(node);
      continue;
    }
    const distToTgt = Math.hypot(ship.x - scene3d.cam.target[0], ship.z - scene3d.cam.target[2]);
    if (!isMatch && distToTgt > Math.max(14 * SPREAD, camDist * 0.65)) {
      hideNode(node);
      continue;
    }
    const p = scene3d.project(ship.x, 0.95, ship.z);
    const m = labelMetrics.get(node) || { w: 120, h: 26 };
    if (!p || !p.inView || p.x < 0 || p.x > W || p.y < 0 || p.y > H) {
      hideNode(node);
      continue;
    }
    const pri = isMatch ? 1 : (ship.litLevel > 0.8 ? 4 : 5);
    candidates.push({ type: 'ship', key: ship.name, ship, node, m, p, pri, depth: p.depth });
  }

  candidates.sort((a, b) => (a.pri - b.pri) || (a.depth - b.depth));

  const nudges = [
    [0, 0], [0, -20], [0, -40], [0, -60], [0, -82],
    [-34, -18], [34, -18], [-34, -44], [34, -44],
    [-64, -26], [64, -26], [0, 26], [-48, 22], [48, 22],
  ];

  for (const c of candidates) {
    if (c.node === hotNode) continue;
    if (c.type === 'harbour') {
      const w = c.m.w, h = c.m.h;
      const baseX = clamp(c.p.x - w * 0.5, pad, Math.max(pad, W - w - pad));
      const baseY = clamp(c.p.y - h - 4, pad, Math.max(pad, H - h - pad));
      let placedPos = null;
      for (const [dx, dy] of nudges) {
        const x = clamp(baseX + dx, pad, Math.max(pad, W - w - pad));
        const y = clamp(baseY + dy, pad, Math.max(pad, H - h - pad));
        const r = { left: x, top: y, right: x + w, bottom: y + h };
        if (!hitsObstacle(r)) {
          placedPos = { x, y, r };
          break;
        }
      }
      if (!placedPos || hitsHot(placedPos.r)) {
        hideNode(c.node, c.key);
        continue;
      }
      c.node.style.transform = `translate3d(${placedPos.x.toFixed(1)}px, ${placedPos.y.toFixed(1)}px, 0)`;
      c.node.style.opacity = '1';
      c.node.style.pointerEvents = 'auto';
      placed.push(placedPos.r);
      c.node._box = { dx: placedPos.x - c.p.x, dy: placedPos.y - c.p.y };

      const ln = domCache.leaderLines.get(c.key);
      if (ln) {
        const ax = placedPos.x + w * 0.5;
        const ay = placedPos.y + h + 1;
        const shift = Math.hypot(ax - c.p.x, ay - c.p.y);
        if (shift > 18) {
          ln.setAttribute('x1', ax.toFixed(1));
          ln.setAttribute('y1', ay.toFixed(1));
          ln.setAttribute('x2', c.p.x.toFixed(1));
          ln.setAttribute('y2', (c.p.y - 2).toFixed(1));
          ln.style.display = '';
        } else {
          ln.style.display = 'none';
        }
      }
    } else if (c.type === 'step') {
      let useFiles = c.wantFiles;
      const tryFit = (w, h) => {
        const bx = clamp(c.p.x - w * 0.5, pad, Math.max(pad, W - w - pad));
        const by = clamp(c.p.y - h - 6, pad, Math.max(pad, H - h - pad));
        const stepTries = [[0, 0], [0, -18], [26, 0], [-26, 0], [0, 26], [34, -22], [-34, -22]];
        for (const [dx, dy] of stepTries) {
          const x = clamp(bx + dx, pad, Math.max(pad, W - w - pad));
          const y = clamp(by + dy, pad, Math.max(pad, H - h - pad));
          const r = { left: x, top: y, right: x + w, bottom: y + h };
          if (!hitsObstacle(r)) return { x, y, r };
        }
        return null;
      };

      let pos = useFiles ? tryFit(c.m.w, c.m.h) : null;
      if (!pos) {
        useFiles = false;
        pos = tryFit(c.m.titleW, c.m.titleH);
      }
      if (!pos || hitsHot(pos.r)) {
        hideNode(c.node);
        continue;
      }
      const shouldHideFiles = !useFiles;
      if (c.node.classList.contains('is-files-hidden') !== shouldHideFiles) {
        c.node.classList.toggle('is-files-hidden', shouldHideFiles);
      }
      c.node.classList.toggle('is-lit', !!(c.isCurStop || c.isSelIsle));
      c.node.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
      c.node.style.opacity = '1';
      c.node.style.pointerEvents = 'auto';
      placed.push(pos.r);
      c.node._box = { dx: pos.x - c.p.x, dy: pos.y - c.p.y };
    } else if (c.type === 'ship') {
      const w = c.m.w, h = c.m.h;
      const bx = clamp(c.p.x - w * 0.5, pad, Math.max(pad, W - w - pad));
      const by = clamp(c.p.y - h - 4, pad, Math.max(pad, H - h - pad));
      let pos = null;
      for (const [dx, dy] of [[0, 0], [0, -18], [22, 6], [-22, 6], [0, 22]]) {
        const x = clamp(bx + dx, pad, Math.max(pad, W - w - pad));
        const y = clamp(by + dy, pad, Math.max(pad, H - h - pad));
        const r = { left: x, top: y, right: x + w, bottom: y + h };
        if (!hitsObstacle(r)) { pos = { x, y, r }; break; }
      }
      if (!pos || hitsHot(pos.r)) {
        hideNode(c.node);
        continue;
      }
      c.node.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
      c.node.style.opacity = '1';
      c.node.style.pointerEvents = 'auto';
      placed.push(pos.r);
      c.node._box = { dx: pos.x - c.p.x, dy: pos.y - c.p.y };
    }
  }
}

// ── 左側「最近在走的案件（前 6 艘）」與「全部案件」 ──
function renderRecentCasesDock() {
  const list = $('recent-cases-list');
  list.innerHTML = '';
  const active = [...(DATA.voyages || [])]
    .filter((v) => (v.legs || []).length > 0)
    .sort((a, b) => (b.to || '').localeCompare(a.to || ''))
    .slice(0, 6);

  $('btn-all-cases').textContent = `全部案件（${(DATA.voyages || []).length}）`;

  for (const v of active) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'case-row-btn';
    const dShort = v.to ? v.to.slice(5) : '';
    const stopName = v.at ? stopDisplayName(v.at) : '主峰岸邊';
    markHover(btn, 'ship', v.name);
    btn.innerHTML = `<span class="cr-name">${esc(v.name)}</span><span class="cr-sub">${esc(dShort)}・停在 ${esc(stopName)}</span>`;
    btn.addEventListener('click', () => {
      state.mobileCasesOpen = false;
      $('case-dock').classList.remove('is-mobile-open');
      navigateToCase(v.name, 0);
    });
    list.appendChild(btn);
  }
}

function renderAllCasesList(filterText = '') {
  const wrap = $('all-cases-list');
  wrap.innerHTML = '';
  const q = filterText.trim().toLowerCase();

  let shown = 0;
  for (const h of DATA.harbours) {
    const vList = (DATA.voyages || []).filter((v) => {
      if (v.harbour !== h.id) return false;
      if (!q) return true;
      return v.name.toLowerCase().includes(q) || h.name.toLowerCase().includes(q);
    });
    if (!vList.length) continue;

    vList.sort((a, b) => (b.to || '').localeCompare(a.to || '') || a.name.localeCompare(b.name, 'zh-Hant'));
    const grp = document.createElement('div');
    grp.className = 'ac-group';
    grp.innerHTML = `<h3 class="ac-group-title">${esc(h.name)}（${vList.length}）</h3>`;

    for (const v of vList) {
      shown++;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ac-item';
      const nLegs = (v.legs || []).length;
      const meta = nLegs > 0
        ? `${v.to || ''}・${nLegs} 段・停在 ${stopDisplayName(v.at)}`
        : '尚無航程・停在主峰岸邊';
      markHover(btn, 'ship', v.name);
      btn.innerHTML = `<span class="ac-name">${esc(v.name)}</span><span class="ac-meta">${esc(meta)}</span>`;
      btn.addEventListener('click', () => {
        setAllCasesOpen(false);
        navigateToCase(v.name, 0);
      });
      grp.appendChild(btn);
    }
    wrap.appendChild(grp);
  }

  if (!shown) {
    wrap.innerHTML = `<p class="search-empty">找不到符合的案件</p>`;
  }
}

function setAllCasesOpen(open) {
  state.allCasesOpen = !!open;
  $('all-cases-panel').hidden = !state.allCasesOpen;
  if (state.allCasesOpen) {
    $('case-dock').hidden = true;
    renderAllCasesList($('all-cases-filter').value);
    $('all-cases-filter').focus();
  } else {
    syncDockVisibility();
  }
  refreshCachedMetrics();
  scene3d?.renderNow();
}

function syncDockVisibility() {
  const showDock = state.mode === 'explore' && !state.allCasesOpen && !state.query.trim();
  $('case-dock').hidden = !showDock;
  $('btn-mobile-cases').hidden = !state.mobile || state.mode !== 'explore';
}

// ── 搜尋渲染 ──
function renderSearchResults() {
  const box = $('search-results');
  const clearBtn = $('search-clear');
  const q = state.query;
  clearBtn.hidden = !q.trim();

  if (!q.trim()) {
    box.hidden = true;
    box.innerHTML = '';
    if (scene3d) {
      scene3d.searchMatchedIslands = null;
      scene3d.searchMatchedShips = null;
      if (WORLD) WORLD.match = null;
      scene3d.markIslandStateDirty();
    }
    syncDockVisibility();
    refreshCachedMetrics();
    scene3d?.renderNow();
    return;
  }

  const trimmedQ = q.trim();
  if (trimmedQ.startsWith('>')) {
    const cmds = filterCommands(trimmedQ.slice(1));
    if (WORLD) WORLD.match = null;
    box.hidden = false;
    box.innerHTML = '';
    $('case-dock').hidden = true;
    if (!cmds.length) {
      box.innerHTML = `<div class="search-empty">沒有符合的指令</div>`;
    } else {
      for (const cmd of cmds) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'search-item';
        el.innerHTML = `<span class="s-tag is-cyan">令</span><span class="s-path">${esc(cmd.label)} ›</span><span class="s-title">${esc(cmd.hint)}</span>`;
        el.addEventListener('click', () => {
          clearSearch();
          const act = cmd.action;
          if (act.type === 'hash') {
            const h = act.hash.startsWith('#') ? act.hash : `#${act.hash}`;
            navigateSeaHash(h);
          } else if (act.type === 'ideas') {
            goPlace('ideas');
          } else if (act.type === 'repoList') {
            navigateSeaHash('#sea/tower/~repos');
          } else if (act.type === 'chat') {
            navigateSeaHash('#sea/tower/~talk');
          } else {
            goFind(trimmedQ);
          }
        });
        box.appendChild(el);
      }
    }
    refreshCachedMetrics();
    return;
  }

  const { items, matchedIslands, matchedShips, things } = runSearch(q);
  if (WORLD) WORLD.match = things.length ? new Set(things.map((t) => t.key)) : null;
  box.hidden = false;
  box.innerHTML = '';
  $('case-dock').hidden = true;

  if (!items.length) {
    box.innerHTML = `<div class="search-empty">海上找不到</div>`;
  } else {
    for (const item of items) {
      const isFile = item.type === 'file';
      const el = document.createElement(isFile ? 'a' : 'button');
      el.className = 'search-item';
      if (item.type === 'thing') { /* 直接飛過去 */ }
      else if (item.type === 'case') markHover(el, 'ship', item.caseName);
      else markHover(el, 'isle', item.stopId ? `${item.harbourId}/${item.stopId}` : item.harbourId);
      if (isFile) {
        wireFile(el, item.file);
      } else {
        el.type = 'button';
        el.addEventListener('click', () => {
          if (item.type === 'thing') { clearSearch(); goThing(item.thing); }
          else if (item.type === 'case') navigateToCase(item.caseName, 0);
          else navigateToIsle(item.harbourId, item.stopId || null);
        });
      }
      let tag = '';
      if (isFile) {
        tag = item.file.kind === '範本'
          ? '<span class="s-tag">範</span>'
          : item.file.kind === '工具'
            ? '<span class="s-tag is-cyan">具</span>'
            : '<span class="s-tag">檔</span>';
      } else if (item.type === 'case') {
        tag = '<span class="s-tag is-cyan">船</span>';
      } else if (item.type === 'thing') {
        tag = `<span class="s-tag is-cyan">${{ ideas: '想', days: '日', ahead: '待', trips: LIFE.taiwan ? '台' : '旅', people: '人', dims: '維', body: '身', money: '財', spend: '花', stars: '法', heart: '心', reefs: '礁', today: '候', cases: '案', uses: '判', reports: '報', year: '年', sun: '標', tower: '塔' }[item.thing.place] || '海'}</span>`;
      } else if (item.type === 'stop') {
        tag = '<span class="s-tag">島</span>';
      } else {
        tag = '<span class="s-tag">群</span>';
      }
      el.innerHTML = `${tag}<span class="s-path">${esc(item.path)} ›</span><span class="s-title">${esc(item.title)}</span>`;
      box.appendChild(el);
    }
  }

  { const el = document.createElement('button'); el.type = 'button'; el.className = 'search-item is-more'; el.textContent = `到整個知識庫找「${q.trim()}」 ›`; el.addEventListener('click', () => goFind(q.trim())); box.appendChild(el); }

  if (scene3d) {
    scene3d.searchMatchedIslands = matchedIslands;
    scene3d.searchMatchedShips = matchedShips;
    scene3d.markIslandStateDirty();
    scene3d.renderNow();

    clearTimeout(searchFrameTimer);
    const pts = [];
    for (const k of matchedIslands) {
      const isl = ARCH.islandByKey.get(k);
      if (isl) pts.push([isl.wx, isl.wz]);
    }
    for (const nm of matchedShips) {
      const s = ARCH.shipByName.get(nm);
      if (s) pts.push([s.x, s.z]);
    }
    if (state.mode === 'place' || !pts.length) {
      // 飛到找到最多的那片海；群島有結果而且比較多，就飛回群島
      // 名字、標題直接提到的算一件，只在內文提到的打折
      const needle = state.query.trim().toLowerCase();
      const weigh = (g) => g.reduce((n, t) => n + (t.full.toLowerCase().includes(needle) ? 1 : t.place === 'people' ? 0.08 : 0.25), 0);
      const by = {}; for (const t of things) (by[t.place] ||= []).push(t);
      const top = Object.values(by).sort((a, b) => weigh(b) - weigh(a))[0];
      if (top && (weigh(top) >= matchedShips.size + items.filter((i) => i.type === 'file' || i.type === 'stop').length || !pts.length)) {
        pts.length = 0; for (const t of top.slice(0, 24)) pts.push([t.x, t.z]);
        state.searchIsles = false; state.searchTop = top[0].place;
      } else state.searchIsles = true;
    }
    if (pts.length > 0 && (state.mode === 'explore' || state.mode === 'place')) {
      searchFrameTimer = setTimeout(() => {
        if (state.query.trim() && (state.mode === 'explore' || state.mode === 'place')) {
          if (state.mode === 'place' && state.place === 'heart' && things.some((t) => t.place === 'heart')) return; // 心得裡找得到就留在這片天
          const up = things.length && !state.searchIsles && ['stars', 'dims', 'heart'].includes(state.searchTop) ? state.searchTop : null;
          if (up) flyFar(placeCamera(up)); else scene3d.frameWorldPoints(pts);
        }
      }, 180);
    }
  }

  refreshCachedMetrics();
  update3DLabels();
}

// ── 開船浮出資訊（海面上直接浮出，不用面板、卡片） ──
function computeVoyageSummary(voyage) {
  const legs = voyage.legs || [];
  const firstD = legs[0]?.items?.[0]?.d || voyage.from;
  const lastItems = legs[legs.length - 1]?.items || [];
  const lastD = lastItems[lastItems.length - 1]?.d || voyage.to;
  let days = 1;
  if (firstD && lastD) {
    days = Math.max(1, Math.round((Date.parse(lastD) - Date.parse(firstD)) / 86400000) + 1);
  }

  const visitCounts = new Map();
  for (const lg of legs) {
    if (!lg.stop) continue;
    visitCounts.set(lg.stop, (visitCounts.get(lg.stop) || 0) + 1);
  }
  let topKey = null;
  let topCnt = 0;
  for (const [k, cnt] of visitCounts) {
    if (cnt > topCnt) { topCnt = cnt; topKey = k; }
  }

  const harbour = ARCH.harbourById.get(voyage.harbour);
  const unvisited = [];
  for (const s of harbour?.route?.stops || []) {
    const key = `${harbour.id}/${s.id}`;
    if (!visitCounts.has(key)) {
      unvisited.push({ harbourId: harbour.id, stopId: s.id, name: s.name });
    }
  }

  return {
    days,
    uniqueStops: visitCounts.size,
    totalLegs: legs.length,
    topName: topKey ? stopDisplayName(topKey) : null,
    topCnt,
    unvisited,
  };
}

function renderVoyageFloat(voyage, legIdx) {
  const box = $('voyage-float');
  box.hidden = false;
  box.innerHTML = '';

  const legs = voyage.legs || [];
  const hName = ARCH.harbourById.get(voyage.harbour)?.name || '';

  if (!legs.length) {
    box.innerHTML = `
      <div class="flt-head">
        <div>
          <div class="flt-date">${esc(hName)}・主峰岸邊</div>
          <h2 class="flt-title">${esc(voyage.name)}</h2>
        </div>
      </div>
      <p class="flt-stat">這件案子目前沒有分日航程紀錄，船停在「${esc(hName)}」主峰岸邊。</p>
      ${voyage.ref ? `<p class="flt-stat">另有 ${voyage.ref} 筆未排入航程的舊資料。</p>` : ''}
    `;
    return;
  }

  const leg = legs[legIdx];
  const dateText = formatLegDateRange(leg);
  const firstD = leg.items?.[0]?.d || '';
  const isScheduled = !!(firstD && firstD > ARCH.today);
  const isNull = !leg.stop || !ARCH.islandByKey.has(leg.stop);
  const isl = !isNull ? ARCH.islandByKey.get(leg.stop) : null;

  const head = document.createElement('div');
  head.className = 'flt-head';
  head.innerHTML = `
    <div>
      <div class="flt-date">${esc(dateText || '未註明日期')}${isScheduled ? '<span class="flt-badge">預定</span>' : ''}</div>
      <h2 class="flt-title">${esc(isNull ? '海上紀錄' : isl.name)}</h2>
    </div>
  `;
  box.appendChild(head);

  if (isNull) {
    const notice = document.createElement('p');
    notice.className = 'flt-sub';
    notice.textContent = '這件事還沒對到步驟';
    box.appendChild(notice);
  } else if (isl.harbourId !== voyage.harbour) {
    const cross = document.createElement('p');
    cross.className = 'flt-sub';
    cross.textContent = `跨至「${isl.harbourName}」辦理`;
    box.appendChild(cross);
  }

  // 當時做了什麼（最多 4 句，其餘「還有 N 件」可展開）
  const items = leg.items || [];
  if (items.length) {
    const sec = document.createElement('div');
    sec.className = 'flt-sec';
    sec.innerHTML = `<h3 class="flt-sec-title">當時做了什麼</h3>`;
    const ul = document.createElement('ul');
    ul.className = 'flt-list';
    const expanded = state.expandedItemsLeg === legIdx;
    const visible = expanded ? items : items.slice(0, 4);
    for (const it of visible) {
      const li = document.createElement('li');
      const shortD = it.d ? it.d.slice(5) : '';
      li.innerHTML = `${shortD ? `<span class="flt-item-date">${esc(shortD)}</span>` : ''}${esc(it.t)}`;
      ul.appendChild(li);
    }
    sec.appendChild(ul);

    if (items.length > 4) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'more-btn';
      more.textContent = expanded ? '收合部分紀錄' : `還有 ${items.length - 4} 件`;
      more.addEventListener('click', () => {
        state.expandedItemsLeg = expanded ? -1 : legIdx;
        renderVoyageFloat(voyage, legIdx);
        refreshCachedMetrics();
        scene3d?.renderNow();
      });
      sec.appendChild(more);
    }
    box.appendChild(sec);
  }

  // 這一站的檔案：本案的、範本、別案做過的分開，免得把別案檔案當成這件案子的
  const files = isl?.stop?.files || [];
  if (files.length) {
    const sec = document.createElement('div');
    sec.className = 'flt-sec';
    const norm = (t) => t.replace(/[\s段]/g, '');
    const ownCase = (f) => {
      const m = /（([^，）]+)/.exec(f.name);
      return f.kind === '做過的' && !!m && norm(voyage.name).includes(norm(m[1]));
    };
    const groups = [
      ['這件案子的檔案', files.filter(ownCase)],
      ['這一站用的範本、工具', files.filter((f) => f.kind !== '做過的')],
      ['別案做過的，可以參考', files.filter((f) => f.kind === '做過的' && !ownCase(f))],
    ];
    let left = 6;
    for (const [title, all] of groups) {
      const list = all.slice(0, left);
      if (!list.length) continue;
      left -= list.length;
      const h = document.createElement('h3');
      h.className = 'flt-sec-title';
      h.textContent = `${title}（${all.length}）`;
      sec.appendChild(h);
      const g = document.createElement('div');
      g.className = 'flt-files';
      for (const f of list) g.appendChild(createFileAnchor(f, { compact: false }));
      sec.appendChild(g);
    }
    const fw = document.createElement('div');
    fw.className = 'flt-files';
    if (files.length > 6) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'more-btn';
      more.textContent = `看這座島全部 ${files.length} 份檔案`;
      more.addEventListener('click', () => navigateToIsle(isl.harbourId, isl.stopId));
      fw.appendChild(more);
    }
    sec.appendChild(fw);
    box.appendChild(sec);
  }

  // 最後一站：航程總結（走了幾天、經過幾站、來回最多、同業務還沒到過的步驟島）
  if (legIdx === legs.length - 1) {
    const sum = computeVoyageSummary(voyage);
    const wrap = document.createElement('div');
    wrap.className = 'flt-summary';
    const topLine = sum.topName
      ? `<div class="flt-stat">來回最多：<strong>${esc(sum.topName)}</strong>（${sum.topCnt} 次）</div>`
      : '';
    const refLine = voyage.ref > 0
      ? `<div class="flt-stat">另有 ${voyage.ref} 筆未排入航程的舊資料</div>`
      : '';
    wrap.innerHTML = `
      <div class="flt-stat">這趟走了 <strong>${sum.days} 天</strong>・經過 <strong>${sum.uniqueStops} 站</strong>（共 ${sum.totalLegs} 段）</div>
      ${topLine}
      ${refLine}
    `;

    if (sum.unvisited.length) {
      const uTitle = document.createElement('div');
      uTitle.className = 'flt-stat';
      uTitle.innerHTML = `同業務<strong>還沒到過</strong>的步驟島（${sum.unvisited.length}）：`;
      wrap.appendChild(uTitle);

      const chips = document.createElement('div');
      chips.className = 'flt-chips';
      for (const u of sum.unvisited) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'flt-chip-btn';
        b.textContent = u.name;
        b.addEventListener('click', () => navigateToIsle(u.harbourId, u.stopId));
        chips.appendChild(b);
      }
      wrap.appendChild(chips);
    }
    box.appendChild(wrap);
  }
}

// ── 底部真實日期間隔時間尺（長案件 > 40 段按月分段可跳月） ──
function renderTimeline(voyage, legIdx) {
  const bar = $('timeline-bar');
  const track = $('timeline-track');
  const monthsBar = $('timeline-months');
  const legs = voyage?.legs || [];

  if (!legs.length) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  track.innerHTML = '';

  const datesMs = legs.map((lg) => {
    const d = lg.items?.[0]?.d;
    return d ? Date.parse(d) : NaN;
  });
  const validMs = datesMs.filter((x) => !Number.isNaN(x));
  const minMs = validMs.length ? Math.min(...validMs) : 0;
  const maxMs = validMs.length ? Math.max(...validMs) : 1;
  const spanMs = Math.max(86400000, maxMs - minMs);

  // 真實日期比例定位，再做最小間距微推避免同日重疊點不到
  const rawPos = legs.map((_, i) => {
    if (legs.length === 1) return 0.5;
    const ms = datesMs[i];
    if (Number.isNaN(ms) || maxMs === minMs) return i / (legs.length - 1);
    return (ms - minMs) / spanMs;
  });

  const minStep = legs.length > 40 ? 0.011 : 0.022;
  const pct = rawPos.map((v) => 0.03 + v * 0.94);
  for (let i = 1; i < pct.length; i++) {
    if (pct[i] < pct[i - 1] + minStep) pct[i] = pct[i - 1] + minStep;
  }
  if (pct[pct.length - 1] > 0.97) {
    const scale = 0.94 / Math.max(0.01, pct[pct.length - 1] - pct[0]);
    const p0 = pct[0];
    for (let i = 0; i < pct.length; i++) pct[i] = 0.03 + (pct[i] - p0) * scale;
  }

  const axis = document.createElement('div');
  axis.className = 'tl-axis';
  track.appendChild(axis);

  const prog = document.createElement('div');
  prog.className = 'tl-progress';
  const curPct = pct[legIdx] ?? 0.03;
  prog.style.width = `calc(${((curPct - 0.03) / 0.94 * 100).toFixed(2)}% * 0.96)`;
  track.appendChild(prog);

  for (let i = 0; i < legs.length; i++) {
    const lg = legs[i];
    const firstD = lg.items?.[0]?.d || '';
    const isSched = !!(firstD && firstD > ARCH.today);
    const isNull = !lg.stop || !ARCH.islandByKey.has(lg.stop);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tl-dot'
      + (i === legIdx ? ' is-current' : i < legIdx ? ' is-visited' : '')
      + (isNull ? ' is-null' : '')
      + (isSched ? ' is-sched' : '');
    btn.style.left = `${(pct[i] * 100).toFixed(2)}%`;
    const tip = `${firstD || ''} ${isNull ? '海上紀錄' : stopDisplayName(lg.stop)}${isSched ? '（預定）' : ''}`;
    btn.dataset.tip = tip;
    if (pct[i] < 0.12) btn.classList.add('tip-left');
    else if (pct[i] > 0.88) btn.classList.add('tip-right');
    btn.setAttribute('aria-label', tip);
    btn.addEventListener('click', () => {
      stopAutoSail();
      stepToLeg(i, { animate: Math.abs(i - state.legIdx) === 1 });
    });
    track.appendChild(btn);
  }

  if (voyage.from) {
    const lLbl = document.createElement('span');
    lLbl.className = 'tl-end-label is-left';
    lLbl.textContent = voyage.from;
    track.appendChild(lLbl);
  }
  if (voyage.to && voyage.to !== voyage.from) {
    const rLbl = document.createElement('span');
    rLbl.className = 'tl-end-label is-right';
    rLbl.textContent = voyage.to;
    track.appendChild(rLbl);
  }

  // 長案件（段數 > 40）：按月分段，可直接跳月！
  const hasMonths = legs.length > 40;
  $('voyage-float').classList.toggle('has-months', hasMonths);
  if (hasMonths) {
    monthsBar.hidden = false;
    monthsBar.innerHTML = '';
    const months = [];
    const seenM = new Set();
    for (let i = 0; i < legs.length; i++) {
      const d = legs[i].items?.[0]?.d || '';
      const ym = d ? d.slice(0, 7) : '';
      if (ym && !seenM.has(ym)) {
        seenM.add(ym);
        months.push({ ym, firstIdx: i });
      }
    }
    const curYm = (legs[legIdx]?.items?.[0]?.d || '').slice(0, 7);
    for (const m of months) {
      const mb = document.createElement('button');
      mb.type = 'button';
      mb.className = 'tl-month-btn' + (m.ym === curYm ? ' is-active' : '');
      mb.textContent = m.ym.replace('-', '/');
      mb.addEventListener('click', () => {
        stopAutoSail();
        stepToLeg(m.firstIdx, { animate: false });
      });
      monthsBar.appendChild(mb);
    }
  } else {
    monthsBar.hidden = true;
    monthsBar.innerHTML = '';
  }

  $('btn-prev-leg').disabled = legIdx <= 0;
  $('btn-next-leg').disabled = legIdx >= legs.length - 1;
}

// ── 點小島浮出資訊（沒選案件時） ──
function renderIsleFloat(harbourId, stopId) {
  const box = $('isle-float');
  const h = ARCH.harbourById.get(harbourId);
  if (!h) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'flt-head';

  if (!stopId) {
    // 主峰島資訊
    head.innerHTML = `
      <div>
        <div class="flt-date">${h.area === 'life' ? '生活群島' : '工作群島'}</div>
        <h2 class="flt-title">${esc(h.name)}</h2>
      </div>
    `;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'flt-close';
    closeBtn.textContent = '關閉';
    closeBtn.addEventListener('click', () => leaveToExplore({ isBack: true }));
    head.appendChild(closeBtn);
    box.appendChild(head);

    const ways = waysOf(LIFE, h.id);
    if (ways.length) {
      const sec = document.createElement('div'); sec.className = 'flt-sec'; sec.innerHTML = `<h3 class="flt-sec-title">整篇做法（${ways.length}）</h3>`;
      for (const w of ways) sec.appendChild(wayNode(w)); box.appendChild(sec);
    }

    const own = (LIFE.uses || []).filter((u) => useHome(u).split('/')[0] === h.id);
    if (own.length) {
      const sec = document.createElement('div'); sec.className = 'flt-sec'; sec.innerHTML = `<h3 class="flt-sec-title">靠什麼決定（${own.length}）</h3>`;
      for (const u of own) { const n = judgeNode({ u, home: true }); n.lastChild.textContent = `${stopName(useHome(u))}・${useSummary(u)}`; sec.appendChild(n); }
      box.insertBefore(sec, head.nextSibling);
    }

    const stops = h.route?.stops || [];
    if (stops.length) {
      const sec = document.createElement('div');
      sec.className = 'flt-sec';
      sec.innerHTML = `<h3 class="flt-sec-title">步驟小島（${stops.length}）</h3>`;
      const chips = document.createElement('div');
      chips.className = 'flt-chips';
      for (const s of stops) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'flt-chip-btn';
        b.textContent = s.name;
        b.addEventListener('click', () => navigateToIsle(h.id, s.id));
        chips.appendChild(b);
      }
      sec.appendChild(chips);
      box.appendChild(sec);
    }

    const shelfFiles = h.shelf || [];
    if (shelfFiles.length) {
      const sec = document.createElement('div');
      sec.className = 'flt-sec';
      sec.innerHTML = `<h3 class="flt-sec-title">還沒歸到步驟的範本（${shelfFiles.length}）</h3>`;
      const fw = document.createElement('div');
      fw.className = 'flt-files';
      for (const f of shelfFiles) fw.appendChild(createFileAnchor(f, { compact: false }));
      sec.appendChild(fw);
      box.appendChild(sec);
    }

    const vList = (DATA.voyages || []).filter((v) => v.harbour === h.id);
    if (vList.length) {
      const sec = document.createElement('div');
      sec.className = 'flt-sec';
      sec.innerHTML = `<h3 class="flt-sec-title">所屬案件（${vList.length}）</h3>`;
      const chips = document.createElement('div');
      chips.className = 'flt-chips';
      for (const v of vList.slice(0, 14)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'flt-chip-btn';
        b.textContent = v.name;
        b.addEventListener('click', () => navigateToCase(v.name, 0));
        chips.appendChild(b);
      }
      sec.appendChild(chips);
      box.appendChild(sec);
    }
    return;
  }

  // 步驟小島資訊：怎麼做／依據／注意／檔案／哪些案件來過（點案名直接上船停在該段！）
  const key = `${harbourId}/${stopId}`;
  const isl = ARCH.islandByKey.get(key);
  const stop = isl?.stop;
  if (!stop) { box.hidden = true; return; }

  const kindLabel = stop.kind === 'end' ? '結案燈塔' : '步驟島';
  head.innerHTML = `
    <div>
      <div class="flt-date">${esc(h.name)}・${kindLabel}</div>
      <h2 class="flt-title">${esc(stop.name)}</h2>
    </div>
  `;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'flt-close';
  closeBtn.textContent = '關閉';
  closeBtn.addEventListener('click', () => leaveToExplore({ isBack: true }));
  head.appendChild(closeBtn);
  box.appendChild(head);

  const addSection = (title, items) => {
    if (!items || !items.length) return;
    const sec = document.createElement('div');
    sec.className = 'flt-sec';
    sec.innerHTML = `<h3 class="flt-sec-title">${esc(title)}</h3>`;
    const ul = document.createElement('ul');
    ul.className = 'flt-list';
    for (const it of items) {
      const li = document.createElement('li');
      li.innerHTML = typeof it === 'string' ? esc(it) : formatRuleHTML(it.t, it.from);
      ul.appendChild(li);
    }
    sec.appendChild(ul);
    box.appendChild(sec);
  };

  const judges = judgesAt(LIFE.uses, key);
  if (judges.length) { // 全部寫在這裡；電腦上水面真的寫得出來的那幾條，由 sideJudges 從這裡收起來
    const sec = document.createElement('div'); sec.className = 'flt-sec flt-judges'; sec.innerHTML = '<h3 class="flt-sec-title">走到這一步，靠什麼決定</h3>';
    for (const j of judges) { const n = judgeNode(j); n.dataset.use = j.u.id; sec.appendChild(n); } box.appendChild(sec);
  }
  const said = waysAt(LIFE, harbourId, stop); if (!said.step && stop.heads?.length) addSection('怎麼做', stop.heads);
  for (const k of WAY_ORDER) if (said[k]) box.appendChild(waySection(k, said[k]));

  const wish = (LIFE.ideas || []).filter((i) => ideaKind(i) === 'todo' && i.tie?.to.some((x) => x.stop === key));
  if (wish.length) {
    const sec = document.createElement('div'); sec.className = 'flt-sec'; sec.innerHTML = `<h3 class="flt-sec-title">這一步還沒實現的想法（${wish.length}）</h3>`;
    for (const i of wish) { const d = document.createElement('div'), b = document.createElement('button'), p = document.createElement('div'); d.className = 'judge-lbl'; b.type = 'button'; b.textContent = i.t; p.className = 'step-sub'; p.textContent = i.tie.to.find((x) => x.stop === key).why; b.addEventListener('click', () => { const t = WORLD?.byKey.get(`ideas/${i.id}`); if (t) goThing(t); }); d.append(b, p); sec.appendChild(d); }
    box.appendChild(sec);
  }

  const files = stop.files || [];
  if (files.length) {
    const tpls = files.filter((f) => f.kind === '範本');
    const tools = files.filter((f) => f.kind === '工具');
    const done = files.filter((f) => f.kind !== '範本' && f.kind !== '工具');
    for (const [label, group] of [['這一步的範本', tpls], ['工具', tools], ['做過的', done]]) {
      if (!group.length) continue;
      const sec = document.createElement('div');
      sec.className = 'flt-sec';
      sec.innerHTML = `<h3 class="flt-sec-title">${esc(label)}（${group.length}）</h3>`;
      const fw = document.createElement('div');
      fw.className = 'flt-files';
      for (const f of group) fw.appendChild(createFileAnchor(f, { compact: false }));
      sec.appendChild(fw);
      box.appendChild(sec);
    }
  }

  // 哪些案件來過（點案名直接上船並停在該段！）
  const visitors = ARCH.stopVisitors.get(key) || [];
  const staticCases = stop.cases || [];
  const mergedNames = new Set(visitors.map((v) => v.name));
  const extraCases = [];
  for (const c of staticCases) {
    const nm = c.name || c.case;
    if (nm && !mergedNames.has(nm)) {
      mergedNames.add(nm);
      const hasShip = ARCH.shipByName.has(nm);
      extraCases.push({ name: nm, date: c.date, hasShip });
    }
  }

  if (visitors.length || extraCases.length) {
    const sec = document.createElement('div');
    sec.className = 'flt-sec';
    sec.innerHTML = `<h3 class="flt-sec-title">來過的案件（${visitors.length + extraCases.length}）</h3>`;
    const chips = document.createElement('div');
    chips.className = 'flt-chips';
    for (const vis of visitors) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flt-chip-btn';
      b.textContent = vis.count > 1 ? `${vis.name}（${vis.count} 次）` : vis.name;
      b.addEventListener('click', () => navigateToCase(vis.name, vis.legIdx));
      chips.appendChild(b);
    }
    for (const ec of extraCases) {
      if (ec.hasShip) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'flt-chip-btn';
        b.textContent = ec.name;
        b.addEventListener('click', () => navigateToCase(ec.name, 0));
        chips.appendChild(b);
      } else {
        const sp = document.createElement('span');
        sp.className = 'flt-stat';
        sp.textContent = ec.name;
        chips.appendChild(sp);
      }
    }
    sec.appendChild(chips);
    box.appendChild(sec);
  }
}

/** 步驟的名字；跟判斷的來處不同業務時，說出是哪個業務 */
function stopName(k, home = '', full = false) { const i = ARCH.islandByKey.get(k), h = ARCH.islandByKey.get(home); if (!i) return ''; const o = i.harbourName.split('、')[0]; return !h || h.harbourId === i.harbourId ? i.name : full ? `${o}・${i.name}` : o; }
/** 島前的水面最多排幾條判斷 */
const JUDGE_SEA = 3;
/** 一條判斷：名字與它在這一步的份量，點了就打開那道海流 */
function judgeNode({ u, n, nx, home, from }) {
  const d = document.createElement('div'), b = document.createElement('button'), s = document.createElement('div'); d.className = 'judge-lbl'; b.type = 'button'; b.textContent = state.mobile ? u.s || u.t : u.t; s.className = 'step-sub';
  s.textContent = home ? useSummary(u) : `從「${ARCH.islandByKey.get(from)?.name || '別的步驟'}」流過來・${n ? `在這裡用了 ${n} 次` : `接下來會用到${nx > 1 ? ` ${nx} 處` : ''}`}`;
  b.addEventListener('click', () => goThing(WORLD.find(`uses/${u.id}`))); d.append(b, s); return d;
}
/** 一份整篇做法：點了就看它走過哪幾座島 */
function wayNode(w) {
  const d = document.createElement('div'), b = document.createElement('button'), s = document.createElement('div'); d.className = 'judge-lbl way-lbl'; b.type = 'button'; b.textContent = w.t; s.className = 'step-sub'; s.textContent = waySummary(w, ARCH);
  b.addEventListener('click', () => { const t = WORLD?.byKey.get(`stars/${w.id}`); if (t) goThing(t); }); d.append(b, s); return d;
}
/** 步驟島上的做法句：每一種先列幾句，其餘按了再展開；每一句都寫出自哪一份，點了看整篇 */
const WAY_FEW = 4;
function waySection(k, L) {
  const sec = document.createElement('div'), ul = document.createElement('ul'); sec.className = 'flt-sec'; sec.innerHTML = `<h3 class="flt-sec-title">${WAY_KIND[k]}（${L.length}）</h3>`; ul.className = 'flt-list'; sec.appendChild(ul);
  const add = (x) => { const li = document.createElement('li'); li.innerHTML = formatRuleHTML(x.t, ''); const t = x.star && WORLD?.byKey.get(`stars/${x.star}`); if (x.from) { const f = document.createElement(t ? 'button' : 'span'); f.className = 'flt-from'; f.textContent = t ? `${x.from} ›` : x.from; if (t) { f.type = 'button'; f.addEventListener('click', () => goThing(t)); } li.appendChild(f); } ul.appendChild(li); };
  L.slice(0, WAY_FEW).forEach(add);
  if (L.length > WAY_FEW) { const b = document.createElement('button'); b.type = 'button'; b.className = 'flt-chip-btn'; b.textContent = `還有 ${L.length - WAY_FEW} 句`; b.addEventListener('click', () => { b.remove(); L.slice(WAY_FEW).forEach(add); refreshCachedMetrics(); }); sec.appendChild(b); }
  return sec;
}
/** 水面上看得到的，旁邊就不重複；被擠出畫面的留在旁邊，一條都不會漏 */
function sideJudges() {
  const sec = document.querySelector('#isle-float .flt-judges'), at = WORLD?.judgeAt; if (!sec || !at) return; const sea = new Set(at.L.filter((j) => j.on).map((j) => j.u.id)), all = [...sec.querySelectorAll('.judge-lbl')];
  for (const n of all) n.hidden = sea.has(n.dataset.use); const left = all.filter((n) => !n.hidden).length; sec.hidden = !left; sec.querySelector('h3').textContent = left < all.length ? `還靠這 ${left} 條判斷` : '走到這一步，靠什麼決定';
}
/** 停在一座步驟島：把它靠的判斷排在島前面的水上 */
function layJudges() {
  for (const n of document.querySelectorAll('#world > .judge-lbl')) n.remove(); if (!WORLD) return; WORLD.judgeAt = null;
  const key = `${state.isleHarbourId}/${state.isleStopId}`, isl = state.mode === 'isle' && state.isleStopId && ARCH.islandByKey.get(key), L = isl ? judgesAt(LIFE.uses, key).slice(0, JUDGE_SEA) : []; if (!L.length) return;
  const y = scene3d.cam.yaw * Math.PI / 180, R = [Math.cos(y), -Math.sin(y)], B = [Math.sin(y), Math.cos(y)], side = state.mobile ? -1.2 : -1.7;
  L.forEach((j, i) => { const v = isl.coastR + (state.mobile ? .7 : 1.15) + i * (state.mobile ? .5 : 1.05), u = side + i * .22; j.p = [isl.wx + R[0] * u + B[0] * v, isl.wz + R[1] * u + B[1] * v]; if (state.mobile) return; j.node = judgeNode(j); j.node.classList.add('map-label'); j.node.style.opacity = '0'; $('world').appendChild(j.node); j.w = j.node.offsetWidth; j.h = j.node.offsetHeight; j.node.addEventListener('mouseenter', () => { if (WORLD.judgeAt) WORLD.judgeAt.hot = j.u; }); j.node.addEventListener('mouseleave', () => { if (WORLD.judgeAt) WORLD.judgeAt.hot = null; }); });
  WORLD.judgeAt = { key, L, hot: null };
}

// ── 自動航行 ──
function stopAutoSail() {
  state.autoSailing = false;
  clearTimeout(autoTimer);
  autoTimer = 0;
  const btn = $('btn-auto-sail');
  if (btn) {
    btn.textContent = '自動航行';
    btn.classList.remove('is-playing');
  }
}

function scheduleNextAutoLeg() {
  clearTimeout(autoTimer);
  if (!state.autoSailing || state.mode !== 'voyage') return;
  const ship = ARCH.shipByName.get(state.caseName);
  const legs = ship?.voyage?.legs || [];
  if (state.legIdx >= legs.length - 1) {
    stopAutoSail();
    return;
  }
  const isLong = legs.length > 40;
  const pauseMs = reducedMotion ? 700 : (isLong ? 950 : 2100);
  const sailMs = (isLong ? 520 : 1050) * SPREAD;
  autoTimer = setTimeout(() => {
    if (!state.autoSailing || state.mode !== 'voyage') return;
    stepToLeg(state.legIdx + 1, {
      animate: true,
      durationMs: sailMs,
      onArrive: () => {
        if (state.autoSailing) scheduleNextAutoLeg();
      },
    });
  }, pauseMs);
}

function toggleAutoSail() {
  if (state.mode !== 'voyage') return;
  if (state.autoSailing) {
    stopAutoSail();
    return;
  }
  const ship = ARCH.shipByName.get(state.caseName);
  const legs = ship?.voyage?.legs || [];
  if (legs.length <= 1) return;
  state.autoSailing = true;
  const btn = $('btn-auto-sail');
  btn.textContent = '暫停航行';
  btn.classList.add('is-playing');
  if (state.legIdx >= legs.length - 1) {
    stepToLeg(0, { animate: false });
  }
  scheduleNextAutoLeg();
}

// ── 切站與狀態切換 ──
function stepToLeg(nextIdx, opts = {}) {
  const ship = ARCH?.shipByName.get(state.caseName);
  if (!ship) return;
  const voyage = ship.voyage;
  const legs = voyage.legs || [];
  const clamped = legs.length ? clamp(nextIdx, 0, legs.length - 1) : 0;
  state.legIdx = clamped;
  state.expandedItemsLeg = -1;

  const newHash = `#case/${encodeURIComponent(voyage.name)}/${clamped}`;
  if (window.location.hash !== newHash) {
    history.replaceState(history.state || { depth: 1, parentHash: ISLES }, '', newHash);
  }

  const route = getVoyageRoute(voyage);
  const legDate = legs[clamped]?.items?.[0]?.d || '';
  $('voyage-meta').textContent = legs.length
    ? `第 ${clamped + 1} / ${legs.length} 段${legDate ? `・${legDate}` : ''}`
    : '尚無分日航程';

  renderVoyageFloat(voyage, clamped);
  renderTimeline(voyage, clamped);

  if (scene3d) {
    scene3d.setActiveVoyage(voyage, route, clamped, {
      animate: !!opts.animate,
      durationMs: opts.durationMs,
      immediate: !!opts.immediate,
      onArrive: opts.onArrive,
    });
  }
  refreshCachedMetrics();
  update3DLabels();
}

function applyMode({ immediate = false, preserveCamera = false } = {}) {
  state.mobile = window.innerWidth <= 768;
  if (state.mode === 'place' && (state.place === 'uses' || state.place === 'stars') && !state.thing && !state.textView) { state.mode = 'explore'; state.place = null; if (!state._pendingTimeHash) history.replaceState(history.state, '', ISLES); } // 判斷沒有自己的總覽，都在業務的島上

  $('hud-explore').hidden = state.mode === 'voyage';
  $('hud-voyage').hidden = state.mode !== 'voyage';
  $('voyage-float').hidden = state.mode !== 'voyage';
  $('timeline-bar').hidden = state.mode !== 'voyage';
  $('isle-float').hidden = state.mode !== 'isle';
  $('all-cases-panel').hidden = !state.allCasesOpen || state.mode !== 'explore';
  if (state.mode !== 'place') WORLD?.flow.close();
  if (state.mode !== 'place') { state.place = null; state.thing = null; state.view = null; state.timePeriod = null; renderThingNote(); if (scene3d) scene3d.scrimRect = null; }
  if (state.mode !== 'place' || state.place !== state._wakeAt) { state.wakeFilter = 'all'; state._wakeAt = state.place; }
  if (state.thing?.wk === 'way') state.goalCode = state.thing.code;
  state.goalCode ||= LIFE.way?.[0]?.code || null;
  if (WORLD) { WORLD.wakeFilter = state.wakeFilter; WORLD.goalCode = state.goalCode; }
  if (state.mode !== 'place' || state.place !== 'heart') state.mindFilter = 'all';
  if (state.mode !== 'place' || state.place !== 'ideas') state.ideaFilter = 'all';
  if (scene3d) { scene3d.placeCam = null; if (WORLD) { WORLD.place = state.place; WORLD.sel = null; WORLD.dimmed = false; WORLD.mindFilter = state.mindFilter; WORLD.ideaFilter = state.ideaFilter; } }
  syncPlaces();
  syncTimeBars();
  if (state.textView) renderTextView(); // 文字版開著時換地方，內容跟著換

  const hint = $('cam-hint');
  if (hint) {
    hint.textContent = state.mode === 'voyage'
      ? '滾輪換站・Ctrl+滾輪遠近・拖曳旋轉'
      : '拖曳旋轉・右鍵平移・滾輪遠近';
  }

  if (state.mode === 'place') {
    stopAutoSail();
    $('case-dock').hidden = true;
    $('btn-mobile-cases').hidden = true;
    enterPlace(immediate, preserveCamera);
  } else if (state.mode === 'voyage') {
    $('case-dock').hidden = true;
    $('btn-mobile-cases').hidden = true;
    const ship = ARCH.shipByName.get(state.caseName);
    if (!ship) {
      state.mode = 'explore';
      applyMode({ immediate });
      return;
    }
    const voyage = ship.voyage;
    const legs = voyage.legs || [];
    state.legIdx = legs.length ? clamp(state.legIdx, 0, legs.length - 1) : 0;
    $('voyage-title').textContent = voyage.name;
    $('btn-auto-sail').hidden = legs.length <= 1;
    const legDate = legs[state.legIdx]?.items?.[0]?.d || '';
    $('voyage-meta').textContent = legs.length
      ? `第 ${state.legIdx + 1} / ${legs.length} 段${legDate ? `・${legDate}` : ''}`
      : '尚無分日航程';

    if (scene3d) {
      scene3d.selectedIsleKey = null;
      const route = getVoyageRoute(voyage);
      scene3d.setActiveVoyage(voyage, route, state.legIdx, { immediate });
    }
    renderVoyageFloat(voyage, state.legIdx);
    renderTimeline(voyage, state.legIdx);
  } else if (state.mode === 'isle') {
    stopAutoSail();
    $('case-dock').hidden = true;
    $('btn-mobile-cases').hidden = true;
    const key = state.isleStopId ? `${state.isleHarbourId}/${state.isleStopId}` : state.isleHarbourId;
    if (scene3d) {
      scene3d.setActiveVoyage(null, null, 0);
      scene3d.selectedIsleKey = key;
      scene3d.markIslandStateDirty();
      scene3d.focusIsland(key, { immediate });
    }
    renderIsleFloat(state.isleHarbourId, state.isleStopId);
  } else {
    stopAutoSail();
    if (scene3d) {
      scene3d.setActiveVoyage(null, null, 0);
      scene3d.selectedIsleKey = null;
      scene3d.markIslandStateDirty();
      if (state._flyHome) {
        state._flyHome = false;
        scene3d.defaultCam = scene3d.getDefaultCamera();
        flyFar(scene3d.defaultCam);
      } else if (!preserveCamera && immediate) {
        scene3d.defaultCam = scene3d.getDefaultCamera();
        scene3d.setCamera(scene3d.defaultCam);
      } else {
        scene3d.renderNow();
      }
    }
    syncDockVisibility();
  }

  layJudges();
  refreshCachedMetrics();
  update3DLabels();
  syncCameraUI();
}

/** 網址指定了哪一站：資料分批補齊時每次都重新對到那一站，直到使用者自己換站為止 */
function keepRouteStop(parsed) {
  state._routeStop = parsed.routeStop || null;
  state._userSteppedStop = !!parsed.explicitStop;
  if (parsed.goalCode) state.goalCode = parsed.goalCode;
  if (parsed.missing) queueMicrotask(() => { const id = parsed.missing.split('/')[2]?.split('?')[0]; if (id) goFind(decodeURIComponent(id)); });
}

/** 當天日報裡真的寫到這件任務的「做完的事」站；沒有就回 undefined（不借別件、別天頂替） */
function doneStopOf(periodThing, t) {
  const title = String(t.full || '').trim();
  return periodThing.stops?.find((s) => (s.raw.id === (t.raw?.stopId || 'done') || s.raw.chapter === '做完的事')
    && (s.raw.say || []).some((line) => line.includes(title)));
}

function clearPhraseState() {
  state._pendingDoneKey = null;
  state._pendingTodayPhrase = null;
  state._phraseFocus = null;
  state._phraseMiss = null;
}

function applyParsedPhraseState(parsed) {
  clearPhraseState();
  if (parsed.phraseFocus) {
    state._phraseFocus = parsed.phraseFocus;
  } else if (parsed.phraseMiss) {
    state._phraseMiss = parsed.phraseMiss;
  } else if (parsed.pendingPhrase && parsed.thing?.isPeriod) {
    state._pendingTodayPhrase = {
      level: parsed.thing.periodLevel,
      periodId: parsed.thing.periodId,
      phrase: parsed.pendingPhrase,
      explicitStopId: parsed.pendingAnchor || null,
    };
  }
}

function buildPhraseDayHash(pThing, stopThing, phrase, matched) {
  const base = `#time/${pThing.periodLevel}/${encodeURIComponent(pThing.periodId)}`;
  const q = phrase ? `?ph=${encodeURIComponent(phrase)}` : '';
  if (!matched || !stopThing) return `${base}${q}`;
  const stopSeg = stopThing.raw?.id ? encodeURIComponent(stopThing.raw.id) : String(stopThing.stopIdx ?? 0);
  return `${base}/${stopSeg}${q}`;
}

function applyPhraseMatchToPeriod(pThing, phrase, explicitStopId, { updateHashMode = 'replace' } = {}) {
  const rawStops = (pThing.stops || []).map((s) => s.raw);
  const res = matchTodayPhraseToStops(phrase, rawStops, explicitStopId);
  state._pendingTodayPhrase = null;
  state._pendingTimeAnchor = null;
  let nextHash;
  if (res.matched && pThing.stops?.[res.stopIndex]) {
    const stopThing = pThing.stops[res.stopIndex];
    state.timeLevel = pThing.periodLevel;
    state.timePeriod = pThing;
    state.timeStopIdx = res.stopIndex;
    state.thing = stopThing;
    state._userSteppedStop = true;
    state._routeStop = stopThing.raw?.id || String(res.stopIndex);
    state._phraseFocus = {
      periodId: pThing.periodId,
      stopId: stopThing.raw?.id || null,
      phrase,
      matchedSentence: res.matchedSentence,
      sayIndex: res.sayIndex,
      multiItem: res.multiItem,
    };
    state._phraseMiss = null;
    nextHash = buildPhraseDayHash(pThing, stopThing, phrase, true);
  } else {
    const overview = pThing.stops?.[0] || pThing;
    state.timeLevel = pThing.periodLevel;
    state.timePeriod = pThing.stops?.length ? pThing : null;
    state.timeStopIdx = 0;
    state.thing = overview;
    state._userSteppedStop = false;
    state._routeStop = null;
    state._phraseFocus = null;
    state._phraseMiss = { periodId: pThing.periodId, phrase };
    nextHash = buildPhraseDayHash(pThing, null, phrase, false);
  }
  if (updateHashMode === 'push') {
    pushHash(nextHash);
  } else if (updateHashMode === 'replace' && window.location.hash !== nextHash) {
    history.replaceState(history.state, '', nextHash);
    routing = true; try { env.onRoute(nextHash); } finally { routing = false; }
  }
  return res;
}

function resolveStopIndex(stops, rawStop) {
  if (!Array.isArray(stops) || !stops.length || rawStop === undefined || rawStop === null || rawStop === '') return 0;
  const s = String(rawStop).trim();
  const low = s.toLowerCase();
  const byId = stops.findIndex((st) => String(st.raw?.id || '').toLowerCase() === low);
  if (byId >= 0) return byId;
  const byAlias = stops.findIndex((st) => st.raw?.aliases?.includes(low));
  if (byAlias >= 0) return byAlias;
  if (/^\d+$/.test(s)) return clamp(parseInt(s, 10), 0, stops.length - 1);
  const byCh = stops.findIndex((st) => String(st.raw?.chapter || '').toLowerCase() === low);
  if (byCh >= 0) return byCh;
  const byTitle = stops.findIndex((st) => String(st.raw?.title || st.full || '').toLowerCase().includes(low));
  return byTitle >= 0 ? byTitle : 0;
}

// ── Hash 路由（支援 #case/<案名編碼>/<段序>、#isle/<業務id>/<站id>、#time/<層級>/<期別>/<站> 與舊時間軸別名） ──
/** 網址最後的 ~走法／讀到哪：#sea/cases/某案/~walk/e3 */
const VIEW_TAIL = /\/~([a-z]+)(?:\/([^/?]*))?$/;
function parseHash(rawInput) {
  const full = rawInput !== undefined ? rawInput : window.location.hash, m = VIEW_TAIL.exec(full); if (!m) return parseSeaHash(rawInput);
  const r = parseSeaHash(full.slice(0, m.index)); if (r.place === 'tower' && !r.thing) r.thing = WORLD?.tower?.M.self || null; if (r.canonicalTime) r.canonicalTime += m[0]; if (r.pendingTimeHash) r.pendingTimeHash += m[0];
  r.view = m[1]; try { r.at = m[2] ? decodeURIComponent(m[2]) : null; } catch (_) { r.at = null; }
  if (r.place === 'days' && r.view === 'years') { if (isMonthDay(r.at || '')) { r.thing = yearsThing(r.at); r.timePeriod = null; if (r.timeLevel !== 'day') { r.timeLevel = 'day'; r.canonicalTime = yearsHash(r.at); } } else { r.view = r.at = null; r.canonicalTime = '#time/day'; } }
  return r;
}
function parseSeaHash(rawInput) {
  const inputStr = rawInput !== undefined ? rawInput : window.location.hash;
  const canonicalTime = canonicalSeaTimeHash(inputStr);
  const canonicalPlace = canonicalTime ? null : canonicalSeaPlaceHash(inputStr);
  const canonical = canonicalTime ?? canonicalPlace;
  if (canonicalPlace === ISLES) return { ...parseSeaHash(ISLES), canonicalTime: ISLES };
  const raw = (canonical ?? inputStr).replace(/^#/, '').trim();
  if (!raw) return { mode: 'place', place: 'today', thing: null, canonicalTime: canonical ? '#' : undefined };
  const qIdx = raw.indexOf('?');
  const rawPath = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
  const rawQuery = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
  let routePhrase = '';
  if (rawQuery) {
    try { routePhrase = (new URLSearchParams(rawQuery).get('ph') || '').trim(); } catch (_) {}
  }
  const parts = rawPath.split('/');
  if (parts[0] === 'time' && LIFE.periods) {
    const lv = LEVEL_BY_ID[parts[1]] ? parts[1] : 'day';
    let pKey = parts[2] || '';
    try { pKey = decodeURIComponent(pKey); } catch (_) {}
    let stopRef = parts[3] !== undefined ? parts.slice(3).join('/') : '';
    try { stopRef = decodeURIComponent(stopRef); } catch (_) {}
    if (!pKey) return { mode: 'place', place: 'days', timeLevel: lv, timePeriod: null, timeStopIdx: 0, thing: null, canonicalTime: canonical };
    const pThing = THINGS.find((t) => t.isPeriod && t.periodLevel === lv && t.periodId === pKey) || null;
    if (!pThing) {
      if (state._listsReady) {
        return { mode: 'place', place: 'days', timeLevel: lv, timePeriod: null, timeStopIdx: 0, thing: null, canonicalTime: `#time/${lv}`, invalidPeriodLevel: lv };
      }
      return { mode: 'place', place: 'days', timeLevel: lv, timePeriod: null, timeStopIdx: 0, thing: null, canonicalTime: canonical, pendingTimeHash: canonical };
    }
    if (pThing.stops?.length) {
      if (routePhrase) {
        const res = matchTodayPhraseToStops(routePhrase, pThing.stops.map((s) => s.raw), stopRef || null);
        if (res.matched && pThing.stops[res.stopIndex]) {
          const st = pThing.stops[res.stopIndex];
          return {
            mode: 'place', place: 'days', timeLevel: lv, timePeriod: pThing, timeStopIdx: res.stopIndex, thing: st,
            canonicalTime: canonical, explicitStop: true, routeStop: stopRef || st.raw?.id || String(res.stopIndex),
            phraseFocus: { periodId: pThing.periodId, stopId: st.raw?.id || null, phrase: routePhrase, matchedSentence: res.matchedSentence, sayIndex: res.sayIndex, multiItem: res.multiItem },
          };
        }
        return {
          mode: 'place', place: 'days', timeLevel: lv, timePeriod: pThing, timeStopIdx: 0, thing: pThing.stops[0],
          canonicalTime: canonical, explicitStop: false, routeStop: null,
          phraseMiss: { periodId: pThing.periodId, phrase: routePhrase },
        };
      }
      const idx = resolveStopIndex(pThing.stops, stopRef);
      return { mode: 'place', place: 'days', timeLevel: lv, timePeriod: pThing, timeStopIdx: idx, thing: pThing.stops[idx], canonicalTime: canonical, explicitStop: !!stopRef, routeStop: stopRef || null };
    }
    return { mode: 'place', place: 'days', timeLevel: lv, timePeriod: null, timeStopIdx: 0, thing: pThing, canonicalTime: canonical, pendingAnchor: stopRef || null, pendingPhrase: routePhrase || null, explicitStop: !!stopRef && !routePhrase, routeStop: stopRef || null };
  }
  const late = parts[0] === 'sea' && LATE_PLACES.has(parts[1]), here = `#${raw}`;
  // 一件事：在哪趟船上就到那趟船的那一件；沒有上船的看是哪一天；都不是就用找的
  if (parts[0] === 'sea' && parts[1] === 'event') {
    let id = parts.slice(2).join('/'); try { id = decodeURIComponent(id); } catch (_) {}
    if (!state._thingsReady) return { mode: 'place', place: 'today', thing: null, pendingTimeHash: here };
    const c = LIFE.cases?.find((q) => q.ev.some((e) => e.id === id)), who = c ? null : LIFE.people.find((q) => q.meet?.some((m) => m.id === id || m.id.endsWith(`.${id}`))), d = /\d{4}-\d{2}-\d{2}/.exec(id)?.[0];
    const to = c ? `#sea/cases/${encodeURIComponent(c.id)}/~walk/${encodeURIComponent(id)}` : who ? `#sea/people/${encodeURIComponent(who.id)}/~walk` : d ? `#time/day/${d}` : `#sea/find/${encodeURIComponent(id)}`, r = parseHash(to); r.canonicalTime ||= to; return r;
  }
  if (parts[0] === 'sea' && parts[1] === 'tower' && !LIFE.tower) return { mode: 'place', place: 'today', thing: null, pendingTimeHash: here };
  if (parts[0] === 'sea' && (!Object.hasOwn(PLACES, parts[1] || '') || !hasPlace(parts[1]))) {
    return { mode: 'place', place: 'today', thing: null, pendingTimeHash: parts[1] === 'ahead' ? inputStr : late && !state._thingsReady ? here : null, missing: late && state._thingsReady ? here : null };
  }
  if (parts[0] === 'sea') {
    let id = parts.slice(2).join('/'); try { id = decodeURIComponent(id); } catch (_) {}
    if (parts[1] === 'ideas' && (id === 'open' || id === 'shelf' || id === 'every')) return { mode: 'place', place: 'ideas', thing: null, ideaFilter: 'all', canonicalTime: '#sea/ideas' };
    if (parts[1] === 'ideas' && IDEA_FILTER_IDS.has(id)) {
      return { mode: 'place', place: 'ideas', thing: null, ideaFilter: id, canonicalTime: canonical };
    }
    if (parts[1] === 'heart' && id === 'new') return { mode: 'place', place: 'heart', thing: null, mindFilter: 'all', canonicalTime: '#sea/heart' }; // 舊的「最近的」就是現在的預設
    if (parts[1] === 'heart' && HEART_FILTER_IDS.has(id)) {
      return { mode: 'place', place: 'heart', thing: null, mindFilter: id, canonicalTime: canonical };
    }
    if (parts[1] === 'trips' && LIFE.taiwan && TAIWAN_FILTERS.some((f) => f.id === id)) {
      return { mode: 'place', place: 'trips', thing: null, twFilter: id, canonicalTime: canonical };
    }
    if (parts[1] === 'trips' && id.startsWith('trip-')) {
      const tripId = id.slice('trip-'.length);
      const firstStop = THINGS.find((t) => (t.twStop || t.photo) && t.trip?.id === tripId) || null;
      return {
        mode: 'place',
        place: 'trips',
        thing: firstStop,
        canonicalTime: firstStop ? `#sea/trips/${encodeURIComponent(firstStop.id)}` : '#sea/trips',
      };
    }
    if (parts[1] === 'find' && id) return { mode: 'place', place: 'find', thing: findThing(id), canonicalTime: canonical };
    if (parts[1] === 'sun' && id && LIFE.way?.some((g) => g.code === id)) return { mode: 'place', place: 'sun', thing: null, goalCode: id, canonicalTime: canonical };
    let thing = THINGS.find((t) => !t.sign && t.key === `${parts[1]}/${id}`) || null;
    if (!thing && late && WORLD) { const q = WORLD.find(`${parts[1]}/${id}`); thing = q?.sign ? null : q; THINGS = WORLD.things; }
    if (!thing && parts[1] === 'stars' && parts[3] && state._thingsReady) { const to = `#sea/stars/${parts[2]}`; return { ...parseSeaHash(to), canonicalTime: to }; } // 以前指到某一句的網址：到那份做法
    // 海上沒有這一件（還沒寫成頁的題目、只提過一次的人）：開它原本的完整頁，不要停在空的地方
    if (!thing && late && id) return { mode: 'place', place: parts[1], thing: null, canonicalTime: canonical, pendingTimeHash: state._thingsReady ? null : here, missing: state._thingsReady ? here : null };
    // 明日報告先到、任務還沒到：記著要去的那一件，資料到了再接上
    const wait = parts[1] === 'ahead' && id && !thing && !LIFE.plan ? inputStr : null;
    return { mode: 'place', place: parts[1], thing, canonicalTime: canonical, pendingTimeHash: wait };
  }
  if (parts[0] === 'case' && parts[1]) {
    let name = parts[1];
    try { name = decodeURIComponent(parts[1]); } catch (_) {}
    const legNum = parts[2] !== undefined ? parseInt(parts[2], 10) : 0;
    if (ARCH?.shipByName.has(name)) {
      return { mode: 'voyage', caseName: name, legIdx: Number.isFinite(legNum) ? Math.max(0, legNum) : 0 };
    }
    // 容錯：若案名略含斜線（極罕見），把中間合併重試
    if (parts.length > 3) {
      const joined = parts.slice(1, -1).join('/');
      let dec = joined;
      try { dec = decodeURIComponent(joined); } catch (_) {}
      const ln = parseInt(parts[parts.length - 1], 10);
      if (ARCH?.shipByName.has(dec)) {
        return { mode: 'voyage', caseName: dec, legIdx: Number.isFinite(ln) ? Math.max(0, ln) : 0 };
      }
    }
  } else if (parts[0] === 'isle' && parts[1]) {
    const hId = parts[1];
    const sId = parts[2] || null;
    if (ARCH?.harbourById.has(hId)) {
      const validS = sId && ARCH.islandByKey.has(`${hId}/${sId}`) ? sId : null;
      return { mode: 'isle', isleHarbourId: hId, isleStopId: validS, canonicalTime: canonical };
    }
  }
  return { mode: 'explore' };
}

/** 這幾處的內容晚一點才到 */
const LATE_PLACES = new Set(['uses', 'cases', 'reports', 'year', 'stars', 'people', 'sun']);
/** 記著還在等資料的網址。網址正規化是同步做完的，所以等這一輪跑完再記下當時停在哪 */
function waitForHash(target) {
  state._pendingTimeHash = target; state._pendingAt = null;
  if (target) queueMicrotask(() => { state._pendingAt = window.location.hash; });
}

function pushHash(newHash) {
  const curHash = window.location.hash || '#';
  if (curHash === newHash) return;
  const curDepth = history.state?.depth || 0;
  history.pushState({ depth: curDepth + 1, parentHash: curHash }, '', newHash);
  routing = true; try { env.onRoute(newHash); } finally { routing = false; } // 告訴外殼網址變了；自己不必再跳一次
}

function navigateToCase(caseName, legIdx = 0, { immediate = false } = {}) {
  if (!ARCH?.shipByName.has(caseName)) return;
  stopAutoSail(); clearPhraseState();
  state.allCasesOpen = false;
  state.expandedItemsLeg = -1;
  state.mode = 'voyage';
  state.caseName = caseName;
  state.legIdx = legIdx;
  state.isleHarbourId = null;
  state.isleStopId = null;
  pushHash(`#case/${encodeURIComponent(caseName)}/${legIdx}`);
  applyMode({ immediate });
}

function navigateToIsle(harbourId, stopId = null, { immediate = false } = {}) {
  if (!ARCH?.harbourById.has(harbourId)) return;
  stopAutoSail(); clearPhraseState();
  state.allCasesOpen = false;
  state.mode = 'isle';
  state.caseName = null;
  state.isleHarbourId = harbourId;
  state.isleStopId = stopId;
  pushHash(stopId ? `#isle/${harbourId}/${stopId}` : `#isle/${harbourId}`);
  applyMode({ immediate });
}

function leaveToExplore({ isBack = false } = {}) {
  stopAutoSail();
  if (isBack && window.location.hash && window.location.hash !== ISLES) {
    const hs = history.state;
    if (hs && hs.depth > 0 && hs.parentHash === ISLES) {
      // Esc 後用 history.back() 退回，確保之後再按上一頁絕不會回到剛關掉的站！
      state._preserveCamOnNextPop = true;
      history.back();
      return;
    }
    history.replaceState({ depth: 0, parentHash: null }, '', ISLES);
  }
  state.mode = 'explore';
  state.caseName = null;
  state.isleHarbourId = null;
  state.isleStopId = null;
  applyMode({ immediate: false, preserveCamera: true });
}

function syncCameraUI() {
  if (!scene3d) return;
  const resetBtn = $('btn-reset-cam');
  if (resetBtn) resetBtn.hidden = !scene3d.isRotatedFromDefault();
}

// ── 文字版檢視（?nogl 與「用文字看」：站在台灣／珊瑚園／水庫／人時列同區完整內容，其餘列群島大綱＋案件航程） ──
function renderPlaceTextView(tv, place) {
  const mkHead = (title, meta) => {
    const head = document.createElement('div');
    head.className = 'tv-head';
    head.innerHTML = `<h1>${esc(title)}・文字版</h1><span>${esc(meta)}</span>`;
    tv.appendChild(head);
  };
  if (place === 'trips' && LIFE.taiwan) {
    const tw = LIFE.taiwan;
    mkHead('台灣', `${tw.places.length} 個地點・${tw.works.length} 部作品・${tw.wishes.length} 個想看／想玩・${(LIFE.trips || []).length} 趟遊記`);
    const gone = tw.places.filter((p) => !p.want);
    const wants = tw.places.filter((p) => p.want);
    const addPlaces = (heading, list) => {
      if (!list.length) return;
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">${esc(heading)}（${list.length}）</h2>`;
      for (const p of list) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const meta = [p.county, p.kind === 'food' ? '吃的' : '景點', !p.want && p.visits ? `去過 ${p.visits} 次` : '', p.lastDate || '', p.rating ? '★'.repeat(Math.round(p.rating)) : ''].filter(Boolean).join('・');
        const mapHref = p.mapUrl || `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
        row.innerHTML = `<div class="tv-stop-name">${esc(p.name)}<span class="tv-case-meta">${esc(meta)}</span> <a class="file-link" href="${esc(mapHref)}" target="_blank" rel="noopener noreferrer">地圖 ↗</a></div>${p.why ? `<div class="flt-stat">「${esc(p.why)}」</div>` : ''}${p.mustTry?.length ? `<div class="flt-stat">必點：${esc(p.mustTry.join('、'))}</div>` : ''}`;
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    };
    addPlaces('吃過與去過', gone);
    addPlaces('想吃與想去', wants);
    if ((tw.abroad || []).length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">離島與海外（${tw.abroad.length}）</h2>`;
      for (const ab of tw.abroad) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.innerHTML = `<div class="tv-stop-name">${esc(ab.name)}</div>${ab.places?.length ? `<div class="flt-stat">${esc(ab.places.join('、'))}</div>` : ''}`;
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (tw.works.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">看過與玩過的作品（${tw.works.length}）</h2>`;
      for (const w of tw.works) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const meta = [WORK_KIND_ZH[w.kind] || w.kind, w.date || '', w.stars ? '★'.repeat(Math.round(w.stars)) : ''].filter(Boolean).join('・');
        row.innerHTML = `<div class="tv-stop-name">${esc(w.title)}<span class="tv-case-meta">${esc(meta)}</span></div>${w.quote ? `<div class="flt-stat">「${esc(w.quote)}」</div>` : ''}`;
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (tw.wishes.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">想看與想玩（${tw.wishes.length}）</h2>`;
      for (const w of tw.wishes) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const meta = [WORK_KIND_ZH[w.kind] || w.kind, w.releaseDate ? `預計 ${w.releaseDate}` : ''].filter(Boolean).join('・');
        row.innerHTML = `<div class="tv-stop-name">${esc(w.title)}<span class="tv-case-meta">${esc(meta)}</span></div>${w.note ? `<div class="flt-stat">${esc(w.note)}</div>` : ''}`;
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if ((LIFE.trips || []).length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">遊記（${LIFE.trips.length}）</h2>`;
      for (const tr of LIFE.trips) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.innerHTML = `<div class="tv-stop-name">${esc(tr.name)}<span class="tv-case-meta">${esc(tr.start)} ～ ${esc(tr.end)}・${tr.stops.length} 張相片</span></div>`;
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    return true;
  }
  if (place === 'body' && LIFE.body) {
    const b = LIFE.body;
    const wk = b.week;
    const range = wk?.weekStart && wk?.weekEnd ? `${wk.weekStart} ～ ${wk.weekEnd}` : '';
    mkHead('珊瑚園', [range, typeof b.cardio7 === 'number' ? `上週有氧 ${b.cardio7} 分鐘` : '', wk?.trainingDays !== undefined ? `上週練了 ${wk.trainingDays} 天` : ''].filter(Boolean).join('・'));
    if (wk) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      const stats = [wk.score !== undefined ? `週積分 ${wk.score}` : '', wk.trainingDays !== undefined ? `訓練 ${wk.trainingDays} 天` : '', wk.sets !== undefined ? `${wk.sets} 組` : '', wk.steps ? `日均 ${wk.steps.toLocaleString()} 步` : ''].filter(Boolean).join('・');
      sec.innerHTML = `<h2 class="tv-harbour-name">上週週報${range ? `（${esc(range)}）` : ''}</h2>${stats ? `<p class="flt-stat">${esc(stats)}</p>` : ''}${(wk.note || []).map((x) => `<p class="flt-stat">${esc(x)}</p>`).join('')}`;
      tv.appendChild(sec);
    }
    const sec = document.createElement('section');
    sec.className = 'tv-harbour';
    sec.innerHTML = `<h2 class="tv-harbour-name">八個部位</h2>`;
    for (const p of b.parts) {
      const row = document.createElement('div');
      row.className = 'tv-stop';
      const meta = typeof p.days === 'number'
        ? `${p.days === 0 ? '今天剛練' : `${p.days} 天前練過`}${p.sessions28 ? `・近四週 ${p.sessions28} 次` : ''}`
        : (p.note || '');
      row.innerHTML = `<div class="tv-stop-name">${esc(p.name)}<span class="tv-case-meta">${esc(meta)}</span></div>${(p.moves || []).map((m) => `<div class="flt-stat">${esc(m.date)} ${esc(m.text)}</div>`).join('')}`;
      sec.appendChild(row);
    }
    tv.appendChild(sec);
    return true;
  }
  if (place === 'money' && LIFE.money) {
    const m = LIFE.money;
    const pct = Math.round(clamp(m.level, 0, 1) * 100);
    const known = (m.series || []).filter((x) => typeof x?.[1] === 'number');
    const hi = known.length ? known.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
    const lo = known.length ? known.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
    const paceLabel = m.pace === 'slow' || m.pace === '慢' ? '配速偏慢' : m.pace === 'fast' || m.pace === '偏快' ? '配速偏快' : m.pace === 'steady' || m.pace === '剛好' ? '配速剛好' : '';
    mkHead('山間水庫', [`水位 ${pct}%`, paceLabel].filter(Boolean).join('・'));
    const sec = document.createElement('section');
    sec.className = 'tv-harbour';
    sec.innerHTML = `<h2 class="tv-harbour-name">財務自由走勢（不顯示金額）</h2><p class="flt-stat">目前水位：${pct}%${paceLabel ? `・${esc(paceLabel)}` : ''}</p>${hi && lo ? `<p class="flt-stat">近 90 天最高 ${Math.round(hi[1])}（${esc(hi[0])}），最低 ${Math.round(lo[1])}（${esc(lo[0])}）</p>` : ''}`;
    tv.appendChild(sec);
    return true;
  }
  if (place === 'people' && (LIFE.people || []).length) {
    const bondMap = new Map((LIFE.bonds || []).map((b) => [b.id, b]));
    mkHead('人', peopleSummary(LIFE.bonds));
    const sec = document.createElement('section');
    sec.className = 'tv-harbour';
    sec.innerHTML = `<h2 class="tv-harbour-name">往來的人（${LIFE.people.length}）</h2>`;
    for (const p of LIFE.people) {
      const b = bondMap.get(p.id);
      const meta = b
        ? (b.usual > 0 ? `平常約 ${b.usual} 天見一次，這次 ${b.days} 天` : `距離上次聯絡 ${b.days} 天`)
        : `最近一次 ${p.last}・共 ${p.n} 件事`;
      const row = document.createElement('div');
      row.className = 'tv-stop';
      row.innerHTML = `<div class="tv-stop-name">${esc(p.t)}<span class="tv-case-meta">${esc(meta)}</span></div>${b?.recent ? `<div class="flt-stat">${esc(b.recent)}</div>` : ''}`;
      sec.appendChild(row);
    }
    tv.appendChild(sec);
    return true;
  }
  const jumpBtn = (label, key, meta = '') => {
    const th = WORLD?.byKey.get(key) || THINGS.find((x) => x.key === key);
    if (!th) {
      const div = document.createElement('div');
      div.className = 'tv-stop-name';
      div.innerHTML = `${esc(label)}${meta ? `<span class="tv-case-meta">${esc(meta)}</span>` : ''}`;
      return div;
    }
    if (!state.use3D) { // 沒有立體海面：名字就是名字，內容已經在下面
      const d = document.createElement('div'); d.className = 'tv-stop-name'; d.dataset.key = key; d.innerHTML = `${esc(label)}${meta ? `<span class="tv-case-meta">${esc(meta)}</span>` : ''}`; return d;
    }
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.key = key;
    b.className = 'tv-stop-name';
    b.innerHTML = `${esc(label)}${meta ? `<span class="tv-case-meta">${esc(meta)}</span>` : ''}`;
    b.addEventListener('click', () => { setTextView(false); goThing(th); });
    return b;
  };
  if (place === 'heart' && LIFE.heart) {
    const H = LIFE.heart;
    mkHead('心得', `${H.faces.length} 面人生觀・${H.rules.length} 條判準・${H.insights.length} 則心得`);
    if (H.insights.length) { // 最新的先講：多新、接著以前哪一則
      const sec = document.createElement('section'); sec.className = 'tv-harbour'; sec.innerHTML = '<h2 class="tv-harbour-name">最新的</h2>';
      for (const ins of [...H.insights].sort((x, y) => y.d.localeCompare(x.d) || (y.tm || '').localeCompare(x.tm || '')).slice(0, 5)) {
        const row = document.createElement('div'); row.className = 'tv-stop'; row.appendChild(jumpBtn(ins.t, `heart/${ins.id}`, `${agoText(ins.d, LIFE.now)}・${ins.d}`));
        for (const x of tiesOf(ins)) { const o = H.insights.find((q) => q.id === x.id); if (!o) continue; const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = `${x.k}${x.how ? `：${x.how}` : ''}（接著 ${o.d}「${o.t}」）`; row.appendChild(p); }
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (H.faces.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">人生觀（${H.faces.length}）</h2>`;
      for (const f of H.faces) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(f.name, `heart/${f.id}`, f.sub || ''));
        const body = document.createElement('div');
        body.innerHTML = `<div class="flt-stat">${esc(f.claim)}</div>`
          + (f.tension?.text ? `<div class="flt-stat">還拿不準的：${esc(f.tension.text)}</div>` : '')
          + (f.rounds?.length > 1 ? `<div class="flt-stat">改過 ${f.rounds.length - 1} 次：${f.rounds.map((o) => `${esc(o.date)} ${esc(o.text)}`).join(' → ')}</div>` : '')
          + (f.proposal?.text ? `<div class="flt-stat">有新的說法：${esc(f.proposal.text)}${f.proposal.why ? `（${esc(f.proposal.why)}）` : ''}${{ yes: '・已收下', no: '・先不要' }[mindJudged('proposal', f.proposal.id, f.proposal.v || null)] || ''}</div>` : '');
        row.appendChild(body);
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (H.rules.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">判準（${H.rules.length}）</h2>`;
      for (const r of H.rules) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(r.name, `heart/${r.id}`, r.text));
        const body = document.createElement('div');
        body.innerHTML = (r.use ? `<div class="flt-stat">什麼時候用：${esc(r.use)}</div>` : '')
          + (r.bridge ? `<div class="flt-stat">在哪裡成立：${esc(r.bridge)}</div>` : '')
          + (r.tension ? `<div class="flt-stat">什麼時候會失靈：${esc(r.tension)}</div>` : '')
          + (r.rounds?.length > 1 ? `<div class="flt-stat">改過 ${r.rounds.length - 1} 次：${r.rounds.map((o) => `${esc(o.date)} ${esc(o.text)}`).join(' → ')}</div>` : '');
        row.appendChild(body);
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (H.insights.length) {
      const ruleName = new Map(H.rules.map((r) => [r.id, r.name]));
      const groups = new Map();
      for (const r of H.rules) groups.set(r.id, []);
      groups.set('', []);
      for (const ins of H.insights) {
        const k = ins.rule && groups.has(ins.rule) ? ins.rule : '';
        groups.get(k).push(ins);
      }
      for (const [rid, list] of groups) {
        if (!list.length) continue;
        const sec = document.createElement('section');
        sec.className = 'tv-harbour';
        const gTitle = rid ? `心得・${ruleName.get(rid) || rid}` : '心得・還沒歸類';
        sec.innerHTML = `<h2 class="tv-harbour-name">${esc(gTitle)}（${list.length}）</h2>`;
        for (const ins of [...list].sort((a, b) => String(b.d || '').localeCompare(String(a.d || '')))) {
          const row = document.createElement('div');
          row.className = 'tv-stop';
          row.appendChild(jumpBtn(ins.t, `heart/${ins.id}`, `${ins.d}・${agoText(ins.d, LIFE.now)}`));
          if (ins.w && ins.w !== ins.t) {
            const p = document.createElement('div');
            p.className = 'flt-stat';
            p.textContent = ins.w;
            row.appendChild(p);
          }
          for (const x of tiesOf(ins)) { const o = H.insights.find((q) => q.id === x.id); if (!o) continue; const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = `${x.k}${x.how ? `：${x.how}` : ''}（接著 ${o.d}「${o.t}」）`; row.appendChild(p); }
          sec.appendChild(row);
        }
        tv.appendChild(sec);
      }
    }
    if (H.bridges?.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">連得起來（${H.bridges.length}）</h2>`;
      for (const b of H.bridges) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(b.title || b.id, `heart/${b.id}`, b.since || ''));
        if (b.text) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = b.text; row.appendChild(p); }
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (H.pulls?.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">互相拉扯（${H.pulls.length}）</h2>`;
      for (const pl of H.pulls) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(pl.title || pl.text, `heart/${pl.id}`, pl.since || ''));
        if (pl.text && pl.title) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = pl.text; row.appendChild(p); }
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    return true;
  }
  if (place === 'ideas' && ((LIFE.ideas || []).length || (LIFE.maybes || []).length || (LIFE.returns || []).length || (LIFE.moves || []).length)) {
    const ideas = LIFE.ideas || [];
    const maybes = LIFE.maybes || [];
    const returns = LIFE.returns || [];
    const moves = LIFE.moves || [];
    mkHead('想法', [
      `${ideas.length} 個想法`,
      maybes.length ? `${maybes.length} 個可能的想法` : '',
      returns.length ? `${returns.length} 條反覆回來` : '',
      moves.length ? `${moves.length} 種思考方式` : '',
    ].filter(Boolean).join('・'));
    if (ideas.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">全部想法（${ideas.length}）</h2>`;
      const stateZh = { land: '做成了', open: '還沒定案', drop: '放下了' };
      for (const it of [...ideas].sort((a, b) => String(b.d || '').localeCompare(String(a.d || '')))) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const stLabel = it.stage || stateZh[it.b] || '';
        const meta = [it.d, LIFE.src?.[it.o], stLabel, typeof it.score === 'number' ? `優先分 ${Math.round(it.score * 10) / 10}` : ''].filter(Boolean).join('・');
        row.appendChild(jumpBtn(it.t, `ideas/${it.id}`, meta));
        const desc = it.why || it.w;
        if (ideaPending(it)) row.appendChild(ideaSayRow(it, state.ideaSaid, ideaTalk));
        if (desc) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = desc; row.appendChild(p); }
        if (it.learned) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = `做完學到什麼：${it.learned}`; row.appendChild(p); }
        for (const x of tieLines(it)) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = x; row.appendChild(p); }
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (maybes.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">可能的想法（${maybes.length}）</h2>`;
      for (const m of maybes) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const meta = [m.since, mindJudged('maybe', m.id, m.accepted ? 'yes' : null) ? '已收下' : '', m.again ? `又想起來 ${m.again.at}` : ''].filter(Boolean).join('・');
        row.appendChild(jumpBtn(m.title, `ideas/${m.id}`, meta));
        const body = document.createElement('div');
        body.innerHTML = (m.idea ? `<div class="flt-stat">${esc(m.idea)}</div>` : '')
          + (m.why ? `<div class="flt-stat">為什麼會想到：${esc(m.why)}</div>` : '')
          + (m.kb?.name ? `<div class="flt-stat">知識庫：${esc(m.kb.name)}${[m.kb.quote, m.kb.excerpt].filter(Boolean).map((x) => `—${esc(x)}`).join('')}</div>` : '')
          + (m.step ? `<div class="flt-stat">最小的一步：${esc(m.step)}</div>` : '')
          + (m.risk ? `<div class="flt-stat">風險：${esc(m.risk)}</div>` : '');
        row.appendChild(body);
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (returns.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">反覆回來（${returns.length}）</h2>`;
      const ideaById = new Map(ideas.map((x) => [x.id, x]));
      returns.forEach((ret, idx) => {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(ret.name, `ideas/back-${idx}`, `${(ret.chain || []).length} 次`));
        const chainTitles = (ret.chain || []).map((id) => ideaById.get(id)?.t).filter(Boolean).join(' → ');
        const body = document.createElement('div');
        body.innerHTML = (ret.note ? `<div class="flt-stat">${esc(ret.note)}</div>` : '')
          + (chainTitles ? `<div class="flt-stat">${esc(chainTitles)}</div>` : '');
        row.appendChild(body);
        sec.appendChild(row);
      });
      tv.appendChild(sec);
    }
    if (moves.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">怎麼想的（${moves.length}）</h2>`;
      moves.forEach((mv, idx) => {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(mv.k, `ideas/how-${idx}`, mv.d || ''));
        for (const g of mv.pages || []) {
          for (const x of g.claims ? g.claims.map((c) => `${c.text}（${g.t}；依據：${c.ev}）`) : g.say) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = x; row.appendChild(p); }
        }
        for (const q of mv.q || []) {
          const p = document.createElement('div');
          p.className = 'flt-stat';
          p.textContent = `${q.date ? `${q.date} ` : ''}「${q.text}」`;
          row.appendChild(p);
        }
        sec.appendChild(row);
      });
      tv.appendChild(sec);
    }
    return true;
  }
  if (place === 'today') {
    mkHead('今天', LIFE.now ? longDate(LIFE.now) : '');
    const nudges = LIFE.nudges || [];
    if (nudges.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">現在用得上（${nudges.length}）</h2>`;
      for (const g of nudges) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(g.name, `today/now-${g.id}`, g.at || ''));
        const body = document.createElement('div');
        body.innerHTML = (g.point ? `<div class="flt-stat">${esc(g.point)}</div>` : '')
          + (g.why ? `<div class="flt-stat">為什麼現在想起它：${esc(g.why)}</div>` : '');
        row.appendChild(body);
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    const birds = LIFE.birds || [];
    if (birds.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">快到的日子（${birds.length}）</h2>`;
      for (const b of birds) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(b.t, `today/bird-${b.id}`, b.id));
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    const latestDay = (LIFE.days || []).find((d) => d.ph?.length) || (LIFE.days || [])[0];
    if (latestDay) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">最新一天的紀錄（${esc(latestDay.id)}）</h2>`;
      const p = document.createElement('div');
      p.className = 'flt-stat';
      p.textContent = latestDay.full || latestDay.t || '';
      sec.appendChild(p);
      tv.appendChild(sec);
    }
    if (LIFE.report) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">${esc(LIFE.report.title || '明日報告')}（${esc(LIFE.report.date)}）</h2>`;
      const row = document.createElement('div');
      row.className = 'tv-stop';
      row.appendChild(jumpBtn(LIFE.report.title || '明日報告', 'ahead/report', LIFE.report.date));
      for (const s of LIFE.report.secs || []) {
        const sub = document.createElement('div');
        sub.className = 'flt-stat';
        sub.innerHTML = `<strong>${esc(s.t)}</strong>：${(s.say || []).map(esc).join(' ')}`;
        row.appendChild(sub);
      }
      sec.appendChild(row);
      tv.appendChild(sec);
    }
    return true;
  }
  if (place === 'ahead' && (LIFE.plan || LIFE.report)) {
    const plan = LIFE.plan;
    mkHead('往前', plan ? aheadSummary(plan, LIFE.now) : (LIFE.report?.title || ''));
    if (LIFE.report) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">${esc(LIFE.report.title || '明日報告')}（${esc(LIFE.report.date)}）</h2>`;
      const row = document.createElement('div');
      row.className = 'tv-stop';
      row.appendChild(jumpBtn(LIFE.report.title || '明日報告', 'ahead/report', LIFE.report.date));
      for (const s of LIFE.report.secs || []) {
        const h = document.createElement('div');
        h.className = 'tv-leg-head';
        h.textContent = s.t;
        row.appendChild(h);
        for (const line of s.say || []) {
          const p = document.createElement('div');
          p.className = 'flt-stat';
          p.textContent = line;
          row.appendChild(p);
        }
      }
      sec.appendChild(row);
      tv.appendChild(sec);
    }
    if (plan?.todayEvents?.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">今天的行程（${plan.todayEvents.length}）</h2>`;
      for (const ev of plan.todayEvents) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(`${ev.time} ${ev.title}`, `ahead/ev-${ev.id}`, [ev.place, ev.project].filter(Boolean).join('・')));
        if (ev.note) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = ev.note; row.appendChild(p); }
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (plan?.tasks?.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">排著的任務（${plan.tasks.length}）</h2>`;
      for (const tk of plan.tasks) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        const meta = [tk.project, tk.due ? `到期 ${tk.due}` : tk.start ? `開始 ${tk.start}` : '', tk.pct ? `${Math.round(tk.pct)}%` : ''].filter(Boolean).join('・');
        row.appendChild(jumpBtn(tk.title, `ahead/${tk.id}`, meta));
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    if (plan?.doneToday?.length) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">今天已完成（${plan.doneToday.length}）</h2>`;
      for (const dn of plan.doneToday) {
        const row = document.createElement('div');
        row.className = 'tv-stop';
        row.appendChild(jumpBtn(dn.title, `ahead/done-${dn.id}`, dn.project || ''));
        sec.appendChild(row);
      }
      tv.appendChild(sec);
    }
    return true;
  }
  const list = (heading, L) => {
    if (!L.length) return;
    const sec = document.createElement('section'); sec.className = 'tv-harbour'; sec.innerHTML = `<h2 class="tv-harbour-name">${esc(heading)}（${L.length}）</h2>`;
    for (const [text, key, meta, say = []] of L) {
      const row = document.createElement('div'); row.className = 'tv-stop'; row.appendChild(jumpBtn(text, key, meta));
      for (const x of say) if (x) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = x; row.appendChild(p); }
      sec.appendChild(row);
    }
    tv.appendChild(sec);
  };
  if (place === 'cases' && LIFE.cases) {
    mkHead('案件', caseSummary(LIFE));
    for (const [h, S] of [['這陣子在動', ['moving', 'again']], ['停很久了', ['cold']], ['結案了', ['closed']]]) list(h, LIFE.cases.filter((c) => S.includes(c.state)).map((c) => [c.name, `cases/${c.id}`, `最後一次動 ${c.last}・${c.n} 件`, [c.now]]));
    return true;
  }
  if (place === 'uses' && LIFE.uses) {
    mkHead('判斷', PLACES.uses.sub);
    for (const u of LIFE.uses) list(u.rule, [...u.steps, ...u.next].map((s) => [s.t, `uses/${u.id}/${s.id}`, [s.d, s.case].filter(Boolean).join('・'), [s.met, s.chose, s.got, s.quote && `「${s.quote}」${s.from}`].filter(Boolean)]));
    return true;
  }
  if (place === 'reports' && LIFE.reports) {
    mkHead('報告', PLACES.reports.sub); const P = {}; for (const r of LIFE.reports) (P[r.proj || '其他'] ||= []).push(r);
    for (const [k, L] of Object.entries(P)) list(k, L.map((r) => [r.t, `reports/${r.id}`, r.d, [r.say]]));
    return true;
  }
  if (place === 'year' && LIFE.years) {
    mkHead('年輪', PLACES.year.sub);
    for (const y of LIFE.years) list(`${y.y} 年　平均 ${Math.round(y.avg)}`, y.months.map((m, i) => (m === null ? null : [`${i + 1} 月　${Math.round(m)}`, `year/${y.y}-${String(i + 1).padStart(2, '0')}`, ''])).filter(Boolean));
    return true;
  }
  if (place === 'sun' && LIFE.way) {
    mkHead('目標', PLACES.sun.sub || '');
    if (!LIFE.way.length) { const p = document.createElement('p'); p.textContent = '現在沒有進行中的目標。'; tv.appendChild(p); }
    for (const g of LIFE.way) list(g.t, g.ev.map((e) => [e.t, `sun/${g.code}/${e.id}`, `${e.d}・${e.way === 'to' ? '往目標走' : '往別處去'}`]));
    return true;
  }
  if (place === 'stars') {
    mkHead('做法', PLACES.stars.sub || '');
    list('累積下來的做法', LIFE.stars.map((s) => [s.t, `stars/${s.id}`, `${s.n} 份紀錄`, [s.one || s.w]]));
    return true;
  }
  return false;
}

/** 想法怎麼來的、會用在哪、跟哪句心得有關：文字版一行一件 */
function tieLines(i) {
  const t = i.tie; if (!t) return [];
  return [t.from && `從哪來：${t.from}`, t.quote && `那天的日記：「${t.quote}」`, t.said && `當時的原話：「${t.said}」`,
    ...t.to.filter((x) => ARCH.islandByKey.has(x.stop)).map((x) => `會用在：${stopDisplayName(x.stop)}（${x.why}）`), ...t.ins.map((x) => `有關的心得：${x.t}（${x.why}）`)].filter(Boolean);
}

/** 文字版站在哪：只看網址與資料，沒有立體場景也對得到 */
function textRoute() {
  const full = window.location.hash, m = VIEW_TAIL.exec(full), h0 = m ? full.slice(0, m.index) : full, dec = (x) => { try { return decodeURIComponent(x); } catch (_) { return x; } };
  let at = null; try { at = m?.[2] ? decodeURIComponent(m[2]) : null; } catch (_) { /* 壞掉的網址當沒有 */ }
  const h = (canonicalSeaTimeHash(h0) ?? canonicalSeaPlaceHash(h0) ?? h0).replace(/^#/, '').split('?')[0].split('#')[0], q = h.split('/'), view = m?.[1] || (h0.startsWith('#sea/') ? null : /\/~([a-z]+)$/.exec(h)?.[1]) || null;
  if (!h) return { place: 'today', id: null, view };
  if (q[0] === 'time') return { place: 'days', level: q[1] || 'day', id: q[2] ? dec(q[2]) : null, view, at };
  if (q[0] !== 'sea') return { place: null, id: null, view };
  const id = q.slice(2).filter((x) => !x.startsWith('~')).map(dec).join('/') || null;
  if (q[1] === 'event') { const c = LIFE.cases?.find((x) => x.ev.some((e) => e.id === id)), d = /\d{4}-\d{2}-\d{2}/.exec(id || '')?.[0]; return c ? { place: 'cases', id: c.id, view } : d ? { place: 'days', level: 'day', id: d, view } : { place: 'find', id, view }; }
  if (q[1] === 'days') return { place: 'days', level: 'day', id, view };
  return { place: q[1], id, view };
}
/** 上面那排：每一處的名字與網址 */
const textPlaces = () => PLACE_ORDER.filter(hasPlace).map((k) => (k === 'isles' ? ['業務', ISLES, null] : [PLACES[k].name, k === 'today' ? '#' : k === 'days' ? '#time/day' : `#sea/${k}`, k]));
let textAt = null;
function renderTextView() {
  const tv = $('text-view'), typing = tv.contains(document.activeElement) && document.activeElement.value; if (typing) return; // 正在打字：等送出再重畫
  const top = tv.scrollTop, again = textAt === window.location.hash; textAt = window.location.hash;
  tv.innerHTML = '';
  const route = textRoute(); route.say = (text) => sendTalk(text, renderTextView);
  tv.appendChild(textNav(textPlaces(), route.place, (q) => { window.location.hash = `#sea/find/${encodeURIComponent(q)}`; }));
  const settle = () => { tv.scrollTop = again ? top : 0; if (again || !route.id) return; const at = [...tv.querySelectorAll('[data-key]')].find((x) => x.dataset.key === `${route.place}/${route.id}`); at?.scrollIntoView({ block: 'start' }); };
  if (route.place) {
    if (!textFull(tv, route, { LIFE, ARCH, env, longDate, redraw: renderTextView, say: (t) => ideaSayRow({ id: `wish/${t.id}` }, state.ideaSaid, { ...ideaTalk, own: wishSays(t) }), search: (q) => findThing(q).raw }) && !renderPlaceTextView(tv, route.place)) {
      const p = document.createElement('p'), wait = route.place === 'tower' ? !LIFE.tower : route.place === 'days' ? !LIFE.periods : route.place === 'ahead' ? !LIFE.plan : !state._thingsReady;
      p.className = 'flt-stat'; p.textContent = wait ? '這裡的資料還在路上…' : '這裡沒有這一件。上面可以換個地方，或找找看。'; tv.appendChild(p);
    }
    settle(); return;
  }

  const head = document.createElement('div');
  head.className = 'tv-head';
  head.innerHTML = `<h1>業務群島・文字版</h1><span>${DATA.harbours.length} 個業務島群・${ARCH.islands.length - DATA.harbours.length} 座步驟島・${(DATA.voyages || []).length} 件案件</span>`;
  tv.appendChild(head);

  const tabs = document.createElement('div');
  tabs.className = 'tv-tabs';
  const t1 = document.createElement('button');
  t1.type = 'button';
  t1.className = 'tv-tab' + (state.textTab === 'archipelago' ? ' is-active' : '');
  t1.textContent = '群島大綱（業務與檔案）';
  t1.addEventListener('click', () => { state.textTab = 'archipelago'; renderTextView(); });

  const t2 = document.createElement('button');
  t2.type = 'button';
  t2.className = 'tv-tab' + (state.textTab === 'voyages' ? ' is-active' : '');
  t2.textContent = `案件航程（${(DATA.voyages || []).length}）`;
  t2.addEventListener('click', () => { state.textTab = 'voyages'; renderTextView(); });

  tabs.appendChild(t1);
  tabs.appendChild(t2);
  tv.appendChild(tabs);

  if (state.textTab === 'archipelago') {
    for (const h of DATA.harbours) {
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">${esc(h.name)}（${h.area === 'life' ? '生活' : '工作'}・${(h.route?.stops || []).length} 站）</h2>`;
      for (const s of h.route?.stops || []) {
        const st = document.createElement('div');
        st.className = 'tv-stop';
        const kindTag = s.kind === 'end' ? '（結案燈塔）' : '';
        const sBtn = document.createElement('button');
        sBtn.type = 'button';
        sBtn.className = 'tv-stop-name';
        sBtn.textContent = `${s.name}${kindTag}`;
        sBtn.addEventListener('click', () => {
          if (state.use3D) setTextView(false);
          navigateToIsle(h.id, s.id);
        });
        st.appendChild(sBtn);

        for (const j of judgesAt(LIFE.uses, `${h.id}/${s.id}`)) { const b = document.createElement('button'), m = document.createElement('div'); b.type = 'button'; b.className = 'tv-stop-name'; b.textContent = `判斷：${j.u.t} ›`; b.addEventListener('click', () => { if (state.use3D) { setTextView(false); goThing(WORLD.find(`uses/${j.u.id}`)); } else window.location.hash = `#sea/uses/${encodeURIComponent(j.u.id)}`; }); m.className = 'flt-stat'; m.textContent = `${j.u.rule}　${useSummary(j.u)}`; st.append(b, m); }
        const said = waysAt(LIFE, h.id, s);
        for (const k of WAY_ORDER) for (const x of said[k] || []) { const p = document.createElement('div'); p.className = 'flt-stat'; p.textContent = `${WAY_KIND[k]}：${x.t}${x.from ? `（${x.from}）` : ''}`; st.appendChild(p); }
        if ((s.files || []).length) {
          const fl = document.createElement('div');
          fl.className = 'tv-stop-files';
          for (const f of s.files) fl.appendChild(createFileAnchor(f, { compact: false }));
          st.appendChild(fl);
        }
        sec.appendChild(st);
      }
      if ((h.shelf || []).length) {
        const st = document.createElement('div');
        st.className = 'tv-stop';
        st.innerHTML = `<div class="tv-stop-name">還沒歸到步驟的範本（${h.shelf.length}）</div>`;
        const fl = document.createElement('div');
        fl.className = 'tv-stop-files';
        for (const f of h.shelf) fl.appendChild(createFileAnchor(f, { compact: false }));
        st.appendChild(fl);
        sec.appendChild(st);
      }
      tv.appendChild(sec);
    }
  } else {
    for (const h of DATA.harbours) {
      const vList = (DATA.voyages || []).filter((v) => v.harbour === h.id);
      if (!vList.length) continue;
      vList.sort((a, b) => (b.to || '').localeCompare(a.to || ''));
      const sec = document.createElement('section');
      sec.className = 'tv-harbour';
      sec.innerHTML = `<h2 class="tv-harbour-name">${esc(h.name)}（${vList.length} 案）</h2>`;

      for (const v of vList) {
        const det = document.createElement('details');
        det.className = 'tv-case-details';
        const nLegs = (v.legs || []).length;
        det.innerHTML = `<summary>${esc(v.name)}<span class="tv-case-meta">${nLegs ? `${v.from || ''} ～ ${v.to || ''}・${nLegs} 段` : '尚無航程'}</span></summary>`;

        if (nLegs) {
          const legsWrap = document.createElement('div');
          legsWrap.className = 'tv-legs';
          v.legs.forEach((lg, idx) => {
            const firstD = lg.items?.[0]?.d || '';
            const isSched = !!(firstD && firstD > ARCH.today);
            const isNull = !lg.stop || !ARCH.islandByKey.has(lg.stop);
            const row = document.createElement('div');
            row.innerHTML = `<div class="tv-leg-head">${idx + 1}. ${esc(formatLegDateRange(lg))}・${esc(isNull ? '海上紀錄（這件事還沒對到步驟）' : stopDisplayName(lg.stop))}${isSched ? '［預定］' : ''}</div>`;
            const ul = document.createElement('ul');
            ul.className = 'tv-leg-items';
            for (const it of lg.items || []) {
              const li = document.createElement('li');
              li.textContent = `${it.d ? it.d + ' ' : ''}${it.t}`;
              ul.appendChild(li);
            }
            row.appendChild(ul);
            legsWrap.appendChild(row);
          });
          const sum = computeVoyageSummary(v);
          const endNote = document.createElement('p');
          endNote.className = 'flt-stat';
          endNote.textContent = `走了 ${sum.days} 天、經過 ${sum.uniqueStops} 站`
            + (sum.topName ? `；來回最多：${sum.topName}（${sum.topCnt} 次）` : '')
            + (sum.unvisited.length ? `；同業務還沒到過：${sum.unvisited.map((u) => u.name).join('、')}` : '');
          legsWrap.appendChild(endNote);
          det.appendChild(legsWrap);
        }
        sec.appendChild(det);
      }
      tv.appendChild(sec);
    }
  }
}

/** 沒有立體繪圖：文字版也要停在網址指的那一區 */
function openTextFallback() {
  state.use3D = false; root.dataset.textOnly = '1'; setTextView(true);
}

function setTextView(on) {
  state.textView = !!on;
  $('text-view').hidden = !state.textView;
  $('stage').hidden = state.textView;
  const btn = $('btn-toggle-text');
  btn.textContent = state.textView ? '回到海圖' : '用文字看';
  btn.setAttribute('aria-pressed', String(state.textView));
  btn.hidden = state.textView && !state.use3D; // 沒有海圖可以回去
  if (state.textView) renderTextView();
}

// ── 誠實重疊量測：window.__chart.overlaps() ──
function computeOverlaps() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const items = [];
  const truncatedText = [];
  const root = state.textView ? $('text-view') : $('stage');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  const getEffectiveOpacity = (el) => {
    let op = 1;
    let cur = el;
    while (cur && cur !== document.body) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      op *= parseFloat(cs.opacity || '1');
      if (op <= 0.05) return op;
      cur = cur.parentElement;
    }
    return op;
  };

  const hasDirectText = (el) => {
    if (el.tagName === 'INPUT') return true;
    for (const n of el.childNodes) {
      if (n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0) return true;
    }
    return false;
  };

  let el;
  while ((el = walker.nextNode())) {
    if (el.classList.contains('sr-only')) continue;
    const op = getEffectiveOpacity(el);
    if (op <= 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;

    const cs = getComputedStyle(el);
    const isScrollPanel = ['voyage-float', 'isle-float', 'all-cases-list', 'search-results', 'text-view', 'timeline-months'].includes(el.id);
    if (!isScrollPanel) {
      if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 2) {
        truncatedText.push({ text: el.textContent.trim().slice(0, 36), scrollW: Math.round(el.scrollWidth), clientW: Math.round(el.clientWidth) });
      }
    }
    if (!hasDirectText(el)) continue;

    const clipParent = el.closest('#voyage-float, #isle-float, #all-cases-list, #search-results, #text-view, #timeline-months');
    let clipRect = r;
    if (clipParent) {
      const sr = clipParent.getBoundingClientRect();
      const top = Math.max(r.top, sr.top);
      const bottom = Math.min(r.bottom, sr.bottom);
      const left = Math.max(r.left, sr.left);
      const right = Math.min(r.right, sr.right);
      if (bottom - top < 2 || right - left < 2) continue;
      clipRect = { left, top, right, bottom, width: right - left, height: bottom - top };
    }
    const text = el.tagName === 'INPUT' ? (el.value || el.placeholder || 'input') : el.textContent.trim().slice(0, 36);
    items.push({ el, text, rect: clipRect });
  }

  const overlaps = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const dx = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const dy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (dx > 2 && dy > 2) {
        overlaps.push({ a: a.text, b: b.text, dx: Math.round(dx), dy: Math.round(dy) });
      }
    }
  }

  // 同時納入 3D 字對字、3D 字對 DOM、3D 字對照片 pbox、以及台灣字地形遮擋
  if (!state.textView && WORLD?.list && scene3d) {
    const labels3d = [];
    const photos3d = [];
    for (const t of WORLD.list) {
      if (t.a > 0.35 && t.box) labels3d.push(t);
      if (t.photo && t.ready && !t.away && t.pbox && t.D < 170) photos3d.push(t);
    }
    for (let i = 0; i < labels3d.length; i++) {
      const a = labels3d[i];
      for (let j = i + 1; j < labels3d.length; j++) {
        const b = labels3d[j];
        const dx = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const dy = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (dx > 2 && dy > 2) overlaps.push({ a: a.text, b: b.text, kind: 'label-label', dx: Math.round(dx), dy: Math.round(dy) });
      }
      for (const p of photos3d) {
        if (p === a) continue;
        const dx = Math.min(a.box.right, p.pbox.right) - Math.max(a.box.left, p.pbox.left);
        const dy = Math.min(a.box.bottom, p.pbox.bottom) - Math.max(a.box.top, p.pbox.top);
        if (dx > 2 && dy > 2) overlaps.push({ a: a.text, b: `[photo:${p.id}]`, kind: 'label-photo', dx: Math.round(dx), dy: Math.round(dy) });
      }
      for (const d of items) {
        const dx = Math.min(a.box.right, d.rect.right) - Math.max(a.box.left, d.rect.left);
        const dy = Math.min(a.box.bottom, d.rect.bottom) - Math.max(a.box.top, d.rect.top);
        if (dx > 2 && dy > 2) overlaps.push({ a: a.text, b: d.text, kind: 'label-dom', dx: Math.round(dx), dy: Math.round(dy) });
      }
      if (WORLD.taiwan && a.place === 'trips' && (a.twPlace || a.twStop) && isTaiwanTerrainBlocked(scene3d.eye, a.x, a.y + 0.3, a.z)) {
        overlaps.push({ a: a.text, b: '[terrain]', kind: 'label-terrain', dx: 0, dy: 0 });
      }
    }
  }

  const outOfView = [];
  if (!state.textView) {
    // 手機上「去哪裡」那排會左右滑：滑得到的不算出界，選中的那個一定要看得到
    const nav = $('places'), slid = new Set(nav && nav.scrollWidth > nav.clientWidth + 1 ? [...nav.children].filter((b) => !b.hasAttribute('aria-current')).map((b) => b.textContent.trim()) : []), navTop = nav?.getBoundingClientRect();
    for (const it of items) {
      const r = it.rect;
      if (slid.has(it.text) && r.top >= navTop.top - 1 && r.bottom <= navTop.bottom + 1) continue;
      if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) {
        outOfView.push({ text: it.text, left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) });
      }
    }
  }

  return {
    overlaps,
    outOfView,
    truncatedText,
    totalChecked: items.length,
    shipCrossesLand: window.__chart.shipCrossesLand(),
    avgFrameMs: scene3d ? scene3d.getAvgFrameMs() : 0,
    fps: scene3d ? scene3d.getFPS() : 0,
  };
}

// ── window.__chart 驗收介面 ──
window.__chart = {
  cargo: () => WORLD?.cargo?.spots(WORLD) || [], cargoAt: (x, y) => WORLD?.pick(x, y)?.id || null, // 開銷：每一疊貨櫃的框、點某個位置會選到誰
  flowLines: () => (WORLD?.flow?.see || []).filter((l) => l.box && l.a > .3).map((l) => ({ t: l.text, x: l.box.left, y: l.box.top, r: l.box.right, id: l.item.id })), // 沿水讀：現在看得到的每一行字
  root,
  camera() {
    return scene3d ? scene3d.getCamera() : { yaw: 0, pitch: 90, dist: 100, target: [0, 0, 0] };
  },
  setCamera(opts) {
    if (scene3d) scene3d.setCamera(opts);
  },
  fps() {
    return scene3d ? scene3d.getFPS() : 0;
  },
  frameMs() {
    return scene3d ? scene3d.getAvgFrameMs() : 0;
  },
  overlaps: computeOverlaps,
  things: () => (WORLD?.list || []).filter((t) => t.a > .5 && t.box).map((t) => ({ key: t.key, text: t.text, box: t.box })),
  thingAt: (key) => { const t = WORLD?.byKey.get(key); return t?.box ? [(t.box.left + t.box.right) / 2, (t.box.top + t.box.bottom) / 2, t.a] : null; },
  flying: () => !!scene3d?.fly,
  hover: () => scene3d?.getHover() || null,
  pond: () => scene3d?.getPondInfo() || null,
  project(type, key) {
    const o = type === 'ship' ? ARCH?.shipByName.get(key) : ARCH?.islandByKey.get(key);
    if (!o || !scene3d) return null;
    const p = type === 'ship' ? scene3d.project(o.x, 0.36, o.z) : scene3d.project(o.wx, o.peakY * 0.3, o.wz);
    return p && p.inView ? [p.x, p.y] : null;
  },
  state() {
    return {
      mode: state.mode,
      place: state.place,
      thing: state.thing?.key || null,
      caseName: state.caseName,
      legIdx: state.legIdx,
      isleHarbourId: state.isleHarbourId,
      isleStopId: state.isleStopId,
      textView: state.textView,
      mobile: state.mobile,
      glMode: state.use3D ? 'webgl2-3d' : 'text',
      query: state.query,
      islands: ARCH ? ARCH.islands.length : 0,
      ships: ARCH ? ARCH.ships.length : 0,
      avgFrameMs: scene3d ? scene3d.getAvgFrameMs() : 0,
      viewport: [window.innerWidth, window.innerHeight],
    };
  },
  sail(caseName, legIdx = 0) {
    if (state.textView) setTextView(false);
    navigateToCase(caseName, legIdx, { immediate: true });
  },
  isle(harbourId, stopId = null) {
    if (state.textView) setTextView(false);
    navigateToIsle(harbourId, stopId, { immediate: true });
  },
  shipCrossesLand() {
    if (!ARCH || state.mode !== 'voyage' || !state.caseName) return 0;
    const ship = ARCH.shipByName.get(state.caseName);
    if (!ship) return 0;
    const route = getVoyageRoute(ship.voyage);
    return countRouteLandCrossings(ARCH, route?.paths || []);
  },
};

// ── 事件綁定 ──
function bindEvents() {
  $('btn-leave-ship').addEventListener('click', () => leaveToExplore({ isBack: true }));
  $('btn-auto-sail').addEventListener('click', toggleAutoSail);
  $('btn-all-cases').addEventListener('click', () => setAllCasesOpen(true));
  $('btn-close-all').addEventListener('click', () => setAllCasesOpen(false));
  $('btn-reset-cam').addEventListener('click', () => { scene3d?.resetCamera(700); syncCameraUI(); });
  $('btn-toggle-text').addEventListener('click', () => setTextView(!state.textView));

  $('btn-mobile-cases').addEventListener('click', () => {
    state.mobileCasesOpen = !state.mobileCasesOpen;
    $('case-dock').classList.toggle('is-mobile-open', state.mobileCasesOpen);
    refreshCachedMetrics();
    scene3d?.renderNow();
  });

  $('btn-prev-leg').addEventListener('click', () => {
    stopAutoSail();
    stepToLeg(state.legIdx - 1, { animate: true });
  });
  $('btn-next-leg').addEventListener('click', () => {
    stopAutoSail();
    stepToLeg(state.legIdx + 1, { animate: true });
  });

  $('all-cases-filter').addEventListener('input', (e) => {
    renderAllCasesList(e.target.value);
  });

  const input = $('search-input');
  input.addEventListener('input', () => {
    state.query = input.value;
    renderSearchResults();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = $('search-results').querySelector('.search-item');
      if (first) { e.preventDefault(); first.click(); }
    } else if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      state.query = '';
      input.value = '';
      renderSearchResults();
    }
  });
  $('search-clear').addEventListener('click', () => {
    state.query = '';
    input.value = '';
    input.focus();
    renderSearchResults();
  });

  // 手機開船模式上下滑切換前後一站（在時間尺或浮出紀錄頂部／底部觸發）
  let touchY0 = 0;
  let touchX0 = 0;
  let touchTracking = false;
  $('timeline-bar').addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      touchY0 = e.touches[0].clientY;
      touchX0 = e.touches[0].clientX;
      touchTracking = true;
    }
  }, { passive: true });
  $('timeline-bar').addEventListener('touchend', (e) => {
    if (!touchTracking || state.mode !== 'voyage') return;
    touchTracking = false;
    const t = e.changedTouches[0];
    const dy = t.clientY - touchY0;
    const dx = t.clientX - touchX0;
    if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx)) {
      stopAutoSail();
      stepToLeg(state.legIdx + (dy < 0 ? 1 : -1), { animate: true });
    }
  }, { passive: true });

  on(window, 'keydown', (e) => {
    if (state.textView) {
      if (e.key === 'Escape' && state.use3D) setTextView(false);
      return;
    }
    const tag = document.activeElement?.tagName;
    if (e.key === 'Escape') {
      if (state.tie) return endTie(null);
      if (state.allCasesOpen) {
        setAllCasesOpen(false);
      } else if (tag === 'INPUT' && state.query) {
        state.query = '';
        input.value = '';
        renderSearchResults();
      } else if (state.mode === 'place') {
        if (state.thing) leaveThing(); else if (state.place === 'body' || state.place === 'money') goPlace('dims'); else if (state.place !== 'today') goPlace('today');
      } else if (state.mode !== 'explore') {
        leaveToExplore({ isBack: true });
      }
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    // [ / ] 快捷鍵改成留在海上循環切換海上的地方，不離開海景
    if ((e.key === '[' || e.key === ']') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const places = PLACE_ORDER.filter(hasPlace);
      if (places.length > 1) {
        e.preventDefault();
        const cur = state.mode === 'place' ? state.place : 'isles';
        const ix = Math.max(0, places.indexOf(cur));
        const next = places[(ix + (e.key === ']' ? 1 : -1) + places.length) % places.length];
        if (next === 'isles') goIsles(); else goPlace(next);
      }
      return;
    }

    if (WORLD?.board?.lamps.on && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp', 'Enter'].includes(e.key) && !(e.key === 'Enter' && document.activeElement !== document.body)) {
      e.preventDefault(); e.stopImmediatePropagation(); const B = WORLD.board.lamps; if (e.key === 'Enter') { const q = B.front(); if (q) goThing(q); return; }
      B.step({ ArrowUp: 1, ArrowRight: 1, PageUp: 6, ArrowDown: -1, ArrowLeft: -1, PageDown: -6 }[e.key]); scene3d.lastInputTime = performance.now(); return;
    }
    if (state.mode === 'place' && state.place === 'days' && !state.thing && WORLD?.timeRiver && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp', 'Enter'].includes(e.key) && !(e.key === 'Enter' && document.activeElement !== document.body)) {
      e.preventDefault(); e.stopImmediatePropagation(); const R = WORLD.timeRiver; if (e.key === 'Enter') { const p = R.front(); if (p) goThing(p); return; }
      document.activeElement?.closest?.('#time-levels')?.contains(document.activeElement) && document.activeElement.blur(); R.step({ ArrowUp: 1, ArrowRight: 1, PageUp: 7, ArrowDown: -1, ArrowLeft: -1, PageDown: -7 }[e.key]); scene3d.lastInputTime = performance.now(); return;
    }
    if (state.mode === 'place' && state.thing && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp'].includes(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        stepThing(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      if (WORLD?.flow.on) { WORLD.flow.scroll({ ArrowDown: 90, ArrowUp: -90, PageDown: innerHeight * .6, PageUp: -innerHeight * .6 }[e.key]); scene3d.lastInputTime = performance.now(); return; }
      const bd = $('thing-note')?.querySelector('.tn-body');
      if (bd && bd.scrollHeight > bd.clientHeight + 2) {
        const down = e.key === 'ArrowDown' || e.key === 'PageDown';
        const step = (e.key === 'PageDown' || e.key === 'PageUp') ? Math.max(120, Math.round(bd.clientHeight * 0.8)) : 72;
        const atTop = bd.scrollTop <= 1;
        const atBot = bd.scrollTop + bd.clientHeight >= bd.scrollHeight - 2;
        if (down && !atBot) {
          bd.scrollTop = Math.min(bd.scrollHeight - bd.clientHeight, bd.scrollTop + step);
          bd.dispatchEvent(new Event('scroll'));
        } else if (!down && !atTop) {
          bd.scrollTop = Math.max(0, bd.scrollTop - step);
          bd.dispatchEvent(new Event('scroll'));
        }
        // 內文可捲時到頂或到底都停在原地，不往外換項目
        return;
      }
      stepThing(/Down/.test(e.key) ? 1 : -1);
      return;
    }
    if (state.mode === 'voyage') {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        stopAutoSail();
        stepToLeg(state.legIdx + 1, { animate: true });
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        stopAutoSail();
        stepToLeg(state.legIdx - 1, { animate: true });
      } else if (e.key === ' ') {
        e.preventDefault();
        toggleAutoSail();
      }
    }
  });

  const onRoutePop = () => {
    if (routing || !env.owns(window.location.hash)) return; // 離開這片海了，由外殼換頁
    if (!state.use3D) { // 只有文字：照網址重畫就好
      const c = canonicalSeaTimeHash(window.location.hash) ?? canonicalSeaPlaceHash(window.location.hash); if (c && c !== window.location.hash) history.replaceState(history.state, '', c);
      renderTextView(); return;
    }
    const parsed = parseHash();
    const wasPlace = state.mode === 'place';
    const preserve = !!state._preserveCamOnNextPop;
    state._preserveCamOnNextPop = false;
    stopAutoSail();
    state.mode = parsed.mode;
    state.caseName = parsed.caseName || null;
    state.legIdx = parsed.legIdx || 0;
    state.isleHarbourId = parsed.isleHarbourId || null;
    state.isleStopId = parsed.isleStopId || null;
    if (parsed.mode === 'explore' && (state.place || wasPlace)) state._flyHome = true;
    state.place = parsed.place || null; state.view = parsed.view || null; state.viewAt = parsed.at || null;
    state.thing = parsed.thing || null;
    state.timeLevel = parsed.timeLevel || state.timeLevel || 'day';
    state.timePeriod = parsed.timePeriod || null;
    state.timeStopIdx = parsed.timeStopIdx || 0;
    state._pendingTimeAnchor = parsed.pendingAnchor || null;
    waitForHash(parsed.pendingTimeHash || null);
    keepRouteStop(parsed);
    applyParsedPhraseState(parsed);
    state._invalidPeriodNotice = parsed.invalidPeriodLevel ? '沒有這一期' : null;
    if (parsed.canonicalTime && window.location.hash !== parsed.canonicalTime) {
      history.replaceState(history.state, '', parsed.canonicalTime);
      routing = true; try { env.onRoute(parsed.canonicalTime); } finally { routing = false; }
    }
    if (state.thing?.isPeriod && !state.thing.missing && !state.thing.raw.detailLoaded && !state.thing.raw.loading) {
      env.loadPeriodDetail?.(state.thing.periodLevel, state.thing.periodId, false);
    }
    if (parsed.place === 'ideas') state.ideaFilter = parsed.ideaFilter || (parsed.thing ? state.ideaFilter : 'all');
    if (parsed.place === 'heart') state.mindFilter = parsed.mindFilter || (parsed.thing ? state.mindFilter : 'all');
    applyMode({ immediate: false, preserveCamera: preserve });
    if (parsed.twFilter) applyTwRoute(parsed.twFilter);
  };
  routeNow = onRoutePop;
  on(window, 'popstate', onRoutePop);
  on(window, 'hashchange', onRoutePop);

  let resizeTimer = 0;
  on(window, 'resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      state.mobile = window.innerWidth <= 768;
      if (scene3d) scene3d.resize();
      if (WORLD?.flow.on && state.thing?.sameDay) { openYears(); syncTimeBars(); renderThingNote(); } // 放得下幾年跟著視窗變
      syncDockVisibility();
      refreshCachedMetrics();
      update3DLabels();
    }, 80);
  });
}

// ── 一片海：換地方只移動鏡頭 ──
const PLACE_ORDER = ['today', 'dims', 'spend', 'isles', 'cases', 'ideas', 'heart', 'days', 'ahead', 'trips', 'people', 'reports', 'sun', 'tower'];
const longDate = (d) => { const [y, m, k] = d.split('-').map(Number); return `${y} 年 ${m} 月 ${k} 日`; };
const WEEKDAY_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const formatDayHeading = (d) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return d || '';
  const [y, m, k] = d.split('-').map(Number);
  const wd = WEEKDAY_ZH[new Date(d + 'T00:00:00Z').getUTCDay()];
  return `${LIFE?.now && !LIFE.now.startsWith(`${y}-`) ? `${y} 年 ` : ''}${m} 月 ${k} 日 ${wd}`;
};

function indexThingHay(list) {
  for (const t of list) {
    if (['ring', 'month', 'who', 'used'].includes(t.wk) || t.sign || t.isStop || (t.place === 'today' && !t.bird && !t.nudge)) continue;
    const r = t.raw;
    if (t.isPeriod) {
      const stopTxt = (r.stops || []).flatMap((s) => [s.title, s.chapter, ...(s.say || [])]).join(' ');
      t.hay = [t.full, r.label, r.id, r.summary, stopTxt].filter(Boolean).join(' ').toLowerCase();
      continue;
    }
    if (t.place === 'ahead') {
      t.hay = [t.full, r.project, r.case, r.due, r.start, r.time, r.note].filter(Boolean).join(' ').toLowerCase();
      continue;
    }
    t.hay = [t.full, t.d, r.now, r.say, r.proj, r.claim, r.text, r.use, r.why, r.idea, r.step, r.point, r.note, ...(r.q instanceof Array ? r.q.map((x) => x.text) : []), r.w, t.place === 'days' ? r.full : '', t.ridge ? '六維 幸福指數' : '', r.one, ...(r.judge || []), ...(r.pits || []), typeof r.q === 'string' ? r.q : '', r.quote, r.county, t.trip?.name, ...(t.twAbroad ? r.places || [] : []), ...(r.moves || []).map((m) => m.text), ...(r.ev || []).map((e) => e.t)].filter(Boolean).join(' ').toLowerCase();
  }
}

function rebuildPlacesNav() {
  if (LIFE.taiwan) {
    PLACES.trips.name = '台灣';
    PLACES.trips.sub = '示意地形・吃過、去過與看過的都在這座島上';
    PLACES.trips.cam = TAIWAN_PLACE_CAM.cam;
    PLACES.trips.tall = TAIWAN_PLACE_CAM.tall;
  }
  const nav = $('places');
  nav.innerHTML = '';
  for (const k of PLACE_ORDER.filter(hasPlace)) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.place = k; b.textContent = k === 'isles' ? '業務' : PLACES[k].name;
    b.addEventListener('click', () => (k === 'isles' ? goIsles() : goPlace(k)));
    nav.appendChild(b);
  }
  const lvNav = $('time-levels');
  if (LIFE.periods && lvNav.children.length === 0) {
    for (const lv of TIME_LEVELS) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.level = lv.id; b.textContent = lv.label;
      b.addEventListener('click', () => goTimeLevel(lv.id));
      lvNav.appendChild(b);
    }
  }
  if (LIFE.periods?.day?.length && !lvNav.querySelector('[data-level=years]')) { const b = document.createElement('button'); b.type = 'button'; b.dataset.level = 'years'; b.innerHTML = '歷年<span class="sd-today">今天</span>'; b.setAttribute('aria-label', '歷年今天'); b.addEventListener('click', () => navigateSeaHash(yearsHash(taipeiToday().slice(5)))); lvNav.appendChild(b); }
  const ring = lvNav.querySelector('[data-level=ring]');
  if (hasPlace('year') && !ring) { const b = document.createElement('button'); b.type = 'button'; b.dataset.level = 'ring'; b.textContent = '年輪'; b.addEventListener('click', () => goPlace('year')); lvNav.insertBefore(b, lvNav.querySelector('[data-level=years]')); } else if (!hasPlace('year')) ring?.remove();
  const twNav = $('taiwan-bars');
  if (LIFE.taiwan && twNav && twNav.children.length === 0) {
    for (const f of TAIWAN_FILTERS) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.filter = f.id; b.textContent = f.label;
      b.addEventListener('click', () => applyTwRoute(f.id));
      twNav.appendChild(b);
    }
  }
}

function requestTaiwanNearby() {
  state._nearbyNotice = '正在取得你的位置…';
  syncPlaces();
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    state._nearbyNotice = '這個瀏覽器不支援定位';
    syncPlaces();
    return;
  }
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    state._nearbyNotice = '定位只能在 https 網址使用';
    syncPlaces();
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (g) => {
      if (!WORLD || WORLD.gone || state.taiwanFilter !== 'nearby' || state.place !== 'trips') return;
      const here = { lat: g.coords.latitude, lng: g.coords.longitude };
      if (!inTaiwanTerrain(here.lng, here.lat)) {
        WORLD?.taiwan?.setNearby([]);
        state._nearbyNotice = '你現在不在島上';
        syncPlaces();
        scene3d && (scene3d.lastInputTime = performance.now());
        return;
      }
      const places = WORLD?.taiwan?.meta?.places || [];
      const nearest = places
        .filter((t) => typeof t.raw?.lat === 'number' && typeof t.raw?.lng === 'number')
        .map((t) => ({ t, m: distanceM(here, { lat: t.raw.lat, lng: t.raw.lng }) }))
        .sort((a, b) => a.m - b.m)
        .slice(0, 5);
      WORLD?.taiwan?.setNearby(nearest.map((x) => x.t.id));
      state._nearbyNotice = nearest.length ? `離你最近：${nearest.slice(0, 2).map((x) => `${x.t.raw.name} ${x.m < 1000 ? `${Math.round(x.m)} 公尺` : `${(x.m / 1000).toFixed(1)} 公里`}`).join('・')}` : '島上還沒有記下有座標的地點';
      syncPlaces();
      if (scene3d) {
        const [wx, wy, wz] = twToWorld(here.lng, here.lat, 0.4);
        flyFar({ yaw: 0, pitch: state.mobile ? 36 : 32, dist: state.mobile ? 22 : 18, target: [wx, wy, wz] }, 850);
        scene3d.lastInputTime = performance.now();
      }
    },
    (e) => {
      if (!WORLD || WORLD.gone || state.taiwanFilter !== 'nearby') return;
      state._nearbyNotice = e.code === 1
        ? '瀏覽器沒有允許定位，請在網站設定允許位置後再按一次'
        : e.code === 2
          ? '目前抓不到位置，移到訊號較好的地方再試'
          : '定位逾時，請再按一次';
      syncPlaces();
    },
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
  );
}

/** 換篩選並讓網址跟上；「附近」不留在網址上，免得按上一頁又去問一次定位 */
function applyTwRoute(f) {
  setTaiwanFilter(f);
  const hash = f === 'all' || f === 'nearby' ? '#sea/trips' : `#sea/trips/${f}`;
  if (window.location.hash === hash || state.thing) return;
  history.replaceState(history.state, '', hash);
  routing = true; try { env.onRoute(hash); } finally { routing = false; }
}

function setTaiwanFilter(f) {
  state.taiwanFilter = f;
  if (f !== 'nearby') state._nearbyNotice = null;
  if (WORLD?.taiwan) {
    WORLD.taiwan.setFilter(f);
    if (f !== 'nearby') WORLD.taiwan.setNearby(null);
    if (state.thing && state.place === 'trips' && !WORLD.taiwan.matchesFilter(state.thing)) {
      state.thing = null;
      WORLD.sel = null;
      renderThingNote();
    }
    if (f === 'nearby') {
      requestTaiwanNearby();
    } else if (f === 'works' && WORLD.taiwan.meta?.worksCenter && scene3d) {
      const [wx, wz] = WORLD.taiwan.meta.worksCenter;
      flyFar({ yaw: 12, pitch: state.mobile ? 24 : 20, dist: state.mobile ? 32 : 25, target: [wx, 0.8, wz + 1.8] }, 850);
    } else if (f !== 'works' && state.place === 'trips' && !state.thing && scene3d) {
      flyFar(placeCamera('trips'), 800);
    }
    scene3d && (scene3d.lastInputTime = performance.now());
  }
  syncPlaces();
  syncTimeBars();
}

function prepareThings() {
  THINGS = buildThings(LIFE, ARCH);
  indexThingHay(THINGS);
  rebuildPlacesNav();
  $('sun-spot').addEventListener('click', () => goPlace('sun'));
  $('isles-spot').addEventListener('click', goIsles);
  $('btn-back-dims')?.addEventListener('click', () => goPlace('dims'));
}

function peopleSummary(bonds) {
  const base = PLACES.people.sub;
  if (!Array.isArray(bonds) || !bonds.length) return base;
  // 摘要「幾個人比平常久沒聯絡」只能算有 usual 且沒被 person-actions 暫緩／略過的人
  const overdue = bonds.filter((b) => !b.muted && typeof b.usual === 'number' && b.usual > 0 && b.days >= b.usual * 1.5).length;
  if (overdue <= 0) return base;
  const ZH = ['', '一', '兩', '三', '四', '五', '六', '七', '八', '九'];
  const cnt = overdue < ZH.length ? ZH[overdue] : String(overdue);
  return `${base}・${cnt}個人比平常久沒聯絡`;
}

function syncPlaces() {
  const cur = state.mode === 'place' ? state.place : 'isles';
  const navCur = (cur === 'body' || cur === 'money') ? 'dims' : (cur === 'reefs' || cur === 'uses' || cur === 'stars' ? 'isles' : cur === 'year' ? 'days' : cur);
  for (const b of $('places').children) { if (b.dataset.place === navCur) { b.setAttribute('aria-current', 'true'); if (state.mobile) { const n = $('places'); n.scrollLeft = b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2; } } else b.removeAttribute('aria-current'); }
  const backDims = $('btn-back-dims');
  if (backDims) backDims.hidden = !(cur === 'body' || cur === 'money');
  $('overview-title').textContent = cur === 'isles' || cur === 'uses' || cur === 'stars' ? '業務群島' : PLACES[cur].name;
  const useAt = cur === 'uses' && ARCH.islandByKey.get(useHome((state.thing?.owner || state.thing)?.raw || { steps: [] })); const wayAt = cur === 'stars' && ARCH.islandByKey.get((state.thing?.owner || state.thing)?.raw.h); const baseSub = wayAt ? `${wayAt.name}・金色的路是這份做法走過的步驟` : useAt ? `${useAt.harbourName}・${useAt.name}` : cur === 'isles' ? (LIFE.uses?.length ? '青色水流是判斷：繞著島的，是走到這一步靠什麼決定' : '') : cur === 'cases' ? caseSummary(LIFE) : cur === 'today' ? (LIFE.days.length ? `最新一天的紀錄：${longDate(THINGS.find((t) => t.place === 'today' && !t.bird && !t.nudge)?.d || LIFE.days[0].id)}` : '') : cur === 'dims' && LIFE.dims ? `幸福指數 ${LIFE.dims.total}・稜線是這 90 天的起伏，右端是今天` : cur === 'spend' && LIFE.spend ? spendSummary(LIFE.spend) : cur === 'body' && LIFE.body ? bodySummary(LIFE.body) : cur === 'people' && LIFE.bonds ? peopleSummary(LIFE.bonds) : cur === 'ahead' && LIFE.plan ? aheadSummary(LIFE.plan, LIFE.now) : cur === 'days' && LIFE.periods ? timeRiverSummary(LIFE.periods, state.timeLevel) : cur === 'heart' || (cur === 'ideas' && (LIFE.maybes || LIFE.returns || LIFE.moves)) ? mindSub(cur) : PLACES[cur].sub;
  const sub = $('place-sub');
  const text = (cur === 'trips' && state._nearbyNotice)
    ? state._nearbyNotice
    : (cur === 'days' && !state.thing && state._invalidPeriodNotice)
      ? (baseSub ? `${state._invalidPeriodNotice}・${baseSub}` : state._invalidPeriodNotice)
      : baseSub;
  sub.textContent = text; sub.hidden = !text;
}

/** 換心得／想法篩選並讓網址跟上（replaceState，不多一筆上一頁） */
function applyMindRoute(place, f, { updateHash = true } = {}) {
  const isHeart = place === 'heart';
  const valid = isHeart ? (f === 'all' || HEART_FILTER_IDS.has(f)) : (f === 'all' || IDEA_FILTER_IDS.has(f));
  const next = valid ? f : 'all';
  if (isHeart) { state.mindFilter = next; if (WORLD) WORLD.mindFilter = next; }
  else { state.ideaFilter = next; if (WORLD) WORLD.ideaFilter = next; }
  if (state.thing && state.place === place) {
    state.thing = null;
    if (WORLD) WORLD.sel = null;
    renderThingNote();
    if (scene3d) {
      const cam = placeCamera(place);
      scene3d.placeCam = cam;
      flyFar(cam, 700);
    }
  } else if (!isHeart && scene3d && state.place === place) { const cam = placeCamera(place); scene3d.placeCam = cam; flyFar(cam, 700); }
  if (updateHash) {
    const hash = next === 'all' ? `#sea/${place}` : `#sea/${place}/${next}`;
    if (window.location.hash !== hash && !state.thing) {
      history.replaceState(history.state, '', hash);
      routing = true; try { env.onRoute(hash); } finally { routing = false; }
    }
  }
  syncPlaces();
  syncMindBars();
  scene3d && (scene3d.lastInputTime = performance.now());
}

/** 心得星空、想法海的篩選列 */
function syncMindBars() {
  const nav = $('mind-bars'); if (!nav) return;
  const k = state.mode === 'place' ? state.place : null, list = k === 'heart' ? HEART_FILTERS : k === 'cases' ? CASE_FILTERS : k === 'reports' ? reportFilters(LIFE) : k === 'ideas' && (LIFE.maybes || LIFE.returns || LIFE.moves) ? IDEA_FILTERS : null;
  const tw = k === 'tower' && WORLD?.tower, R = k === 'find' && state.thing?.raw.res, V = tw ? TOWER_TABS : R ? [['all', `全部 ${R.hits.length}`], ...R.kinds] : state.mode === 'place' && state.thing ? viewsOf(state.thing, LIFE) : [], cur = tw ? (state.thing?.tw && state.thing.tw !== 'self' ? tabOf(state.thing) : state.view || 'all') : R ? state.view || 'all' : state.view || '';
  if (V.length > 1) {
    nav.hidden = false; nav.dataset.k = ''; nav.innerHTML = '';
    for (const [id, label] of V) { const b = document.createElement('button'); b.type = 'button'; b.dataset.view = id; b.textContent = label; if (cur === id) b.setAttribute('aria-current', 'true'); b.addEventListener('click', () => goView(tw ? WORLD.tower.M.self : state.thing, tw && id === 'all' ? null : id || null)); nav.appendChild(b); } if (state.mobile) { const b = nav.querySelector('[aria-current]'); if (b) nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2; } return;
  }
  nav.hidden = !list || !!(state.mobile && state.thing); if (!list) { nav.dataset.k = ''; return; }
  const wk = k === 'cases' || k === 'reports', key = wk ? 'wakeFilter' : k === 'heart' ? 'mindFilter' : 'ideaFilter';
  if (nav.dataset.k !== k) {
    nav.dataset.k = k; nav.innerHTML = '';
    for (const f of list) { const b = document.createElement('button'); b.type = 'button'; b.dataset.filter = f.id; b.textContent = f.label; b.addEventListener('click', () => { if (!wk) return applyMindRoute(k, f.id); state.wakeFilter = f.id; if (WORLD) WORLD.wakeFilter = f.id; if (state.thing) leaveThing(); syncMindBars(); if (scene3d) scene3d.lastInputTime = performance.now(); }); nav.appendChild(b); }
  }
  for (const b of nav.children) { if (b.dataset.filter === (state[key] || 'all')) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
}
function mindSub(k) {
  if (k === 'heart') {
    const H = LIFE.heart, f = state.mindFilter || 'all';
    if (f === 'all') { const d = H.insights.reduce((a, i) => (i.d > a ? i.d : a), ''), c = (k) => H.insights.filter(k).length; return d ? `最新：${agoText(d, LIFE.now)}，一天想通 ${c((i) => i.d === d)} 件・最近三十天 ${THINGS.filter((t) => t.mind === 'ins' && t.fresh).length} 件` : ''; }
    return f === 'bridge' ? '不同判準之間，其實講的是同一件事' : f === 'pull' ? '兩邊都對，但會互相拉扯；還沒有答案' : f === 'loose' ? `${THINGS.filter((t) => t.loose).length} 件剛離開水面，還沒歸進哪條判準` : `${H.insights.length} 件想通的事，撐起 ${H.rules.length} 條判準、${H.faces.length} 面人生觀`;
  }
  const f = state.ideaFilter || 'all';
  if (f === 'all') { const n = boardSum(LIFE); return state.mobile ? `水上 ${n.t} 盞、水裡 ${n.shelf} 盞、天上 ${n.done} 盞` : `水上 ${n.t} 盞還沒實現，水裡 ${n.shelf} 盞先擱著，天上 ${n.done} 盞做成了`; }
  return f === 'maybe' ? '兩件本來不相干的事碰在一起，可能會長出來的；金圈是又想起來的' : f === 'back' ? '放下過又回來的，用一道光連著' : f === 'how' ? (originLine(LIFE) || '你想事情常用的幾種方式') : PLACES.ideas.sub;
}

function syncTimeBars() {
  syncMindBars();
  const twBar = $('taiwan-bars');
  if (twBar) {
    const showTw = state.mode === 'place' && state.place === 'trips' && !!LIFE.taiwan;
    twBar.hidden = !showTw;
    if (showTw) {
      const curF = state.taiwanFilter || 'all';
      for (const b of twBar.children) {
        if (b.dataset.filter === curF) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      }
    }
  }
  const wrap = $('time-bars'), chNav = $('time-chapters'), lvNav = $('time-levels');
  if (!wrap) return;
  const ring = state.place === 'year', show = state.mode === 'place' && (state.place === 'days' || ring) && !!LIFE.periods;
  wrap.hidden = !show;
  if (!show) { chNav.hidden = true; return; }
  for (const b of lvNav.children) {
    if (b.dataset.level === (ring ? 'ring' : state.thing?.sameDay ? 'years' : state.timeLevel)) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
  const p = ring ? null : state.timePeriod;
  if (p && p.stops?.length) {
    const seen = [];
    p.stops.forEach((st, i) => {
      const ch = st.raw.chapter || '內容';
      if (!seen.some((x) => x.ch === ch)) seen.push({ ch, firstIdx: i });
    });
    const curCh = p.stops[state.timeStopIdx]?.raw.chapter || '';
    chNav.innerHTML = '';
    for (const item of seen) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = item.ch;
      if (item.ch === curCh) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => goThing(p.stops[item.firstIdx], true));
      chNav.appendChild(b);
    }
    chNav.hidden = false;
  } else if (state.thing?.sameDay) {
    const t = state.thing, { all, shown } = yearsAt(t); chNav.innerHTML = ''; chNav.hidden = all.length < 2;
    for (const p of all) {
      const b = document.createElement('button'), y = p.id.slice(0, 4), on = !yearCols() ? p.id === yearAt(shown) : shown.includes(p); b.type = 'button'; b.dataset.sameYear = y; b.textContent = y; b.setAttribute('aria-label', on ? `${y} 年，正在看` : yearCols() ? `換 ${y} 年上來` : `到 ${y} 年`); if (on) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => swapYear(t, p.id)); chNav.appendChild(b);
    }
  } else {
    const R = ring || state.thing ? null : WORLD?.timeRiver, Y = R ? R.years() : [];
    chNav.hidden = Y.length < 2; chNav.innerHTML = '';
    if (Y.length > 1) for (const y of Y) { // 跨了好幾年：點年份直接到那一年
      const b = document.createElement('button'); b.type = 'button'; b.dataset.year = y; b.textContent = y; b.setAttribute('aria-label', `到 ${y} 年`);
      b.addEventListener('click', () => { WORLD?.timeRiver?.toYear(y, scene3d.reducedMotion); scene3d.lastInputTime = performance.now(); markYear(); }); chNav.appendChild(b);
    }
    state._yearAt = null; markYear();
  }
}
/** 走到哪一年，那一年就亮 */
function markYear() {
  const y = WORLD?.timeRiver?.front()?.raw.start?.slice(0, 4) || null; if (y === state._yearAt) return; state._yearAt = y;
  for (const b of $('time-chapters').querySelectorAll('[data-year]')) if (b.dataset.year === y) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
}

// ── 走進去讀 ──
/** 站在它旁邊、朝它展開的方向看 */
function frameOf(o) {
  if (o.tw) return towerFrame(state.mobile);
  if (o.wk === 'jar') { const [x, z] = [o.x, o.z], y = 24 * Math.PI / 180, f = [-Math.sin(y), -Math.cos(y)], r = [Math.cos(y), -Math.sin(y)], g = state.mobile ? 17 : 16, u = state.mobile ? -3.3 : -8.2; return { yaw: 24, at: [x - f[0] * g - r[0] * u, z - f[1] * g - r[1] * u] }; }
  if (o.place === 'find') return { yaw: 58, at: [-52, 96] };
  if (o.wk === 'use') { const g = state.mobile ? 17 : 15.5; return { yaw: -14, at: [14 + g * .24, 118 + 6] }; }
  const yaw = o.place === 'people' ? 32 : -10, y = yaw * Math.PI / 180, f = [-Math.sin(y), -Math.cos(y)], r = [Math.cos(y), -Math.sin(y)], [x, z] = o.home || [o.x, o.z], g = state.mobile ? 17 : 15.5, u = state.mobile ? -3.2 : -7.9;
  return { yaw, at: [x - f[0] * g - r[0] * u, z - f[1] * g - r[1] * u] };
}
/** 當時怎麼寫的：快讀到才抓，抓到就接在標題底下 */
function loadFlowSay(item) {
  const doc = item.hit?.doc, id = doc ? doc.id : item.src?.id || item.ev?.id, fl = WORLD.flow, put = (say) => { if (fl.items?.includes(item)) { item.say = say; fl.refresh(); scene3d.lastInputTime = performance.now(); } };
  const get = doc ? () => env.loadHit(doc) : item.src ? env.loadSource : env.loadSay; if (!get || !id) return put([]);
  // 來源另外帶回原檔在哪：有的話，右上角才有「開原檔」
  get(id).then((x) => { const text = typeof x === 'string' ? x : x.text; if (item.src && x.raw) Object.assign(item.src, { raw: x.raw, name: x.name }); put(paras(text || item.hit?.say).filter((p) => p !== item.t)); if (fl.at() === item) renderThingNote(); }, () => put([...paras(item.hit?.say), { t: '（這件的原文暫時讀不到）', tone: 'soft' }]));
}
const normSay = (s) => String(s || '').replace(/[\s。！？!?，、；：「」『』（）()—–\-]/g, '');
const periodWhen = (p) => { const r = p.raw; return `${r.level === 'day' ? formatDayHeading(r.start || r.id) : r.label}${typeof r.score === 'number' ? `　${r.level === 'day' ? '幸福' : '幸福均'} ${Math.round(r.score)}` : ''}`; };
/** 日記裡附的圖：縮到螢幕看得清楚就好，不去紙底：天空很白的照片會被當成紙、整張反白。讀不到就換成一句話，不留一塊空白 */
function dayPic(m) {
  return env.loadPhoto(m.src).then((b) => {
    const max = Math.max(160, b.width), lit = (x) => ({ ...toLight(x, true), max }), k = // 小圖不放大到糊掉
      Math.min(1, 1400 / Math.max(b.width, b.height)); if (k === 1) return lit(b);
    const cv = document.createElement('canvas'); cv.width = Math.round(b.width * k); cv.height = Math.round(b.height * k); cv.getContext('2d').drawImage(b, 0, 0, cv.width, cv.height); b.close?.(); return lit(cv);
  }).catch((e) => {
    const fl = WORLD.flow, item = fl.items?.find((x) => x.say?.some((p) => p.pic === m)); if (item) { item.say = item.say.map((p) => (p.pic === m ? { t: '（這張圖讀不到）', tone: 'soft' } : p)); fl.refresh(); scene3d.lastInputTime = performance.now(); } throw e;
  });
}
/** 走進一天：整天的內容排在水面上，那天的浪留在遠處。已經開著同一天就只移到那一段 */
function openDay() {
  const p = state.timePeriod, i = state.timeStopIdx, fl = WORLD.flow, f = state._phraseFocus, sig = [p.key, state.mobile, f?.phrase, p.stops.map((s) => `${s.raw.id}${(s.raw.say || []).length}`).join()].join('|');
  if (fl.on?.sig === sig) { if (fl.at()?.i !== i) fl.jump(i); return; }
  const o = dayFlow(p, riverAt(0), state.mobile, { when: periodWhen(p), same: normSay, hit: f && f.periodId === p.periodId ? { i, t: f.matchedSentence || '' } : null });
  fl.open({ ...o, sig, onAt: onFlowAt, pic: dayPic }, !state.mobile, `s${i}`);
}
/** 內容後到：接著打開，鏡頭還沒到讀的位置才飛過去 */
function showDay() { const was = WORLD.flow.on; openDay(); if (was) return; const cam = WORLD.flow.camera(); scene3d.placeCam = cam; scene3d.defaultCam = scene3d.getDefaultCamera(); flyFar(cam, 900); }
function onDayAt(item) {
  const st = item.stop; if (state.thing === st || state.timePeriod !== st.parentPeriod) return void renderThingNote();
  state.thing = st; state.timeStopIdx = st.stopIdx; state._userSteppedStop = true; WORLD.sel = st; if (WORLD.timeRiver) WORLD.timeRiver.activeStopIdx = st.stopIdx;
  const b = `#time/${st.periodLevel}/${encodeURIComponent(st.periodId)}`; history.replaceState(history.state, '', st.stopIdx ? `${b}/${st.raw?.id ? encodeURIComponent(st.raw.id) : st.stopIdx}` : b); syncTimeBars(); renderThingNote();
}
// ── 歷年今天：同一個月日，一年一道水並排 ──
const YEARS = new Map(), yearsHash = (md) => `#time/day/~years/${md}`, mdText = (md) => `${+md.slice(0, 2)} 月 ${+md.slice(3)} 日`;
function yearsThing(md) { let t = YEARS.get(md); if (!t) { t = { place: 'days', sameDay: true, id: md, key: `years/${md}`, full: `歷年的 ${mdText(md)}`, text: '', x: 0, y: 0, z: 0, h: 1, raw: {}, pick: null }; YEARS.set(md, t); } return t; }
/** 一次放得下幾年；0＝上下排，全部都放 */
const yearCols = () => (state.mobile ? 0 : innerWidth >= 1266 ? 3 : innerWidth >= 1020 ? 2 : 0);
function yearsAt(t) {
  const all = sameDays(LIFE.periods?.day, t.id), n = yearCols(); if (!n) return { all, shown: [...all].reverse() };
  const newest = all[all.length - 1]; if (newest && !t.pick && !newest.detailLoaded && !newest.loadError) return { all, shown: [newest] }; // 最新那年的日報引到哪幾年，看了才知道
  const ids = all.map((p) => p.id), pick = (t.pick || pickDays(ids, n, quotedDays(newest?.stops))).filter((d) => ids.includes(d)).slice(-n); return { all, shown: all.filter((p) => pick.includes(p.id)) };
}
/** 上下排時，眼前是哪一年 */
function yearAt(shown) { const id = WORLD?.flow.on?.key === `years/${state.thing.id}` ? WORLD.flow.at()?.id : null; return shown.some((p) => p.id === id) ? id : shown[0]?.id; }
/** 換一年上來：最久沒換的那一年讓開；已經在看的就不動（上下排時移到那一年） */
function swapYear(t, id) {
  const { shown } = yearsAt(t), n = yearCols(); if (!n) { const i = WORLD.flow.items.findIndex((x) => x.id === id); if (i >= 0) WORLD.flow.jump(i); scene3d.lastInputTime = performance.now(); return; }
  if (shown.some((p) => p.id === id)) return; const now = t.pick || (shown.length < n ? pickDays(yearsAt(t).all.map((p) => p.id), n) : shown.map((p) => p.id)); /* 最新那年還沒讀到，先照近的排 */ t.pick = now.includes(id) ? now : [...now.slice(now.length >= n ? 1 : 0), id]; openYears(); syncTimeBars(); renderThingNote();
}
function openYears() {
  const t = state.thing, { all, shown } = yearsAt(t), fl = WORLD.flow, cols = yearCols();
  const Y = shown.map((p) => ({ id: p.id, label: p.id.slice(0, 4), wd: `星期${'日一二三四五六'[new Date(`${p.id}T00:00:00Z`).getUTCDay()]}`, state: p.loadError ? '這一天暫時讀不到。' : p.detailLoaded ? '' : '正在翻那一天…', text: p.detailLoaded ? sameDayText(p) : null }));
  const sig = [t.key, cols, all.length > 0, !!state._listsReady, ...Y.map((y) => `${y.id}${y.state}${y.text ? y.text.rows.map((r) => r.t).join() : ''}`)].join('|');
  if (fl.on?.sig !== sig) { const same = fl.on?.key === `years/${t.id}`, cur = same ? fl.at() : null, was = same ? fl.goal : 0, off = cur ? fl.s - cur.q : 0, to = cur ? was - cur.q : 0; fl.open({ ...yearsFlow(Y, riverAt(0), state.mobile, { md: t.id, cols: cols ? Y.length : 0, wait: !state._listsReady }), sig, onAt: (x) => { if (!yearCols()) { t.last = x?.day || t.last; syncTimeBars(); } renderThingNote(); } }, !state.mobile, cur?.id ?? t.last ?? null); if (same && fl.cols) fl.s = fl.goal = Math.min(was, fl.max); else if (cur) { const n = fl.items.find((x) => x.id === cur.id); if (n) { fl.s = clamp(n.q + off, 0, fl.max); fl.goal = clamp(n.q + to, 0, fl.max); } } /* 別的年份讀到了：眼前這一行不動 */ scene3d.lastInputTime = performance.now(); }
  const need = shown.filter((p) => !p.detailLoaded && !p.loading && !p.loadError); if (need.length) queueMicrotask(() => { for (const p of need) env.loadPeriodDetail?.('day', p.id, false); });
}
function stepYears(n) { const t = yearsThing(stepMonthDay(state.thing.id, n)), h = yearsHash(t.id); history.replaceState(history.state, '', h); routing = true; try { env.onRoute(h); } finally { routing = false; } state.thing = t; state.viewAt = t.id; applyMode({ preserveCamera: true }); }
function renderYearsNote(el) {
  const t = state.thing, { all, shown } = yearsAt(t), now = taipeiToday(), fail = shown.filter((p) => p.loadError), this_ = all.some((p) => p.id.slice(0, 4) === now.slice(0, 4));
  const H = [`<div class="tn-when">歷年今天</div><h2>${mdText(t.id)}</h2>`]; if (all.length) H.push(`<p>${all.length === 1 ? '只有一年寫過這一天。' : `寫過 ${all.length} 年${shown.length < all.length ? `，這裡並排 ${shown.length} 年；點下面的年份換別年上來` : ''}。`}</p>`);
  if (!state._listsReady && !this_) H.push('<div class="tn-cap">正在翻以前的日子…</div>'); else if (!this_ && t.id <= now.slice(5)) H.push('<div class="tn-cap">今年的這一天還沒有寫下來</div>'); else if (!this_) H.push('<div class="tn-cap">今年的這一天還沒到</div>');
  el.innerHTML = `<div class="tn-body">${H.join('')}</div><div class="tn-links"></div><div class="tn-nav"></div>`;
  const mk = (box, text, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.addEventListener('click', fn); el.querySelector(box).appendChild(b); };
  if (!state.mobile) for (const p of shown) mk('.tn-links', `讀 ${p.id.slice(0, 4)} 年那天 ›`, () => navigateSeaHash(`#time/day/${p.id}`), 'is-case');
  if (fail.length) mk('.tn-links', '再試一次', () => { for (const p of fail) env.loadPeriodDetail?.('day', p.id, true); }, 'is-case'); if (!el.querySelector('.tn-links').childElementCount) el.querySelector('.tn-links').remove();
  mk('.tn-nav', '‹ 前一天', () => stepYears(-1)); mk('.tn-nav', '後一天 ›', () => stepYears(1)); mk('.tn-nav', '回到日子', leaveThing);
  el.hidden = false; thingNote.key = 'flow'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight;
}
function onFlowAt(item) {
  if (item?.stop) return onDayAt(item);
  if (!item || !state.view) return; const h = viewHash(state.thing, state.view, item.id);
  if (window.location.hash !== h) history.replaceState(history.state, '', h);
  state.viewAt = item.id; renderThingNote();
}
const viewHash = (t, view, at) => { const o = t.owner || t, b = o.tw === 'self' ? '#sea/tower' : `#sea/${o.place}/${encodeURIComponent(o.id)}`; return view ? `${b}/~${view}${at ? `/${encodeURIComponent(at)}` : ''}` : b; };
function goView(t, view, at = null) {
  if (!t) return; const o = t.owner || t, h = viewHash(o, view, at); stopAutoSail(); clearPhraseState();
  const same = state.mode === 'place' && state.thing && (state.thing.owner || state.thing) === o;
  state.mode = 'place'; state.place = o.place; state.timePeriod = null; state.thing = o; state.view = view || null; state.viewAt = at;
  if (same && state._viewed === o) history.replaceState(history.state, '', h); else pushHash(h);
  state._viewed = o; applyMode();
}
/** 走進去之後點到水面上的一行 */
function tapLine(l) {
  if (state.thing?.sameDay) { if (l.item.day) navigateSeaHash(`#time/day/${l.item.day}`); return; }
  const fl = WORLD.flow, i = fl.items.indexOf(l.item); if (l.pic) { fl.big = fl.big === l ? null : l; scene3d.lastInputTime = performance.now(); return; } if (l.part?.go) return goThing(l.part.go);
  fl.sel = l; if (l.item !== fl.at()) fl.jump(i); renderThingNote(); scene3d.lastInputTime = performance.now();
}
/** 從「今天」的短句點進來：說清楚對到哪一段，或沒有對到 */
function dayPhrase(item) {
  const p = item.stop.periodId, f = state._phraseFocus, m = state._phraseMiss;
  return [...(f && f.periodId === p && f.stopId === (item.stop.raw.id || null) ? [{ t: `對應「${f.phrase}」` }] : []), ...(m && m.periodId === p && !item.i ? [{ t: `這天日報找不到與「${m.phrase}」對應的段落，先停在這天的開頭`, miss: true }] : [])];
}
function renderFlowNote(el) {
  const fl = WORLD.flow, item = fl.at(), t = state.thing;
  const api2 = { isle: (k) => { const i = ARCH.islandByKey.get(k); return i && { name: i.name, go: () => navigateToIsle(i.harbourId, i.stopId) }; }, goThing, goView, findDay: (d) => { const p = d && WORLD?.timeRiver?.meta?.periodMap?.get(`day/${d}`); return p && !p.missing ? p : WORLD?.byKey.get(`days/${d}`) || null; }, speak: speakHere, write: writeOnWater, claim: judgeClaim, goSea: navigateSeaHash, when: periodWhen, phrase: dayPhrase, file: async (f) => { const err = await env.openFile(f); if (err) seaSays(err); }, says: seaSays, redo: renderThingNote, talk: env.talk };
  const N = flowNote({ thing: t, view: state.view, item, n: fl.items.length, esc, longDate, WORLD, api: api2 });
  el.innerHTML = `<div class="tn-body">${N.html}</div><div class="tn-act"></div><div class="tn-links"></div><div class="tn-nav"></div>`;
  const mk = (box, [text, fn], cls = '', on = true) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.disabled = !on; b.addEventListener('click', fn); el.querySelector(box).appendChild(b); };
  if (item?.stop?.periodLevel === 'day') { const md = item.stop.periodId.slice(5); if (sameDays(LIFE.periods?.day, md).length > 1) N.links.push([`歷年的 ${mdText(md)} ›`, () => navigateSeaHash(yearsHash(md))]); }
  for (const a of N.acts) mk('.tn-act', a); for (const l of N.links) { if (!l[2]) { mk('.tn-links', l, 'is-case'); continue; } const a = document.createElement('a'); a.textContent = l[0]; a.href = l[2]; a.target = '_blank'; a.rel = 'noopener noreferrer'; el.querySelector('.tn-links').appendChild(a); }
  if (!N.acts.length) el.querySelector('.tn-act').remove();
  if (item?.stop) {
    const P = WORLD.timeRiver?.meta.byLevel[item.stop.periodLevel] || [], i = P.findIndex((x) => x.id === item.stop.parentPeriod.id), u = { day: '天', week: '週', month: '月', quarter: '季', year: '年' }[t.periodLevel];
    mk('.tn-nav', ['‹ 前一段', () => fl.step(-1)], '', item.i > 0); mk('.tn-nav', ['後一段 ›', () => fl.step(1)], '', item.i < fl.items.length - 1); mk('.tn-nav', [`‹ 前一${u}`, () => stepPeriod(1)], '', i < P.length - 1); mk('.tn-nav', [`後一${u} ›`, () => stepPeriod(-1)], '', i > 0); mk('.tn-nav', ['回到日子', leaveThing]);
    el.hidden = false; thingNote.key = 'flow'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight; return;
  }
  mk('.tn-nav', ['‹ 前一個', () => fl.step(-1)], '', item?.i > 0); mk('.tn-nav', ['後一個 ›', () => fl.step(1)], '', item?.i < fl.items.length - 1); mk('.tn-nav', [`回到${(t.owner || t).wk === 'jar' ? '瓶子' : (t.owner || t).wk === 'case' ? '這趟船' : (t.owner || t).wk === 'use' ? '這道海流' : t.star ? '這份做法' : (t.owner || t).full}`, leaveThing]);
  el.hidden = false; thingNote.key = 'flow'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight;
}
/** 直接在水面上寫字：那一行就地變成可以打字，Enter 送出、Esc 放棄 */
function writeOnWater(item, how) {
  const fl = WORLD.flow, L = (fl.see || []).filter((l) => l.item === item && l.box && !l.head), last = L[L.length - 1], first = L[0]; if (!first) return;
  const c = item.claim, px = (first.box.bottom - first.box.top) * .68;
  inkAt({ x: first.box.left + 12, y: how === 'edit' ? first.box.top : last.box.bottom + 2, w: Math.min(innerWidth - first.box.left - 24, fl.W * (first.box.right - first.box.left) / first.w), size: px, text: how === 'edit' ? c.now || c.t : '', hide: how === 'edit' ? item : null, hint: how === 'edit' ? '改好按 Enter' : '寫下要補的一句，按 Enter' }, (text) => {
    const topic = state.thing.id, was = { now: c.now, wrong: c.wrong };
    if (how === 'edit') { if (text === (c.now || c.t)) return; if (text === c.t) delete c.now; else c.now = text; void keepOr(text === c.t ? env.claimAct?.(topic, c.id, 'undo') : env.claimAct?.(topic, c.id, 'edit', text), () => putBack(c, was)); }
    else { const P = state.thing.raw.know.parts, at = P.indexOf(c), n = { k: c.k, t: text, id: `mine-${Date.now()}`, mine: true }; P.splice(at + 1, 0, n); state.viewAt = n.id; void keepOr(env.claimAct?.(topic, c.id, 'add', text), () => { const i = P.indexOf(n); if (i >= 0) P.splice(i, 1); if (state.viewAt === n.id) state.viewAt = c.id; }); }
    reopenFlow();
  });
}
function judgeClaim(item, how) { const c = item.claim, was = { now: c.now, wrong: c.wrong }; if (how === 'wrong') c.wrong = true; else { delete c.wrong; delete c.now; } void keepOr(env.claimAct?.(state.thing.id, c.id, how), () => putBack(c, was)); reopenFlow(); }
const putBack = (c, was) => { for (const k of ['now', 'wrong']) if (was[k] === undefined) delete c[k]; else c[k] = was[k]; };
/** 先照你說的改，存不進去就放回原樣，並在海上說為什麼 */
async function keepOr(p, undo) {
  let err = null; try { err = await p; } catch { err = '沒有連上，等一下再試'; } if (!err || ctl.signal.aborted) return !err;
  undo(); seaSays(`沒有存成：${err}`); if (state.view && WORLD?.flow.on) reopenFlow(); else renderThingNote(); return false;
}
let saysTimer = 0;
function seaSays(text) { if (state.tie) return; const el = $('tie-hint'); el.textContent = text; clearTimeout(saysTimer); saysTimer = setTimeout(() => { if (!state.tie && el.textContent === text) el.textContent = ''; }, 7000); }
function reopenFlow() { const fl = flowOf(state.thing, state.view, { life: LIFE, world: WORLD, frameOf }); WORLD.flow.open({ ...fl, load: loadFlowSay, onAt: onFlowAt }, !state.mobile, state.viewAt); WORLD.flow.was = null; renderThingNote(); scene3d.lastInputTime = performance.now(); }
/** 一支筆：在海上某個位置打字 */
function inkAt({ x, y, w, size, text, hint, hide, center }, done) {
  const box = $('ink'), a = box.querySelector('textarea'), h = box.querySelector('.ink-hint'); size = clamp(size, 18, 40);
  box.hidden = false; a.value = text; a.placeholder = hint; h.textContent = text ? hint : ''; box.classList.toggle('is-center', !!center);
  Object.assign(box.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, width: `${Math.round(w)}px`, fontSize: `${size.toFixed(1)}px` }); if (WORLD) WORLD.flow.hide = hide || null;
  const fit = () => { a.style.height = 'auto'; a.style.height = `${a.scrollHeight}px`; }, end = (ok) => { if (box.hidden) return; const v = a.value.replace(/\s+/g, ' ').trim(); box.hidden = true; if (WORLD) WORLD.flow.hide = null; a.oninput = a.onkeydown = a.onblur = null; scene3d.lastInputTime = performance.now(); if (ok && v) done(v); };
  a.oninput = fit; a.onkeydown = (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); end(false); } }; a.onblur = () => { if (!a.value.trim() || a.value === text) end(false); }; fit(); a.focus(); a.setSelectionRange(a.value.length, a.value.length); scene3d.lastInputTime = performance.now();
}

// ── 燈塔 ──
function renderTowerNote(el) {
  const D = LIFE.tower, t = state.thing?.tw && state.thing.tw !== 'self' ? state.thing : null, tab = WORLD?.towerTab || 'all'; if (!D || !WORLD?.tower) { el.hidden = true; return; }
  const mk = (box, text, fn, on = true, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.disabled = !on; b.addEventListener('click', fn); el.querySelector(box).appendChild(b); }, byId = (id) => WORLD.byKey.get(`tower/${id}`), put = (h) => { el.innerHTML = `<div class="tn-body">${h}</div><div class="tn-act"></div><div class="tn-links"></div><div class="tn-nav"></div>`; };
  if (t) {
    const N = towerNote(t, { esc, D }); put(N.html);
    for (const [text, to, href] of N.links) { if (href) { const a = document.createElement('a'); a.textContent = text; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; el.querySelector('.tn-links').appendChild(a); } else { const q = byId(to) || (to && WORLD.peek(to)); if (q) mk('.tn-links', text, () => goThing(q), true, 'is-case'); else if (to?.startsWith('#')) mk('.tn-links', text, () => navigateSeaHash(to), true, 'is-case'); } }
    if (t.tw === 'repo') { if (state.sortRepo === t.raw.id) for (const d of D.repos.domains) { if (d.id !== t.raw.domain && !d.loose) mk('.tn-act', d.t, () => { const r = t.raw, was = r.domain, move = (to) => { r.domain = to; const here = state.thing?.key === `tower/r-${r.id}`; THINGS = WORLD.updateTower(LIFE); if (here) goThing(WORLD.byKey.get(`tower/r-${r.id}`), true); }; state.sortRepo = null; move(d.id); void keepOr(env.setRepoDomain?.(r.id, d.id), () => move(was)); }); } else mk('.tn-act', '搬到別區', () => { state.sortRepo = t.raw.id; renderThingNote(); }); }
    if (t.tw === 'oil' && t.raw.refresh) mk('.tn-act', '現在再看一次剩多少', async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = '正在看…'; const v = await env.refreshOil?.(t.raw.id).catch(() => null); if (v) { Object.assign(t.raw, v); t.text = oilText(t.raw); WORLD.appendAtlas([t]); renderThingNote(); } else b.textContent = '暫時看不到'; });
    const L = neighbours(t), i = L.indexOf(t); mk('.tn-nav', '‹ 前一個', () => stepThing(-1), i > 0); mk('.tn-nav', '後一個 ›', () => stepThing(1), i < L.length - 1); mk('.tn-nav', `回到${TOWER_TABS.find((x) => x[0] === tab)[1]}`, leaveThing);
  } else {
    put(`${tab === 'all' ? `<div class="tn-when">${esc(D.now)}</div>` : ''}<h2>${esc(tab === 'all' ? towerSay(D, tab) : TOWER_TABS.find((x) => x[0] === tab)[1])}</h2>${tab === 'all' ? '<p>塔身是知識怎麼一層層變成光，水面是一天的班表，浮標是送來的資料，外海的蚵棚是倉庫。</p>' : `<p>${esc(towerSay(D, tab))}</p>`}`);
    const bad = WORLD.tower.M.things.filter((x) => x.raw.level === 'warn' || x.raw.level === 'crit' || x.raw.ok === false); for (const x of (tab === 'all' ? bad : bad.filter((q) => tabOf(q) === tab)).slice(0, 4)) mk('.tn-links', `${x.full}：${x.raw.reason || '要看一下'} ›`, () => goThing(x), true, 'is-warn');
    if (state.view === 'talk') { // 還沒說過話：從這裡開口
      put(`<h2>跟 HERMES 說</h2><p>${D.partial ? '正在拿之前的對話…' : '還沒有說過話。想問什麼、要它做什麼，直接說。'}</p><div class="tn-cap">它能直接刪檔、改設定、重啟服務，不會每一步都問你。重要的事先講清楚範圍</div>`); mk('.tn-act', '說一句', speakHere);
    } else if (tab === 'all' && D.stale && !D.partial) el.querySelector('h2').insertAdjacentHTML('afterend', `<p>${esc(D.stale)}</p>`);
    if (tab === 'all' && state.view !== 'talk' && env.backup) mk('.tn-act', '匯出一份備份', async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = '正在準備…'; const err = await env.backup(); b.disabled = false; b.textContent = err ? '再試一次' : '備份存好了'; if (err) seaSays(`沒有存成：${err}`); });
  }
  for (const c of ['.tn-act', '.tn-links', '.tn-nav']) { const b = el.querySelector(c); if (b && !b.childElementCount) b.remove(); }
  el.hidden = false; thingNote.key = 'tower'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight;
}
/** 說一句給 HERMES，回話來了就叫 redraw。第一次帶著正在等的那一句 */
async function sendTalk(text, redraw) {
  const L = LIFE.tower?.talk || [], id = Date.now(), [head, ...rest] = text.split('\n'), wait = { id: `a${id}`, d: LIFE.now, who: 'hermes', t: '正在送出…', say: '', busy: true }; L.push({ id: `q${id}`, d: LIFE.now, who: 'me', t: head, say: rest.join('\n') }, wait); redraw(wait);
  // 回話一段一段來：最多每 0.6 秒重排一次，讀到別句去了就不拉回來
  let timer = 0; const show = () => { timer = 0; if (!ctl.signal.aborted) redraw(); }, on = (r) => { Object.assign(wait, { t: r.t, say: [r.doing && `正在做：${r.doing}`, r.approval && `它想執行：${r.approval.command}`, r.approval?.description, r.say].filter(Boolean).join('\n'), ask: !!r.approval, busy: !r.done, fail: !!r.failed }); if (r.done || r.approval) { clearTimeout(timer); show(); } else if (!timer) timer = setTimeout(show, 600); };
  try { wait.busy = true; const run = await env.hermes(text, on), { answer, stop } = run; wait.run = Object.assign(run, { answer: (ok) => { if (!ok) wait.no = true; return answer(ok); }, stop: () => { wait.no = true; return stop(); } }); } catch (e) { wait.busy = false; wait.fail = true; wait.t = '這句沒有送出去'; wait.say = e?.message || '等一下再說一次'; show(); }
}
/** 想法的狀態也走同一串對話：在想法旁邊送，回話寫在同一個地方 */
const ideaTalk = { openTalk: () => navigateSeaHash('#sea/tower/~talk'), send: (text, on) => { let w = null; return sendTalk(text, (wait) => { w ||= wait; on(w); if (state.textView) { if (textRoute().place === 'tower') renderTextView(); } else if (state.view === 'talk' && WORLD?.flow.on) reopenFlow(); }); },
  sized: () => { const el = $('thing-note'); if (!el.hidden && /^(ideas|spend)\//.test(thingNote.key || '')) { thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight; } } };
/** 對著海說一句，回話從遠處漂過來 */
function speakHere() {
  const W = innerWidth, w = Math.min(620, W - 40); inkAt({ x: state.mobile ? 20 : W * .5 - w / 2, y: innerHeight - (state.mobile ? 170 : 150), w, size: 22, text: '', hint: '想問什麼、要它做什麼，按 Enter' }, (text) => sendTalk(text, (wait) => { if (wait) state.viewAt = wait.id; if (state.view === 'talk') reopenFlow(); }));
}
// ── 報告：瓶子打開，裡面寫的東西順著水流出來 ──
let openDoc = null;
function syncReport() {
  const t = state.view === 'read' && state.thing?.wk === 'jar' ? state.thing : null; if (openDoc === t) return;
  if (openDoc) { openDoc.raw.doc?.close?.(); openDoc.raw.doc = null; } openDoc = t; if (!t) return;
  const D = t.raw.doc = { items: null }; Promise.resolve(env.loadReport(t.raw)).then((x) => readReport(x.html, !state.mobile)).then((R) => { if (openDoc !== t) return R.close(); Object.assign(D, R, { items: reportItems(R, t.raw, paras) }); applyMode({ preserveCamera: true }); }, () => { D.failed = true; if (openDoc === t) renderThingNote(); });
}
// ── 找東西：找到的一件件排在水上 ──
const FOUND = new Map();
function findThing(q) {
  let t = FOUND.get(q); if (t) return t; t = { place: 'find', id: q, key: `find/${q}`, full: `找「${q}」`, text: '', x: 0, y: 0, z: 0, h: 1, raw: { res: null } }; FOUND.set(q, t);
  Promise.resolve(env.search?.(q)).then((r) => { t.raw.res = r || { hits: [], kinds: [], months: [] }; }, () => { t.raw.res = { hits: [], kinds: [], months: [], failed: true }; setTimeout(() => FOUND.delete(q), 3000); }).then(() => { if (state.textView) renderTextView(); else if (state.thing === t) applyMode({ preserveCamera: true }); });
  return t;
}
function goFind(q) { if (!q) return; clearSearch(); goView(findThing(q), 'all'); }

/** 遠的地方先升高、看得到整片海，再降下去；近的直接過去 */
function flyFar(cam, ms) {
  const c = scene3d.cam.target, d = Math.hypot(cam.target[0] - c[0], cam.target[2] - c[2]);
  scene3d.flyTo({ ...cam, arc: d > 45 ? Math.min(58, d * 0.24) : 0 }, ms || clamp(950 + d * 6.2, 950, 2500));
}

function placeCamera(k) {
  if (k === 'days' && LIFE.periods) {
    return daysCamera(riverAt(0), state.mobile);
  }
  if (k === 'ideas' && WORLD?.board && boardMode(state.ideaFilter)) return boardCam(state.mobile);
  const p = PLACES[k];
  return state.mobile ? p.tall : p.cam;
}

function thingCamera(t) {
  if (t.tw) return towerCamera(WORLD?.towerTab || 'all', !state.mobile, t) || placeCamera('tower');
  if (t.wk === 'moon') return placeCamera('sun');
  if (t.cg) return cargoCamera(t, !state.mobile);
  if (WORLD?.board?.open.has(t)) return ideaOpenCam(state.mobile);
  if ((t.star || t.wk === 'wstop') && !state.view) { const c = wayCamera(t, ARCH, !state.mobile); if (c) return c; }
  const opened = (t.wk || (t.star && WORLD?.wake?.meta.knows.has(t)) || (t.place === 'people' && WORLD?.wake?.meta.meets.has(t))) && wakeCamera(t, !state.mobile, state.view);
  if (opened) return opened;
  const wide = !state.mobile, base = placeCamera(t.place), photo = !!t.photo;
  if (t.isStop || t.isPeriod) return daysCamera(riverAt(0), state.mobile);
  if (t.mind === 'ins') return base; // 鏡頭不動，星自己排開
  if (t.place === 'heart') { // 眼睛往那顆星升過去，星在畫面左上、字在右邊
    const d = [t.x - EYE[0], t.y - EYE[1], t.z - EYE[2]], l = Math.hypot(...d), go = t.mind === 'face' ? 70 : t.mind === 'rule' ? 120 : 105, e = d.map((v, i) => EYE[i] + v / l * go);
    const near = lookCam(e, Math.atan2(-d[0], -d[2]) * 180 / Math.PI - (wide ? 9 : 0), Math.asin(d[1] / l) * 180 / Math.PI - (wide ? (t.mind === 'ins' ? 6 : 1) : 13));
    return near;
  }
  if (t.back) { // 整條光弧都要框得到：由它的長度決定站多遠
    const xs = t.span.map((q) => q[0]), zs = t.span.map((q) => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2, len = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const yaw = 14, r = yaw * Math.PI / 180, D = clamp(len * (wide ? 1.75 : 2.3), 30, 150), side = wide ? D * .24 : 0;
    return { yaw, pitch: wide ? 17 : 24, dist: D, target: [mx + Math.cos(r) * side, wide ? 0 : -D * .16, mz - Math.sin(r) * side] };
  }
  if (t.place === 'ahead') {
    const yaw = 82, r = yaw * Math.PI / 180, side = wide ? 4.4 : 0, drop = wide ? 0 : -2.6;
    return { yaw, pitch: wide ? 13 : 20, dist: wide ? 15 : 17, target: [t.x + Math.cos(r) * side, 1.3 + drop, t.z - Math.sin(r) * side] };
  }
  if (t.reef) return { yaw: 0, pitch: wide ? 40 : 46, dist: wide ? 15 : 17, target: [t.x + (wide ? 3.4 : 0), 0.15, t.z + (wide ? 0 : 3)] };
  if (t.bird) return { ...base, pitch: 4, dist: 15 * Math.max(1, t.size / .42), target: [t.bx + (wide ? 4 * t.size / .42 : 0), t.by - (wide ? 1 : 3.4) * t.size / .42, t.bz ?? t.z] };
  if (t.ridge) return { yaw: -31.8, pitch: wide ? 6 : 9, dist: wide ? 72 : 78, target: [t.x + (wide ? 0.85 * 9 : 0), wide ? 2 : 3, t.z + (wide ? 0.526 * 9 : 0)] };
  if (t.twPlace) {
    const yaw = 10, r = yaw * Math.PI / 180, side = wide ? 3.2 : 0;
    return { yaw, pitch: wide ? 22 : 28, dist: wide ? 15 : 19, target: [t.x + Math.cos(r) * side, Math.max(0.8, t.y + 0.5), t.z - Math.sin(r) * side] };
  }
  if (t.twStop) {
    const yaw = 10, r = yaw * Math.PI / 180;
    const side = wide ? 2.55 : 0;
    const baseY = Math.max(0.45, t.y + 0.25);
    const targetY = wide ? (baseY + 2.1) : (baseY + 1.25);
    return { yaw, pitch: wide ? 8 : 9, dist: wide ? 12.2 : 11.8, target: [t.x + Math.cos(r) * side, targetY, t.z - Math.sin(r) * side] };
  }
  if (t.twWork || t.twWish) {
    const yaw = 12, r = yaw * Math.PI / 180, side = wide ? 3.4 : 0;
    return { yaw, pitch: wide ? 17 : 22, dist: wide ? 16.5 : 20, target: [t.x + Math.cos(r) * side, 0.9, t.z - Math.sin(r) * side + 1.4] };
  }
  if (t.coralPart || t.coralCardio) {
    const yaw = -31.8, r = yaw * Math.PI / 180, side = wide ? 3.0 : 0;
    return { yaw, pitch: wide ? 24 : 32, dist: wide ? 13.5 : 17, target: [t.x + Math.cos(r) * side, 0.9, t.z - Math.sin(r) * side] };
  }
  const dist = photo ? (wide ? 11.5 : 17) : (wide ? 13 : 15), pitch = photo ? 7 : wide ? 10 : 20;
  const yaw = t.place === 'days' ? 176 : base.yaw, r = yaw * Math.PI / 180, side = wide ? (photo ? 2.9 : 3.8) : 0, drop = wide ? 0 : (photo ? -2.6 : -2.9);
  return { yaw, pitch, dist, target: [t.x + Math.cos(r) * side, (photo ? 2.7 : 1.5) + drop, t.z - Math.sin(r) * side] };
}

function enterPlace(immediate, keep) {
  if (!scene3d) return;
  scene3d.setActiveVoyage(null, null, 0);
  scene3d.selectedIsleKey = null;
  scene3d.markIslandStateDirty();
  if (WORLD?.timeRiver) {
    if (state.place === 'days') {
      if (state.timePeriod) WORLD.timeRiver.setBranch(state.timePeriod, state.timeStopIdx);
      else {
        const focusP = state._timeFocusPeriod || (state.thing?.isPeriod ? state.thing : null);
        state._timeFocusPeriod = null;
        WORLD.timeRiver.setBranch(null, 0);
        WORLD.timeRiver.setLevel(state.timeLevel || 'day', immediate || reducedMotion, focusP);
      }
    } else {
      WORLD.timeRiver.setBranch(null, 0);
    }
  }
  if (WORLD?.taiwan && state.place === 'trips') {
    if (state.thing?.twWork || state.thing?.twWish) {
      state.taiwanFilter = 'works';
      WORLD.taiwan.setFilter('works');
    } else if (state.thing && !WORLD.taiwan.matchesFilter(state.thing)) {
      state.taiwanFilter = 'all';
      WORLD.taiwan.setFilter('all');
    }
    syncTimeBars();
  }
  if (WORLD && state.thing) { WORLD.openWake(state.thing); THINGS = WORLD.things; }
  if (WORLD) { WORLD.sel = state.thing; WORLD.mindFilter = state.mindFilter; WORLD.ideaFilter = state.ideaFilter; }
  if (WORLD) { WORLD.view = state.view; WORLD.towerTab = state.place !== 'tower' ? 'all' : state.thing && state.thing.tw !== 'self' ? tabOf(state.thing) : state.view || 'all'; }
  syncReport();
  const day = WORLD && state.place === 'days' && state.timePeriod?.stops?.length, fl = day ? null : WORLD && state.view && state.thing && !state.thing.sameDay ? flowOf(state.thing, state.view, { life: LIFE, world: WORLD, frameOf }) : null;
  if (WORLD && state.thing?.sameDay) openYears(); else if (day) openDay(); else if (fl?.items.length) WORLD.flow.open({ ...fl, load: loadFlowSay, onAt: onFlowAt }, !state.mobile, state.viewAt); else WORLD?.flow.close();
  const cam = WORLD?.flow.on ? WORLD.flow.camera() : state.thing ? thingCamera(state.thing) : placeCamera(state.place);
  scene3d.placeCam = cam;
  scene3d.defaultCam = scene3d.getDefaultCamera();
  if (immediate) scene3d.setCamera(cam); else flyFar(cam, keep ? 900 : 0);
  renderThingNote();
  const hint = $('cam-hint');
  if (hint) hint.textContent = state.place === 'ideas' && !state.thing && boardMode(state.ideaFilter) ? '滾輪往前走・點一盞燈，請它到前面' : state.place === 'days' ? (state.thing?.sameDay ? '左右鍵換一天・點一年就讀那一天' : state.thing ? '滾輪往下讀・左右鍵換一段' : '滾輪往以前走・點一道浪讀那一段日子') : state.thing ? '滾輪／左右鍵換站・拖曳旋轉' : '拖曳旋轉・右鍵平移・滾輪遠近';
}

function goPlace(k) {
  stopAutoSail(); clearSearch(); clearPhraseState();
  state._invalidPeriodNotice = null;
  state._routeStop = null;
  state.allCasesOpen = false; state.caseName = state.isleHarbourId = state.isleStopId = null;
  if (k === 'heart') state.mindFilter = 'all';
  if (k === 'ideas') state.ideaFilter = 'all';
  state.mode = 'place'; state.place = k; state.thing = null; state.timePeriod = null; state.timeStopIdx = 0;
  pushHash(k === 'today' ? '#' : (k === 'days' && LIFE.periods ? `#time/${state.timeLevel || 'day'}` : `#sea/${k}`));
  applyMode();
}

function goTimeLevel(newLevel) {
  if (!LIFE.periods || !LEVEL_BY_ID[newLevel]) return;
  stopAutoSail(); clearSearch(); clearPhraseState();
  state._invalidPeriodNotice = null;
  let curDate = state.timePeriod?.d || state.thing?.d || null;
  if (!curDate && state.place === 'days' && WORLD?.timeRiver && scene3d) {
    const closest = WORLD.timeRiver.findClosestPeriod(scene3d.cam.target);
    if (closest) curDate = closest.raw.end || closest.raw.start;
  }
  let focusP = null;
  if (curDate && WORLD?.timeRiver) {
    const targetP = WORLD.timeRiver.findContainingPeriod(newLevel, curDate);
    if (targetP) {
      focusP = targetP;
    }
  }
  state.mode = 'place'; state.place = 'days'; state.timeLevel = newLevel;
  state.timePeriod = null; state.timeStopIdx = 0; state.thing = null;
  state._timeFocusPeriod = focusP;
  pushHash(`#time/${newLevel}`);
  applyMode({ preserveCamera: true });
}

function navigateSeaHash(hash) {
  const parsed = parseHash(hash);
  stopAutoSail(); clearSearch();
  state.allCasesOpen = false;
  state.mode = parsed.mode;
  state.caseName = parsed.caseName || null;
  state.legIdx = parsed.legIdx || 0;
  state.isleHarbourId = parsed.isleHarbourId || null;
  state.isleStopId = parsed.isleStopId || null;
  state.place = parsed.place || null; state.view = parsed.view || null; state.viewAt = parsed.at || null;
  state.thing = parsed.thing || null;
  state.timeLevel = parsed.timeLevel || state.timeLevel || 'day';
  state.timePeriod = parsed.timePeriod || null;
  state.timeStopIdx = parsed.timeStopIdx || 0;
  state._pendingTimeAnchor = parsed.pendingAnchor || null;
  waitForHash(parsed.pendingTimeHash || null);
  keepRouteStop(parsed);
  applyParsedPhraseState(parsed);
  state._invalidPeriodNotice = parsed.invalidPeriodLevel ? '沒有這一期' : null;
  const targetHash = parsed.canonicalTime || hash;
  pushHash(targetHash);
  if (parsed.place === 'ideas') state.ideaFilter = parsed.ideaFilter || (parsed.thing ? state.ideaFilter : 'all');
  if (parsed.place === 'heart') state.mindFilter = parsed.mindFilter || (parsed.thing ? state.mindFilter : 'all');
  if (state.thing?.isPeriod && !state.thing.missing && !state.thing.raw.detailLoaded && !state.thing.raw.loading) {
    env.loadPeriodDetail?.(state.thing.periodLevel, state.thing.periodId, false);
  }
  applyMode();
  if (parsed.twFilter) applyTwRoute(parsed.twFilter);
}

function goIsles() {
  stopAutoSail(); clearSearch(); clearPhraseState();
  state.mode = 'explore'; state.caseName = state.isleHarbourId = state.isleStopId = null; state._flyHome = true;
  pushHash(ISLES);
  applyMode();
}

function goThing(t, replace = false) {
  if (t.place === 'ideas' && t.hub) { if (t.isle) { const [h, q] = t.isle.split('/'); return navigateToIsle(h, q || null); } if (t.goHeart) return goPlace('heart'); const q = t.go && WORLD?.byKey.get(t.go); if (q) return goThing(q, replace); return; }
  if (state.tie && !t.flow && (t.place === 'heart' || t.place === 'ideas')) return endTie(t);
  if (t.wk === 'moon' && t.raw.code === 'new') return writeGoal(null);
  if (t.flow) return tapLine(t);
  const peak = t.isPeriod && WORLD?.timeRiver?.over; if (peak?.t === t) { WORLD.timeRiver.over = null; window.location.hash = `#time/day/${t.periodId}/mo-${peak.i}`; return; } // 點哪個峰，就從那個時刻讀起
  if (state.view && !(state.view === 'chart' && t.wk === 'node')) state.view = null;
  if (t.wk === 'mate') { const q = WORLD?.peek(`people/${t.raw.who}`); if (q) return goThing(q, replace); }
  if (t.twTripSign && t.firstStop) return goThing(t.firstStop, replace);
  if (t.place === 'today' && !t.bird && !t.nudge) {
    if (LIFE.periods) {
      const d = THINGS.find((x) => x.isPeriod && x.periodLevel === 'day' && x.periodId === t.day);
      if (d) {
        const phrase = String(t.phrase || t.full || t.text || '').trim();
        const explicitStopId = t.stopId || null;
        stopAutoSail();
        clearPhraseState();
        state._invalidPeriodNotice = null;
        state._routeStop = null;
        state.allCasesOpen = false; state.caseName = state.isleHarbourId = state.isleStopId = null;
        state.mode = 'place'; state.place = d.place; state.timeLevel = d.periodLevel;
        state._pendingTimeAnchor = null;
        if (d.stops?.length) {
          applyPhraseMatchToPeriod(d, phrase, explicitStopId, { updateHashMode: replace ? 'replace' : 'push' });
          applyMode();
          return;
        }
        state.timePeriod = null; state.timeStopIdx = 0; state.thing = d;
        state._userSteppedStop = false;
        if (phrase) {
          state._pendingTodayPhrase = { level: d.periodLevel, periodId: d.periodId, phrase, explicitStopId };
        }
        if (!d.missing && !d.raw.detailLoaded && !d.raw.loading) {
          env.loadPeriodDetail?.(d.periodLevel, d.periodId, false);
        }
        const h = buildPhraseDayHash(d, null, phrase, false);
        if (replace) history.replaceState(history.state, '', h); else pushHash(h);
        applyMode();
        return;
      }
    } else {
      const d = THINGS.find((x) => x.key === `days/${t.day}`);
      if (d) return goThing(d);
    }
  }
  if (t.aheadKind === 'done' && LIFE.periods) {
    // 今天還沒有日報（或沒有「做完的事」那一站）時不借別天頂替，往下直接顯示這件任務自己的卡片
    const todayP = THINGS.find((x) => x.isPeriod && x.periodLevel === 'day' && x.periodId === LIFE.now && !x.missing);
    if (todayP) {
      const anchor = t.raw?.stopId || 'done';
      if (todayP.stops?.length) {
        const doneStop = doneStopOf(todayP, t);
        if (doneStop) return goThing(doneStop, replace);
      } else if (!todayP.raw.detailLoaded) {
        stopAutoSail();
        clearPhraseState();
        state._invalidPeriodNotice = null;
        state._pendingDoneKey = t.key;
        state._routeStop = anchor;
        state._pendingTimeAnchor = anchor;
        state._userSteppedStop = true;
        state.allCasesOpen = false; state.caseName = state.isleHarbourId = state.isleStopId = null;
        state.mode = 'place'; state.place = todayP.place; state.timeLevel = todayP.periodLevel;
        state.timePeriod = null; state.timeStopIdx = 0; state.thing = todayP;
        if (!todayP.missing && !todayP.raw.detailLoaded && !todayP.raw.loading) {
          env.loadPeriodDetail?.(todayP.periodLevel, todayP.periodId, false);
        }
        const h = `#time/${todayP.periodLevel}/${encodeURIComponent(todayP.periodId)}/${encodeURIComponent(anchor)}`;
        if (replace) history.replaceState(history.state, '', h); else pushHash(h);
        applyMode();
        return;
      }
    }
  }
  stopAutoSail();
  clearPhraseState();
  state._invalidPeriodNotice = null;
  state._routeStop = null;
  state._pendingTimeAnchor = null;
  state.allCasesOpen = false; state.caseName = state.isleHarbourId = state.isleStopId = null;
  state.mode = 'place'; state.place = t.place;
  let h;
  if (t.isPeriod) {
    state.timeLevel = t.periodLevel;
    state._pendingTimeAnchor = null;
    state._userSteppedStop = false;
    if (t.stops?.length) {
      state.timePeriod = t; state.timeStopIdx = 0; state.thing = t.stops[0];
    } else {
      state.timePeriod = null; state.timeStopIdx = 0; state.thing = t;
      if (!t.missing && !t.raw.detailLoaded && !t.raw.loading) {
        env.loadPeriodDetail?.(t.periodLevel, t.periodId, false);
      }
    }
    h = `#time/${t.periodLevel}/${encodeURIComponent(t.periodId)}`;
  } else if (t.isStop) {
    state.timeLevel = t.periodLevel; state.timePeriod = t.parentPeriod; state.timeStopIdx = t.stopIdx; state.thing = t;
    state._userSteppedStop = true;
    const stopSeg = t.raw?.id ? encodeURIComponent(t.raw.id) : String(t.stopIdx);
    h = t.stopIdx === 0
      ? `#time/${t.periodLevel}/${encodeURIComponent(t.periodId)}`
      : `#time/${t.periodLevel}/${encodeURIComponent(t.periodId)}/${stopSeg}`;
  } else {
    state.timePeriod = null; state.timeStopIdx = 0; state.thing = t;
    h = `#sea/${t.place}/${encodeURIComponent(t.id)}`;
  }
  if (replace) history.replaceState(history.state, '', h); else pushHash(h);
  applyMode({ preserveCamera: !!t.isStop });
}

const useIsle = (t) => ARCH.islandByKey.get(useHome((t.owner || t).raw));
function leaveThing() {
  if (WORLD?.flow.on && WORLD.flow.big) { WORLD.flow.big = null; scene3d.lastInputTime = performance.now(); return; }
  clearPhraseState();
  if (state.place === 'tower' && state.thing && state.thing.tw !== 'self') return goView(WORLD.tower.M.self, tabOf(state.thing));
  if (state.place === 'find') return goPlace('today');
  if (state.thing?.sameDay) { if (history.state?.depth > 0) history.back(); else navigateSeaHash('#time/day'); return; }
  if (state.view && state.thing) return goView(state.thing, null);
  if (state.thing?.wk === 'use') { const i = useIsle(state.thing), h = i ? `#isle/${i.key}` : ISLES; if (history.state?.depth > 0 && history.state.parentHash === h) history.back(); else if (i) navigateToIsle(i.harbourId, i.stopId); else goIsles(); return; }
  if (state.thing?.star) { if (history.state?.depth > 0 && String(history.state.parentHash || '').startsWith('#isle')) history.back(); else if (ARCH.islandByKey.has(state.thing.raw.h)) navigateToIsle(state.thing.raw.h); else goIsles(); return; }
  if (state.thing?.reef) { const h = state.thing.raw.h; if (history.state?.depth > 0) history.back(); else navigateToIsle(h); return; }
  const hs = history.state;
  if (state.thing?.owner) { const o = state.thing.owner, h = `#sea/${o.place}/${encodeURIComponent(o.id)}`; if (hs?.depth > 0 && hs.parentHash === h) history.back(); else goThing(o, true); return; }
  const placeHome = state.place === 'heart' && state.mindFilter && state.mindFilter !== 'all'
    ? `#sea/heart/${state.mindFilter}`
    : state.place === 'ideas' && state.ideaFilter && state.ideaFilter !== 'all'
      ? `#sea/ideas/${state.ideaFilter}`
      : `#sea/${state.place}`;
  const home = state.place === 'today' ? '#' : (state.place === 'days' && LIFE.periods ? `#time/${state.timeLevel || 'day'}` : placeHome);
  if (hs?.depth > 0 && hs.parentHash === home) { history.back(); return; }
  state.thing = null; state.timePeriod = null; state.timeStopIdx = 0;
  history.replaceState({ depth: 0, parentHash: null }, '', home); applyMode();
}

function neighbours(t) {
  if (t.isStop) return t.parentPeriod.stops;
  if (t.tw) { const k = tabOf(t); return THINGS.filter((x) => x.tw && !x.sign && x.tw !== 'self' && tabOf(x) === k); }
  if (t.wk) return THINGS.filter((x) => x.wk === t.wk && x.owner === t.owner && x.kind === t.kind && x.code === t.code && (t.wk !== 'case' && t.wk !== 'jar' || state.wakeFilter === 'all' || wakeShowsNow(x)));
  if (t.isPeriod) return WORLD?.timeRiver?.meta.byLevel[t.periodLevel] || [];
  if (t.place === 'ahead') return THINGS.filter((x) => x.place === 'ahead' && !x.sign && x.aheadKind !== 'done').sort((a, b) => (a.navOrder ?? 0) - (b.navOrder ?? 0));
  if (t.mind) return THINGS.filter((x) => x.mind === t.mind).sort((a, b) => (t.mind === 'ins' ? b.d.localeCompare(a.d) || (b.raw.tm || '').localeCompare(a.raw.tm || '') : 0)); // 心得照時間走
  if (t.nudge) return THINGS.filter((x) => x.nudge);
  if (t.place === 'ideas') return THINGS.filter((x) => x.place === 'ideas' && !x.sign && !x.hub && (WORLD?.board?.open.has(t) ? WORLD.board.open.has(x) && ideaKind(x.raw) === ideaKind(t.raw) && x.raw.b === t.raw.b : x.raw.o === t.raw.o));
  if (t.reef) return THINGS.filter((x) => x.reef && x.raw.h === t.raw.h);
  if (t.star) return THINGS.filter((x) => x.star && x.raw.h === t.raw.h);
  if (t.place === 'today') return THINGS.filter((x) => x.bird);
  if (t.place === 'trips') {
    if (t.twPlace) return THINGS.filter((x) => x.twPlace && (!WORLD?.taiwan || WORLD.taiwan.matchesFilter(x)));
    if (t.twWork || t.twWish) return THINGS.filter((x) => x.twWork || x.twWish);
    return THINGS.filter((x) => x.trip === t.trip && !x.sign && !x.twTripSign);
  }
  if (t.place === 'body') return THINGS.filter((x) => x.place === 'body' && !x.sign);
  return THINGS.filter((x) => x.place === t.place && !x.sign);
}
const wakeShowsNow = (x) => (x.wk === 'jar' ? x.raw.proj : x.raw.state === 'again' ? 'moving' : x.raw.state) === state.wakeFilter;
function stepThing(n) {
  if (state.thing?.sameDay) return stepYears(n);
  if (WORLD?.flow.on) return WORLD.flow.step(n);
  const L = neighbours(state.thing), i = L.indexOf(state.thing) + n;
  if (L[i]) goThing(L[i], true);
}
function stepPeriod(n) {
  const curP = state.timePeriod || (state.thing?.isPeriod ? state.thing : null);
  if (!curP || !WORLD?.timeRiver) return;
  const L = WORLD.timeRiver.meta.byLevel[curP.periodLevel] || [];
  const i = L.indexOf(curP) + n;
  if (L[i]) goThing(L[i]);
}
function wheelThing(dy) {
  if (state.mode !== 'place') return false;
  if (WORLD?.flow.on) { WORLD.flow.scroll(clamp(dy, -240, 240)); scene3d.lastInputTime = performance.now(); return true; }
  if (!state.thing) {
    if (WORLD?.board?.lamps.on) { WORLD.board.lamps.scroll(clamp(dy, -160, 160) * .0085); scene3d.lastInputTime = performance.now(); return true; }
    if (state.place === 'days' && WORLD?.timeRiver) { WORLD.timeRiver.scroll(clamp(dy, -160, 160) * .0085); scene3d.lastInputTime = performance.now(); return true; }
    if (state.place === 'ahead') {
      const now = performance.now();
      if (now >= wheelLockUntil && Math.abs(dy) > 3) {
        wheelLockUntil = now + 420;
        const list = THINGS.filter((x) => x.place === 'ahead' && !x.sign && x.aheadKind === 'task').sort((a, b) => (a.navOrder ?? 0) - (b.navOrder ?? 0));
        if (list.length) goThing(dy > 0 ? list[0] : list[list.length - 1]);
      }
      return true;
    }
    return false;
  }
  const now = performance.now();
  if (now >= wheelLockUntil && Math.abs(dy) > 3) { wheelLockUntil = now + 420; stepThing(dy > 0 ? 1 : -1); }
  return true;
}

function clearSearch() {
  if (!state.query) return;
  clearTimeout(searchFrameTimer);
  state.query = ''; $('search-input').value = ''; renderSearchResults();
}

/** 那一件的內容：字直接浮在它旁邊的海面上，沒有面板 */
const thingNote = { key: null, w: 0, h: 0 };
let mouseAt = null;
on(window, 'pointermove', (e) => { mouseAt = [e.clientX, e.clientY]; }, { passive: true });
function renderThingNote() {
  const el = $('thing-note'), t = state.thing;
  thingNote.key = null;
  if (state.mode === 'place' && WORLD?.flow.on && state.thing?.sameDay) return renderYearsNote(el);
  if (state.mode === 'place' && WORLD?.flow.on && state.thing) return renderFlowNote(el);
  if (state.mode === 'place' && state.place === 'tower' && !WORLD?.flow.on) return renderTowerNote(el);
  if (state.mode === 'place' && state.place === 'find' && !WORLD?.flow.on) { const R = state.thing?.raw.res; el.innerHTML = `<div class="tn-body"><h2>${esc(state.thing?.full || '')}</h2><p>${!R ? '正在海裡找…' : R.failed ? '這次沒有找成，等一下再試。' : '海裡還沒有這個。換個說法試試看。'}</p></div>`; el.hidden = false; thingNote.key = 'flow'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight; return; }
  if (state.view === 'read' && state.thing?.wk === 'jar') { const D = state.thing.raw.doc; el.innerHTML = `<div class="tn-body"><div class="tn-when">${esc(state.thing.full)}</div><p>${D?.failed ? '這份報告現在打不開，等一下再試。' : D?.items ? '這份報告裡沒有可以讀的內容。' : '正在打開…'}</p></div>`; el.hidden = false; thingNote.key = 'flow'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight; return; }
  if (state.mode === 'place' && state.place === 'sun') return renderSunNote(el);
  if (!t || state.mode !== 'place') { el.hidden = true; el.innerHTML = ''; return; }
  const r = t.raw, L = neighbours(t), i = L.indexOf(t), out = [];
  const normTxt = (s) => String(s || '').replace(/[\s。！？!?，、；：「」『』（）()—–\-]/g, '');
  const isDupText = (a, b) => {
    const na = normTxt(a), nb = normTxt(b);
    if (!na || !nb) return false;
    return na === nb || na.startsWith(nb) || nb.startsWith(na);
  };
  const say = (s) => s.split(/(?<=[。；！？])/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
  if (t.isStop) {
    const p = t.parentPeriod.raw;
    const isRaw = r.chapter === '讀原文' || r.full === true; // 整段原文：全部顯示，不摘句
    const scoreTxt = typeof p.score === 'number' ? `<span class="tn-score">${p.level === 'day' ? '幸福 ' : '幸福均 '}${Math.round(p.score)}</span>` : '';
    const maxBodyChars = state.mobile ? 76 : 112;
    const dedupLines = (arr) => {
      const uniq = [];
      for (const line of arr) {
        if (!line) continue;
        if (uniq.some((prev) => isDupText(prev, line))) continue;
        uniq.push(line);
      }
      return uniq;
    };
    const focus = state._phraseFocus && state._phraseFocus.periodId === t.periodId && state._phraseFocus.stopId === (r.id || null)
      ? state._phraseFocus
      : null;
    const miss = state._phraseMiss && state._phraseMiss.periodId === t.periodId && t.stopIdx === 0
      ? state._phraseMiss
      : null;
    const hitSentence = focus && (focus.multiItem || t.stopIdx === 0)
      ? (focus.matchedSentence || (t.stopIdx === 0 ? (r.say?.[0] || null) : null))
      : null;
    const renderStopParagraphs = (lines) => {
      if (!hitSentence) return lines.map((x) => `<p>${esc(x)}</p>`).join('');
      let marked = false;
      return lines.map((line) => {
        if (isRaw) {
          const sents = splitStopSentences(line);
          if (sents.length > 1) {
            const html = sents.map((s) => {
              if (!marked && (s === hitSentence || isDupText(s, hitSentence))) {
                marked = true;
                return `<mark class="tn-hit" data-phrase-hit="true">${esc(s)}</mark>`;
              }
              return esc(s);
            }).join('');
            return `<p>${html}</p>`;
          }
        }
        if (!marked && (line === hitSentence || line.includes(hitSentence) || isDupText(line, hitSentence))) {
          marked = true;
          return `<p class="tn-hit" data-phrase-hit="true">${esc(line)}</p>`;
        }
        return `<p>${esc(line)}</p>`;
      }).join('');
    };
    const ensureHitLine = (lines) => {
      if (!hitSentence) return lines;
      if (lines.some((line) => line === hitSentence || line.includes(hitSentence) || isDupText(line, hitSentence))) return lines;
      const srcLine = (r.say || []).find((line) => line === hitSentence || line.includes(hitSentence) || isDupText(line, hitSentence));
      return srcLine ? [srcLine, ...lines.slice(0, 1)] : [hitSentence, ...lines.slice(0, 1)];
    };
    const phraseCap = miss
      ? `<div class="tn-cap" data-phrase-miss="true">這天日報找不到與「${esc(miss.phrase)}」對應的段落，先停在當天總覽。</div>`
      : (hitSentence ? `<div class="tn-cap">對應「${esc(focus.phrase)}」</div>` : '');
    if (t.stopIdx === 0) {
      const headWhen = p.level === 'day' ? formatDayHeading(p.start || p.id) : `${p.label}・${r.chapter}`;
      const mainTitle = p.title || p.label;
      const bodyLines = isRaw
        ? (r.say || [])
        : ensureHitLine((() => {
            const rawLines = [];
            if (p.summary && !isDupText(mainTitle, p.summary) && !(r.say?.[0] && isDupText(r.say[0], p.summary))) {
              rawLines.push(p.summary);
            }
            for (const line of r.say || []) {
              if (!isDupText(mainTitle, line)) rawLines.push(line);
            }
            return pickBriefSentences(dedupLines(rawLines), 2, maxBodyChars);
          })());
      const showCap = r.title && !isDupText(mainTitle, r.title) && !isDupText(headWhen, r.title);
      out.push(`<div class="tn-when">${esc(headWhen)}${scoreTxt}</div><h2>${esc(mainTitle)}</h2>${phraseCap}${showCap ? `<div class="tn-cap">${esc(r.title)}</div>` : ''}${renderStopParagraphs(bodyLines)}`);
    } else {
      const headWhen = p.level === 'day'
        ? (r.chapter === '這一天' ? formatDayHeading(p.start || p.id) : `${formatDayHeading(p.start || p.id)}・${r.chapter}`)
        : `${p.label}・${r.chapter}`;
      const bodyLines = isRaw
        ? (r.say || [])
        : ensureHitLine(pickBriefSentences(dedupLines((r.say || []).filter((line) => !isDupText(r.title, line))), 2, maxBodyChars));
      out.push(`<div class="tn-when">${esc(headWhen)}</div><h2>${esc(r.title)}</h2>${phraseCap}${renderStopParagraphs(bodyLines)}`);
    }
  } else if (t.isPeriod && t.missing) {
    const headWhen = r.level === 'day' ? formatDayHeading(r.start || r.id) : r.label;
    const scoreTxt = typeof r.score === 'number' ? `<span class="tn-score">${r.level === 'day' ? '幸福 ' : '幸福均 '}${Math.round(r.score)}</span>` : '';
    out.push(`<div class="tn-when">${esc(headWhen)}${scoreTxt}</div><h2>沒有報告</h2><p>這段時間沒有留下報告紀錄。</p>`);
  } else if (t.isPeriod) {
    const headWhen = r.level === 'day' ? formatDayHeading(r.start || r.id) : r.label;
    const mainTitle = r.title || headWhen;
    const scoreTxt = typeof r.score === 'number' ? `<span class="tn-score">${r.level === 'day' ? '幸福 ' : '幸福均 '}${Math.round(r.score)}</span>` : '';
    const sumLines = r.summary && !isDupText(mainTitle, r.summary)
      ? pickBriefSentences([r.summary], 2, state.mobile ? 76 : 112)
      : [];
    const miss = state._phraseMiss && state._phraseMiss.periodId === t.periodId && r.detailLoaded ? state._phraseMiss : null;
    const missCap = miss ? `<div class="tn-cap" data-phrase-miss="true">這天日報找不到與「${esc(miss.phrase)}」對應的段落，先停在當天總覽。</div>` : '';
    const statusLine = r.loadError
      ? `<p class="tn-err" role="alert">${esc(r.loadError)}</p>`
      : r.loading
        ? `<p class="tn-summary">正在載入這期報告內容…</p>`
        : r.detailLoaded
          ? (sumLines.length ? '' : `<p class="tn-summary">這期報告沒有可展開的分段內容。</p>`)
          : `<p class="tn-summary">正在載入這期報告內容…</p>`;
    out.push(`<div class="tn-when">${esc(headWhen)}${scoreTxt}</div><h2>${esc(mainTitle)}</h2>${missCap}${sumLines.map((x) => `<p>${esc(x)}</p>`).join('')}${statusLine}`);
  } else if (t.aheadKind === 'task') {
    const range = r.start && r.due ? `${r.start.slice(5)} ～ ${r.due.slice(5)}` : (r.due || r.start || '').slice(5);
    const statusCls = t.isOverdue ? 'is-overdue' : t.isSoon ? 'is-soon' : 'is-open';
    const statusTxt = t.isOverdue ? `晚了 ${Math.abs(t.dueDelta)} 天` : t.dueDelta === 0 ? '今天到期' : `還有 ${t.dueDelta} 天`;
    const pctTxt = r.pct > 0 ? `・完成 ${Math.round(r.pct)}%` : '';
    out.push(`<div class="tn-when">${esc(r.project)}・${esc(range)}</div><h2>${esc(r.title)}</h2><div class="tn-state ${statusCls}">${esc(statusTxt)}${esc(pctTxt)}</div>`);
  } else if (t.aheadKind === 'event') {
    const meta = [`今天 ${r.time}`, r.place, r.project].filter(Boolean).join('・');
    out.push(`<div class="tn-when">${esc(meta)}</div><h2>${esc(r.title)}</h2>${r.note ? `<p>${esc(r.note)}</p>` : ''}`);
  } else if (t.cg) {
    out.push(cargoNote(t, { esc, longDate, LIFE }));
  } else if (t.wk || (t.star && r.know) || (t.place === 'people' && r.meet?.length)) {
    out.push(wakeNote(t, { esc, longDate, state, WORLD, LIFE, ARCH, act: mindActHtml, said: eventSaid }));
  } else if (t.mind || t.nudge || t.maybe || t.back || t.how || t.aheadKind === 'report') {
    out.push(mindNote(t, say));
  } else if (t.aheadKind === 'done') {
    out.push(`<div class="tn-when">今天已完成</div><h2>${esc(r.title || t.full || t.text)}</h2>${r.project ? `<p>${esc(r.project)}</p>` : ''}`);
  } else if (t.place === 'ideas') {
    const hasRich = !!(r.stage || (Array.isArray(r.log) && r.log.length) || r.why || typeof r.score === 'number' || r.learned || r.rel?.length);
    if (!hasRich) {
      out.push(`<div class="tn-when">${esc(longDate(r.d))}・${esc(LIFE.src[r.o])}</div>${t.text === t.full ? '' : `<h2>${esc(t.full)}</h2>`}${say(r.w)}<div class="tn-state is-${r.b}">${{ land: '做成了', open: '還沒定案', drop: '放下了' }[r.b]}</div>`);
    } else {
      const P = [];
      const whyBody = r.why
        ? (say(r.why) + (r.w && !isDupText(r.why, r.w) ? say(r.w) : ''))
        : say(r.w);
      const stateLabel = r.stage || { land: '做成了', open: '還沒定案', drop: '放下了' }[r.b];
      const scoreTxt = typeof r.score === 'number' ? `・優先分 ${Math.round(r.score * 10) / 10}` : '';
      const T = r.tie; if (T?.said || T?.quote) P.push(['怎麼來的', (T.said ? `<p class="tn-old">「${esc(T.said)}」</p><div class="tn-cap">你那天${T.at ? ` ${esc(T.at)}` : ''}說的</div>` : '') + (T.quote && !T.said ? `<p class="tn-old">「${esc(T.quote)}」</p><div class="tn-cap">那天的日記</div>` : '')]);
      P.push(['為什麼想做', whyBody + `<div class="tn-state is-${r.b}">${esc(stateLabel)}${esc(scoreTxt)}</div>`]);
      if (r.stage || (Array.isArray(r.log) && r.log.length) || typeof r.score === 'number') {
        const logHtml = Array.isArray(r.log) && r.log.length
          ? [...r.log].reverse().map((o, idx) => `<p class="${idx ? 'tn-old' : ''}"><span class="tn-d">${esc(String(o.d || '').slice(5))}</span>${esc(o.s)}</p>`).join('')
          : '';
        const nameOf = (id) => WORLD?.byKey.get(`ideas/${id}`)?.full || id;
        const more = [
          r.merged ? `併進「${nameOf(r.merged)}」` : '',
          r.absorbed?.length ? `吸收了${r.absorbed.map((id) => `「${nameOf(id)}」`).join('、')}` : '',
          r.mentions ? `想起 ${r.mentions} 次，最近 ${r.last}` : '',
          r.scoreWhy?.length ? `優先分怎麼來的：${r.scoreWhy.join('、')}` : '',
        ].filter(Boolean).map((x) => `<div class="tn-cap">${esc(x)}</div>`).join('');
        P.push(['走到哪', `<div class="tn-state is-${r.b}">${esc(stateLabel)}${esc(scoreTxt)}</div>${logHtml}${more}`]);
      }
      if (r.learned) P.push(['做完學到什麼', say(r.learned)]);
      if (T?.to?.length || T?.ins?.length) P.push(['跟業務和心得', T.to.map((x) => { const i = ARCH.islandByKey.get(x.stop); return i ? `<p><span class="tn-d">${esc(i.name)}</span>${esc(x.why)}</p>` : ''; }).join('') + T.ins.map((x) => `<p class="tn-old">「${esc(x.t)}」</p><div class="tn-cap">${esc(x.why)}</div>`).join('') + '<div class="tn-cap">這些關係是照紀錄推的</div>']);
      if (r.rel?.length) P.push(['相近的想法', r.rel.map((x) => `<p>${esc(x.k)}「${esc(WORLD?.byKey.get(`ideas/${x.id}`)?.full || x.id)}」${x.text ? `：${esc(x.text)}` : ''}${x.ai ? '（推測）' : ''}</p>${x.ai ? mindActHtml('weave', x.link, '說得對', '不是這樣', x.ok ? 'yes' : null) : ''}`).join('')]);
      const n = clamp(state.notePage?.key === t.key ? state.notePage.n : 0, 0, P.length - 1);
      const tabs = P.length > 1 ? `<div class="tn-tabs">${P.map((p, idx) => `<button type="button" data-page="${idx}"${idx === n ? ' aria-current="true"' : ''}>${esc(p[0])}</button>`).join('')}</div>` : '';
      out.push(`<div class="tn-when">${esc(longDate(r.d))}・${esc(LIFE.src[r.o])}</div>${t.text === t.full ? '' : `<h2>${esc(t.full)}</h2>`}${tabs}${P[n][1]}`);
    }
  } else if (t.place === 'days') {
    out.push(`<div class="tn-when">${esc(/^\d{4}-\d\d-\d\d$/.test(r.id) ? longDate(r.id) : r.id.replace('-', ' 年 ') + ' 月')}</div>${say(r.full)}`);
  } else if (t.twPlace) {
    const kindTxt = r.want ? '想去還沒去' : (r.kind === 'food' ? '吃的' : '去過的');
    const countyTxt = r.county ? `・${r.county}` : '';
    const ratingTxt = typeof r.rating === 'number' && r.rating > 0 ? `・${'★'.repeat(Math.min(5, Math.max(1, Math.round(r.rating))))}` : '';
    const meta = r.want ? `${kindTxt}${countyTxt}` : `${kindTxt}${countyTxt}・去過 ${r.visits || 1} 次${r.lastDate ? `・最近 ${r.lastDate.slice(5)}` : ''}${ratingTxt}`;
    out.push(`<div class="tn-when">${esc(meta)}</div><h2>${esc(r.name)}</h2>`);
    if (r.why) out.push(`<p>「${esc(r.why)}」</p>`);
    if (Array.isArray(r.mustTry) && r.mustTry.length) out.push(`<p>必點：${esc(r.mustTry.join('、'))}</p>`);
    if (r.want && !r.why) out.push(`<p>還沒去過，先記在島上留一圈環。</p>`);
  } else if (t.twAbroad) {
    const list = Array.isArray(r.places) ? r.places : [];
    out.push(`<div class="tn-when">離島／海外${list.length ? `・${list.length} 個地點` : ''}</div><h2>${esc(r.name)}</h2>${list.length ? `<p>${esc(list.join('、'))}</p>` : ''}`);
  } else if (t.twWork) {
    const starsTxt = r.stars ? '★'.repeat(Math.min(5, Math.max(1, Math.round(r.stars)))) : '';
    const meta = [t.kindZh, r.date ? longDate(r.date) : '', starsTxt].filter(Boolean).join('・');
    out.push(`<div class="tn-when">${esc(meta)}</div><h2>${esc(r.title)}</h2>${r.quote ? `<p>「${esc(r.quote)}」</p>` : ''}`);
  } else if (t.twWish) {
    const meta = ['想看／想玩', t.kindZh, r.releaseDate ? `預計 ${r.releaseDate} 上市` : ''].filter(Boolean).join('・');
    out.push(`<div class="tn-when">${esc(meta)}</div><h2>${esc(r.title)}</h2>${r.note ? `<p>${esc(r.note)}</p>` : ''}`);
  } else if (t.place === 'trips') {
    const seqTxt = t.twStop && L.length > 0 ? `・第 ${i + 1}／${L.length} 張` : '';
    out.push(`<div class="tn-when">${esc(t.trip.name)}${esc(seqTxt)}・${esc(r.d.slice(5))} ${esc(r.tm)}${t.offshore ? (state.mobile ? '・沒記座標' : '・沒記座標，先立在縣市外海') : ''}</div>${r.q && (t.twStop || state.mobile || r.q !== t.text) ? `<h2>「${esc(r.q)}」</h2>` : ''}${r.t && r.t.replace(/\s/g, '') !== (r.q || '').replace(/\s/g, '') ? `<p>${esc(r.t)}</p>` : ''}`);
  } else if (t.coralPart) {
    if (typeof r.days === 'number') {
      const daysTxt = r.days === 0 ? '今天剛練' : `${r.days} 天前練過`;
      out.push(`<div class="tn-when">${esc(daysTxt)}${r.sessions28 ? `・近四週 ${r.sessions28} 次` : ''}</div><h2>${esc(r.name)}</h2>${(r.moves || []).slice(0, state.mobile ? 3 : 6).map((m) => `<p><span class="tn-d">${esc(String(m.date || '').slice(5))}</span>${esc(m.text)}</p>`).join('')}`);
    } else {
      out.push(`<div class="tn-when">${esc(r.note || '本週肌群紀錄')}</div><h2>${esc(r.name)}</h2>`);
    }
  } else if (t.coralCardio) {
    const wk = r.week || {};
    const range = wk.weekStart && wk.weekEnd ? `${wk.weekStart} ～ ${wk.weekEnd}` : '';
    const headParts = [`上週有氧 ${r.cardio7 || 0} 分鐘`, range, wk.steps ? `日均 ${wk.steps.toLocaleString()} 步` : ''].filter(Boolean);
    out.push(`<div class="tn-when">${esc(headParts.join('・'))}</div><h2>有氧魚群</h2>${(wk.note || []).map((x) => `<p>${esc(x)}</p>`).join('') || '<p>上週有氧分鐘愈多，穿梭在珊瑚間的魚群愈多。</p>'}`);
  } else if (t.star) {
    out.push(`<div class="tn-when">累積 ${r.n} 份紀錄${r.u ? `・${esc(longDate(r.u))}更新` : ''}</div>${t.text === t.full ? '' : `<h2>${esc(t.full)}</h2>`}${r.one ? `<p>${esc(r.one)}</p>` : `<p>${esc(r.w)}</p>`}${r.judge.length ? `<div class="tn-cap">碰到這種情況</div>${r.judge.slice(0, state.mobile ? 1 : 2).map((x) => `<p>${esc(x)}</p>`).join('')}` : ''}`);
  } else if (t.reef) {
    out.push(`<div class="tn-when">踩過的坑・${esc(ARCH.islandByKey.get(r.h).name)}</div><h2>${esc(r.t)}</h2>${r.pits.slice(0, state.mobile ? 3 : 6).map((x) => `<p>${esc(x)}</p>`).join('')}`);
  } else if (t.bird) {
    out.push(`<div class="tn-when">${esc(longDate(r.id))}</div><h2>${r.left === 0 ? '就是今天' : `還有 ${r.left} 天`}</h2>`);
  } else if (t.place === 'dims') {
    const S = r.series.filter((s) => s[1] !== null), hi = S.reduce((a, b) => (b[1] > a[1] ? b : a)), lo = S.reduce((a, b) => (b[1] < a[1] ? b : a)), wk = S.length > 7 ? Math.round(r.score - S[S.length - 8][1]) : 0;
    out.push(`<div class="tn-when">${wk ? `比一週前${wk > 0 ? '高' : '低'} ${Math.abs(wk)}` : '跟一週前差不多'}</div><dl class="tn-figs">${r.figs.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${(r.items || []).slice(0, state.mobile ? 4 : 8).map(([k, x]) => `<p><span class="tn-d">${esc(k)}</span>${esc(x)}</p>`).join('')}${(r.items || []).length > (state.mobile ? 4 : 8) ? `<p>另外還有 ${r.items.length - (state.mobile ? 4 : 8)} 件</p>` : ''}<p>這 90 天最高 ${Math.round(hi[1])}（${hi[0].slice(5)}），最低 ${Math.round(lo[1])}（${lo[0].slice(5)}）</p>`);
  } else {
    const b = t.bond;
    const bondHead = b
      ? (b.usual > 0 ? `平常約 ${b.usual} 天見一次，這次 ${b.days} 天` : `距離上次聯絡 ${b.days} 天`)
      : `最近一次 ${longDate(r.last)}・共 ${r.n} 件事`;
    const recentLine = b?.recent ? `<p>${esc(b.recent)}</p>` : '';
    const evs = (r.ev || []).filter((e) => !b?.recent || e.t !== b.recent);
    out.push(`<div class="tn-when">${esc(bondHead)}</div>${recentLine}${evs.slice(0, state.mobile ? 3 : 8).map((e) => `<p><span class="tn-d">${esc(e.d.slice(5))}</span>${esc(e.t)}</p>`).join('')}`);
  }
  el.innerHTML = `<div class="tn-body">${out.join('')}</div>`;
  if (t.place === 'ideas' && r.id && r.t && !t.maybe && !t.back && !t.how && !t.hub) el.appendChild(ideaSayRow(r, state.ideaSaid, ideaTalk)); // 在捲動區外，哪一面都點得到
  if (t.cg === 'next' || t.cg === 'add' || (t.cg === 'ship' && !t.prev)) el.appendChild(ideaSayRow({ id: `wish/${t.id}` }, state.ideaSaid, { ...ideaTalk, own: wishSays(t) }));
  const links = document.createElement('div'); links.className = 'tn-links';
  const link = (text, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.addEventListener('click', fn); links.appendChild(b); };
  if (t.isPeriod && r.loadError) {
    link('再試一次', () => { env.loadPeriodDetail?.(t.periodLevel, t.periodId, true); }, 'is-case');
  }
  if (t.isStop && Array.isArray(r.links)) {
    for (const lk of r.links) {
      if (lk.t && /^https?:\/\//.test(lk.href || '')) { const a = document.createElement('a'); a.textContent = lk.t; a.href = lk.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; links.appendChild(a); continue; }
      if (!lk.t || !lk.to) continue;
      if (lk.day) { const q = WORLD?.timeRiver?.meta?.periodMap?.get(`day/${lk.day}`); if (!q || q.missing) continue; }
      link(lk.t, () => {
        navigateSeaHash(lk.to);
      }, 'is-case');
    }
  }
  if (t.aheadKind === 'task') {
    const a = document.createElement('a');
    a.textContent = '在任務清單打開 ↗';
    a.href = r.href || '#';
    if (!r.href || r.href === '#') a.addEventListener('click', (e) => e.preventDefault());
    else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    links.appendChild(a);
    if (r.case && ARCH.shipByName.has(r.case)) {
      link('看這件案子的航程 ›', () => navigateToCase(r.case, 0), 'is-case');
    }
  }
  // 同一天真的有走到的案件：從這裡直接開船過去
  if ((t.place === 'days' || t.place === 'ideas') && r.id && t.d && !t.isStop && !t.isPeriod) {
    const hits = [];
    for (const v of DATA.voyages || []) { const k = (v.legs || []).findIndex((g) => (g.items || []).some((x) => x.d === t.d)); if (k >= 0 && (t.place === 'days' && r.ph)) hits.push([v, k]); }
    if (hits.length) { const c = document.createElement('div'); c.className = 'tn-cap'; c.textContent = '這天有走到的案件'; links.appendChild(c); }
    for (const [v, k] of hits.slice(0, 5)) link(`${v.name} ›`, () => navigateToCase(v.name, k), 'is-case');
  }
  const findDayThing = (d) => {
    if (!d) return null;
    const p = WORLD?.timeRiver?.meta?.periodMap?.get(`day/${d}`);
    if (p && !p.missing) return p;
    const p2 = THINGS.find((x) => x.isPeriod && x.periodLevel === 'day' && x.periodId === d && !x.missing);
    if (p2) return p2;
    return WORLD?.byKey.get(`days/${d}`) || null;
  };
  const dayHit = ((t.place === 'ideas' && !t.maybe && !t.back && !t.how) || t.mind === 'ins' || t.place === 'trips' || (t.place === 'people' && !t.raw.meet && !t.wk) || t.place === 'body' || t.bird) ? findDayThing(t.d) : null;
  if (dayHit) link(t.bird ? `${t.d.slice(5)} 那天訂下的 ›` : `看 ${t.d.slice(5)} 那天 ›`, () => goThing(dayHit), 'is-case');
  if (t.twPlace && (r.mapUrl || (typeof r.lat === 'number' && typeof r.lng === 'number'))) {
    const a = document.createElement('a');
    a.textContent = '用 Google 地圖導航 ↗';
    a.href = r.mapUrl || `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    links.appendChild(a);
  }
  // 有自己一塊地方的面向，直接過去
  const [dimText, dimPlace] = (t.place === 'dims' && { fitness: ['看身體這座珊瑚園 ›', 'body'], lifeFreedom: ['看財務這座水庫 ›', 'money'], social: ['看每一個人的燈 ›', 'people'], travel: ['看台灣這座島 ›', 'trips'], mind: ['看想通的事 ›', 'heart'] }[t.id]) || [];
  const dimMapped = !!dimPlace && hasPlace(dimPlace); if (dimMapped) link(dimText, () => goPlace(dimPlace), 'is-case');
  if (t.cg && t.d) { const q = findDayThing(t.d); if (q) link(`看 ${t.d.slice(5)} 那天 ›`, () => goThing(q), 'is-case'); }
  mindLinks(t, link);
  wakeLinks(t, { link, links, WORLD, ARCH, goThing, goView, goCase: navigateToCase, goSea: navigateSeaHash, goIsle: navigateToIsle, findDayThing, LIFE });
  if (t.star && ARCH.islandByKey.has(r.h) && !r.know) {
    link(`到「${ARCH.islandByKey.get(r.h).name}」群島 ›`, () => navigateToIsle(r.h), 'is-case');
    const q = WORLD?.byKey.get(`reefs/${r.id}`); if (q && !r.know) link(`踩過的 ${q.raw.pits.length} 個坑 ›`, () => goThing(q), 'is-case');
  }
  if (t.reef) { const q = WORLD?.byKey.get(`stars/${r.id}`); if (q) link('看完整做法 ›', () => goThing(q), 'is-case'); }
  if (links.childElementCount > 0) el.appendChild(links);
  const nav = document.createElement('div'); nav.className = 'tn-nav';
  const nb = (text, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.disabled = !on; b.addEventListener('click', fn); nav.appendChild(b); };
  if (t.isStop) {
    nb('‹ 前一站', i > 0, () => stepThing(-1));
    nb('後一站 ›', i < L.length - 1, () => stepThing(1));
    const pList = WORLD?.timeRiver?.meta.byLevel[t.periodLevel] || [];
    const pi = pList.indexOf(t.parentPeriod);
    nb('‹ 上一期', pi < pList.length - 1, () => stepPeriod(1));
    nb('下一期 ›', pi > 0, () => stepPeriod(-1));
    nb('回到日子', true, leaveThing);
  } else if (t.isPeriod) {
    const pList = WORLD?.timeRiver?.meta.byLevel[t.periodLevel] || [];
    const pi = pList.indexOf(t);
    nb('‹ 上一期', pi < pList.length - 1, () => stepPeriod(1));
    nb('下一期 ›', pi > 0, () => stepPeriod(-1));
    nb('回到日子', true, leaveThing);
  } else if (t.place === 'ahead') {
    nb('‹ 前一件', i > 0, () => stepThing(-1));
    nb('後一件 ›', i < L.length - 1, () => stepThing(1));
    nb('回到往前', true, leaveThing);
  } else if (t.twStop) {
    nb('‹ 前一張', i > 0, () => stepThing(-1));
    nb('後一張 ›', i < L.length - 1, () => stepThing(1));
    nb('回到台灣', true, leaveThing);
  } else {
    nb('‹ 前一個', i > 0, () => stepThing(-1)); nb('後一個 ›', i < L.length - 1, () => stepThing(1)); nb(t.reef ? '回到群島' : t.star ? `回到${ARCH.islandByKey.get(t.raw.h)?.name || '業務群島'}` : t.wk === 'use' ? `回到${useIsle(t)?.name || '業務'}` : t.owner ? `回到${{ uses: '這道海流', cases: '這趟船', stars: '這份做法', people: t.owner.full }[t.place]}` : `回到${PLACES[t.place].name}`, true, leaveThing);
  }
  el.appendChild(nav);
  for (const b of el.querySelectorAll('.tn-tabs button')) b.addEventListener('click', () => { state.notePage = { key: t.key, n: +b.dataset.page }; renderThingNote(); });
  bindActs(el, t);
  el.hidden = false; el.scrollTop = 0;
  const bd = el.querySelector('.tn-body');
  if (bd) {
    bd.scrollTop = 0;
    const syncFade = () => {
      const more = bd.scrollHeight > bd.clientHeight + 2 && bd.scrollTop + bd.clientHeight < bd.scrollHeight - 4;
      bd.classList.toggle('has-more', more);
    };
    bd.addEventListener('scroll', syncFade, { passive: true });
    const hitEl = bd.querySelector('[data-phrase-hit="true"]');
    if (hitEl) {
      requestAnimationFrame(() => {
        hitEl.scrollIntoView({ block: 'nearest' });
        syncFade();
      });
    }
    syncFade();
    requestAnimationFrame(syncFade);
  }
  thingNote.key = t.key; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight;
}
function bindActs(el, t = state.thing) {
  for (const b of el.querySelectorAll('.tn-tied')) b.addEventListener('click', () => { const q = WORLD?.byKey.get(b.dataset.go); if (q) goThing(q); });
  for (const b of el.querySelectorAll('.tn-act[data-act-kind] button')) {
    b.addEventListener('click', async () => {
      const wrap = b.closest('.tn-act');
      if (!wrap || typeof env.mindAct !== 'function') return;
      const kind = wrap.dataset.actKind, id = wrap.dataset.actId, d = b.dataset.yes, yes = d === 'u' ? null : d === '1';
      const actKey = `${kind}:${id}`, prev = state.mindActed.get(actKey);
      if (prev?.busy) return;
      const { err: _old, ...keep } = prev || {};
      state.mindActed.set(actKey, { ...keep, busy: true });
      renderThingNote();
      let err = null;
      try { err = await env.mindAct(kind, id, yes); } catch { err = '送出失敗，請稍後再試。'; }
      state.mindActed.set(actKey, err ? { ...keep, err } : { v: yes === null ? null : yes ? 'yes' : 'no' });
      if (!err && kind === 'case') { const c = LIFE.cases?.find((q) => q.id === id); if (c) c.state = yes ? 'closed' : 'moving'; syncPlaces(); if (scene3d) scene3d.lastInputTime = performance.now(); }
      // 這段時間海可能已經拆掉，或已經走到別件去
      if (ctl.signal.aborted) window.dispatchEvent(new CustomEvent('sea-mind-judged', { detail: t?.key })); // 重掛過：請新的那一片海重畫
      else if (state.thing?.key === t?.key) renderThingNote();
    });
  }
}
/** 念頭的內容：同一件有好幾面（現在的說法、怎麼變來的…）時，用一排字切換 */
on(window, 'sea-mind-judged', (e) => { if (state.thing?.key === e.detail) renderThingNote(); });
/** 這一件現在的判斷：這次按過的優先，沒有就看資料 */
const mindJudged = (kind, id, was) => { const a = state.mindActed.get(`${kind}:${id}`); return a && 'v' in a ? a.v : was; };
const MIND_DONE = {
  proposal: { yes: '已收下這個說法，下一輪會更新。', no: '已記下先不要，維持原本的說法。' },
  maybe: { yes: '已收下，會放進想法裡。' },
  weave: { yes: '你說過這說得對。', no: '已記下不是這樣，下次整理就不會再出現。' },
  claim: { yes: '已收下。', no: '已退回。' },
  fact: { no: '已記下這句不對，知識庫下次整理會改。' },
  goalfact: { no: '已記下，下次會重看這件事。' },
  goalask: { yes: '已收下。', no: '已略過。' },
  case: { yes: '已記成結案。', no: '已記下還在跑。' },
};
/** 判斷按鈕：was＝資料裡原本的判斷；noLabel 空的就只有一顆。可能的想法、橋與拉扯判過還能收回 */
function mindActHtml(kind, id, yesLabel, noLabel, was = null) {
  if (typeof env.mindAct !== 'function' || !id) return '';
  const act = state.mindActed.get(`${kind}:${id}`), now = mindJudged(kind, id, was), off = act?.busy ? ' disabled' : '';
  const btn = (v, label) => `<button type="button" data-yes="${v}"${off}>${esc(label)}</button>`;
  const body = now ? `<span class="tn-act-done">${esc(MIND_DONE[kind][now])}</span>${kind === 'maybe' || kind === 'weave' || kind === 'fact' ? btn('u', '收回') : ''}` : (yesLabel ? btn('1', yesLabel) : '') + (noLabel ? btn('0', noLabel) : '');
  return `<div class="tn-act" data-act-kind="${esc(kind)}" data-act-id="${esc(id)}">${body}${act?.err ? `<span class="tn-act-err">${esc(act.err)}</span>` : ''}</div>`;
}
/** 「怎麼想的」裡不是原話的那幾頁 */
const movePage = (g) => (g.claims
  ? g.claims.map((c) => `<p>${esc(c.text)}</p><div class="tn-cap">依據：${esc(c.ev)}</div>${mindActHtml('claim', c.id, '收下', '退回', c.v)}`).join('')
  : g.say.map((x) => `<p>${esc(x)}</p>`).join(''));
function mindNote(t, say) {
  const r = t.raw, P = [], para = (x) => (x ? `<p>${esc(x)}</p>` : ''), dated = (d, x, c = '') => `<p class="${c}"><span class="tn-d">${esc(d.slice(5))}</span>${esc(x)}</p>`;
  let when = '', title = t.full, foot = '';
  const rounds = (L) => [...L].reverse().map((o, n) => dated(o.date, o.text, n ? 'tn-old' : '') + (n === 0 && o.why ? para(o.why) : '')).join('');
  if (t.mind === 'face') {
    when = `人生觀・${r.sub}`; title = r.claim;
    P.push(['現在的說法', `<div class="tn-cap">撐著它的判準：${r.principles.map((id) => esc(WORLD.byKey.get(`heart/${id}`)?.full || '')).filter(Boolean).join('、')}</div>`]);
    if (r.tension?.text) P.push(['還拿不準的', para(r.tension.text)]);
    if (r.rounds?.length > 1) P.push([`改過 ${r.rounds.length - 1} 次`, rounds(r.rounds)]);
    if (r.proposal) P.push(['有新的說法', `<p>${esc(r.proposal.text)}</p>${para(r.proposal.why)}${r.proposal.tension ? `<div class="tn-cap">還拿不準的也會換成：${esc(r.proposal.tension)}</div>` : ''}${mindActHtml('proposal', r.proposal.id || r.id, '收下這個說法', '先不要', r.proposal.v || null)}`]);
  } else if (t.mind === 'rule') {
    when = `判準「${r.name}」・${r.ins.length} 件想通的事撐著它`; title = r.text;
    P.push(['什麼時候用', para(r.use)]);
    if (r.bridge) P.push(['在哪裡成立', para(r.bridge)]);
    if (r.tension) P.push(['什麼時候會失靈', para(r.tension)]);
    if (r.rounds?.length > 1) P.push([`改過 ${r.rounds.length - 1} 次`, rounds(r.rounds)]);
  } else if (t.mind === 'ins') {
    when = `${agoText(r.d, LIFE.now)}・${longDate(r.d)}`;
    const star = (id) => WORLD?.byKey.get(`heart/${id}`), prev = tiesOf(r).filter((x) => star(x.id)), next = THINGS.filter((q) => q.mind === 'ins').flatMap((q) => tiesOf(q.raw).filter((x) => x.id === r.id).map((x) => ({ ...x, id: q.id }))).sort((a, b) => star(a.id).d.localeCompare(star(b.id).d));
    const tie = (x) => { const q = star(x.id); return `<button type="button" class="tn-tied" data-go="heart/${esc(x.id)}"><span class="tn-d">${esc(dayText(q.d, LIFE.now))}・${esc(agoText(q.d, LIFE.now))}</span>${esc(q.full)}</button><p><b>${esc(x.k)}${x.how ? `：${esc(x.how)}` : ''}</b>${x.why ? `<br>${esc(x.why)}` : ''}</p>`; };
    const own = r.w.replace(/\*\*/g, '').replace(/^\s*(\d+\.|[-*])\s+/, ''); P.push(['', `${say(own.startsWith(r.t) ? own.slice(r.t.length).replace(/^[。，；、\s]+/, '') : own)}<div class="tn-cap">接著以前的</div>${prev.length ? prev.map(tie).join('') : '<p>還沒找到跟以前哪一則有關。</p>'}${next.length ? `<div class="tn-cap">後來又想到</div>${next.map(tie).join('')}` : ''}`]);
  } else if (t.mind === 'bridge' || t.mind === 'pull') {
    when = t.mind === 'bridge' ? '連得起來的' : '互相拉扯的'; title = r.title || ''; P.push(['', para(r.text) + mindActHtml('weave', r.id, '說得對', '不是這樣', r.ok ? 'yes' : null)]);
  } else if (t.nudge) {
    when = '現在用得上'; P.push(['', para(r.point) + `<div class="tn-cap">為什麼現在想起它：${esc(r.why)}</div>`]);
  } else if (t.maybe) {
    when = r.again ? `又想起來・${longDate(r.again.at)}` : `可能的想法${/^\d{4}-\d\d-\d\d$/.test(r.since) ? `・${longDate(r.since)}` : ''}`;
    const kbHtml = r.kb?.name
      ? `<div class="tn-cap">知識庫：${esc(r.kb.name)}</div>${para(r.kb.quote)}${para(r.kb.excerpt)}`
      : '';
    P.push(['想做什麼', para(r.idea) + (r.again ? `<div class="tn-cap">${esc(r.again.reason)}</div>` : '')], ['為什麼會想到', para(r.why) + kbHtml], ['最小的一步', para(r.step)], ['風險', para(r.risk)]);
    foot = mindActHtml('maybe', r.id, '可以做', '', r.accepted ? 'yes' : null);
  } else if (t.back) {
    when = `反覆回來・${r.chain.length} 次`; P.push(['', para(r.note) + r.chain.map((id) => { const q = WORLD.byKey.get(`ideas/${id}`); return q ? dated(q.d, q.full) : ''; }).join('')]);
  } else if (t.how) {
    when = r.pages ? '從全部想法看出來的' : '你想事情的方式';
    if (r.pages) for (const g of r.pages) P.push([g.t, movePage(g)]);
    else P.push(['', para(r.d) + r.q.map((x) => dated(x.date, `「${x.text}」`)).join('')]);
  } else {
    when = `明日報告・${longDate(r.date)}`; title = r.title; for (const s of r.secs) P.push([s.t, s.say.map(para).join('')]);
  }
  const n = clamp(state.notePage?.key === t.key ? state.notePage.n : 0, 0, P.length - 1);
  const tabs = P.length > 1 ? `<div class="tn-tabs">${P.map((p, i) => `<button type="button" data-page="${i}"${i === n ? ' aria-current="true"' : ''}>${esc(p[0])}</button>`).join('')}</div>` : '';
  return `<div class="tn-when">${esc(when)}</div>${title ? `<h2>${esc(title)}</h2>` : ''}${tabs}${P[n][1]}${foot}`;
}
/** 沿著水流走：這件事從哪來、後來變成什麼 */
function mindLinks(t, link) {
  const r = t.raw, go = (key, pre, post = ' ›') => { const q = WORLD?.byKey.get(key); if (q) link(`${pre}${q.full.length > 14 ? q.full.slice(0, 13) + '…' : q.full}${post}`, () => goThing(q), 'is-case'); };
  if (t.mind === 'face') for (const p of r.principles) go(`heart/${p}`, '判準：');
  if (t.mind === 'rule') { for (const f of LIFE.heart.faces) if (f.principles.includes(r.id)) go(`heart/${f.id}`, '人生觀：'); const i = [...r.ins].sort((a, b) => b.d.localeCompare(a.d))[0]; if (i) go(`heart/${i.id}`, '最近一次：'); }
  if (t.mind === 'ins') { if (r.rule) go(`heart/${r.rule}`, '撐著判準：'); if (r.idea) go(`ideas/${r.idea}`, '來自想法：'); for (const w of r.who || []) go(`people/${w}`, '跟誰：'); }
  if (t.mind === 'bridge' || t.mind === 'pull') for (const e of r.ends) go(`heart/${e}`, '');
  if (t.nudge && r.star) go(`stars/${r.star}`, '看做法：');
  if (t.maybe) {
    if (r.ideaId) go(`ideas/${r.ideaId}`, '想法：');
    if (r.ins) go(`heart/${r.ins}`, '心得：');
    if (r.kb?.topicId) {
      if (WORLD?.byKey.get(`stars/${r.kb.topicId}`)) go(`stars/${r.kb.topicId}`, '知識：');
      else if (r.kb.name) link(`知識：${r.kb.name.length > 14 ? r.kb.name.slice(0, 13) + '…' : r.kb.name} ›`, () => goFind(r.kb.name), 'is-case');
    }
  }
  if (t.back) go(`ideas/${r.chain[r.chain.length - 1]}`, '最近這次：');
  if (t.place === 'ideas' && !t.maybe && !t.back && !t.how) { for (const f of r.f || []) go(`ideas/${f}`, '從這個長出來：'); for (const q of THINGS) { if (q.place === 'ideas' && q.raw?.f?.includes(r.id)) go(q.key, '後來變成：'); if (q.mind === 'ins' && q.raw.idea === r.id) go(q.key, '讓你想通：'); } }
}
/** 一件事當時怎麼寫的：看到它才抓，抓到補上 */
const SAID = new Map();
function eventSaid(id) {
  if (SAID.has(id)) return SAID.get(id);
  SAID.set(id, ''); if (!env.loadSay) return '';
  env.loadSay(id).then((x) => { SAID.set(id, x); if (x && !ctl.signal.aborted && state.thing?.raw?.id === id) renderThingNote(); }, () => { // 說讀不到；過一陣子再點開會重試
    SAID.set(id, '（這件事的原文暫時讀不到）'); setTimeout(() => SAID.delete(id), 15000);
    if (!ctl.signal.aborted && state.thing?.raw?.id === id) renderThingNote();
  });
  return '';
}
function renderSunNote(el) {
  const W0 = LIFE.way, t = state.thing, moon = t?.wk === 'moon', g = W0?.find((x) => x.code === state.goalCode) || W0?.[0], esc1 = (x) => (x ? `<p>${esc(x)}</p>` : '');
  const mk = (box, text, fn, on = true, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.disabled = !on; b.addEventListener('click', fn); el.querySelector(box).appendChild(b); };
  const row = (d, x) => `<p><span class="tn-d">${esc(d)}</span>${esc(x)}</p>`, put = (tabs, body) => { el.innerHTML = `${tabs}<div class="tn-body">${body}</div><div class="tn-act"></div><div class="tn-links"></div><div class="tn-nav"></div>`; };
  const goalTabs = W0?.length > 1 && !moon ? `<div class="tn-tabs">${W0.map((x) => `<button type="button" data-goal="${esc(x.code)}"${x === g ? ' aria-current="true"' : ''}>${esc(x.t)}</button>`).join('')}</div>` : '';
  if (moon && t.raw.code !== 'new') {
    const m = t.raw; put('', `<div class="tn-when">${{ done: '走到了', paused: '先放著', dropped: '放下了' }[m.status]}${m.d ? `・${longDate(m.d)}` : ''}</div><h2>${esc(m.t)}</h2>${esc1(m.detail)}${m.days ? `<div class="tn-cap">走了 ${m.days} 天</div>` : ''}`);
    if (m.status !== 'done') mk('.tn-act', '再走一次', () => goalAct(m, 'active')); mk('.tn-nav', '回到目標', leaveThing);
  } else if (!g) {
    put('', W0 ? '<p>現在沒有進行中的目標。</p>' : state._thingsReady ? '<p>目標暫時讀不到，等等再看。</p>' : ''); if (W0) mk('.tn-act', '寫下一個目標', () => writeGoal(null));
  } else if (t?.wk === 'way') {
    put(goalTabs, wakeNote(t, { esc, longDate, state, WORLD, LIFE, act: mindActHtml, said: eventSaid })); const L = neighbours(t), i = L.indexOf(t);
    const day = WORLD?.timeRiver?.meta?.periodMap?.get(`day/${t.d}`) || WORLD?.byKey.get(`days/${t.d}`); if (day && !day.missing) mk('.tn-links', `看 ${t.d.slice(5)} 那天 ›`, () => goThing(day), true, 'is-case');
    const dm = WORLD?.byKey.get(`dims/${t.raw.dim}`); if (dm) mk('.tn-links', `影響到：${dm.full} ›`, () => goThing(dm), true, 'is-case');
    const q = t.raw.from && WORLD?.peek(t.raw.from); if (q) mk('.tn-links', `出自：${q.full.length > 13 ? q.full.slice(0, 12) + '…' : q.full} ›`, () => goThing(q), true, 'is-case');
    mk('.tn-nav', '‹ 前一個', () => stepThing(-1), i > 0); mk('.tn-nav', '後一個 ›', () => stepThing(1), i < L.length - 1); mk('.tn-nav', '回到目標', leaveThing);
  } else {
    const to = g.ev.filter((e) => e.way === 'to').length, asks = (g.ask || []).map((q) => { const r = q.ref && WORLD?.peek(q.ref); return `<p>${esc(q.t)}${r ? `：${esc(r.full)}` : ''}</p>${q.why ? `<div class="tn-cap">${esc(q.why)}</div>` : ''}${mindActHtml('goalask', `${g.code}|${q.id}`, '收下', '略過')}`; }).join(''), ties = g.ties || [], by = (k) => ties.filter((x) => x.ref.startsWith(k)), past = g.past || [];
    const P = [['現在', `${W0.length > 1 ? '' : `<h2>${esc(g.t)}</h2>`}${esc1(g.say)}${g.ev.length ? `<p>最近 ${g.ev.length} 件事裡，${to} 件往這裡走。</p><div class="tn-cap">一道光是一件事：射出去的往這裡走，光環缺一口的是往別處去。右邊最近</div>` : '<p>最近還沒寫到跟它有關的事。</p>'}${asks}`], ['為什麼', `${esc1(g.detail)}${by('heart').length ? `<div class="tn-cap">你相信的事</div>${by('heart').map((x) => tie(x)).join('')}` : ''}`], ['推著它的想法', by('ideas').map((x) => tie(x)).join('') || '<p>還沒有想法接到這裡。</p>'], past.length && [`改過 ${past.length} 次`, `${row(g.since ? longDate(g.since) : '現在', g.t)}${past.map((x) => row(x.d.slice(5), x.t)).join('')}`], LIFE.goalsPast?.length > 3 && ['以前的', LIFE.goalsPast.map((x) => row({ done: '走到了', paused: '先放著', dropped: '放下了' }[x.status], x.t)).join('')], false && [``, `${row(g.since ? longDate(g.since) : '現在', g.t)}${past.map((x) => row(x.d.slice(5), x.t)).join('')}`]].filter(Boolean);
    const n = clamp(state.notePage?.key === `goal/${g.code}` ? state.notePage.n : 0, 0, P.length - 1);
    put(`${goalTabs}<div class="tn-tabs">${P.map((p, i) => `<button type="button" data-page="${i}"${i === n ? ' aria-current="true"' : ''}>${esc(p[0])}</button>`).join('')}</div>`, P[n][1]);
    for (const b of el.querySelectorAll('[data-page]')) b.addEventListener('click', () => { state.notePage = { key: `goal/${g.code}`, n: +b.dataset.page }; renderThingNote(); });
    for (const b of el.querySelectorAll('[data-tie]')) b.addEventListener('click', () => { const q = WORLD?.find(b.dataset.tie); if (q) goThing(q); });
    for (const b of el.querySelectorAll('[data-untie]')) b.addEventListener('click', () => { const was = g.ties; g.ties = was.filter((x) => x.ref !== b.dataset.untie); void keepGoal(g.code, 'untie', b.dataset.untie, () => { g.ties = was; }); renderThingNote(); });
    if (n === 1 || n === 2) mk('.tn-act', n === 1 ? '從心得裡接一條過來' : '從想法裡接一條過來', () => startTie(g, n === 1 ? 'heart' : 'ideas'));
    else { mk('.tn-act', '改這句話', () => writeGoal(g)); mk('.tn-act', '走到了', () => goalAct(g, 'done')); mk('.tn-act', '先放著', () => goalAct(g, 'paused')); mk('.tn-act', '放下', () => goalAct(g, 'dropped')); }
  }
  for (const b of el.querySelectorAll('[data-goal]')) b.addEventListener('click', () => { state.goalCode = b.dataset.goal; if (WORLD) WORLD.goalCode = state.goalCode; if (state.thing) leaveThing(); else renderThingNote(); scene3d.lastInputTime = performance.now(); });
  for (const c of ['.tn-act', '.tn-links', '.tn-nav']) { const b = [...el.children].find((x) => x.matches(c)); if (b && !b.childElementCount) b.remove(); }
  bindActs(el); el.hidden = false; thingNote.key = 'sun'; thingNote.w = el.offsetWidth; thingNote.h = el.offsetHeight;
}
const tie = (x) => { const q = WORLD?.peek(x.ref); return q ? `<p class="tn-tie"><button type="button" data-tie="${esc(x.ref)}">${esc(q.full)} ›</button><button type="button" data-untie="${esc(x.ref)}">拿掉</button></p>` : ''; };
/** 目標的字直接寫在黑日裡 */
function writeGoal(g) {
  const c = scene3d.project(...(() => { const q = THINGS.find((x) => x.wk === 'core'); return q && g ? [q.x, q.y, q.z] : [0, 0, 0]; })()), s = scene3d.sunAt() || c, R = (scene3d.height * .5) / Math.tan(scene3d.fov * .5) * (scene3d.sunR || .14); if (!s) return;
  if (WORLD) WORLD.goalCode = null; inkAt({ x: s.x, y: s.y - 30, w: R * 1.62, size: state.mobile ? 19 : 25, text: g?.t || '', hint: g ? '改好按 Enter' : '想往哪裡走？', center: true }, (text) => goalAct(g || { code: 'new' }, 'write', text));
  const back = () => { if (WORLD) WORLD.goalCode = state.goalCode; scene3d.lastInputTime = performance.now(); }, a = $('ink').querySelector('textarea'); a.addEventListener('blur', back, { once: true });
}
/** 目標存不進去：放回原樣再說原因。新寫的目標存好後換成正式的編號 */
async function keepGoal(code, how, arg, undo) {
  let r = null; try { r = await env.goalAct?.(code, how, arg); } catch { r = { err: '沒有連上，等一下再試' }; } if (ctl.signal.aborted) return null;
  if (r?.err) { undo(); seaSays(`沒有存成：${r.err}`); renderThingNote(); } return r;
}
function redrawGoals() { THINGS = WORLD.updateWake(LIFE); if (state.goalCode !== null && !LIFE.way.some((g) => g.code === state.goalCode)) state.goalCode = LIFE.way[0]?.code || null; WORLD.goalCode = state.goalCode; if (state.thing) state.thing = WORLD.find(state.thing.key); WORLD.sel = state.thing; if (state.mode === 'place' && state.place === 'sun') applyMode({ preserveCamera: true }); else renderThingNote(); }
function goalAct(g, how, text) {
  g = LIFE.way.find((x) => x.code === g.code) || (LIFE.goalsPast || []).find((x) => x.code === g.code) || g; // 寫字時資料可能剛好重抓過，要改的是現在這一份
  const W0 = LIFE.way, was = { way: [...W0], past: [...(LIFE.goalsPast || [])], t: g.t, old: [...(g.past || [])], code: state.goalCode };
  void keepGoal(g.code, how, text, () => { LIFE.way = was.way; LIFE.goalsPast = was.past; if (g.code !== 'new') { g.t = was.t; g.past = was.old; } state.goalCode = was.code; redrawGoals(); }).then((r) => { if (!r?.code) return; const n = LIFE.way.find((x) => x.temp); if (n) { if (state.goalCode === n.code) state.goalCode = r.code; n.code = r.code; delete n.temp; redrawGoals(); } });
  if (how === 'write' && g.code === 'new') { const n = { code: `G-${Date.now()}`, temp: true, t: text, detail: '', say: '', since: LIFE.now, ev: [], ask: [], ties: [], past: [] }; W0.push(n); state.goalCode = n.code; }
  else if (how === 'write') { (g.past ||= []).unshift({ d: LIFE.now, t: g.t }); g.t = text; }
  else if (how === 'active') { LIFE.goalsPast = LIFE.goalsPast.filter((x) => x !== g); W0.push({ ev: [], ask: [], ties: [], past: [], say: '', ...g }); state.goalCode = g.code; }
  else { LIFE.way = W0.filter((x) => x !== g); (LIFE.goalsPast ||= []).unshift({ ...g, status: how, d: LIFE.now }); state.goalCode = LIFE.way[0]?.code || null; }
  THINGS = WORLD.updateWake(LIFE); state.thing = null; WORLD.goalCode = state.goalCode; history.replaceState(history.state, '', '#sea/sun'); applyMode({ preserveCamera: true });
}
/** 接一條過來：走到想法或星空，點到的那一個就接上目標 */
function startTie(g, place) { state.tie = { code: g.code, page: place === 'heart' ? 1 : 2 }; goPlace(place); root.classList.add('is-tying'); $('tie-hint').textContent = `點一個，接到「${g.t}」・Esc 不接了`; }
function endTie(t) {
  const T = state.tie, g = LIFE.way?.find((x) => x.code === T.code); state.tie = null; root.classList.remove('is-tying'); $('tie-hint').textContent = '';
  if (t && g) { const was = g.ties || []; g.ties = [{ ref: t.key }, ...was.filter((x) => x.ref !== t.key)]; if (was.some((x) => x.ref === t.key)) g.ties = was; else void keepGoal(g.code, 'tie', t.key, () => { g.ties = was; }); } state.goalCode = T.code; state.notePage = { key: `goal/${T.code}`, n: T.page }; goPlace('sun');
}
let ideaQuick = null;
/** 滑過時的一行：放了多久、會用在哪 */
const ideaLine = (i) => { const n = Math.max(0, Math.round((Date.parse(LIFE.now) - Date.parse(i.d)) / 864e5)), s = i.tie?.to?.map((x) => ARCH.islandByKey.get(x.stop)).find(Boolean); return [i.b === 'land' ? `${longDate(i.d)}想到，做成了` : `${i.st === 'shelved' ? '先擱著・' : i.st === 'doing' ? '正在做・' : i.st === 'evaluating' ? '還在評估・' : ''}${n < 1 ? '今天想到的' : n < 60 ? `${n} 天前想到` : `${Math.round(n / 30)} 個月前想到`}`, s ? `會用在${s.harbourName.split('、')[0]}・${s.name}` : '', i.v ? `價值 ${i.v}・難度 ${i.e || '—'}` : ''].filter(Boolean).join('　'); };
function updateIdeaQuick() {
  const B = WORLD?.board?.lamps; if (!B) return; B.said = state.ideaSaid;
  ideaQuick ||= mountIdeaQuick($('stage'), state.ideaSaid, ideaLine, ideaTalk);
  if (state.thing?.place === 'ideas') B.show(state.thing); // 打開過的，回來時還在最前面
  const h = WORLD.hot, q = h?.of || h, sky = q && B.rects.get(q)?.sky ? q : null, keep = ideaQuick.tick(sky, B, B.on && !scene3d.fly && !state.textView, scene3d.width, scene3d.height, state.mobile); if (keep && keep !== B.front()) WORLD.hot = keep;
}
function updateThingNote() {
  updateIdeaQuick(); if (state.place === 'days' && !state.thing) markYear();
  const el = $('thing-note'), W = scene3d.width, H = scene3d.height, home = state.mode === 'place' && state.place === 'today' && !state.thing && !state.query;
  // 今天：日蝕與群島自己就是入口
  const sun = $('sun-spot'), isl = $('isles-spot'), sp = home && scene3d.sunAt();
  const put = (n, p, dx, dy) => { const on = p && p.x > 60 && p.x < W - 130 && p.y > 60 && p.y < H - 60; n.classList.toggle('is-on', !!on); if (on) n.style.transform = `translate3d(${(p.x + dx).toFixed(1)}px,${(p.y + dy).toFixed(1)}px,0) translate(-50%,-50%)`; };
  const R = (H * .5) / Math.tan(scene3d.fov * .5) * .078;
  sun.style.width = sun.style.height = `${(R * 2.5).toFixed(0)}px`; put(sun, sp, 0, 0);
  put(isl, home && !scene3d.fly ? scene3d.project(6, 1, 30) : null, 0, 0);
  if (WORLD) WORLD.reefOf = state.thing?.reef ? state.thing.raw.h : (state.mode === 'isle' || (state.mode === 'explore' && scene3d.eye[1] <= 26 * SPREAD)) ? focusHarbour() : null;
  thingNote.rect = null;
  { // 六維：游標沿著稜線走，看那天幾分
    const dn = $('ridge-day'), q = state.mode === 'place' && state.place === 'dims' && !scene3d.fly && mouseAt ? (state.thing || WORLD?.hot) : null;
    const g = q?.ridge && mouseAt[1] > 90 ? WORLD.dayAt(q, mouseAt[0]) : null, on = !!g && Math.abs(mouseAt[1] - g.y) < 170;
    dn.classList.toggle('is-on', on);
    if (on) { dn.textContent = `${g.d.slice(5)}　${g.v === null ? '沒有紀錄' : Math.round(g.v)}`; dn.style.transform = `translate3d(${g.x.toFixed(1)}px,${g.y.toFixed(1)}px,0) translate(-50%,-100%)`; }
  }
  scene3d.scrimSoft = state.mode === 'place'; root.classList.toggle('is-flow', !!WORLD?.flow.on); root.classList.toggle('is-reading', !!state.view || (state.place === 'days' && !!WORLD?.flow.on) || state.place === 'find' || (state.place === 'tower' && !!state.thing?.tw && state.thing.tw !== 'self'));
  if (el.hidden) { scene3d.scrimRect = state.mode === 'place' ? null : scene3d.scrimRect; return; }
  const ready = !scene3d.fly || (performance.now() - scene3d.fly.t0) / scene3d.fly.dur > .82;
  el.classList.toggle('is-on', ready);
  const w = thingNote.w, h = thingNote.h; let x, y;
  if (state.mobile) {
    const tb = $('time-bars');
    const twb = $('taiwan-bars');
    const bot = tb && !tb.hidden ? (tb.offsetHeight + 22) : (twb && !twb.hidden ? (twb.offsetHeight + 48) : 62);
    x = 18; y = thingNote.key === 'flow' ? 84 : Math.max(96, H - h - bot);
  }
  else if (thingNote.key === 'flow') { x = W - w - 40; y = 104; }
  else if (thingNote.key === 'tower') { x = WORLD?.towerTab === 'box' ? 40 : W - w - 40; y = clamp(H * .5 - h * .5, 150, H - h - 90); }
  else if (thingNote.key === 'sun') { x = LIFE.way?.length ? 24 : W * .10; y = clamp(H * .36, 150, H - h - 70); }
  else {
    const t = state.thing, bd = WORLD?.board?.open.has(t), b = t?.photo ? t.pbox : t?.box, ins = t?.mind === 'ins'; if (!b && !bd && !ins) return;
    if (ins) { x = clamp(W * .64, 40, W - w - 36); y = clamp(H * .24, 120, H - h - 92); }
    else if (bd) { x = clamp(W * .70, 40, W - w - 28); y = clamp(H * .27, 96, H - h - 64); }
    else if (t.ridge && t.pbox) {
      if (t.raw?.id === 'fitness') {
        x = clamp(W * 0.56, 40, W - w - 36);
        y = clamp(H * 0.62, 100, H - h - 44);
      } else {
        x = clamp(t.pbox.left + 20, 40, W - w - 36);
        y = clamp(t.pbox.bottom + 34, 96, H - h - 40);
      }
    }
    else if (t.twStop) { x = clamp(Math.max(b.right + 150, W * 0.64), W * 0.60, W - w - 28); y = clamp(H * 0.28, 100, H - h - 84); }
    else if (t.isPeriod) { x = W * 0.46; y = H * 0.75; } // 那道浪前面的水上
    else if (t.cg) { x = clamp(W * .62, 40, W - w - 36); y = clamp(H * .27, 96, H - h - 64); }
    else if (t.wk || t.star && t.raw.know || t.place === 'people' && t.raw.meet?.length) { x = clamp(W * (t.wk === 'jar' ? .56 : t.place === 'uses' ? .665 : .635), 40, W - w - 36); y = clamp(H * .27, 96, H - h - 64); }
    else { x = clamp(b.right + (t.mind || t.back ? 64 : 34), 40, W - w - 36); y = clamp((t.photo ? b.top + 8 : b.top - 8), 96, H - h - 64); }
  }
  el.style.transform = `translate3d(${x.toFixed(0)}px,${y.toFixed(0)}px,0)`;
  const rect = { left: x, top: y, right: x + w, bottom: y + h };
  thingNote.rect = ready ? rect : null;
  scene3d.scrimRect = ready && !(state.mobile && WORLD?.flow.on) ? rect : null; // 手機讀字時，說明底下就是內文，不能壓暗
}

// ── 啟動 ──
function init() {
  try {
    DATA = env.world;
    ARCH = buildArchipelago(DATA);
    buildSearchIndex();
    LIFE = env.life;
    if (env.things) { joinThings(LIFE, env.things); state._thingsReady = true; LIFE.stopName = stopName; }
    prepareThings();
  } catch (err) {
    env.onError(err);
    return;
  }

  if (!history.state || typeof history.state.depth !== 'number') {
    history.replaceState({ depth: 0, parentHash: null }, '', window.location.hash || window.location.pathname + window.location.search);
  }

  renderRecentCasesDock();
  bindEvents();

  if (forceNoGL) {
    openTextFallback();
    return;
  }

  try {
    const s3 = new Scene3D($('sea'), {
      reducedMotion, on, stage: $('stage'), textOpen: () => state.textView,
      onFrame: update3DLabels,
      getRoute: getVoyageRoute,
      onCameraMove: syncCameraUI,
      onPickShip: (ship) => navigateToCase(ship.name, 0),
      onPickIsland: (isl) => navigateToIsle(isl.harbourId, isl.stopId || null),
      onPickThing: (t) => { if (!state.tie && WORLD?.board?.lamps.on && WORLD.board.lamps.toFront(t)) { scene3d.lastInputTime = performance.now(); return; } goThing(t); },
      onWheelThing: (dy) => wheelThing(dy),
      onDragThing: (dx, dy, touch) => { if (touch && WORLD?.board?.lamps.on) { WORLD.board.lamps.scroll(dy * .02); return true; } if (touch && state.mode === 'place' && state.place === 'days' && !state.thing && WORLD?.timeRiver) { WORLD.timeRiver.scroll(dy * .022); return true; } if (!WORLD?.flow.on) return false; WORLD.flow.scroll(-dy); return true; },
      onWheelVoyage: (deltaY) => {
        const now = performance.now();
        if (now < wheelLockUntil) return;
        wheelLockUntil = now + 320;
        stopAutoSail();
        stepToLeg(state.legIdx + (deltaY > 0 ? 1 : -1), { animate: true });
      },
    });
    if (s3.mode === 'webgl2') {
      scene3d = s3;
      state.use3D = true;
      scene3d.setArchipelago(ARCH);
      buildWorldLabelDOM();
      bindHover();
      try { WORLD = new World3D(scene3d, THINGS, env.loadPhoto); WORLD.obstacles = () => [...cachedHudObstacles, ...(thingNote.rect ? [thingNote.rect] : []), ...(state.mode === 'place' ? [] : WORLD.domPlaced || [])]; scene3d.world = WORLD; } catch (err) { console.error('海上的字畫不出來：', err); }
    } else {
      openTextFallback();
      return;
    }
  } catch (err) {
    console.warn('WebGL2 啟動失敗，切換文字版：', err);
    openTextFallback();
    return;
  }

  const parsed = parseHash();
  state.mode = parsed.mode;
  state.caseName = parsed.caseName || null;
  state.legIdx = parsed.legIdx || 0;
  state.isleHarbourId = parsed.isleHarbourId || null;
  state.isleStopId = parsed.isleStopId || null;
  state.place = parsed.place || null; state.view = parsed.view || null; state.viewAt = parsed.at || null;
  state.thing = parsed.thing || null;
  state.timeLevel = parsed.timeLevel || 'day';
  state.timePeriod = parsed.timePeriod || null;
  state.timeStopIdx = parsed.timeStopIdx || 0;
  state._pendingTimeAnchor = parsed.pendingAnchor || null;
  waitForHash(parsed.pendingTimeHash || null);
  keepRouteStop(parsed);
  applyParsedPhraseState(parsed);
  if (parsed.canonicalTime && window.location.hash !== parsed.canonicalTime) {
    history.replaceState(history.state, '', parsed.canonicalTime);
  }
  if (parsed.place === 'ideas') state.ideaFilter = parsed.ideaFilter || 'all';
  if (parsed.place === 'heart') state.mindFilter = parsed.mindFilter || 'all';
  if (WORLD) { WORLD.mindFilter = state.mindFilter; WORLD.ideaFilter = state.ideaFilter; }
  if (state.thing?.isPeriod && !state.thing.missing && !state.thing.raw.detailLoaded && !state.thing.raw.loading) {
    env.loadPeriodDetail?.(state.thing.periodLevel, state.thing.periodId, false);
  }
  applyMode({ immediate: true });
  if (parsed.twFilter) applyTwRoute(parsed.twFilter);
  scene3d.start();
}


/** 資料補齊後，把先前等著的網址接上；有接手回 true */
function resolvePending() {
  // 若使用者一進來就直達尚未到位的期別或 #sea/ahead，資料補齊後平順接上（不強彈已手動移開的鏡頭）
  // 等資料的時候自己走去別處了（網址已經不同）：不要拉回來
  if (state._pendingTimeHash && state._pendingAt !== null && window.location.hash !== state._pendingAt) waitForHash(null);
  if (state._pendingTimeHash) {
    const target = state._pendingTimeHash;
    const parsed = parseHash(target);
    if (!parsed.pendingTimeHash) {
      state._pendingTimeHash = null;
      const settled = canonicalSeaPlaceHash(window.location.hash); // 從舊網址進來的，換成海上的網址
      if ((parsed.canonicalTime || settled) && !parsed.missing) history.replaceState(history.state, '', parsed.canonicalTime || settled);
      state._invalidPeriodNotice = parsed.invalidPeriodLevel ? '沒有這一期' : null;
      if (parsed.invalidPeriodLevel) {
        const fallbackHash = `#time/${parsed.invalidPeriodLevel}`;
        if (window.location.hash !== fallbackHash) {
          history.replaceState(history.state, '', fallbackHash);
          routing = true; try { env.onRoute(fallbackHash); } finally { routing = false; }
        }
        state.timeLevel = parsed.invalidPeriodLevel;
        state.timePeriod = null;
        state.timeStopIdx = 0;
        state.thing = null;
        syncPlaces();
        syncTimeBars();
        renderThingNote();
        refreshCachedMetrics();
        scene3d?.renderNow();
        return true;
      }
      state.mode = parsed.mode;
      state.place = parsed.place || null; state.view = parsed.view || null; state.viewAt = parsed.at || null;
      state.thing = parsed.thing || null;
      state.timeLevel = parsed.timeLevel || state.timeLevel || 'day';
      state.timePeriod = parsed.timePeriod || null;
      state.timeStopIdx = parsed.timeStopIdx || 0;
      state._pendingTimeAnchor = parsed.pendingAnchor || null;
      keepRouteStop(parsed);
      applyParsedPhraseState(parsed);
      if (state.thing?.isPeriod && !state.thing.missing && !state.thing.raw.detailLoaded && !state.thing.raw.loading) {
        env.loadPeriodDetail?.(state.thing.periodLevel, state.thing.periodId, false);
      }
      applyMode({ immediate: false, preserveCamera: true });
      return true;
    }
  }
  return false;
}

const api = {
  pause() { if (!active) return; stopAutoSail(); active = false; scene3d?.stop(); },
  resume() {
    if (active) return; active = true;
    state.mobile = window.innerWidth <= 768; scene3d?.resize();
    routeNow(); scene3d?.start();
  },
  destroy() { stopAutoSail(); if (WORLD) WORLD.dispose?.(); clearTimeout(searchFrameTimer); active = false; ctl.abort(); scene3d?.stop(); scene3d?.gl?.getExtension('WEBGL_lose_context')?.loseContext(); if (window.__chart?.root === root) delete window.__chart; root.innerHTML = ''; },
  focusSearch() { (state.textView ? $('text-view').querySelector('.tv-find input') : $('search-input'))?.focus(); },
  patchTimeData(patch) {
    if (!LIFE || !WORLD) return;
    let changed = false;
    if (patch.listsReady) state._listsReady = true;
    if (patch.periods !== undefined) {
      const prevSelKey = state.thing?.key || null;
      const prevPeriodKey = state.timePeriod ? `${state.timePeriod.periodLevel}/${state.timePeriod.periodId}` : null;
      const prevStopId = state.thing?.isStop ? (state.thing.raw?.id || null) : null;
      const prevStopIdx = state.timeStopIdx;
      LIFE.periods = patch.periods;
      THINGS = WORLD.updateTimeRiver(LIFE);
      indexThingHay(THINGS.filter((t) => t.place === 'days'));
      if (prevPeriodKey) {
        const np = WORLD.timeRiver?.meta.periodMap.get(prevPeriodKey) || null;
        state.timePeriod = np;
        if (np?.stops?.length) {
          const matchedById = (state._userSteppedStop && prevStopId)
            ? np.stops.findIndex((s) => s.raw?.id === prevStopId)
            : -1;
          const nextIdx = state._routeStop ? resolveStopIndex(np.stops, state._routeStop)
            : matchedById >= 0 ? matchedById : (state._userSteppedStop ? clamp(prevStopIdx, 0, np.stops.length - 1) : 0);
          state.timeStopIdx = nextIdx;
          state.thing = np.stops[nextIdx];
          WORLD.timeRiver?.setBranch(np, nextIdx);
          if (state.mode === 'place' && state.place === 'days') showDay();
        } else {
          state.thing = np;
        }
        WORLD.sel = state.thing;
      } else if (state.thing?.sameDay) {
        openYears();
      } else if (prevSelKey && state.thing?.place === 'days') {
        state.thing = WORLD.byKey.get(prevSelKey) || null;
        WORLD.sel = state.thing;
      }
      changed = true;
    }
    if (patch.plan !== undefined) {
      const prevSelKey = state.thing?.place === 'ahead' ? state.thing.key : null;
      LIFE.plan = patch.plan || undefined;
      THINGS = WORLD.updateAhead(LIFE);
      indexThingHay(THINGS.filter((t) => t.place === 'ahead'));
      if (prevSelKey) {
        state.thing = WORLD.byKey.get(prevSelKey) || null;
        WORLD.sel = state.thing;
      }
      changed = true;
    }
    if (!changed && !patch.listsReady) return;
    rebuildPlacesNav();
    if (resolvePending()) return;
    syncPlaces();
    syncTimeBars();
    renderThingNote();
    refreshCachedMetrics();
    scene3d?.renderNow();
  },
  patchThings(things) {
    if (!LIFE || !WORLD) return;
    const keep = state.thing?.key || null;
    joinThings(LIFE, things); state._thingsReady = true; LIFE.stopName = stopName;
    THINGS = WORLD.updateWake(LIFE);
    { if (LIFE.uses?.length) buildWorldLabelDOM(); if (state.mode === 'isle') { renderIsleFloat(state.isleHarbourId, state.isleStopId); layJudges(); } }
    indexThingHay(THINGS.filter((t) => t.wk || t.star || t.place === 'people'));
    if (keep && state.place !== 'find' && !state.thing.sameDay) { state.thing = WORLD.find(keep); THINGS = WORLD.things; WORLD.openWake(state.thing); } // 正在找的那一件、歷年今天都不是海上的東西，留著
    if (!LIFE.way?.some((g) => g.code === state.goalCode)) state.goalCode = LIFE.way?.[0]?.code || null;
    WORLD.goalCode = state.goalCode; WORLD.wakeFilter = state.wakeFilter; WORLD.sel = state.thing;
    rebuildPlacesNav();
    if (resolvePending()) return;
    if (state.view && state.thing && state.place !== 'find' && state.place !== 'tower' && !WORLD.flow.on) { applyMode({ preserveCamera: true }); return; } // 網址要直接讀內文，內容這才到
    if (state.thing && !state.thing.sameDay && scene3d.placeCam) { // 沒自己轉過鏡頭（或還在飛過去的路上）才跟著調；轉過的只更新「回正」的位置
      const still = !!scene3d.fly || !scene3d.isRotatedFromDefault(), cam = thingCamera(state.thing);
      scene3d.placeCam = cam; scene3d.defaultCam = scene3d.getDefaultCamera(); if (still) flyFar(cam, 700);
    }
    syncPlaces(); syncMindBars(); syncTimeBars(); renderThingNote(); refreshCachedMetrics(); scene3d?.renderNow();
  },
  /** 燈塔的資料到了，或過一會兒更新。正在跟 HERMES 說話時，手上這段對話留著 */
  patchTower(tower) {
    if (!LIFE) return; const was = LIFE.tower, live = was?.talk.some((x) => x.busy || /^[aq]\d/.test(x.id)); if (live) { // 說話那頭還握著這個陣列：舊的對話補在前面；剛說的已經存進去的不重複
      if (was.partial) { const n = tower.talk.length - was.talk.length; was.talk.unshift(...tower.talk.filter((m, i) => i < n || !was.talk.some((x) => x.who === m.who && x.t === m.t))); } tower.talk = was.talk;
    }
    LIFE.tower = tower; if (!WORLD) return;
    const keep = state.thing?.tw ? state.thing.key : null, half = !!was?.partial, talking = live && state.view === 'talk', first = !was || half; THINGS = WORLD.updateTower(LIFE);
    if (keep) { state.thing = WORLD.byKey.get(keep) || WORLD.tower?.M.self || null; WORLD.sel = state.thing; }
    // 先端出來的只有版本歷程：其餘到齊了，照現在的網址重新走一次
    if (half && !talking && state.mode === 'place' && state.place === 'tower' && state.view !== 'ver') waitForHash(window.location.hash);
    if (first) { rebuildPlacesNav(); if (resolvePending()) return; }
    if (state.mode !== 'place' || state.place !== 'tower') return;
    if (state.view === 'ver' && WORLD.flow.on) renderThingNote(); /* 版本寫在程式裡，不會變，不重排 */ else if (state.view && WORLD.flow.on && (half || !talking)) reopenFlow(); else renderThingNote(); refreshCachedMetrics(); scene3d?.renderNow();
  },
  patchPeriodDetail(level, periodId, item) {
    if (!LIFE || !WORLD) return;
    const prevStopId = state.thing?.isStop ? (state.thing.raw?.id || null) : null;
    const wasOnStop = !!(state.thing?.isStop && state.thing.parentPeriod?.periodLevel === level && state.thing.parentPeriod?.periodId === periodId);
    const pThing = WORLD.updatePeriodStops(level, periodId, item);
    if (!pThing) return;
    THINGS = WORLD.things;
    indexThingHay([pThing]);
    if (state.mode === 'place' && state.thing?.sameDay && level === 'day' && periodId.slice(5) === state.thing.id) { const D = LIFE.periods.day, i = D.findIndex((p) => p.id === periodId); if (i >= 0) D[i] = item; openYears(); syncTimeBars(); renderThingNote(); scene3d?.renderNow(); return; }
    const viewingThis = state.mode === 'place' && state.place === 'days' && (
      state.timePeriod === pThing ||
      state.thing === pThing ||
      (state.thing?.isStop && state.thing.parentPeriod === pThing)
    );
    if (viewingThis && state._pendingDoneKey && (pThing.stops?.length || pThing.missing || item?.detailLoaded)) {
      const task = THINGS.find((x) => x.key === state._pendingDoneKey);
      state._pendingDoneKey = null;
      if (task && !doneStopOf(pThing, task)) {
        // 載入後才知道日報沒寫到這件：改顯示任務自己的卡片
        goThing(task, true);
        routing = true; try { env.onRoute(window.location.hash); } finally { routing = false; }
        return;
      }
    }
    if (viewingThis) {
      const pendingPh = state._pendingTodayPhrase;
      const isPendingForThis = !!(pendingPh && pendingPh.level === level && pendingPh.periodId === periodId && !state._userSteppedStop);
      if (pThing.stops?.length) {
        if (isPendingForThis) {
          applyPhraseMatchToPeriod(pThing, pendingPh.phrase, pendingPh.explicitStopId, { updateHashMode: 'replace' });
        } else {
          let idx = 0;
          const anchor = state._routeStop || state._pendingTimeAnchor;
          if (anchor) {
            idx = resolveStopIndex(pThing.stops, anchor);
          } else if (wasOnStop && prevStopId) {
            const matched = pThing.stops.findIndex((s) => s.raw?.id === prevStopId);
            idx = matched >= 0 ? matched : clamp(state.timeStopIdx, 0, pThing.stops.length - 1);
          } else {
            idx = clamp(state.timeStopIdx, 0, pThing.stops.length - 1);
          }
          state._pendingTimeAnchor = null;
          state.timePeriod = pThing;
          state.timeStopIdx = idx;
          state.thing = pThing.stops[idx];
        }
        WORLD.timeRiver?.setBranch(pThing, state.timeStopIdx);
        WORLD.sel = state.thing;
        showDay();
      } else {
        if (isPendingForThis && item?.detailLoaded) {
          state._pendingTodayPhrase = null;
          state._phraseMiss = { periodId, phrase: pendingPh.phrase };
        }
        state.thing = pThing; state.timePeriod = null;
        WORLD.sel = pThing; WORLD.flow.close(); // 剛才讀的那一天收起來，這一天的內容還在路上
      }
      syncTimeBars();
      renderThingNote();
      refreshCachedMetrics();
      scene3d?.renderNow();
    }
  },
};
// 資料補進來：沒有立體場景時只換資料；文字版開著就照新的資料重畫
const plain = {
  patchTimeData(p) { if (p.listsReady) state._listsReady = true; if (p.periods !== undefined) LIFE.periods = p.periods; if (p.plan !== undefined) LIFE.plan = p.plan || undefined; },
  patchThings(x) { joinThings(LIFE, x); state._thingsReady = true; },
  patchPeriodDetail(level, id, item) { const L = LIFE.periods?.[level], i = L ? L.findIndex((x) => x.id === id) : -1; if (i >= 0) L[i] = item; },
};
for (const k of ['patchTimeData', 'patchThings', 'patchTower', 'patchPeriodDetail']) {
  const full = api[k]; api[k] = (...a) => { if (!LIFE) return; if (WORLD || !plain[k]) full.apply(api, a); else plain[k](...a); if (state.textView) renderTextView(); };
}
// 顯示卡重置、休眠醒來：畫布已經沒用了，請外層整個重掛
$('sea').addEventListener('webglcontextlost', () => env.onLost(), { signal: ctl.signal });
try { init(); } catch (err) { api.destroy(); throw err; }
return api;
}
