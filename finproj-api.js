const API_KEY = "eee82c97-f952-405d-94b3-a50a8e5cca33";
const API_BASE = "https://api.balldontlie.io/v1";
const DAY = 1440;
const CACHE_PREFIX = "nbacal:";

function buildUrl(path, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach(v => search.append(`${key}[]`, v));
    else search.append(key, value);
  }
  const query = search.toString();
  return API_BASE + path + (query ? "?" + query : "");
}

function cacheGet(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (Date.now() > entry.expires) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function cacheSet(key, data, minutes) {
  const entry = JSON.stringify({ expires: Date.now() + minutes * 60000, data });
  try {
    localStorage.setItem(CACHE_PREFIX + key, entry);
  } catch {
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith(CACHE_PREFIX + "http"))
        .forEach(k => localStorage.removeItem(k));
      localStorage.setItem(CACHE_PREFIX + key, entry);
    } catch {}
  }
}

function savePref(name, value) {
  try { localStorage.setItem(CACHE_PREFIX + "pref:" + name, JSON.stringify(value)); } catch { }
}
function loadPref(name) {
  try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + "pref:" + name)); } catch { return null; }
}

function errorMessage(status) {
  if (status === 429) return "Rate limit reached - wait about a minute and press Retry";
  return `The request failed (HTTP ${status}).`;
}

async function apiGet(path, params = {}, cacheMinutes = 0) {
  const url = buildUrl(path, params);

  if (cacheMinutes) {
    const cached = cacheGet(url);
    if (cached) return cached;
  }

  let response;
  try {
    response = await fetch(url, { headers: { Authorization: API_KEY } });
  } catch {
    throw new Error("Could not reach the balldontlie API. Check your internet connection and try again.");
  }
  if (!response.ok) throw new Error(errorMessage(response.status));

  const json = await response.json();
  if (cacheMinutes > 0) cacheSet(url, json, cacheMinutes);
  return json;
}

async function getTeams() {
  const json = await apiGet("/teams", {}, 7 * DAY);
  return json.data
    .filter(t => t.conference && t.conference.trim() !== "")
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
}

async function getGame(id) {
  const saved = cacheGet("game:" + id);
  if (saved) return saved;
  const json = await apiGet(`/games/${id}`);
  rememberGame(json.data);
  return json.data;
}

function rememberGame(game) {
  cacheSet("game:" + game.id, game, gameState(game) === "final" ? 30 * DAY : 2);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

function renderLoading(container, text = "Loading...") {
  container.innerHTML = `
    <div class="d-flex align-items-center justify-content-center gap-2 py-5 text-body-secondary">
      <div class="spinner-border spinner-border-sm"></div>
      <span>${text}</span>
    </div>`;
}

function renderError(container, error, onRetry) {
  container.innerHTML = `
    <div class="alert alert-danger d-flex align-items-start gap-3">
      <i class="bi bi-exclamation-triangle-fill fs-4"></i>
      <div class="flex-grow-1">
        <strong>Something went wrong.</strong>
        <div>${escapeHtml(error.message)}</div>
      </div>
      <button type="button" class="btn btn-sm btn-outline-dark text-nowrap">Retry</button>
    </div>`;

  container.querySelector("button").addEventListener("click", () => {
    container.innerHTML = "";
    onRetry();
  });
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SEASON_MONTHS = [9, 10, 11, 0, 1, 2, 3, 4, 5]; // October -> June
const FIRST_SEASON = 2000;

const pad = n => String(n).padStart(2, "0");
const isoDate = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const isoFromDate = d => isoDate(d.getFullYear(), d.getMonth(), d.getDate());

function seasonForDate(date) {
  return date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
}

function seasonLabel(season) {
  return `${season}-${pad((season + 1) % 100)}`;
}

function calendarYear(season, month) {
  return month >= 9 ? season : season + 1;
}

function formatLongDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function formatShortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatTipoff(datetime) {
  if (!datetime) return "Time TBD";
  return new Date(datetime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function gameState(game) {
  if (game.postponed) return "postponed";
  if (game.status === "Final" || game.status_state === "final") return "final";
  if (game.status_state === "scheduled" || !game.period) return "scheduled";
  return "live";
}

function periodName(period) {
  return period <= 4 ? `Q${period}` : `OT${period - 4}`;
}

function liveLabel(game) {
  const clock = game.time && game.time !== "Final" ? ` ${game.time}` : "";
  return `${periodName(game.period)}${clock}`;
}

function teamView(game, teamId) {
  const home = game.home_team.id === teamId;
  const us = home ? game.home_team_score : game.visitor_team_score;
  const them = home ? game.visitor_team_score : game.home_team_score;
  const state = gameState(game);
  return {
    home, us, them,
    opponent: home ? game.visitor_team : game.home_team,
    state,
    result: state === "final" ? (us > them ? "W" : "L") : null
  };
}

const calendarHref = (teamId, season, month) =>
  `#/calendar?team=${teamId}` + (season !== undefined ? `&season=${season}&month=${month}` : "");
const gameHref = (gameId, teamId) => `#/game?id=${gameId}` + (teamId ? `&team=${teamId}` : "");
