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

  $$(".n-models").forEach((el) => (el.textContent = st.models || DATA.models.length));

  const stats = [
    [st.models, "sneakers scored every night"],
    [st.boutiques, "boutiques' shelves checked nightly"],
    [sz.sellouts ? sz.sellouts.toLocaleString() : null, `size sell-outs counted${sz.since ? " since " + fmtDay(sz.since) : ""}`],
    [rate != null ? `${rate}%` : null, "of tested cooling calls came true (a coin flip: 50%)"],
  ].filter(([v]) => v != null);
  const box = $("#svc-stats");
  if (box) box.innerHTML = stats.map(([v, t]) => `<div class="svc-stat"><b>${v}</b><span>${t}</span></div>`).join("");

  const sizes = $("#svc-sizes-copy");
  if (sizes && sz.sellouts)
    sizes.textContent = `From ${sz.sellouts.toLocaleString()} size sell-outs counted at ${st.boutiques} boutiques` +
      `${sz.since ? " since " + fmtDay(sz.since) : ""}, shoe by shoe, not a guess at a size run.`;

  const proof = $("#svc-proof");
  if (proof && rate != null) {
    const live = (DATA.track_record || {}).live || {};
    proof.innerHTML = `
      <div class="svc-proof-big"><b>${rate}%</b>
        <p>When the outlook said a shoe would cool off over the next 30 days, it was right ${rate}% of the time:
          ${tr.right} of ${tr.calls} calls over ${tr.weeks} weeks of testing, each made only with data from before it.
          A coin flip gets 50%.</p></div>
      <div class="svc-proof-bars" aria-hidden="true">
        <div><span>SoleSight</span><i style="--w:${rate}%"></i><em>${rate}%</em></div>
        <div><span>Coin flip</span><i class="flip" style="--w:50%"></i><em>50%</em></div>
      </div>
      <p class="svc-proof-note">${live.since ? `Live calls have been logged since ${fmtDay(live.since)}` +
        `${live.next_due ? `; the first ones are graded ${fmtDay(live.next_due)}` : ""}. ` : ""}It's a guide for
        reordering, not a guarantee.</p>`;
  }
  const acc = $("#svc-faq-acc");
  if (acc && rate != null)
    acc.innerHTML = `In testing on past months, ${rate}% of its "cooling off" calls came true (${tr.right} of ${tr.calls}),
      against 50% by chance. Every call is logged and graded in public on the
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
      form.innerHTML = `<div class="svc-form-alt">
        <p>Send us your store's name and website in a DM, and we'll send your report back.</p>
        <a class="btn btn-solid" href="https://www.instagram.com/solesight_/" target="_blank" rel="noopener">DM @solesight_ on Instagram</a></div>`;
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
          ${comp != null && Math.abs(comp) >= 5 ? `<p class="svc-r-comp">Rival shops charge ${comp > 0 ? "$" + Math.round(comp) + " more" : "$" + Math.round(-comp) + " less"} on average</p>` : ""}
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
      <a class="svc-r-more" href="boutiques.html?sample=1" data-page="boutiques">+ ${Math.max(rep.out.length - shown.length, 0)} more shoes, rival prices, best sellers and what to add →</a>`;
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
