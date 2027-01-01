/* Funky Orbit — helpers shared by all pages (window.FO). */
(function () {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("en-GB");
  const CLUB = { W: ["w", "white"], B: ["b", "blue"], O: ["o", "orange"], R: ["r", "pink"] };
  const SYNC_THROW = /[0-9a-oq-z]p?/g;

  function boxes(throws, colors) {
    // Each throw gets the colour of the club it throws, from the "Kleuren" tabs of the Sheet.
    return throws.map((t, i) => {
      const c = colors && CLUB[colors[i]];
      return `<b class="${c ? "c-" + c[0] : ""}"${c ? ` title="${NAMES[colors[i]]} club"` : ""}>${esc(t)}</b>`;
    }).join("");
  }

  // the names of the club colours, which the public generator can change (setClubs)
  const NAMES = { W: "white", B: "blue", O: "orange", R: "pink" };

  // One word per throw, for people who don't read the digits. Words and no letters: zip and zap would both be Z, hold and heff both H.
  const THROW_WORDS = { 2: "zip", 4: "hold", 5: "zap", 6: "self", 7: "pass", 8: "heff", 9: "double", a: "trelf", b: "triple" };
  const throwWord = (t) => THROW_WORDS[t.toLowerCase()] || t;

  function siteswap(ss, size, colors, words = false) {
    const throws = words ? [...ss].map(throwWord) : [...ss];
    return `<span class="ss ${size}${words ? " words" : ""}" style="--n:${throws.length}" aria-label="${words ? esc(throws.join(", ")) : `siteswap ${esc(ss)}`}">${boxes(throws, colors)}</span>`;
  }

  // Who throws which part of a sync pattern: the first part is juggler 1, the second juggler 2.
  const JUGGLERS = ["Juggler 1", "Juggler 2"];

  // Sync pattern: juggler A | juggler B, throws like "4p" in one box. With `named`, each part gets its juggler:
  // true for "Juggler 1" / "Juggler 2", or a pair of names.
  function syncPattern(a, b, size, colors, named) {
    const names = Array.isArray(named) ? named : JUGGLERS;
    const ta = a.toLowerCase().match(SYNC_THROW) || [a];
    const tb = (b || "").toLowerCase().match(SYNC_THROW) || [];
    const part = (t, c, i) => {
      const body = `${i ? '<i class="sep" aria-hidden="true"></i>' : ""}${boxes(t, c)}`;
      return named
        ? `<span class="jug named"><span class="jug-throws">${body}</span><small>${esc(names[i])}</small></span>`
        : `<span class="jug">${body}</span>`;
    };
    return `<span class="ss sync ${size}" aria-label="sync ${esc(a)} ${esc(b)}">${part(ta, colors && colors[0], 0)}` +
      (tb.length ? part(tb, colors && colors[1], 1) : "") + `</span>`;
  }


  // ---------- start position: how many clubs, in which colours, in each of the four hands ----------
  // A club starts in the hand that throws it first: the throw at beat t >= 0 whose club was thrown before beat 0.
  // Not sync: juggler 1 (Piet) starts, throws on the even beats and starts with the right hand; juggler 2 (Mees) on the odd beats.
  // Sync: both throw on every beat, both starting right; the first part is Mees's, the second Piet's.
  const CLUB_FILL = { W: "#eeeff2", B: "#1f4fd1", O: "#ee5a2c", R: "#e6386a" };
  const val = (c) => parseInt(c, 36);

  // Every club as { c: colour letter, i: index of the digit that throws it first }, per juggler and hand.
  // Juggler 1 is listed first (shown on the left).
  function startHands(p) {
    const hands = [{ L: [], R: [] }, { L: [], R: [] }]; // [juggler 1, juggler 2]
    const beats = 48;
    if (p.ss) {
      const ss = p.ss.toLowerCase(), n = ss.length;
      for (let t = 0; t < beats; t++) {
        for (let s = t - 12; s < t; s++) {
          if (s + val(ss[((s % n) + n) % n]) !== t) continue;
          if (s < 0) hands[t % 2][Math.floor(t / 2) % 2 ? "L" : "R"].push({ c: p.colors ? p.colors[t % n] : "", i: t % n });
          break;
        }
      }
      return hands;
    }
    const throws = [(p.a || "").toLowerCase().match(SYNC_THROW) || [], (p.b || "").toLowerCase().match(SYNC_THROW) || []];
    const n = throws[0].length;
    if (!n || throws[1].length !== n) return null;
    for (let t = 0; t < beats; t++) {
      for (const j of [0, 1]) {
        let first = Infinity;
        for (let s = t - 12; s < t; s++) for (const k of [0, 1]) {
          const tok = throws[k][((s % n) + n) % n];
          const dest = tok.endsWith("p") ? 1 - k : k;
          if (dest === j && s + val(tok[0]) === t) first = Math.min(first, s);
        }
        if (first < 0) hands[j][t % 2 ? "L" : "R"].push({ c: p.colors && p.colors[j] ? p.colors[j][t % n] : "", i: j * n + (t % n) });
      }
    }
    return hands;
  }

  // The club as in our logo: pink end cap, slim body, white tape, turquoise handle, pink knob
  const clubIcon = (c) => {
    const k = CLUB[c] && CLUB[c][0], ours = OUR_CLUBS[c] || { top: "#d93a78", body: "#5a6683", middle: "#f4f5f7", handle: "#2bb5aa", knob: "#d93a78" };
    const fill = (part) => (k ? `style="fill:var(--club-${k}-${part},${ours[part]});stroke:var(--club-${k}-${part}-edge,none)"` : `fill="${ours[part]}"`);
    return `<svg class="club-ic" viewBox="-13 -2 26 147" aria-hidden="true"><path d="M-4 78H4L3 135.5H-3Z" ${fill("handle")}/><rect x="-5" y="135" width="10" height="7.6" rx="3" ${fill("knob")}/><path d="M-6.4 3.4C-9.6 12-11.6 24-11.6 33C-11.6 45-6.4 60-4.8 74H4.8C6.4 60 11.6 45 11.6 33C11.6 24 9.6 12 6.4 3.4Z" ${fill("body")}/><rect x="-5.2" y="73.6" width="10.4" height="4.6" rx="0.6" ${fill("middle")}/><rect x="-6.6" y="-1.2" width="13.2" height="4.4" rx="1.6" ${fill("top")}/></svg>`;
  };
  // ---------- club colours of the visitor (public generator): from top to bottom, the parts of a club ----------
  // CSS variables on the page, used by the digits (.c-o …) and by clubIcon. Without them: our own clubs.
  const CLUB_PARTS = ["top", "body", "middle", "handle", "knob"];
  const OUR_CLUBS = Object.fromEntries(Object.entries(CLUB_FILL).map(([c, body]) => [c, { top: "#d93a78", body, middle: "#f4f5f7", handle: "#2bb5aa", knob: "#d93a78" }]));
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // clubs: {W: {top, body, middle, handle, knob}, B, O, R}, only the changed ones; nameOf(hex) gives a word for the labels
  function setClubs(clubs, nameOf) {
    const css = document.documentElement.style;
    for (const [c, [k, ours]] of Object.entries(CLUB)) {
      const own = clubs[c];
      for (const part of CLUB_PARTS) {
        const name = `--club-${k}-${part}`;
        own ? css.setProperty(name, own[part]) : css.removeProperty(name);
        // a dark part gets a thin edge, else it disappears on the dark page
        own && luminance(own[part]) < 0.05 ? css.setProperty(`${name}-edge`, "#98a3bd") : css.removeProperty(`${name}-edge`);
      }
      own ? css.setProperty(`--club-${k}-ink`, luminance(own.body) > 0.3 ? "#15203b" : "#fff") : css.removeProperty(`--club-${k}-ink`);
      NAMES[c] = own ? nameOf(own.body) : ours;
    }
  }

  // As in our videos: Mees on the left, Piet on the right; Piet (juggler 1) starts. Per hand the clubs in
  // the order they are thrown. `shown(i)` says whether the colour of digit i may be shown (for "Hide colours").
  // `numbered` (public generator): Juggler 1, who starts, on the left and Juggler 2 on the right, without our names.
  function startHtml(p, shown = () => true, numbered = false) {
    const hands = startHands(p);
    if (!hands) return "";
    // Not sync: Piet is juggler 1. Sync: part A is Mees's, part B Piet's.
    const piet = p.ss ? 0 : 1;
    const jugglers = numbered ? [
      { name: "Juggler 1", h: hands[0], starts: !!p.ss },
      { name: "Juggler 2", h: hands[1] },
    ] : [
      { name: "Mees", h: hands[1 - piet] },
      { name: "Piet", h: hands[piet], starts: !!p.ss }, // in sync patterns both start together
    ];
    const hand = (side, list) => {
      const cs = list.map((x) => (shown(x.i) ? x.c : ""));
      const label = `${side === "L" ? "left" : "right"} hand: ${list.length} club${list.length === 1 ? "" : "s"}` +
        (cs.some(Boolean) ? ` (${cs.map((c) => NAMES[c] || "hidden").join(", ")})` : "");
      return `<div class="hand" aria-label="${label}"><span class="hl"><span>${side}</span><b>${list.length}</b></span><span class="clubs">${cs.map(clubIcon).join("")}</span></div>`;
    };
    return `<div class="start" role="group" aria-label="Start position">${jugglers.map((j) =>
      `<div class="jug-start"><span class="jn">${j.name}${j.starts ? ' <em class="starts">starts</em>' : ""}</span><div class="hands">${hand("L", j.h.L)}${hand("R", j.h.R)}</div></div>`).join("")}</div>`;
  }

  // A siteswap is cyclic, so 6966 also finds 9666: search in the pattern written twice.
  function cyclicIncludes(ss, q) {
    ss = (ss || "").toLowerCase();
    return !!q && q.length <= ss.length && (ss + ss).includes(q);
  }

  // The throws in a pattern. A sync throw counts as the siteswap throw with the same spin (as in the difficulty rules):
  // 3p ~ 7 single pass, 4p ~ 9 double pass, 5p ~ b triple pass, 3 ~ 6, 4 ~ 8, 5 ~ a, 1 ~ 2 zip
  const SYNC_AS = { "3p": "7", "4p": "9", "5p": "b", "3": "6", "4": "8", "5": "a", "1": "2" };
  function throwsOf(p) {
    if (p._throws) return p._throws;
    const t = p.ss
      ? [...p.ss.toLowerCase()]
      : (((p.a || "") + " " + (p.b || "")).toLowerCase().match(SYNC_THROW) || []).map((x) => SYNC_AS[x] || x);
    return (p._throws = new Set(t));
  }

  // Dragons (9_5): a 9 and a 5 by the same juggler, one throw apart, so two beats later in the siteswap, cyclic.
  // The same count as the milestones (site/add/milestones.js), which adds up to the Sheet's total; sync has none.
  function dragonsOf(p) {
    const ss = (p.ss || "").toLowerCase(), n = ss.length;
    let d = 0;
    for (let i = 0; i < n; i++) if (ss[i] === "9" && ss[(i + 2) % n] === "5") d++;
    return d;
  }

  // Clubs = throw sum / period; a sync pattern counts the throws of both jugglers per beat.
  function clubsOf(p) {
    if (p.ss) return [...p.ss.toLowerCase()].reduce((s, c) => s + parseInt(c, 36), 0) / p.ss.length;
    const ta = (p.a || "").toLowerCase().match(SYNC_THROW) || [], tb = (p.b || "").toLowerCase().match(SYNC_THROW) || [];
    return [...ta, ...tb].reduce((s, t) => s + parseInt(t[0], 36), 0) / Math.max(1, ta.length);
  }

  // What one juggler throws (#52): every second throw, so positions 0, 2, 4, … of an odd period, wrapping around.
  // "" for sync and popcorn patterns, which are only searched as they are written.
  function localSiteswap(ss) {
    ss = (ss || "").toLowerCase();
    const n = ss.length;
    if (!/^[0-9a-z]+$/.test(ss) || n % 2 === 0) return "";
    return Array.from({ length: n }, (_, i) => ss[(i * 2) % n]).join("");
  }
  // q (no spaces) finds this siteswap only through its local notation
  const matchesLocal = (ss, q) => !cyclicIncludes(ss, q) && cyclicIncludes(localSiteswap(ss), q);
  // The label that says why a search result is there; q is the lower case search text. Nothing when it also matches otherwise.
  function localTag(ss, name, q) {
    if (!matchesLocal(ss, q.replace(/\s+/g, "")) || (name || "").toLowerCase().includes(q)) return "";
    return `<span class="local-tag">local ${esc(localSiteswap(ss))}</span>`;
  }

  function updated(iso) {
    if (!iso) return "";
    return "Updated " + new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  // ---------- rating, date, video player ----------
  const PREVIEW = !!window.FUNKY_PREVIEW; // no YouTube embeds and no API in the preview

  function stars(r) {
    if (r == null) return `<span class="unrated">not rated yet</span>`;
    const pct = Math.max(0, Math.min(100, (r / 5) * 100));
    return `<span class="stars" style="--pct:${pct}%" role="img" aria-label="${r} out of 5 stars" title="${r} / 5"></span>`;
  }

  // One date format everywhere: "Sat 26 Sep 2026" (the browser would write "Sept")
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function day(d) {
    if (typeof d === "string") d = new Date(d + "T12:00:00");
    return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  // "today", "yesterday", "3 days ago"
  function ago(d) {
    if (typeof d === "string") d = new Date(d + "T12:00:00");
    const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
    const n = Math.round((midnight(new Date()) - midnight(d)) / 864e5);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  }

  function when(p) {
    if (!p.date) return "";
    return p.time ? `${day(p.date)} · ${p.time}` : day(p.date);
  }

  // Sharp thumbnails: in hqdefault (480×360) a short is only 202×360 pixels. hq720 has the short as 405×720 in its
  // middle, oardefault (shorts only) the whole 1080×1920 frame; `w` counts the part we show, so sharp screens get the big one.
  // object-fit: cover crops each to the video's shape. If a size is missing, hqdefault, else just the poster.
  // A missing thumbnail comes with YouTube's small grey placeholder (a 404 that still loads), so check the size too.
  function thumb(p, sizes) {
    if (PREVIEW) return "";
    const yt = `https://i.ytimg.com/vi_webp/${p.youtubeId}/`;
    const srcset = p.isShort ? `${yt}hq720.webp 405w, ${yt}oardefault.webp 1080w` : `${yt}hq720.webp 1280w`;
    return `<img src="https://i.ytimg.com/vi/${p.youtubeId}/hqdefault.jpg" srcset="${srcset}" sizes="${sizes}" alt="" loading="lazy" onload="if(this.naturalWidth<200)this.onerror()" onerror="if(this.srcset){this.removeAttribute('srcset')}else{this.remove()}">`;
  }

  function player(p) {
    const url = p.isShort ? `https://www.youtube.com/shorts/${p.youtubeId}` : `https://www.youtube.com/watch?v=${p.youtubeId}`;
    const play = `<span><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>`;
    const poster = `<div class="poster">${esc(p.siteswap)}<small>${esc(p.name || p.family)}</small></div>`;
    const img = thumb(p, "(max-width: 640px) 100vw, 400px");
    const btn = PREVIEW
      ? `<a class="play" href="${url}" target="_blank" rel="noopener" aria-label="Watch ${esc(p.siteswap)} on YouTube">${play}</a>`
      : `<button type="button" class="play" data-play="${p.youtubeId}" data-ss="${esc(p.siteswap)}" aria-label="Play video of ${esc(p.siteswap)}">${play}</button>`;
    return `<div class="player ${p.isShort ? "" : "wide"}">${poster}${img}${btn}</div>`;
  }

  // ---------- difficulty: half stars + the score, with a short explanation on hover (or tap on a phone) ----------
  const half = (n) => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));

  // `explain` false: just the stars and the score, without the explanation (e.g. in a small pop-up)
  function difficulty(p, maxScore, explain = true, name = "") { // name: the word behind the score (public generator)
    const pct = Math.max(0, Math.min(100, (p.stars / 5) * 100));
    const starsHtml = `<span class="stars" style="--pct:${pct}%" role="img" aria-label="${p.stars} out of 5 stars"></span>`;
    if (!explain) return `${starsHtml} <span class="score">${half(p.stars)} ★ · ${p.score}</span>`;
    return `${starsHtml}
      ${name ? `<span class="score-name">` : ""}<span class="score tip" tabindex="0" aria-describedby="score-tip">${half(p.stars)} ★ · ${p.score}
      <span class="tip-text" id="score-tip" role="tooltip"><b>Difficulty score ${p.score}</b>
        It adds up how hard the throws are (more spins and more passes are harder; selfs and zips give a moment of rest)
        plus extra points for tricky combinations, such as a dragon (9_5), a 5 next to a triple, or two triples in a row.
        ${myLevel && !POP.ours ? "Your own levels count too: a throw that is harder for you than for us adds points, an easier one takes some off. " : ""}The patterns go from about ${myLevel && !POP.ours ? "0" : "1"} (easiest) to ${Math.ceil(maxScore)} (hardest).
        ½ ★ is a score below 4 and 5 ★ is 18.5 or more; in the middle the steps are smallest, so half a star there is 1 to 1.5 points.
        <a class="tip-link" href="/rules/#difficulty">How the score works →</a></span></span>${name ? ` <span class="star-name">${name}</span></span>` : ""}`;
  }

  // ---------- personal difficulty (4.0.0): the visitor says how hard each throw is, and every star on the site follows ----------
  // The Sheet's score is ours, so it already holds how good we are: OUR_LEVELS. Per throw only the difference between the
  // visitor's level and ours counts: 1 point per step, and 0.4 more for every next time the same juggler throws it.
  // Someone with exactly our levels gets exactly our stars. Without a choice (fo_level) everything shows our rating.
  const LEVEL_KEY = "fo_level";
  const LEVELS = [
    { id: 2, name: "Learning", hint: "I can't do it reliably yet" },
    { id: 1, name: "Comfortable", hint: "it usually works" },
    { id: 0, name: "Easy", hint: "I don't have to think about it" },
  ];
  const LEVEL_THROWS = [
    { title: "Passes", list: [["5", "zap"], ["7", "single pass"], ["9", "double pass"], ["b", "triple pass"]] },
    { title: "Selfs", list: [["4", "hold"], ["8", "heff, double self"], ["a", "triple self"]] },
  ];
  const OUR_LEVELS = { 4: 0, 5: 0, 7: 0, 8: 0, 9: 0, a: 1, b: 1 };
  const LEVEL_NEXT = 0.4;
  const STAR_NAMES = [[5, "Extreme"], [4.5, "Very hard"], [3.5, "Hard"], [2.5, "Challenging"], [1.5, "Moderate"], [0, "Relaxed"]];
  const starName = (n) => STAR_NAMES.find(([from]) => n >= from)[1];
  const STAR_FROM = [[18.5, 5], [15.5, 4.5], [12.5, 4], [10, 3.5], [8.5, 3], [7.5, 2.5], [6.5, 2], [5.5, 1.5], [4, 1], [0, 0.5]]; // as in rules/engine.js

  function readLevel() {
    try {
      const l = JSON.parse(localStorage.getItem(LEVEL_KEY) || "null");
      if (l && l[4] === undefined) l[4] = OUR_LEVELS[4]; // saved before 4.3.0, which added the 4: the stars stay as they were
      return l && Object.keys(OUR_LEVELS).every((t) => [0, 1, 2].includes(l[t])) ? l : null;
    } catch (e) { return null; }
  }
  let myLevel = readLevel();

  // the points for one juggler's throws
  function levelPoints(seq, level) {
    let sum = 0;
    for (const t of Object.keys(OUR_LEVELS)) {
      const n = [...seq].filter((c) => c === t).length;
      if (n) sum += (level[t] - OUR_LEVELS[t]) * (1 + LEVEL_NEXT * (n - 1));
    }
    return sum;
  }
  function personalScore(p, level) {
    let score;
    if (p.ss) score = p.ourScore + levelPoints(p.ss.toLowerCase(), level);
    else {
      // sync: each juggler apart, and the harder side counts, which can be the other one now
      const R = window.FORules, r = R && R.score({ a: p.a.toLowerCase(), b: p.b.toLowerCase() });
      if (r && r.sides) score = p.ourScore + Math.max(...r.sides.map((s) => s.exact + levelPoints(s.seq, level))) - r.exact;
      else score = p.ourScore + Math.max(...[p.a, p.b].map((s) => levelPoints((s.toLowerCase().match(SYNC_THROW) || []).map((x) => SYNC_AS[x] || x), level)));
    }
    return Math.max(0, Math.round(score * 10 + 1e-6) / 10);
  }
  // Puts the visitor's score and stars on every pattern of data.json; ours stay in ourScore and ourStars.
  function applyLevel(all) {
    for (const p of all || []) {
      if (p.ourScore === undefined) { p.ourScore = p.score; p.ourStars = p.stars; }
      const own = myLevel && p.ourScore != null;
      p.score = own ? personalScore(p, myLevel) : p.ourScore;
      p.stars = own ? STAR_FROM.find(([from]) => p.score >= from)[1] : p.ourStars;
    }
  }
  function saveLevel(level) {
    myLevel = level;
    try { level ? localStorage.setItem(LEVEL_KEY, JSON.stringify(level)) : localStorage.removeItem(LEVEL_KEY); } catch (e) {}
    if (!POP.ours) {
      applyLevel(POP.all);
      POP.maxScore = Math.max(0, ...POP.all.map((p) => p.score || 0));
    }
    document.querySelectorAll("[data-diff-key]").forEach((el) => { el.outerHTML = diffRow(el.dataset.diffKey); });
    document.querySelectorAll("[data-level-note]").forEach((el) => { el.outerHTML = levelNote(); });
    document.dispatchEvent(new Event("fo:level")); // the page draws its stars again
  }
  // Whose stars these are, and the way to change it. Nothing on pages that always show ours.
  const levelNote = () => (POP.ours ? "" : `<button type="button" class="level-note" data-level-note aria-haspopup="dialog">${myLevel ? "Your rating · change" : "Our rating · make it yours"}</button>`);

  function openLevel() {
    let dlg = document.getElementById("level-dialog");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "modal wish-dialog level-dialog";
      dlg.id = "level-dialog";
      dlg.setAttribute("aria-labelledby", "level-title");
      document.body.appendChild(dlg);
      dlg.addEventListener("click", (ev) => {
        if (ev.target === dlg || ev.target.closest("[data-level-close]")) { dlg.close(); return; }
        if (ev.target.closest("[data-level-reset]")) { track("Set difficulty", { reset: true }); saveLevel(null); dlg.close(); }
      });
      dlg.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const level = {};
        for (const t of Object.keys(OUR_LEVELS)) level[t] = +dlg.querySelector(`input[name="lv-${t}"]:checked`).value;
        track("Set difficulty", level);
        saveLevel(level);
        dlg.close();
      });
    }
    const now = myLevel || { 4: 1, 5: 1, 7: 1, 8: 1, 9: 1, a: 1, b: 1 };
    const row = ([t, name]) => `<fieldset class="level-row"><legend><b class="mono">${t}</b> ${name}</legend><div class="level-choice">${LEVELS.map((l) =>
      `<label><input type="radio" name="lv-${t}" value="${l.id}"${now[t] === l.id ? " checked" : ""}><span>${l.name}</span></label>`).join("")}</div></fieldset>`;
    dlg.innerHTML = `<form class="wish-form">
      <button type="button" class="modal-close" data-level-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
      <h2 id="level-title">Set your ability</h2>
      <p>How well do you do each throw? The stars on the whole site then fit you.</p>
      <ul class="level-help">${LEVELS.map((l) => `<li><b>${l.name}</b>: ${l.hint}</li>`).join("")}</ul>
      ${LEVEL_THROWS.map((g) => `<h3 class="label">${g.title}</h3>${g.list.map(row).join("")}`).join("")}
      <p class="wish-note">Can't do a throw? Leave it out under Throws${location.pathname === "/gen/" ? "" : ` in the <a href="/gen/">Generator</a>`}.</p>
      <div class="level-actions"><button type="submit" class="draw">Save</button>${myLevel ? `<button type="button" class="reset" data-level-reset>Reset to Piet &amp; Mees' rating</button>` : ""}</div>
      <p class="wish-note">Saved on this device only.</p>
    </form>`;
    dlg.showModal();
  }
  document.addEventListener("click", (ev) => { if (ev.target.closest("[data-level-note], [data-level-open]")) openLevel(); });

  // ---------- visitor statistics (Umami, self-hosted: web/nginx.conf passes /u/ on to it) ----------
  // Page views, referrers, countries, devices and visit times come with the tracker; track() adds our own events.
  // Not on our own devices (admin password saved), not in the preview and not on localhost.
  const UMAMI_ID = "fd019cf8-5568-45b0-8e3e-d16b7b38c1fe"; // the website ID from the Umami dashboard; empty = no statistics
  const stored = (key) => { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } };
  const ADMIN = !!stored("fo_admin");
  const LOGGED_IN = ADMIN || !!stored("fo_swipe");
  const STANDALONE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (UMAMI_ID && !ADMIN && !PREVIEW && /(^|\.)funkyorbit\.nl$/.test(location.hostname)) {
    // Searching changes ?q= in the address with every letter: count that as a page view only when the page itself changes.
    let lastPath = null;
    window.foBeforeSend = (type, payload) => {
      if (type !== "event" || payload.name) return payload;
      const path = new URL(payload.url, location.href).pathname;
      if (path === lastPath) return null;
      lastPath = path;
      return payload;
    };
    const s = document.createElement("script");
    s.defer = true;
    s.src = "/u/script.js";
    s.dataset.websiteId = UMAMI_ID;
    s.dataset.beforeSend = "foBeforeSend";
    s.dataset.performance = "true"; // page speed (Web Vitals)
    if (STANDALONE) s.dataset.tag = "app"; // visits from the installed web app
    document.head.appendChild(s);
  }
  function track(name, data) {
    try { if (window.umami) window.umami.track(name, data); } catch (e) {}
  }
  // A search is counted once the visitor stops typing for 2 seconds, not with every letter
  let searchTimer = null;
  function trackSearch(q) {
    clearTimeout(searchTimer);
    q = String(q || "").trim().toLowerCase().slice(0, 50);
    if (q) searchTimer = setTimeout(() => track("Search", { query: q, page: location.pathname }), 2000);
  }
  window.addEventListener("appinstalled", () => track("Install app"));

  // ---------- likes: one per visitor (cookie + localStorage), counted by the likes API ----------
  function visitorId() {
    let id = null;
    const m = document.cookie.match(/(?:^|;\s*)fo_visitor=([A-Za-z0-9-]{8,64})/);
    if (m) id = m[1];
    if (!id) { try { id = localStorage.getItem("fo_visitor"); } catch (e) {} }
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
    }
    try { localStorage.setItem("fo_visitor", id); } catch (e) {}
    try { document.cookie = `fo_visitor=${id}; max-age=${60 * 60 * 24 * 400}; path=/; samesite=lax`; } catch (e) {}
    return id;
  }
  const VISITOR = visitorId();
  let state = { counts: {}, liked: new Set() };
  const heart = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.5 0 5.4 3.5 4.1 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" stroke-linejoin="round"/></svg>`;

  const likes = {
    button(id) {
      const on = state.liked.has(id);
      return `<button type="button" class="like" data-like="${id}" aria-pressed="${on}" aria-label="${on ? "Remove like" : "Like this video"}">${heart}<span>${state.counts[id] || 0}</span></button>`;
    },
    async load() {
      if (PREVIEW) {
        try { state.liked = new Set(JSON.parse(localStorage.getItem("fo_liked") || "[]")); } catch (e) {}
        state.liked.forEach((id) => (state.counts[id] = 1));
        return;
      }
      try {
        const r = await fetch(`/api/likes?visitor=${encodeURIComponent(VISITOR)}`, { cache: "no-store" });
        if (!r.ok) throw new Error(r.status);
        const j = await r.json();
        state = { counts: j.counts || {}, liked: new Set(j.liked || []) };
      } catch (e) { /* without the API, just no counters */ }
    },
    async toggle(id) {
      const on = !state.liked.has(id);
      track(on ? "Like" : "Unlike", { video: id });
      // update right away (every button for this video), then confirm with the server
      on ? state.liked.add(id) : state.liked.delete(id);
      state.counts[id] = Math.max(0, (state.counts[id] || 0) + (on ? 1 : -1));
      const redraw = () => document.querySelectorAll(`[data-like="${id}"]`).forEach((b) => (b.outerHTML = likes.button(id)));
      redraw();
      if (PREVIEW) {
        try { localStorage.setItem("fo_liked", JSON.stringify([...state.liked])); } catch (e) {}
        return;
      }
      try {
        const r = await fetch("/api/like", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ video: id, visitor: VISITOR, liked: on }),
        });
        if (r.ok) { state.counts[id] = (await r.json()).count; redraw(); }
      } catch (e) {}
    },
  };

  document.addEventListener("click", (ev) => {
    const like = ev.target.closest("[data-like]");
    if (like) { likes.toggle(like.dataset.like); return; }
    const play = ev.target.closest("[data-play]");
    if (play) playVideo(play);
  });

  function playVideo(play) {
    track("Play video", { siteswap: play.dataset.ss || play.dataset.play, video: play.dataset.play });
    play.parentElement.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${play.dataset.play}?autoplay=1&playsinline=1&rel=0" title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  }

  // ---------- pattern pop-up, on Progress and All patterns ----------
  // Every pattern opens it: thrown ones with their video and our rating, the others as "Not thrown yet".
  // All show the families, the known name and the difficulty. initPopup(data) first; then openPattern(key).
  const POP = { items: new Map(), done: new Map(), firstTry: new Set(), maxScore: 0, all: [], ours: false, list: null, index: 0, autoplay: false };
  const doneRow = (key) => POP.done.get(key);

  // saveable: the pop-up has the "Save this pattern" button on logged-in devices (All patterns #69, Generator, Requests & lists)
  // ours: this page always shows our own difficulty, also when the visitor set their own (FO.level)
  // extra: also the patterns that are not on the list (data.extra), only for the public generator and All patterns
  function initPopup(data, { saveable = false, ours = false, extra = false } = {}) {
    POP.saveable = saveable;
    POP.ours = ours;
    data.extra = extra ? extraPatterns(data.extra) : [];
    POP.all = [...(data.all || []), ...data.extra];
    if (!ours) applyLevel(POP.all);
    if (saveable) loadSaved();
    setStories(data);
    for (const p of POP.all) {
      if (!POP.items.has(p.key)) POP.items.set(p.key, []);
      POP.items.get(p.key).push(p);
      POP.maxScore = Math.max(POP.maxScore, p.score || 0);
    }
    for (const p of data.patterns || []) { // Done, newest first
      const have = POP.done.get(p.key); // the row to show: the newest with a video, else the newest
      if (!have || (!have.youtubeId && p.youtubeId)) POP.done.set(p.key, p);
      if (p.firstTry) POP.firstTry.add(p.key);
    }
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    dlg.id = "modal";
    dlg.setAttribute("aria-labelledby", "modal-title");
    const icon = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    dlg.innerHTML = `<button type="button" class="modal-close" id="modal-close" aria-label="Close">${icon("M6 6l12 12M18 6L6 18")}</button>
      <button type="button" class="modal-close modal-nav up" id="modal-prev" aria-label="Previous video" hidden>${icon("M5 15l7-7 7 7")}</button>
      <button type="button" class="modal-close modal-nav down" id="modal-next" aria-label="Next video" hidden>${icon("M5 9l7 7 7-7")}</button>
      <div id="modal-body"></div>`;
    document.body.appendChild(dlg);
    loadWishes();
    // stop the video when the pop-up closes (button, Esc or a click next to it)
    // (the close event comes a moment later: when another pop-up was opened in the meantime, keep that one)
    dlg.addEventListener("close", () => {
      if (dlg.open) return;
      dlg.querySelector("#modal-body").innerHTML = "";
      document.documentElement.classList.remove("pop-open");
    });
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg || ev.target.closest("#modal-close")) closePopup();
      else if (ev.target.closest("#modal-prev")) stepPopup(-1);
      else if (ev.target.closest("#modal-next")) stepPopup(1);
    });
    dlg.addEventListener("keydown", (ev) => {
      if (!POP.list) return;
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
      if (step) { ev.preventDefault(); stepPopup(step); }
    });
    // swipe up for the next video, down for the previous one, unless the pop-up itself still has room to scroll.
    // A playing video takes its own touches (YouTube's frame), so there the arrows are the way.
    let start = null;
    dlg.addEventListener("touchstart", (ev) => { start = ev.touches.length === 1 ? ev.touches[0] : null; }, { passive: true });
    dlg.addEventListener("touchend", (ev) => {
      if (!start || !POP.list) return;
      const t = ev.changedTouches[0], dy = t.clientY - start.clientY, dx = t.clientX - start.clientX;
      start = null;
      if (Math.abs(dy) < 50 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
      const card = dlg.querySelector(".modal-card");
      const atEnd = dy < 0 ? card.scrollTop + card.clientHeight >= card.scrollHeight - 1 : card.scrollTop <= 0;
      if (atEnd) stepPopup(dy < 0 ? 1 : -1);
    }, { passive: true });
    // a swipe never moves the page behind the pop-up; only a pop-up taller than the screen scrolls itself
    dlg.addEventListener("touchmove", (ev) => {
      const card = ev.target.closest(".modal-card");
      if (!card || card.scrollHeight <= card.clientHeight) ev.preventDefault();
    }, { passive: false });
  }

  // The Sheet has only the siteswap and the name of an extra pattern: the rules give it its colours and stars.
  function extraPatterns(list) {
    const R = window.FORules;
    if (!R) return [];
    return (list || []).map((x) => {
      const p = { ss: x.ss }, r = R.score(p);
      return { ...x, extra: true, kind: "Extra", family: "Extra pattern", done: false, colors: R.colours(p).code, score: r.score ?? null, stars: r.stars ?? null };
    });
  }

  // options: `row` (the Done row to show, when not the usual one), or `list` + `index` (a list of Done rows with
  // videos to go through with the arrows or by swiping), which also starts the video.
  function openPattern(key, { row = null, list = null, index = 0 } = {}) {
    POP.list = list;
    POP.index = index;
    showPopup(key, list ? list[index] : row || POP.done.get(key), !!list);
  }

  function stepPopup(step) {
    const next = POP.index + step;
    if (!POP.list || next < 0 || next >= POP.list.length) return;
    POP.index = next;
    showPopup(POP.list[next].key, POP.list[next], true);
  }

  function closePopup() {
    const dlg = document.getElementById("modal");
    if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
  }

  // The stories on Behind the Name (#55): a name with a story links to it, every other name stays plain text.
  // Stories are matched by the whole name; a pattern with more names has them separated by "; ".
  const storySlug = (name) => String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const STORIES = new Set();
  function setStories(data) {
    for (const n of data.names || []) STORIES.add(n.name.trim().toLowerCase());
  }
  const nameLinks = (name) => String(name || "").split(/;\s*/).map((n) =>
    (STORIES.has(n.trim().toLowerCase()) ? `<a class="name-link" href="/names/#${storySlug(n)}" title="The story behind this name">${esc(n)}</a>` : esc(n))).join("; ");

  // A pattern by its key, in club colours: as we threw it, else as it is on the list. `fallback` when it is on neither.
  function patternHtml(key, size, fallback = "") {
    const row = POP.done.get(key), item = (POP.items.get(key) || [])[0];
    if (item && item.kind === "Sync") return syncPattern(item.a, item.b, size, item.colors);
    if (row) return siteswap(row.siteswap, size, row.colors);
    return item ? siteswap(item.ss, size, item.colors) : siteswap(fallback, size);
  }
  const familiesOf = (key, row) => {
    const items = POP.items.get(key) || [];
    return items.length ? [...new Set(items.map((x) => x.family))] : [(row || POP.done.get(key) || {}).family].filter(Boolean);
  };
  const isKnown = (key) => POP.items.has(key) || POP.done.has(key);

  function showPopup(key, p, autoplay) {
    const items = POP.items.get(key) || [];
    if (!items.length && !p) return;
    const item = items[0] || {};
    const families = familiesOf(key, p);
    const dlg = document.getElementById("modal");
    dlg.querySelector("#modal-body").innerHTML = patternCard(key, p);
    const prev = dlg.querySelector("#modal-prev"), next = dlg.querySelector("#modal-next");
    prev.hidden = next.hidden = !POP.list || POP.list.length < 2;
    prev.disabled = POP.index === 0;
    next.disabled = !POP.list || POP.index >= POP.list.length - 1;
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
    document.documentElement.classList.add("pop-open");
    track("Open pattern", { siteswap: item.kind === "Sync" ? `${item.a} | ${item.b}` : item.ss || p.siteswap, family: families[0], done: !!p });
    const play = autoplay && dlg.querySelector("[data-play]");
    if (play) playVideo(play);
  }

  // drawn again when the visitor changes their levels
  function diffRow(key) {
    return `<div class="pop-row pop-diff" data-diff-key="${esc(key)}"><span class="pop-label">Difficulty</span> ${difficulty(POP.items.get(key)[0], POP.maxScore, false)} ${levelNote()}</div>`;
  }

  function patternCard(key, p) {
    const items = POP.items.get(key) || [];
    const item = items[0] || {}; // a pattern that is not on the list only has its Done row
    const families = familiesOf(key, p);
    const name = (p && p.name) || item.name;
    const pat = item.kind === "Sync"
      ? syncPattern(item.a, item.b, "lg", item.colors)
      : siteswap(item.ss || p.siteswap, "lg", item.colors || (p && p.colors));
    const diff = item.stars != null ? diffRow(key) : "";
    const video = !p ? "" : p.youtubeId
      ? player(p)
      : `<div class="player no-video"><div class="poster">${esc(p.siteswap)}<small>Thrown, video coming soon</small></div></div>`;
    return `
      <article class="card modal-card${p ? "" : " not-thrown"}">
        ${video}
        <div class="meta">
          <div class="meta-top">
            <div class="title" id="modal-title"><div class="title-row">${pat}${POP.firstTry.has(key) ? `<span class="first-try">First try!</span>` : ""}</div>${name ? `<span class="pname">${nameLinks(name)}</span>` : ""}</div>
            ${p && p.youtubeId ? likes.button(p.youtubeId) : ""}
          </div>
          ${p || item.extra ? "" : `<span class="not-yet">Not thrown yet</span>`}
          <span class="fam">${families.map(esc).join("<br>")}${item.extra ? " · not on our list" : ""}</span>
          ${items.length ? startHtml(item) : ""}
          ${p ? `<div class="pop-row"><span class="pop-label">Rating</span> ${stars(p.rating)}</div>` : ""}
          ${diff}
          ${POP.saveable && !item.extra ? saveButton(key) : ""}
          ${items.length && !p && !item.extra ? wishButton(key) : ""}
          ${p ? `<span class="when">${esc(when(p))}${p.location ? ` · ${esc(p.location)}` : ""}</span>` : ""}
        </div>
      </article>`;
  }

  // ---------- Our own lists (logged in): save a pattern as practised, for a workshop or to throw again ----------
  // A pattern can be on more than one list. After every change the page gets a "fo:saved" event to draw its lists again.
  const LISTS = [ // the same ids as SAVED_LISTS in likes.py
    { id: "practised", name: "Practised", title: "Practised, not filmed yet", hint: "Still has to be filmed; also in the Generator and on the Add page" },
    { id: "workshop", name: "Workshop", title: "For a workshop", hint: "Good to use in a workshop" },
    { id: "again", name: "Throw again", title: "Fun to throw again", hint: "One we want to do another time" },
  ];
  const SAVED = new Map(LISTS.map((l) => [l.id, new Set()])); // newest first
  const savedKeys = (list) => [...SAVED.get(list)];
  async function savedApi(method, body) {
    const r = await fetch("/api/saved", { method, cache: "no-store", headers: { Authorization: `Bearer ${stored("fo_admin")}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body) });
    return r.ok ? r.json() : null;
  }
  function savedLabel(key) {
    const on = LISTS.filter((l) => SAVED.get(l.id).has(key));
    return !on.length ? "Save this pattern" : on.length === 1 ? `${on[0].name} ✓` : `On ${on.length} lists ✓`;
  }
  function savedChanged() {
    document.querySelectorAll("[data-save]").forEach((b) => {
      b.textContent = savedLabel(b.dataset.save);
      b.classList.toggle("on", LISTS.some((l) => SAVED.get(l.id).has(b.dataset.save)));
    });
    document.dispatchEvent(new Event("fo:saved"));
  }
  async function loadSaved() {
    if (!stored("fo_admin")) return;
    const j = await savedApi("GET").catch(() => null);
    if (!j) return;
    SAVED.forEach((keys) => keys.clear());
    j.saved.forEach((x) => { const keys = SAVED.get(x.list || "practised"); if (keys) keys.add(x.key); });
    savedChanged();
  }
  // true when it is saved; without an answer from the server the change is undone
  async function setSaved(key, list, on) {
    const before = savedKeys(list);
    const put = (keys) => { SAVED.set(list, new Set(keys)); savedChanged(); };
    put(on ? [key, ...before.filter((k) => k !== key)] : before.filter((k) => k !== key));
    const ok = !!(await savedApi(on ? "POST" : "DELETE", { key, list }).catch(() => null));
    if (!ok) {
      const now = savedKeys(list).filter((k) => k !== key);
      put(on ? now : [key, ...now]);
    }
    return ok;
  }
  // nothing for visitors, or for a pattern that is not on the list of 913
  function saveButton(key) {
    if (!stored("fo_admin") || !POP.items.has(key)) return "";
    const on = LISTS.some((l) => SAVED.get(l.id).has(key));
    return `<button type="button" class="pick-save${on ? " on" : ""}" data-save="${esc(key)}" aria-haspopup="dialog">${savedLabel(key)}</button>`;
  }
  // the rows of one list, for a <ul class="saved-list">; the clicks are handled below
  function savedListHtml(list) {
    return savedKeys(list).filter((key) => POP.items.has(key)).map((key) => {
      const item = POP.items.get(key)[0];
      const ss = item.ss || item.alt || `${item.a} ${item.b}`; // as the Done tab writes it
      return `<li><button type="button" class="saved-open" data-open-saved="${esc(key)}" aria-label="${esc(ss)}: show details">${patternHtml(key, "sm", key)}${item.name ? `<small>${esc(item.name)}</small>` : ""}</button>
        ${POP.done.has(key) ? "" : `<a href="/add/?ss=${encodeURIComponent(ss)}">Add →</a>`}<button type="button" class="saved-x" data-unsave="${esc(key)}" data-list="${list}" aria-label="Remove ${esc(ss)} from this list">×</button></li>`;
    }).join("");
  }

  function openSave(key) {
    let dlg = document.getElementById("save-dialog");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "modal wish-dialog";
      dlg.id = "save-dialog";
      dlg.setAttribute("aria-labelledby", "save-title");
      document.body.appendChild(dlg);
      dlg.addEventListener("click", (ev) => { if (ev.target === dlg || ev.target.closest("[data-save-close]")) dlg.close(); });
      dlg.addEventListener("change", async (ev) => {
        const box = ev.target, msg = dlg.querySelector(".req-msg");
        msg.hidden = true;
        box.disabled = true; // one change at a time per list
        const ok = await setSaved(dlg.dataset.key, box.value, box.checked);
        box.disabled = false;
        if (ok) return;
        box.checked = !box.checked;
        msg.textContent = "That could not be saved. Please try again in a moment.";
        msg.hidden = false;
      });
    }
    dlg.dataset.key = key;
    // practised is for what we still have to film, so not for a pattern that is in Done
    const lists = LISTS.filter((l) => l.id !== "practised" || !POP.done.has(key));
    dlg.innerHTML = `<div class="wish-form">
      <button type="button" class="modal-close" data-save-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
      <h2 id="save-title">Save this pattern</h2>
      <div class="wish-pat">${patternHtml(key, "lg", key)}</div>
      ${lists.map((l) => `<label class="opt check"><input type="checkbox" value="${l.id}"${SAVED.get(l.id).has(key) ? " checked" : ""}><span><span class="opt-name">${l.name}</span><small>${l.hint}</small></span></label>`).join("")}
      <p class="req-msg" role="status" hidden></p>
      <button type="button" class="draw" data-save-close>Done</button>
    </div>`;
    dlg.showModal();
  }
  document.addEventListener("click", (ev) => {
    const save = ev.target.closest("[data-save]");
    if (save) { openSave(save.dataset.save); return; }
    const open = ev.target.closest("[data-open-saved]");
    if (open) { openPattern(open.dataset.openSaved); return; }
    const x = ev.target.closest("[data-unsave]");
    if (x) setSaved(x.dataset.unsave, x.dataset.list, false);
  });

  // ---------- Wish Tricks (#61): wish for a pattern without a video, and hear from us when it is online ----------
  // Own wishes are kept on this device (fo_wishes: [{key, token, at, seen}]); the counts come from the API.
  const WISH_KEY = "fo_wishes";
  const WISH = { counts: {}, latest: {}, names: {}, push: null, email: false, loading: null, online: false };
  const myWishes = () => { try { const l = JSON.parse(localStorage.getItem(WISH_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const saveWishes = (l) => { try { localStorage.setItem(WISH_KEY, JSON.stringify(l)); } catch (e) {} };
  const hasWish = (key) => myWishes().some((w) => w.key === key);
  const wishCount = (key) => WISH.counts[key] || 0;
  const wishWord = (n) => `${n} wish${n === 1 ? "" : "es"}`;

  function loadWishes() {
    if (!WISH.loading) {
      WISH.loading = PREVIEW ? Promise.resolve() : fetch("/api/wishes/counts", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (j) { Object.assign(WISH, { counts: j.counts || {}, latest: j.latest || {}, names: j.names || {}, push: j.push, email: j.email, online: true }); paintWishes(); } })
        .catch(() => {});
    }
    return WISH.loading;
  }
  // every wish button and count on the page, and whatever else listens (the top 10, the wish page)
  function paintWishes() {
    document.querySelectorAll("[data-wish-line]").forEach((b) => { b.outerHTML = wishButton(b.dataset.wishLine); });
    document.dispatchEvent(new Event("fo-wishes"));
  }
  // "wished by Anna, Tom and 3 others"
  function wishedBy(key) {
    const names = WISH.names[key] || [], n = wishCount(key);
    if (!n) return "";
    if (!names.length) return wishWord(n);
    const shown = names.slice(0, 3), rest = n - shown.length;
    return `wished by ${esc(shown.join(", "))}${rest > 0 ? ` and ${rest} other${rest === 1 ? "" : "s"}` : ""}`;
  }
  // In the pop-up: a small line under the details, so it does not take over
  function wishButton(key) {
    const mine = hasWish(key), by = wishedBy(key);
    return `<div class="wish-line" data-wish-line="${esc(key)}"><button type="button" class="wish-btn${mine ? " mine" : ""}" data-wish="${esc(key)}"${mine ? " disabled" : ""}>
      ${mine ? "✨ You wished for this" : "✨ Wish this trick"}</button>${by ? `<small>${by}</small>` : ""}</div>`;
  }
  // Most wished first; with as many wishes, the others before the sync patterns, and then the newest wish first.
  // Two patterns without wishes stay in the order they had.
  const isSync = (key) => ((POP.items.get(key) || [])[0] || {}).kind === "Sync";
  function wishOrder(a, b) {
    if (!wishCount(a) && !wishCount(b)) return 0;
    return wishCount(b) - wishCount(a) || isSync(a) - isSync(b) || (WISH.latest[b] || 0) - (WISH.latest[a] || 0) || a.localeCompare(b);
  }
  // The patterns most wished for that we have not thrown yet
  function wishTop(n = 10) {
    return Object.entries(WISH.counts)
      .filter(([key, c]) => c > 0 && POP.items.has(key) && !POP.done.has(key))
      .sort((a, b) => wishOrder(a[0], b[0])).slice(0, n);
  }
  // the names are in the pop-up; the list itself only counts
  const wishTopHtml = (n) => wishTop(n).map(([key, c], i) => {
    const name = ((POP.items.get(key) || [])[0] || {}).name;
    return `<li><button type="button" data-open="${esc(key)}" aria-label="${esc(key)}: show details"><span class="wish-rank">${i + 1}</span>
      <span class="wish-top-pat">${patternHtml(key, "sm", key)}${name ? `<span class="wish-top-name">${esc(name)}</span>` : ""}</span>
      <span class="wish-top-n">${wishWord(c)}</span></button></li>`;
  }).join("");

  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const canPush = () => !!WISH.push && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  function wishForm(key) {
    const push = canPush(), iosNote = IOS && !STANDALONE;
    return `<form class="wish-form" id="wish-form" novalidate>
      <button type="button" class="modal-close" data-wish-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
      <h2 id="wish-title">Wish this trick</h2>
      <div class="wish-pat">${patternHtml(key, "lg", key)}</div>
      <label class="wish-email">Your name <small>shown with your wish</small><input type="text" id="wish-name" maxlength="40" autocomplete="given-name" value="${esc(storedName())}" required></label>
      <p>${push || WISH.email ? "When the video is online, we'll let you know. How?" : "When the video is online, you'll see it here on your next visit, on this device."}</p>
      ${push ? `<label class="opt check"><input type="checkbox" id="wish-push"><span class="opt-name">Send me a push notification</span></label>` : ""}
      ${iosNote && WISH.push && !push ? `<p class="wish-note">On iPhone and iPad, push notifications only work once this site is on your home screen (Share → <b>Add to Home Screen</b>). Email always works.</p>` : ""}
      ${WISH.email ? `<label class="wish-email">Email <small>only for this; deleted once we've told you</small><input type="email" id="wish-email" maxlength="120" autocomplete="email" placeholder="you@example.com"></label>` : ""}
      <label class="wish-email">Anything else? <small>optional, only Piet &amp; Mees see this</small><textarea id="wish-remark" maxlength="300" rows="2" placeholder="Only if you drink a cocktail while you throw it 🍹"></textarea></label>
      <label class="hp" aria-hidden="true">Website <input type="text" id="wish-website" tabindex="-1" autocomplete="off"></label>
      ${push || WISH.email ? `<p class="wish-note">Or leave these empty: you'll always see it here on your next visit, on this device.</p>` : ""}
      <p class="req-msg" id="wish-msg" role="status" hidden></p>
      <button type="submit" class="draw" id="wish-send">Wish this trick ✨</button>
    </form>`;
  }

  // On an iPhone the keyboard does not make 100dvh smaller: follow the part of the screen that is really visible
  function followViewport() {
    const vv = window.visualViewport;
    if (!vv || followViewport.on) return;
    followViewport.on = true;
    const set = () => document.documentElement.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    vv.addEventListener("resize", set);
    set();
  }

  function openWish(key) {
    followViewport();
    let dlg = document.getElementById("wish-dialog");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "modal wish-dialog";
      dlg.id = "wish-dialog";
      dlg.setAttribute("aria-labelledby", "wish-title");
      document.body.appendChild(dlg);
      dlg.addEventListener("click", (ev) => { if (ev.target === dlg || ev.target.closest("[data-wish-close]")) dlg.close(); });
      dlg.addEventListener("submit", (ev) => { ev.preventDefault(); sendWish(dlg.dataset.key); });
    }
    dlg.dataset.key = key;
    dlg.innerHTML = `<p class="wish-note">One moment…</p>`;
    dlg.showModal();
    // the choices depend on what the server can do
    loadWishes().then(() => { if (dlg.open && dlg.dataset.key === key) dlg.innerHTML = wishForm(key); });
  }

  async function pushEndpoint() {
    if (Notification.permission === "denied") throw new Error("Notifications are blocked for this site in your browser. You can use email instead.");
    const ready = Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 10000))]);
    const reg = await ready;
    const raw = atob(WISH.push.replace(/-/g, "+").replace(/_/g, "/"));
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
    return sub.endpoint;
  }

  // this device's subscription, without asking for permission
  async function currentPush() {
    try {
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(ok, 3000))]);
      const sub = reg && await reg.pushManager.getSubscription();
      return sub ? sub.endpoint : "";
    } catch (e) { return ""; }
  }

  const storedName = () => stored("fo_wish_name");
  async function sendWish(key) {
    const dlg = document.getElementById("wish-dialog");
    const val = (id) => { const el = dlg.querySelector(id); return el ? el.value.trim() : ""; };
    const say = (text) => { const m = dlg.querySelector("#wish-msg"); m.textContent = text; m.hidden = !text; };
    const send = dlg.querySelector("#wish-send");
    const email = val("#wish-email"), name = val("#wish-name");
    if (!name) return say("Please fill in your name.");
    if (email && !/^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(email)) return say("Please enter a valid email address.");
    say("");
    send.disabled = true;
    send.textContent = "Saving…";
    try {
      let push = null;
      if (dlg.querySelector("#wish-push")?.checked) {
        try { push = await pushEndpoint(); }
        catch (e) { throw new Error(/blocked/.test(e.message) ? e.message : "Push notifications could not be switched on here. You can use email instead."); }
      }
      const r = await fetch("/api/wishes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, visitor: VISITOR, name, remark: val("#wish-remark") || undefined, email: email || undefined, push: push || undefined, website: val("#wish-website") }),
      });
      const j = await r.json().catch(() => ({}));
      if (!j.token) throw new Error(j.error || "Your wish could not be saved. Please try again in a moment.");
      saveWishes([...myWishes().filter((w) => w.key !== key), { key, token: j.token, at: Date.now(), via: [push && "push notification", email && "email"].filter(Boolean) }]);
      if (j.count) WISH.counts[key] = j.count;
      WISH.latest[key] = Math.floor(Date.now() / 1000);
      try { localStorage.setItem("fo_wish_name", name); } catch (e) {}
      if (!(WISH.names[key] || []).includes(name)) (WISH.names[key] = WISH.names[key] || []).push(name);
      track("Wish", { key, push: !!push, email: !!email });
      paintWishes();
      const how = j.email === "sent" ? "We sent you a mail: please click the link in it to confirm your address. Not there? Check your spam folder."
        : j.email === "failed" ? "The confirmation mail could not be sent, so we can't mail you. You'll still see it here on your next visit."
        : push || email ? "We'll let you know when the video is online." : "You'll see it here when the video is online.";
      dlg.innerHTML = `<div class="wish-form wish-done"><h2 id="wish-title">Your wish is saved! ✨</h2><div class="wish-pat">${patternHtml(key, "lg", key)}</div>
        <p>${how}</p><p class="wish-note">${wishWord(wishCount(key))} for this pattern so far.</p>
        <button type="button" class="draw" data-wish-close>Close</button> <a class="wish-more" href="/wish/">My wishes</a></div>`;
    } catch (e) {
      say(e.message || "Your wish could not be saved. Please try again in a moment.");
      send.disabled = false;
      send.textContent = "Wish this trick ✨";
    }
  }

  async function removeWish(key) {
    const w = myWishes().find((x) => x.key === key);
    saveWishes(myWishes().filter((x) => x.key !== key));
    if (WISH.counts[key]) WISH.counts[key]--;
    paintWishes();
    if (w && w.token) fetch("/api/wishes/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: w.token }) }).catch(() => {});
  }

  // On any page, once per wish: "Your wish trick 756 is online!". Needs nothing but data.json and this device.
  async function wishBanner() {
    const open = myWishes().filter((w) => !w.seen);
    if (PREVIEW || !open.length) return;
    let data;
    try { data = await (await fetch("/data.json", { cache: "no-cache" })).json(); } catch (e) { return; }
    const videos = new Map((data.patterns || []).filter((p) => p.youtubeId).map((p) => [p.key, p]));
    const online = open.filter((w) => videos.has(w.key));
    if (!online.length) return;
    const box = document.createElement("div");
    box.className = "wish-banners";
    box.innerHTML = online.map((w) => `<div class="wish-banner" role="status"><span>✨ Your wish trick <b>${esc(videos.get(w.key).siteswap)}</b> is online!</span>
      <a href="/wish/?open=${encodeURIComponent(w.key)}">Watch it</a><button type="button" aria-label="Close">×</button></div>`).join("");
    box.addEventListener("click", (ev) => { if (ev.target.closest("button")) ev.target.closest(".wish-banner").remove(); });
    document.body.appendChild(box);
    const seen = new Set(online.map((w) => w.key));
    saveWishes(myWishes().map((w) => (seen.has(w.key) ? { ...w, seen: true } : w)));
    online.forEach((w) => track("Wish online seen", { key: w.key }));
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-wish]");
    if (b && !b.disabled) { ev.stopPropagation(); openWish(b.dataset.wish); }
  });
  wishBanner();

  // ---------- menu: the links in the header on wide screens, a tab bar at the bottom on phones ----------
  const tabIcon = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const TABS = [
    { href: "/", label: "Progress", icon: "M4 19V11M10 19V5M16 19v-6M21 19H3" },
    { href: "/patterns/", label: "Patterns", icon: "M4 5h4v4H4zM10 5h4v4h-4zM16 5h4v4h-4zM4 15h4v4H4zM10 15h4v4h-4zM16 15h4v4h-4z" },
    { href: "/gen/", label: "Generator", icon: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" },
    { href: "/stats/", label: "Stats", icon: "M11 4a8.5 8.5 0 1 0 9 9h-9zM15 3.5A6.5 6.5 0 0 1 20.5 9H15z" },
  ];
  const STORIES_TAB = { href: "/names/", label: "Stories", icon: "M12 6C10 4.5 7 4 4 4v15c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v15" };
  const isHere = (href) => (href === "/" ? /^\/(index\.html)?$/.test(location.pathname) : location.pathname.startsWith(href));
  const here = (href) => (isHere(href) ? ' aria-current="page"' : "");

  // Visitors: the tabs and Stories. Logged-in devices (the admin or the Swipe password) also get the extra pages,
  // and on phones More takes the place of Stories: Add with the admin password, Catch or Drop with either.
  (function menu() {
    const extra = [];
    if (ADMIN) extra.push({ href: "/add/", label: "Add" });
    if (LOGGED_IN) extra.push({ href: "/catch/", label: "Catch or Drop" });
    const nav = document.querySelector(".nav");
    if (!nav) return;
    nav.insertAdjacentHTML("beforeend", extra.map((l) => `<a href="${l.href}"${here(l.href)}>${esc(l.label)}</a>`).join(""));
    const tab = (t) => `<a href="${t.href}"${here(t.href)}>${tabIcon(t.icon)}<span>${t.label}</span></a>`;
    const bar = document.createElement("nav");
    bar.className = "tabbar";
    bar.setAttribute("aria-label", "Pages");
    document.body.appendChild(bar);
    if (!LOGGED_IN) { bar.innerHTML = [...TABS, STORIES_TAB].map(tab).join(""); return; }
    const more = [STORIES_TAB, ...extra, ...(ADMIN ? [{ href: "/requests/", label: "Requests & lists" }] : [])]; // on wide screens it is in the footer
    bar.innerHTML = TABS.map(tab).join("") +
      `<button type="button" id="tab-more" aria-expanded="false" aria-controls="more-sheet"${more.some((l) => isHere(l.href)) ? ' class="here"' : ""}>${tabIcon("M5 12h.01M12 12h.01M19 12h.01")}<span>More</span></button>
      <div class="more-sheet" id="more-sheet" hidden>${more.map((l) => `<a href="${l.href}"${here(l.href)}>${esc(l.label)}</a>`).join("")}</div>`;
    const btn = bar.querySelector("#tab-more"), sheet = bar.querySelector("#more-sheet");
    const show = (on) => { sheet.hidden = !on; btn.setAttribute("aria-expanded", String(on)); };
    btn.addEventListener("click", () => show(sheet.hidden));
    document.addEventListener("click", (ev) => { if (!ev.target.closest("#tab-more, #more-sheet")) show(false); });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !sheet.hidden) { show(false); btn.focus(); } });
  })();

  // The switch between the two generators remembers the last one we chose; /gen/ opens it the next time (see its <head>)
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-gen]");
    if (a) try { localStorage.setItem("fo_gen_choice", a.dataset.gen); } catch (e) {}
  });

  // On our own (logged-in) devices only: a link to the feature requests in the footer, with the number of new ones if there are any
  (function adminCount() {
    const token = stored("fo_admin");
    const links = document.querySelector("footer .foot-links");
    // Not logged in: the way in, also in the installed app, which has no address bar
    if (links && !LOGGED_IN && !location.pathname.startsWith("/login")) links.insertAdjacentHTML("beforeend", ` · <a href="/login/">Log in</a>`);
    if (!token || !links || location.pathname.startsWith("/requests")) return;
    links.insertAdjacentHTML("beforeend", ` · <a href="/requests/">Requests &amp; lists</a>`);
    const link = links.lastElementChild;
    fetch("/api/requests/count", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j || !j.new) return;
        link.className = "admin-count";
        link.textContent = `${j.new} new request${j.new === 1 ? "" : "s"}`;
      })
      .catch(() => {});
  })();

  // ---------- web app: one service worker for the whole site, so every page works offline ----------
  // The generator used to have its own (/gen/sw.js, scope /gen/); it would keep the generator, so remove it.
  if ("serviceWorker" in navigator && !PREVIEW) {
    navigator.serviceWorker.getRegistrations()
      .then((regs) => regs.filter((r) => new URL(r.scope).pathname === "/gen/").forEach((r) => r.unregister()))
      .catch(() => {});
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }

  const ICON_VIDEO = `<span class="row-icon has" title="Has a video" role="img" aria-label="Has a video"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>`;
  const ICON_SOON = `<span class="row-icon" title="Video coming soon" role="img" aria-label="Video coming soon"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>`;
  const videoIcon = (p) => (p.youtubeId ? ICON_VIDEO : ICON_SOON);

  window.FO = { esc, fmt, CLUB, siteswap, throwWord, syncPattern, cyclicIncludes, clubsOf, dragonsOf, throwsOf, localSiteswap, matchesLocal, localTag, updated, stars, difficulty, startHtml, day, ago, when, player, thumb, likes, initPopup, openPattern, doneRow, patternHtml, familiesOf, isKnown, setStories, nameLinks, storySlug, clubIcon, videoIcon, track, trackSearch,
    level: { apply: applyLevel, open: openLevel, note: levelNote, mine: () => myLevel, starName },
    clubs: { set: setClubs, OURS: OUR_CLUBS, PARTS: CLUB_PARTS },
    saved: { LISTS, keys: savedKeys, button: saveButton, listHtml: savedListHtml },
    notify: { load: loadWishes, push: canPush, email: () => !!WISH.email, homeScreenFirst: () => IOS && !STANDALONE && !!WISH.push && !canPush(), endpoint: pushEndpoint, current: currentPush },
    wishes: { load: loadWishes, button: wishButton, by: wishedBy, list: myWishes, has: hasWish, count: wishCount, order: wishOrder, word: wishWord, remove: removeWish, open: openWish, topHtml: wishTopHtml } };
})();
