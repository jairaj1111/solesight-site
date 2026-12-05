/* SoleSight — The Hype Index. Renders everything from data.json. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------------- pages ----------------
 * One index.html holds every section, each tagged data-page; the router shows
 * one page at a time under real URLs (movers.html, radar.html…). build_site.py
 * writes a copy of index.html per page so a reload or a shared link lands on
 * the right one — GitHub Pages has no server-side rewrites. */
const PAGE_TITLES = {
  home: "SoleSight — Weekly reorder reports for sneaker shops",
  "hype-index": "The Index — SoleSight",
  movers: "Movers — SoleSight",
  boutiques: "For boutiques — SoleSight",
  drops: "Release calendar — SoleSight",
  radar: "Launch Radar — SoleSight",
  market: "Market — SoleSight",
  "case-study": "Case Study — SoleSight",
  predict: "Does it predict? — SoleSight",
  "track-record": "Track record — SoleSight",
  system: "System — SoleSight",
  method: "Method — SoleSight",
};
// Section anchors from the old single-page site, so links shared before the
// split (solesight.xyz/#movers) still land on the right page.
const LEGACY_ANCHORS = {
  top: "home", fit: "home", index: "hype-index", movers: "movers", radar: "radar",
  market: "market", case: "case-study", predict: "predict", system: "system",
  method: "method",
};
// Sections of the homepage that nav links jump to (index.html#pricing …).
const HOME_ANCHORS = new Set(["how", "pricing", "faq", "get-report"]);
let PAGE = null;

const pageHref = (page) => (page === "home" ? "index.html" : `${page}.html`);
function pageFromPath() {
  const seg = location.pathname.split("/").pop().replace(/\.html$/, "");
  return seg in PAGE_TITLES ? seg : "home";
}

function showPage(page) {
  PAGE = page;
  $$("main > [data-page]").forEach((el) => (el.hidden = el.dataset.page !== page));
  $$(".nav-links a").forEach((a) => {
    if (a.dataset.page === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  revealNavLink();
  document.title = PAGE_TITLES[page];
}

// On narrow screens the nav is a sideways-scrolling row; keep the current
// page's link in view instead of leaving it off-screen to the right.
function revealNavLink() {
  const row = $(".nav-links"), cur = $(".nav-links a[aria-current]");
  row.scrollLeft = cur ? cur.offsetLeft - row.offsetLeft - 20 : 0;
}
window.addEventListener("load", revealNavLink);

function goPage(page) {
  if (page !== PAGE) history.pushState({ page }, "", pageHref(page));
  showPage(page);
  window.scrollTo(0, 0);
}

// Always open at the top of the page: don't let the browser restore a
// mid-scroll position from before the content rendered async below.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
{
  const anchor = location.hash.slice(1);
  if (anchor in LEGACY_ANCHORS)
    history.replaceState(null, "", pageHref(LEGACY_ANCHORS[anchor]));
  else if (location.hash && !location.hash.startsWith("#shoe-") && !HOME_ANCHORS.has(anchor))
    history.replaceState(null, "", location.pathname + location.search);
}
showPage(pageFromPath());
if (!HOME_ANCHORS.has(location.hash.slice(1))) window.scrollTo(0, 0);

// Links to a homepage section: show the homepage (no reload) and scroll to it.
function goHomeAnchor(id, smooth = true) {
  if (PAGE !== "home") goPage("home");
  history.replaceState({ page: "home" }, "", `index.html#${id}`);
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: smooth ? "smooth" : "instant", block: "start" });
}
document.addEventListener("click", (e) => {
  const h = e.target.closest("a[data-home-anchor]");
  if (!h || e.defaultPrevented || e.button !== 0 ||
      e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  goHomeAnchor(h.dataset.homeAnchor);
});

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-page]");
  if (!a || e.defaultPrevented || e.button !== 0 ||
      e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  goPage(a.dataset.page);
});
window.addEventListener("popstate", () => {
  const page = pageFromPath();
  if (page !== PAGE) { showPage(page); window.scrollTo(0, 0); }
});

let DATA = null;
let SORT = "hype";
const ACTIVE = new Set();           // active brand filters (empty = all)
const CATS = new Set();             // active category filters (empty = all)
let STAGE_FILTER = null;            // lifecycle stage filter from Launch Radar

const fmtSigned = (v, unit = "") =>
  v == null ? "—" : (v > 0 ? "+" : "") + v + unit;
const deltaClass = (v) => (v == null ? "flat" : v > 1 ? "up" : v < -1 ? "down" : "flat");
const arrow = (v) => (v == null ? "" : v > 1 ? "▲" : v < -1 ? "▼" : "▬");
const esc = (s) => (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const compactNum = (v) => v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : `${v}`;

// What's behind a shoe's Buzz: outlets whose headline names it, YouTube views
// on videos posted in the last 14 days, and social posts.
function buzzWhy(m) {
  const p = m.buzz_parts || {};
  const bits = [];
  if (p.outlets) bits.push(`${p.outlets} outlet${p.outlets === 1 ? "" : "s"}`);
  if (p.video) bits.push(`${compactNum(p.video)} on YouTube`);
  if (p.posts) bits.push(`${p.posts} post${p.posts === 1 ? "" : "s"}`);
  return bits.join(" · ") || "no talk in 14 days";
}

// The number a card leads with follows the Rank by control.
function mainMetric(m) {
  if (SORT === "buzz") return { v: m.buzz == null ? "—" : Math.round(m.buzz), label: "Buzz" };
  if (SORT === "resale_premium") return { v: m.resale_premium == null ? "—" : `${m.resale_premium}×`, label: "Premium" };
  if (SORT === "resale_last") return { v: m.resale_last == null ? "—" : "$" + Math.round(m.resale_last).toLocaleString(), label: "Price" };
  return { v: m.hype ?? "—", label: "Hype" };
}
// Hype order shows the shoe's place in the whole index; any other order
// numbers the cards 1, 2, 3 in that order.
const shownRank = (m, i) => (SORT === "hype" ? m.rank : i + 1);

init();

async function init() {
  DATA = await fetch("data.json?v=8").then((r) => r.json());
  Object.entries(DATA.stores || {}).forEach(([d, st]) => { if (st && st.name) STORE_NAMES[d] = STORE_NAMES[d] || st.name; });
  const nStores = Object.keys(DATA.stores || {}).length;
  if (nStores) document.querySelectorAll(".n-stores").forEach((el) => (el.textContent = nStores));
  document.documentElement.style.setProperty("--n", DATA.models.length);
  buildEyebrow();
  buildChips();
  buildHero();
  buildHomeRow();
  buildBrandTiles();
  renderTicker();
  renderFresh();
  renderRadar();
  renderCase();
  renderBacktest();
  renderNextMonth();
  renderTrackRecord();
  renderWorkedExample();
  render();
  wireControls();
  wireReveal();
  wireSheet();
  renderDrops();
  renderHomeDrops();
  if (typeof initBoutique === "function") initBoutique();
  if (typeof renderService === "function") renderService();
  // index.html#pricing etc. opens at that section; anything else at the top.
  // (Not both: the page scrolls smoothly, so a scroll to the top still running
  // would carry the page back up after the jump.)
  const homeAnchor = location.hash.slice(1);
  if (PAGE === "home" && HOME_ANCHORS.has(homeAnchor))
    requestAnimationFrame(() => goHomeAnchor(homeAnchor, false));
  else window.scrollTo(0, 0);

  const hashSlug = location.hash.startsWith("#shoe-")
    ? decodeURIComponent(location.hash.slice(6)) : null;
  if (hashSlug && DATA.models.some((m) => m.slug === hashSlug))
    openSheet(hashSlug, { replace: true });
}

/* ---------------- market ticker (top movers, exchange style) ---------------- */
function renderTicker() {
  const track = $("#ticker-track");
  if (!track) return;
  // top of the index by Hype Score with its real 7-day change (search
  // momentum alone is noisy on shoes Google barely registers)
  const picks = [...DATA.models].filter((m) => m.hype != null)
    .sort((a, b) => b.hype - a.hype).slice(0, 12);
  const item = (m) => `
    <span class="tk-item" data-slug="${m.slug}">
      <span class="tk-name">${esc(m.name)}</span>
      <span class="tk-hype">${m.hype}</span>
      ${m.hype_delta_7d == null ? "" : `<span class="tk-delta">${fmtSigned(m.hype_delta_7d, "")}</span>`}
    </span><span class="tk-dot">+</span>`;
  // content twice for a seamless loop
  const half = picks.map(item).join("");
  track.innerHTML = half + half;
  $$(".tk-item", track).forEach((el) => (el.onclick = () => openSheet(el.dataset.slug)));
}

/* ---------------- homepage: top-6 gallery row + brand tiles ---------------- */
function buildHomeRow() {
  const el = $("#home-row");
  if (!el) return;
  el.innerHTML = DATA.models.slice(0, 6).map((m) => `
    <div class="hr-item" data-slug="${m.slug}">
      <div class="tile">${img(m, "")}</div>
      <div class="hr-meta"><span>${String(m.rank).padStart(2, "0")}</span><span>${m.hype ?? "—"}</span></div>
      <div class="hr-name">${esc(m.name)}</div>
    </div>`).join("");
  bindCards("#home-row .hr-item");
  const st = DATA.stats || {};
  const sub = $("#home-sub");
  if (sub && st.models) sub.textContent = `${st.models} sneakers ranked every morning on resale prices, search demand, social chatter and what's selling out in ${st.boutiques} boutiques.`;
}

function buildBrandTiles() {
  const el = $("#brand-tiles");
  if (!el) return;
  const by = {};
  DATA.models.forEach((m) => (by[m.brand] = by[m.brand] || []).push(m));
  const brands = Object.keys(by).sort((a, b) => by[b].length - by[a].length).slice(0, 4);
  $("#brands-meta").textContent = `${Object.keys(by).length} brands · ${DATA.models.length} models`;
  // each tile shows the brand's highest-ranked shoe that has a photo
  el.innerHTML = brands.map((b) => {
    const top = by[b].find((m) => m.img) || by[b][0];
    return `<a class="brand-tile" href="hype-index.html" data-brand="${esc(b)}">
      <div class="tile">${img(top, "")}</div>
      <div class="bt-meta"><span class="bt-name">${esc(b)}</span><span class="bt-count">${by[b].length} models →</span></div></a>`;
  }).join("");
  $$("#brand-tiles .brand-tile").forEach((a) => (a.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    ACTIVE.clear();
    ACTIVE.add(a.dataset.brand);
    $$("#brand-chips .chip").forEach((c) => c.classList.toggle("on", c.dataset.val === a.dataset.brand));
    render();
    goPage("hype-index");
  }));
}

/* ---------------- launch radar (detected demand events + stages) ---------------- */
const STAGE_META = {
  emerging: { label: "Emerging", cls: "st-emerging" },
  heating:  { label: "Heating",  cls: "st-heating" },
  peaking:  { label: "Peaking",  cls: "st-peaking" },
  steady:   { label: "Steady",   cls: "st-steady" },
  cooling:  { label: "Cooling",  cls: "st-cooling" },
  dormant:  { label: "Dormant",  cls: "st-dormant" },
};
const stageBadge = (st) => {
  const m = STAGE_META[st];
  return m ? `<span class="stage-badge ${m.cls}">${m.label}</span>` : "";
};
// Auto-promoted from Discovery, not yet manually backfilled with a real
// retail price / product photo — flagged rather than silently guessed.
const pendingBadge = (m) => (!m.retail && !m.img)
  ? `<span class="pending-badge" title="Auto-added by Discovery — retail price and product photo not backfilled yet">NEW · pending details</span>`
  : "";

function renderRadar() {
  const r = DATA.radar;
  if (!r) { $("#radar").style.display = "none"; return; }
  const order = ["peaking", "heating", "emerging", "steady", "cooling", "dormant"];
  $("#radar-stages").innerHTML = order
    .filter((k) => r.stages[k])
    .map((k) => `<button class="radar-stage ${STAGE_META[k].cls}" data-stage="${k}">
        <b>${r.stages[k]}</b><span>${STAGE_META[k].label}</span></button>`)
    .join("");
  // clicking a stage filters the board via the category-free view
  $$("#radar-stages .radar-stage").forEach((el) => (el.onclick = () => {
    STAGE_FILTER = STAGE_FILTER === el.dataset.stage ? null : el.dataset.stage;
    $$("#radar-stages .radar-stage").forEach((b) => b.classList.toggle("on",
      b.dataset.stage === STAGE_FILTER));
    render();
    if (STAGE_FILTER) goPage("hype-index");
  }));

  renderHot();

  $("#radar-events").innerHTML = r.events.slice(0, 6).map((e) => {
    const m = DATA.models.find((x) => x.slug === e.slug);
    if (!m) return "";
    const when = new Date(e.date + "T12:00:00").toLocaleDateString("en-US",
      { month: "short", day: "numeric" });
    return `<div class="radar-event" data-slug="${m.slug}">
      <div class="re-img">${img(m, "")}</div>
      <div class="re-main">
        <b>${esc(m.name)}</b>
        <span>${when} · spiked <b>${e.multiple}×</b> over baseline
          (${e.baseline} → ${e.peak})</span>
      </div>
      <div class="re-side">
        ${stageBadge(m.stage)}
        <span class="re-ret">${e.retention_pct == null ? "" :
          `holding ${e.retention_pct}% of peak`}</span>
      </div>
    </div>`;
  }).join("");
  bindCards("#radar-events .radar-event");
  renderDiscovery();
}

