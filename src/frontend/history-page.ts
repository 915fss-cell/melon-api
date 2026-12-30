export const historyPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#10110f" />
    <meta name="description" content="Explore saved Melon chart snapshots by date or follow every chart position for songs in the playlist." />
    <title>Chart History — Melon Charts</title>
    <link rel="preconnect" href="https://cdnimg.melon.co.kr" crossorigin />
    <link rel="stylesheet" href="/app.css?v=5" />
    <link rel="stylesheet" href="/history.css?v=6" />
  </head>
  <body>
    <div class="app-shell">
      <main class="main-content">
        <header class="topbar">
          <a class="brand topbar-brand" href="/" aria-label="Melon Charts home">
            <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
            <span>melon<span class="brand-light">charts</span></span>
          </a>
          <nav class="top-navigation" aria-label="Main navigation">
            <a class="top-nav-item" href="/">Chart Explorer</a>
            <a class="top-nav-item" href="/history" aria-current="page">History</a>
            <a class="top-nav-item" href="/live-filter">Live Filter</a>
          </nav>
          <a class="api-status" href="/health" target="_blank" rel="noreferrer"><span class="live-dot" aria-hidden="true"></span><span>API online</span></a>
        </header>

        <div class="page-wrap history-page">
          <section class="history-intro" aria-labelledby="page-title">
            <div>
              <div class="eyebrow"><span class="eyebrow-line"></span>THE PLAYLIST ARCHIVE</div>
              <h1 id="page-title">Chart <em>History</em></h1>
              <p class="intro-copy">Choose a saved date to revisit its available chart positions, or choose a playlist song to follow its full chart timeline.</p>
            </div>
            <div class="history-intro-note"><span class="live-dot" aria-hidden="true"></span><span id="history-date-count">Loading saved dates…</span></div>
          </section>

          <section class="history-calendar" aria-labelledby="calendar-title">
            <div class="history-calendar-heading">
              <div><div class="section-overline">CHART HISTORY · KST</div><h2 id="calendar-title">Browse by date</h2></div>
              <div class="calendar-controls">
                <button id="calendar-previous" type="button" aria-label="Previous month">‹</button>
                <strong id="calendar-month-label" aria-live="polite">—</strong>
                <button id="calendar-next" type="button" aria-label="Next month">›</button>
                <button id="calendar-latest" class="calendar-latest" type="button">Latest saved</button>
              </div>
            </div>
            <div class="history-calendar-weekdays" aria-hidden="true"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span></div>
            <div id="history-calendar-grid" class="history-calendar-grid" aria-label="Saved chart dates"></div>
            <div class="history-calendar-legend"><span class="calendar-legend-dot" aria-hidden="true"></span><span>Chart history available</span><span class="calendar-legend-count" id="calendar-month-count">—</span></div>
            <p id="calendar-state" class="history-calendar-state" role="status" aria-live="polite">Loading the saved-date calendar…</p>
          </section>

          <section class="history-browser" aria-label="Playlist and selected chart history">
            <aside class="history-song-library" aria-labelledby="playlist-heading">
              <div class="song-library-heading"><div><div class="section-overline">PLAYLIST 529294115</div><h2 id="playlist-heading">Playlist songs</h2></div><span id="playlist-song-count" class="song-count">—</span></div>
              <label class="song-search" for="playlist-search"><span aria-hidden="true">⌕</span><input id="playlist-search" type="search" maxlength="80" placeholder="Find a song or artist" autocomplete="off" /></label>
              <div id="playlist-song-state" class="playlist-song-state" role="status">Loading playlist songs…</div>
              <ul id="playlist-song-list" class="playlist-song-list" aria-label="All songs in the tracked playlist"></ul>
              <p id="playlist-song-empty" class="playlist-song-empty" hidden>No songs match this search.</p>
            </aside>

            <section class="history-detail" aria-live="polite" aria-label="Selected history details">
              <div id="history-detail-empty" class="history-detail-empty">
                <span class="detail-prompt-mark" aria-hidden="true">↖</span>
                <h2>Start with a date or a song</h2>
                <p>Saved days are marked on the calendar. Choose one to see its chart snapshot, or select a playlist song to see all of its saved chart history.</p>
              </div>

              <section id="selected-day-panel" class="history-detail-panel" aria-labelledby="selected-day-title" hidden>
                <div class="detail-heading">
                  <div><div class="section-overline">SAVED CHART HISTORY</div><h2 id="selected-day-title">Chart positions</h2><p id="selected-day-caption">All positions captured on this day.</p></div>
                  <span id="selected-day-total" class="detail-total"></span>
                </div>
                <div id="selected-day-state" class="history-detail-state" role="status" aria-live="polite"></div>
                <nav id="selected-day-chart-list" class="history-chart-picker" aria-label="Choose a chart"></nav>
                <div id="selected-day-table-wrap" class="history-data-table-wrap" role="region" aria-label="Positions in the selected chart on the selected date" tabindex="0" hidden>
                  <table class="history-data-table">
                    <thead><tr><th scope="col">CAPTURED</th><th scope="col">RANK</th><th scope="col">SONG / ARTIST</th></tr></thead>
                    <tbody id="selected-day-rows"></tbody>
                  </table>
                </div>
                <nav id="selected-day-pagination" class="history-pagination" aria-label="Snapshot pages" hidden>
                  <span id="selected-day-page-status">Page 1</span>
                  <div><button id="selected-day-previous" type="button">← Previous</button><button id="selected-day-next" type="button">Next →</button></div>
                </nav>
              </section>

              <section id="selected-song-panel" class="history-detail-panel" aria-labelledby="selected-song-title" hidden>
                <div class="detail-heading selected-song-detail-heading">
                  <img id="selected-song-cover" class="selected-song-cover" alt="" hidden />
                  <div><div class="section-overline">FULL CHART TIMELINE</div><h2 id="selected-song-title">Track history</h2><p id="selected-song-caption">Saved positions across every chart.</p></div>
                  <button id="show-selected-day" class="return-day-button" type="button" hidden>Return to selected day</button>
                </div>
                <div id="selected-song-state" class="history-detail-state" role="status" aria-live="polite"></div>
                <nav id="selected-song-chart-list" class="history-chart-picker" aria-label="Choose a chart"></nav>
                <div id="selected-song-charts" class="history-track-charts"></div>
                <div id="selected-song-table-wrap" class="history-data-table-wrap" role="region" aria-label="Positions in the selected chart for this song" tabindex="0" hidden>
                  <table class="history-data-table">
                    <thead><tr><th scope="col">CAPTURED · KST</th><th scope="col">RANK</th><th scope="col">CHANGE</th><th scope="col">OFFICIAL TIME</th></tr></thead>
                    <tbody id="selected-song-rows"></tbody>
                  </table>
                </div>
              </section>
            </section>
          </section>

          <footer class="page-footer"><span>Made for the love of music.</span><span>Historical data from saved chart records · <a href="/live-filter">Live Filter</a></span></footer>
        </div>
      </main>
    </div>
    <script type="module" src="/history.js?v=5"></script>
  </body>
</html>`;
