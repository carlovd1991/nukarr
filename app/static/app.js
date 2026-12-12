/* Nukarr web — vanilla JS, no build step. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ICON = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6.4-6.4"/><circle cx="15.5" cy="9" r="1" fill="currentColor"/></svg>',
  movies: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg>',
  series: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 21h8M9 2l3 4 3-4"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 10.5a3.5 3.5 0 0 1 1-6.8A4.5 4.5 0 0 1 16.4 4a3.5 3.5 0 0 1 .6 6.5z"/><path d="M10 10.5v6M14 10.5v6M8 14h8M6 21c0-2.5 2.7-4.5 6-4.5s6 2 6 4.5z"/></svg>',
  trefoil: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="2.10"/><path d="M17.25 21.09A10.5 10.5 0 0 1 6.75 21.09L10.43 14.73A3.15 3.15 0 0 0 13.58 14.73ZM1.5 12A10.5 10.5 0 0 1 6.75 2.91L10.42 9.27A3.15 3.15 0 0 0 8.85 12ZM17.25 2.91A10.5 10.5 0 0 1 22.5 12L15.15 12A3.15 3.15 0 0 0 13.58 9.27Z"/></svg>',
  readd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12.5a7 7 0 0 1 14 0M8.5 12.5a3.5 3.5 0 0 1 7 0"/><circle cx="12" cy="12.5" r="1"/><path d="M4 17h16"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M4 3v5h5M20 21v-5h-5"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
};

const NAV = [
  ["overview", "Overview"], ["movies", "Movies"], ["series", "Series"],
  ["history", "History"], ["stats", "Stats"], ["services", "Services"], ["settings", "Settings"],
];

const S = {
  colors: {},
  lib: { movies: null, series: null },
  history: null,
  jobs: {},
  dash: null,
  serverStatus: {},
  ui: {
    movies: { q: "", filter: "all", quality: "", sort: "title", dir: 1, sel: new Set() },
    series: { q: "", filter: "all", quality: "", sort: "title", dir: 1, sel: new Set() },
    history: { q: "", filter: "all", sort: "deleted_at", dir: -1 },
    services: { q: "" },
  },
};

// ── API ──────────────────────────────────────────────────────────────────────
async function api(path, opts = {}) {
  const init = { method: opts.method || "GET", headers: {}, credentials: "same-origin" };
  if (opts.body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(opts.body);
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Can't reach Nukarr. Check your connection and try again.");
  }
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    showGate();
    throw new Error("Signed out");
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.detail) || `Request failed (${res.status})`);
  return data;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function fmtBytes(b) {
  if (!b) return { n: "0", u: "GB" };
  const tb = b / 1e12;
  if (tb >= 1) return { n: tb.toFixed(tb >= 10 ? 1 : 2), u: "TB" };
  const gb = b / 1e9;
  return { n: gb >= 10 ? gb.toFixed(0) : gb.toFixed(1), u: "GB" };
}
const bytes = (b) => { const f = fmtBytes(b); return b ? `${f.n} ${f.u}` : "–"; };
// JustWatch uses "uk" for the United Kingdom; other countries use their ISO code
const jwLocale = () => (S.region === "GB" ? "uk" : (S.region || "NL").toLowerCase());
const justwatch = (t) => `https://www.justwatch.com/${jwLocale()}/search?q=${encodeURIComponent(t)}`;
const splitProv = (s) => (!s || s === "-") ? [] : String(s).split(",").map((x) => x.trim()).filter(Boolean);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function badges(names, title, skipped = [], kindLabel = "") {
  if (!names.length && !skipped.length) return '<span class="dash">–</span>';
  return '<span class="badges">' + names.map((n) => {
    const [bg, fg] = S.colors[n] || ["#4d5a40", "#ffffff"];
    return `<a class="badge" style="background:${bg};color:${fg}" href="${justwatch(title)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(title)} on JustWatch">${esc(n)}</a>`;
  }).join("") + skipped.map((n) =>
    `<span class="badge badge-off" title="${esc(n)} doesn't count for ${kindLabel} (Services)">${esc(n)}</span>`).join("") + "</span>";
}

function posterURL(item, type) {
  if (item.poster) return item.poster;
  const id = String(item.tmdb_id ?? "");
  return /^\d+$/.test(id) ? `/api/poster/${type}/${id}` : "";
}

function titleCell(title, poster, extra = "") {
  const p = poster ? ` data-poster="${esc(poster)}"` : "";
  const btn = poster ? `<button class="peek-btn" type="button" data-poster-open="${esc(poster)}" aria-label="Show poster of ${esc(title)}">Poster</button>` : "";
  return `<td class="title${poster ? " has-poster" : ""}"${p}>${esc(title)}${extra}${btn}</td>`;
}

function tmdbLink(id, isMovie) {
  if (!id || id === "-") return '<span class="dash">–</span>';
  return `<a href="https://www.themoviedb.org/${isMovie ? "movie" : "tv"}/${esc(id)}" target="_blank" rel="noopener noreferrer">${esc(id)}</a>`;
}

function toast(msg, kind = "") {
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), kind === "bad" ? 9000 : 5000);
}

function cmp(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true, sensitivity: "base" });
}

function progressHTML(job, label) {
  if (!job || !job.running) return "";
  const det = job.total > 0;
  const pct = det ? Math.round((job.done / job.total) * 100) : 0;
  return `<div class="progress" role="status">
    <div class="progress-bar ${det ? "" : "indeterminate"}"><i style="width:${det ? pct : 30}%"></i></div>
    <span>${det ? `${label} ${job.done} of ${job.total}` : `${label}…`}</span></div>`;
}

// ── Gate (sign in / first account) ───────────────────────────────────────────
let gateMode = "login";
async function boot() {
  let st;
  try { st = await api("/api/auth/status"); }
  catch (e) { document.body.textContent = e.message; return; }
  if (st.logged_in) startApp();
  else showGate(st.setup_required);
}

function showGate(setup = false) {
  stopPolling();
  gateMode = setup ? "setup" : "login";
  $("#shell").hidden = true;
  $("#armed")?.remove();
  $("#gate").hidden = false;
  $("#gate-intro").textContent = setup
    ? "Set up launch authorisation. Type the setup code from the container log, then choose the only username and password that can open Nukarr."
    : "Authorised personnel only. Sign in to reach the launch controls.";
  $("#gate-submit").textContent = setup ? "Create account" : "Sign in";
  $("#gate-code").hidden = !setup;
  $("#gate-form [name=code]").required = setup;
  const pw = $("#gate-form [name=password]");
  pw.autocomplete = setup ? "new-password" : "current-password";
  pw.minLength = setup ? 8 : 0;
  $("#gate-error").textContent = "";
  $(setup ? "#gate-form [name=code]" : "#gate-form [name=username]").focus();
}

$("#gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const btn = $("#gate-submit");
  btn.disabled = true;
  try {
    await api(gateMode === "setup" ? "/api/auth/setup" : "/api/auth/login", {
      method: "POST", body: { username: f.get("username"), password: f.get("password"), code: f.get("code") },
    });
    e.target.reset();
    $("#gate").hidden = true;
    startApp();
  } catch (err) {
    $("#gate-error").textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ── Shell ────────────────────────────────────────────────────────────────────
// Theme: applied before paint from localStorage (index.html), kept in sync with the server setting
const THEMES = [
  ["missile", "Missile", "Western variant: olive drab, hazard yellow and the white star."],
  ["raketa", "Raketa", "Eurasian variant: dark grey, desert beige and the red star."],
  ["daodan", "Daodan", "Oriental variant: lacquer red, gold and the faceted star."],
  ["sarukh", "Sarukh", "Levant variant: near-black, pale gold and the star within two arcs."],
];
function applyTheme(theme) {
  if (!THEMES.some(([id]) => id === theme)) theme = THEMES[0][0];
  document.documentElement.dataset.theme = theme;
  // every theme has its own app icon: sidebar, sign-in and the browser tab
  const icon = `/themes/${theme}-icon.svg`;
  for (const img of $$(".rail-brand img, .gate-icon")) if (!img.src.endsWith(icon)) img.src = icon;
  const fav = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
  if (fav && !fav.href.endsWith(icon)) fav.href = icon;
  try { localStorage.setItem("nukarr-theme", theme); } catch { /* private mode */ }
  return theme;
}
function applyUI(ui) { applyTheme(ui?.theme); }
applyTheme(document.documentElement.dataset.theme);

async function startApp() {
  $("#gate").hidden = true;
  $("#shell").hidden = false;
  $("#nav").innerHTML = NAV.map(([id, label]) =>
    `<a class="rail-link" href="#/${id}" data-route="${id}">${ICON[id]}<span>${label}</span><b class="count" data-count="${id}" hidden></b></a>`).join("");
  try { S.colors = await api("/api/colors"); } catch { /* badges fall back to olive */ }
  api("/api/dashboard").then((d) => {
    applyUI(d.ui);
    S.appearance = d.ui || {};
    S.region = d.region;
    if (!d.setup_done && location.hash !== "#/setup") location.hash = "#/setup";
    setCount("history", d.history_count);
    setCount("services", d.selected_providers);
    setCount("movies", d.kinds.movies.available);
    setCount("series", d.kinds.series.available);
  }).catch(() => {});
  route();
  pollOnce();
}

$("#logout-btn").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  S.lib = { movies: null, series: null }; S.history = null;
  showGate(false);
});
window.addEventListener("hashchange", route);

function currentRoute() {
  const r = location.hash.replace(/^#\/?/, "");
  return r === "setup" || NAV.some(([id]) => id === r) ? r : "overview";
}

async function route() {
  if ($("#shell").hidden) return;
  const r = currentRoute();
  $$(".rail-link").forEach((a) => a.dataset.route === r ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.title = `${r === "setup" ? "Setup" : NAV.find(([id]) => id === r)[1]} — Nukarr`;
  renderArmed();
  const view = $("#view");
  try {
    if (r === "overview") await viewOverview();
    else if (r === "movies" || r === "series") await viewMedia(r);
    else if (r === "history") await viewHistory();
    else if (r === "stats") await viewStats();
    else if (r === "setup") await viewSetup();
    else if (r === "services") await viewServices();
    else if (r === "settings") await viewSettings();
  } catch (e) {
    if (e.message !== "Signed out") view.innerHTML = `<div class="empty"><h2>Couldn't load this page</h2><p>${esc(e.message)}</p></div>`;
  }
  view.focus({ preventScroll: true });
}

function setCount(id, n) {
  const el = $(`[data-count="${id}"]`);
  if (!el) return;
  el.hidden = !n;
  el.textContent = n || "";
}

// ── Polling background jobs ──────────────────────────────────────────────────
let pollTimer = null;
function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
async function pollOnce() {
  stopPolling();
  let jobs;
  try { jobs = await api("/api/jobs"); } catch { return; }
  const before = S.jobs;
  S.jobs = jobs;
  for (const [name, job] of Object.entries(jobs)) {
    const was = before[name]?.running;
    if (was && !job.running) await jobFinished(name, job);
  }
  for (const name of Object.keys(jobs)) {
    const el = $(`#progress-${name}`);
    if (el) el.innerHTML = progressHTML(jobs[name], name === "rescan" ? "Checking" : "Checking");
  }
  if (Object.values(jobs).some((j) => j.running)) pollTimer = setTimeout(pollOnce, 700);
}

async function jobFinished(name, job) {
  if (job.error) toast(job.error, "bad");
  else if (job.message) toast(job.message, "good");
  const r = currentRoute();
  if (name === "rescan") {
    S.history = null;
    if (r === "history") await viewHistory();
  } else {
    S.lib[name] = null;
    S.history = null;
    try { S.colors = await api("/api/colors"); } catch { /* keep old */ }
    if (r === name) await viewMedia(name);
    if (r === "overview") await viewOverview();
  }
}

// ── Storage meter (overview) ─────────────────────────────────────────────────────
async function loadStorage() {
  let st;
  try { st = await api("/api/storage"); } catch { return; }
  const el = $("#storage");
  if (!el || !st.disks.length) return;
  const pct = (a, b) => Math.round((a / b) * 100);
  el.innerHTML = `<h2 class="section-title">Storage</h2>` + st.disks.map((d) => {
    if (!d.total) { // size of the share unknown: free space only
      return `<div class="disk"><div class="disk-head"><span><b>${bytes(d.free)}</b> free</span>
        <span class="muted small">${esc(d.roots.join(", "))}</span></div>
        ${d.blast ? `<p class="disk-after">Nuke the whole blast radius and you have <b>${bytes(d.free + d.blast)}</b> free.</p>` : ""}</div>`;
    }
    const used = d.total - d.free;
    const blast = Math.min(d.blast, used);
    const after = d.free + blast;
    return `<div class="disk">
      <div class="disk-head"><span><b>${bytes(d.free)}</b> free of ${bytes(d.total)} <span class="muted">(${pct(d.free, d.total)}%)</span></span>
        <span class="muted small">${esc(d.roots.join(", "))}</span></div>
      <div class="meter" role="img" aria-label="${bytes(used)} used, of which ${bytes(blast)} in the blast radius; ${bytes(d.free)} free">
        <span class="m-used" style="width:${((used - blast) / d.total) * 100}%"></span><span class="m-blast" style="width:${(blast / d.total) * 100}%"></span>
      </div>
      <div class="meter-legend">
        <span><i class="sw sw-used"></i>Used ${bytes(used - blast)}</span>
        <span><i class="sw sw-blast"></i>Blast radius ${bytes(blast)}</span>
        <span><i class="sw sw-free"></i>Free ${bytes(d.free)}</span>
      </div>
      ${blast ? `<p class="disk-after">Nuke the whole blast radius and you have <b>${bytes(after)}</b> free (${pct(after, d.total)}%).</p>` : ""}
    </div>`;
  }).join("") + `<p class="disk-note">Using a recycle bin on your storage? Empty it after nuking to get the space back. The meter updates every 5 minutes.</p>`;
  el.hidden = false;
}

// ── Overview ─────────────────────────────────────────────────────────────────
async function viewOverview() {
  const d = (S.dash = await api("/api/dashboard"));
  const m = d.kinds.movies, s = d.kinds.series;
  const fetched = m.fetched_at || s.fetched_at;
  const ignoredCount = m.ignored + s.ignored;
  const reclaim = m.reclaimable + s.reclaimable;
  const fig = fmtBytes(reclaim);
  setCount("history", d.history_count);
  setCount("movies", m.available);
  setCount("series", s.available);

  let hero;
  if (!d.selected_providers) {
    hero = `<h1 class="page-title">Pick your targets first</h1>
      <p class="hero-text">Nukarr compares your library with the streaming services you pay for. Choose them, then fetch your movies and series.</p>
      <div class="actions"><a class="btn btn-primary" href="#/services">Choose services</a></div>`;
  } else if (!fetched) {
    hero = `<h1 class="page-title">Scan for targets</h1>
      <p class="hero-text">Fetch your movies and series. Nukarr checks each title against your ${plural(d.selected_providers, "streaming service", "streaming services")} on TMDb and shows how much you can nuke.</p>
      <div class="actions">
        <button class="btn btn-primary" data-fetch="movies">${ICON.refresh} Fetch movies</button>
        <button class="btn" data-fetch="series">${ICON.refresh} Fetch series</button></div>`;
  } else {
    hero = `<div class="hero-figure">${fig.n}<small>${fig.u}</small></div>
      <p class="hero-text">${reclaim
        ? `in the blast radius. That much of your library is also on your streaming services: <strong>${plural(m.available, "movie", "movies")}</strong> and <strong>${s.available} series</strong>, ready to nuke.`
        : "in the blast radius. Nothing in your library is on your streaming services right now."}</p>
      ${ignoredCount ? `<p class="hero-note">${plural(ignoredCount, "ignored title is", "ignored titles are")} left out of this count.</p>` : ""}
      <div class="actions">
        ${m.available ? '<a class="btn btn-primary" href="#/movies" data-avail>Review movies</a>' : ""}
        ${s.available ? `<a class="btn ${m.available ? "" : "btn-primary"}" href="#/series" data-avail>Review series</a>` : ""}
      </div>`;
  }

  const last = d.last;
  const lastPoster = last ? posterURL(last, last.type) : "";
  const lastHTML = last
    ? `<div class="last${lastPoster ? "" : " no-poster"}">
        ${lastPoster ? `<img class="last-poster" src="${esc(lastPoster)}" alt="Poster of ${esc(last.title)}" loading="lazy" onerror="this.parentElement.classList.add('no-poster');this.remove()">` : ""}
        <div><p class="last-title">${esc(last.title)} <span class="muted">(${esc(last.year)})</span></p>
          <p class="muted small">${last.type === "movie" ? "Movie" : "Series"}, nuked ${esc(last.deleted_at)}</p>
          <div style="margin-top:10px">${splitProv(last.providers).length ? badges(splitProv(last.providers), last.title) : '<span class="muted small">Was not on your services</span>'}</div></div></div>`
    : '<p class="muted">Nothing nuked yet.</p>';

  const row = (kind, label, k) => `<dt>${label}</dt><dd>${k.fetched_at
    ? `${k.available} of ${k.count} on your services` : '<span class="muted">Not fetched</span>'}</dd>`;

  const server = (id, name, configured) => {
    const st = S.serverStatus[id];
    return `<div class="server-row">
      <button class="btn" data-server="${id}" ${configured ? "" : "disabled"}>${ICON.refresh} ${name} - Library update</button>
      <span class="status ${st ? (st.ok ? "ok" : "bad") : "muted"}">${st ? esc(st.message) : configured ? "" : "Not configured in Settings"}</span></div>`;
  };

  $("#view").innerHTML = `
    <section class="hero">${hero}</section>
    <section class="panel panel-pad storage" id="storage" hidden></section>
    <div class="grid-2">
      <section class="panel panel-pad"><h2 class="section-title">Last nuked</h2>${lastHTML}</section>
      <section class="panel panel-pad"><h2 class="section-title">Library</h2>
        <dl class="dl">
          ${row("movies", "Movies", m)}${row("series", "Series", s)}
          <dt>Nuked so far</dt><dd>${plural(d.history_count, "title", "titles")}</dd>
          ${d.freed ? `<dt>Space freed</dt><dd>${bytes(d.freed)}</dd>` : ""}
          ${fetched ? `<dt>Last fetch</dt><dd>${esc([m.fetched_at, s.fetched_at].filter(Boolean).sort().pop())}</dd>` : ""}
        </dl></section>
      ${d.servers.plex || d.servers.jellyfin ? `<section class="panel panel-pad"><h2 class="section-title">Media servers</h2>
        ${d.servers.jellyfin ? server("jellyfin", "Jellyfin", true) : ""}${d.servers.plex ? server("plex", "Plex", true) : ""}
      </section>` : ""}
    </div>`;
  loadStorage();

  $$("[data-fetch]").forEach((b) => b.addEventListener("click", () => startFetch(b.dataset.fetch)));
  $$("[data-avail]").forEach((a) => a.addEventListener("click", () => {
    const kind = a.getAttribute("href").slice(2);
    S.ui[kind].filter = "available";
  }));
  $$("[data-server]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.server;
    b.disabled = true;
    b.nextElementSibling.textContent = "Starting…";
    b.nextElementSibling.className = "status muted";
    try { S.serverStatus[id] = await api(`/api/servers/${id}/refresh`, { method: "POST" }); }
    catch (e) { S.serverStatus[id] = { ok: false, message: e.message }; }
    b.disabled = false;
    const st = S.serverStatus[id];
    b.nextElementSibling.textContent = st.message;
    b.nextElementSibling.className = `status ${st.ok ? "ok" : "bad"}`;
  }));
}