/* "On fire right now": peaking + climbing shoes, hottest first, each with the
   strongest real signal behind it — so the page leads with what's popping. */
const HOT_STAGES = { peaking: 0, heating: 1, emerging: 2 };
function heatReasons(m) {
  const out = [];
  if (m.sellout_rate != null && m.sellout_rate >= 0.5 && m.stores_stocking)
    out.push(`${Math.round(m.sellout_rate * 100)}% of sizes sold out at ${m.stores_stocking} store${m.stores_stocking === 1 ? "" : "s"}`);
  if (m.resale_premium != null && m.resale_premium >= 1.25)
    out.push(`Reselling at ${m.resale_premium.toFixed(1)}× retail`);
  if (m.momentum != null && m.momentum >= 15) out.push(`Search up ${Math.round(m.momentum)}%`);
  if (m.press_14d >= 3) out.push(`${m.press_14d} press stories in 2 weeks`);
  // the 7-day change already sits beside the score; only spell it out when
  // it's the whole story
  if (!out.length && m.hype_delta_7d != null && m.hype_delta_7d >= 2.5)
    out.push(`Hype Score up ${m.hype_delta_7d} pts this week`);
  return out.slice(0, 2);
}
function renderHot() {
  const el = $("#radar-hot");
  if (!el) return;
  // Half the biggest shoes on the index (peaking), half the fastest climbers
  // (heating/emerging, by 7-day Hype change), topped up to 8 if a side is thin.
  const peaking = DATA.models.filter((m) => m.stage === "peaking");
  const rising = DATA.models.filter((m) => m.stage === "heating" || m.stage === "emerging")
    .sort((a, b) => (b.hype_delta_7d ?? 0) - (a.hype_delta_7d ?? 0));
  let hot = [...peaking.slice(0, 4), ...rising.slice(0, 4)];
  const rest = [...peaking.slice(4), ...rising.slice(4), ...DATA.models.filter((m) => !(m.stage in HOT_STAGES))];
  hot = [...hot, ...rest.filter((m) => !hot.includes(m))].slice(0, 8);
  el.innerHTML = hot.map((m) => {
    const d = m.hype_delta_7d;
    return `<div class="hot-card" data-slug="${m.slug}">
      <div class="hot-top"><span class="hot-rank">#${m.rank}</span>${stageBadge(m.stage)}</div>
      <div class="hot-img">${img(m, "")}</div>
      <div class="hot-name">${esc(m.name)}</div>
      <div class="hot-score"><b>${m.hype ?? "—"}</b><span>Hype</span>
        ${d == null ? "" : `<span class="delta ${deltaClass(d)}">${arrow(d)} ${fmtSigned(d, "")} wk</span>`}</div>
      <ul class="hot-why">${heatReasons(m).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>`;
  }).join("");
  bindCards("#radar-hot .hot-card");
}

/* ---------------- discovery: hyped shoes not yet tracked ---------------- */
function renderDiscovery() {
  const d = DATA.discovery;
  const el = $("#discovery");
  if (!el || !d || !d.length) { if (el) el.innerHTML = ""; return; }
  el.innerHTML = `
    <div class="disc-head">
      <h3>Bubbling up <span>— heating in the press, not yet indexed</span></h3>
      <p>Un-tracked silhouettes the press feeds keep naming. The index promotes
        a candidate into the tracked catalog automatically once real press
        attention (3+ mentions, 2+ outlets) is confirmed by actual search
        demand — what's shown here just hasn't cleared that bar yet.</p>
    </div>
    <div class="disc-list">
      ${d.map((c) => `<div class="disc-chip">
        <b>${esc(c.name)}</b>
        <span>${c.mentions} mention${c.mentions === 1 ? "" : "s"}${c.outlets > 1 ? ` · ${c.outlets} outlets` : ""}</span>
      </div>`).join("")}
    </div>`;
}

/* ---------------- pipeline freshness (real numbers only) ---------------- */
function renderFresh() {
  const s = DATA.stats;
  if (!s) return;
  const d = new Date(DATA.generated_at * 1000);
  const when = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const momEl = $("#mom-missing");
  if (momEl) {
    const skipped = DATA.models.filter((m) => m.momentum == null).length;
    momEl.textContent = ` (right now: ${skipped} of ${DATA.models.length} models)`;
  }
  const live = document.querySelector(".nav-live");
  if (live) live.innerHTML = `<span class="live-dot"></span> Updated ${when}`;
  const fu = $("#footer-updated");
  if (fu) fu.textContent = `Updated nightly · ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
  const fresh = $("#fresh-strip");
  if (!fresh) return;
  fresh.innerHTML = [
    ["Models tracked", `${s.models} across ${s.brands} brands`],
    ["Daily observations", s.daily_observations.toLocaleString("en-US")],
    ["Forecast days generated", s.forecast_days.toLocaleString("en-US")],
    ...(s.press_articles ? [["Press articles tracked", s.press_articles.toLocaleString("en-US")]] : []),
  ].map(([k, v]) => `<div class="fresh-item"><span>${k}</span><b>${v}</b></div>`).join("");
}

/* ---------------- case study (claims backed by stored data) ---------------- */
function renderCase() {
  const cs = DATA.case_study;
  const m = cs && DATA.models.find((x) => x.slug === cs.slug);
  const box = $("#case-body");
  if (!box) return;
  if (!m) {
    box.innerHTML = `<p class="section-sub">No shoe clears the case-study bar tonight
      (flagged rising 30+ days ago, top 15 now, resale up since). It updates nightly.</p>`;
    return;
  }
  const fmtD = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  // rank path chart: rank 1 at the top
  const pts = cs.path, W = 1100, H = 230, pad = 26;
  const maxR = Math.max(...pts.map((p) => p.r), 20);
  const x = (i) => pad + (i / Math.max(1, pts.length - 1)) * (W - 2 * pad);
  const y = (r) => pad + ((r - 1) / (maxR - 1)) * (H - 2 * pad);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.r).toFixed(1)}`).join(" ");
  const top10 = y(10);
  const chart = `<svg class="case-chart" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="Rank on the index from ${fmtD(cs.flagged_on)} to tonight">
    <rect x="${pad}" y="${pad}" width="${W - 2 * pad}" height="${(top10 - pad).toFixed(1)}" class="cc-top10"/>
    <text x="${pad + 8}" y="${pad + 15}" class="cc-lab">top 10</text>
    <path d="${line}" class="cc-line"/>
    <circle cx="${x(0)}" cy="${y(pts[0].r)}" r="5" class="cc-dot"/>
    <circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1].r)}" r="6" class="cc-dot now"/>
    <text x="${x(0)}" y="${H - 4}" class="cc-lab">${fmtD(pts[0].d)}</text>
    <text x="${x(pts.length - 1)}" y="${H - 4}" text-anchor="end" class="cc-lab">tonight</text>
  </svg>`;
  const askLine = cs.ask_change_pct >= 0
    ? `Its lowest eBay ask moved with it: about <b>$${cs.ask_then}</b> then, <b>$${cs.ask_now}</b> now (${fmtSigned(cs.ask_change_pct, "%")}, 7-day averages).`
    : "";
  box.innerHTML = `
    <div class="case-card reveal">
      <div class="case-img tile">${img(m, "")}</div>
      <div class="case-text">
        <div class="case-kicker">${esc(m.brand)} · picked automatically from stored data, updated nightly</div>
        <h3>${esc(m.name)}: #${cs.rank_then} to #${cs.rank_now}</h3>
        <div class="case-stats">
          <div><b>${fmtD(cs.flagged_on)}</b><span>First flagged rising</span></div>
          <div><b>#${cs.rank_then}<small> of ${cs.of_then}</small></b><span>Rank that day</span></div>
          <div><b>#${cs.rank_now}<small> of ${cs.of_now}</small></b><span>Rank tonight</span></div>
          <div><b>${fmtSigned(cs.ask_change_pct, "%")}</b><span>Lowest eBay ask since</span></div>
        </div>
        <p><b>The flag.</b> On ${fmtD(cs.flagged_on)} its Hype Score jumped from
          <b>${cs.hype_then}</b> to <b>${cs.hype_flag}</b> in a week while it sat at
          #${cs.rank_then} of ${cs.of_then} — SoleSight marked it as heating.</p>
        <p><b>What happened next.</b> It didn't go straight up: it cooled off in the
          weeks after, then climbed into the top of the index and has stayed there —
          <b>#${cs.rank_now}</b> tonight, ${cs.days} days later, best rank #${cs.best_rank}. ${askLine}</p>
        <p class="case-verify">Every number here comes from the stored daily history.
          The data the site published each night is public in
          <a href="https://github.com/jairaj1111/solesight-site/commits/main/data.json" target="_blank" rel="noopener">the site's history ↗</a>,
          so the ranks can be checked against what was live at the time.</p>
      </div>
    </div>
    <div class="case-chart-wrap reveal"><div class="case-chart-head">Rank on the index, week by week</div>${chart}</div>`;
}

/* ---------------- backtest: does the signal predict? ---------------- */
function renderBacktest() {
  const b = DATA.backtest;
  const el = $("#predict");
  if (!el) return;
  if (!b || !b.ready) {           // not enough history yet — say so, don't fake it
    $("#bt-body").innerHTML = `<p class="bt-note">Backtest accrues as history
      builds — ${b ? b.samples : 0} samples so far, needs a few hundred. Check back.</p>`;
    return;
  }
  $("#bt-body").innerHTML = `
    <div class="bt-grid reveal">
      <div class="bt-hero">
        <div class="bt-big">${b.hit_rate}%</div>
        <div class="bt-cap">of rising-flagged shoes still held their gain
          <b>${b.horizon_days} days later</b></div>
      </div>
      <div class="bt-compare">
        <div class="bt-bar-row"><span>SoleSight "rising" calls</span>
          <div class="bt-track"><div class="bt-fill acid" style="width:${b.hit_rate}%"></div></div>
          <b>${b.hit_rate}%</b></div>
        <div class="bt-bar-row"><span>Base rate (any shoe, chance)</span>
          <div class="bt-track"><div class="bt-fill" style="width:${b.base_rate}%"></div></div>
          <b>${b.base_rate}%</b></div>
        <div class="bt-lift">▲ +${b.lift} points over chance ·
          correlation ${b.correlation}</div>
      </div>
    </div>
    <div class="bt-foot">
      <span><b>${b.samples.toLocaleString("en-US")}</b> historical checks</span>
      <span><b>${b.rising_calls.toLocaleString("en-US")}</b> rising calls tested</span>
      <span><b>${b.models}</b> models · full search history</span>
    </div>
    <p class="bt-note">Method: for every model and every day with enough history,
      compare 14-day momentum against whether demand stayed above its pre-spike
      baseline ${b.horizon_days} days later. This validates the <b>search-demand</b>
      signal — the score's heaviest input. The resale-premium backtest activates
      once ${b.horizon_days} days of resale history accrue${b.resale_ready ? " — now live" : ` (currently ${b.resale_days})`}.</p>`;
}

