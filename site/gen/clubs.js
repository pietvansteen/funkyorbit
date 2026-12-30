/* Funky Orbit — Change club colours on the public generator: the visitor's own clubs, on this device only (fo_clubs).
   One colour for the whole club, or every part apart (FO.clubs.PARTS). The body is the main colour: the digits get it too. */
(function () {
  "use strict";

  const { esc, clubs, clubIcon, track } = window.FO;
  const $ = (sel, el = document) => el.querySelector(sel);
  // The colours clubs and their parts are sold in; the shades are ours
  const PALETTE = [["white", "#eeeff2"], ["silver", "#a9b0bd"], ["black", "#15171c"], ["yellow", "#f7d117"], ["orange", "#ee5a2c"], ["red", "#c8102e"],
    ["pink", "#e6386a"], ["purple", "#7a3fc2"], ["blue", "#1f4fd1"], ["light blue", "#5bb8ee"], ["turquoise", "#2bb5aa"], ["green", "#2c9a43"]];
  const ORDER = [["O", "Orange"], ["W", "White"], ["B", "Blue"], ["R", "Pink"]]; // most clubs are orange
  const HEX = /^#[0-9a-f]{6}$/;

  let own = {}; // only the clubs that were changed
  try {
    const saved = JSON.parse(localStorage.getItem("fo_clubs") || "{}");
    for (const [c] of ORDER) if (saved[c] && clubs.PARTS.every((p) => HEX.test(saved[c][p]))) own[c] = saved[c];
  } catch (e) {}
  let club = "O", part = "all";
  let parts = Object.values(own).some((x) => new Set(Object.values(x)).size > 1);
  const of = (c) => own[c] || clubs.OURS[c];
  const nameOf = (hex) => (PALETTE.find(([, h]) => h === hex) || ["custom colour"])[0];

  function save() {
    try { Object.keys(own).length ? localStorage.setItem("fo_clubs", JSON.stringify(own)) : localStorage.removeItem("fo_clubs"); } catch (e) {}
    clubs.set(own, nameOf);
  }

  // Two clubs with the same body would make two orbits look like one, so a colour that is taken swaps places.
  function choose(hex) {
    const before = { ...of(club) };
    const twin = part === "all" || part === "body" ? ORDER.map(([c]) => c).find((c) => c !== club && of(c).body === hex) : null;
    if (part === "all") {
      if (twin) own[twin] = before;
      own[club] = Object.fromEntries(clubs.PARTS.map((p) => [p, hex]));
    } else {
      if (twin) own[twin] = { ...of(twin), body: before.body };
      own[club] = { ...before, [part]: hex };
    }
    save();
    draw(twin ? `Your ${nameOf(hex)} was already in use, so those two clubs swapped colours.` : close() || "");
    track("Club colours", { club, part, colour: nameOf(hex) });
  }

  // a colour from the picker can be nearly the same as another club
  function close() {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const a = rgb(of(ORDER[i][0]).body), b = rgb(of(ORDER[j][0]).body);
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 60) return "Two of your clubs look almost the same, so their orbits are hard to tell apart.";
    }
    return "";
  }

  function draw(note = "") {
    const now = part === "all" ? of(club).body : of(club)[part];
    const whole = part !== "all" || new Set(Object.values(of(club))).size === 1; // our own design is not one colour
    $("#clubs").innerHTML = `
      <p class="clubs-intro">Most clubs are orange. Change them to match your own.</p>
      <div class="club-tabs" role="group" aria-label="Which club">${ORDER.map(([c, name]) =>
        `<button type="button" data-club="${c}" aria-pressed="${c === club}">${clubIcon(c)}<span>${name}${own[c] ? `<small>→ ${esc(nameOf(own[c].body))}</small>` : ""}</span></button>`).join("")}</div>
      ${parts ? `<div class="seg club-parts" role="group" aria-label="Which part">${["all", ...clubs.PARTS].map((p) =>
        `<button type="button" data-part="${p}" aria-pressed="${p === part}">${p === "all" ? "Whole club" : p[0].toUpperCase() + p.slice(1)}</button>`).join("")}</div>` : ""}
      <div class="palette" role="group" aria-label="Colour">${PALETTE.map(([name, hex]) =>
        `<button type="button" data-hex="${hex}" style="--c:${hex}" title="${name}" aria-label="${name}" aria-pressed="${whole && hex === now}"></button>`).join("")}
        <label class="picker" title="Another colour"><input type="color" id="club-picker" value="${now}" aria-label="Another colour"><span>Other…</span></label></div>
      <p class="clubs-note" role="status">${esc(note)}</p>
      <div class="clubs-actions"><button type="button" class="reset" data-parts aria-expanded="${parts}">${parts ? "One colour per club" : "Customize parts"}</button>
        ${Object.keys(own).length ? `<button type="button" class="reset" data-clubs-reset>Reset colours</button>` : ""}</div>`;
    $("#clubs-n").textContent = Object.keys(own).length ? `· ${Object.keys(own).length}` : "";
  }

  // drawing again removes the button that was pressed: give the keyboard its place back
  const again = (sel) => { const b = $(sel, $("#clubs")); if (b) b.focus({ preventScroll: true }); };
  $("#clubs").addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.club) { club = b.dataset.club; draw(); again(`[data-club="${club}"]`); }
    else if (b.dataset.part) { part = b.dataset.part; draw(); again(`[data-part="${part}"]`); }
    else if (b.dataset.hex) { choose(b.dataset.hex); again(`[data-hex="${b.dataset.hex}"]`); }
    else if ("parts" in b.dataset) { parts = !parts; part = "all"; draw(); again("[data-parts]"); }
    else if ("clubsReset" in b.dataset) { own = {}; parts = false; part = "all"; save(); draw(); again("[data-parts]"); }
  });
  $("#clubs").addEventListener("change", (ev) => { if (ev.target.id === "club-picker") choose(ev.target.value); });

  save();
  draw();
})();