async function startFetch(kind) {
  try {
    await api(`/api/library/${kind}/fetch`, { method: "POST" });
    toast(`Fetching ${kind} from ${kind === "movies" ? "Radarr" : "Sonarr"}…`);
    if (currentRoute() !== kind) location.hash = `#/${kind}`;
    else await pollOnce();
    setTimeout(pollOnce, 50);
  } catch (e) { toast(e.message, "bad"); }
}

// ── Movies / Series ──────────────────────────────────────────────────────────
const MEDIA_COLS_ALL = [
  ["title", "Title"], ["year", "Year"], ["status", "Library"], ["quality", "Quality"], ["size", "Size"], ["watched", "Watched"],
  ["tmdb_id", "TMDb ID"], ["providers", "Available on"],
];
// "Watched" only shows when a media server (Jellyfin / Plex) is configured
const mediaCols = (data) => MEDIA_COLS_ALL.filter(([k]) => k !== "watched" || data?.media_servers?.length);

// Sort value: fully watched (most recent first) > partly watched > not watched
const watchedRank = (w) => !w ? 0 : w.played ? 2e9 + (w.last ? Date.parse(w.last) / 1e3 : 0) : w.pct;

function watchedCell(w, data) {
  const from = (data?.watched_from || []).join(" and ");
  if (!w || (!w.played && !w.pct)) return '<span class="dash">–</span>';
  const who = w.by?.length ? ` by ${w.by.join(", ")}` : "";
  if (w.played) {
    const d = w.last ? new Date(w.last).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
    return `<span class="watched" title="Watched${esc(who)}${from ? ` (${esc(from)})` : ""}">✓ ${d || "Watched"}</span>`;
  }
  return `<span class="watched-part" title="${w.pct}% watched${esc(who)}"><i style="--w:${w.pct}%"></i>${w.pct}%</span>`;
}