/* ---------------- worked example (live numbers, real formula) ---------------- */
function renderWorkedExample() {
  const box = $("#worked-example");
  if (!box) return;
  const W = { resale: 0.26, momentum: 0.24, buzz: 0.20, interest: 0.18, sentiment: 0.12 };
  const m = DATA.models[0];
  const clamp = (x) => Math.max(0, Math.min(100, x));
  const comp = {
    resale: m.resale_premium == null ? null : clamp((m.resale_premium - 0.8) / 1.8 * 100),
    momentum: m.momentum == null ? null : clamp(50 + m.momentum * 0.8),
    buzz: m.buzz == null ? null : clamp(m.buzz),
    interest: m.interest == null ? null : clamp(m.interest),
    sentiment: m.sentiment == null ? null : clamp((m.sentiment + 1) / 2 * 100),
  };
  const raw = {
    resale: m.resale_premium == null ? "—" : `${m.resale_premium}× retail`,
    momentum: m.momentum == null ? "—" : fmtSigned(m.momentum, "%"),
    buzz: m.buzz == null ? "—" : `${m.buzz}/100`,
    interest: m.interest == null ? "—" : `${m.interest}/100`,
    sentiment: m.sentiment == null ? "—" : `${m.sentiment > 0 ? "+" : ""}${m.sentiment}`,
  };
  const names = { resale: "Resale premium", buzz: "Social buzz", sentiment: "Community mood" };
  // the score is the same five-part weighted mean as before; the two Google
  // parts are shown as one "Search demand" row (their weights add up)
  let num = 0, den = 0;
  const parts = ["momentum", "interest"].filter((k) => comp[k] != null);
  parts.forEach((k) => { num += W[k] * comp[k]; den += W[k]; });
  const sw = parts.reduce((a, k) => a + W[k], 0);
  const sv = sw ? parts.reduce((a, k) => a + W[k] * comp[k], 0) / sw : null;
  const searchRow = `<tr><td>Search demand</td><td>level ${raw.interest} · growth ${raw.momentum}</td>
      <td>${sv == null ? "—" : sv.toFixed(0)}</td><td>×${sw ? +sw.toFixed(2) : 0.42}</td></tr>`;
  const rows = searchRow + ["resale", "buzz", "sentiment"].map((k) => {
    const v = comp[k];
    if (v != null) { num += W[k] * v; den += W[k]; }
    return `<tr><td>${names[k]}</td><td>${raw[k]}</td>
      <td>${v == null ? "—" : v.toFixed(0)}</td><td>×${W[k]}</td></tr>`;
  }).join("");
  const score = den ? num / den : null;
  box.innerHTML = `
    <p class="tm-model">${esc(m.name)} — today's #1</p>
    <table class="tm-table">
      <thead><tr><th>Signal</th><th>Raw</th><th>0–100</th><th>Weight</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="tm-final">Weighted mean → <b>${score == null ? "—" : score.toFixed(1)}</b> raw,
    which beats ${m.hype ?? "—"}% of every daily score recorded → <b>${m.hype ?? "—"} Hype</b>
    ${m.hype_raw != null && Math.abs((score ?? 0) - m.hype_raw) < 0.4 ? "— matching the published score." : ""}</p>`;
}

function buildEyebrow() {
  const d = new Date(DATA.generated_at * 1000);
  const wk = d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const eb = $("#hero-eyebrow");
  if (eb) eb.textContent = `The Hype Index · Week of ${wk}`;
}

/* ---------------- filtering + sorting ---------------- */
function view() {
  let list = DATA.models.filter((m) =>
    (ACTIVE.size === 0 || ACTIVE.has(m.brand)) &&
    (CATS.size === 0 || CATS.has(m.category)) &&
    (STAGE_FILTER == null || m.stage === STAGE_FILTER));
  const key = SORT;
  list = [...list].sort((a, b) => (b[key] ?? -1e9) - (a[key] ?? -1e9));
  return list;
}

function chipRow(boxSel, values, set, allLabel) {
  const box = $(boxSel);
  const mk = (label, val) => {
    const el = document.createElement("button");
    el.className = "chip" + (val === null && set.size === 0 ? " on" : "");
    el.textContent = label;
    el.onclick = () => {
      if (val === null) set.clear();
      else set.has(val) ? set.delete(val) : set.add(val);
      $$(".chip", box).forEach((c) => c.classList.remove("on"));
      if (set.size === 0) box.firstChild.classList.add("on");
      else $$(".chip", box).forEach((c) => { if (set.has(c.dataset.val)) c.classList.add("on"); });
      render();
    };
    if (val) el.dataset.val = val;
    return el;
  };
  box.appendChild(mk(allLabel, null));
  values.forEach((v) => box.appendChild(mk(v[0].toUpperCase() + v.slice(1), v)));
}

function buildChips() {
  chipRow("#brand-chips", DATA.brands, ACTIVE, "All brands");
  chipRow("#cat-chips", DATA.categories || [], CATS, "All categories");
}

/* ---------------- homepage feature (overall #1) ---------------- */
function buildHero() {
  const box = $("#hero-feature");
  if (!box) return;
  const m = DATA.models.find((x) => x.rank === 1);
  const photo = m.has_360
    ? `<div class="spin360" id="hf-360">${img(m, "")}
         <span class="spin-hint">↻ 360° · drag to spin</span></div>`
    : img(m, "");
  const stat = (v, l) => `<div class="hf-stat"><b>${v}</b><span>${l}</span></div>`;
  box.innerHTML = `
    <div class="tile hf-stage">${photo}</div>
    <div class="hf-side">
      <div class="hf-kicker">01 · Most hyped tonight</div>
      <h2 class="hf-name">${esc(m.name)}</h2>
      <div class="hf-brand">${esc(m.brand)}</div>
      <div class="hf-score"><b data-count="${m.hype}">0</b><span>Hype score${m.hype_raw != null ? (m.hype >= 80 ? "<br>in the top 20% of every reading" : `<br>hotter than ${m.hype}% of every reading`) : ""}</span></div>
      <div class="hf-stats">
        ${stat(m.resale_premium == null ? "—" : m.resale_premium.toFixed(1) + "×", "Resale vs retail")}
        ${stat(m.resale_last == null ? "—" : "$" + m.resale_last.toLocaleString("en-US"), "Lowest ask")}
        ${stat(m.hype_delta_7d == null ? "—" : fmtSigned(m.hype_delta_7d, ""), "Hype this week")}
        ${stat(m.stores_stocking || "—", "Boutiques stocking")}
      </div>
      <button class="btn btn-solid hf-open">Full read →</button>
    </div>`;
  $(".hf-open", box).onclick = () => openSheet(m.slug);
  const stage = $(".hf-stage", box);
  stage.setAttribute("role", "button");
  stage.setAttribute("tabindex", "0");
  stage.onclick = () => { if (!SPIN_DRAGGED) openSheet(m.slug); };
  stage.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    openSheet(m.slug);
  };
  countUp($("[data-count]", box));
  if (m.has_360) init360(m.slug, $("#hf-360"));
}

/* ---------------- 360° hero viewer ---------------- */
let SPIN_DRAGGED = false;   // suppress the card's click-to-open after a drag

function init360(slug, box) {
  if (!box) return;
  const imgEl = box.querySelector("img");
  if (!imgEl) return;
  const N = 36;
  const frames = [];
  let loaded = 0, frame = 0, auto = null, ready = false;

  // lazy-preload all frames after first paint; upgrade once complete
  for (let i = 1; i <= N; i++) {
    const im = new Image();
    im.src = `img360/${slug}/f${String(i).padStart(2, "0")}.png`;
    im.onload = () => { if (++loaded === N) { ready = true; startAuto(); } };
    frames.push(im);
  }
  const show = (i) => {
    frame = ((i % N) + N) % N;
    imgEl.src = frames[frame].src;
  };
  const startAuto = () => {
    if (auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    auto = setInterval(() => show(frame + 1), 110);
  };
  const stopAuto = () => { clearInterval(auto); auto = null; };

  let dragging = false, startX = 0, startFrame = 0;
  box.style.touchAction = "pan-y";
  box.addEventListener("pointerdown", (e) => {
    if (!ready) return;
    dragging = true; SPIN_DRAGGED = false;
    startX = e.clientX; startFrame = frame;
    stopAuto();
    try { box.setPointerCapture(e.pointerId); } catch (_) { /* synthetic or stale pointer */ }
  });
  box.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) SPIN_DRAGGED = true;
    show(startFrame + Math.round(dx / 12));   // ~12px per 10° frame
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    setTimeout(() => (SPIN_DRAGGED = false), 80);
    setTimeout(startAuto, 2600);
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
  box.addEventListener("mouseenter", stopAuto);
  box.addEventListener("mouseleave", () => ready && !dragging && startAuto());
}

/* ---------------- render podium + board + movers ---------------- */
// The index features the top FEATURED models by the active sort; the rest of
// the universe stays one click away ("Show the full index").
const FEATURED = 25;
let SHOW_ALL = false;

function render() {
  const list = view();
  renderStageNote(list.length);
  renderPodium(list.slice(0, 3));
  const rest = SHOW_ALL ? list.slice(3) : list.slice(3, FEATURED);
  renderBoard(rest, 3);
  renderBoardFoot(list.length);
  renderMovers();
  renderMarket();
  renderSizes();
}

// The lifecycle filter is set from the Radar page, so the Index page has to
// say it's active — otherwise a filtered board looks like a short index.
function renderStageNote(total) {
  const note = $("#stage-note");
  note.hidden = !STAGE_FILTER;
  if (!STAGE_FILTER) { note.innerHTML = ""; return; }
  note.innerHTML = `Showing ${total} <b>${STAGE_META[STAGE_FILTER].label.toLowerCase()}</b>
    model${total === 1 ? "" : "s"} from Launch Radar
    <button class="chip" id="stage-clear">Clear ×</button>`;
  $("#stage-clear").onclick = () => {
    STAGE_FILTER = null;
    $$("#radar-stages .radar-stage").forEach((b) => b.classList.remove("on"));
    render();
  };
}

function renderBoardFoot(total) {
  const foot = $("#board-foot");
  if (total <= FEATURED) { foot.innerHTML = ""; return; }
  foot.innerHTML = SHOW_ALL
    ? `<button class="btn btn-ghost" id="show-toggle">Show featured top ${FEATURED} only</button>`
    : `<button class="btn btn-ghost" id="show-toggle">Show the full index — all ${total} models</button>`;
  $("#show-toggle").onclick = () => { SHOW_ALL = !SHOW_ALL; render(); };
}

function renderPodium(top) {
  $("#podium").innerHTML = top.map((m, i) => {
    const mm = mainMetric(m);
    return `
    <div class="pod reveal" data-slug="${m.slug}">
      <div class="pod-glow"></div>
      <div class="pod-rank">${shownRank(m, i)}</div>
      <div class="pod-img">${img(m, "")}</div>
      <div class="pod-brand">${esc(m.brand)} ${pendingBadge(m)}</div>
      <div class="pod-name">${esc(m.name)}</div>
      <div class="pod-foot">
        <div class="pod-score">${mm.v}<small>${mm.label}</small></div>
        ${SORT === "buzz"
          ? `<div class="pod-why">${esc(buzzWhy(m))}</div>`
          : `<div class="delta ${deltaClass(m.momentum)}">${arrow(m.momentum)} ${fmtSigned(m.momentum, "%")}</div>`}
      </div>
    </div>`;
  }).join("");
  bindCards("#podium .pod");
  wireReveal();
}

function renderBoard(rest, offset = 0) {
  $("#board").innerHTML = rest.map((m, i) => {
    const mm = mainMetric(m);
    return `
    <div class="row" data-slug="${m.slug}">
      <div class="row-rank">${shownRank(m, i + offset)}</div>
      <div class="row-thumb">${img(m, "")}</div>
      <div class="row-name"><b>${esc(m.name)}</b>${SORT === "buzz"
        ? `<span class="row-why" title="Last 14 days">${esc(buzzWhy(m))}</span>`
        : `<span>${esc(m.brand)}</span>`} ${pendingBadge(m)}</div>
      <div class="row-spark col-hide">${spark(m.trend)}</div>
      <div class="row-metric col-hide"><b>${m.resale_premium ?? "—"}×</b><span>Resale</span></div>
      <div class="row-metric"><span class="delta ${deltaClass(m.momentum)}">${arrow(m.momentum)} ${fmtSigned(m.momentum, "%")}</span><span>Momentum</span></div>
      <div class="row-hype"><b>${mm.v}</b>${mm.label !== "Hype" ? `<small>${mm.label}</small>` : ""}</div>
    </div>`;
  }).join("");
  bindCards("#board .row");
}

function renderMovers() {
  // Once the nightly snapshots have accrued a week of history, movers rank by
  // real 7-day Hype Score change; until then, search momentum stands in.
  const hasHist = DATA.models.some((m) => m.hype_delta_7d != null);
  const key = hasHist ? "hype_delta_7d" : "momentum";
  const unit = hasHist ? "" : "%";
  $("#movers-sub").textContent = hasHist
    ? "Biggest 7-day Hype Score changes, up and down."
    : "Biggest search-momentum swings, up and down (7-day hype deltas unlock as nightly history accrues).";
  const ranked = [...DATA.models].filter((m) => m[key] != null)
    .sort((a, b) => b[key] - a[key]);
  const picks = [...ranked.slice(0, 2).map((m) => [m, "Heating up"]),
                 ...ranked.slice(-2).reverse().map((m) => [m, "Cooling off"])];
  $("#movers-grid").innerHTML = picks.map(([m, tag]) => `
    <div class="mover" data-slug="${m.slug}">
      <div class="mover-tag ${tag === "Heating up" ? "hot" : "cold"}">${tag}</div>
      ${img(m, "")}
      <div class="mover-name">${esc(m.name)}</div>
      <div class="mover-delta delta ${deltaClass(m[key])}">${arrow(m[key])} ${fmtSigned(m[key], unit)}</div>
    </div>`).join("");
  bindCards("#movers-grid .mover");
}

