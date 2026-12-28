/* SoleSight — the homepage's service sections (for shop owners).
 * Fills the live numbers from data.json (loaded by app.js as DATA) and the
 * "Get your free report" form.
 *
 * The form is a Tally form (tally.so). Put its ID (the part after tally.so/r/)
 * in TALLY_FORM_ID. Until then, the section points shops to Instagram DMs. */

const TALLY_FORM_ID = "";

function renderService() {
  if (!DATA) return;
  renderReportPreview();
  const st = DATA.stats || {};
  const sz = DATA.sizes || {};
  const tr = (DATA.track_record || {}).test || {};
  const fmtDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const rate = tr.calls ? Math.round((tr.right / tr.calls) * 100) : null;
  const listings = DATA.models.reduce((a, m) => a + (m.stores_stocking || 0), 0);

  $$(".n-models").forEach((el) => (el.textContent = st.models || DATA.models.length));

  const stats = [
    [st.models, "shoes tracked"],
    [st.boutiques, "sneaker shops checked every night"],
    [sz.sellouts ? sz.sellouts.toLocaleString() : null, `sizes sold out${sz.since ? " since " + fmtDay(sz.since) : ""}`],
    [listings ? listings.toLocaleString() : null, "listings at other shops"],
  ].filter(([v]) => v != null);
  const box = $("#svc-stats");
  if (box) box.innerHTML = stats.map(([v, t]) => `<div class="svc-stat"><b>${v}</b><span>${t}</span></div>`).join("");

  const sizes = $("#svc-sizes-copy");
  if (sizes && sz.sellouts)
    sizes.textContent = `Which sizes to restock and how many pairs, from ${sz.sellouts.toLocaleString()} sizes we've seen sell out` +
      ` at ${st.boutiques} shops${sz.since ? " since " + fmtDay(sz.since) : ""}.`;

  const pains = $$("#svc-pains .svc-pain-card p");
  if (pains.length === 3) {
    const rows = sz.sizes || [];
    const core = sz.sellouts ? rows.filter((r) => +r.size >= 8 && +r.size <= 12).reduce((a, r) => a + r.sellouts, 0) / sz.sellouts : null;
    const hot = [...rows].sort((a, b) => b.sellouts - a.sellouts).slice(0, 3).map((r) => r.size);
    if (core && hot.length)
      pains[0].innerHTML = `Of ${sz.sellouts.toLocaleString()} sizes we've seen sell out, <b>${Math.round(core * 100)}% were 8 to 12</b>,
        led by ${hot.join(", ")}.`;
    const cooling = DATA.models.filter((m) => m.stage === "cooling").length;
    if (cooling)
      pains[1].innerHTML = `<b>${cooling} of the ${DATA.models.length} shoes</b> we track are cooling off right now.`;
    if (listings)
      pains[2].innerHTML = `We check <b>${listings.toLocaleString()} listings at ${st.boutiques} shops</b> every night: price, stock and colorway.`;
  }

  const proof = $("#svc-proof");
  if (proof && rate != null) {
    const live = (DATA.track_record || {}).live || {};
    proof.innerHTML = `
      <div class="svc-proof-big"><b>${rate}%</b>
        <p>When it said a shoe would cool off over the next 30 days, it was right ${rate}% of the time
          (${tr.right.toLocaleString()} of ${tr.calls.toLocaleString()}), tested over ${tr.weeks} weeks of past data. Each call only used data from before it.</p></div>
      <div class="svc-proof-facts">
        <div><b>${tr.calls.toLocaleString()}</b><span>calls tested</span></div>
        <div><b>${tr.weeks}</b><span>weeks of past data</span></div>
        <div><b>${100 - rate}%</b><span>wrong, so treat it as a second opinion</span></div>
      </div>
      ${live.since ? `<p class="svc-proof-note">Live calls are logged from ${fmtDay(live.since)}` +
        `${live.next_due ? ` and graded from ${fmtDay(live.next_due)}` : ""}, right or wrong.</p>` : ""}`;
  }
  const acc = $("#svc-faq-acc");
  if (acc && rate != null)
    acc.innerHTML = `Tested on past data, ${rate}% of its "cooling off" calls came true (${tr.right.toLocaleString()} of ${tr.calls.toLocaleString()}).
      Live calls are graded on the
      <a href="track-record.html" data-page="track-record">track record</a> page.`;

  const form = $("#svc-form");
  if (form) {
    if (TALLY_FORM_ID) {
      form.innerHTML = `<iframe data-tally-src="https://tally.so/embed/${TALLY_FORM_ID}?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
        loading="lazy" width="100%" height="420" frameborder="0" title="Get your free report"></iframe>`;
      const s = document.createElement("script");
      s.src = "https://tally.so/widgets/embed.js";
      s.onload = () => window.Tally && window.Tally.loadEmbeds();
      document.body.appendChild(s);
    } else {
      form.innerHTML = `<form class="svc-dm" novalidate>
        <label>Store name<input name="store" autocomplete="organization" placeholder="Your store's name" required></label>
        <label>Store website<input name="site" type="url" inputmode="url" placeholder="yourstore.com" required></label>
        <label>City<input name="city" autocomplete="address-level2" placeholder="City, state"></label>
        <button class="btn btn-solid" type="submit">Get my free report</button>
        <p class="svc-dm-note">This copies your details and opens a DM to <b>@solesight_</b> on Instagram. Paste and send.</p>
      </form>`;
      form.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const store = (f.get("store") || "").trim(), site = (f.get("site") || "").trim(), city = (f.get("city") || "").trim();
        if (!store || !site) { e.target.querySelector(store ? '[name="site"]' : '[name="store"]').focus(); return; }
        const msg = `Hi SoleSight, I'd like my free reorder report.\nStore: ${store}\nWebsite: ${site}${city ? "\nCity: " + city : ""}`;
        const done = () => { e.target.querySelector(".svc-dm-note").innerHTML = "Copied. Paste it into the chat that just opened and hit send."; };
        (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(done, done);
        window.open("https://ig.me/m/solesight_", "_blank", "noopener");
      });
    }
  }
}

