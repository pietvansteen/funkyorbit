/* Funky Orbit — log a pattern we juggled (hidden page, needs the admin password; POST /api/done). */
(function () {
  "use strict";

  const { esc, siteswap, syncPattern, cyclicIncludes, day } = window.FO;
  const $ = (sel) => document.querySelector(sel);
  const KEY = "fo_admin"; // the same password as the requests page
  const MAX_SUGGEST = 8;
  const SYNC_THROW = /[0-9a-oq-z]p?/g;
  // A new location is added by saving a pattern with it: it comes back with the other locations in data.json.
  const LOCATIONS = ["Circus Amersfoort", "Nederlands Jongleerfestival, Goirle", "Utrecht Centraal Station", "Kölnvention", "Neuss Convention", "PassOut, Kolding", "Herfst Jongleer Weekend", "Goirle Juggling Festival", "PassOut, Goirle", "British Juggling Convention, Forest Row", "München Con", "Coastless Con"];
  const NEW_LOCATION = "__new";

  let token = "";
  try { token = localStorage.getItem(KEY) || ""; } catch (e) {}
  const auth = () => ({ Authorization: `Bearer ${token}` });

  // ---------- pattern keys, the same as sync.py's pattern_key ----------
  // "33p3 | 4p44", "33p3  4p44" -> "33p3 4p44"
  const normalize = (s) => String(s || "").trim().toLowerCase().replace(/\s*\|\s*|\s+/g, " ");
  const minRotation = (ss) => { let m = ss; for (let i = 1; i < ss.length; i++) { const r = ss.slice(i) + ss.slice(0, i); if (r < m) m = r; } return m; };
  function syncCanon(a, b) {
    const ta = a.match(SYNC_THROW) || [], tb = b.match(SYNC_THROW) || [];
    if (ta.length !== tb.length) return `${a} ${b}`;
    let best = null;
    for (const [x, y] of [[ta, tb], [tb, ta]]) {
      for (let i = 0; i < x.length; i++) {
        const k = `${[...x.slice(i), ...x.slice(0, i)].join("")} ${[...y.slice(i), ...y.slice(0, i)].join("")}`;
        if (best === null || k < best) best = k;
      }
    }
    return best;
  }
  function keyOf(q) {
    q = normalize(q);
    if (q.includes("(")) return q.replace(/ /g, "");
    if (q.includes(" ")) { const [a, b] = q.split(" "); return syncCanon(a, b || ""); }
    return minRotation(q);
  }

  // ---------- the list: data.json "all", once per pattern (a pattern can be in more than one family) ----------
  let ITEMS = [], BY_KEY = new Map();
  const DONE_DATES = new Map(); // key -> dates we did it, newest first
  // for the milestones: what was done before the next save (kept up to date after each save, also before the sync)
  const STATE = { done: new Set(), rows: [] };

  async function loadData() {
    const data = await (await fetch("/data.json", { cache: "no-cache" })).json();
    for (const p of data.all || []) {
      if (!BY_KEY.has(p.key)) BY_KEY.set(p.key, { ...p, families: [] });
      BY_KEY.get(p.key).families.push(p.family);
    }
    ITEMS = [...BY_KEY.values()];
    for (const p of data.patterns || []) {
      if (!DONE_DATES.has(p.key)) DONE_DATES.set(p.key, []);
      if (p.date) DONE_DATES.get(p.key).push(p.date);
    }
    ITEMS.forEach((p) => p.done && STATE.done.add(p.key));
    STATE.rows = (data.patterns || []).filter((p) => p.date).reverse() // oldest first
      .map((p) => ({ key: p.key, date: p.date, time: p.time || "", rating: p.rating ?? null, firstTry: !!p.firstTry, location: p.location || "" }));
    for (const p of data.patterns || []) if (p.location) knownLocation(p.location);
  }

  const pattern = (p, size) => (p.ss ? siteswap(p.ss, size, p.colors) : syncPattern(p.a, p.b, size, p.colors));
  const written = (p) => p.ss || p.alt || `${p.a} ${p.b}`; // how the Done tab writes it

  // Does the typed text find this pattern? Siteswaps are cyclic, so any rotation works (5568666 finds 8556666).
  function matches(p, q) {
    if (q.length >= 3 && (p.name || "").toLowerCase().includes(q)) return true;
    if (p.alt) return p.alt.includes(q.replace(/ /g, ""));
    if (p.ss) return !q.includes(" ") && cyclicIncludes(p.ss, q);
    const a = p.a.toLowerCase(), b = p.b.toLowerCase();
    if (!q.includes(" ")) return cyclicIncludes(a, q) || cyclicIncludes(b, q);
    const [x, y] = q.split(" ");
    return (cyclicIncludes(a, x) && (!y || cyclicIncludes(b, y))) || (cyclicIncludes(b, x) && (!y || cyclicIncludes(a, y)));
  }

  function search(text) {
    const q = normalize(text);
    if (!q) return [];
    const key = keyOf(q);
    const rank = (p) => (p.key === key ? 0 : written(p).startsWith(q) ? 1 : 2);
    return ITEMS.filter((p) => matches(p, q))
      .sort((a, b) => rank(a) - rank(b) || a.done - b.done || (a.score || 0) - (b.score || 0))
      .slice(0, MAX_SUGGEST);
  }

  // ---------- siteswap field with suggestions (#11) ----------
  const input = $("#ss"), list = $("#suggest");
  let shown = [], active = -1;

  function renderSuggest() {
    shown = search(input.value);
    active = -1;
    list.hidden = !shown.length || document.activeElement !== input;
    input.setAttribute("aria-expanded", String(!list.hidden));
    input.removeAttribute("aria-activedescendant");
    list.innerHTML = shown.map((p, i) => `<li id="sug-${i}" role="option" aria-selected="false" data-i="${i}">
      ${pattern(p, "sm")}
      <span class="sug-text"><b>${esc(p.name || "")}</b><small>${esc(p.families.join(" · "))}</small></span>
      ${p.done ? '<span class="sug-done">done</span>' : ""}
    </li>`).join("");
  }

  function setActive(i) {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    if (i >= 0) { input.setAttribute("aria-activedescendant", `sug-${i}`); list.children[i].scrollIntoView({ block: "nearest" }); }
  }

  function choose(p) {
    // keep the rotation we typed when it is the whole pattern (the rotation we filmed); otherwise the list's
    input.value = keyOf(input.value) === p.key && !p.alt ? normalize(input.value) : written(p);
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    showPicked();
  }

  // What we are about to save: the pattern from the list, or a warning when it is not on it.
  // Without its generated difficulty, so that does not influence the difficulty we fill in ourselves (#51).
  function showPicked() {
    const q = normalize(input.value);
    const p = q && BY_KEY.get(keyOf(q));
    const box = $("#picked");
    if (!q) { box.innerHTML = ""; return; }
    if (!p) {
      // not while we are still typing and the suggestions are open
      box.innerHTML = q.length >= 3 && ITEMS.length && list.hidden
        ? `<p class="add-warn">This is not one of the ${BY_KEY.size} patterns on the list. Check for a typo; you can still save it.</p>` : "";
      return;
    }
    const dates = DONE_DATES.get(p.key) || [];
    box.innerHTML = `<div class="picked-card">
      ${pattern(p, "lg")}
      <div class="picked-info">
        ${p.name ? `<b>${esc(p.name)}</b>` : ""}
        <span>${esc(p.families.join(" · "))}</span>
        ${dates.length ? `<span class="picked-done">Done before: ${dates.map((d) => esc(day(d))).join(", ")}</span>` : ""}
      </div>
    </div>`;
  }

  input.addEventListener("input", () => { renderSuggest(); showPicked(); });
  input.addEventListener("focus", () => {
    renderSuggest();
    // on a phone the keyboard takes half the screen: put the field at the top, so the suggestions stay in view
    if (matchMedia("(max-width: 640px)").matches) setTimeout(() => $(".ss-field").scrollIntoView({ block: "start", behavior: "smooth" }), 250);
  });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; input.setAttribute("aria-expanded", "false"); showPicked(); }, 150));
  input.addEventListener("keydown", (ev) => {
    if (list.hidden || !shown.length) return;
    if (ev.key === "ArrowDown") { ev.preventDefault(); setActive((active + 1) % shown.length); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); setActive(active <= 0 ? shown.length - 1 : active - 1); }
    else if (ev.key === "Enter") { ev.preventDefault(); choose(shown[active >= 0 ? active : 0]); }
    else if (ev.key === "Escape") { list.hidden = true; input.setAttribute("aria-expanded", "false"); showPicked(); }
  });
  // pointerdown instead of click: it comes before the field's blur
  list.addEventListener("pointerdown", (ev) => {
    const li = ev.target.closest("[data-i]");
    if (li) { ev.preventDefault(); choose(shown[+li.dataset.i]); }
  });

  // ---------- rating and how hard it felt: half stars, tap or drag over the stars, arrow keys ----------
  const half = (n) => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));

  function starField(id) {
    const el = $(`#${id}`);
    let value = 0; // 0 = not rated
    function set(r) {
      value = Math.max(0, Math.min(5, Math.round(r * 2) / 2));
      el.querySelector(".stars").style.setProperty("--pct", `${value * 20}%`);
      el.setAttribute("aria-valuenow", String(value));
      el.setAttribute("aria-valuetext", value ? `${value} out of 5 stars` : "not rated");
      $(`#${id}-value`).textContent = value ? `${half(value)} / 5` : "not rated";
      $(`#${id}-clear`).hidden = !value;
    }
    function at(ev) {
      const box = el.querySelector(".stars").getBoundingClientRect();
      set(Math.max(0.5, Math.ceil(((ev.clientX - box.left) / box.width) * 10) / 2));
    }
    el.addEventListener("pointerdown", (ev) => { el.setPointerCapture(ev.pointerId); at(ev); });
    el.addEventListener("pointermove", (ev) => { if (el.hasPointerCapture(ev.pointerId)) at(ev); });
    el.addEventListener("keydown", (ev) => {
      const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[ev.key];
      if (step) { ev.preventDefault(); set(Math.max(value ? 0.5 : 0, value + step)); }
      else if (ev.key === "Home") { ev.preventDefault(); set(0.5); }
      else if (ev.key === "End") { ev.preventDefault(); set(5); }
    });
    $(`#${id}-clear`).addEventListener("click", () => set(0));
    return { set, get value() { return value; } };
  }
  const rating = starField("rate"), felt = starField("felt");

  // ---------- date and time: now by default ----------
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

  // ---------- location: a name from the list or a new one, and the GPS position of the phone ----------
  const locationSelect = $("#location"), locationNew = $("#location-new");
  const tidy = (s) => String(s || "").trim().replace(/\s+/g, " ");
  function knownLocation(name) { // the name as we know it, added to the list when it is new
    const same = LOCATIONS.find((l) => l.toLowerCase() === name.toLowerCase());
    if (same) return same;
    LOCATIONS.push(name);
    return name;
  }
  function showLocations(selected) {
    // most used first; the same number of patterns keeps the order of the list
    const used = (name) => STATE.rows.filter((r) => r.location.toLowerCase() === name.toLowerCase()).length;
    const sorted = LOCATIONS.map((l) => [l, used(l)]).sort((a, b) => b[1] - a[1]).map(([l]) => l);
    locationSelect.innerHTML = `<option value="">No location</option>${sorted.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join("")}<option value="${NEW_LOCATION}">New location…</option>`;
    locationSelect.value = selected;
    locationNew.value = "";
    locationNew.hidden = true;
  }
  locationSelect.addEventListener("change", () => {
    locationNew.hidden = locationSelect.value !== NEW_LOCATION;
    if (!locationNew.hidden) locationNew.focus();
  });
  const chosenLocation = () => (locationSelect.value === NEW_LOCATION ? tidy(locationNew.value) : locationSelect.value);
  // Most patterns of a session are in one place: the location of the last one, when that was less than 12 hours ago.
  function recentLocation() {
    const last = STATE.rows[STATE.rows.length - 1];
    return last && Date.now() - new Date(`${last.date}T${last.time || "00:00"}`).getTime() < 12 * 3600e3 ? last.location || "" : "";
  }

  // Only for a pattern logged today: later on, the phone is no longer where we threw it.
  // One watch per page visit instead of a new request each time: an iPhone asks for permission again on every request.
  const GPS_HIDDEN_MAX = 30 * 60e3; // away longer than this (phone in a pocket): the old position may be somewhere else
  let gps = null, gpsError = "", gpsWatch = null, gpsWaiting = null, hiddenAt = 0;
  function showGps() {
    let text = gpsError;
    if ($("#date").value !== today()) text = "No GPS: that is only saved for a pattern from today.";
    else if (gps) text = `GPS: ${gps.replace(",", ", ")}`;
    $("#gps-status").textContent = text;
    $("#gps-retry").hidden = !(gpsError && !gps && $("#date").value === today());
  }
  function startGps() {
    if (!navigator.geolocation) { gpsError = "No GPS on this device."; return showGps(); }
    if (gpsWatch !== null) navigator.geolocation.clearWatch(gpsWatch);
    gpsWatch = navigator.geolocation.watchPosition((pos) => {
      gps = `${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`;
      gpsError = "";
      showGps();
      if (gpsWaiting) gpsWaiting();
    }, (err) => {
      if (err.code === 1) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; gps = null; }
      if (!gps) gpsError = err.code === 1 ? "No GPS: the phone does not allow it for this app." : "No GPS: the position could not be found.";
      showGps();
      if (gpsWaiting) gpsWaiting();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60e3 });
  }
  async function gpsForSave(date) {
    if (date !== today()) return null;
    if (!gps && gpsWatch !== null) await new Promise((done) => { gpsWaiting = done; setTimeout(done, 5000); });
    gpsWaiting = null;
    return gps;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > GPS_HIDDEN_MAX) { gps = null; showGps(); }
  });
  $("#date").addEventListener("change", showGps);
  $("#gps-retry").addEventListener("click", () => { gpsError = "Looking for the position…"; showGps(); startGps(); });

  // the patterns we saved as practised but not filmed yet: one tap fills in the siteswap
  async function loadSaved() {
    let token = "";
    try { token = localStorage.getItem("fo_admin") || ""; } catch (e) {}
    const r = await fetch("/api/saved", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null);
    const list = r && r.ok ? (await r.json()).saved.filter((x) => (x.list || "practised") === "practised") : [];
    const chips = list.map((x) => {
      const item = BY_KEY.get(x.key) || {};
      const ss = item.ss || item.alt || (item.a ? `${item.a} ${item.b}` : x.key);
      return `<button type="button" class="chip" data-fill="${window.FO.esc(ss)}">${window.FO.esc(ss)}</button>`;
    }).join(" ");
    $("#saved-chips").innerHTML = chips;
    $("#saved-short").hidden = !chips;
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fill]");
    if (b) { input.value = b.dataset.fill; input.dispatchEvent(new Event("input")); showPicked(); input.focus(); }
  });

  function resetForm(ss) {
    input.value = ss || "";
    $("#date").value = $("#date").max = today();
    $("#time").value = nowTime();
    rating.set(0);
    felt.set(0);
    $("#first-try").checked = false;
    $("#nice-video").checked = false;
    showLocations(recentLocation());
    showGps();
    showPicked();
  }

  // ---------- success pop-up: a GIF from site/gifs/ (#12) with our milestones (#44) ----------
  // The list comes from site/gifs/gifs.json, written by tools/release.py: a new GIF there joins in by itself.
  // A GIF named after a milestone ("birthday-cake.mp4" for the milestone "birthday") is only shown for that
  // milestone; the others are shown at random. Stays until we tap it away.
  // A GIF comes back only after all the others that fit were shown (fo_gifs_seen, per device).
  const CHEERS = ["Nailed it!", "Clubs caught!", "Another one down!", "Pass it on!", "Smooth!", "Orbit reached!", "That's a keeper!"];
  const MS = window.FO_MILESTONES;
  let gifs = [];
  const pick = (list, not) => { const pool = list.length > 1 ? list.filter((x) => x !== not) : list; return pool[Math.floor(Math.random() * pool.length)]; };
  const isVideo = (f) => /\.(mp4|webm)$/i.test(f);
  const base = (f) => f.replace(/\.[^.]+$/, "");
  // the milestone a GIF belongs to: the longest id its name starts with ("rating-max-…" is rating-max, not rating)
  const GIF_IDS = [...MS.ids, ...MS.GROUPS];
  const gifMilestone = (f) => GIF_IDS.filter((id) => base(f) === id || base(f).startsWith(id + "-")).sort((a, b) => b.length - a.length)[0] || "";
  const preload = (f) => (isVideo(f) ? fetch(`/gifs/${encodeURIComponent(f)}`).catch(() => {}) : (new Image().src = `/gifs/${encodeURIComponent(f)}`));

  // The GIF for the most special milestone: its own GIFs, else the difficulty of the pattern (5 stars, or 4 to 4½),
  // else a GIF of a related milestone (ALIASES), else a random "well done" one.
  function gifFor(milestones) {
    const id = milestones[0] && milestones[0].id;
    const own = (m) => gifs.filter((f) => m && gifMilestone(f) === m);
    // an alias is a GIF's name without extension, or another milestone or group (then its GIFs)
    const alias = gifs.filter((f) => id && (MS.ALIASES[id] || []).some((a) => base(f) === a || gifMilestone(f) === a));
    const level = milestones.find((m) => m.id === "difficult" || m.id === "hard");
    const list = [own(id), own(level && level.id), alias, gifs.filter((f) => !gifMilestone(f))].find((l) => l.length) || [];
    if (!list.length) return "";
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem("fo_gifs_seen") || "[]"); } catch (e) {}
    if (!Array.isArray(seen)) seen = [];
    const fresh = list.filter((f) => !seen.includes(f));
    const gif = fresh.length ? pick(fresh) : pick(list, seen[seen.length - 1]);
    // when all of this list were shown, they start again (and the others keep their place)
    seen = [...(fresh.length ? seen : seen.filter((f) => !list.includes(f))).filter((f) => f !== gif), gif];
    try { localStorage.setItem("fo_gifs_seen", JSON.stringify(seen)); } catch (e) {}
    return gif;
  }
  // the old memory (only the last GIF) is no longer used
  try { localStorage.removeItem("fo_gif_last"); } catch (e) {}

  async function loadGifs() {
    try {
      const list = await (await fetch("/gifs/gifs.json", { cache: "no-cache" })).json();
      gifs = Array.isArray(list) ? list.filter((f) => typeof f === "string") : [];
    } catch (e) { gifs = []; }
    gifs.filter((f) => !gifMilestone(f)).slice(0, 3).forEach(preload); // a few, so the first one shows at once
  }

  // milestones: most special first; the first gives the title and the GIF, a few more are listed below
  function celebrate({ milestones = [], saved = "", estimate = "" } = {}) {
    document.querySelector(".celebrate")?.remove();
    const sorted = [...milestones].sort((a, b) => b.prio - a.prio);
    const [top, ...more] = sorted;
    const gif = gifFor(sorted);
    const src = `/gifs/${encodeURIComponent(gif)}`;
    const media = !gif ? "" : isVideo(gif)
      ? `<video src="${src}" autoplay muted loop playsinline aria-hidden="true"></video>`
      : `<img src="${src}" alt="">`;
    const extra = more.filter((m) => m.prio >= 30).slice(0, 4);
    const box = document.createElement("div");
    box.className = "celebrate";
    box.setAttribute("role", "status");
    box.innerHTML = `<div class="celebrate-card">${media}
      <b class="celebrate-title">${esc(top ? top.title : pick(CHEERS))}</b>
      ${top && top.text ? `<p>${esc(top.text)}</p>` : ""}
      ${extra.length ? `<ul class="celebrate-more">${extra.map((m) => `<li><b>${esc(m.title)}</b> ${esc(m.text)}</li>`).join("")}</ul>` : ""}
      ${saved ? `<p class="celebrate-saved">${esc(saved)}</p>` : ""}
      ${estimate && !milestones.some((m) => m.id === "percent") ? `<p class="celebrate-saved">Expected project completion date: ${esc(estimate)}</p>` : ""}
      <small>Tap to close</small></div>`;
    const close = () => { document.removeEventListener("keydown", onKey); box.remove(); };
    const onKey = (ev) => { if (ev.key === "Escape" || ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); close(); } };
    box.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(box);
  }

  // ---------- saving ----------
  const msg = $("#add-msg"), send = $("#add-send");
  let saveId = "", saveFor = "";
  function pendingId() {
    const what = [normalize(input.value), $("#date").value, $("#time").value, rating.value, felt.value, $("#first-try").checked, $("#nice-video").checked, chosenLocation()].join("|");
    if (!saveId || saveFor !== what) {
      saveId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
      saveFor = what;
    }
    return saveId;
  }
  const say = (text, ok = false) => { msg.textContent = text; msg.hidden = !text; msg.classList.toggle("ok", ok); };

  $("#add").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    // the same id when we try again after an error, so the Sheet never gets the same pattern twice
    const body = { id: pendingId(), pattern: normalize(input.value), date: $("#date").value, time: $("#time").value || null, rating: rating.value || null, felt: felt.value || null, firstTry: $("#first-try").checked, niceVideo: $("#nice-video").checked };
    if (!body.pattern) { say("Please fill in the siteswap."); return input.focus(); }
    if (!body.date) return say("Please choose a date.");
    if (locationSelect.value === NEW_LOCATION && !chosenLocation()) { say("Please fill in the new location."); return locationNew.focus(); }
    body.location = chosenLocation() ? knownLocation(chosenLocation()) : null;
    say("");
    send.disabled = true;
    send.textContent = "Saving…";
    try {
      body.gps = await gpsForSave(body.date);
      const r = await fetch("/api/done", { method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) return logout("Wrong password.");
      if (!r.ok) throw new Error(j.error || "");
      saveId = "";
      const key = keyOf(body.pattern);
      const time = body.time || ""; // for the time-of-day milestones
      let ms = { list: [], estimate: "" };
      try {
        ms = MS.check({ item: BY_KEY.get(key) || null, key, rating: body.rating, firstTry: body.firstTry, date: body.date, time, before: STATE, list: BY_KEY, total: BY_KEY.size });
      } catch (e) { /* no milestones, still a GIF */ }
      if (BY_KEY.has(key)) STATE.done.add(key);
      STATE.rows.push({ key, date: body.date, time, rating: body.rating, firstTry: body.firstTry, location: body.location || "" });
      if (!DONE_DATES.has(key)) DONE_DATES.set(key, []);
      DONE_DATES.get(key).unshift(body.date);
      resetForm("");
      say(`Saved as nr ${j.nr}: ${body.pattern}${j.family ? ` (${j.family})` : ""}. The site has it in a few seconds.`, true);
      input.blur(); // the phone keyboard out of the way of the pop-up
      celebrate({ milestones: ms.list, estimate: ms.estimate, saved: [`nr ${j.nr}`, body.pattern, j.name || j.family].filter(Boolean).join(" · ") });
    } catch (e) {
      say(e.message || "Saving did not work. Please try again in a moment.");
    } finally {
      send.disabled = false;
      send.textContent = "Save pattern";
    }
  });

  // ---------- after changing or deleting a row in Done: let the sync run now instead of tonight ----------
  $("#sync-now").addEventListener("click", async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    try {
      const r = await fetch("/api/sync", { method: "POST", headers: auth() });
      if (r.status === 401) return logout("Wrong password.");
      if (!r.ok) throw new Error();
      say("The site is updated from the Sheet within a minute. Reload this page after that.", true);
    } catch (e) {
      say("The update could not be started. Please try again in a moment.");
    } finally {
      b.disabled = false;
    }
  });

  // ---------- logging in (once per device, remembered) ----------
  function showLogin(message) {
    $("#add").hidden = true;
    $("#login").hidden = false;
    $("#login-msg").textContent = message || "";
    $("#login-msg").hidden = !message;
    $("#pw").focus();
  }

  function logout(message) {
    token = "";
    try { localStorage.removeItem(KEY); } catch (e) {}
    showLogin(message || "");
  }

  async function open() {
    let r = null;
    try { r = await fetch("/api/auth", { headers: auth(), cache: "no-store" }); } catch (e) { /* offline: trust the saved password */ }
    if (r && r.status === 401) return logout("Wrong password.");
    if (r && r.status === 503) return showLogin("The server has no admin password yet (ADMIN_TOKEN).");
    if (r && !r.ok) return showLogin("The server cannot be reached right now, so the password could not be checked. Please try again in a moment.");
    try { localStorage.setItem(KEY, token); } catch (e) {}
    $("#login").hidden = true;
    $("#add").hidden = false;
    // the Add item in the menu, now that we know we are logged in
    if (!document.querySelector('.nav a[href="/add/"]')) document.querySelector(".nav").insertAdjacentHTML("beforeend", '<a href="/add/" aria-current="page">Add</a>');
    loadGifs();
    try { await loadData(); } catch (e) { /* without data.json: no suggestions, saving still works */ }
    loadSaved();
    resetForm(new URLSearchParams(location.search).get("ss") || "");
    startGps();
  }

  $("#login").addEventListener("submit", (ev) => {
    ev.preventDefault();
    token = $("#pw").value.trim();
    open();
  });
  $("#logout").addEventListener("click", () => logout(""));

  token ? open() : showLogin("");
})();