/* ---------------- market intelligence ---------------- */
function renderMarket() {
  const mkt = DATA.market || {};
  const rows = mkt.brands || [];
  const maxHype = Math.max(...rows.map((r) => r.avg_hype || 0), 1);
  $("#mkt-brands").innerHTML = `
    <div class="mkt-row mkt-head">
      <div>Brand</div><div>Models</div><div class="mkt-wide">Avg hype</div>
      <div>Resale ×</div><div>Momentum</div><div>Top 10</div>
    </div>` + rows.map((r) => `
    <div class="mkt-row">
      <div class="mkt-brand">${esc(r.name)}</div>
      <div>${r.models}</div>
      <div class="mkt-wide"><div class="mkt-bar">
        <div class="mkt-fill" style="width:${((r.avg_hype || 0) / maxHype) * 100}%"></div>
      </div><b>${r.avg_hype == null ? "—" : r.avg_hype.toFixed(1)}</b></div>
      <div>${r.avg_premium == null ? "—" : r.avg_premium.toFixed(2) + "×"}</div>
      <div><span class="delta ${deltaClass(r.avg_momentum)}">${arrow(r.avg_momentum)} ${fmtSigned(r.avg_momentum == null ? null : Math.round(r.avg_momentum), "%")}</span></div>
      <div>${r.top10}/${r.models}</div>
    </div>`).join("");

  $("#mkt-cats").innerHTML = (mkt.categories || []).map((c) => `
    <div class="mkt-cat">
      <div class="mkt-cat-name">${esc(c.name)}</div>
      <div class="mkt-cat-hype">${c.avg_hype == null ? "—" : c.avg_hype.toFixed(1)}</div>
      <div class="mkt-cat-sub">avg hype · ${c.models} model${c.models === 1 ? "" : "s"}</div>
    </div>`).join("");
}

function bindCards(sel) {
  $$(sel).forEach((el) => {
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.onclick = () => openSheet(el.dataset.slug);
    el.onkeydown = (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      el.click();
    };
  });
}

function img(m, cls) {
  if (!m.img) return `<div class="noimg">👟</div>`;
  return `<img class="${cls}" src="${m.img}" alt="${esc(m.name)}" loading="lazy" />`;
}

/* ---------------- controls / reveal ---------------- */
function wireControls() {
  $$("#sort-seg button").forEach((b) => (b.onclick = () => {
    SORT = b.dataset.sort;
    $$("#sort-seg button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    render();
  }));
}

function wireReveal() {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.12 });
  $$(".reveal:not(.in)").forEach((el) => io.observe(el));
}

function countUp(el) {
  if (!el) return;
  const target = parseFloat(el.dataset.count) || 0;
  const t0 = performance.now(), dur = 1100;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = Number.isInteger(target) ? Math.round(target * e) : (target * e).toFixed(1);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------------- sparkline ---------------- */
let sparkGradId = 0;
function spark(series) {
  if (!series || series.length < 2) return "";
  const vs = series.map((p) => p.v), min = Math.min(...vs), max = Math.max(...vs) || 1;
  const W = 120, H = 34, pad = 3;
  const pts = series.map((p, i) => {
    const x = pad + (i / (series.length - 1)) * (W - 2 * pad);
    const y = H - pad - ((p.v - min) / (max - min || 1)) * (H - 2 * pad);
    return [x, y];
  });
  const last = pts[pts.length - 1];
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pts[0][0].toFixed(1)},${H - pad} ${line} ${last[0].toFixed(1)},${H - pad}`;
  const gid = `sg${sparkGradId++}`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--acid-ink)" stop-opacity=".16"/>
      <stop offset="100%" stop-color="var(--acid-ink)" stop-opacity="0"/>
    </linearGradient></defs>
    <polygon points="${area}" fill="url(#${gid})"/>
    <polyline class="spark-line" points="${line}"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.4" fill="var(--ink)"/>
  </svg>`;
}

/* ---------------- detail sheet ---------------- */
function wireSheet() {
  $("#sheet-backdrop").onclick = closeSheet;
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeSheet());
  // Read the current hash rather than event.state: Chrome/Safari fire a
  // spurious popstate on plain page load (a long-standing cross-browser
  // quirk), and by then location.hash already reflects the real target —
  // trusting it keeps that stray event a no-op instead of closing a sheet
  // that just opened via a deep link.
  window.addEventListener("popstate", () => {
    const slug = location.hash.startsWith("#shoe-")
      ? decodeURIComponent(location.hash.slice(6)) : null;
    if (slug && DATA.models.some((m) => m.slug === slug))
      openSheet(slug, { fromPopstate: true });
    else closeSheet(true);
  });
}
let SHEET_OPENER = null;
let SHEET_PUSHED = false;   // true when we pushed a history entry for the open sheet
function closeSheet(fromPopstate) {
  $("#sheet").classList.remove("on");
  $("#sheet").setAttribute("aria-hidden", "true");
  $("#sheet-backdrop").classList.remove("on");
  setBackgroundInert(false);
  if (SHEET_OPENER) { SHEET_OPENER.focus(); SHEET_OPENER = null; }
  if (fromPopstate) { SHEET_PUSHED = false; return; }
  // User-initiated close (X / backdrop / Escape): undo whatever we did to
  // the URL when the sheet opened, so back/forward stay consistent.
  if (SHEET_PUSHED) { SHEET_PUSHED = false; history.back(); }
  else if (location.hash.startsWith("#shoe-"))
    history.replaceState(null, "", location.pathname + location.search);
}

// While the detail sheet is open, everything behind the backdrop is
// unreachable by mouse anyway — `inert` keeps keyboard/screen-reader focus
// out of it too, so Tab can't "escape" into content hidden behind the scrim.
function setBackgroundInert(on) {
  $$("body > *").forEach((el) => {
    if (el.id === "sheet" || el.id === "sheet-backdrop") return;
    if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
  });
}
const STORE_NAMES = {
  "kith.com": "Kith", "undefeated.com": "Undefeated",
  "www.a-ma-maniere.com": "A Ma Mani\u00e8re",
  "store.unionlosangeles.com": "Union LA", "extrabutterny.com": "Extra Butter",
  "shopnicekicks.com": "Nice Kicks", "packershoes.com": "Packer",
  "notre-shop.com": "Notre", "xhibition.co": "Xhibition",
  "bdgastore.com": "Bodega", "cncpts.com": "Concepts", "feature.com": "Feature",
  "lapstoneandhammer.com": "Lapstone & Hammer",
  "socialstatuspgh.com": "Social Status", "sneakerpolitics.com": "Sneaker Politics",
  "kickclusivenj.com": "Kickclusive", "soledoutjc.com": "Soled Out",
  "showtimenj.com": "Showtime Sneaker Boutique", "sneakerprovider.com": "Sneakerprovider",
};

/* Price ladder: retail tick, boutique-shelf dots, eBay median-ask diamond
   on one number line — the arbitrage view. Skips when there's nothing to place. */
function priceLadder(m) {
  const shelf = (m.stockists || []).filter((s) => s.price);
  const ebay = m.resale_last;
  if (!m.retail || (!shelf.length && !ebay)) return "";
  const W = 500, H = 110, L = 14, R = 14, base = 70;
  const vals = [m.retail, ...(ebay ? [ebay] : []), ...shelf.map((s) => s.price)];
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.08, 8);
  const X = (v) => L + ((v - (lo - pad)) / ((hi + pad) - (lo - pad))) * (W - L - R);
  let prevX = -99, lift = 0;
  const placed = shelf.map((s) => ({ x: X(s.price), s })).sort((a, b) => a.x - b.x)
    .map((d) => {
      lift = d.x - prevX < 11 ? lift + 11 : 0;
      prevX = d.x;
      return { ...d, lift };
    });
  const dots = placed.map((d) => `<g><title>${esc(STORE_NAMES[d.s.store] || d.s.store)} — $${Math.round(d.s.price)}</title>
        <circle cx="${d.x}" cy="${base - d.lift}" r="11" fill="transparent"/>
        <circle cx="${d.x}" cy="${base - d.lift}" r="5" fill="var(--pos)" stroke="var(--paper)" stroke-width="2"/></g>`).join("");
  const rx = X(m.retail);
  const ex = ebay ? X(ebay) : 0;
  // keep the eBay label clear of any dot stack near it
  const liftNear = ebay ? Math.max(0, ...placed.filter((d) => Math.abs(d.x - ex) < 70).map((d) => d.lift)) : 0;
  // name the stores that anchor the range (all of them when there are ≤3);
  // the rest stay on hover and in the stockist list above
  let toLabel = placed.length <= 3 ? placed
    : [placed[0], placed[placed.length - 1]].filter((d, i, a) => a.indexOf(d) === i);
  toLabel = toLabel.filter((d, i) => {
    const prev = toLabel[i - 1];
    return !prev || d.x - prev.x >= 110 || Math.abs(d.lift - prev.lift) >= 22;
  });
  const eLabY = base - 18 - liftNear;
  const storeLabels = toLabel.map((d) => {
    const y = base - d.lift - 13;
    if (ebay && Math.abs(d.x - ex) < 95 && Math.abs(y - eLabY) < 13) return "";
    const name = (STORE_NAMES[d.s.store] || d.s.store).toUpperCase();
    const lab = `${name} $${Math.round(d.s.price)}`;
    const half = lab.length * 2.9;
    return `<text x="${Math.min(Math.max(d.x, half + 4), W - half - 4)}" y="${y}" text-anchor="middle"
      class="pl-store">${esc(lab)}</text>`;
  }).join("");
  const ebaySvg = !ebay ? "" : `
    <g><title>eBay median ask — $${Math.round(ebay)}</title>
      <circle cx="${ex}" cy="${base}" r="12" fill="transparent"/>
      <path d="M ${ex} ${base - 8} l 8 8 l -8 8 l -8 -8 Z" fill="var(--ebay)" stroke="var(--paper)" stroke-width="2"/></g>
    <text x="${Math.min(Math.max(ex, 58), W - 58)}" y="${base - 18 - liftNear}" text-anchor="middle" class="pl-lab">EBAY ASK $${Math.round(ebay)}</text>`;
  return `<h4>Where it trades</h4>
    ${resaleForecastBadge(m)}
    <svg class="chart pl" viewBox="0 0 ${W} ${H}">
      <line x1="${L}" y1="${base}" x2="${W - R}" y2="${base}" stroke="var(--line-2)" stroke-width="2"/>
      <line x1="${rx}" y1="${base - 12}" x2="${rx}" y2="${base + 12}" stroke="var(--ink-3)" stroke-width="2.5"/>
      <text x="${Math.min(Math.max(rx, 44), W - 44)}" y="${base + 30}" text-anchor="middle" class="pl-lab">RETAIL $${m.retail}</text>
      ${dots}${storeLabels}${ebaySvg}
    </svg>
    <div class="legend"><span><i style="background:var(--ink-3)"></i>Retail</span>${shelf.length
      ? `<span><i style="background:var(--pos)"></i>Boutique shelves (${shelf.length})</span>` : ""}${ebay
      ? `<span><i style="background:var(--ebay)"></i>eBay median ask</span>` : ""}</div>
    ${intlPremium(m)}`;
}

/* Prominent standalone callout for the predicted resale price — a range (the
   Prophet forecast's own confidence interval), not a false-precision point
   estimate, surfaced right next to "Where it trades" since that's the natural
   place a buyer/boutique is already thinking in dollar terms. */
function resaleForecastBadge(m) {
  const o = m.price_outlook;
  if (!o) return "";
  if (!o.ok) return `<div class="forecast-badge fb-estimated">
    <div class="fb-lab">Predicted resale</div>
    <div class="fb-note">Not shown: this shoe's price history is too patchy to forecast
      reliably yet (${esc(o.reason)}). It updates nightly.</div></div>`;
  const dir = o.change_pct >= 2 ? "up" : o.change_pct <= -2 ? "down" : "flat";
  return `<div class="forecast-badge">
    <div class="fb-lab">Predicted resale · ${shortDate(o.date)}</div>
    <div class="fb-range">$${o.lo}<span class="fb-dash">–</span>$${o.hi}</div>
    <div class="fb-note">Most likely <b>$${o.in30}</b> vs $${o.now} today
      (<span class="delta ${dir}">${fmtSigned(o.change_pct, "%")}</span>). 30-day forecast of the
      eBay asking price from its real daily history; 80% range.</div>
  </div>`;
}

/* Where demand is concentrated — top US states by search interest, straight
   from Google Trends' regional breakdown. The brand-side pitch for this: a
   boutique or retail buyer can see "allocate more inventory to the Northeast,
   this shoe's spiking there" instead of guessing from national totals alone. */
function regionList(m) {
  const regions = m.top_regions || [];
  if (!regions.length) return "";
  const max = Math.max(...regions.map((r) => r.interest), 1);
  const rows = regions.map((r) => `
    <div class="bar-row"><div class="lab">${esc(r.region)}</div>
      <div class="bar-track"><div class="bar-fill" data-w="${(r.interest / max) * 100}"></div></div>
      <div class="bar-val">${r.interest}</div></div>`).join("");
  return `<h4>Where demand is concentrated</h4>
    <div class="bars region-bars">${rows}</div>
    <p class="buy-note">Relative search interest by state, last 30 days — highest-interest state set to 100.</p>`;
}

