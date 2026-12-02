const gamePage = {
  game: null,
  fromTeamId: null,
  loadToken: 0,
  els: {
    status: document.getElementById("game-status"),
    detail: document.getElementById("game-detail"),
    breadcrumb: document.getElementById("game-breadcrumb")
  }
};

async function showGamePage(params) {
  const els = gamePage.els;
  const gameId = Number(params.get("id"));
  const token = ++gamePage.loadToken;

  Object.assign(gamePage, {
    game: null, fromTeamId: Number(params.get("team")) || null
  });
  els.status.innerHTML = "";
  els.breadcrumb.innerHTML = `<li class="breadcrumb-item"><a href="#/teams">Teams</a></li><li class="breadcrumb-item active">Game</li>`;
  document.title = "NBA Season Calendar | Game";

  if (!gameId) {
    els.detail.innerHTML = `<div class="alert alert-warning">No game selected. <a href="#/teams" class="alert-link">Pick a team</a> and click a game on its calendar.</div>`;
    return;
  }

  renderLoading(els.detail, "Loading game...");
  try {
    const game = await getGame(gameId);
    if (token !== gamePage.loadToken) return;
    gamePage.game = game;
    renderGame(game);
  } catch (error) {
    if (token !== gamePage.loadToken) return;
    els.detail.innerHTML = "";
    renderError(els.status, error, () => showGamePage(params));
  }
}

function calendarHrefForGame(team, game) {
  const [y, m] = game.date.split("-").map(Number);
  const month = m - 1;
  if (!SEASON_MONTHS.includes(month)) return calendarHref(team.id);
  return calendarHref(team.id, month >= 6 ? y : y - 1, month);
}

function statusText(game) {
  const state = gameState(game);
  if (state === "final") return game.period > 4 ? `Final / ${game.period === 5 ? "OT" : (game.period - 4) + "OT"}` : "Final";
  if (state === "live") return `Live · ${liveLabel(game)}`;
  if (state === "postponed") return "Postponed";
  return `Tip-off ${formatTipoff(game.datetime)}`;
}

function teamSide(team, score, isWinner, label, game, showScore) {
  return `
    <div class="col-5 text-center">
      <a href="${calendarHrefForGame(team, game)}" class="text-decoration-none text-body d-inline-flex flex-column align-items-center gap-2">
        ${teamLogo(team, "lg")}
        <span class="fw-bold">${escapeHtml(team.full_name)}</span>
      </a>
      <div class="small text-body-secondary">${label}</div>
      ${showScore ? `<div class="score-big mt-2 ${isWinner ? "" : "score-loser"}">${score}</div>` : ""}
    </div>`;
}

function renderGame(game) {
  const homeTeam = game.home_team;
  const awayTeam = game.visitor_team;
  const state = gameState(game);
  const showScore = state === "final" || state === "live";
  const homeAhead = game.home_team_score > game.visitor_team_score;

  const crumbTeam = gamePage.fromTeamId === awayTeam.id ? awayTeam : homeTeam;
  gamePage.els.breadcrumb.innerHTML = `
    <li class="breadcrumb-item"><a href="#/teams">Teams</a></li>
    <li class="breadcrumb-item"><a href="${calendarHrefForGame(crumbTeam, game)}">${escapeHtml(crumbTeam.full_name)}</a></li>
    <li class="breadcrumb-item active">${escapeHtml(awayTeam.abbreviation)} @ ${escapeHtml(homeTeam.abbreviation)}</li>`;
  document.title = `${awayTeam.abbreviation} @ ${homeTeam.abbreviation} | NBA Season Calendar`;

  const tags = [];
  if (game.postseason) tags.push(`<span class="badge text-bg-dark">Playoffs</span>`);
  if (game.ist_stage) tags.push(`<span class="badge text-bg-info">NBA Cup · ${escapeHtml(game.ist_stage)}</span>`);
  tags.push(`<span class="badge text-bg-light border">${seasonLabel(game.season)} season</span>`);

  const statusClass = { final: "text-bg-secondary", live: "text-bg-warning", postponed: "text-bg-danger" }[state] || "text-bg-primary";

  gamePage.els.detail.innerHTML = `
    <div class="card border-0 shadow-sm mb-4">
      <div class="card-body py-4">
        <div class="text-center mb-3">
          <span class="badge ${statusClass} fs-6">${escapeHtml(statusText(game))}</span>
          <div class="text-body-secondary mt-2"><i class="bi bi-calendar-event me-1"></i>${formatLongDate(game.date)}</div>
          <div class="d-flex justify-content-center flex-wrap gap-1 mt-2">${tags.join("")}</div>
        </div>
        <div class="row align-items-center g-0">
          ${teamSide(awayTeam, game.visitor_team_score, !homeAhead, "Away", game, showScore)}
          <div class="col-2 text-center fs-3 text-body-secondary fw-light">@</div>
          ${teamSide(homeTeam, game.home_team_score, homeAhead, "Home", game, showScore)}
        </div>
      </div>
    </div>
    ${showScore ? renderBoxScore(game) : renderUpcoming(game)}`;
}

function renderUpcoming(game) {
  return `
    <div class="alert alert-primary d-flex gap-3 align-items-start">
      <i class="bi bi-hourglass-top fs-4"></i>
      <div>
        <strong>This game hasn't started yet.</strong>
        <div>Check back after tip-off (${formatTipoff(game.datetime)} your time) for the quarter-by-quarter box score.</div>
      </div>
    </div>`;
}

function playedPeriods(game) {
  const periods = [
    { key: "q1", label: "Q1" }, { key: "q2", label: "Q2" },
    { key: "q3", label: "Q3" }, { key: "q4", label: "Q4" },
    { key: "ot1", label: "OT1" }, { key: "ot2", label: "OT2" }, { key: "ot3", label: "OT3" }
  ];
  return periods.filter((p, i) => i < 4 || game[`home_${p.key}`] != null || game[`visitor_${p.key}`] != null);
}

function renderBoxScore(game) {
  const periods = playedPeriods(game);
  const row = (side, team) => {
    const other = side === "home" ? "visitor" : "home";
    const cells = periods.map(p => {
      const ours = game[`${side}_${p.key}`];
      const theirs = game[`${other}_${p.key}`];
      const won = ours != null && theirs != null && ours > theirs;
      return `<td class="${won ? "period-win" : ""}">${ours ?? "-"}</td>`;
    }).join("");
    return `
      <tr>
        <th scope="row"><span class="opp-dot me-2" style="--team-color:${teamColor(team)}"></span>${escapeHtml(team.abbreviation)}
          <span class="fw-normal text-body-secondary">${escapeHtml(team.name)}</span></th>
        ${cells}
        <td class="fw-bold">${game[`${side}_team_score`]}</td>
      </tr>`;
  };

  return `
    <div class="card border-0 shadow-sm mb-4">
      <div class="card-header bg-white py-3"><h2 class="h5 mb-0"><i class="bi bi-table me-2"></i>Box score</h2></div>
      <div class="card-body">
        <table class="table table-hover align-middle box-score mb-0">
          <thead class="table-dark">
            <tr><th scope="col">Team</th>${periods.map(p => `<th scope="col">${p.label}</th>`).join("")}<th scope="col">T</th></tr>
          </thead>
          <tbody>${row("visitor", game.visitor_team)}${row("home", game.home_team)}</tbody>
        </table>
      </div>
    </div>`;
}
