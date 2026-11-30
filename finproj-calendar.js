const today = new Date();
const TODAY_ISO = isoFromDate(today);
const LATEST_SEASON = seasonForDate(today);

const cal = {
  teams: [],
  team: null,
  teamId: null,
  season: LATEST_SEASON,
  month: today.getMonth(),
  games: [],
  location: "all",
  result: "all",
  loadToken: 0,
  els: {
    status: document.getElementById("cal-status"),
    banner: document.getElementById("team-banner"),
    bannerLogo: document.getElementById("banner-logo"),
    bannerName: document.getElementById("banner-name"),
    bannerMeta: document.getElementById("banner-meta"),
    crumbTeam: document.getElementById("crumb-team"),
    teamSelect: document.getElementById("team-select"),
    seasonSelect: document.getElementById("season-select"),
    monthSelect: document.getElementById("month-select"),
    prev: document.getElementById("prev-month"),
    next: document.getElementById("next-month"),
    thisMonth: document.getElementById("this-month"),
    monthTitle: document.getElementById("month-title"),
    summary: document.getElementById("summary"),
    calendar: document.getElementById("calendar")
  }
};

function currentMonthPeriod() {
  return {
    season: LATEST_SEASON,
    month: SEASON_MONTHS.includes(today.getMonth()) ? today.getMonth() : 9
  };
}

async function showCalendarPage(params) {
  const els = cal.els;

  const seasonParam = params.get("season");
  const monthParam = params.get("month");
  const s = Number(seasonParam);
  const m = Number(monthParam);
  if (seasonParam !== null && monthParam !== null &&
      Number.isInteger(s) && s >= FIRST_SEASON && s <= LATEST_SEASON && SEASON_MONTHS.includes(m)) {
    cal.season = s;
    cal.month = m;
  } else {
    Object.assign(cal, currentMonthPeriod());
  }

  if (!cal.teams.length) {
    buildSeasonOptions();
    els.status.innerHTML = "";
    renderLoading(els.calendar, "Loading team...");
    try {
      cal.teams = await getTeams();
    } catch (error) {
      els.calendar.innerHTML = "";
      renderError(els.status, error, () => showCalendarPage(params));
      return;
    }
    els.teamSelect.innerHTML = cal.teams
      .map(t => `<option value="${t.id}">${escapeHtml(t.full_name)}</option>`).join("");
  }

  let teamId = Number(params.get("team"));
  if (!cal.teams.some(t => t.id === teamId)) {
    const last = loadPref("lastTeam");
    teamId = last && cal.teams.some(t => t.id === last.id) ? last.id : cal.teams[0].id;
  }
  selectTeam(teamId);
  loadMonth();
}

function buildSeasonOptions() {
  let html = "";
  for (let s = LATEST_SEASON; s >= FIRST_SEASON; s--) html += `<option value="${s}">${seasonLabel(s)}</option>`;
  cal.els.seasonSelect.innerHTML = html;
}

function buildMonthOptions() {
  cal.els.monthSelect.innerHTML = SEASON_MONTHS
    .map(m => `<option value="${m}">${MONTH_NAMES[m]} ${calendarYear(cal.season, m)}</option>`)
    .join("");
}

function selectTeam(id) {
  const els = cal.els;
  cal.teamId = id;
  cal.team = cal.teams.find(t => t.id === id);
  savePref("lastTeam", { id: cal.team.id, name: cal.team.name });

  els.banner.style.setProperty("--team-color", teamColor(cal.team));
  els.bannerLogo.innerHTML = teamLogo(cal.team, "lg");
  els.bannerName.textContent = cal.team.full_name;
  els.bannerMeta.textContent = `${cal.team.conference}ern Conference · ${cal.team.division} Division`;
  els.crumbTeam.textContent = cal.team.full_name;
  document.title = `NBA Season Calendar | ${cal.team.full_name}`;
}

function syncControls() {
  const els = cal.els;
  els.teamSelect.value = cal.teamId;
  els.seasonSelect.value = cal.season;
  buildMonthOptions();
  els.monthSelect.value = cal.month;

  const idx = SEASON_MONTHS.indexOf(cal.month);
  els.prev.disabled = cal.season === FIRST_SEASON && idx === 0;
  els.next.disabled = cal.season === LATEST_SEASON && idx === SEASON_MONTHS.length - 1;
  history.replaceState(null, "", calendarHref(cal.teamId, cal.season, cal.month));
}

