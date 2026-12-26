const LEAGUES = [
  "الكل",
  "الدوري السعودي",
  "الدوري الإنجليزي الممتاز",
  "الدوري الإيطالي",
  "الدوري الإسباني",
  "دوري أبطال آسيا للنخبة",
  "دوري أبطال أوروبا"
];

const STATUS_META = {
  upcoming: { label: "لم تبدأ", cls: "status-upcoming" },
  live: { label: "مباشر", cls: "status-live" },
  finished: { label: "انتهت", cls: "status-finished" }
};

function formatKsaTime(isoString) {
  try {
    return new Intl.DateTimeFormat("ar-SA", {
      timeZone: "Asia/Riyadh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "short"
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function formatScore(match) {
  if (match.status === "upcoming") return "vs";
  const h = match.home?.score ?? 0;
  const a = match.away?.score ?? 0;
  return `${h} - ${a}`;
}

function renderFilters(container, activeLeague, onSelect) {
  container.innerHTML = "";
  LEAGUES.forEach((league) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `filter-btn ${league === activeLeague ? "active" : ""}`;
    btn.textContent = league;
    btn.addEventListener("click", () => onSelect(league));
    container.appendChild(btn);
  });
}

function renderMatches(grid, matches) {
  if (!matches.length) {
    grid.innerHTML = `<p style="color:var(--muted)">لا توجد مباريات مسجلة في هذه البطولة حاليًا.</p>`;
    return;
  }

  grid.innerHTML = matches
    .map((m) => {
      const st = STATUS_META[m.status] || STATUS_META.upcoming;
      const watchHref = m.watch_url || `watch.html?match=${encodeURIComponent(m.id)}`;
      return `
        <article class="card">
          <div class="card-top">
            <span class="league">${m.league}</span>
            <span class="status ${st.cls}">${st.label}</span>
          </div>
          <div class="teams">
            <div class="team">
              <img src="${m.home.logo}" alt="${m.home.name}" loading="lazy" />
              <span>${m.home.name}</span>
            </div>
            <div class="score-box">${formatScore(m)}</div>
            <div class="team">
              <img src="${m.away.logo}" alt="${m.away.name}" loading="lazy" />
              <span>${m.away.name}</span>
            </div>
          </div>
          <div class="card-footer">
            <span>توقيت السعودية: ${formatKsaTime(m.kickoff_ksa)}</span>
            <a class="btn-watch" href="${watchHref}">صفحة البث</a>
          </div>
        </article>
      `;
    })
    .join("");
}

async function initHomePage() {
  const filtersEl = document.getElementById("league-filters");
  const gridEl = document.getElementById("matches-grid");
  if (!filtersEl || !gridEl) return;

  let activeLeague = "الكل";
  let allMatches = [];

  const update = () => {
    renderFilters(filtersEl, activeLeague, (league) => {
      activeLeague = league;
      update();
    });
    const filtered =
      activeLeague === "الكل"
        ? allMatches
        : allMatches.filter((m) => m.league === activeLeague);
    renderMatches(gridEl, filtered);
  };

  try {
    const res = await fetch("./matches.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to load matches.json");
    const data = await res.json();
    allMatches = Array.isArray(data.matches) ? data.matches : [];
    update();
  } catch {
    gridEl.innerHTML = `<p style="color:#fca5a5">تعذر تحميل ملف matches.json. تأكد من وجوده في الجذر.</p>`;
  }
}

async function initWatchPage() {
  const titleEl = document.getElementById("watch-title");
  const metaEl = document.getElementById("watch-meta");
  const slotEl = document.getElementById("licensed-player-slot");
  if (!titleEl || !slotEl) return;

  const params = new URLSearchParams(location.search);
  const matchId = params.get("match");

  try {
    const res = await fetch("./matches.json", { cache: "no-store" });
    const data = await res.json();
    const match = (data.matches || []).find((m) => m.id === matchId) || data.matches?.[0];
    if (match) {
      titleEl.textContent = `${match.home.name} ضد ${match.away.name}`;
      metaEl.textContent = `${match.league} — ${formatKsaTime(match.kickoff_ksa)} (توقيت السعودية)`;
    }
  } catch {
    // تجاهل بصمت إذا لم يُعثر على المباراة
  }

  // مكان مخصص لربط مشغل أو رابط بث مرخّص لاحقًا (بدون أي بث تلقائي)
  const LICENSED_STREAM_EMBED_URL = "";
  if (LICENSED_STREAM_EMBED_URL) {
    slotEl.innerHTML = `<iframe src="${LICENSED_STREAM_EMBED_URL}" allowfullscreen style="width:100%;height:100%;border:0;"></iframe>`;
  }
}

initHomePage();
initWatchPage();