async function viewMedia(kind) {
  if (!S.lib[kind]) S.lib[kind] = await api(`/api/library/${kind}`);
  const data = S.lib[kind];
  const u = S.ui[kind];
  const service = kind === "movies" ? "Radarr" : "Sonarr";
  const running = S.jobs[kind]?.running || data.job?.running;
  if (data.job) S.jobs[kind] = data.job;

  $("#view").innerHTML = `
    <header class="page-head">
      <div><h1 class="page-title">${kind === "movies" ? "Movies" : "Series"}</h1>
        <p class="page-sub">${data.fetched_at ? `From ${service}, checked on ${esc(data.fetched_at)}.` : `Nothing fetched from ${service} yet.`}</p></div>
      <div class="actions"><button class="btn btn-primary" id="fetch-btn" ${running ? "disabled" : ""}>${ICON.refresh} Fetch from ${service}</button></div>
    </header>
    <div id="progress-${kind}">${progressHTML(S.jobs[kind], "Checking")}</div>
    ${data.items.length ? `
    <div class="toolbar">
      <label class="search">${ICON.search}<input type="search" id="q" placeholder="Search title or service" value="${esc(u.q)}" aria-label="Search title or service"></label>
      <div class="chips" role="group" aria-label="Filter">
        ${[["all", "All"], ["available", "On my services"], ["unavailable", "Not on my services"],
           ...(data.media_servers?.length ? [["watched", "Watched + on my services"]] : []), ["ignored", "Ignored"]].map(([v, l]) =>
          `<button class="chip" data-filter="${v}" aria-pressed="${u.filter === v}">${l}</button>`).join("")}
      </div>
      ${qualityChips(data.items, u)}
      <label class="mobile-sort">Sort <select id="msort">${mediaCols(data).map(([k, l]) => `<option value="${k}" ${u.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>
    <p class="meta-line" id="meta"></p>
    <div class="panel table-wrap">
      <table class="list" id="tbl">
        <thead><tr>
          <th class="check"><input type="checkbox" id="all" aria-label="Select all shown"></th>
          ${mediaCols(data).map(([k, l]) => `<th ${u.sort === k ? `aria-sort="${u.dir > 0 ? "ascending" : "descending"}"` : ""}><button data-sort="${k}">${l}<span class="arrow">${u.sort === k ? (u.dir > 0 ? "▲" : "▼") : ""}</span></button></th>`).join("")}
        </tr></thead>
        <tbody id="rows"></tbody>
      </table>
    </div>` : `
    <div class="panel empty">
      <h2>No ${kind} on the radar yet</h2>
      <p>Fetch your ${service} library. Nukarr then checks every title against your streaming services.</p>
    </div>`}`;

  $("#fetch-btn").addEventListener("click", async () => { $("#fetch-btn").disabled = true; await startFetch(kind); });
  if (!data.items.length) { renderArmed(); return; }

  $("#q").addEventListener("input", (e) => { u.q = e.target.value; renderRows(kind); });
  $$("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    u.filter = b.dataset.filter;
    $$("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderRows(kind);
  }));
  $$("[data-quality]").forEach((b) => b.addEventListener("click", () => {
    u.quality = b.dataset.quality;
    $$("[data-quality]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderRows(kind);
  }));
  $$("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.sort;
    u.dir = u.sort === k ? -u.dir : (k === "size" || k === "providers" || k === "watched" ? -1 : 1);
    u.sort = k;
    viewMedia(kind);
  }));
  $("#msort").addEventListener("change", (e) => { u.sort = e.target.value; u.dir = 1; renderRows(kind); });
  $("#all").addEventListener("change", (e) => {
    shownMedia(kind).forEach((it) => e.target.checked ? u.sel.add(it.id) : u.sel.delete(it.id));
    renderRows(kind);
  });
  $("#rows").addEventListener("click", (e) => {
    if (e.target.closest("a, .peek-btn")) return;
    const tr = e.target.closest("tr[data-id]");
    if (!tr) return;
    const id = Number(tr.dataset.id);
    u.sel.has(id) ? u.sel.delete(id) : u.sel.add(id);
    tr.classList.toggle("selected", u.sel.has(id));
    $("input", tr).checked = u.sel.has(id);
    syncAll(kind);
    renderArmed();
  });
  renderRows(kind);
}

// Second row of chips: one per quality profile in use, with its count. Hidden with fewer than two.
function qualityChips(items, u) {
  const counts = new Map();
  for (const i of items) if (i.quality) counts.set(i.quality, (counts.get(i.quality) || 0) + 1);
  if (counts.size < 2) { u.quality = ""; return ""; }
  if (u.quality && !counts.has(u.quality)) u.quality = "";
  const names = [...counts.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return `<div class="chips chips-quality" role="group" aria-label="Quality profile"><span class="chips-label">Quality</span>
    <button class="chip" data-quality="" aria-pressed="${!u.quality}">All</button>
    ${names.map((n) => `<button class="chip" data-quality="${esc(n)}" aria-pressed="${u.quality === n}">${esc(n)} <span class="chip-n">${counts.get(n)}</span></button>`).join("")}</div>`;
}

function shownMedia(kind) {
  const u = S.ui[kind];
  const q = u.q.trim().toLowerCase();
  let list = S.lib[kind]?.items || [];
  if (u.filter === "available") list = list.filter((i) => i.providers.length);
  if (u.filter === "unavailable") list = list.filter((i) => !i.providers.length);
  if (u.filter === "ignored") list = list.filter((i) => i.ignored);
  if (u.filter === "watched") list = list.filter((i) => i.providers.length && i.watched?.played);
  if (u.quality) list = list.filter((i) => i.quality === u.quality);
  if (q) list = list.filter((i) => [i.title, i.year, i.status, i.quality, i.tmdb_id, i.providers.join(" ")]
    .join(" ").toLowerCase().includes(q));
  const key = (i) => u.sort === "providers" ? (i.providers.join(", ") || "")
    : u.sort === "watched" ? watchedRank(i.watched) : u.sort === "quality" ? (i.quality || "") : i[u.sort];
  return [...list].sort((a, b) => {
    if (u.sort === "providers" && !!a.providers.length !== !!b.providers.length) return a.providers.length ? -1 : 1;
    return (cmp(key(a), key(b)) * u.dir) || cmp(a.title, b.title);
  });
}

function renderRows(kind) {
  const u = S.ui[kind];
  const list = shownMedia(kind);
  const all = S.lib[kind].items;
  const avail = all.filter((i) => i.providers.length).length;
  const ign = all.filter((i) => i.ignored).length;
  const pct = all.length ? Math.round((avail / all.length) * 100) : 0;
  setCount(kind, all.filter((i) => i.providers.length && !i.ignored).length);
  const watchedErr = S.lib[kind].watched_errors?.length ? ` Watched status unavailable: ${S.lib[kind].watched_errors.join("; ")}.` : "";
  $("#meta").textContent = `${all.length} items, ${avail} on your services (${pct}%)` +
    (ign ? `, ${ign} ignored` : "") +
    (list.length !== all.length ? `. Showing ${list.length}.` : ".") + watchedErr;
  const isMovie = kind === "movies";
  const showWatched = !!S.lib[kind].media_servers?.length;
  $("#rows").innerHTML = list.map((i) => `
    <tr data-id="${i.id}" class="${u.sel.has(i.id) ? "selected" : ""} ${i.ignored ? "ignored" : ""}">
      <td class="check"><input type="checkbox" ${u.sel.has(i.id) ? "checked" : ""} aria-label="Select ${esc(i.title)}"></td>
      ${titleCell(i.title, posterURL(i, isMovie ? "movie" : "series"), i.ignored ? '<span class="tag">Ignored</span>' : "")}
      <td class="num inline" data-label="Year">${esc(i.year)}</td>
      <td class="inline ${i.status === "Present" ? "state-present" : "state-monitored"}" data-label="Library">${i.status}</td>
      <td class="inline quality" data-label="Quality">${i.quality ? esc(i.quality) : `<span class="dash" title="${"quality" in i ? "No quality profile" : `Fetch from ${isMovie ? "Radarr" : "Sonarr"} to see it`}">–</span>`}</td>
      <td class="num inline" data-label="Size">${bytes(i.size)}</td>
      ${showWatched ? `<td class="inline" data-label="Watched">${watchedCell(i.watched, S.lib[kind])}</td>` : ""}
      <td class="num inline" data-label="TMDb">${tmdbLink(i.tmdb_id, isMovie)}</td>
      <td data-label="On">${badges(i.providers, i.title, i.skipped || [], isMovie ? "movies" : "series")}</td>
    </tr>`).join("") || `<tr><td colspan="${showWatched ? 9 : 8}" class="empty">No titles match.</td></tr>`;
  syncAll(kind);
  renderArmed();
}

function syncAll(kind) {
  const box = $("#all");
  if (!box) return;
  const shown = shownMedia(kind);
  const n = shown.filter((i) => S.ui[kind].sel.has(i.id)).length;
  box.checked = shown.length > 0 && n === shown.length;
  box.indeterminate = n > 0 && n < shown.length;
}

// The armed bar (selection) — only on Movies/Series
function renderArmed() {
  const kind = currentRoute();
  let bar = $("#armed");
  const sel = (kind === "movies" || kind === "series") && S.lib[kind]
    ? S.lib[kind].items.filter((i) => S.ui[kind].sel.has(i.id)) : [];
  if (!sel.length) { bar?.classList.remove("on"); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "armed";
    bar.className = "armed";
    document.body.append(bar);
  }
  const size = sel.reduce((s, i) => s + (i.size || 0), 0);
  const allIgnored = sel.every((i) => i.ignored);
  bar.innerHTML = `<div class="armed-inner">
    <span class="armed-count">${sel.length} armed</span>
    <span class="payload">${size ? bytes(size) + " payload" : ""}</span>
    <button class="btn btn-sm btn-disarm" id="armed-clear">Disarm</button>
    <span class="spacer"></span>
    <button class="btn btn-sm" id="armed-ignore">${allIgnored ? "Stop ignoring" : "Ignore"}</button>
    <button class="btn btn-danger" id="armed-go">${ICON.trefoil} Nuke ${plural(sel.length, "title", "titles")}</button></div>`;
  requestAnimationFrame(() => bar.classList.add("on"));
  $("#armed-clear").onclick = () => { S.ui[kind].sel.clear(); renderRows(kind); };
  $("#armed-go").onclick = () => confirmDelete(kind, sel);
  $("#armed-ignore").onclick = async () => {
    try {
      await api("/api/ignore", { method: "POST", body: { keys: sel.map((i) => i.key), ignored: !allIgnored } });
      sel.forEach((i) => { i.ignored = !allIgnored; });
      S.ui[kind].sel.clear();
      toast(allIgnored
        ? `${plural(sel.length, "title counts", "titles count")} on the overview again.`
        : `Ignored ${plural(sel.length, "title", "titles")}. ${sel.length === 1 ? "It stays" : "They stay"} in this list but not on the overview.`, "good");
      renderRows(kind);
    } catch (e) { toast(e.message, "bad"); }
  };
}

function confirmDelete(kind, sel) {
  const service = kind === "movies" ? "Radarr" : "Sonarr";
  const size = sel.reduce((s, i) => s + (i.size || 0), 0);
  const shown = sel.slice(0, 10).map((i) => `<li>${esc(i.title)} <span class="muted">(${esc(i.year)})</span></li>`).join("");
  const more = sel.length > 10 ? `<li class="muted">and ${sel.length - 10} more</li>` : "";
  openDialog(`
    <div class="dialog-insignia" aria-hidden="true"></div>
    <h2>Nuke ${plural(sel.length, "title", "titles")}?</h2>
    <p class="muted">${service} wipes ${sel.length === 1 ? "it" : "them"}, files included${size ? ` (${bytes(size)})` : ""}. Every nuked title goes into History, so you can re-add it later.</p>
    <ul>${shown}${more}</ul>
    <div class="dialog-actions">
      <button class="btn" data-close>Abort</button>
      <button class="hold" id="hold">${ICON.trefoil}<span>Hold to nuke</span></button>
    </div>`, (dlg) => {
    holdButton($("#hold", dlg), 1500, async () => {
      const r = $("#hold", dlg).getBoundingClientRect();
      detonate(r.left + r.width / 2, r.top + r.height / 2);
      $("#hold span", dlg).textContent = "Nuking…";
      try {
        const res = await api(`/api/library/${kind}/delete`, { method: "POST", body: { ids: sel.map((i) => i.id) } });
        closeDialog();
        const gone = new Set(sel.filter((i) => res.deleted.includes(i.title)).map((i) => i.id));
        S.lib[kind].items = S.lib[kind].items.filter((i) => !gone.has(i.id));
        S.ui[kind].sel.clear();
        S.history = null;
        if (res.deleted.length) toast(`Nuked ${plural(res.deleted.length, "title", "titles")}. Nukarr checks in a minute whether the files are really gone.`, "good");
        if (res.errors.length) toast("Couldn't nuke:\n" + res.errors.join("\n"), "bad");
        viewMedia(kind);
      } catch (e) {
        closeDialog();
        toast(e.message, "bad");
      }
    });
  });
}

function holdButton(el, ms, onDone) {
  let start = 0, raf = 0, fired = false;
  const text = $("span", el);
  const label = text.textContent;
  const tick = (t) => {
    const p = Math.min(1, (t - start) / ms);
    el.style.setProperty("--p", p);
    text.textContent = `T-minus ${((ms - (t - start)) / 1000).toFixed(1)}`;
    if (p >= 1) { fired = true; el.classList.add("done"); text.textContent = "Launch"; onDone(); }
    else raf = requestAnimationFrame(tick);
  };
  const down = (e) => {
    if (fired) return;
    e.preventDefault();
    start = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const up = () => {
    cancelAnimationFrame(raf);
    if (!fired) { el.style.setProperty("--p", 0); text.textContent = label; }
  };
  el.addEventListener("pointerdown", down);
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => el.addEventListener(ev, up));
  el.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) down(e); });
  el.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") up(); });
  el.addEventListener("click", (e) => e.preventDefault());
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ── Clear history: backup first, then two confirmations ─────────────────────
async function clearHistory(count) {
  let backup;
  try { backup = await api("/api/history/backup", { method: "POST" }); }
  catch (e) { toast(`No backup, so nothing was cleared. ${e.message}`, "bad"); return; }

  openDialog(`
    <h2>Clear the nuke history?</h2>
    <p class="muted">A backup of all ${plural(backup.count, "entry", "entries")} was saved first:</p>
    <p class="backup-name">${ICON.history}<span>${esc(backup.name)}</span></p>
    <p class="muted small">You can put it back later under History → Backups.</p>
    <div class="dialog-actions"><button class="btn" data-close>Abort</button>
      <button class="btn btn-danger" id="clear-1">Continue</button></div>`, (dlg) => {
    $("#clear-1", dlg).addEventListener("click", () => openDialog(`
      <h2>Really clear it?</h2>
      <p class="muted">This wipes ${plural(count, "title", "titles")} from History, and Stats lose them too. The backup is the only way back.</p>
      <div class="dialog-actions"><button class="btn" data-close>Abort</button>
        <button class="hold" id="hold">${ICON.trefoil}<span>Hold to wipe</span></button></div>`, (d2) => {
      holdButton($("#hold", d2), 2000, async () => {
        const r = $("#hold", d2).getBoundingClientRect();
        try {
          await api(`/api/history?backup=${encodeURIComponent(backup.name)}`, { method: "DELETE" });
          detonate(r.left + r.width / 2, r.top + r.height / 2);
          closeDialog();
          toast(`History cleared. Backup: ${backup.name}`, "good");
        } catch (e) { closeDialog(); toast(e.message, "bad"); }
        S.history = null; viewHistory();
      });
    }));
  });
}

async function showBackups() {
  let data;
  try { data = await api("/api/history/backups"); } catch (e) { toast(e.message, "bad"); return; }
  const { backups: list, status: st } = data;
  const latest = st.latest;
  const next = st.settings.enabled && st.next ? whenParts(st.next) : null;
  const tile = (label, value, sub) => `<div class="tile"><span>${label}</span><b>${esc(value)}</b><small>${sub}</small></div>`;
  const last = latest ? whenParts(latest.at.slice(0, 16)) : null;
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  openDialog(`
    <h2>History backups</h2>
    ${backupFolder(st, false)}
    <div class="bk-stats">
      ${tile("Backups", String(st.count), `${st.auto} automatic, ${st.manual} manual`)}
      ${tile("Most recent", last ? last.time : "–", last ? `${cap(last.day)} · ${plural(latest.count, "title", "titles")}` : "No backups yet")}
      ${tile("Next backup", next ? next.time : "–", next ? cap(next.day) + (next.rel ? ` · ${next.rel}` : "") : "Automatic backups are off")}
      ${tile("Space used", fileSize(st.size), "All backups")}
    </div>
    ${list.length ? `<p class="muted">Restoring adds the entries back; titles nuked since then stay.</p>
    <ul class="backups">${list.map((b) => `<li><span><b>${esc(b.at.slice(0, 16))} <span class="bk-tag ${b.kind}">${b.kind === "auto" ? "Auto" : "Manual"}</span></b><small>${plural(b.count, "entry", "entries")}</small></span>
      <button class="btn btn-sm btn-readd" data-restore="${esc(b.name)}">${ICON.readd} Restore</button></li>`).join("")}</ul>`
      : '<p class="muted">No backups yet. Back up now, or turn on automatic backups in Settings.</p>'}
    <div class="dialog-actions"><button class="btn" id="backup-now">Back up now</button><button class="btn" data-close>Close</button></div>`, (dlg) => {
    $("#backup-now", dlg).addEventListener("click", async (ev) => {
      ev.currentTarget.disabled = true;
      try {
        const r = await api("/api/history/backup", { method: "POST" });
        toast(`Backed up ${plural(r.count, "entry", "entries")}.`, "good");
        closeDialog();
        showBackups();
      } catch (e) { toast(e.message, "bad"); ev.currentTarget.disabled = false; }
    });
    $$("[data-restore]", dlg).forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        const r = await api("/api/history/restore", { method: "POST", body: { name: b.dataset.restore } });
        closeDialog();
        toast(r.restored ? `Restored ${plural(r.restored, "entry", "entries")}.` : "Everything in that backup is already in History.", "good");
        S.history = null; viewHistory();
      } catch (e) { toast(e.message, "bad"); b.disabled = false; }
    }));
  });
}

function detonate(x, y) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const b = document.createElement("div");
  b.className = "blast";
  b.style.setProperty("--x", `${x}px`);
  b.style.setProperty("--y", `${y}px`);
  document.body.append(b);
  setTimeout(() => b.remove(), 1000);
}

// ── History ──────────────────────────────────────────────────────────────────
const HIST_COLS = [
  ["title", "Title"], ["year", "Year"], ["type", "Type"], ["tmdb_id", "TMDb ID"],
  ["providers", "Was on"], ["now_providers", "Now on"], ["in_library", "In library"],
  ["deleted_at", "Nuked"],
];
const canReadd = (e) => e.now_providers !== undefined && e.now_providers === "-" && e.in_library !== true;

async function viewHistory() {
  if (!S.history) S.history = await api("/api/history");
  const h = S.history;
  const u = S.ui.history;
  if (h.job) S.jobs.rescan = h.job;
  setCount("history", h.items.length);
  const running = S.jobs.rescan?.running;

  $("#view").innerHTML = `
    <header class="page-head">
      <div><h1 class="page-title">Nuke history</h1>
        <p class="page-sub">Every title you nuked. Rescan to see where each one streams now; titles that left your services can be re-added.</p></div>
      <div class="actions">
        <button class="btn btn-primary" id="rescan" ${running || !h.items.length ? "disabled" : ""}>${ICON.refresh} Rescan history</button>
        <a class="btn" href="/api/history/export.txt" download>Export to txt</a>
        <a class="btn" href="/api/history/export.json" download>Export history.json</a>
        <button class="btn" id="import">Import history.json</button>
        <button class="btn" id="backups">Backups</button>
        <button class="btn" id="clear" ${h.items.length ? "" : "disabled"}>Clear history</button>
      </div>
    </header>
    <div id="progress-rescan">${progressHTML(S.jobs.rescan, "Checking")}</div>
    ${h.items.length ? `
    <div class="toolbar">
      <label class="search">${ICON.search}<input type="search" id="q" placeholder="Search" value="${esc(u.q)}" aria-label="Search history"></label>
      <div class="chips" role="group" aria-label="Filter">
        ${[["all", "All"], ["readd", "Can be re-added"], ["streaming", "Still streaming"], ["library", "In library"],
           ...(h.items.some((e) => e.leftover) ? [["leftover", "Files left behind"]] : [])].map(([v, l]) =>
          `<button class="chip" data-filter="${v}" aria-pressed="${u.filter === v}">${l}</button>`).join("")}
      </div>
      <label class="mobile-sort">Sort <select id="msort">${HIST_COLS.map(([k, l]) => `<option value="${k}" ${u.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>
    <p class="meta-line" id="meta"></p>
    <div class="panel table-wrap">
      <table class="list no-check">
        <thead><tr>
          ${HIST_COLS.map(([k, l]) => `<th ${u.sort === k ? `aria-sort="${u.dir > 0 ? "ascending" : "descending"}"` : ""}><button data-sort="${k}">${l}<span class="arrow">${u.sort === k ? (u.dir > 0 ? "▲" : "▼") : ""}</span></button></th>`).join("")}
          <th aria-label="Actions"></th>
        </tr></thead>
        <tbody id="rows"></tbody>
      </table>
    </div>` : `
    <div class="panel empty"><h2>Nothing nuked yet</h2>
      <p>Titles you nuke show up here. You can also import a history.json export.</p></div>`}`;

  $("#rescan").addEventListener("click", async () => {
    try {
      await api("/api/history/rescan", { method: "POST" });
      $("#rescan").disabled = true;
      setTimeout(pollOnce, 50);
    } catch (e) { toast(e.message, "bad"); }
  });
  $("#import").addEventListener("click", () => pickJSON(async (data) => {
    const r = await api("/api/history/import", { method: "POST", body: data });
    toast(`${plural(r.added, "entry", "entries")} added to the history.`, "good");
    S.history = null; viewHistory();
  }));
  $("#clear").addEventListener("click", () => clearHistory(h.items.length));
  $("#backups").addEventListener("click", showBackups);
  if (!h.items.length) return;

  $("#q").addEventListener("input", (e) => { u.q = e.target.value; renderHistoryRows(); });
  $$("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    u.filter = b.dataset.filter;
    $$("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderHistoryRows();
  }));
  $$("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.sort;
    u.dir = u.sort === k ? -u.dir : (k === "deleted_at" ? -1 : 1);
    u.sort = k;
    viewHistory();
  }));
  $("#msort").addEventListener("change", (e) => { u.sort = e.target.value; u.dir = e.target.value === "deleted_at" ? -1 : 1; renderHistoryRows(); });
  $("#rows").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-readd]");
    if (b) confirmReadd(S.history.items.find((x) => x.id === b.dataset.readd));
    const v = e.target.closest("[data-verify]");
    if (v) {
      v.disabled = true; v.textContent = "Checking…";
      try {
        const r = await api("/api/history/verify", { method: "POST" });
        toast(r.left_behind ? `Still ${plural(r.left_behind, "folder", "folders")} left behind. Remove ${r.left_behind === 1 ? "it" : "them"} from your storage, then check again.`
          : "All folders are gone now.", r.left_behind ? "bad" : "good");
        S.history = null; viewHistory();
      } catch (err) { toast(err.message, "bad"); v.disabled = false; v.textContent = "Check again"; }
    }
  });
  renderHistoryRows();
}