/* Cross-market premium — US vs UK vs DE eBay asks (all USD-converted). */
function intlPremium(m) {
  const r = m.premium_regions || {};
  const flags = { us: "🇺🇸 US", uk: "🇬🇧 UK", de: "🇩🇪 DE" };
  const have = ["us", "uk", "de"].filter((k) => r[k] != null);
  if (have.length < 2) return "";        // need at least two markets to compare
  const cells = have.map((k) =>
    `<div class="xm-cell"><b>${r[k]}×</b><span>${flags[k]}</span></div>`).join("");
  return `<div class="xmarket">
    <div class="xm-lab">Cross-market premium</div>
    <div class="xm-row">${cells}</div>
    <div class="xm-note">Deadstock ask ÷ retail, each market's eBay converted to USD</div>
  </div>`;
}

const EVENT_LABELS = {
  release: "release news", restock: "restock", collab: "collab",
  rumor: "leaks & rumors", market: "resale market", review: "style & reviews",
  coverage: "coverage",
};

/* Where to buy — a real listing when we have one (eBay's cheapest live ask,
   pulled straight from the Browse API), else a deep-link to each
   marketplace's search for this exact model. Works for every shoe, and the
   natural home for affiliate links later. */
// Searching a style code (DD1391-100) returns exactly the pictured shoe on
// GOAT, Stadium Goods and Flight Club; a display name returns a list of
// similar ones. StockX gets its exact product page when the catalog has one.
const BUY_MARKETS = [
  ["StockX", (q, m) => m.stockx_url || `https://stockx.com/search?s=${q}`],
  ["GOAT", (q) => `https://www.goat.com/search?query=${q}`],
  ["Stadium Goods", (q) => `https://www.stadiumgoods.com/search?q=${q}`],
  ["Flight Club", (q) => `https://www.flightclub.com/catalogsearch/result?query=${q}`],
];

function buyLinks(m) {
  const q = encodeURIComponent(m.sku || m.name);
  const ebayHref = m.ebay_url || `https://www.ebay.com/sch/i.html?_nkw=${q}`;
  const ebayBtn = `<a class="buy-btn${m.ebay_url ? " real" : ""}" href="${ebayHref}" target="_blank" rel="noopener">eBay${m.ebay_url ? " · lowest ask" : ""} ↗</a>`;
  const btns = ebayBtn + BUY_MARKETS.map(([name, url]) =>
    `<a class="buy-btn" href="${url(q, m)}" target="_blank" rel="noopener">${name} ↗</a>`).join("");
  const shelves = (m.stockists || []).filter((s) => s.avail > 0).length;
  const exact = m.sku
    ? ` ${m.stockx_url ? "StockX opens the exact product; the" : "The"} others search its style code, <b>${esc(m.sku)}</b>, so they land on this exact shoe.`
    : " Other links search each marketplace for this model.";
  return `<h4>Where to buy</h4>
    <div class="buy-row">${btns}</div>
    <p class="buy-note">${m.ebay_url ? "eBay links straight to today's cheapest live listing." : ""}${exact}${shelves
      ? ` Boutique names in “which stores?” above link to the ${shelves} shop${shelves === 1 ? "" : "s"} with it in stock.`
      : ""} SoleSight isn't a retailer — these point you to live listings.</p>`;
}

