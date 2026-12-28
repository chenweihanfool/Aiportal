// 一片海的骨架（引擎用 id 找元素，都限定在自己的容器裡）
export const SEA_MARKUP = `
  <canvas id="sea" aria-hidden="true"></canvas>

  <div id="stage" role="region" aria-label="海上">
    <nav id="places" aria-label="海上的地方"></nav>
    <div id="time-bars" hidden>
      <nav id="time-chapters" aria-label="這期章節" hidden></nav>
      <nav id="time-levels" aria-label="時間層級"></nav>
    </div>
    <nav id="taiwan-bars" aria-label="台灣島篩選" hidden></nav>
    <nav id="mind-bars" aria-label="念頭篩選" hidden></nav>
    <button id="sun-spot" type="button" aria-label="日蝕：看目標"><span>目標</span></button>
    <button id="isles-spot" type="button">業務群島</button>
    <section id="thing-note" aria-label="這一件的內容" hidden></section>
<p id="tie-hint" aria-live="polite"></p>
<div id="ink" hidden><textarea rows="1" spellcheck="false" aria-label="直接在這裡寫"></textarea><span class="ink-hint"></span></div>
<div id="ridge-day" aria-hidden="true"></div>

    <header id="hud-top" class="hud">
      <div id="hud-explore">
        <div class="explore-head-row">
          <button id="btn-back-dims" type="button" hidden>‹ 回到六維</button>
          <h1 id="overview-title">業務群島</h1>
          <button id="btn-mobile-cases" type="button" hidden>案件</button>
        </div>
        <p id="place-sub" hidden></p>
        <div class="search-wrap">
          <label for="search-input" class="sr-only">搜尋案件、檔案、想法、日子、人</label>
          <input id="search-input" type="search" autocomplete="off" spellcheck="false" placeholder="搜尋案件、檔案、想法、日子、人">
          <button id="search-clear" type="button" hidden aria-label="清除搜尋">清除</button>
        </div>
        <div id="search-results" role="region" aria-label="搜尋結果" hidden></div>
      </div>

      <div id="hud-voyage" hidden>
        <div class="voyage-head-row">
          <button id="btn-leave-ship" type="button">‹ 回群島</button>
          <h1 id="voyage-title"></h1>
        </div>
        <div class="voyage-sub-row">
          <span id="voyage-meta"></span>
          <button id="btn-auto-sail" type="button">自動航行</button>
        </div>
      </div>
    </header>

    <aside id="case-dock" aria-label="最近在走的案件">
      <div class="dock-head">
        <span class="dock-title">最近在走的案件</span>
        <button id="btn-all-cases" type="button">全部案件</button>
      </div>
      <div id="recent-cases-list"></div>
    </aside>

    <aside id="all-cases-panel" aria-label="全部案件列表" hidden>
      <div class="all-head">
        <span class="dock-title">全部案件</span>
        <button id="btn-close-all" type="button">收合</button>
      </div>
      <div class="search-wrap all-filter-wrap">
        <label for="all-cases-filter" class="sr-only">篩選案件名稱或業務</label>
        <input id="all-cases-filter" type="search" autocomplete="off" spellcheck="false" placeholder="打字篩選案名或業務">
      </div>
      <div id="all-cases-list"></div>
    </aside>

    <svg id="leader-svg" aria-hidden="true"></svg>
    <div id="world" aria-live="polite"></div>

    <section id="voyage-float" aria-label="本段航程紀錄" hidden></section>
    <section id="isle-float" aria-label="步驟島詳情" hidden></section>

    <div id="cam-controls">
      <span id="cam-hint">拖曳旋轉・右鍵平移・滾輪遠近</span>
      <button id="btn-reset-cam" type="button" hidden>回正</button>
    </div>

    <footer id="timeline-bar" aria-label="航程時間尺" hidden>
      <div id="timeline-months" hidden></div>
      <div class="timeline-row">
        <button id="btn-prev-leg" type="button">‹ 上一站</button>
        <div id="timeline-track" role="group" aria-label="各段時間點"></div>
        <button id="btn-next-leg" type="button">下一站 ›</button>
      </div>
    </footer>
  </div>

  <section id="text-view" aria-label="文字版群島與案件航程" hidden></section>

  <button id="btn-toggle-text" type="button" aria-pressed="false">用文字看</button>

`