function shownHistory() {
  const u = S.ui.history;
  const q = u.q.trim().toLowerCase();
  let list = S.history.items;
  if (u.filter === "readd") list = list.filter(canReadd);
  if (u.filter === "streaming") list = list.filter((e) => splitProv(e.now_providers).length);
  if (u.filter === "library") list = list.filter((e) => e.in_library === true);
  if (u.filter === "leftover") list = list.filter((e) => e.leftover);
  if (q) list = list.filter((e) => [e.title, e.year, e.type, e.tmdb_id, e.providers, e.now_providers, e.deleted_at]
    .join(" ").toLowerCase().includes(q));
  const key = (e) => u.sort === "in_library" ? (e.in_library ? 0 : 1) : (e[u.sort] ?? "");
  return [...list].sort((a, b) => (cmp(key(a), key(b)) * u.dir) || cmp(b.deleted_at, a.deleted_at));
}

function renderHistoryRows() {
  const list = shownHistory();
  const all = S.history.items;
  const readd = all.filter(canReadd).length;
  const left = all.filter((e) => e.leftover).length;
  $("#meta").textContent = `${plural(all.length, "title", "titles")}` +
    (readd ? `, ${readd} can be re-added` : "") +
    (left ? `, ${left} with files left behind in storage` : "") +
    (S.history.has_library ? "" : ". Fetch Movies and Series to fill In library") +
    (list.length !== all.length ? `. Showing ${list.length}.` : ".");
  $("#rows").innerHTML = list.map((e) => {
    const isMovie = e.type === "movie";
    const lib = e.in_library === true ? '<span class="lib-yes">Yes</span>' : e.in_library === false ? '<span class="dash">–</span>' : "";
    const now = e.now_providers === undefined ? '<span class="muted small">Not rescanned</span>' : badges(splitProv(e.now_providers), e.title);
    return `<tr>
      ${titleCell(e.title, posterURL(e, isMovie ? "movie" : "series"), e.leftover
        ? `<span class="tag tag-warn" title="Removed from ${isMovie ? "Radarr" : "Sonarr"}, but this folder is still in your storage: ${esc(e.leftover.path)}">Files left behind</span>` : "")}
      <td class="num inline" data-label="Year">${esc(e.year)}</td>
      <td class="num inline" data-label="Type">${isMovie ? "Movie" : "Series"}</td>
      <td class="num inline" data-label="TMDb">${tmdbLink(e.tmdb_id, isMovie)}</td>
      <td data-label="Was on">${badges(splitProv(e.providers), e.title)}</td>
      <td data-label="Now on">${now}</td>
      <td class="inline" data-label="In library">${lib}</td>
      <td class="num inline" data-label="Nuked">${esc(e.deleted_at)}</td>
      <td class="action">${e.leftover ? `<button class="btn btn-sm" data-verify title="${esc(e.leftover.path)}">Check again</button>` : ""}${canReadd(e) ? `<button class="btn btn-sm btn-readd" data-readd="${esc(e.id)}">${ICON.readd} Re-add</button>` : ""}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="9" class="empty">No titles match.</td></tr>`;
}

// ── Re-add options (lists straight from Radarr/Sonarr) ─────────────────────────
const optionList = (list, cur) => {
  const all = [...new Set([...(list || []), ...(cur ? [cur] : [])])];
  return all.map((v) => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");
};

// Fields for Settings and the wizard: a dropdown per Radarr/Sonarr list; a text field
// when that server cannot be reached, so a setting can still be changed.
function readdFields(o, r) {
  const pick = (x, name, label, list, cur) => x.ok
    ? `<label class="field"><span>${label}</span><select name="readd.${name}">${optionList(list, cur)}</select></label>`
    : `<label class="field"><span>${label}</span><input name="readd.${name}" value="${esc(cur)}"></label>`;
  const part = (x, service, rows) => {
    if (!x.configured) return "";
    const note = x.ok ? "" : `<p class="bad small wide">${service}: ${esc(x.error)}</p>`;
    return `<h3 class="sub-title wide">${service}</h3>${note}${rows.map(([n, l, list]) => pick(x, n, l, x[list], r[n])).join("")}`;
  };
  const html = part(o.radarr, "Radarr", [["movie_quality_profile", "Quality profile", "quality_profiles"], ["movie_root", "Root folder", "root_folders"]])
    + part(o.sonarr, "Sonarr", [["tv_quality_profile", "Quality profile", "quality_profiles"], ["tv_root", "Root folder", "root_folders"],
      ...(o.sonarr.ok && !o.sonarr.language_profiles?.length ? [] : [["language_profile", "Language profile (Sonarr v3)", "language_profiles"]])]);
  return html || '<p class="muted wide">Add Radarr or Sonarr first.</p>';
}

function confirmReadd(e) {
  if (!e) return;
  const isMovie = e.type === "movie";
  const service = isMovie ? "Radarr" : "Sonarr";
  const r = S.history.readd;
  const cur = { quality_profile: isMovie ? r.movie_quality_profile : r.tv_quality_profile,
    root_folder: isMovie ? r.movie_root : r.tv_root, language_profile: r.language_profile };
  openDialog(`
    <h2>Re-add to ${service}?</h2>
    <dl class="dl">
      <dt>Title</dt><dd>${esc(e.title)}</dd>
      <dt>Year</dt><dd>${esc(e.year)}</dd>
      <dt>TMDb ID</dt><dd>${tmdbLink(e.tmdb_id, isMovie)}</dd>
    </dl>
    <div class="fieldset readd-pick" id="readd-pick">
      <label class="field"><span>Quality profile</span><select name="quality_profile" disabled><option>${esc(cur.quality_profile)}</option></select></label>
      <label class="field"><span>Root folder</span><select name="root_folder" disabled><option>${esc(cur.root_folder)}</option></select></label>
    </div>
    <p class="muted small" id="readd-note">Loading the lists from ${service}…</p>
    <p class="muted small">${service} adds it as monitored and starts searching right away. It shows up in ${isMovie ? "Movies" : "Series"} after the next fetch.</p>
    <p class="form-error" id="readd-error"></p>
    <div class="dialog-actions"><button class="btn" data-close>Cancel</button>
      <button class="btn btn-primary" id="do-readd">${ICON.readd} Re-add</button></div>`, (dlg) => {
    api("/api/readd/options", { method: "POST", body: {} }).then((o) => {
      const x = o[isMovie ? "radarr" : "sonarr"];
      if (!x.ok) throw new Error(x.error || `${service} is not configured.`);
      const rows = [["quality_profile", "Quality profile", x.quality_profiles], ["root_folder", "Root folder", x.root_folders]];
      if (!isMovie && x.language_profiles?.length) rows.push(["language_profile", "Language profile", x.language_profiles]);
      $("#readd-pick", dlg).innerHTML = rows.map(([n, l, list]) =>
        `<label class="field"><span>${l}</span><select name="${n}">${optionList(list, list.includes(cur[n]) ? cur[n] : list[0])}</select></label>`).join("");
      $("#readd-note", dlg).remove();
    }).catch((err) => {
      $("#readd-note", dlg).textContent = `Could not load the lists (${err.message}); the Settings values are used.`;
    });
    $("#do-readd", dlg).addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = "Re-adding…";
      const body = { id: e.id };
      for (const sel of dlg.querySelectorAll("#readd-pick select:not([disabled])")) body[sel.name] = sel.value;
      try {
        const res = await api("/api/history/readd", { method: "POST", body });
        closeDialog();
        toast(res.message, "good");
        S.history = null;
        S.lib[isMovie ? "movies" : "series"] = null;
        viewHistory();
      } catch (err) {
        $("#readd-error", dlg).textContent = err.message;
        btn.disabled = false;
        btn.innerHTML = `${ICON.readd} Re-add`;
      }
    });
  });
}

// ── Stats ────────────────────────────────────────────────────────────────────
// Chart colours come from the theme (--chart-movies / --chart-series), each pair checked for colour-blind separation
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const SERIES_COLORS = { get movies() { return cssVar("--chart-movies") || "#c58c12"; }, get series() { return cssVar("--chart-series") || "#4b92d4"; } };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (m, long) => {
  const [y, mm] = m.split("-").map(Number);
  return long ? new Date(y, mm - 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : MONTHS[mm - 1];
};

function niceMax(v) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((f) => f * p).find((x) => x >= v);
}

function monthChart(el, months) {
  const W = Math.max(240, el.clientWidth), H = 240, L = 36, R = 8, T = 12, B = 34;
  const max = niceMax(Math.max(1, ...months.map((m) => m.movies + m.series)));
  const band = (W - L - R) / months.length;
  const bw = Math.min(24, Math.max(4, band * 0.6));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max].filter((t) => Number.isInteger(t));
  const every = Math.ceil(months.length / Math.floor((W - L) / 46));
  let svg = `<svg width="${W}" height="${H}" role="img" aria-label="Titles nuked per month">`;
  for (const t of ticks) svg += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}</text>`;
  months.forEach((m, i) => {
    const x = L + band * i + (band - bw) / 2;
    const segs = [["movies", m.movies], ["series", m.series]].filter(([, v]) => v);
    let base = 0;
    segs.forEach(([k, v], j) => {
      const top = y(base + v), bottom = y(base) - (j ? 2 : 0); // 2px surface gap between segments
      const h = Math.max(1, bottom - top), last = j === segs.length - 1, r = last ? Math.min(4, h / 2, bw / 2) : 0;
      svg += r ? `<path d="M${x} ${bottom}V${top + r}q0 -${r} ${r} -${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${bottom}z" fill="${SERIES_COLORS[k]}"/>`
               : `<rect x="${x}" y="${top}" width="${bw}" height="${h}" fill="${SERIES_COLORS[k]}"/>`;
      base += v;
    });
    if (i % every === 0 || i === months.length - 1) {
      const [yy, mm] = m.month.split("-");
      svg += `<text x="${x + bw / 2}" y="${H - B + 16}" class="tick" text-anchor="middle">${monthLabel(m.month)}</text>`;
      if (mm === "01" || i === 0) svg += `<text x="${x + bw / 2}" y="${H - B + 30}" class="tick" text-anchor="middle">${yy}</text>`;
    }
    svg += `<rect class="hit" data-i="${i}" x="${L + band * i}" y="${T}" width="${band}" height="${H - T - B}"/>`;
  });
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="axis"/></svg>`;
  el.innerHTML = svg + '<div class="tip" hidden></div>';
  const tip = $(".tip", el);
  el.onmousemove = (e) => {
    const hit = e.target.closest(".hit");
    $$(".hit", el).forEach((h) => h.classList.toggle("on", h === hit));
    if (!hit) { tip.hidden = true; return; }
    const m = months[+hit.dataset.i];
    tip.innerHTML = `<b>${monthLabel(m.month, true)}</b>
      <span><i class="sw" style="background:${SERIES_COLORS.movies}"></i>${plural(m.movies, "movie", "movies")}</span>
      <span><i class="sw" style="background:${SERIES_COLORS.series}"></i>${m.series} series</span>
      ${m.bytes ? `<span class="muted">${bytes(m.bytes)} freed</span>` : ""}`;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), x = +hit.getAttribute("x") + band / 2;
    tip.style.left = `${Math.min(Math.max(x - tip.offsetWidth / 2, 0), r.width - tip.offsetWidth)}px`;
    tip.style.top = `${T}px`;
  };
  el.onmouseleave = () => { tip.hidden = true; $$(".hit", el).forEach((h) => h.classList.remove("on")); };
}

function barRows(rows, max, labelFn) {
  return `<div class="hbars">${rows.map((r) => `
    <div class="hbar"><span class="hbar-label">${labelFn(r)}</span>
      <span class="hbar-track"><span class="hbar-fill" style="width:${Math.max(1.5, (r.count / max) * 100)}%"></span><b>${r.count}</b></span></div>`).join("")}</div>`;
}

async function viewStats() {
  const st = await api("/api/stats");
  if (!st.total) {
    $("#view").innerHTML = `<header class="page-head"><div><h1 class="page-title">Stats</h1></div></header>
      <div class="panel empty"><h2>Nothing nuked yet</h2><p>Stats fill up as you nuke titles.</p></div>`;
    return;
  }
  const o = st.outcome;
  const rescanned = o.streaming + o.left + o.back;
  const svcMax = Math.max(...st.services.map((x) => x.count));
  const svcLabel = (r) => r.name === "Not on your services"
    ? `<span class="muted">${esc(r.name)}</span>` : badges([r.name], "");
  const firstDate = new Date(st.first).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  $("#view").innerHTML = `
    <header class="page-head"><div><h1 class="page-title">Stats</h1>
      <p class="page-sub">Everything you nuked since ${firstDate}, including imported history.</p></div></header>
    <div class="tiles">
      <div class="tile"><span>Titles nuked</span><b>${st.total}</b><small>${plural(st.movies, "movie", "movies")}, ${st.series} series</small></div>
      <div class="tile"><span>Space freed</span><b>${bytes(st.freed)}</b><small>${st.unconfirmed
        ? `Plus ${bytes(st.unconfirmed)} not confirmed: ${plural(st.left_behind, "title", "titles")} left files behind. `
        : ""}Size known for ${st.sized} of ${st.total} titles.</small></div>
      <div class="tile"><span>Back in your library</span><b>${o.back}</b><small>${st.readded ? `${st.readded} re-added with Nukarr` : "Titles you nuked that are in Radarr/Sonarr again"}</small></div>
      <div class="tile"><span>Still streaming</span><b>${rescanned ? Math.round((o.streaming / rescanned) * 100) : 0}%</b><small>${o.left} left your services since you nuked them</small></div>
    </div>
    <section class="panel panel-pad chart-panel">
      <div class="chart-head"><h2 class="section-title">Nuked per month</h2>
        <div class="legend"><span><i class="sw" style="background:${SERIES_COLORS.movies}"></i>Movies</span><span><i class="sw" style="background:${SERIES_COLORS.series}"></i>Series</span></div></div>
      <div class="chart" id="month-chart"></div>
      <details class="table-view"><summary>Show as table</summary>
        <table class="mini"><thead><tr><th>Month</th><th>Movies</th><th>Series</th><th>Freed</th></tr></thead>
        <tbody>${st.months.map((m) => `<tr><td>${monthLabel(m.month, true)}</td><td>${m.movies}</td><td>${m.series}</td><td>${m.bytes ? bytes(m.bytes) : "–"}</td></tr>`).join("")}</tbody></table>
      </details>
    </section>
    <div class="stats-grid">
      <section class="panel panel-pad"><h2 class="section-title">Where nuked titles were streaming</h2>
        <p class="muted small" style="margin:-4px 0 14px">Number of nuked titles per service at the time of nuking. A title on two services counts for both.</p>
        ${barRows(st.services, svcMax, svcLabel)}</section>
      <div class="stack">
      <section class="panel panel-pad"><h2 class="section-title">What happened next</h2>
        <p class="muted small" style="margin:-4px 0 14px">Based on the last History rescan.</p>
        ${barRows([
          { name: "Still on your services", count: o.streaming },
          { name: "Left your services", count: o.left },
          { name: "Back in your library", count: o.back },
          ...(o.unknown ? [{ name: "Not rescanned yet", count: o.unknown }] : []),
        ], Math.max(1, o.streaming, o.left, o.back, o.unknown), (r) => esc(r.name))}
        ${st.watched.known ? `<p class="muted small" style="margin:16px 0 0">${st.watched.played} of ${st.watched.known} titles nuked since watched status was tracked had been watched.</p>` : ""}
      </section>
      ${st.biggest.length ? `<section class="panel panel-pad"><h2 class="section-title">Biggest nukes</h2>
        <ol class="biggest">${st.biggest.map((b) => `<li><span>${esc(b.title)} <span class="muted">(${esc(b.year)})</span></span><b>${bytes(b.size)}</b></li>`).join("")}</ol></section>` : ""}
      </div>
    </div>`;
  const chart = $("#month-chart");
  monthChart(chart, st.months);
  const ro = new ResizeObserver(() => { if (document.body.contains(chart)) monthChart(chart, st.months); else ro.disconnect(); });
  ro.observe(chart);
}