function openSheet(slug, opts) {
  opts = opts || {};
  const m = DATA.models.find((x) => x.slug === slug);
  if (!m) return;
  const bar = (lab, val, acid) => `
    <div class="bar-row"><div class="lab">${lab}</div>
      <div class="bar-track"><div class="bar-fill ${acid ? "acid" : ""}" data-w="${val ?? 0}"></div></div>
      <div class="bar-val">${val == null ? "—" : Math.round(val)}</div></div>`;
  const sentPct = m.sentiment == null ? null : ((m.sentiment + 1) / 2) * 100;
  const resalePct = m.resale_premium == null ? null
    : Math.max(0, Math.min(100, ((m.resale_premium - 0.8) / 1.8) * 100));
  const mom = m.momentum == null ? null : Math.max(0, Math.min(100, 50 + m.momentum * 0.8));
  // Search = the score's two Google parts together (growth 24%, level 18%)
  const searchParts = [[mom, 0.24], [m.interest, 0.18]].filter(([v]) => v != null);
  const searchW = searchParts.reduce((a, [, w]) => a + w, 0);
  const searchPct = searchW ? searchParts.reduce((a, [v, w]) => a + v * w, 0) / searchW : null;

  $("#sheet").innerHTML = `
    <button class="sheet-close" aria-label="Close">×</button>
    <div class="sheet-eyebrow">Rank #${m.rank} · ${esc(m.brand)} ${stageBadge(m.stage)} ${pendingBadge(m)}</div>
    <h2 class="sheet-title" id="sheet-title">${esc(m.name)}</h2>
    ${m.upcoming_release ? `<p class="sheet-drop">${m.upcoming_release.name !== m.name ? `New colorway: <b>${esc(m.upcoming_release.name)}</b>` : "<b>Releasing</b>"}
      ${dropWhen(m.upcoming_release)}${m.upcoming_release.price ? ` · $${m.upcoming_release.price} retail` : ""}
      <span>as reported</span></p>` : ""}
    <div class="sheet-hype"><b>${m.hype ?? "—"}</b><span class="of">/ 100 hype</span>
      <span class="delta ${deltaClass(m.momentum)}" style="margin-left:auto">${arrow(m.momentum)} ${fmtSigned(m.momentum, "%")} search</span></div>
    <div class="sheet-photo">${m.has_360 ? `<div class="spin360" id="sheet-360">${img(m, "")}<span class="spin-hint">↻ 360° · drag to spin</span></div>` : img(m, "")}</div>
    ${m.materials ? `<p class="sheet-materials">${esc(m.materials)}</p>` : ""}

    ${(m.colorways && m.colorways.length) ? `
    <div class="colorway-row">
      ${m.colorways.map((c) => `<span class="colorway-chip">${esc(c.name)}<b>${c.price_low === c.price_high ? "$" + Math.round(c.price_low) : "$" + Math.round(c.price_low) + "–$" + Math.round(c.price_high)}</b></span>`).join("")}
    </div>` : ""}

    <div class="sheet-facts">
      ${m.stores_stocking ? `<details class="sf-details">
        <summary class="sf"><b>${m.stores_stocking}</b><span>boutiques stocking${m.sellout_rate != null ? ` · ${Math.round(m.sellout_rate * 100)}% of sizes sold out` : ""} <em class="sf-more">which stores?</em></span></summary>
        <div class="stockists">${(m.stockists || []).map((s) => {
          const pct = s.total ? s.avail / s.total : 0;
          const cls = pct === 0 ? "gone" : pct < 0.34 ? "low" : "ok";
          return `<div class="stk-row">
            <div class="stk-name-wrap">
              <a class="stk-name" href="${s.url || `https://${s.store}/search?q=${encodeURIComponent(m.name)}`}" target="_blank" rel="noopener">${STORE_NAMES[s.store] || s.store} ↗</a>
              ${s.title ? `<span class="stk-colorway">${esc(s.title)}</span>` : ""}
            </div>
            <span class="stk-price">${s.price ? "$" + Math.round(s.price) : ""}</span>
            <span class="stk-bar"><i class="${cls}" style="width:${Math.round(pct * 100)}%"></i></span>
            <span class="stk-sizes ${cls}">${pct === 0 ? "sold out" : s.avail + "/" + s.total + " sizes"}</span>
          </div>`; }).join("")}</div>
      </details>` : `<div class="sf sf-none"><b>0</b><span>of ${DATA.stats.boutiques} tracked boutiques have it on shelves — sold through at retail or never a general release</span></div>`}
      ${m.wiki_views ? `<div class="sf"><b>${m.wiki_views.toLocaleString()}</b><span>Wikipedia views/day${m.wiki_momentum != null ? ` · ${fmtSigned(m.wiki_momentum, "%")}` : ""} (silhouette)</span></div>` : ""}
    </div>

    ${sizeSection(m)}

    ${(m.size_sources && m.size_sources.length) ? `
    <h4>Sizing</h4>
    <p class="size-note">Live per-size stock, by boutique — tap one to see its sizes.</p>
    <div class="size-source-list">
      ${m.size_sources.map((src) => `
        <details class="size-source ${src.kind}" name="size-src-${m.slug}">
          <summary>
            <span class="size-source-name-wrap">
              <span class="size-source-name">${src.source === "ebay" ? "eBay" : (STORE_NAMES[src.source] || src.source)}${src.kind === "resale" ? `<i class="size-source-badge">${esc(src.condition || "resale")}</i>` : ""}</span>
              ${src.title ? `<span class="size-source-colorway">${esc(src.title)}</span>` : ""}
            </span>
            <span class="size-source-count">${src.kind === "resale" ? `${src.total_count} size${src.total_count === 1 ? "" : "s"} listed` : `${src.available_count}/${src.total_count} sizes in stock`}</span>
          </summary>
          <div class="size-source-sizes">
            ${src.sizes.map((z) => `
              <a class="size-source-row ${z.available ? "in" : "out"}" href="${z.url || src.url || `https://${src.source}`}" target="_blank" rel="noopener">
                <span class="size-source-val">${esc(z.size)}</span>
                ${z.price ? `<span class="size-source-price">$${Math.round(z.price)}</span>` : ""}
                ${z.condition ? `<span class="size-source-cond">${esc(z.condition)}</span>` : ""}
              </a>`).join("")}
          </div>
        </details>`).join("")}
    </div>` : ""}

    ${priceLadder(m)}

    ${buyLinks(m)}

    <h4>Signal breakdown</h4>
    <div class="bars">
      ${bar("Hype", m.hype, true)}
      ${bar("Search", searchPct)}
      ${bar("Resale", resalePct)}
      ${bar("Buzz", m.buzz)}
      ${bar("Mood", sentPct)}
    </div>

    ${regionList(m)}

    ${m.buzz != null ? `
    <h4>Buzz breakdown</h4>
    <div class="social-summary">
      <b>${Math.round(m.buzz)}</b><span class="of">/ 100 · how much it's talked about vs. other shoes</span>
      ${m.buzz_momentum != null ? `<span class="delta ${deltaClass(m.buzz_momentum)}" style="margin-left:auto" title="Mentions (stories, videos, posts) vs. the 14 days before">${arrow(m.buzz_momentum)} ${fmtSigned(m.buzz_momentum, "%")}</span>` : ""}
    </div>
    <div class="platform-list">
      ${(() => {
        const p = m.buzz_parts || {};
        const row = (name, val) => `<div class="platform-row">
          <span class="platform-name">${name}</span><span class="platform-val">${val}</span></div>`;
        return row("Press", p.outlets ? `${p.outlets} outlet${p.outlets === 1 ? "" : "s"} · ${p.articles} stor${p.articles === 1 ? "y" : "ies"}` : "—")
          + row("YouTube", p.videos ? `${p.video.toLocaleString()} views on ${p.videos} new video${p.videos === 1 ? "" : "s"}` : "—")
          + row("Bluesky, Reddit, Mastodon", p.posts ? `${p.posts} post${p.posts === 1 ? "" : "s"}` : "—");
      })()}
    </div>
    <p class="sheet-note">Last 14 days. Each kind of talk is ranked against every tracked shoe, then blended: press 40%, YouTube 35%, posts 25%.</p>` : ""}

    ${m.sent_summary ? `
    <h4>Community pulse</h4>
    <div class="pulse">
      <div class="pulse-pct ${m.sent_summary.positive_pct >= 50 ? "up" : "down"}">${m.sent_summary.positive_pct}%<span>positive</span></div>
      <div class="pulse-notes">
        <div>${m.sent_summary.posts} scored posts</div>
        ${m.sent_summary.praise ? `<div>Praised for <b>${esc(m.sent_summary.praise)}</b></div>` : ""}
        ${m.sent_summary.complaint ? `<div>Top complaint: <b>${esc(m.sent_summary.complaint)}</b></div>` : ""}
        ${m.audience_lean ? `<div title="Inferred from this shoe's mix of platforms (YouTube, Bluesky), each weighted by its own well-documented audience skew — not measured, and never an exact age.">Audience: <b>${esc(m.audience_lean.label)}</b> <span class="al-range">(${esc(m.audience_lean.range)}, inferred)</span></div>` : ""}
      </div>
    </div>` : ""}

    ${(m.press && m.press.length) ? `
    <h4>In the press</h4>
    <div class="press-count">${m.press_14d
      ? `<b>${m.press_14d}</b> stor${m.press_14d === 1 ? "y" : "ies"} in 14 days${m.press_outlets > 1 ? ` · ${m.press_outlets} outlets` : ""}${m.press_momentum != null ? ` · <span class="delta ${deltaClass(m.press_momentum)}">${arrow(m.press_momentum)} ${fmtSigned(m.press_momentum, "%")} coverage</span>` : ""}${m.press_event && m.press_event !== "coverage" ? ` · mostly ${EVENT_LABELS[m.press_event] || m.press_event}` : ""}`
      : `Latest coverage — live via Google News &amp; sneaker-press RSS`}</div>
    <div class="press-list">
      ${m.press.map((p) => `<a class="press-row" href="${esc(p.url)}" target="_blank" rel="noopener">
        <span class="press-title">${esc(p.title)}</span>
        <span class="press-meta">${esc(p.source || "Google News")} · ${p.published}${p.event && p.event !== "coverage" ? ` <i class="press-tag pt-${p.event}">${EVENT_LABELS[p.event] || p.event}</i>` : ""}</span>
      </a>`).join("")}
    </div>` : ""}

    ${(m.competitors && m.competitors.length) ? `
    <h4>Competing for the same shelf</h4>
    <p class="comp-note">Closest rivals by category and retail price — not a
      measured substitution signal, just what else occupies this price tier.</p>
    <div class="comp-list">
      ${m.competitors.map((c) => `
        <button class="comp-row" data-slug="${c.slug}">
          <span class="comp-name">${esc(c.name)}<i>${esc(c.brand)}</i></span>
          <span class="comp-hype">${c.hype ?? "—"}<b>hype</b></span>
          <span class="comp-price">$${c.retail}</span>
          <span class="comp-stock">${c.stores_stocking ?? 0}/${DATA.stats.boutiques} boutiques${c.sellout_rate != null ? ` · ${Math.round(c.sellout_rate * 100)}% sold out` : ""}</span>
        </button>`).join("")}
    </div>` : ""}

    <h4>Marketing readout</h4>
    <div class="sheet-insight">${esc(m.insight) || "No insight available."}</div>

    <h4>Demand &amp; 30-day forecast</h4>
    ${outlookNote(m)}
    ${demandChart(m)}

    <h4>Resale ${(m.resale_series || {}).stockx?.length ? "· StockX vs eBay" : "· live eBay asks"}${m.price_outlook && m.price_outlook.ok ? " · 30-day forecast" : ""}</h4>
    ${resaleChart(m)}
    <div class="legend">
      ${(m.resale_series || {}).stockx?.length ? `<span><i style="background:var(--stockx)"></i>StockX</span>` : ""}
      ${(m.resale_series || {}).ebay?.length ? `<span><i style="background:var(--ebay)"></i>eBay median ask</span>` : ""}
      ${m.price_outlook && m.price_outlook.ok ? `<span><i style="background:var(--ink-2)"></i>Predicted price</span>` : ""}
      <span><i style="background:var(--ink-3)"></i>Retail $${m.retail ?? "—"}</span>
    </div>
  `;
  if (m.has_360) init360(m.slug, $("#sheet-360"));
  if (m.size_demand && DATA.sizes) wireSizeChart($("#sheet-sizes"), sizeTipForShoe(m));
  $("#sheet").classList.add("on");
  $("#sheet").setAttribute("aria-hidden", "false");
  $("#sheet-backdrop").classList.add("on");
  $(".sheet-close").onclick = () => closeSheet();
  $$(".comp-row").forEach((el) => (el.onclick = () => openSheet(el.dataset.slug)));
  setBackgroundInert(true);
  SHEET_OPENER = document.activeElement;
  $("#sheet").focus();
  requestAnimationFrame(() =>
    $$("#sheet .bar-fill").forEach((f) => (f.style.width = f.dataset.w + "%")));

  if (!opts.fromPopstate) {
    if (opts.replace) {
      history.replaceState({ sheet: slug }, "", "#shoe-" + slug);
      SHEET_PUSHED = false;
    } else {
      history.pushState({ sheet: slug }, "", "#shoe-" + slug);
      SHEET_PUSHED = true;
    }
  }
}

/* ---------------- SVG charts ---------------- */
const shortDate = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const clampX = (x, halfW, W) => Math.min(Math.max(x, halfW + 2), W - halfW - 2);

function demandChart(m) {
  const hist = m.trend || [], fc = m.forecast || [];
  if (!hist.length) return "<p style='color:var(--ink-3)'>No data.</p>";
  const W = 500, H = 190, L = 6, R = 6, T = 20, B = 24;
  const all = [...hist.map((p) => p.v), ...fc.map((p) => p.v), ...fc.map((p) => p.hi)];
  const max = Math.max(...all, 10), n = hist.length + fc.length;
  const X = (i) => L + (i / (n - 1)) * (W - L - R);
  const Y = (v) => T + (1 - v / max) * (H - T - B);
  const hp = hist.map((p, i) => `${X(i)},${Y(p.v)}`);
  const area = `${L},${Y(0)} ${hp.join(" ")} ${X(hist.length - 1)},${Y(0)}`;
  const fcLine = fc.map((p, i) => `${X(hist.length + i)},${Y(p.v)}`);
  const band = [
    ...fc.map((p, i) => `${X(hist.length + i)},${Y(p.hi)}`),
    ...fc.map((p, i) => `${X(hist.length + fc.length - 1 - i)},${Y(p.lo)}`),
  ].join(" ");
  const lastHist = hist[hist.length - 1].v;
  const seamX = X(hist.length - 1), seamY = Y(lastHist);
  const seam = `${seamX},${seamY} `;

  // real numbers: y-axis top/bottom, a "today" callout, and the forecast peak
  const yAxis = `
    <text x="${L}" y="${T - 7}" class="ax-lab">${Math.round(max)}</text>
    <text x="${L}" y="${H - B + 12}" class="ax-lab">0</text>`;
  const todayLab = `
    <circle cx="${seamX}" cy="${seamY}" r="2.6" fill="var(--ink)"/>
    <text x="${clampX(seamX, 20, W)}" y="${Math.max(seamY - 8, 12)}" text-anchor="middle"
      class="ax-val" style="fill:var(--ink)">${Math.round(lastHist)}</text>`;
  let peakLab = "";
  if (fc.length) {
    const peakIdx = fc.reduce((best, p, i) => (p.v > fc[best].v ? i : best), 0);
    const peak = fc[peakIdx];
    const px = X(hist.length + peakIdx), py = Y(peak.v);
    peakLab = `
      <circle cx="${px}" cy="${py}" r="3" fill="var(--acid-ink)" stroke="var(--paper)" stroke-width="1.5"/>
      <text x="${clampX(px, 30, W)}" y="${Math.max(py - 9, 12)}" text-anchor="middle"
        class="ax-val" style="fill:var(--acid-ink)">${Math.round(peak.v)} · ${shortDate(peak.d)}</text>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <polygon points="${area}" fill="var(--acid)" opacity=".18"/>
    <polyline points="${hp.join(" ")}" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round"/>
    <polygon points="${band}" fill="var(--ink)" opacity=".07"/>
    <polyline points="${seam}${fcLine.join(" ")}" fill="none" stroke="var(--ink-2)" stroke-width="2" stroke-dasharray="3 3"/>
    ${yAxis}${todayLab}${peakLab}
  </svg>`;
}

function resaleChart(m) {
  const rs = m.resale_series || {}, sx = rs.stockx || [], eb = rs.ebay || [];
  const fc = (m.price_outlook && m.price_outlook.ok) ? (m.resale_forecast || []) : [];
  if (!sx.length && !eb.length) return "<p style='color:var(--ink-3)'>No resale data.</p>";
  const W = 500, H = 170, L = 6, R = 6, T = 20, B = 22;
  const vals = [...sx, ...eb].map((p) => p.v).concat(m.retail || [])
    .concat(fc.flatMap((p) => [p.v, p.lo, p.hi]));
  const min = Math.min(...vals) * 0.96, max = Math.max(...vals) * 1.04;
  const Y = (v) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);

  // StockX and eBay share one time axis (both are the same daily window when
  // both exist), and the forecast tail extends that same axis past the end of
  // eBay's history — same seam pattern as demandChart. Sharing the axis (not
  // giving StockX its own independent one) keeps its end-label from drifting
  // out to the far-right edge and colliding with the forecast's callout.
  const total = Math.max(sx.length, eb.length + fc.length, 2);
  const X = (i) => L + (i / (total - 1)) * (W - L - R);

  const ebPts = eb.map((p, i) => [X(i), Y(p.v)]);
  const sxPts = sx.map((p, i) => [X(i), Y(p.v)]);
  const fcPts = fc.map((p, i) => [X(eb.length + i), Y(p.v)]);

  const poly = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const line = (pts, color) => pts.length
    ? `<polyline points="${poly(pts)}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`
    : "";
  // last-point value callout, offset up/down so eBay+StockX labels don't collide
  const endLabel = (pts, arr, color, dy) => {
    if (!pts.length) return "";
    const [x, y] = pts[pts.length - 1];
    return `<text x="${clampX(x, 22, W)}" y="${Math.max(y + dy, 12)}" text-anchor="middle"
      class="ax-val" style="fill:${color}">$${Math.round(arr[arr.length - 1].v)}</text>`;
  };
  let retailY = null;
  if (m.retail) retailY = Y(m.retail);
  let area = "";
  if (ebPts.length) {
    const p = poly(ebPts);
    area = `<defs><linearGradient id="rc-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--ebay)" stop-opacity=".16"/>
        <stop offset="100%" stop-color="var(--ebay)" stop-opacity="0"/>
      </linearGradient></defs>
      <polygon points="${ebPts[0][0].toFixed(1)},${H - B} ${p} ${ebPts[ebPts.length - 1][0].toFixed(1)},${H - B}" fill="url(#rc-grad)"/>`;
  }

  // Forecast continuation: dashed line + shaded uncertainty band, seamed onto
  // the last real eBay point — same visual language as the demand chart.
  let fcSvg = "";
  if (fcPts.length && ebPts.length) {
    const seam = ebPts[ebPts.length - 1];
    const seamed = [seam, ...fcPts];
    const dashed = poly(seamed);
    const bandTop = seamed.map(([x], i) =>
      `${x.toFixed(1)},${Y(i === 0 ? eb[eb.length - 1].v : fc[i - 1].hi).toFixed(1)}`);
    const bandBottom = seamed.map(([x], i) =>
      `${x.toFixed(1)},${Y(i === 0 ? eb[eb.length - 1].v : fc[i - 1].lo).toFixed(1)}`).reverse();
    const last = fcPts[fcPts.length - 1];
    const { lo: predLo, hi: predHi } = fc[fc.length - 1];
    const estColor = m.resale_forecast_estimated ? "#9a6a00" : "var(--acid-ink)";
    const estTag = m.resale_forecast_estimated ? " (est.)" : "";
    fcSvg = `
      <polygon points="${[...bandTop, ...bandBottom].join(" ")}" fill="var(--ink)" opacity=".07"/>
      <polyline points="${dashed}" fill="none" stroke="var(--ink-2)" stroke-width="2" stroke-dasharray="3 3"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${estColor}" stroke="var(--paper)" stroke-width="1.5"/>
      <text x="${clampX(last[0], 40, W)}" y="${Math.max(last[1] - 9, 12)}" text-anchor="middle"
        class="ax-val" style="fill:${estColor}">$${Math.round(predLo)}–${Math.round(predHi)}${estTag}</text>`;
  }

  const yAxis = `
    <text x="${L}" y="${T - 7}" class="ax-lab">$${Math.round(max)}</text>
    <text x="${L}" y="${H - B + 12}" class="ax-lab">$${Math.round(min)}</text>`;
  // Anchored at the LEFT end of its own full-width reference line — the right
  // edge is already claimed by the forecast's predicted-range callout when
  // one exists, and the two were landing on top of each other.
  const retailLab = retailY != null
    ? `<text x="${L}" y="${retailY - 4}" text-anchor="start" class="ax-lab">RETAIL $${m.retail}</text>` : "";

  // End-label offsets: push whichever point sits higher on the chart further
  // up, and whichever sits lower further down, so the two labels separate
  // instead of drifting toward each other when the two prices happen to be
  // close together.
  let ebDy = -8, sxDy = -8;
  if (ebPts.length && sxPts.length) {
    const ebY0 = ebPts[ebPts.length - 1][1], sxY0 = sxPts[sxPts.length - 1][1];
    [ebDy, sxDy] = ebY0 <= sxY0 ? [-10, 14] : [14, -10];
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    ${area}
    ${retailY != null ? `<line x1="${L}" x2="${W - R}" y1="${retailY}" y2="${retailY}" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="4 4"/>` : ""}
    ${line(ebPts, "var(--ebay)")}
    ${line(sxPts, "var(--stockx)")}
    ${fcSvg}
    ${yAxis}${retailLab}
    ${endLabel(ebPts, eb, "var(--ebay)", ebDy)}
    ${endLabel(sxPts, sx, "var(--stockx)", sxDy)}
  </svg>`;
}

/* ---------------- release calendar ---------------- */
const DR_WEEKDAY = { weekday: "short" }, DR_MD = { month: "short", day: "numeric" };
const drDate = (iso) => new Date(iso + "T12:00:00");
function dropWhen(e) {
  const d = drDate(e.date);
  return e.precision === "month"
    ? d.toLocaleDateString("en-US", { month: "long", year: "numeric" }) + " (date TBA)"
    : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
const drDays = (iso) => Math.round((drDate(iso) - drDate(new Date().toISOString().slice(0, 10))) / 864e5);
function dropRow(e) {
  const m = e.slug && DATA.models.find((x) => x.slug === e.slug);
  const d = drDate(e.date), soon = e.precision === "day" && drDays(e.date) >= 0 && drDays(e.date) <= 7;
  const outlets = e.links.map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${esc(l.source)}</a>`);
  return `<div class="dr-row">
    <div class="dr-date${soon ? " soon" : ""}">${e.precision === "month"
      ? `<span>${d.toLocaleDateString("en-US", { month: "short" })}</span><b>TBA</b>`
      : `<span>${d.toLocaleDateString("en-US", DR_WEEKDAY)}</span><b>${d.getDate()}</b><span>${d.toLocaleDateString("en-US", { month: "short" })}</span>`}</div>
    <div class="dr-main">
      <div class="dr-name">${esc(e.name)}</div>
      ${e.predicted_resale ? `<div class="dr-pred">Predicted release-week resale <b>$${e.predicted_resale.low}–$${e.predicted_resale.high}</b></div>` : ""}
      <div class="dr-meta">${esc(e.brand)}${e.price ? ` · <b>$${e.price}</b> retail` : " · price not announced"}
        · reported by ${outlets.slice(0, 3).join(", ")}${outlets.length > 3 ? ` +${outlets.length - 3}` : ""}</div>
    </div>
    ${m ? `<button class="dr-idx" data-slug="${m.slug}">${m.name === e.name ? "" : esc(m.name) + " · "}Hype ${m.hype ?? "—"} →</button>` : ""}
  </div>`;
}
let DR_WHEN = "all";
function renderDrops() {
  const box = $("#dr-list");
  if (!box) return;
  const all = DATA.releases || [];
  const sel = $("#dr-brand");
  if (sel && !sel.options.length) {
    const brands = [...new Set(all.map((e) => e.brand))].sort((a, b) => a.localeCompare(b));
    sel.innerHTML = `<option value="">All brands</option>` + brands.map((b) => `<option>${esc(b)}</option>`).join("");
    sel.onchange = renderDrops;
    $$("#dr-when button").forEach((b) => (b.onclick = () => {
      DR_WHEN = b.dataset.when;
      $$("#dr-when button").forEach((x) => x.classList.toggle("on", x === b));
      renderDrops();
    }));
  }
  const dm = DATA.drop_model, dmEl = $("#dr-model");
  if (dm && dmEl) dmEl.innerHTML = dm.ready
    ? `Predicted resale is shown as a range. The model is tested on ${dm.graded} past drops (error ${Math.round(dm.improvement * 100)}% lower than a simple guess)${dm.track_record ? `; ${dm.track_record.hits} of ${dm.track_record.graded} frozen predictions landed in range` : ""}.`
    : `<b>Resale predictions: collecting data.</b> We record every drop's eBay prices from release week on, and predictions
       switch on once the model has been tested on ${dm.needed} released drops and clearly beats a simple guess
       (${dm.graded} of ${dm.needed} so far · ${dm.tracked} drops tracked).`;
  const brand = sel ? sel.value : "";
  const horizon = { all: 1e9, week: 7, month: 30 }[DR_WHEN];
  const list = all.filter((e) => !brand || e.brand === brand);
  const past = list.filter((e) => e.precision === "day" && drDays(e.date) < 0);
  const up = list.filter((e) => !(e.precision === "day" && drDays(e.date) < 0) && drDays(e.date) <= horizon);
  if (!list.length) { box.innerHTML = `<p class="bq-empty">No drops found yet — the calendar fills in nightly.</p>`; return; }
  const groups = {};
  up.forEach((e) => {
    const k = e.precision === "month" ? drDate(e.date).toLocaleDateString("en-US", { month: "long", year: "numeric" }) + " · date TBA"
      : drDays(e.date) <= 0 ? "Today" : drDays(e.date) <= 7 ? "This week" : drDate(e.date).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    (groups[k] = groups[k] || []).push(e);
  });
  box.innerHTML = Object.entries(groups).map(([k, es]) =>
      `<h3 class="dr-h">${esc(k)}<small>${es.length} drop${es.length === 1 ? "" : "s"}</small></h3>${es.map(dropRow).join("")}`).join("")
    + (past.length && DR_WHEN === "all" ? `<h3 class="dr-h">Just dropped<small>last 7 days</small></h3>${past.slice().reverse().map(dropRow).join("")}` : "")
    + (!up.length ? `<p class="bq-empty">Nothing in this window yet.</p>` : "");
  $$("#dr-list .dr-idx").forEach((b) => (b.onclick = () => openSheet(b.dataset.slug)));
}
function renderHomeDrops() {
  const sec = $("#home-drops");
  if (!sec) return;
  const next = (DATA.releases || []).filter((e) => e.precision === "day" && drDays(e.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date) || b.outlets - a.outlets).slice(0, 5);
  if (!next.length) return;
  sec.classList.remove("empty");
  $("#hd-list").innerHTML = next.map(dropRow).join("");
  $$("#hd-list .dr-idx").forEach((b) => (b.onclick = () => openSheet(b.dataset.slug)));
}

/* ---------------- 30-day outlook (insights/outlook.py) ----------------
   Only calls whose kind passed the walk-forward test are in the data: today
   that's "likely to cool" (searches falling vs. other shoes next month). */
function outlookTrack(side) {
  const o = (DATA.outlook_model || {})[side];
  return o && o.calls ? { pct: Math.round((o.right / o.calls) * 100), calls: o.calls } : null;
}
function outlookNote(m, cls = "ol-note") {
  const o = m.outlook30;
  if (!o) return "";
  const tr = outlookTrack(o.label);
  const what = `Google searches likely to ${o.label === "cool" ? "cool" : "rise"}, compared with other shoes`;
  return `<p class="${cls}"><b>Next 30 days:</b> ${what}.${tr ? ` In testing on past months, ${tr.pct}% of these calls
    were right (${tr.calls.toLocaleString("en-US")} calls; a coin flip is 50%).` : ""}</p>`;
}
function renderNextMonth() {
  const el = $("#nm-body");
  if (!el) return;
  const st = DATA.signal_backtest || {}, om = DATA.outlook_model || {};
  const d = (st.outcomes || {}).demand || {}, r = (st.outcomes || {}).resale || {};
  if (!Object.keys(d).length) { el.innerHTML = ""; return; }
  const names = { level: "Search level", growth: "Search growth", resale: "Resale price", buzz: "Social buzz",
                  mood: "Mood", score: "The Hype Score itself" };
  const word = (x) => x == null ? "—" : x.ic >= 0.05 && (x.t || 0) >= 2 ? `<b>Yes</b> (${x.ic.toFixed(2)})`
    : x.ic <= -0.05 && (x.t || 0) <= -2 ? `The opposite (${x.ic.toFixed(2)})` : `Not reliably (${x.ic.toFixed(2)})`;
  const rows = ["level", "growth", "resale", "buzz", "mood", "score"].filter((k) => d[k] || r[k]).map((k) =>
    `<tr><td>${names[k]}</td><td>${word(d[k])}</td><td>${word(r[k])}</td></tr>`).join("");
  const cool = om.cool, rise = om.rise;
  el.innerHTML = `
    <h3 class="nm-h">And next month?</h3>
    <p class="section-sub">The Hype Score says how hot a shoe is <em>now</em>. We also tested whether each of its parts
      predicts a shoe getting hotter over the next ${st.horizon_days || 30} days than the other shoes, on
      ${st.test_days} weekly snapshots of past data (${st.first} to ${st.last}), using only what was known on each day.</p>
    <table class="bq-table nm-table"><thead><tr><th>Signal</th><th>Predicts more Google searches?</th>
      <th>Predicts a higher eBay price?</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="bt-note">Numbers are rank correlations across shoes (0 = no signal, +0.1 = useful, negative = the opposite).
      "Yes" needs +0.05 or more and a t-stat of 2+. eBay price history is short (${(r.resale || {}).days || 0} test weeks),
      so read that column as early. Plainly: hype spikes fade, and high resale premiums tend to cool.</p>
    ${om.live ? `<div class="nm-ol">
      <h3 class="nm-h">The 30-day outlook</h3>
      <p class="section-sub">So we trained a separate model on those same readings to flag next month's direction, and
        tested it honestly: each week predicted only from weeks whose result was already known.</p>
      <div class="bt-foot">
        <span><b>${cool ? Math.round(cool.right / cool.calls * 100) : "—"}%</b> of "likely to cool" calls right
          (${cool ? cool.calls.toLocaleString("en-US") : 0} calls)</span>
        <span><b>${rise ? Math.round(rise.right / rise.calls * 100) : "—"}%</b> of "likely to rise" calls right${rise && !rise.live ? " — no better than chance, so not shown" : ""}</span>
        <span><b>${om.test_weeks}</b> test weeks · a coin flip is 50%</span>
      </div>
      <p class="bt-note">Shown on a shoe only for the kinds of calls that beat a coin flip in testing (t-stat 2+ over
        12+ weeks). Today that's <b>${[cool && cool.live ? "cooling" : null, rise && rise.live ? "rising" : null].filter(Boolean).join(" and ") || "none"}</b>.
        Re-tested every night. <a href="track-record.html" data-page="track-record">See every call →</a></p></div>` : ""}`;
}

/* ---------------- track record: every cooling call, checked ---------------- */
/* ---------- size analytics ----------
   Which sizes sell, from in-stock -> sold-out flips at tracked shops
   (solesight/insights/sizes.py). One bar per size, 4-15. HTML bars like the
   track record chart, so labels stay sharp at any width. */
const SZ_CORE = Array.from({ length: 23 }, (_, i) => String(4 + i / 2));
const szPct = (v) => v == null ? "—" : `${Math.round(v * 100)}%`;
const szFmtD = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const szRange = (hot) => {
  if (!hot || !hot.length) return "";
  const f = hot.map(Number);
  const run = f.every((v, i) => !i || v - f[i - 1] === 0.5);
  return run && f.length > 2 ? `${hot[0]}–${hot[hot.length - 1]}` : hot.length === 1 ? hot[0]
    : `${hot.slice(0, -1).join(", ")} and ${hot[hot.length - 1]}`;
};

// rows: [{size, value, ref?, tip}] for sizes 4-15; value/ref are shares (0-1)
function sizeChart(rows, label, refLabel) {
  const by = Object.fromEntries(rows.map((r) => [r.size, r]));
  const top = Math.max(0.05, ...rows.map((r) => Math.max(r.value || 0, r.ref || 0)));
  const max = Math.ceil(top * 20) / 20;                  // round up to a 5% step
  const bars = SZ_CORE.map((z, i) => {
    const r = by[z];
    const v = r && r.value ? r.value / max : 0;
    const ref = r && r.ref != null ? r.ref / max : null;
    return `<div class="sz-bar${z.endsWith(".5") ? " half" : ""}" data-size="${z}" tabindex="${r ? 0 : -1}"
        ${r ? `aria-label="Size ${z}: ${szPct(r.value)}"` : `aria-hidden="true"`}>
      <span style="height:${(v * 100).toFixed(1)}%"></span>
      ${ref != null ? `<i class="sz-ref" style="bottom:${(ref * 100).toFixed(1)}%"></i>` : ""}</div>`;
  }).join("");
  const xl = SZ_CORE.filter((z) => !z.includes(".")).map((z) =>
    `<span style="left:${((SZ_CORE.indexOf(z) + 0.5) / SZ_CORE.length * 100).toFixed(2)}%">${z}</span>`).join("");
  return `<div class="sz-chart" role="img" aria-label="${esc(label)}">
      <div class="sz-y"><span style="bottom:100%">${szPct(max)}</span><span style="bottom:50%">${+(max * 50).toFixed(1)}%</span><span style="bottom:0">0%</span></div>
      <div class="sz-plot">${bars}</div>
      <div class="sz-x">${xl}</div>
      <div class="tr-tip sz-tip" hidden></div>
    </div>
    <p class="tr-cap sz-cap">${refLabel
      ? `<span class="sz-key"><i class="sw-bar"></i>${esc(label)}</span><span class="sz-key"><i class="sw-ref"></i>${esc(refLabel)}</span>`
      : esc(label)} · US men's sizes</p>`;
}

function wireSizeChart(root, tipFor) {
  const box = root && root.querySelector(".sz-chart");
  if (!box) return;
  const tip = box.querySelector(".sz-tip");
  box.querySelectorAll(".sz-bar[tabindex='0']").forEach((g) => {
    const show = () => {
      tip.innerHTML = tipFor(g.dataset.size);
      tip.hidden = false;
      const r = box.getBoundingClientRect(), gr = g.getBoundingClientRect();
      tip.style.left = `${Math.min(Math.max(gr.left - r.left + gr.width / 2, 90), r.width - 90)}px`;
      g.classList.add("on");
    };
    const hide = () => { tip.hidden = true; g.classList.remove("on"); };
    g.addEventListener("mouseenter", show);
    g.addEventListener("mouseleave", hide);
    g.addEventListener("focus", show);
    g.addEventListener("blur", hide);
    g.addEventListener("touchstart", show, { passive: true });
  });
}

function sizeSection(m) {
  const sd = m.size_demand, mk = DATA.sizes;
  if (!sd || !mk || !mk.sizes || !mk.sizes.length) return "";
  const since = mk.since ? szFmtD(mk.since) : null;
  const marketHot = szRange(mk.hot);
  const rows = sd.sizes.filter((r) => SZ_CORE.includes(r.size));
  const own = sd.own_curve;
  const chartRows = own
    ? rows.map((r) => ({ size: r.size, value: r.sales_share, ref: r.typical_sales_share }))
    : mk.sizes.map((r) => ({ size: r.size, value: r.sales_share }));
  const lead = own
    ? `<b>Size${sd.hot.length === 1 ? "" : "s"} ${szRange(sd.hot)}</b> sell out most:
       ${szPct(sd.sizes.filter((r) => sd.hot.includes(r.size)).reduce((a, r) => a + (r.sales_share || 0), 0))}
       of this shoe's ${sd.sellouts} sell-outs at tracked shops${since ? ` since ${since}` : ""}.`
    : `Not enough sales yet to rank this shoe's sizes (${sd.sellouts} sell-out${sd.sellouts === 1 ? "" : "s"}${since ? ` since ${since}` : ""};
       it takes ${mk.min_sales}). The chart shows all shoes${marketHot ? `, where sizes ${marketHot} sell most` : ""}.`;
  const table = `<details class="tr-table"><summary>Size by size</summary>
    <table class="bq-table"><thead><tr><th>Size</th><th class="num">Sell-outs</th><th class="num">Share</th>
      <th class="num">Sold out now</th><th class="num">eBay ask</th></tr></thead>
    <tbody>${sd.sizes.map((r) => `<tr><td>${r.size}</td><td class="num">${r.sellouts}</td>
      <td class="num">${r.sales_share != null ? szPct(r.sales_share) : "—"}</td>
      <td class="num">${r.shops ? `${r.out} of ${r.shops} shops` : "—"}</td>
      <td class="num">${r.ask ? "$" + r.ask : "—"}</td></tr>`).join("")}</tbody></table></details>`;
  return `<h4>Which sizes sell</h4>
    <p class="size-note">${lead}</p>
    <div class="sz-wrap" id="sheet-sizes">${sizeChart(chartRows,
      own ? "Share of this shoe's sell-outs" : "Share of all sell-outs, every shoe",
      own ? "All shoes" : null)}</div>
    ${table}`;
}

function sizeTipForShoe(m) {
  const by = Object.fromEntries(m.size_demand.sizes.map((r) => [r.size, r]));
  const mk = Object.fromEntries(((DATA.sizes || {}).sizes || []).map((r) => [r.size, r]));
  return (z) => {
    const r = by[z], t = mk[z] || {};
    if (!m.size_demand.own_curve) {
      return `<b>Size ${z}</b><br>${szPct(t.sales_share)} of all sell-outs${r && r.shops ? `<br>This shoe: sold out at ${r.out} of ${r.shops} shops` : ""}`;
    }
    if (!r) return `<b>Size ${z}</b><br>No tracked shop lists it`;
    return `<b>Size ${z}</b><br>${r.sellouts} sell-out${r.sellouts === 1 ? "" : "s"} (${szPct(r.sales_share)}; all shoes ${szPct(r.typical_sales_share)})
      ${r.shops ? `<br>Sold out at ${r.out} of ${r.shops} shops now` : ""}${r.ask ? `<br>eBay ask $${r.ask}` : ""}`;
  };
}

function renderSizes() {
  const el = $("#sz-market");
  if (!el) return;
  const mk = DATA.sizes;
  if (!mk || !mk.sizes || !mk.sellouts) {
    el.innerHTML = `<p class="bt-note">Size data appears once tracked shops have a few nights of sell-outs to count.</p>`;
    return;
  }
  const by = Object.fromEntries(mk.sizes.map((r) => [r.size, r]));
  const hotShare = mk.sizes.filter((r) => mk.hot.includes(r.size)).reduce((a, r) => a + r.sales_share, 0);
  const core = mk.sizes.filter((r) => +r.size >= 8 && +r.size <= 12).reduce((a, r) => a + r.sales_share, 0);
  el.innerHTML = `
    <div class="bt-foot tr-head">
      <span><b>${szRange(mk.hot)}</b> the sizes that sell most (${szPct(hotShare)} of sell-outs)</span>
      <span><b>${szPct(core)}</b> of sell-outs are sizes 8–12</span>
      <span><b>${mk.sellouts.toLocaleString("en-US")}</b> sell-outs counted${mk.since ? ` since ${szFmtD(mk.since)}` : ""}</span>
    </div>
    ${sizeChart(mk.sizes.map((r) => ({ size: r.size, value: r.sales_share })), "Share of all sell-outs, every shoe")}
    <details class="tr-table"><summary>Size by size</summary>
      <table class="bq-table"><thead><tr><th>Size</th><th class="num">Sell-outs</th><th class="num">Share</th><th class="num">Sold out now</th></tr></thead>
      <tbody>${mk.sizes.map((r) => `<tr><td>${r.size}</td><td class="num">${r.sellouts}</td><td class="num">${szPct(r.sales_share)}</td>
        <td class="num">${r.out_share != null ? `${szPct(r.out_share)} of ${r.shops} listings` : "—"}</td></tr>`).join("")}</tbody></table></details>
    <p class="bt-note"><b>How it's counted:</b> a sell-out is a size that a tracked shop listed in stock and then as sold out at
      its next reading, within ${3} days. That's a strong sign of a sale, not proof of one: shops also hide sizes.
      Women's-only and kids' listings are left out, and unisex labels like "M 9.5 / W 11" count as the men's size.
      Big sizes are sold out more often (shops stock one pair of a 14), so "sold out now" alone doesn't mean popular.</p>`;
  wireSizeChart(el, (z) => {
    const r = by[z];
    return `<b>Size ${z}</b><br>${r.sellouts} sell-outs (${szPct(r.sales_share)})${r.out_share != null ? `<br>Sold out now: ${szPct(r.out_share)} of listings` : ""}`;
  });
}

function renderTrackRecord() {
  const el = $("#tr-body");
  if (!el) return;
  const tr = DATA.track_record;
  if (!tr || !tr.test || !tr.test.calls) {
    el.innerHTML = `<p class="bt-note">The track record appears once the 30-day outlook has enough tested weeks.</p>`;
    return;
  }
  const name = (slug) => (DATA.models.find((m) => m.slug === slug) || {}).name
    || slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const fmtD = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const pctTxt = (v) => v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;
  const t = tr.test, live = tr.live || {};
  const rate = t.calls ? Math.round(t.right / t.calls * 100) : 0;

  // weekly hit rate: one bar per test week, 50% coin-flip line (HTML bars, so
  // labels stay sharp at any width)
  const n = t.weekly.length;
  const bars = t.weekly.map((w, i) => {
    const v = w.calls ? w.right / w.calls : 0;
    return `<div class="tr-bar" data-i="${i}" tabindex="0" aria-label="Week of ${fmtD(w.week)}: ${w.right} of ${w.calls} right">
      <span style="height:${(v * 100).toFixed(1)}%"></span></div>`;
  }).join("");
  const xl = [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i)
    .map((i) => `<span style="left:${((i + 0.5) / n * 100).toFixed(2)}%">${fmtD(t.weekly[i].week)}</span>`).join("");
  const chart = `<div class="tr-chart" role="img" aria-label="Share of cooling calls right each test week">
    <div class="tr-y"><span style="bottom:100%">100%</span><span style="bottom:50%">50%</span><span style="bottom:0">0%</span></div>
    <div class="tr-plot">${bars}<div class="tr-coin" aria-hidden="true"></div></div>
    <div class="tr-x">${xl}</div>
    <div class="tr-tip" hidden></div>
  </div>
  <p class="tr-cap">Share of the week's cooling calls that came true · dashed line = a coin flip (50%)</p>`;

  const weeks = (tr.recent_weeks || []).map((w) => {
    const right = w.calls.filter((c) => c.hit).length;
    return `<div class="tr-week">
      <div class="tr-week-h"><b>Called ${fmtD(w.week)}</b><span>${right} of ${w.calls.length} right · typical shoe's searches ${pctTxt(w.median)}</span></div>
      <div class="tr-calls">${w.calls.map((c) => `<span class="tr-call ${c.hit ? "ok" : "miss"}" title="Google searches over the next ${tr.horizon_days} days: ${pctTxt(c.change)}">
        <i aria-hidden="true">${c.hit ? "✓" : "✗"}</i>${esc(name(c.slug))} <em>${pctTxt(c.change)}</em><span class="sr">${c.hit ? "right" : "wrong"}</span></span>`).join("")}</div>
    </div>`;
  }).join("");

  const lc = (live.by_label || {}).cool;
  const liveBlock = !live.since
    ? `<p class="bt-note">Live logging starts the first night the outlook shows a call.</p>`
    : lc
      ? `<div class="bt-foot"><span><b>${Math.round(lc.right / lc.resolved * 100)}%</b> of live cooling calls right (${lc.right} of ${lc.resolved})</span>
          <span><b>${live.pending}</b> calls still inside their ${tr.horizon_days} days</span></div>
        <table class="bq-table tr-live"><thead><tr><th>Called</th><th>Shoe</th><th class="num">Searches, next ${tr.horizon_days} days</th><th class="num">Typical shoe</th><th>Result</th></tr></thead>
          <tbody>${live.recent.filter((c) => c.label === "cool").slice(0, 20).map((c) => `<tr><td>${fmtD(c.date)}</td><td>${esc(name(c.slug))}</td>
            <td class="num">${pctTxt(c.change)}</td><td class="num">${pctTxt(c.median)}</td><td>${c.hit ? "✓ right" : "✗ wrong"}</td></tr>`).join("")}</tbody></table>`
      : `<p class="bt-note">Logging every call shown on the site since <b>${fmtD(live.since)}</b>. ${live.pending} call${live.pending === 1 ? " is" : "s are"} waiting for their ${tr.horizon_days} days to pass; the first results come in <b>${live.next_due ? fmtD(live.next_due) : "soon"}</b>.</p>`;

  el.innerHTML = `
    <div class="bt-foot tr-head">
      <span><b>${rate}%</b> of cooling calls came true</span>
      <span><b>${t.right.toLocaleString("en-US")} of ${t.calls.toLocaleString("en-US")}</b> calls</span>
      <span><b>${t.weeks}</b> weeks tested (${fmtD(t.first)} – ${fmtD(t.last)})</span>
      <span><b>50%</b> a coin flip</span>
    </div>
    <p class="bt-note"><b>What counts as right:</b> each week the outlook names the third of shoes most likely to cool.
      A call is right when, over the next ${tr.horizon_days} days, that shoe's Google searches did worse than the typical
      (median) tracked shoe's. These are from the honest test: each week was called using only data from before it.</p>
    ${chart}
    <details class="tr-table"><summary>Weekly numbers</summary>
      <table class="bq-table"><thead><tr><th>Week</th><th class="num">Right</th><th class="num">Calls</th><th class="num">Share</th></tr></thead>
      <tbody>${t.weekly.slice().reverse().map((w) => `<tr><td>${fmtD(w.week)}</td><td class="num">${w.right}</td><td class="num">${w.calls}</td>
        <td class="num">${Math.round(w.right / w.calls * 100)}%</td></tr>`).join("")}</tbody></table></details>
    <h3 class="nm-h">Live, as published</h3>
    <p class="section-sub">The test above was run on past data. Since the outlook went live, every call shown on a shoe is
      logged the night it appears and scored ${tr.horizon_days} days later the same way.</p>
    ${liveBlock}
    <h3 class="nm-h">Recent calls</h3>
    <p class="section-sub">The latest tested weeks, shoe by shoe, with each shoe's Google search change over the following
      ${tr.horizon_days} days. −100% means searches fell below what Google reports.</p>
    ${weeks}`;

  const tip = el.querySelector(".tr-tip"), box = el.querySelector(".tr-chart");
  el.querySelectorAll(".tr-bar").forEach((g) => {
    const show = (ev) => {
      const w = t.weekly[+g.dataset.i];
      tip.innerHTML = `<b>Week of ${fmtD(w.week)}</b><br>${w.right} of ${w.calls} right (${Math.round(w.right / w.calls * 100)}%)`;
      tip.hidden = false;
      const r = box.getBoundingClientRect(), gr = g.getBoundingClientRect();
      const x = Math.min(Math.max(gr.left - r.left + gr.width / 2, 70), r.width - 70);
      tip.style.left = `${x}px`;
      g.classList.add("on");
    };
    const hide = () => { tip.hidden = true; g.classList.remove("on"); };
    g.addEventListener("mouseenter", show);
    g.addEventListener("mouseleave", hide);
    g.addEventListener("focus", show);
    g.addEventListener("blur", hide);
    g.addEventListener("touchstart", show, { passive: true });
  });
}
