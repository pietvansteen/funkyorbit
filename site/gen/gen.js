/* Funky Orbit — the public generator: draws a pattern that fits the visitor. Ours is /gen/ours/.
   No sync patterns. The stars are the visitor's own (FO.level), the club colours too (clubs.js). */
(function () {
  "use strict";

  const { esc, fmt, siteswap, throwWord, difficulty, startHtml, throwsOf, updated, track, level } = window.FO;
  const $ = (sel, el = document) => el.querySelector(sel);

  const DEFAULTS = { period: "all", throwsIn: [], throwsOut: [], video: false, hide: false, hidehands: false, hidediff: false, lo: 0.5, hi: 5, view: "global", as: "digits" };
  const LISTS = { throwsIn: "throwsOut", throwsOut: "throwsIn" };
  const fresh = () => ({ ...DEFAULTS, throwsIn: [], throwsOut: [] });
  let opts = fresh();
  try { opts = { ...opts, ...JSON.parse(localStorage.getItem("fo_gen_public") || "{}") }; } catch (e) {}
  for (const k of Object.keys(LISTS)) if (!Array.isArray(opts[k])) opts[k] = [];
  if (!["all", "3", "5", "7"].includes(String(opts.period))) opts.period = "all";
  if (opts.view !== "local") opts.view = "global";
  if (opts.as !== "words") opts.as = "digits";
  const save = () => { try { localStorage.setItem("fo_gen_public", JSON.stringify(opts)); } catch (e) {} };

  let PATTERNS = []; // one entry per unique pattern (key), with all its families
  let current = null;
  let revealed = new Set(); // digits whose colour was tapped open on the current pick
  let pickHidden = false;    // the current pick was drawn with "Hide colours" on
  let diffRevealed = false;  // "Hide difficulty": the stars of the current pick were tapped open

  const half = (n) => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));

  // data.json "all" lists a pattern once per family; merge them by key.
  function build(data) {
    const byKey = new Map();
    for (const p of data.all || []) {
      if (p.kind === "Sync") continue;
      if (!byKey.has(p.key)) byKey.set(p.key, { ...p, families: [] });
      byKey.get(p.key).families.push(p.family);
    }
    PATTERNS = [...byKey.values()];
  }

  const hasVideo = (p) => !!(FO.doneRow(p.key) || {}).youtubeId;

  function candidates() {
    const full = opts.lo <= 0.5 && opts.hi >= 5;
    return PATTERNS.filter((p) => {
      if (opts.period !== "all" && String(p.period) !== opts.period) return false;
      if (opts.video && !hasVideo(p)) return false;
      const ts = throwsOf(p);
      if (opts.throwsIn.some((t) => !ts.has(t)) || opts.throwsOut.some((t) => ts.has(t))) return false;
      return full || (p.stars != null && p.stars >= opts.lo && p.stars <= opts.hi);
    });
  }

  // Global: the throws of both jugglers in turn. Local: what each juggler throws, which is every second throw;
  // juggler 2 comes in on the second one. `at` is the place of a throw in the global siteswap (all periods are odd).
  function patternRows(p) {
    const n = p.ss.length;
    if (opts.view !== "local") return [{ at: [...p.ss].map((_, i) => i) }];
    return [0, 1].map((from) => ({ name: `Juggler ${from + 1}`, at: Array.from({ length: n }, (_, i) => (from + i * 2) % n) }));
  }
  function viewSwitch(opt, label, list) {
    return `<div class="seg small" role="group" aria-label="${label}" data-opt="${opt}">${list.map(([v, name]) =>
      `<button type="button" data-v="${v}" aria-pressed="${opts[opt] === v}">${name}</button>`).join("")}</div>`;
  }

  function show(p) {
    const box = $("#pick");
    $("#pick-video").hidden = !p || !hasVideo(p);
    if (!p) {
      box.innerHTML = `<p class="empty">No pattern left with these options. Try another difficulty or period, or fewer throws${opts.video ? ", or also patterns without a video" : ""}.</p>`;
      return;
    }
    // with "Hide colours" the digits are grey until you tap them open one by one (to work out the orbits yourself)
    const hidden = pickHidden;
    const shown = (i) => !hidden || revealed.has(i);
    const colors = hidden && p.colors ? [...p.colors].map((c, i) => (shown(i) ? c : " ")).join("") : p.colors;
    const rows = patternRows(p), words = opts.as === "words";
    box.innerHTML = `
      <div class="pick-pat${hidden ? " hidden-colors" : ""}">${rows.map((r) =>
        `${r.name ? `<div class="pat-row"><span class="jn">${r.name}</span>` : ""}${siteswap(r.at.map((i) => p.ss[i]).join(""), "xl", colors && r.at.map((i) => colors[i]), words)}${r.name ? "</div>" : ""}`).join("")}</div>
      ${p.name ? `<p class="pick-name">${FO.nameLinks(p.name)}</p>` : ""}
      <div class="pat-view">${viewSwitch("view", "Whose throws", [["global", "Global"], ["local", "Local"]])}${viewSwitch("as", "Show the throws as", [["digits", "Digits"], ["words", "Words"]])}</div>
      ${opts.hidehands ? "" : startHtml(p, shown, true)}
      <dl class="pick-meta named">
        <div><dt>Family</dt><dd>${p.families.map(esc).join("<br>")}</dd></div>
        <div><dt>Category</dt><dd>${esc(p.kind)} · period ${p.period}</dd></div>
        <div><dt>Difficulty</dt><dd>${p.stars == null ? "–"
          : opts.hidediff && !diffRevealed ? `<button type="button" class="reveal-diff" id="reveal-diff" aria-label="Show the difficulty"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>Tap to show</button>`
          : difficulty(p, Math.max(...PATTERNS.map((x) => x.score || 0)), true, level.starName(p.stars))}</dd></div>
      </dl>`;
    if (hidden) {
      // every grey digit can be tapped (or chosen with the keyboard) to show its colour
      box.querySelectorAll(".pick-pat .ss b").forEach((b, nth) => {
        const i = rows.flatMap((r) => r.at)[nth];
        if (revealed.has(i)) return;
        b.dataset.digit = i;
        b.setAttribute("role", "button");
        b.setAttribute("tabindex", "0");
        b.setAttribute("aria-label", `Show the colour of ${b.textContent}`);
      });
    }
  }

  // Tap one digit open: the other digits of this pattern stay grey until you tap them too.
  // "Hide colours" stays on, so the next pattern starts grey again.
  function reveal(i, fromKeyboard) {
    if (!current) return;
    revealed.add(i);
    if (revealed.size >= current.ss.length) { pickHidden = false; revealed = new Set(); }
    show(current);
    const next = document.querySelector(`.pick-pat [data-digit]`);
    if (next && fromKeyboard) next.focus(); // keyboard users go on to the next grey digit
  }

  function draw() {
    const pool = candidates();
    let options = pool;
    if (current && pool.length > 1) options = pool.filter((p) => p.key !== current.key); // never the same twice in a row
    current = options.length ? options[Math.floor(Math.random() * options.length)] : null;
    revealed = new Set();
    pickHidden = opts.hide;
    diffRevealed = false;
    show(current);
    $("#pick-note").hidden = true;
  }

  function syncUi() {
    document.querySelectorAll(".seg[data-opt]").forEach((seg) => {
      seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(opts[seg.dataset.opt]))));
    });
    document.querySelectorAll("[data-list]").forEach((g) => {
      g.classList.toggle("words", opts.as === "words");
      g.querySelectorAll("button").forEach((b) => {
        b.setAttribute("aria-pressed", String(opts[g.dataset.list].includes(b.dataset.v)));
        b.textContent = opts.as === "words" ? throwWord(b.dataset.v) : b.dataset.v;
      });
    });
    $("#video").checked = opts.video;
    $("#hide").checked = opts.hide;
    $("#hidehands").checked = opts.hidehands;
    $("#hidediff").checked = opts.hidediff;
    $("#lo").value = opts.lo;
    $("#hi").value = opts.hi;
    const full = opts.lo <= 0.5 && opts.hi >= 5;
    const names = [...new Set([level.starName(opts.lo), level.starName(opts.hi)])].join(" to ");
    $("#range-label").textContent = full ? "Any difficulty" : `${opts.lo === opts.hi ? half(opts.lo) : `${half(opts.lo)} – ${half(opts.hi)}`} ★: ${names}`;
    $("#stars-reset").hidden = full;
    const pos = (v) => ((v - 0.5) / 4.5) * 100;
    $("#range-fill").style.left = pos(opts.lo) + "%";
    $("#range-fill").style.right = 100 - pos(opts.hi) + "%";
    const n = candidates().length;
    $("#pool").textContent = !PATTERNS.length ? "" : n ? `${fmt.format(n)} pattern${n === 1 ? "" : "s"}` : `No patterns left: widen the difficulty, or change the period or the throws${opts.video ? ", or turn off “Hide patterns without a video”" : ""}.`;
    const nThrows = opts.throwsIn.length + opts.throwsOut.length, nHide = opts.hide + opts.hidehands + opts.hidediff + opts.video;
    $("#throws-n").textContent = nThrows ? `· ${nThrows}` : "";
    $("#hide-n").textContent = nHide ? `· ${nHide}` : "";
  }

  // Big until the visitor has filled it in, then just a small button
  function levelCard() {
    $("#level-card").innerHTML = level.mine()
      ? `<span>The stars are fitted to you.</span><button type="button" class="reset" data-level-open>Edit difficulty</button>`
      : `<div><b>How hard is this for you?</b><p>These are Piet &amp; Mees' stars. Say how well you do each throw, and they become yours.</p></div><button type="button" class="level-go" data-level-open>Set your difficulty</button>`;
    $("#level-card").classList.toggle("set", !!level.mine());
  }
  document.addEventListener("fo:level", () => { level.apply(PATTERNS); levelCard(); changed(); if (current) show(current); });

  // Changing options never draws a new pattern: the pick stays until you press Draw again.
  function changed() {
    save();
    syncUi();
    const off = !!current && PATTERNS.length > 0 && !candidates().some((p) => p.key === current.key);
    $("#pick-note").hidden = !off;
  }

  // The explanation behind the "?": opens on hover (CSS) and with a click or tap, which keeps it open
  function openHelp(on) {
    $("#gen-help").classList.toggle("open", on);
    $("#help-btn").setAttribute("aria-expanded", String(on));
  }

  document.addEventListener("click", (ev) => {
    if (ev.target.closest("#help-btn")) { openHelp(!$("#gen-help").classList.contains("open")); return; }
    if (!ev.target.closest("#gen-help")) openHelp(false);
    const b = ev.target.closest(".seg[data-opt] button");
    if (b) {
      const opt = b.parentElement.dataset.opt, v = b.dataset.v;
      opts[opt] = v;
      changed();
      if (opt === "view" || opt === "as") {
        show(current);
        $(`[data-opt="${opt}"] [data-v="${v}"]`).focus({ preventScroll: true }); // drawn again: keep the keyboard's place
        track("Show throws", { view: opts.view, as: opts.as });
      }
      return;
    }
    const m = ev.target.closest("[data-list] button");
    if (m) {
      // a throw is either in "must contain" or in "leave out", never both
      const list = m.closest("[data-list]").dataset.list, v = m.dataset.v;
      if (opts[list].includes(v)) opts[list] = opts[list].filter((x) => x !== v);
      else { opts[list] = [...opts[list], v]; opts[LISTS[list]] = opts[LISTS[list]].filter((x) => x !== v); }
      changed();
      return;
    }
    if (ev.target.closest("#reset-all")) { opts = { ...fresh(), view: opts.view, as: opts.as }; pickHidden = false; diffRevealed = false; changed(); show(current); return; }
    if (ev.target.closest("#draw")) {
      draw();
      track("Draw pattern", { own: !!level.mine(), period: opts.period, stars: `${opts.lo}-${opts.hi}`, hide: opts.hide, video: opts.video, found: !!current });
      return;
    }
    const digit = ev.target.closest("[data-digit]");
    if (digit) { reveal(+digit.dataset.digit); return; }
    if (ev.target.closest("#reveal-diff")) { diffRevealed = true; show(current); return; }
    if (ev.target.closest("#pick-video")) { FO.openPattern(current.key); return; }
    if (ev.target.closest("#stars-reset")) { opts.lo = 0.5; opts.hi = 5; changed(); }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") openHelp(false);
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.closest && ev.target.closest("[data-digit]")) {
      ev.preventDefault(); reveal(+ev.target.closest("[data-digit]").dataset.digit, true);
    }
  });
  $("#video").addEventListener("change", (ev) => { opts.video = ev.target.checked; changed(); });
  $("#hide").addEventListener("change", (ev) => {
    opts.hide = ev.target.checked; pickHidden = opts.hide; revealed = new Set(); changed(); show(current);
  });
  $("#hidehands").addEventListener("change", (ev) => { opts.hidehands = ev.target.checked; changed(); show(current); });
  $("#hidediff").addEventListener("change", (ev) => { opts.hidediff = ev.target.checked; diffRevealed = false; changed(); show(current); });
  for (const id of ["lo", "hi"]) {
    $("#" + id).addEventListener("input", (ev) => {
      let v = parseFloat(ev.target.value);
      if (id === "lo") opts.lo = Math.min(v, opts.hi); else opts.hi = Math.max(v, opts.lo);
      changed();
    });
  }

  async function start() {
    levelCard();
    try { $("#gen-switch").hidden = !localStorage.getItem("fo_admin"); } catch (e) {}
    syncUi();
    let data;
    try {
      data = await (await fetch("/data.json", { cache: "no-cache" })).json();
      FO.initPopup(data); // the visitor's own stars, and the links to the stories
    } catch (e) {
      $("#pick").innerHTML = `<p class="empty">The pattern list could not be loaded. Open this page once with internet, after that it also works offline.</p>`;
      return;
    }
    build(data);
    // throw buttons: every throw that occurs in the list, in siteswap order
    const all = new Set();
    PATTERNS.forEach((p) => throwsOf(p).forEach((t) => all.add(t)));
    const order = [...all].sort((x, y) => parseInt(x, 36) - parseInt(y, 36));
    // phones: two rows, even throws (selfs, zip, hold) and odd throws (passes);
    // wide screens: one row from 2 to b (the rows dissolve and `order` sorts the buttons)
    const row = (odd) => `<div class="row">${order.filter((t) => parseInt(t, 36) % 2 === (odd ? 1 : 0))
      .map((t) => `<button type="button" data-v="${esc(t)}" style="order:${parseInt(t, 36)}">${esc(t)}</button>`).join("")}</div>`;
    document.querySelectorAll(".multi.throws").forEach((g) => { g.innerHTML = row(false) + row(true); });
    $("#updated").textContent = updated(data.updated);
    $("#draw").disabled = false;
    syncUi();
    draw();
  }
  start();
})();