// ── Services ─────────────────────────────────────────────────────────────────
async function viewServices() {
  const { providers } = await api("/api/providers");
  const u = S.ui.services;
  const selected = () => providers.filter((p) => p.selected);

  $("#view").innerHTML = `
    <header class="page-head">
      <div><h1 class="page-title">Streaming services</h1>
        <p class="page-sub">Only the services you check count. Unchecking one, or limiting it to movies or series, applies right away; a newly checked one needs a fetch. Sync to pick up new or renamed services from TMDb.</p></div>
      <div class="actions"><label class="inline-select">Country <select id="region" aria-label="Country"><option>${esc(S.region || "NL")}</option></select></label>
        <button class="btn" id="check">${ICON.refresh} Sync with TMDb</button></div>
    </header>
    <div class="toolbar">
      <label class="search">${ICON.search}<input type="search" id="q" placeholder="Search services" value="${esc(u.q)}" aria-label="Search services"></label>
      <p class="meta-line" id="meta" style="margin:0"></p>
    </div>
    <div id="sel-wrap"></div>
    <h2 class="section-title" style="margin-top:22px">All services</h2>
    <div class="svc-grid" id="grid"></div>`;

  const SCOPES = [["both", "Both"], ["movies", "Movies"], ["series", "Series"]];
  const card = (p) => `<label class="svc"><input type="checkbox" data-name="${esc(p.name)}" ${p.selected ? "checked" : ""}>
    <span class="badge" style="background:${p.bg};color:${p.fg}">${esc(p.name)}</span></label>`;
  // Your services: the same card plus which kind it counts for
  const selCard = (p) => `<div class="svc svc-sel">
    <label class="svc-main"><input type="checkbox" data-name="${esc(p.name)}" checked>
      <span class="badge" style="background:${p.bg};color:${p.fg}">${esc(p.name)}</span></label>
    <div class="scope" role="group" aria-label="${esc(p.name)} counts for">${SCOPES.map(([v, l]) =>
      `<button type="button" data-scope="${v}" data-for="${esc(p.name)}" aria-pressed="${(p.scope || "both") === v}">${l}</button>`).join("")}</div>
  </div>`;
  const render = () => {
    const q = u.q.trim().toLowerCase();
    const list = providers.filter((p) => !q || p.name.toLowerCase().includes(q));
    const sel = selected();
    $("#meta").textContent = `${sel.length} of ${providers.length} selected`;
    $("#sel-wrap").innerHTML = sel.length && !q
      ? `<h2 class="section-title">Your services</h2>
        <p class="muted small" style="margin:-4px 0 12px">Each one counts for movies and series. Pick Movies or Series to ignore it for the other.</p>
        <div class="svc-grid">${sel.map(selCard).join("")}</div>` : "";
    $("#grid").innerHTML = list.filter((p) => q || !p.selected).map(card).join("") || '<p class="muted">No services match.</p>';
    setCount("services", sel.length);
  };
  render();

  $("#q").addEventListener("input", (e) => { u.q = e.target.value; render(); });
  $("#view").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-scope]");
    if (!b) return;
    const p = providers.find((x) => x.name === b.dataset.for);
    const before = p.scope || "both";
    p.scope = b.dataset.scope;
    render();
    try {
      await api("/api/providers/scope", { method: "PUT", body: { name: p.name, scope: p.scope } });
      S.lib = { movies: null, series: null };
      S.dash = null;
      toast(p.scope === "both" ? `${p.name} counts for movies and series again.`
        : `${p.name} now only counts for ${p.scope}. Movies and Series are updated.`, "good");
    } catch (err) { p.scope = before; render(); toast(err.message, "bad"); }
  });
  $("#view").addEventListener("change", async (e) => {
    const box = e.target.closest("input[data-name]");
    if (!box) return;
    const p = providers.find((x) => x.name === box.dataset.name);
    p.selected = box.checked;
    render();
    try {
      await api("/api/providers", { method: "PUT", body: { selected: selected().map((x) => x.name) } });
      S.lib = { movies: null, series: null };
      S.dash = null;
    } catch (err) { toast(err.message, "bad"); }
  });
  api("/api/regions").then(({ regions, current }) => {
    $("#region").innerHTML = regions.map((r) => `<option value="${r.code}" ${r.code === current ? "selected" : ""}>${esc(r.name)}</option>`).join("");
  }).catch(() => {});
  $("#region").addEventListener("change", async (e) => {
    try {
      await api("/api/settings", { method: "PUT", body: { region: e.target.value } });
      S.region = e.target.value;
      S.lib = { movies: null, series: null };
      toast("Country changed. Syncing its services — fetch again so titles are checked for this country.", "good");
      $("#check").click();
    } catch (err) { toast(err.message, "bad"); }
  });
  $("#check").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Syncing…";
    try {
      const r = await api("/api/providers/check", { method: "POST" });
      toast(r.message, "good");
      S.colors = await api("/api/colors");
      viewServices();
    } catch (err) {
      toast(err.message, "bad");
      btn.disabled = false;
      btn.innerHTML = `${ICON.refresh} Sync with TMDb`;
    }
  });
}

// ── Cron: parse, describe in plain English, find the next runs ───────────────
// Same rules and messages as app/cron.py on the server.
const Cron = (() => {
  const CRON_FIELDS = [
    { name: "minute", min: 0, max: 59 },
    { name: "hour", min: 0, max: 23 },
    { name: "day of month", min: 1, max: 31 },
    { name: "month", min: 1, max: 12, names: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] },
    { name: "day of week", min: 0, max: 7, names: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] },
  ];
  const CRON_MACROS = { "@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *",
    "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *", "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *" };
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function cronParse(expr) {
    let text = String(expr || "").trim().toLowerCase();
    if (!text) return { error: "Type five fields: minute, hour, day of month, month and day of week." };
    if (text.startsWith("@")) {
      if (!CRON_MACROS[text]) return { error: `${text} is not a known shortcut. Try @hourly, @daily, @weekly, @monthly or @yearly.` };
      text = CRON_MACROS[text];
    }
    const parts = text.split(/\s+/);
    if (parts.length !== 5) return { error: `Expected 5 fields, got ${parts.length}: minute, hour, day of month, month and day of week.` };
    const fields = [];
    for (let i = 0; i < 5; i++) {
      const f = CRON_FIELDS[i], set = new Set();
      for (const item of parts[i].split(",")) {
        const m = item.match(/^(\*|[a-z0-9]+(?:-[a-z0-9]+)?)(?:\/(\d+))?$/);
        if (!m) return { error: `${cap(f.name)}: "${item}" is not valid.` };
        const val = (s) => {
          if (/^\d+$/.test(s)) return +s;
          const k = f.names ? f.names.indexOf(s) : -1;
          return k < 0 ? NaN : (i === 3 ? k + 1 : k);
        };
        let lo, hi;
        if (m[1] === "*") { lo = f.min; hi = f.max; }
        else {
          const [a, b] = m[1].split("-");
          lo = val(a); hi = b === undefined ? (m[2] ? f.max : lo) : val(b);
          for (const [v, s] of [[lo, a], [hi, b]]) {
            if (s !== undefined && Number.isNaN(v)) return { error: `${cap(f.name)}: "${s}" is not a number${f.names ? " or name" : ""}.` };
            if (s !== undefined && (v < f.min || v > f.max)) return { error: `${cap(f.name)}: ${v} is outside ${f.min}–${f.max}.` };
          }
          if (lo > hi) return { error: `${cap(f.name)}: the range ${a}-${b} runs backwards.` };
        }
        const step = m[2] ? +m[2] : 1;
        if (step < 1) return { error: `${cap(f.name)}: a step must be 1 or more.` };
        for (let v = lo; v <= hi; v += step) set.add(i === 4 && v === 7 ? 0 : v);
      }
      fields.push({ raw: parts[i], all: parts[i] === "*", values: [...set].sort((a, b) => a - b) });
    }
    return { fields, text };
  }

  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const pad = (n) => String(n).padStart(2, "0");
  const joinAnd = (xs) => xs.length < 2 ? (xs[0] || "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  function runs(values) { // [1,2,3,5] -> [[1,3],[5,5]]
    const out = [];
    for (const v of values) {
      const last = out[out.length - 1];
      if (last && v === last[1] + 1) last[1] = v; else out.push([v, v]);
    }
    return out;
  }
  function listOf(values, name, sep = " to ") {
    return joinAnd(runs(values).flatMap(([a, b]) => b - a >= 2 ? [`${name(a)}${sep}${name(b)}`] : a === b ? [name(a)] : [name(a), name(b)]));
  }
  const stepOf = (f) => (f.raw.match(/^\*\/(\d+)$/) || [])[1];

  function cronDescribe(p) {
    const [mi, ho, dom, mo, dow] = p.fields;
    let time;
    if (mi.values.length * ho.values.length <= 6) {
      const times = ho.values.flatMap((h) => mi.values.map((m) => `${pad(h)}:${pad(m)}`));
      time = `At ${joinAnd(times)}`;
    } else {
      let mins;
      if (mi.all) mins = "Every minute";
      else if (stepOf(mi)) mins = `Every ${stepOf(mi)} minutes`;
      else if (mi.values.length === 1) mins = mi.values[0] === 0 ? "On the hour" : `At ${mi.values[0]} minutes past the hour`;
      else mins = `At minutes ${listOf(mi.values, String)} past the hour`;
      let hrs = "";
      if (ho.all) hrs = mi.all || stepOf(mi) ? "" : (mins.startsWith("On") ? ", every hour" : ", every hour");
      else if (stepOf(ho)) hrs = `, every ${stepOf(ho)} hours`;
      else hrs = ", " + joinAnd(runs(ho.values).map(([a, b]) => a === b ? `during the ${pad(a)}:00 hour` : `from ${pad(a)}:00 to ${pad(b)}:59`));
      if (mins === "On the hour" && ho.all) { mins = "Every hour, on the hour"; hrs = ""; }
      time = mins + hrs;
    }
    const days = [];
    const domText = dom.all ? "" : stepOf(dom) ? `every ${stepOf(dom)} days of the month` :
      `on day${dom.values.length > 1 ? "s" : ""} ${listOf(dom.values, String)} of the month`;
    const wk = dow.values.map((d) => d || 7).sort((a, b) => a - b); // Monday first, Sunday last
    const dowText = dow.all ? "" : wk.length === 7 ? "" :
      (runs(wk).some(([a, b]) => b - a >= 2) ? "" : "on ") + listOf(wk, (d) => DAY_NAMES[d % 7]);
    if (domText && !dowText && !mo.all && dom.values.length === 1 && mo.values.length === 1 && !stepOf(dom))
      return `${time}, on ${dom.values[0]} ${MONTH_NAMES[mo.values[0] - 1]}.`;
    if (domText && dowText) days.push(`${domText} or ${dowText.replace(/^(?!on )/, "on ")}`);
    else if (domText || dowText) days.push(domText || dowText);
    if (!mo.all) days.push(stepOf(mo) ? `every ${stepOf(mo)} months` : `in ${listOf(mo.values, (m) => MONTH_NAMES[m - 1])}`);
    if (!days.length && /^At \d\d:\d\d/.test(time)) days.push("every day");
    return [time, ...days].join(", ") + ".";
  }

  function cronMatchesDay(p, y, m, d) { // m 1-12
    const [, , dom, mo, dow] = p.fields;
    if (!mo.values.includes(m)) return false;
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const a = dom.values.includes(d), b = dow.values.includes(wd);
    if (dom.all || dow.all) return (dom.all || a) && (dow.all || b);
    return a || b; // both restricted: either one, like classic cron
  }

  // Next runs after `from` (a wall-clock {y,m,d,h,mi} in the server's time zone).
  function cronNext(p, from, count = 3) {
    const out = [];
    const [mi, ho] = p.fields;
    let day = Date.UTC(from.y, from.m - 1, from.d);
    for (let i = 0; i < 366 * 5 && out.length < count; i++, day += 86400000) {
      const dt = new Date(day), y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
      if (!cronMatchesDay(p, y, m, d)) continue;
      for (const h of ho.values) for (const n of mi.values) {
        if (out.length >= count) break;
        if (i === 0 && (h < from.h || (h === from.h && n <= from.mi))) continue;
        out.push({ y, m, d, h, mi: n, wd: dt.getUTCDay() });
      }
    }
    return out;
  }

  function wallClock(tz, date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(date).map((x) => [x.type, +x.value]));
    return { y: parts.year, m: parts.month, d: parts.day, h: parts.hour, mi: parts.minute };
  }
  const fmtRun = (r) => `${DAY_NAMES[r.wd].slice(0, 3)} ${r.d} ${MONTH_NAMES[r.m - 1].slice(0, 3)} ${pad(r.h)}:${pad(r.mi)}`;

  function cronOften(p, tz) { // smallest gap between the next runs, in minutes
    const n = cronNext(p, wallClock(tz), 6);
    let gap = Infinity;
    for (let i = 1; i < n.length; i++) gap = Math.min(gap, (Date.UTC(n[i].y, n[i].m - 1, n[i].d, n[i].h, n[i].mi) - Date.UTC(n[i-1].y, n[i-1].m - 1, n[i-1].d, n[i-1].h, n[i-1].mi)) / 60000);
    return gap;
  }

  // Live translation under a cron field: description, next runs, and a note when it runs often.
  function live(input, out, next, tz, often = " Runs more often than once an hour; every check fetches all of Radarr, Sonarr and TMDb.") {
    const run = () => {
      const p = cronParse(input.value);
      const typed = input.value.trim() !== "";
      input.classList.toggle("invalid", !!p.error && typed);
      out.classList.toggle("bad", !!p.error && typed);
      if (p.error) { out.textContent = p.error; next.textContent = ""; next.classList.remove("warn"); return; }
      out.textContent = cronDescribe(p);
      const n = cronNext(p, wallClock(tz), 3);
      const gap = cronOften(p, tz);
      next.textContent = (n.length ? `Next: ${n.map(fmtRun).join(", ")} (${tz}).` : "This does not happen in the next five years.")
        + (gap < 60 ? often : "");
      next.classList.toggle("warn", gap < 60);
    };
    input.addEventListener("input", run);
    run();
  }
  const describe = (expr) => { const p = cronParse(expr); return p.error ? expr : cronDescribe(p); };
  return { live, describe };
})();