function setControlsBusy(busy) {
  const els = cal.els;
  [els.teamSelect, els.seasonSelect, els.monthSelect, els.thisMonth].forEach(el => { el.disabled = busy; });
  if (busy) { els.prev.disabled = true; els.next.disabled = true; }
}

async function loadMonth() {
  const els = cal.els;
  const token = ++cal.loadToken;
  syncControls();

  const year = calendarYear(cal.season, cal.month);
  const daysInMonth = new Date(year, cal.month + 1, 0).getDate();
  const start = isoDate(year, cal.month, 1);
  const end = isoDate(year, cal.month, daysInMonth);

  els.monthTitle.textContent = `${MONTH_NAMES[cal.month]} ${year}`;
  els.status.innerHTML = "";
  els.summary.innerHTML = "";
  renderLoading(els.calendar, "Loading games...");
  setControlsBusy(true);


  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 2);
  const monthIsOver = end < isoFromDate(cutoff);

  try {
    const json = await apiGet("/games", {
      team_ids: [cal.teamId],
      start_date: start,
      end_date: end,
      per_page: 100
    }, monthIsOver ? 30 * DAY : 5);

    if (token !== cal.loadToken) return;

    cal.games = json.data.sort((a, b) =>
      a.date.localeCompare(b.date) || String(a.datetime).localeCompare(String(b.datetime)));
    cal.games.forEach(rememberGame);

    renderCalendarPage(year, daysInMonth);
  } catch (error) {
    if (token !== cal.loadToken) return;
    els.calendar.innerHTML = "";
    renderError(els.status, error, loadMonth);
  } finally {
    if (token === cal.loadToken) {
      setControlsBusy(false);
      syncControls();
    }
  }
}

function shiftMonth(delta) {
  let idx = SEASON_MONTHS.indexOf(cal.month) + delta;
  if (idx < 0) { cal.season--; idx = SEASON_MONTHS.length - 1; }
  else if (idx >= SEASON_MONTHS.length) { cal.season++; idx = 0; }
  cal.month = SEASON_MONTHS[idx];
  loadMonth();
}

function matchesFilters(game) {
  const v = teamView(game, cal.teamId);
  if (cal.location === "home" && !v.home) return false;
  if (cal.location === "away" && v.home) return false;
  if (cal.result === "win") return v.result === "W";
  if (cal.result === "loss") return v.result === "L";
  if (cal.result === "upcoming") return v.state !== "final";
  return true;
}

function renderCalendarPage(year, daysInMonth) {
  renderSummary();
  if (cal.games.length === 0) {
    cal.els.calendar.innerHTML = `
      <div class="alert alert-info d-flex gap-3 align-items-start">
        <i class="bi bi-calendar-x fs-4"></i>
        <div><strong>No games in ${MONTH_NAMES[cal.month]} ${year}.</strong>
        <div>The ${escapeHtml(cal.team.name)} have no games this month (it may be the off-season or the playoffs). Try another month.</div></div>
      </div>`;
    return;
  }
  renderCalendarGrid(year, daysInMonth);
}

function renderSummary() {
  const finals = cal.games.map(g => teamView(g, cal.teamId)).filter(v => v.state === "final");
  const record = list => `${list.filter(v => v.result === "W").length}-${list.filter(v => v.result === "L").length}`;

  const stats = [
    { label: "Record", value: finals.length ? record(finals) : "-", icon: "bi-trophy" },
    { label: "Home", value: record(finals.filter(v => v.home)), icon: "bi-house-door" },
    { label: "Away", value: record(finals.filter(v => !v.home)), icon: "bi-airplane" }
  ];

  cal.els.summary.innerHTML = stats.map(s => `
    <div class="col">
      <div class="card stat-card border-0 shadow-sm h-100">
        <div class="card-body py-3">
          <div class="stat-label"><i class="bi ${s.icon} me-1"></i>${s.label}</div>
          <div class="stat-value">${s.value}</div>
        </div>
      </div>
    </div>`).join("");
}

