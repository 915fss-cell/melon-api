export const historyClient = `const chartOptions = [
  { key: 'top100', label: 'Top 100' },
  { key: 'hot100_30', label: 'Hot 100 · 30d' },
  { key: 'hot100_100', label: 'Hot 100 · 100d' },
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];
const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const today = new Date();
const todayString = today.toISOString().slice(0, 10);
const state = {
  dates: new Map(),
  songs: [],
  artworkRequests: new Map(),
  selectedDayData: null,
  selectedTrackData: null,
  month: todayString.slice(0, 7),
  selectedDay: params.get('date') || '',
  selectedTrack: params.get('track') || '',
  selectedDayChart: chartOptions.some((chart) => chart.key === params.get('dayChart')) ? params.get('dayChart') : chartOptions[0].key,
  selectedTrackChart: chartOptions.some((chart) => chart.key === params.get('trackChart')) ? params.get('trackChart') : chartOptions[0].key,
  dayPage: 1,
  pageCount: 1,
  requestId: 0,
  searchTimer: null,
};
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}
function songCoverMarkup(imageUrl) {
  return imageUrl
    ? '<img class="history-row-cover" src="' + escapeHtml(imageUrl) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
    : '<span class="history-row-cover history-row-cover-fallback" aria-hidden="true">♪</span>';
}
function pad(value) { return String(value).padStart(2, '0'); }
function dateString(year, month, day) { return year + '-' + pad(month + 1) + '-' + pad(day); }
function formatDate(value, options) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { timeZone: 'Asia/Seoul', ...(options || { year: 'numeric', month: 'short', day: 'numeric' }) }).format(date);
}
function chartPointDetails(entry, label) {
  const capturedAt = formatDate(entry.capturedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const change = entry.rankDelta == null ? 'No previous saved rank' : entry.rankDelta > 0 ? 'Up ' + entry.rankDelta + ' places' : entry.rankDelta < 0 ? 'Down ' + Math.abs(entry.rankDelta) + ' places' : 'No rank change';
  return label + '\\n' + capturedAt + ' KST · Rank #' + entry.rank + '\\n' + change + '\\nOfficial time: ' + (entry.officialTime || 'Not recorded');
}
function monthDate(value) {
  const parts = value.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, 1);
}
function syncUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('date');
  url.searchParams.delete('track');
  url.searchParams.delete('dayChart');
  url.searchParams.delete('trackChart');
  if (state.selectedDay) url.searchParams.set('date', state.selectedDay);
  if (state.selectedTrack) url.searchParams.set('track', state.selectedTrack);
  if (state.selectedDay) url.searchParams.set('dayChart', state.selectedDayChart);
  if (state.selectedTrack) url.searchParams.set('trackChart', state.selectedTrackChart);
  history.replaceState({}, '', url.pathname + url.search);
}
async function requestJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || 'Could not load saved chart history.');
  return data;
}
function historyUrl(from, to, track, page, day, chart = 'all') {
  const query = new URLSearchParams({ chart, market: 'KR', sort: 'date_asc', page: String(page || 1), pageSize: '100' });
  if (day) query.set('day', day);
  else { query.set('from', from); query.set('to', to); }
  if (track) query.set('track', track);
  return '/api/playlist/history?' + query.toString();
}
function renderCalendar() {
  const parts = state.month.split('-').map(Number);
  const year = parts[0];
  const month = parts[1] - 1;
  const firstDay = new Date(year, month, 1);
  const leading = (firstDay.getDay() + 6) % 7;
  const dayCount = new Date(year, month + 1, 0).getDate();
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(firstDay);
  $('#calendar-month-label').textContent = monthLabel;
  $('#history-calendar-grid').innerHTML = Array.from({ length: leading }, () => '<span class="calendar-empty-day" aria-hidden="true"></span>').join('') + Array.from({ length: dayCount }, (_, index) => {
    const day = index + 1;
    const date = dateString(year, month, day);
    const counts = state.dates.get(date) || { snapshotCount: 0, manualEntryCount: 0 };
    const snapshots = counts.snapshotCount || 0;
    const manualEntries = counts.manualEntryCount || 0;
    const entryCount = snapshots + manualEntries;
    const hasData = entryCount > 0;
    const selected = date === state.selectedDay;
    const descriptions = [];
    if (snapshots) descriptions.push(snapshots + (snapshots === 1 ? ' saved snapshot' : ' saved snapshots'));
    if (manualEntries) descriptions.push(manualEntries + (manualEntries === 1 ? ' manual chart entry' : ' manual chart entries'));
    return '<button class="calendar-day' + (hasData ? ' has-data' : ' no-data') + (selected ? ' is-selected' : '') + '" type="button" data-history-date="' + date + '"' + (hasData ? ' aria-label="' + date + ', ' + descriptions.join(', ') + '" aria-pressed="' + selected + '"' : ' aria-label="' + date + ', no saved chart history" disabled') + '><span class="calendar-day-number">' + day + '</span>' + (hasData ? '<span class="calendar-day-count">' + entryCount + '</span>' : '') + '</button>';
  }).join('');
  const count = Array.from(state.dates.keys()).filter((date) => date.startsWith(state.month)).length;
  $('#calendar-month-count').textContent = count + (count === 1 ? ' day with saved data' : ' days with saved data');
  $('#calendar-state').textContent = state.dates.size ? 'Select any marked date to view the chart history available for that day.' : 'No chart history is available yet.';
  $('#calendar-previous').disabled = state.month <= '2000-01';
  $('#calendar-next').disabled = state.month >= todayString.slice(0, 7);
}
function setMonthOffset(offset) {
  const date = monthDate(state.month);
  date.setMonth(date.getMonth() + offset);
  state.month = date.getFullYear() + '-' + pad(date.getMonth() + 1);
  renderCalendar();
}
async function hydrateSongArtwork() {
  const albumIds = [...new Set(state.songs.filter((song) => !song.imageUrl && song.albumId).map((song) => song.albumId))];
  await Promise.all(albumIds.map(async (albumId) => {
    let request = state.artworkRequests.get(albumId);
    if (!request) {
      request = fetch('/api/album/' + encodeURIComponent(albumId), { headers: { Accept: 'application/json' } })
        .then(async (response) => {
          const data = await response.json();
          return response.ok && typeof data.imageUrl === 'string' ? data.imageUrl : '';
        })
        .catch(() => '');
      state.artworkRequests.set(albumId, request);
    }
    const imageUrl = await request;
    if (!imageUrl) return;
    let changed = false;
    state.songs.forEach((song) => {
      if (song.albumId === albumId && !song.imageUrl) {
        song.imageUrl = imageUrl;
        changed = true;
      }
    });
    if (!changed) return;
    renderSongs();
    if (state.selectedDayData) renderDay(state.selectedDayData);
    if (state.selectedTrackData) renderTrack(state.selectedTrackData);
  }));
}
function renderSongs() {
  const query = $('#playlist-search').value.trim().toLocaleLowerCase();
  const songs = state.songs.filter((song) => [song.title, ...(song.artists || [])].join(' ').toLocaleLowerCase().includes(query));
  $('#playlist-song-count').textContent = state.songs.length + ' tracks';
  $('#playlist-song-state').hidden = state.songs.length > 0;
  $('#playlist-song-state').textContent = state.songs.length ? '' : 'No playlist songs could be loaded.';
  $('#playlist-song-list').innerHTML = songs.map((song) => {
    const title = escapeHtml(song.title || 'Untitled track');
    const artists = escapeHtml((song.artists || []).join(', ') || 'Artist not listed');
    const cover = song.imageUrl ? '<img src="' + escapeHtml(song.imageUrl) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="song-cover-fallback" aria-hidden="true">♪</span>';
    const selected = song.songId === state.selectedTrack;
    return '<li><button class="playlist-song' + (selected ? ' is-selected' : '') + '" type="button" data-song-id="' + escapeHtml(song.songId) + '" aria-pressed="' + selected + '">' + cover + '<span class="playlist-song-copy"><strong>' + title + '</strong><span>' + artists + '</span></span><span class="playlist-song-arrow" aria-hidden="true">↗</span></button></li>';
  }).join('');
  $('#playlist-song-empty').hidden = songs.length > 0 || !state.songs.length;
}
function setActivePanel(panel) {
  $('#history-detail-empty').hidden = panel !== 'empty';
  $('#selected-day-panel').hidden = panel !== 'day';
  $('#selected-song-panel').hidden = panel !== 'track';
}
function renderDay(data) {
  setActivePanel('day');
  state.selectedDayData = data;
  const selectedChart = chartOptions.find((chart) => chart.key === state.selectedDayChart) || chartOptions[0];
  $('#selected-day-title').textContent = formatDate(state.selectedDay + 'T12:00:00+09:00', { year: 'numeric', month: 'long', day: 'numeric' });
  $('#selected-day-caption').textContent = selectedChart.label + ' positions captured on this day · Korea Standard Time.';
  const dayCounts = state.dates.get(state.selectedDay) || { snapshotCount: 0, manualEntryCount: 0 };
  const snapshotCount = dayCounts.snapshotCount || 0;
  $('#selected-day-total').textContent = data.total + ' ranked positions' + (snapshotCount ? ' · ' + snapshotCount + (snapshotCount === 1 ? ' live snapshot' : ' live snapshots') : '');
  $('#selected-day-chart-list').innerHTML = chartOptions.map((chart) => '<button type="button" data-day-chart="' + chart.key + '" aria-pressed="' + (chart.key === state.selectedDayChart) + '">' + escapeHtml(chart.label) + '</button>').join('');
  const rows = data.rows || [];
  const hasRows = rows.length > 0;
  $('#selected-day-table-wrap').hidden = !hasRows;
  $('#selected-day-state').textContent = hasRows ? '' : 'No ranked positions were saved for ' + selectedChart.label + ' on this date.';
  $('#selected-day-rows').innerHTML = rows.map((row) => {
    const playlistSong = state.songs.find((song) => song.songId === row.songId);
    const coverUrl = row.imageUrl || playlistSong?.imageUrl || '';
    return '<tr><td><strong>' + escapeHtml(formatDate(row.capturedAt, { hour: 'numeric', minute: '2-digit' })) + '</strong><span>KST</span></td><td><strong class="history-data-rank">#' + escapeHtml(row.rank) + '</strong></td><td><button class="day-song-link" type="button" data-song-id="' + escapeHtml(row.songId) + '">' + songCoverMarkup(coverUrl) + '<span class="day-song-copy"><strong>' + escapeHtml(row.title || 'Untitled track') + '</strong><span>' + escapeHtml((row.artists || []).join(', ') || 'Artist not listed') + '</span></span></button></td></tr>';
  }).join('');
  const pagination = $('#selected-day-pagination');
  pagination.hidden = !hasRows || data.pageCount <= 1;
  $('#selected-day-page-status').textContent = 'Page ' + data.page + ' of ' + Math.max(1, data.pageCount);
  $('#selected-day-previous').disabled = data.page <= 1;
  $('#selected-day-next').disabled = data.page >= data.pageCount;
  state.pageCount = data.pageCount;
}
function svgChart(entries, label) {
  if (!entries.length) return '';
  const width = 760, height = 220, left = 42, right = 12, top = 18, bottom = 34;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const maxRank = Math.max(10, Math.ceil(Math.max(...entries.map((entry) => entry.rank)) / 10) * 10);
  const point = (entry, index) => ({ x: entries.length === 1 ? left + plotWidth / 2 : left + index * plotWidth / (entries.length - 1), y: top + (entry.rank - 1) / (maxRank - 1) * plotHeight });
  const points = entries.map(point);
  const path = points.map((item, index) => (index ? 'L' : 'M') + item.x.toFixed(1) + ' ' + item.y.toFixed(1)).join(' ');
  const grid = [1, Math.round(maxRank / 2), maxRank].map((rank) => {
    const y = top + (rank - 1) / (maxRank - 1) * plotHeight;
    return '<line class="history-chart-gridline" x1="' + left + '" y1="' + y.toFixed(1) + '" x2="' + (width - right) + '" y2="' + y.toFixed(1) + '"></line><text x="2" y="' + (y + 3).toFixed(1) + '">#' + rank + '</text>';
  }).join('');
  const dots = points.map((item, index) => {
    const details = chartPointDetails(entries[index], label);
    return '<circle class="history-chart-point" data-chart-index="' + index + '" data-tooltip="' + escapeHtml(details) + '" cx="' + item.x.toFixed(1) + '" cy="' + item.y.toFixed(1) + '" r="3.5"><title>' + escapeHtml(details) + '</title></circle>';
  }).join('');
  const keyboardLabel = label + ' rank history with ' + entries.length + ' saved observations. Focus the chart and use the left and right arrow keys to inspect each point.';
  return '<section class="history-track-chart"><div class="history-track-chart-heading"><h3>' + escapeHtml(label) + '</h3><span>' + entries.length + (entries.length === 1 ? ' point' : ' points') + '</span></div><svg class="history-rank-chart" viewBox="0 0 ' + width + ' ' + height + '" tabindex="0" role="application" aria-label="' + escapeHtml(keyboardLabel) + '" data-active-point="-1">' + grid + '<path class="history-chart-line" d="' + path + '"></path>' + dots + '<text x="' + left + '" y="' + (height - 8) + '">' + escapeHtml(formatDate(entries[0].capturedAt, { month: 'short', day: 'numeric', year: '2-digit' })) + '</text><text text-anchor="end" x="' + (width - right) + '" y="' + (height - 8) + '">' + escapeHtml(formatDate(entries[entries.length - 1].capturedAt, { month: 'short', day: 'numeric', year: '2-digit' })) + '</text></svg><div class="history-chart-tooltip" role="status" aria-live="polite" hidden></div></section>';
}
function showChartTooltip(svg, index) {
  const point = svg.querySelector('[data-chart-index="' + index + '"]');
  const chart = svg.closest('.history-track-chart');
  const tooltip = chart?.querySelector('.history-chart-tooltip');
  const matrix = svg.getScreenCTM();
  if (!point || !chart || !tooltip || !matrix) return;
  if (tooltip.textContent !== point.dataset.tooltip) tooltip.textContent = point.dataset.tooltip;
  tooltip.hidden = false;
  const svgPoint = svg.createSVGPoint();
  svgPoint.x = Number(point.getAttribute('cx'));
  svgPoint.y = Number(point.getAttribute('cy'));
  const screenPoint = svgPoint.matrixTransform(matrix);
  const chartRect = chart.getBoundingClientRect();
  const halfTooltip = tooltip.offsetWidth / 2;
  const left = Math.max(halfTooltip + 8, Math.min(screenPoint.x - chartRect.left, chart.clientWidth - halfTooltip - 8));
  const top = Math.max(54, screenPoint.y - chartRect.top - 10);
  tooltip.style.left = left + 'px';
  tooltip.style.top = top + 'px';
  svg.dataset.activePoint = String(index);
}
function hideChartTooltip(svg) {
  const tooltip = svg.closest('.history-track-chart')?.querySelector('.history-chart-tooltip');
  if (tooltip) tooltip.hidden = true;
}
function renderTrack(data) {
  setActivePanel('track');
  state.selectedTrackData = data;
  const song = state.songs.find((item) => item.songId === state.selectedTrack) || (data.trackSeries || [])[0];
  const series = Array.isArray(data.trackSeries) ? data.trackSeries : [];
  const selectedChart = chartOptions.find((chart) => chart.key === state.selectedTrackChart) || chartOptions[0];
  const selectedSeries = series.filter((entry) => entry.chartKey === selectedChart.key);
  $('#selected-song-title').textContent = song?.title || 'Track history';
  const cover = $('#selected-song-cover');
  if (song?.imageUrl) {
    cover.src = song.imageUrl;
    cover.hidden = false;
  } else {
    cover.removeAttribute('src');
    cover.hidden = true;
  }
  $('#selected-song-caption').textContent = (song?.artists || []).join(', ') + (song?.artists?.length ? ' · ' : '') + selectedChart.label + ' history.';
  $('#show-selected-day').hidden = !state.selectedDay;
  $('#selected-song-chart-list').innerHTML = chartOptions.map((chart) => '<button type="button" data-track-chart="' + chart.key + '" aria-pressed="' + (chart.key === state.selectedTrackChart) + '">' + escapeHtml(chart.label) + '</button>').join('');
  const chartEntries = [...selectedSeries].sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
  $('#selected-song-charts').innerHTML = chartEntries.length ? svgChart(chartEntries, selectedChart.label) : '';
  $('#selected-song-state').textContent = selectedSeries.length
    ? selectedSeries.length + ' saved observations in ' + selectedChart.label + '.'
    : 'No saved chart history was found for this song in ' + selectedChart.label + '.';
  const tableWrap = $('#selected-song-table-wrap');
  tableWrap.hidden = !selectedSeries.length;
  const rows = [...selectedSeries].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || a.rank - b.rank);
  $('#selected-song-rows').innerHTML = rows.map((entry) => {
    const delta = entry.rankDelta === null ? '—' : entry.rankDelta > 0 ? '↑ ' + entry.rankDelta : entry.rankDelta < 0 ? '↓ ' + Math.abs(entry.rankDelta) : '—';
    const cls = entry.rankDelta > 0 ? 'is-up' : entry.rankDelta < 0 ? 'is-down' : '';
    return '<tr><td><strong>' + escapeHtml(formatDate(entry.capturedAt)) + '</strong><span>' + escapeHtml(formatDate(entry.capturedAt, { hour: 'numeric', minute: '2-digit' })) + '</span></td><td><strong class="history-data-rank">#' + escapeHtml(entry.rank) + '</strong></td><td><span class="history-rank-change ' + cls + '">' + escapeHtml(delta) + '</span></td><td>' + escapeHtml(entry.officialTime || 'Not recorded') + '</td></tr>';
  }).join('');
}
async function loadPlaylistSongs() {
  const from = '2000-01-01';
  const to = todayString;
  const data = await requestJson(historyUrl(from, to, '', 1));
  state.songs = Array.isArray(data.playlistTracks) ? data.playlistTracks : [];
  renderSongs();
  void hydrateSongArtwork();
}
async function loadSelectedDay(page) {
  if (!state.selectedDay) return;
  const requestId = ++state.requestId;
  state.dayPage = page || 1;
  syncUrl();
  setActivePanel('day');
  $('#selected-day-state').textContent = 'Loading saved chart positions…';
  $('#selected-day-table-wrap').hidden = true;
  try {
    const data = await requestJson(historyUrl('', '', '', state.dayPage, state.selectedDay, state.selectedDayChart));
    if (requestId !== state.requestId) return;
    state.songs = Array.isArray(data.playlistTracks) ? data.playlistTracks : state.songs;
    state.selectedTrackData = null;
    renderSongs();
    renderDay(data);
    void hydrateSongArtwork();
  } catch (error) {
    if (requestId !== state.requestId) return;
    $('#selected-day-state').textContent = error instanceof Error ? error.message : 'Could not load this saved date.';
  }
}
async function loadSelectedTrack() {
  if (!state.selectedTrack) return;
  const requestId = ++state.requestId;
  syncUrl();
  setActivePanel('track');
  $('#selected-song-state').textContent = 'Loading this song’s ' + (chartOptions.find((chart) => chart.key === state.selectedTrackChart)?.label || 'chart') + ' history…';
  $('#selected-song-charts').innerHTML = '';
  $('#selected-song-table-wrap').hidden = true;
  try {
    const data = await requestJson(historyUrl('2000-01-01', todayString, state.selectedTrack, 1, '', state.selectedTrackChart));
    if (requestId !== state.requestId) return;
    state.songs = Array.isArray(data.playlistTracks) ? data.playlistTracks : state.songs;
    state.selectedDayData = null;
    renderSongs();
    renderTrack(data);
    void hydrateSongArtwork();
  } catch (error) {
    if (requestId !== state.requestId) return;
    $('#selected-song-state').textContent = error instanceof Error ? error.message : 'Could not load this song’s history.';
  }
}
function selectDate(date) {
  state.selectedDayData = null;
  state.selectedTrackData = null;
  state.selectedDay = date;
  state.selectedTrack = '';
  state.dayPage = 1;
  renderCalendar();
  renderSongs();
  loadSelectedDay(1);
}
function selectTrack(songId) {
  if (!songId) return;
  state.selectedDayData = null;
  state.selectedTrackData = null;
  state.selectedTrack = songId;
  renderSongs();
  loadSelectedTrack();
}
async function initialize() {
  try {
    const calendar = await requestJson('/api/playlist/history/calendar');
    state.dates = new Map((calendar.dates || []).map((item) => [item.date, { snapshotCount: Number(item.snapshotCount) || 0, manualEntryCount: Number(item.manualEntryCount) || 0 }]));
    $('#history-date-count').textContent = state.dates.size + (state.dates.size === 1 ? ' saved day' : ' saved days');
    const requestedDate = state.selectedDay;
    if (requestedDate && !state.dates.has(requestedDate)) state.selectedDay = '';
    if (!state.month || state.month > todayString.slice(0, 7)) state.month = todayString.slice(0, 7);
    if (state.dates.size && !state.selectedDay && !state.selectedTrack) {
      state.selectedDay = calendar.latestDate || Array.from(state.dates.keys()).pop() || '';
      state.month = state.selectedDay.slice(0, 7);
    } else if (state.selectedDay) {
      state.month = state.selectedDay.slice(0, 7);
    } else if (calendar.latestDate) {
      state.month = calendar.latestDate.slice(0, 7);
    }
    renderCalendar();
    if (state.selectedTrack) await loadSelectedTrack();
    else if (state.selectedDay) await loadSelectedDay(1);
    else {
      setActivePanel('empty');
      await loadPlaylistSongs();
    }
  } catch (error) {
    $('#calendar-state').textContent = error instanceof Error ? error.message : 'Could not load saved dates.';
    $('#history-date-count').textContent = 'History unavailable';
    $('#playlist-song-state').textContent = 'Playlist songs could not be loaded.';
  }
}
$('#calendar-previous').addEventListener('click', () => setMonthOffset(-1));
$('#calendar-next').addEventListener('click', () => setMonthOffset(1));
$('#calendar-latest').addEventListener('click', () => {
  const latest = Array.from(state.dates.keys()).pop();
  if (latest) { state.month = latest.slice(0, 7); selectDate(latest); }
});
$('#history-calendar-grid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-history-date]');
  if (button && !button.disabled) selectDate(button.dataset.historyDate);
});
function handleSongSelection(event) {
  const button = event.target.closest('[data-song-id]');
  if (button) selectTrack(button.dataset.songId);
}
$('#playlist-song-list').addEventListener('click', handleSongSelection);
$('#selected-day-rows').addEventListener('click', handleSongSelection);
$('#selected-day-chart-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-day-chart]');
  if (!button || !chartOptions.some((chart) => chart.key === button.dataset.dayChart)) return;
  state.selectedDayChart = button.dataset.dayChart;
  loadSelectedDay(1);
});
$('#selected-song-chart-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-track-chart]');
  if (!button || !chartOptions.some((chart) => chart.key === button.dataset.trackChart)) return;
  state.selectedTrackChart = button.dataset.trackChart;
  loadSelectedTrack();
});
const chartContainer = $('#selected-song-charts');
chartContainer.addEventListener('pointermove', (event) => {
  const svg = event.target.closest?.('svg.history-rank-chart');
  if (!svg) {
    chartContainer.querySelectorAll('svg.history-rank-chart').forEach(hideChartTooltip);
    return;
  }
  const matrix = svg.getScreenCTM();
  if (!matrix) return;
  const nearest = [...svg.querySelectorAll('[data-chart-index]')].reduce((best, point) => {
    const pointPosition = svg.createSVGPoint();
    pointPosition.x = Number(point.getAttribute('cx'));
    pointPosition.y = Number(point.getAttribute('cy'));
    const screenPosition = pointPosition.matrixTransform(matrix);
    const screenDistance = Math.hypot(screenPosition.x - event.clientX, screenPosition.y - event.clientY);
    return screenDistance < best.distance ? { index: Number(point.dataset.chartIndex), distance: screenDistance } : best;
  }, { index: -1, distance: Infinity });
  if (nearest.distance <= 20) showChartTooltip(svg, nearest.index);
  else hideChartTooltip(svg);
});
chartContainer.addEventListener('pointerleave', () => chartContainer.querySelectorAll('svg.history-rank-chart').forEach(hideChartTooltip));
chartContainer.addEventListener('focusin', (event) => {
  const svg = event.target.closest?.('svg.history-rank-chart');
  if (!svg) return;
  const lastIndex = svg.querySelectorAll('[data-chart-index]').length - 1;
  showChartTooltip(svg, Number(svg.dataset.activePoint) < 0 ? lastIndex : Number(svg.dataset.activePoint));
});
chartContainer.addEventListener('focusout', (event) => {
  const svg = event.target.closest?.('svg.history-rank-chart');
  if (svg && !svg.contains(event.relatedTarget)) hideChartTooltip(svg);
});
chartContainer.addEventListener('keydown', (event) => {
  const svg = event.target.closest?.('svg.history-rank-chart');
  if (!svg || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const lastIndex = svg.querySelectorAll('[data-chart-index]').length - 1;
  const currentIndex = Number(svg.dataset.activePoint);
  const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? lastIndex : Math.max(0, Math.min(lastIndex, currentIndex + (event.key === 'ArrowLeft' ? -1 : 1)));
  showChartTooltip(svg, nextIndex);
});
$('#playlist-search').addEventListener('input', () => {
  window.clearTimeout(state.searchTimer);
  state.searchTimer = window.setTimeout(renderSongs, 120);
});
$('#selected-day-previous').addEventListener('click', () => { if (state.dayPage > 1) loadSelectedDay(state.dayPage - 1); });
$('#selected-day-next').addEventListener('click', () => { if (state.dayPage < state.pageCount) loadSelectedDay(state.dayPage + 1); });
$('#show-selected-day').addEventListener('click', () => { state.selectedTrack = ''; renderSongs(); loadSelectedDay(1); });
initialize();
`;