const CRON_EXAMPLES = ["30 6 * * 1-5", "0 */6 * * *", "0 9 1,15 * *", "0 3 * * sat,sun", "*/15 * * * *", "@monthly"];
const FREQUENCIES = [["off", "Off"], ["daily", "Every day"], ["weekly", "Every week"], ["cron", "Custom (cron)"]];
// One cron field with live translation and Try buttons; `id` keeps two of them apart on one page.
function cronField(n, o = {}) {
  const { name = "ntfy.cron", id = "cron", ph = "0 9 * * 1", value = n.cron } = o;
  return `<label class="field wide" id="${id}-field"><span>Cron expression</span>
      <input class="cron-input" name="${name}" value="${esc(value)}" placeholder="${ph}" spellcheck="false" autocomplete="off" autocapitalize="off">
      <small>Minute, hour, day of month, month, day of week. Shortcuts: @hourly, @daily, @weekly, @monthly.</small>
      <small class="cron-text" id="${id}-text" aria-live="polite"></small>
      <small class="cron-next" id="${id}-next"></small>
      <span class="cron-examples"><small>Try:</small>${CRON_EXAMPLES.map((e) => `<button type="button" class="btn btn-sm" data-cron="${e}">${e}</button>`).join("")}</span>
    </label>`;
}
function wireCron(tz, o = {}) {
  const { name = "ntfy.cron", id = "cron", often } = o;
  const input = $(`[name='${name}']`);
  Cron.live(input, $(`#${id}-text`), $(`#${id}-next`), tz || "Etc/UTC", often);
  $$(`#${id}-field [data-cron]`).forEach((b) => b.addEventListener("click", () => {
    input.value = b.dataset.cron;
    input.dispatchEvent(new Event("input"));
    input.focus();
  }));
}
const BACKUP_FREQUENCIES = [["daily", "Every day"], ["weekly", "Every week"], ["cron", "Custom (cron)"]];
const FOLDER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
function fileSize(b) { // small files: B, KB, MB
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  return b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : bytes(b);
}
function whenParts(stamp) { // "2026-12-13 03:00" -> { day: "tomorrow", time: "03:00", rel: "in 16 h" }
  const [d, t = "00:00"] = stamp.split(" ");
  const now = new Date();
  const day = (off) => { const x = new Date(now); x.setDate(x.getDate() + off); return x.toLocaleDateString("sv-SE"); };
  const label = d === day(0) ? "today" : d === day(1) ? "tomorrow" : d === day(-1) ? "yesterday" : d;
  const ms = new Date(`${d}T${t.slice(0, 5)}:00`) - now;
  const h = Math.round(ms / 3600000);
  const rel = ms <= 0 ? "" : ms < 3600000 ? `in ${Math.max(1, Math.round(ms / 60000))}\u00a0min` : h < 48 ? `in ${h}\u00a0h` : "";
  return { day: label, time: t.slice(0, 5), rel };
}
function backupWhen(stamp) { // "tomorrow 03:00 (in 16 h)"
  if (!stamp) return "";
  const w = whenParts(stamp);
  return `${w.day} ${w.time}${w.rel ? ` (${w.rel})` : ""}`;
}
function backupFolder(st, inSettings) {
  const b = st.settings;
  const when = b.enabled && st.next ? `next backup ${backupWhen(st.next)}` : "automatic backups are off";
  const sub = inSettings
    ? `${esc(st.container_folder)}/auto inside the container · ${when}` + (st.last_result ? `<br>Last: ${esc(st.last_run)} — ${esc(st.last_result)}` : "")
    : (b.enabled ? `Automatic: ${esc(backupScheduleText(b).toLowerCase())}, keeps ${b.keep} · in <code>auto/</code>` : "Automatic backups are off. Turn them on in Settings.");
  return `<div class="bk-folder">${FOLDER_ICON}<span><code>${esc(inSettings ? st.auto_folder : st.folder)}</code><small>${sub}</small></span></div>`;
}
function backupScheduleText(b) {
  if (b.schedule === "cron") return Cron.describe(b.cron);
  if (b.schedule === "weekly") return `Every ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][b.weekday]} at ${b.time}`;
  return `Every day at ${b.time}`;
}
function scheduleText(n) {
  if (n.schedule === "off") return "Off";
  if (n.schedule === "cron") return Cron.describe(n.cron);
  return n.schedule === "daily" ? `Every day at ${n.time}` : `Every week at ${n.time}`;
}

// ── Setup wizard ─────────────────────────────────────────────────────────────
// Small, drawn previews of each theme for the setup wizard (no screenshots needed)
const THEME_PREVIEW = {
  missile: { bg: "#252a21", panel: "#2e3429", rail: "#191d16", ink: "#ece8d6", signal: "#f2c230", font: "Stencil", radius: "4px",
             tape: "repeating-linear-gradient(-45deg,#f2c230 0 5px,#121410 5px 10px)" },
  raketa:  { bg: "#232528", panel: "#2c2f33", rail: "#17181a", ink: "#ebe8e1", signal: "#d4c29a", font: "Russo One", radius: "1px",
             tape: "repeating-linear-gradient(90deg,#c8102e 0 9px,#ebe8e1 9px 18px)" },
  daodan:  { bg: "#211816", panel: "#2b201d", rail: "#170f0d", ink: "#f1e6cf", signal: "#ebc03a", font: "ZCOOL QingKe HuangYou", radius: "0",
             tape: "repeating-linear-gradient(115deg,#b51f17 0 18px,#ebc03a 18px 21px)" },
  sarukh:  { bg: "#151515", panel: "#1d1d1d", rail: "#0e0e0e", ink: "#efece4", signal: "#d6c38f", font: "El Messiri", radius: "6px 6px 1px 1px",
             tape: "url('/themes/sarukh-rule.svg') 0 0 / 28px 5px repeat-x" },
};
const themeCards = (current) => THEMES.map(([id, name, note]) => {
  const t = THEME_PREVIEW[id];
  const vars = `--p-bg:${t.bg};--p-panel:${t.panel};--p-rail:${t.rail};--p-ink:${t.ink};--p-signal:${t.signal};--p-font:'${t.font}';--p-radius:${t.radius};--p-tape:${t.tape};--p-star:url('/themes/${id}-star.svg')`;
  return `<label class="theme-card" style="${vars}">
      <input type="radio" name="ui.theme" value="${id}" ${id === current ? "checked" : ""}>
      <span class="tp" aria-hidden="true">
        <span class="tp-rail"><img src="/themes/${id}-icon.svg" alt=""><i class="on"></i><i></i><i></i><i></i></span>
        <span class="tp-main"><b>775<small>GB</small></b><i></i><i class="short"></i><em></em></span>
        <span class="tp-star"></span><span class="tp-tape"></span>
      </span>
      <span class="tp-name"><b>${esc(name)}</b><small>${esc(note)}</small></span>
    </label>`;
}).join("");

const STEPS = [
  { id: "theme", title: "Theme", optional: false },
  { id: "tmdb", title: "TMDb", optional: false },
  { id: "country", title: "Country & services", optional: false },
  { id: "arr", title: "Radarr & Sonarr", optional: false },
  { id: "media", title: "Media servers", optional: true },
  { id: "readd", title: "Re-add", optional: true },
  { id: "ntfy", title: "Notifications", optional: true },
  { id: "schedule", title: "Automatic check", optional: true },
  { id: "done", title: "Ready", optional: false },
];

const field = (name, label, value, opts = {}) => `<label class="field${opts.wide ? " wide" : ""}"><span>${label}</span>
  <input name="${name}" value="${esc(value ?? "")}" ${opts.type ? `type="${opts.type}"` : ""} placeholder="${esc(opts.ph || "")}"
    spellcheck="false" autocomplete="${opts.type === "password" ? "new-password" : "off"}" ${opts.mode ? `inputmode="${opts.mode}"` : ""}>
  ${opts.hint ? `<small>${opts.hint}</small>` : ""}</label>`;

const resultList = (results) => `<ul class="results">${results.map((x) => `<li><b>${esc(x.name)}</b>
  <span class="${x.ok === null ? "muted" : x.ok ? "ok" : "bad"}">${esc(x.detail)}</span></li>`).join("")}</ul>`;