function describe(game) {
  const v = teamView(game, cal.teamId);
  const matchup = `${v.home ? "vs" : "@"} ${v.opponent.abbreviation}`;
  let detail, cls, spoken;

  switch (v.state) {
    case "final":
      cls = v.result === "W" ? "win" : "loss";
      detail = `<strong>${v.result}</strong> ${v.us}-${v.them}`;
      spoken = `${v.result === "W" ? "won" : "lost"} ${v.us} to ${v.them}`;
      break;
    case "live":
      cls = "live";
      detail = `<span class="badge text-bg-warning">LIVE</span> ${v.us}-${v.them} · ${escapeHtml(liveLabel(game))}`;
      spoken = `in progress, ${v.us} to ${v.them}`;
      break;
    case "postponed":
      cls = "postponed";
      detail = "Postponed";
      spoken = "postponed";
      break;
    default:
      cls = "";
      detail = `<i class="bi bi-clock me-1"></i>${formatTipoff(game.datetime)}`;
      spoken = `tips off at ${formatTipoff(game.datetime)}`;
  }

  return {
    v, matchup, detail, cls,
    label: `${formatShortDate(game.date)}: ${v.home ? "vs" : "at"} ${v.opponent.full_name}, ${spoken}`
  };
}

function gameBadges(game) {
  let html = "";
  if (game.postseason) html += `<span class="badge text-bg-dark ms-1">Playoffs</span>`;
  if (game.ist_stage) html += `<span class="badge text-bg-info ms-1">Cup</span>`;
  return html;
}

function renderCalendarGrid(year, daysInMonth) {
  const byDate = {};
  cal.games.forEach(g => { (byDate[g.date] ||= []).push(g); });

  const firstWeekday = new Date(year, cal.month, 1).getDay();
  let cells = DAY_NAMES.map(d => `<div class="cal-head">${d}</div>`).join("");

  for (let i = 0; i < firstWeekday; i++) cells += `<div class="cal-cell empty"></div>`;

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = isoDate(year, cal.month, day);
    const chips = (byDate[iso] || []).map(game => {
      const d = describe(game);
      const dim = matchesFilters(game) ? "" : " dimmed";
      return `
        <a class="game-chip ${d.cls}${dim}" href="${gameHref(game.id, cal.teamId)}" title="${escapeHtml(d.label)}">
          <div class="fw-semibold"><span class="opp-dot me-1" style="--team-color:${teamColor(d.v.opponent)}"></span>${escapeHtml(d.matchup)}${gameBadges(game)}</div>
          <div>${d.detail}</div>
        </a>`;
    }).join("");

    cells += `<div class="cal-cell${iso === TODAY_ISO ? " today" : ""}"><span class="cal-day">${day}</span>${chips}</div>`;
  }

  const trailing = (7 - ((firstWeekday + daysInMonth) % 7)) % 7;
  for (let i = 0; i < trailing; i++) cells += `<div class="cal-cell empty"></div>`;

  cal.els.calendar.innerHTML = `<div class="cal-grid shadow-sm">${cells}</div>`;
}

function rerenderCalendar() {
  if (!cal.team || cal.games.length === 0) return;
  const year = calendarYear(cal.season, cal.month);
  renderCalendarPage(year, new Date(year, cal.month + 1, 0).getDate());
}

cal.els.teamSelect.addEventListener("change", () => {
  selectTeam(Number(cal.els.teamSelect.value));
  loadMonth();
});
cal.els.seasonSelect.addEventListener("change", () => {
  cal.season = Number(cal.els.seasonSelect.value);
  loadMonth();
});
cal.els.monthSelect.addEventListener("change", () => {
  cal.month = Number(cal.els.monthSelect.value);
  loadMonth();
});
cal.els.prev.addEventListener("click", () => shiftMonth(-1));
cal.els.next.addEventListener("click", () => shiftMonth(1));
cal.els.thisMonth.addEventListener("click", () => {
  Object.assign(cal, currentMonthPeriod());
  loadMonth();
});
document.querySelectorAll('input[name="location"]').forEach(radio =>
  radio.addEventListener("change", () => { cal.location = radio.value; rerenderCalendar(); }));
document.querySelectorAll('input[name="result"]').forEach(radio =>
  radio.addEventListener("change", () => { cal.result = radio.value; rerenderCalendar(); }));