// "What lands in your inbox on Monday": the real report (boutique.js) for the sample store, cut down
// to the summary and the first few shoes. Same code and data as the shop tool, so it's never a mock-up.
let SVC_SAMPLE = null;
async function renderReportPreview() {
  const box = $("#svc-report");
  if (!box || typeof bqAnalyze !== "function") return;
  try {
    SVC_SAMPLE = SVC_SAMPLE || await fetch("sample-inventory.csv").then((r) => r.text());
    const rep = bqAnalyze(bqRows(bqParseCSV(SVC_SAMPLE)), "");
    if (!rep.out.length) { box.closest("section").hidden = true; return; }
    const n = (k) => rep.out.filter((e) => e.verdict.key === k).length;
    const restock = rep.out.reduce((a, e) => a + e.sizes.filter((s) => s.verdict === "restock").length + e.missingSizes.length, 0);
    const monday = new Date(DATA.generated_at * 1000);
    monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
    const day = monday.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    // one of each verdict first, so the preview shows the whole range, then by hype
    const order = ["reorder", "hold", "hold-off", "markdown"];
    const firsts = order.map((k) => rep.out.find((e) => e.verdict.key === k)).filter(Boolean);
    const shown = [...firsts, ...rep.out.filter((e) => !firsts.includes(e))].slice(0, 3);
    const rows = shown.map((e) => {
      const hot = e.sizes.filter((s) => s.verdict === "restock").map((s) => s.size).concat(e.missingSizes);
      const comp = e.compPrice && e.myPrice ? e.compPrice - e.myPrice : null;
      return `<div class="svc-r-shoe">
        <div class="svc-r-img tile">${img(e.m, "")}</div>
        <div class="svc-r-body">
          <span class="bq-badge ${e.verdict.key}">${e.verdict.label}</span>
          <h4>${esc(e.m.name)}</h4>
          <p>${esc(e.verdict.why)}</p>
          ${hot.length ? `<p class="svc-r-sizes">Restock sizes ${hot.slice(0, 5).map((z) => `<b>${esc(String(z))}</b>`).join("")}</p>` : ""}
          ${comp != null && Math.abs(comp) >= 5 ? `<p class="svc-r-comp">Other shops charge ${comp > 0 ? "$" + Math.round(comp) + " more" : "$" + Math.round(-comp) + " less"} on average</p>` : ""}
        </div></div>`;
    }).join("");
    box.innerHTML = `
      <div class="svc-r-head"><div><b>SoleSight</b> · Reorder report</div><span>Sample store · ${day}</span></div>
      <div class="svc-r-sum">
        <div><b>${rep.out.length}</b><span>shoes checked</span></div>
        <div class="hl"><b>${n("reorder")}</b><span>to reorder</span></div>
        <div><b>${restock}</b><span>sizes to restock</span></div>
        <div><b>${n("hold-off") + n("markdown")}</b><span>don't reorder</span></div>
      </div>
      <div class="svc-r-list">${rows}</div>
      <a class="svc-r-more" href="boutiques.html?sample=1" data-page="boutiques">${Math.max(rep.out.length - shown.length, 0)} more shoes in the full report</a>`;
  } catch (err) {
    box.closest("section").hidden = true;      // no preview beats a broken one
  }
}

// "See a sample report": open the shop tool with the sample store loaded.
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href*="sample=1"]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  setTimeout(() => { const b = $("#bq-sample"); if (b) b.click(); }, 0);
});