async function viewSetup() {
  const w = (S.wizard ||= { step: 0 });
  const s = await api("/api/settings");
  S.region = s.region;
  const step = STEPS[w.step];
  const form = () => {
    const body = { readd: {}, ntfy: { events: {} } };
    for (const el of $$("#wz input, #wz select")) {
      if (!el.name || (el.type === "radio" && !el.checked)) continue;
      const v = el.type === "checkbox" ? el.checked : el.value;
      if (el.name.startsWith("ui.")) body.ui = { ...body.ui, [el.name.slice(3)]: v };
      else if (el.name.startsWith("readd.")) body.readd[el.name.slice(6)] = v;
      else if (el.name.startsWith("ntfy.events.")) body.ntfy.events[el.name.slice(12)] = v;
      else if (el.name.startsWith("ntfy.")) body.ntfy[el.name.slice(5)] = v;
      else body[el.name] = v;
    }
    if (!Object.keys(body.ntfy.events).length) delete body.ntfy.events;
    if (!Object.keys(body.ntfy).length) delete body.ntfy;
    if (!Object.keys(body.readd).length) delete body.readd;
    return body;
  };
  const save = () => api("/api/settings", { method: "PUT", body: form() });
  const go = async (delta, saveFirst = true) => {
    try {
      if (saveFirst) await save();
      w.step = Math.max(0, Math.min(STEPS.length - 1, w.step + delta));
      viewSetup();
    } catch (err) { toast(err.message, "bad"); }
  };
  const testConn = async (btn, names) => {
    btn.disabled = true;
    $("#wz-result").innerHTML = '<p class="muted">Testing…</p>';
    try {
      const { results } = await api("/api/settings/test", { method: "POST", body: form() });
      $("#wz-result").innerHTML = resultList(results.filter((x) => names.includes(x.name)));
    } catch (err) { $("#wz-result").innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
    btn.disabled = false;
  };

  let body = "", test = "";
  if (step.id === "theme") {
    body = `<p>Pick a look. It changes right away, and you can switch any time under Settings → Theme.</p>
      <div class="theme-cards" role="radiogroup" aria-label="Theme">${themeCards(document.documentElement.dataset.theme || s.ui?.theme)}</div>`;
  } else if (step.id === "tmdb") {
    body = `<p>Nukarr asks <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDb</a> where each of your titles streams.
      Create a free account and copy the <b>API Read Access Token</b> from
      <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">Settings → API</a>.</p>
      <div class="fieldset">${field("tmdb_key", "API Read Access Token", s.tmdb_key, { type: "password", wide: true, ph: "eyJhbGciOi…" })}</div>`;
    test = "Test TMDb";
  } else if (step.id === "country") {
    body = `<p>Pick the country whose streaming catalogue counts, then check the services you pay for.</p>
      <div class="fieldset"><label class="field"><span>Country</span><select name="region" id="wz-region"><option>${esc(s.region)}</option></select></label></div>
      <h3 class="sub-title">Your streaming services</h3>
      <label class="search" style="max-width:360px;margin-bottom:12px">${ICON.search}<input type="search" id="wz-q" placeholder="Search services" aria-label="Search services"></label>
      <div class="svc-grid" id="wz-svc"><p class="muted">Loading services…</p></div>`;
    test = "Sync services from TMDb";
  } else if (step.id === "arr") {
    body = `<p>Nukarr reads your library from Radarr and Sonarr and nukes titles through them. Fill in at least one.
      Inside a Docker network, addresses like <code>http://radarr:7878</code> work. The API key is under Settings → General.</p>
      <h3 class="sub-title">Radarr</h3><div class="fieldset">${field("radarr_url", "URL", s.radarr_url, { ph: "http://radarr:7878", mode: "url" })}${field("radarr_key", "API key", s.radarr_key, { type: "password" })}</div>
      <h3 class="sub-title">Sonarr</h3><div class="fieldset">${field("sonarr_url", "URL", s.sonarr_url, { ph: "http://sonarr:8989", mode: "url" })}${field("sonarr_key", "API key", s.sonarr_key, { type: "password" })}</div>`;
    test = "Test Radarr & Sonarr";
  } else if (step.id === "media") {
    body = `<p>Optional. With a media server Nukarr shows what you already watched and can start a library update after nuking.</p>
      <h3 class="sub-title">Jellyfin</h3><div class="fieldset">${field("jellyfin_url", "URL", s.jellyfin_url, { ph: "http://jellyfin:8096", mode: "url" })}${field("jellyfin_key", "API key", s.jellyfin_key, { type: "password", hint: "Dashboard → API keys" })}</div>
      <h3 class="sub-title">Plex</h3><div class="fieldset">${field("plex_url", "URL", s.plex_url, { ph: "http://plex:32400", mode: "url" })}${field("plex_token", "Token", s.plex_token, { type: "password", hint: "Your X-Plex-Token" })}</div>`;
    test = "Test media servers";
  } else if (step.id === "readd") {
    body = `<p>When you re-add a nuked title, Nukarr adds it to Radarr or Sonarr with these options. The lists come straight from your Radarr and Sonarr.</p>
      <div class="fieldset" id="wz-readd"><p class="muted">Loading from Radarr and Sonarr…</p></div>`;
    test = "Check these options";
  } else if (step.id === "ntfy") {
    const n = s.ntfy;
    body = `<p>Optional. Push notifications through <a href="https://ntfy.sh" target="_blank" rel="noopener noreferrer">ntfy</a>: new titles to nuke, titles to re-add, failed checks.
      Subscribe to the topic in the ntfy app. On ntfy.sh anyone who knows a topic can read it, so pick one that is hard to guess.</p>
      <div class="fieldset">${field("ntfy.url", "ntfy server", n.url, { ph: "https://ntfy.sh", mode: "url" })}${field("ntfy.topic", "Topic", n.topic, { ph: "nukarr-x7k2q9" })}
        ${field("ntfy_token", "Access token (optional)", s.ntfy_token, { type: "password", wide: true, hint: "For a protected topic: a token (tk_…) or username:password." })}</div>
      <h3 class="sub-title">Notify me about</h3><div class="checks">
        ${[["new_targets", "New targets"], ["readd", "Re-add candidates"], ["summary", "Blast radius summary"], ["errors", "Failed checks"], ["nuked", "Nukes"], ["logins", "Failed sign-ins"], ["backups", "Automatic backups"]]
          .map(([k, l]) => `<label class="check-row"><input type="checkbox" name="ntfy.events.${k}" ${n.events[k] ? "checked" : ""}><span><b>${l}</b></span></label>`).join("")}</div>`;
    test = "Send test notification";
  } else if (step.id === "schedule") {
    const n = s.ntfy;
    body = `<p>Optional. Nukarr can fetch your movies and series and rescan History on a schedule, then notify you. Times are in the server's time zone (<code>TZ</code>).</p>
      <div class="fieldset">
        <label class="field"><span>Frequency</span><select name="ntfy.schedule" id="wz-freq">
          ${FREQUENCIES.map(([v, l]) => `<option value="${v}" ${n.schedule === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <div class="field-pair" id="wz-dt">
          <label class="field" id="wz-wd"><span>Day</span><select name="ntfy.weekday">
            ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => `<option value="${i}" ${n.weekday === i ? "selected" : ""}>${d}</option>`).join("")}</select></label>
          <label class="field"><span>Time</span><input name="ntfy.time" type="time" value="${esc(n.time)}"></label>
        </div>
        ${cronField(n)}</div>`;
    test = "Run a check now";
  } else {
    const ok = (v) => (v ? '<span class="ok">✓</span>' : '<span class="muted">–</span>');
    body = `<p>Nukarr is armed. You can change all of this later in Settings and Services.</p>
      <ul class="results">
        <li><b>Theme</b><span>${esc((THEMES.find(([id]) => id === s.ui?.theme) || THEMES[0])[1])}</span></li>
        <li><b>TMDb</b>${ok(s.tmdb_key)}</li>
        <li><b>Country</b><span>${esc(s.region)}</span></li>
        <li><b>Radarr</b>${ok(s.radarr_url)}</li><li><b>Sonarr</b>${ok(s.sonarr_url)}</li>
        <li><b>Jellyfin</b>${ok(s.jellyfin_url)}</li><li><b>Plex</b>${ok(s.plex_url)}</li>
        <li><b>ntfy</b>${ok(s.ntfy.topic)}</li>
        <li><b>Auto check</b><span>${esc(scheduleText(s.ntfy))}</span></li>
      </ul>
      <p style="margin-top:18px">Start with a fetch: Nukarr reads your library and checks every title against your services.</p>`;
  }

  $("#view").innerHTML = `
    <header class="page-head"><div><h1 class="page-title">Setup</h1>
      <p class="page-sub">Step ${w.step + 1} of ${STEPS.length}. Nothing is final: every step can be changed later in Settings.</p></div></header>
    <ol class="stepper">${STEPS.map((x, i) => `<li class="${i < w.step ? "done" : i === w.step ? "on" : ""}">
      <button type="button" data-step="${i}" ${i > w.step ? "disabled" : ""}><span class="n">${i < w.step ? "✓" : i + 1}</span>${esc(x.title)}</button></li>`).join("")}</ol>
    <section class="panel panel-pad wizard" id="wz">
      <h2 class="section-title">${esc(step.title)}${step.optional ? ' <span class="tag">Optional</span>' : ""}</h2>
      ${body}
      <div id="wz-result"></div>
      <div class="wizard-actions">
        ${w.step > 0 ? '<button class="btn btn-quiet" id="wz-back">Back</button>' : "<span></span>"}
        <span class="spacer"></span>
        ${test ? `<button class="btn" id="wz-test">${esc(test)}</button>` : ""}
        ${step.optional ? '<button class="btn btn-quiet" id="wz-skip">Skip</button>' : ""}
        ${step.id === "done"
          ? '<button class="btn" id="wz-later">Go to overview</button><button class="btn btn-primary" id="wz-fetch">Fetch movies & series</button>'
          : '<button class="btn btn-primary" id="wz-next">Save & continue</button>'}
      </div>
    </section>`;

  $$(".stepper [data-step]").forEach((b) => b.addEventListener("click", () => { w.step = +b.dataset.step; viewSetup(); }));
  $("#wz-back")?.addEventListener("click", () => go(-1, false));
  $("#wz-skip")?.addEventListener("click", () => go(1, false));
  $("#wz-next")?.addEventListener("click", async () => {
    if (step.id === "tmdb" && !$("[name='tmdb_key']").value.trim()) return toast("Paste your TMDb token first.", "bad");
    if (step.id === "arr" && !$("[name='radarr_url']").value.trim() && !$("[name='sonarr_url']").value.trim())
      return toast("Fill in Radarr, Sonarr or both.", "bad");
    if (step.id === "country" && !$$("#wz-svc input:checked").length) return toast("Check at least one streaming service.", "bad");
    go(1);
  });
  const finish = async (fetchNow) => {
    try {
      await api("/api/settings", { method: "PUT", body: { setup_done: true } });
      S.wizard = null;
      if (fetchNow) {
        if (s.radarr_url) await api("/api/library/movies/fetch", { method: "POST" }).catch(() => {});
        if (s.sonarr_url) await api("/api/library/series/fetch", { method: "POST" }).catch(() => {});
        setTimeout(pollOnce, 50);
      }
      S.dash = null;
      location.hash = "#/overview";
    } catch (err) { toast(err.message, "bad"); }
  };
  $("#wz-later")?.addEventListener("click", () => finish(false));
  $("#wz-fetch")?.addEventListener("click", () => finish(true));

  // ── step specifics
  guardSecrets();
  if (step.id === "theme") $$("[name='ui.theme']").forEach((r) => r.addEventListener("change", () => applyTheme(r.value)));
  if (step.id === "tmdb") $("#wz-test").addEventListener("click", (e) => testConn(e.currentTarget, ["TMDb"]));
  if (step.id === "arr") $("#wz-test").addEventListener("click", (e) => testConn(e.currentTarget, ["Radarr", "Sonarr"]));
  if (step.id === "media") $("#wz-test").addEventListener("click", (e) => testConn(e.currentTarget, ["Jellyfin", "Plex"]));

  if (step.id === "country") {
    let providers = [];
    let q = "";
    const renderSvc = () => {
      const sel = providers.filter((p) => p.selected);
      const list = [...sel, ...providers.filter((p) => !p.selected)].filter((p) => !q || p.name.toLowerCase().includes(q));
      $("#wz-svc").innerHTML = list.map((p) => `<label class="svc"><input type="checkbox" data-name="${esc(p.name)}" ${p.selected ? "checked" : ""}>
        <span class="badge" style="background:${p.bg};color:${p.fg}">${esc(p.name)}</span></label>`).join("") || '<p class="muted">No services match.</p>';
    };
    const loadSvc = async () => {
      providers = (await api("/api/providers")).providers;
      renderSvc();
    };
    const sync = async (btn) => {
      if (btn) btn.disabled = true;
      $("#wz-svc").innerHTML = '<p class="muted">Syncing services from TMDb…</p>';
      try {
        const r = await api("/api/providers/check", { method: "POST" });
        S.colors = await api("/api/colors");
        $("#wz-result").innerHTML = `<ul class="results"><li><b>TMDb</b><span class="ok">${esc(r.message.split("\n")[0])}</span></li></ul>`;
      } catch (err) { $("#wz-result").innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
      await loadSvc();
      if (btn) btn.disabled = false;
    };
    api("/api/regions").then(({ regions }) => {
      $("#wz-region").innerHTML = regions.map((r) => `<option value="${r.code}" ${r.code === s.region ? "selected" : ""}>${esc(r.name)}</option>`).join("");
    }).catch(() => {});
    $("#wz-region").addEventListener("change", async (e) => {
      await api("/api/settings", { method: "PUT", body: { region: e.target.value } });
      S.region = e.target.value;
      sync();
    });
    $("#wz-q").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); renderSvc(); });
    $("#wz-svc").addEventListener("change", async (e) => {
      const box = e.target.closest("input[data-name]");
      if (!box) return;
      providers.find((x) => x.name === box.dataset.name).selected = box.checked;
      await api("/api/providers", { method: "PUT", body: { selected: providers.filter((p) => p.selected).map((p) => p.name) } });
    });
    $("#wz-test").addEventListener("click", (e) => sync(e.currentTarget));
    loadSvc().then(() => { if (providers.length < 5) sync(); }); // first run: fetch the country's services
  }

  if (step.id === "readd") {
    const load = async () => {
      const o = await api("/api/readd/options", { method: "POST", body: form() });
      $("#wz-readd").innerHTML = readdFields(o, s.readd);
      return o;
    };
    const check = async (btn) => {
      btn.disabled = true;
      try {
        const o = await api("/api/readd/options", { method: "POST", body: {} });
        const f = form().readd || {};
        const res = [];
        for (const [key, name, qp, root] of [["radarr", "Radarr", f.movie_quality_profile, f.movie_root], ["sonarr", "Sonarr", f.tv_quality_profile, f.tv_root]]) {
          const x = o[key];
          if (!x.configured) { res.push({ name, ok: null, detail: "Not configured" }); continue; }
          if (!x.ok) { res.push({ name, ok: false, detail: x.error }); continue; }
          const qOk = x.quality_profiles.includes(qp);
          const rOk = x.root_folders.includes(root);
          res.push({ name, ok: qOk && rOk, detail: `${qOk ? "Quality profile found" : `No profile “${qp}” — Nukarr then uses the first one`}; ${rOk ? "root folder found" : "root folder missing"}` });
        }
        $("#wz-result").innerHTML = resultList(res);
      } catch (err) { $("#wz-result").innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
      btn.disabled = false;
    };
    load().catch((err) => { $("#wz-readd").innerHTML = `<p class="bad">${esc(err.message)}</p>`; });
    $("#wz-test").addEventListener("click", (e) => check(e.currentTarget));
  }

  if (step.id === "ntfy") {
    $("#wz-test").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const r = await api("/api/ntfy/test", { method: "POST", body: form() });
        $("#wz-result").innerHTML = resultList([{ name: "ntfy", ok: true, detail: r.message + " Check your phone." }]);
      } catch (err) { $("#wz-result").innerHTML = resultList([{ name: "ntfy", ok: false, detail: err.message }]); }
      btn.disabled = false;
    });
  }

  if (step.id === "schedule") {
    const sync = () => {
      const v = $("#wz-freq").value;
      $("#wz-wd").hidden = v !== "weekly";
      $("#wz-dt").hidden = v === "cron";
      $("#cron-field").hidden = v !== "cron";
      $("[name='ntfy.time']").disabled = v === "off";
    };
    wireCron(s.schedule?.tz);
    sync();
    $("#wz-freq").addEventListener("change", sync);
    $("#wz-test").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await save();
        await api("/api/check/run", { method: "POST" });
        $("#wz-result").innerHTML = '<p class="muted">Check running: fetching movies and series, then rescanning History…</p>';
        const timer = setInterval(async () => {
          if (!$("#wz-result")) return clearInterval(timer);
          const st = await api("/api/check/status").catch(() => null);
          if (!st || st.running) return;
          clearInterval(timer);
          $("#wz-result").innerHTML = resultList([{ name: "Check", ok: !String(st.last_result).startsWith("Failed"), detail: st.last_result }]);
          btn.disabled = false;
        }, 2000);
      } catch (err) { $("#wz-result").innerHTML = resultList([{ name: "Check", ok: false, detail: err.message }]); btn.disabled = false; }
    });
  }
}

// A saved key only goes to the server it was saved for. When an address points somewhere else,
// the masked key is cleared so it has to be typed again (the server refuses it otherwise).
const SECRET_MASK = "••••••••";
const SECRET_FOR_URL = { radarr_url: "radarr_key", sonarr_url: "sonarr_key", jellyfin_url: "jellyfin_key", plex_url: "plex_token", "ntfy.url": "ntfy_token" };
function serverOf(url) {
  try { const u = new URL(url.includes("://") ? url : `http://${url}`); return `${u.hostname.toLowerCase()}:${u.port}`; }
  catch { return url; }
}
function guardSecrets() {
  for (const [urlName, keyName] of Object.entries(SECRET_FOR_URL)) {
    const url = $(`[name='${urlName}']`), key = $(`[name='${keyName}']`);
    if (!url || !key || key.value !== SECRET_MASK) continue;
    const saved = serverOf(url.value), hint = key.placeholder;
    url.addEventListener("input", () => {
      const moved = url.value.trim() !== "" && serverOf(url.value.trim()) !== saved;
      if (moved && key.value === SECRET_MASK) { key.value = ""; key.placeholder = "Type it again for this server"; }
      else if (!moved && key.value === "") { key.value = SECRET_MASK; key.placeholder = hint; }
    });
  }
}

// ── Settings ─────────────────────────────────────────────────────────────────
const SERVERS = [
  ["Radarr", "radarr_url", "radarr_key", "API key", "https://radarr.example.com"],
  ["Sonarr", "sonarr_url", "sonarr_key", "API key", "https://sonarr.example.com"],
  ["Jellyfin", "jellyfin_url", "jellyfin_key", "API key", "https://jellyfin.example.com"],
  ["Plex", "plex_url", "plex_token", "Token", "https://plex.example.com"],
];

const testRow = (name) => `<div class="test-row"><button class="btn btn-sm" type="button" data-test="${name}">Test ${name}</button>
  <p class="test-result" data-test-result="${name}" aria-live="polite"></p></div>`;

async function viewSettings() {
  const s = await api("/api/settings");
  const r = s.readd;
  const n = s.ntfy;
  const b = s.backups.settings;
  const EVENTS = [
    ["new_targets", "New targets", "Titles that just showed up on your streaming services, ready to nuke."],
    ["readd", "Re-add candidates", "Nuked titles that left your streaming services."],
    ["summary", "Blast radius summary", "Total space you can nuke, after every check. Skipped when there is nothing to nuke."],
    ["errors", "Failed checks", "Radarr, Sonarr or TMDb could not be reached."],
    ["nuked", "Nukes", "Every time you nuke titles, with the space freed."],
    ["logins", "Failed sign-ins", "Ten wrong passwords or setup codes within 10 minutes. At most once an hour."],
    ["backups", "Automatic backups", "Every automatic History backup. A failed backup is also sent with Failed checks."],
  ];
  $("#view").innerHTML = `
    <header class="page-head"><div><h1 class="page-title">Settings</h1>
      <p class="page-sub">Changes take effect when you save. Keys stay hidden; leave the dots to keep a key.</p></div></header>
    <form class="settings" id="form" autocomplete="off">
      ${SERVERS.map(([name, uk, kk, kl, ph]) => `
      ${name === "Plex" && !s.plex_url ? '<p class="add-server"><button type="button" class="btn btn-sm" id="add-plex">+ Add Plex</button> <span class="muted small">Only needed if you use Plex.</span></p>' : ""}
      <section class="panel panel-pad" ${name === "Plex" && !s.plex_url ? 'id="plex-sec" hidden' : ""}><h2 class="section-title">${name}</h2>
        <div class="fieldset">
          <label class="field"><span>URL</span><input name="${uk}" value="${esc(s[uk])}" placeholder="${ph}" inputmode="url" spellcheck="false"></label>
          <label class="field"><span>${kl}</span><input name="${kk}" type="password" value="${esc(s[kk])}" spellcheck="false" autocomplete="new-password"></label>
        </div>${testRow(name)}</section>`).join("")}
      <section class="panel panel-pad"><h2 class="section-title">TMDb</h2>
        <div class="fieldset"><label class="field wide"><span>Bearer token</span>
          <input name="tmdb_key" type="password" value="${esc(s.tmdb_key)}" spellcheck="false" autocomplete="new-password">
          <small>Free read access token from <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org/settings/api</a>.</small></label></div>${testRow("TMDb")}</section>
      <div class="save-row test-all-row"><button class="btn" type="button" id="test">Test all</button>
        <span class="muted small">Tests the servers above with what is in the form, saved or not.</span></div>
      <section class="panel panel-pad"><h2 class="section-title">Re-add</h2>
        <p class="muted small" style="margin:-4px 0 12px">Defaults when you re-add a title from History; you can still change them per title.</p>
        <div class="fieldset" id="readd-fields"><p class="muted wide">Loading from Radarr and Sonarr…</p></div></section>
      <section class="panel panel-pad"><h2 class="section-title">Notifications</h2>
        <p class="muted small" style="margin:-4px 0 12px">Push notifications through <a href="https://ntfy.sh" target="_blank" rel="noopener noreferrer">ntfy</a>. Subscribe to the topic in the ntfy app. On ntfy.sh anyone who knows a topic can read it, so pick one that is hard to guess.</p>
        <div class="fieldset">
          <label class="field"><span>ntfy server</span><input name="ntfy.url" value="${esc(n.url)}" placeholder="https://ntfy.sh" inputmode="url" spellcheck="false"></label>
          <label class="field"><span>Topic</span><input name="ntfy.topic" value="${esc(n.topic)}" placeholder="nukarr-x7k2q9" spellcheck="false"></label>
          <label class="field wide"><span>Access token (optional)</span><input name="ntfy_token" type="password" value="${esc(s.ntfy_token)}" spellcheck="false" autocomplete="new-password">
            <small>For a protected topic: a token (tk_…) or username:password.</small></label>
        </div>
        <h3 class="sub-title">Automatic check</h3>
        <p class="muted small" style="margin:0 0 12px">Fetches movies and series and rescans History on a schedule, then notifies you.</p>
        <div class="fieldset">
          <label class="field"><span>Frequency</span><select name="ntfy.schedule">
            ${FREQUENCIES.map(([v, l]) => `<option value="${v}" ${n.schedule === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <div class="field-pair" id="dt-pair">
          <label class="field" id="wd-field"><span>Day</span><select name="ntfy.weekday">
            ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => `<option value="${i}" ${n.weekday === i ? "selected" : ""}>${d}</option>`).join("")}</select></label>
          <label class="field"><span>Time</span><input name="ntfy.time" type="time" value="${esc(n.time)}"></label>
          </div>
          ${cronField(n)}
        </div>
        <p class="muted small" id="sched-status" style="margin:10px 0 0"></p>
        <h3 class="sub-title">Notify me about</h3>
        <div class="checks">
          ${EVENTS.map(([k, l, d]) => `<label class="check-row"><input type="checkbox" name="ntfy.events.${k}" ${n.events[k] ? "checked" : ""}>
            <span><b>${l}</b><small>${d}</small></span></label>`).join("")}
        </div>
        <div class="fieldset" style="margin-top:14px">
          <label class="field"><span>Priority</span><select name="ntfy.priority">
            ${[[2, "Low — no sound"], [3, "Default"], [4, "High"]].map(([v, l]) => `<option value="${v}" ${n.priority === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        </div>
        <div class="save-row" style="margin-top:16px">
          <button class="btn" type="button" id="ntfy-test">Send test notification</button>
          <button class="btn" type="button" id="run-check">${ICON.refresh} Run check now</button>
        </div>
      </section>
      <section class="panel panel-pad" id="backup-sec"><h2 class="section-title">Backups</h2>
        <p class="muted small" style="margin:-4px 0 12px">Saves a copy of History on a schedule. When the limit is reached, the oldest automatic backup is removed. Backups from Clear history and Back up now are never removed.</p>
        <label class="check-row"><input type="checkbox" name="backups.enabled" ${b.enabled ? "checked" : ""}>
          <span><b>Automatic backups</b><small>Restore or make one by hand under History → Backups.</small></span></label>
        <div class="fieldset" id="bk-fields" style="margin-top:8px">
          <label class="field"><span>Frequency</span><select name="backups.schedule">
            ${BACKUP_FREQUENCIES.map(([v, l]) => `<option value="${v}" ${b.schedule === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <div class="field-pair" id="bk-dt">
          <label class="field" id="bk-wd"><span>Day</span><select name="backups.weekday">
            ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => `<option value="${i}" ${b.weekday === i ? "selected" : ""}>${d}</option>`).join("")}</select></label>
          <label class="field"><span>Time</span><input name="backups.time" type="time" value="${esc(b.time)}"></label>
          </div>
          ${cronField(b, { name: "backups.cron", id: "bk-cron", ph: "0 3 * * *" })}
          <label class="field"><span>Keep</span><input name="backups.keep" type="number" min="1" max="365" step="1" inputmode="numeric" value="${esc(b.keep)}">
            <small>Most recent automatic backups, 1 to 365.</small></label>
        </div>
        <label class="check-row" style="margin-top:6px"><input type="checkbox" name="backups.skip_unchanged" ${b.skip_unchanged ? "checked" : ""}>
          <span><b>Skip when History hasn't changed</b><small>So identical copies never push out the older, useful ones.</small></span></label>
        ${backupFolder(s.backups, true)}
      </section>
      <div class="save-row">
        <button class="btn btn-primary" id="save">Save settings</button>
      </div>
    </form>
    <section class="settings" style="margin-top:28px">
      <section class="panel panel-pad"><h2 class="section-title">Setup wizard</h2>
        <p class="muted small" style="margin:-4px 0 12px">Walk through TMDb, country, servers, re-add options, notifications and the automatic check again. Your current settings are filled in.</p>
        <button class="btn" type="button" id="rerun-setup">Run setup wizard</button>
      </section>
      <section class="panel panel-pad"><h2 class="section-title">Theme</h2>
        <p class="muted small" style="margin:-4px 0 12px">Changes right away, on every device you use.</p>
        <div class="theme-cards" role="radiogroup" aria-label="Theme">${themeCards(s.ui?.theme || THEMES[0][0])}</div>
      </section>
      <section class="panel panel-pad"><h2 class="section-title">Account</h2>
        ${s.env_login ? `<p class="muted">Signed in as ${esc(s.username)}. The login is set in compose.yaml.</p>` : `
        <form id="pw-form" class="fieldset">
          <p class="muted wide" style="margin:0">Signed in as ${esc(s.username)}.</p>
          <label class="field"><span>Current password</span><input name="current" type="password" autocomplete="current-password" required></label>
          <label class="field"><span>New password</span><input name="new" type="password" autocomplete="new-password" minlength="8" required></label>
          <div class="wide"><button class="btn">Change password</button></div>
        </form>`}
        <p class="muted small" style="margin:16px 0 0">Nukarr ${esc(s.version)}</p>
      </section>
    </section>`;

  const collect = () => {
    const body = { readd: {}, ntfy: { events: {} } };
    for (const el of $$("#form input, #form select")) {
      if (!el.name || (el.type === "radio" && !el.checked)) continue;
      const v = el.type === "checkbox" ? el.checked : el.value;
      if (el.name.startsWith("ui.")) body.ui = { ...body.ui, [el.name.slice(3)]: v };
      else if (el.name.startsWith("readd.")) body.readd[el.name.slice(6)] = v;
      else if (el.name.startsWith("ntfy.events.")) body.ntfy.events[el.name.slice(12)] = v;
      else if (el.name.startsWith("ntfy.")) body.ntfy[el.name.slice(5)] = v;
      else if (el.name.startsWith("backups.")) body.backups = { ...body.backups, [el.name.slice(8)]: v };
      else body[el.name] = v;
    }
    return body;
  };
  let lastStatus = s.schedule;
  guardSecrets();
  $("#rerun-setup").addEventListener("click", () => { S.wizard = { step: 0 }; location.hash = "#/setup"; });
  S.appearance = { ...s.ui };
  $$(".settings [name='ui.theme']").forEach((r) => r.addEventListener("change", async (e) => {
    const ui = { ...S.appearance, theme: e.currentTarget.value };
    applyUI(ui);
    S.appearance = ui;
    try { await api("/api/settings", { method: "PUT", body: { ui: { theme: ui.theme } } }); }
    catch (err) { toast(err.message, "bad"); }
  }));
  $("#add-plex")?.addEventListener("click", (e) => {
    e.currentTarget.parentElement.remove();
    $("#plex-sec").hidden = false;
    $("[name='plex_url']").focus();
  });
  const schedText = (st) => {
    lastStatus = st;
    const parts = [];
    if (st.running) parts.push("A check is running now.");
    else if (st.next_check && $("[name='ntfy.schedule']").value !== "off") parts.push(`Next check: ${st.next_check}.`);
    if (st.last_check) parts.push(`Last check: ${st.last_check} — ${st.last_result}.`);
    $("#sched-status").textContent = parts.join(" ");
  };
  const syncSchedule = () => {
    const v = $("[name='ntfy.schedule']").value;
    $("#wd-field").hidden = v !== "weekly";
    $("#dt-pair").hidden = v === "cron";
    $("#cron-field").hidden = v !== "cron";
    $("[name='ntfy.time']").disabled = v === "off";
    schedText(lastStatus);
  };
  wireCron(s.schedule.tz);
  syncSchedule();
  wireCron(s.backups.tz, { name: "backups.cron", id: "bk-cron", often: " Runs more often than once an hour; with Keep at " +
    "its limit, older backups go fast." });
  const syncBackups = () => {
    const on = $("[name='backups.enabled']").checked;
    const v = $("[name='backups.schedule']").value;
    $("#bk-wd").hidden = v !== "weekly";
    $("#bk-dt").hidden = v === "cron";
    $("#bk-cron-field").hidden = v !== "cron";
    $$("#bk-fields input, #bk-fields select, #bk-fields button, [name='backups.skip_unchanged']").forEach((el) => { el.disabled = !on; });
    $("#bk-fields").classList.toggle("is-off", !on);
  };
  syncBackups();
  $("[name='backups.enabled']").addEventListener("change", syncBackups);
  $("[name='backups.schedule']").addEventListener("change", syncBackups);
  $("[name='ntfy.schedule']").addEventListener("change", syncSchedule);
  $("#ntfy-test").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try { toast((await api("/api/ntfy/test", { method: "POST", body: collect() })).message, "good"); }
    catch (err) { toast(err.message, "bad"); }
    btn.disabled = false;
  });
  $("#run-check").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api("/api/settings", { method: "PUT", body: collect() });
      await api("/api/check/run", { method: "POST" });
      toast("Check started. Fetching movies and series, then rescanning History.", "good");
      pollOnce();
      const timer = setInterval(async () => {
        if (!$("#sched-status")) return clearInterval(timer);
        const st = await api("/api/check/status").catch(() => null);
        if (!st) return;
        schedText(st);
        if (!st.running) { clearInterval(timer); btn.disabled = false; S.dash = null; S.lib = { movies: null, series: null }; S.history = null; }
      }, 2000);
    } catch (err) { toast(err.message, "bad"); btn.disabled = false; }
  });
  api("/api/readd/options", { method: "POST", body: {} })
    .then((o) => { $("#readd-fields").innerHTML = readdFields(o, r); })
    .catch((err) => { $("#readd-fields").innerHTML = `<p class="bad wide">${esc(err.message)}</p>`; });
  $("#form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/settings", { method: "PUT", body: collect() });
      toast("Settings saved.", "good");
      S.dash = null;
    } catch (err) { toast(err.message, "bad"); }
  });
  // Test buttons: one per service, and "Test all". Results show under each service.
  const showTest = (x) => {
    const el = $(`[data-test-result="${x.name}"]`);
    if (!el) return;
    el.className = `test-result ${x.ok === null ? "muted" : x.warn ? "warn" : x.ok ? "ok" : "bad"}`;
    el.textContent = x.ok === true && !x.warn ? `✓ ${x.detail}` : x.ok === false ? `✗ ${x.detail}` : x.detail;
  };
  const runTests = async (names, btn) => {
    btn.disabled = true;
    for (const n of names) {
      const el = $(`[data-test-result="${n}"]`);
      if (el) { el.className = "test-result muted"; el.textContent = "Testing…"; }
    }
    try {
      const { results } = await api(`/api/settings/test?only=${encodeURIComponent(names.join(","))}`, { method: "POST", body: collect() });
      results.forEach(showTest);
      // Radarr or Sonarr answered: refresh the re-add lists with what is in the form
      if (results.some((x) => ["Radarr", "Sonarr"].includes(x.name) && x.ok !== false && x.ok !== null))
        api("/api/readd/options", { method: "POST", body: collect() }).then((o) => { $("#readd-fields").innerHTML = readdFields(o, collectReadd()); }).catch(() => {});
    } catch (err) {
      for (const n of names) showTest({ name: n, ok: false, detail: err.message });
    }
    btn.disabled = false;
  };
  const collectReadd = () => ({ ...r, ...(collect().readd || {}) });
  $$("[data-test]").forEach((b) => b.addEventListener("click", () => runTests([b.dataset.test], b)));
  $("#test").addEventListener("click", (e) => runTests(
    ["Radarr", "Sonarr", "Jellyfin", "TMDb", ...($("[name='plex_url']").value.trim() ? ["Plex"] : [])], e.currentTarget));
  $("#pw-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api("/api/auth/password", { method: "POST", body: { current: f.get("current"), new: f.get("new") } });
      e.target.reset();
      toast("Password changed.", "good");
    } catch (err) { toast(err.message, "bad"); }
  });
}

// ── Dialog & file picking ────────────────────────────────────────────────────
function openDialog(html, setup) {
  const dlg = $("#dialog");
  dlg.innerHTML = `<div class="dialog-body">${html}</div>`;
  $$("[data-close]", dlg).forEach((b) => b.addEventListener("click", closeDialog));
  setup?.(dlg);
  dlg.showModal();
}
function closeDialog() { const d = $("#dialog"); if (d.open) d.close(); }

function pickJSON(onData) {
  const input = $("#file-input");
  input.value = "";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try { await onData(JSON.parse(await file.text())); }
    catch (e) { toast(e instanceof SyntaxError ? "This file is not valid JSON." : e.message, "bad"); }
  };
  input.click();
}

// ── Poster peek ──────────────────────────────────────────────────────────────
(() => {
  const peek = $("#peek"), img = $("img", peek);
  let timer = 0, cell = null;
  const place = (e) => {
    const w = 160, h = 240, pad = 18;
    let x = e.clientX + pad, y = e.clientY - h / 2;
    if (x + w > innerWidth - 8) x = e.clientX - w - pad;
    y = Math.max(8, Math.min(y, innerHeight - h - 8));
    peek.style.left = `${x}px`;
    peek.style.top = `${y}px`;
  };
  const hide = () => { clearTimeout(timer); cell = null; peek.classList.remove("on"); };
  if (!matchMedia("(hover: hover)").matches) return;
  document.addEventListener("mouseover", (e) => {
    const c = e.target.closest("[data-poster]");
    if (c === cell) return;
    hide();
    if (!c) return;
    cell = c;
    place(e);
    timer = setTimeout(() => {
      img.onload = () => { if (cell === c) peek.classList.add("on"); };
      img.onerror = hide;
      img.src = c.dataset.poster;
      if (img.complete && img.naturalWidth) peek.classList.add("on");
    }, 220);
  });
  document.addEventListener("mousemove", (e) => { if (cell) place(e); });
  document.addEventListener("scroll", hide, true);
})();

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-poster-open]");
  if (!b) return;
  e.stopPropagation();
  openDialog(`<img class="poster-full" src="${esc(b.dataset.posterOpen)}" alt="">
    <div class="dialog-actions"><button class="btn" data-close>Close</button></div>`);
});

boot();
