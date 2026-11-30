const TEAM_COLORS = {
  ATL: "#E03A3E", BOS: "#007A33", BKN: "#000000", CHA: "#1D1160", CHI: "#CE1141",
  CLE: "#860038", DAL: "#00538C", DEN: "#0E2240", DET: "#C8102E", GSW: "#1D428A",
  HOU: "#CE1141", IND: "#002D62", LAC: "#C8102E", LAL: "#552583", MEM: "#5D76A9",
  MIA: "#98002E", MIL: "#00471B", MIN: "#0C2340", NOP: "#0C2340", NYK: "#006BB6",
  OKC: "#007AC1", ORL: "#0077C0", PHI: "#006BB6", PHX: "#1D1160", POR: "#E03A3E",
  SAC: "#5A2D81", SAS: "#3A3D40", TOR: "#CE1141", UTA: "#002B5C", WAS: "#002B5C"
};

function teamColor(team) {
  return TEAM_COLORS[team?.abbreviation] || "#1D428A";
}

function teamLogo(team, extraClass = "") {
  return `<span class="team-logo ${extraClass}" style="--team-color:${teamColor(team)}">${escapeHtml(team.abbreviation)}</span>`;
}

const home = {
  teams: [],
  search: "",
  conference: "All",
  division: "All",
  sort: "name",
  els: {
    grid: document.getElementById("team-grid"),
    status: document.getElementById("teams-status"),
    count: document.getElementById("team-count"),
    search: document.getElementById("team-search"),
    division: document.getElementById("division-select"),
    sort: document.getElementById("sort-select")
  }
};

async function showTeamsPage() {
  document.title = "NBA Season Calendar | Teams";
  if (home.teams.length) {
    renderTeams();
    return;
  }
  renderLoading(home.els.grid, "Loading teams...");
  home.els.status.innerHTML = "";
  try {
    home.teams = await getTeams();
    buildDivisionOptions();
    renderTeams();
  } catch (error) {
    home.els.grid.innerHTML = "";
    renderError(home.els.status, error, showTeamsPage);
  }
}

function buildDivisionOptions() {
  const divisions = [...new Set(
    home.teams
      .filter(t => home.conference === "All" || t.conference === home.conference)
      .map(t => t.division)
  )].sort();

  if (!divisions.includes(home.division)) home.division = "All";
  home.els.division.innerHTML = `<option value="All">All divisions</option>` +
    divisions.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  home.els.division.value = home.division;
}

function filteredTeams() {
  const query = home.search.trim().toLowerCase();
  const list = home.teams.filter(team => {
    const matchesSearch = !query ||
      team.full_name.toLowerCase().includes(query) ||
      team.abbreviation.toLowerCase().includes(query) ||
      team.city.toLowerCase().includes(query);
    const matchesConference = home.conference === "All" || team.conference === home.conference;
    const matchesDivision = home.division === "All" || team.division === home.division;
    return matchesSearch && matchesConference && matchesDivision;
  });

  const sorters = {
    "name": (a, b) => a.full_name.localeCompare(b.full_name),
    "name-desc": (a, b) => b.full_name.localeCompare(a.full_name),
    "city": (a, b) => a.city.localeCompare(b.city),
    "division": (a, b) => a.division.localeCompare(b.division) || a.full_name.localeCompare(b.full_name)
  };
  return list.sort(sorters[home.sort]);
}

function renderTeams() {
  const teams = filteredTeams();
  home.els.count.textContent = `${teams.length} of ${home.teams.length}`;

  if (teams.length === 0) {
    home.els.grid.innerHTML = `
      <div class="col-12 w-100">
        <div class="alert alert-info mb-0"><i class="bi bi-info-circle me-2"></i>No teams match your filters. Try a different search.</div>
      </div>`;
    return;
  }

  home.els.grid.innerHTML = teams.map(team => `
    <div class="col">
      <a class="card team-card h-100 text-decoration-none text-body shadow-sm"
         href="${calendarHref(team.id)}" style="--team-color:${teamColor(team)}">
        <div class="card-body d-flex align-items-center gap-3">
          ${teamLogo(team)}
          <div>
            <h3 class="h6 fw-bold mb-1">${escapeHtml(team.full_name)}</h3>
            <div class="small text-body-secondary">${escapeHtml(team.conference)}ern Conference &middot; ${escapeHtml(team.division)}</div>
          </div>
          <span class="ms-auto text-body-secondary">
            <i class="bi bi-calendar3"></i>
          </span>
        </div>
      </a>
    </div>`).join("");
}


home.els.search.addEventListener("input", () => {
  home.search = home.els.search.value;
  renderTeams();
});
document.querySelectorAll('input[name="conference"]').forEach(radio =>
  radio.addEventListener("change", () => {
    home.conference = radio.value;
    buildDivisionOptions();
    renderTeams();
  }));
home.els.division.addEventListener("change", () => {
  home.division = home.els.division.value;
  renderTeams();
});
home.els.sort.addEventListener("change", () => {
  home.sort = home.els.sort.value;
  renderTeams();
});
