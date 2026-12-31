(function () {
  "use strict";
  var SUPA = "https://knbyyykfwwlgnizutqyb.supabase.co";
  var ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtuYnl5eWtmd3dsZ25penV0cXliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4MjI3MDMsImV4cCI6MjA5NjM5ODcwM30.xbArp2d_jbD28dqg5ZdjgmaqKJ6erbTtVzMv22TDsxg";
  var TASTER = window.CRDGM_TASTER;
  var $ = function (id) { return document.getElementById(id); };
  var game = $("game"), site = $("site");

  /* ---------- helpers ---------- */
  // Builds DOM with textContent only, so player-written text can never become HTML.
  function h(tag, props) {
    var el = document.createElement(tag), k;
    for (k in props || {}) {
      if (k === "class") el.className = props[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), props[k]);
      else if (props[k] === true) el.setAttribute(k, "");
      else if (props[k] !== false && props[k] != null) el.setAttribute(k, props[k]);
    }
    [].slice.call(arguments, 2).flat().forEach(function (c) { if (c != null && c !== false) el.append(c); });
    return el;
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  var headers = { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + ANON };
  function post(path, body) {
    return fetch(SUPA + path, { method: "POST", headers: headers, body: JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || d.message || "Something broke. Try again."); e.known = true; throw e; }
        return d;
      });
    });
  }
  function rpc(fn, body) { return post("/rest/v1/rpc/crdgm_" + fn, body); }
  function oops(e) { return e.known ? e.message : "Can't reach the server. Check your connection."; }

  function question(c) { return c.kind === "pivot" ? "What was it before the pivot?" : "What did it do?"; }
  function card(c, art) {
    return h("div", { class: "card " + (c.kind || "") },
      c.pack && c.pack !== "core" ? h("span", { class: "tag" }, packName(c.pack)) : null,
      h("img", { class: "art", src: art || "art/" + c.id + ".webp", alt: "", width: 640, height: 640 }),
      h("div", { class: "words" },
        h("div", { class: "nm" + (c.name.length > 9 ? " long" : "") }, c.name),
        h("div", { class: "q" }, c.definition || question(c))));
  }

  /* ---------- packs ---------- */
  var PACKS = window.CRDGM_PACKS, on = ["core"];
  function packName(id) { return PACKS.filter(function (p) { return p.id === id; }).map(function (p) { return p.name; })[0] || id; }
  function packNames(ids) { return ids.map(packName).join(", "); }
  // Switches for each pack. One always stays on, so there is always something to deal.
  function packPicker(chosen, changed) {
    chosen = chosen.slice();
    return h("fieldset", { class: "packpick" }, h("legend", {}, "Packs"), PACKS.map(function (p) {
      var box = h("input", { type: "checkbox", role: "switch", checked: chosen.indexOf(p.id) >= 0, onchange: function () {
        if (!box.checked && chosen.length === 1) { box.checked = true; return; }
        chosen = PACKS.map(function (x) { return x.id; }).filter(function (id) { return id === p.id ? box.checked : chosen.indexOf(id) >= 0; });
        changed(chosen);
      } });
      return h("label", {}, h("img", { src: "art/" + p.art + ".webp", alt: "", width: 640, height: 640, loading: "lazy" }),
        h("span", { class: "pn" }, p.name, h("small", {}, p.cards + " cards")), box);
    }));
  }
  function sitePacks() { $("packslot").replaceChildren(packPicker(on, function (ids) { on = ids; })); }

  /* ---------- landing ---------- */
  [["toast", "Toast"], ["cockroach", "Cockroach Labs"], ["juicero", "Juicero"], ["hipmunk", "Hipmunk"], ["boo", "Boo.com"]].forEach(function (x, i) {
    var c = card({ id: x[0], name: x[1], kind: "name" });
    c.style.transform = "rotate(" + (i - 2) * 8 + "deg) translateY(" + Math.abs(i - 2) * 9 + "px)";
    c.style.animationDelay = i * 70 + "ms";
    $("fan").append(c);
  });
  window.CRDGM_SAMPLES.forEach(function (c) {
    var b = h("button", { class: "flip", "aria-expanded": "false", "aria-label": c.name + ". " + question(c) + " Flip for the answer.", onclick: function () {
      var open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", open);
      b.setAttribute("aria-label", open ? c.name + ": " + c.truth + ". " + c.fact : c.name + ". " + question(c) + " Flip for the answer.");
    } }, h("div", { class: "in" }, card(c),
      h("div", { class: "card rear" }, h("div", { class: "words" },
        h("div", { class: "tr" }, c.truth), h("div", { class: "fact" }, c.fact), h("div", { class: "yr" }, c.name + ", " + c.year)))));
    $("samples").append(b);
  });

  /* ---------- waitlist ---------- */
  function leadForm() {
    var email = h("input", { id: "lemail", type: "email", required: true, maxlength: 200, autocomplete: "email", placeholder: "you@startup.io" });
    var name = h("input", { id: "lname", maxlength: 60, autocomplete: "name" });
    var who = h("select", { id: "lwith" }, ["Friends", "My team at work", "An event or offsite", "Family", "Investors, sadly"].map(function (t) { return h("option", {}, t); }));
    var ok = h("input", { type: "checkbox" }), msg = h("p", { class: "msg", role: "status" }), btn = h("button", { class: "btn" }, "Tell me when it's out");
    var form = h("form", { class: "leadform", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; msg.textContent = "";
      rpc("lead", { p_email: email.value, p_name: name.value, p_plays_with: who.value, p_ok: ok.checked }).then(function () {
        var t = h("h3", { tabindex: "-1" }, "You're on the list.");
        form.replaceChildren(t, h("p", { class: "sub" }, "We'll email you when the card game is on sale.")); t.focus();
      }).catch(function (err) { msg.textContent = oops(err); btn.disabled = false; });
    } }, h("label", { for: "lemail" }, "Email"), email, h("label", { for: "lname" }, "Name ", h("span", {}, "(optional)")), name,
      h("label", { for: "lwith" }, "Who would you play it with?"), who, h("label", { class: "check" }, ok, "Send me other DoppelGifter news too"), btn, msg);
    return form;
  }
  $("leadslot").append(leadForm());
  // End-of-game pitch for the boxed game. Moves the form here so field ids stay unique on the page.
  function boxPitch() {
    $("leadslot").replaceChildren();
    return [h("img", { class: "boxshot", src: "media/box.webp", width: 1400, height: 933, alt: "Mockup of the crdgm box with three cards" }),
      h("h3", {}, "Now play it at a table"), h("p", { class: "sub" }, "The boxed card game is coming, with the full deck."), leadForm()];
  }

  /* ---------- mint ---------- */
  var A = ["Blor", "Snack", "Quib", "Zor", "Flim", "Honk", "Grub", "Plo", "Sprun", "Wob", "Moop", "Yurt"], B = ["ly", "ify", "r", "io", "pt", "zle", "stack", "hub", "oo", "base", "ado", "sy"];
  $("dice").addEventListener("click", function () { $("mname").value = shuffle(A)[0] + shuffle(B)[0]; $("mname").focus(); });
  $("mintout").append(card({ name: "Blorpt", definition: "Uber for apologies" }, "art/back.webp"));
  $("mintform").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector(".btn"), msg = $("mintmsg"), name = $("mname").value.trim();
    btn.disabled = true; btn.textContent = "Printing…"; msg.textContent = "";
    var blank = h("div", { class: "card press" }, h("div", { class: "art" }), h("div", { class: "words" }, h("div", { class: "nm" + (name.length > 9 ? " long" : "") }, name), h("div", { class: "q" }, "Ink's still wet…")));
    $("mintout").replaceChildren(blank);
    post("/functions/v1/crdgm-mint", { name: name, pitch: $("mpitch").value }).then(function (d) {
      $("mintout").replaceChildren(card(d, d.art), h("button", { class: "link", type: "button", onclick: function () { saveCard(d, this); } }, "Save this card"));
    }).catch(function (err) { msg.textContent = oops(err); blank.remove(); })
      .finally(function () { btn.disabled = false; btn.textContent = "Mint it"; });
  });

  function wrapText(g, text, x, y, w, lh) {
    var line = "";
    text.split(" ").forEach(function (word) {
      if (line && g.measureText(line + " " + word).width > w) { g.fillText(line, x, y); y += lh; line = word; } else line = line ? line + " " + word : word;
    });
    g.fillText(line, x, y);
  }
  function saveCard(d, btn) {
    btn.disabled = true;
    fetch(d.art).then(function (r) { return r.blob(); }).then(createImageBitmap).then(function (img) {
      var cv = h("canvas", { width: 1000, height: 1480 }), g = cv.getContext("2d");
      g.fillStyle = "#F9EDCD"; g.fillRect(0, 0, 1000, 1480);
      g.drawImage(img, 0, 0, 1000, 1000);
      g.fillStyle = "#17120E"; g.fillRect(0, 1000, 1000, 12);
      var size = 130; do { g.font = size + "px 'Bowlby One'"; size -= 4; } while (g.measureText(d.name).width > 880);
      g.fillText(d.name, 60, 1165);
      g.font = "700 54px 'Familjen Grotesk'"; wrapText(g, d.definition, 60, 1255, 880, 64);
      g.font = "700 32px 'Familjen Grotesk'"; g.fillText("doppelgifter.com/crdgm", 60, 1440);
      cv.toBlob(function (b) {
        var a = h("a", { href: URL.createObjectURL(b), download: "crdgm-" + d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png" });
        a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); btn.disabled = false;
      });
    }).catch(function () { btn.disabled = false; btn.textContent = "Couldn't save. Try again."; });
  }

  /* ---------- game shell ---------- */
  var room = null, poll = 0, tick = 0, endsAt = 0, lastKey = "", session = 0;
  function open() { site.hidden = true; game.hidden = false; window.scrollTo(0, 0); }
  function close() {
    session++; clearTimeout(poll); clearInterval(tick); room = null; lastKey = "";
    try { sessionStorage.removeItem("crdgm"); } catch (e) {}
    if (location.search) history.replaceState(null, "", location.pathname);
    game.hidden = true; site.hidden = false; game.replaceChildren(); window.scrollTo(0, 0);
    if (!$("leadslot").firstChild) $("leadslot").append(leadForm());
    sitePacks();
  }
  function bar(middle) {
    return h("div", { class: "gbar" }, h("span", { class: "logo" }, "crdgm"), middle || "", h("button", { class: "link", onclick: close }, "Leave"));
  }
  function show() {
    game.replaceChildren.apply(game, arguments);
    var t = game.querySelector("h2"); if (t) { t.tabIndex = -1; t.style.outline = "none"; t.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
  }
  function share(btn, text, url) {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) return navigator.share({ text: text, url: url }).catch(function () {});
    navigator.clipboard.writeText(text + " " + url).then(function () { btn.textContent = "Copied"; }, function () { btn.textContent = url; });
  }

  /* ---------- taster ---------- */
  // Up to 5 cards, taken evenly from the packs that are on.
  function soloHand() {
    var piles = shuffle(on).map(function (id) { return shuffle(TASTER.filter(function (c) { return c.pack === id; })); }), hand = [];
    for (var r = 0; r < 5; r++) piles.forEach(function (p) { if (p[r] && hand.length < 5) hand.push(p[r]); });
    return shuffle(hand);
  }
  function solo() {
    open();
    var cards = soloHand(), N = cards.length, i = 0, score = 0, vc = on.length === 1 && on[0] !== "core" ? on[0] : "";
    function deal() {
      var c = cards[i], done = false, fact = h("div", { "aria-live": "polite" });
      var opts = shuffle([c.truth].concat(c.decoys)).map(function (t) {
        return h("button", { class: "opt", onclick: function () {
          if (done) return; done = true;
          var right = t === c.truth; if (right) score++;
          opts.forEach(function (o) { o.disabled = true; o.classList.add(o.textContent === c.truth ? "true" : o === this ? "wrong" : "off"); }, this);
          var next = h("button", { class: "btn", onclick: function () { i++; i < N ? deal() : end(); } }, i + 1 < N ? "Next card" : "See my score");
          fact.append(h("p", { class: "factbox" }, (right ? "Got it. " : "Nope. ") + c.fact), next); next.focus({ preventScroll: true });
          next.scrollIntoView({ block: "nearest" });
        } }, t);
      });
      show(bar(h("span", {}, "Card " + (i + 1) + " of " + N + ", " + score + " right")),
        h("div", { class: "stage" }, card(c), h("div", {}, h("h2", {}, question(c)), h("div", { class: "opts" }, opts), fact)));
    }
    function end() {
      var t = score === N ? "You've seen too many pitch decks." : score >= N / 2 ? "Partner material." : score >= 1 ? "You'd have funded Juicero." : "Please don't angel invest.";
      var brag = "I got " + score + "/" + N + (vc ? " on the " + packName(vc) + " pack of" : " on") + " crdgm, the startup bluffing game. " + t;
      var link = "https://doppelgifter.com/crdgm/" + (vc ? vc + "/" : "");
      show(bar(), h("div", { class: "panel" }, h("div", { class: "score" }, score + "/" + N), h("h2", {}, t),
        h("p", { class: "sub" }, "It's better with people. Start a room and your friends write the wrong answers."),
        h("div", { class: "row" }, h("button", { class: "btn", onclick: function () { entry("host"); } }, "Play online with friends"),
          h("a", { class: "btn alt", style: "background:var(--sun)", target: "_blank", rel: "noopener", href: "https://x.com/intent/post?" + new URLSearchParams({ text: brag, url: link }) }, "Post my score on X"),
          h("button", { class: "link", onclick: function () { share(this, brag, link); } }, "Share it elsewhere"),
          h("button", { class: "link", onclick: solo }, "Play again")), boxPitch()));
    }
    deal();
  }

  /* ---------- rooms ----------
     Hosting takes an email: 3 rounds from the online set. A key (/crdgm/?key=...) unlocks the
     full deck and longer games. Guests join with /crdgm/?room=CODE. */
  var hostKey = "";
  function entry(mode, code) {
    open();
    var msg = h("p", { class: "msg", role: "alert" });
    var name = h("input", { id: "gname", maxlength: 16, required: true, autocomplete: "nickname" });
    var codeIn = h("input", { id: "gcode", class: "code-in", maxlength: 4, required: true, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", value: code || "" });
    var rounds = h("select", { id: "grounds" }, h("option", { value: 3 }, "3 rounds"), h("option", { value: 5, selected: true }, "5 rounds"), h("option", { value: 8 }, "8 rounds"));
    var email = h("input", { id: "gemail", type: "email", required: true, maxlength: 200, autocomplete: "email" });
    var host = mode === "host", btn = h("button", { class: "btn" }, host ? "Open the room" : "Join");
    show(bar(), h("form", { class: "panel", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; msg.textContent = "";
      (host ? rpc("create", { p_name: name.value, p_rounds: +rounds.value, p_key: hostKey, p_email: email.value, p_packs: on }) : rpc("join", { p_code: codeIn.value, p_name: name.value }))
        .then(function (r) { enter(r); }).catch(function (err) { msg.textContent = oops(err); btn.disabled = false; });
    } }, h("h2", {}, host ? "Start a room" : "Join a room"),
      host ? h("p", { class: "sub" }, "2 to 10 players" + (hostKey ? "" : ", 3 rounds") + ", everyone on their own phone.") : [h("label", { for: "gcode" }, "Room code"), codeIn],
      h("label", { for: "gname" }, "Your name"), name,
      host ? packPicker(on, function (ids) { on = ids; }) : null,
      host && hostKey ? [h("label", { for: "grounds" }, "Length"), rounds] : null,
      host && !hostKey ? [h("label", { for: "gemail" }, "Your email"), email, h("p", { class: "count", style: "text-align:left" }, "We'll email you when the boxed card game is on sale.")] : null,
      h("div", { class: "row" }, btn), msg));
    (host || code ? name : codeIn).focus();
  }

  function enter(r) {
    room = r; session++; lastKey = "";
    try { sessionStorage.setItem("crdgm", JSON.stringify(r)); } catch (e) {}
    open(); clearInterval(tick); tick = setInterval(clock, 250); refresh();
  }
  function refresh() {
    clearTimeout(poll); if (!room) return Promise.resolve();
    var mine = session;
    return rpc("state", { p_token: room.token }).then(function (s) { if (mine === session) paint(s); }).catch(function (e) {
      if (mine !== session) return;
      if (e.known && /not in this room/.test(e.message)) { close(); entry("join"); game.querySelector(".msg").textContent = "That room has closed."; }
    }).finally(function () { if (mine === session && room) { clearTimeout(poll); poll = setTimeout(refresh, 1600); } });
  }
  function act(action, s, value, msg) {
    return rpc("act", { p_token: room.token, p_action: action, p_round: s.round, p_value: value == null ? null : value })
      .then(refresh).catch(function (e) { if (msg) msg.textContent = oops(e); throw e; });
  }
  // Pack changes go out one at a time, latest choice last, so quick flips can't land out of order.
  var packWant = null, packSend = null;
  function setPacks(ids, s, msg) {
    on = ids; packWant = ids;
    if (!packSend) packSend = (function send() {
      var sent = packWant;
      return rpc("act", { p_token: room.token, p_action: "packs", p_round: s.round, p_value: sent.join(",") })
        .then(function () { if (packWant !== sent) return send(); });
    })().catch(function (e) { msg.textContent = oops(e); lastKey = ""; }).then(function () { packWant = packSend = null; return refresh(); });
  }
  function start(s, msg) { return Promise.resolve(packSend).then(function () { return act("start", s, null, msg); }); }
  function clock() {
    var el = game.querySelector(".clock"); if (!el) return;
    var n = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    el.textContent = n; el.classList.toggle("low", n <= 10);
    // Out of time with a draft on screen: hand it in rather than lose it.
    var ta = game.querySelector("textarea");
    if (n <= 1 && ta && ta.value.trim().length > 2 && !ta.dataset.sent) { ta.dataset.sent = 1; ta.form.requestSubmit(); }
  }
  function people(s, marks) {
    return h("ul", { class: "people" }, s.players.map(function (p) {
      return h("li", { class: (marks && p.done ? "done" : "") + (p.here ? "" : " gone") }, p.name + (p.id === s.me ? " (you)" : ""));
    }));
  }
  function table(s) {
    return h("ul", { class: "table" }, s.players.map(function (p) { return h("li", {}, h("span", {}, p.name), h("span", {}, p.score)); }));
  }

  function paint(s) {
    if (packWant && s.host) s.packs = packWant; // a poll must not undo a switch still being sent
    endsAt = Date.now() + s.secs * 1000;
    // Rebuild the screen only when something you act on changed, so typing is never interrupted.
    var key = [s.phase, s.round, s.mine, s.myvote, s.host || s.packs].join("|") + (s.phase === "lobby" ? s.players.map(function (p) { return p.id + p.here; }) : "");
    if (key === lastKey) { var ul = game.querySelector(".people"); if (ul) ul.replaceWith(people(s, true)); clock(); return; }
    var typed = s.phase === "write" && game.querySelector("textarea"); // keep a draft across an edit
    lastKey = key;
    var msg = h("p", { class: "msg", role: "alert" });
    var head = h("span", {}, s.code + ", round " + s.round + " of " + s.rounds), timer = h("span", { class: "clock", role: "timer" });

    // The host switches packs before each game; everyone else sees what's on.
    var packs = s.host ? packPicker(s.packs, function (ids) { setPacks(ids, s, msg); })
      : h("p", { class: "sub" }, "Packs: " + packNames(s.packs));

    if (s.phase === "lobby") {
      var url = location.origin + location.pathname + "?room=" + s.code, ready = s.players.filter(function (p) { return p.here; }).length > 1;
      var go = h("button", { class: "btn", disabled: !ready, onclick: function () { go.disabled = true; start(s, msg).catch(function () { go.disabled = false; }); } }, "Start the game");
      show(bar(), h("div", { class: "panel" }, h("h2", {}, "Room code"), h("div", { class: "code" }, s.code), people(s),
        h("div", { class: "row" }, s.host ? go : null, h("button", { class: "btn alt", style: "background:var(--sun)", onclick: function () { share(this, "Join my crdgm room, code " + s.code + ".", url); } }, "Invite people")), packs,
        h("p", { class: "sub" }, s.host ? (ready ? "Start when everyone's in." : "You need at least one more player.") : "Waiting for the host to start."), msg));
    } else if (s.phase === "write") {
      if (s.mine && !typed) {
        show(bar(head), h("div", { class: "stage" }, card(s.card), h("div", {}, timer, h("h2", {}, "Bluff's in. Look innocent."), h("div", { class: "opts" }, h("div", { class: "opt pick" }, s.mine)), people(s, true))));
      } else if (s.mine) {
        var box = game.querySelector(".stage>div:last-child");
        box.replaceChildren(timer, h("h2", {}, "Bluff's in. Look innocent."), h("div", { class: "opts" }, h("div", { class: "opt pick" }, s.mine)), people(s, true));
      } else {
        var count = h("p", { class: "count" }, "0/90");
        var ta = h("textarea", { id: "bluff", rows: 3, maxlength: 90, required: true, oninput: function () { count.textContent = ta.value.length + "/90"; } });
        var send = h("button", { class: "btn" }, "Lock it in");
        show(bar(head), h("div", { class: "stage" }, card(s.card), h("form", { onsubmit: function (e) {
          e.preventDefault(); send.disabled = true; msg.textContent = ""; act("write", s, ta.value, msg).catch(function () { send.disabled = false; });
        } }, timer, h("h2", {}, question(s.card)), h("label", { for: "bluff" }, "Write a definition your friends will believe"), ta, count, send, msg, people(s, true))));
        if (matchMedia("(pointer:fine)").matches) ta.focus();
      }
    } else if (s.phase === "vote") {
      var bs = s.answers.map(function (a) {
        return h("button", { class: "opt" + (a.id === s.myvote ? " pick" : a.mine ? " off" : ""), disabled: a.mine || !!s.myvote, onclick: function () {
          bs.forEach(function (b) { b.disabled = true; }); this.classList.add("pick");
          act("vote", s, a.id, msg).catch(function () { bs.forEach(function (b, i) { b.disabled = s.answers[i].mine; b.classList.remove("pick"); }); });
        } }, a.body, a.mine ? h("small", {}, "Yours. Act natural.") : null);
      });
      show(bar(head), h("div", { class: "stage" }, card(s.card), h("div", {}, timer, h("h2", {}, s.myvote ? "Vote's in" : "Which one is real?"), h("div", { class: "opts" }, bs), msg, people(s, true))));
    } else if (s.phase === "reveal") {
      var rows = s.answers.slice().sort(function (a, b) { return (b.kind === "truth") - (a.kind === "truth") || b.voters.length - a.voters.length; }).map(function (a) {
        var who = a.kind === "truth" ? "The truth." : a.kind === "house" ? "We made this one up." : a.by + " wrote this.";
        return h("div", { class: "opt " + (a.kind === "truth" ? "true" : a.voters.length ? "" : "off") }, a.body,
          h("small", {}, who + (a.voters.length ? (a.kind === "truth" ? " Spotted by " : " Fooled ") + a.voters.join(", ") + "." : a.kind === "truth" ? " Nobody spotted it." : "")));
      });
      var nx = h("button", { class: "btn", onclick: function () { nx.disabled = true; act("next", s, null, msg).catch(function () { nx.disabled = false; }); } }, s.round < s.rounds ? "Next round" : "Final scores");
      show(bar(head), h("div", { class: "stage" }, card(s.card), h("div", {}, h("h2", {}, s.card.fact), h("div", { class: "opts" }, rows), table(s), nx, msg)));
    } else {
      var top = s.players.filter(function (p) { return p.score === s.players[0].score; });
      var again = h("button", { class: "btn", onclick: function () { again.disabled = true; start(s, msg).catch(function () { again.disabled = false; }); } }, "Play again");
      show(bar(h("span", {}, s.code)), h("div", { class: "panel" }, h("h2", {}, top.length > 1 ? "It's a tie: " + top.map(function (p) { return p.name; }).join(" and ") : top[0].name + " is the best liar here"), table(s),
        h("div", { class: "row" }, s.host ? again : h("p", {}, "The host can start another round."),
          h("button", { class: "link", onclick: function () { close(); $("mint").scrollIntoView(); } }, "Mint your own card")),
        packs, msg, boxPitch()));
    }
    clock();
  }

  /* ---------- wiring ---------- */
  $("taste").addEventListener("click", solo);
  $("host").addEventListener("click", function () { entry("host"); });
  $("join").addEventListener("click", function () { entry("join"); });
  $("packhost").addEventListener("click", function () { entry("host"); });
  $("packsolo").addEventListener("click", solo);
  var saved = null; try { saved = JSON.parse(sessionStorage.getItem("crdgm")); } catch (e) {}
  var params = new URLSearchParams(location.search), invite = (params.get("room") || "").toUpperCase().slice(0, 4);
  hostKey = params.get("key") || "";
  // /crdgm/a16z/ and friends land here as ?pack=a16z and go straight into that pack.
  var asked = (params.get("pack") || "").split(","), wanted = PACKS.map(function (p) { return p.id; }).filter(function (id) { return asked.indexOf(id) >= 0; });
  if (wanted.length) on = wanted;
  sitePacks();
  if (hostKey) history.replaceState(null, "", location.pathname); // keep the key out of shared links
  if (saved && (!invite || invite === saved.code)) enter(saved);
  else if (invite) entry("join", invite);
  else if (wanted.length) solo();
  else if (hostKey) entry("host");
})();
