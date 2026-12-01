/* Dreidel — a tiny Three.js game shown while a Chanukah portrait is being painted.
 *   DreidelGame.open()        show the panel (lazy-loads three.js on first use)
 *   DreidelGame.done(msg, cb) tell the player their art is ready; cb runs from the panel's button
 *   DreidelGame.close()       hide and free the WebGL context
 * Rules (the real ones): everyone antes 1 gelt. נ nun: nothing. ג gimel: take the whole pot.
 * ה hay: take half. ש shin: put one in. Hit 0 and the bank refills (it's Chanukah).
 */
(function () {
  var THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
  // front (+z), right (+x), back (-z), left (-x): the order on a real dreidel, נ ג ה ש
  var FACES = [
    { ch: "נ", name: "Nun", rule: "Nothing happens", yaw: 0 },
    { ch: "ג", name: "Gimel", rule: "You take the whole pot!", yaw: -Math.PI / 2 },
    { ch: "ה", name: "Hay", rule: "You take half the pot", yaw: Math.PI },
    { ch: "ש", name: "Shin", rule: "You put one in", yaw: Math.PI / 2 }
  ];
  var loading = null, three = null, state = null, panel = null;

  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = THREE_URL; s.async = true;
      s.onload = function () { window.THREE ? res(window.THREE) : rej(new Error("three missing")); };
      s.onerror = function () { loading = null; rej(new Error("three failed to load")); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function injectStyle() {
    if (document.getElementById("dgGameStyle")) return;
    var st = document.createElement("style");
    st.id = "dgGameStyle";
    st.textContent =
      "#dgGame{position:fixed;left:18px;bottom:18px;z-index:69;width:min(340px,calc(100vw - 36px));background:var(--ground-raise,#FDFBF4);" +
      "color:var(--ink,#1E3329);border:1px solid var(--line,#D8D0BC);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.28);overflow:hidden;font-family:inherit}" +
      "#dgGame[hidden]{display:none}" +
      "#dgGame header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 8px 6px 12px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}" +
      "#dgGame.dragging header{cursor:grabbing}" +
      "#dgGame.dragging{box-shadow:0 18px 44px rgba(0,0,0,.4)}" +
      "#dgGame header b{font-size:13px;letter-spacing:.04em;flex:1;min-width:0}" +
      "#dgGame header .grip{opacity:.45;font-size:14px;letter-spacing:-2px}" +
      "#dgGame header button{border:0;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:2px 8px;border-radius:6px}" +
      "#dgGame header button:hover{background:rgba(128,128,128,.18)}" +
      "#dgGame header:focus-visible{outline:3px solid var(--gilt-bright,#C8A028);outline-offset:-3px}" +
      "#dgGame.min{width:min(250px,calc(100vw - 36px))}" +
      "#dgGame.min .stage,#dgGame.min .bar,#dgGame.min .res,#dgGame.min .spin{display:none}" +
      "#dgGame.min header{padding-bottom:10px}" +
      "#dgGame .stage{position:relative;height:200px;background:radial-gradient(ellipse at 50% 35%,#1F3B8C,#0A1446 75%);cursor:pointer;touch-action:manipulation}" +
      "#dgGame canvas{display:block;width:100%;height:100%}" +
      "#dgGame .big{position:absolute;right:14px;top:8px;font-size:64px;line-height:1;color:#F6D77A;font-family:'SBL Hebrew','Taamey Frank CLM','David',serif;opacity:0;transform:scale(.6);transition:opacity .3s,transform .3s;pointer-events:none;text-shadow:0 2px 12px rgba(0,0,0,.5)}" +
      "#dgGame .big.on{opacity:1;transform:scale(1)}" +
      "#dgGame .hint{position:absolute;inset:auto 0 8px 0;text-align:center;color:#F6D77A;font-size:12px;font-weight:650;pointer-events:none}" +
      "#dgGame .bar{display:flex;justify-content:space-between;gap:8px;padding:8px 12px;font-size:13px;font-variant-numeric:tabular-nums}" +
      "#dgGame .res{padding:0 12px 10px;min-height:2.6em;font-size:13px;color:var(--ink-soft,#52655B)}" +
      "#dgGame .res .l{font-size:22px;color:var(--gilt,#A87F1F);margin-right:6px;font-family:'SBL Hebrew','Taamey Frank CLM','David',serif;vertical-align:-3px}" +
      "#dgGame .spin{margin:0 12px 12px;width:calc(100% - 24px);font:inherit;font-weight:650;padding:10px;border-radius:8px;border:1px solid var(--ink,#1E3329);background:transparent;color:inherit;cursor:pointer}" +
      "#dgGame .spin:disabled{opacity:.55;cursor:default}" +
      "#dgGame .ready{display:none;margin:0 12px 12px;width:calc(100% - 24px);font:inherit;font-weight:700;padding:10px;border-radius:8px;border:0;background:#C8A028;color:#1B1A10;cursor:pointer}" +
      "#dgGame.isdone .ready{display:block}" +
      "#dgGame button:focus-visible{outline:3px solid var(--gilt-bright,#C8A028);outline-offset:2px}" +
      "@media (max-width:640px){#dgGame{left:50%;transform:translateX(-50%);bottom:72px}}";
    document.head.appendChild(st);
  }

  function buildPanel() {
    injectStyle();
    panel = document.createElement("div");
    panel.id = "dgGame";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Dreidel game while your portrait paints");
    panel.hidden = true;
    panel.innerHTML =
      '<header tabindex="0" aria-label="Dreidel game. Drag to move, arrow keys also move it"><span class="grip" aria-hidden="true">⋮⋮</span><b id="dgTitle">🕎 Spin while we paint</b>' +
      '<button type="button" id="dgMin" aria-label="Minimize game" aria-expanded="true" title="Minimize">–</button>' +
      '<button type="button" id="dgClose" aria-label="Close game" title="Close">×</button></header>' +
      '<div class="stage" id="dgStage"><div class="big" id="dgBig" lang="he"></div><div class="hint">Tap the dreidel to spin</div></div>' +
      '<div class="bar"><span>Your gelt: <b id="dgBank">10</b></span><span>Pot: <b id="dgPot">0</b></span></div>' +
      '<div class="res" id="dgRes" aria-live="polite">Everyone antes 1 gelt per spin.</div>' +
      '<button type="button" class="spin" id="dgSpin">Spin (ante 1 gelt)</button>' +
      '<button type="button" class="ready" id="dgReady">Your portrait is ready →</button>';
    document.body.appendChild(panel);
    panel.querySelector("#dgClose").onclick = close;
    panel.querySelector("#dgMin").onclick = function () { setMin(!panel.classList.contains("min")); };
    wireDrag();
    return panel;
  }

  function faceTexture(T, ch, bg) {
    var c = document.createElement("canvas"); c.width = c.height = 256;
    var g = c.getContext("2d");
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#C8A028"; g.lineWidth = 10; g.strokeRect(10, 10, 236, 236);
    if (ch) {
      g.fillStyle = "#F6D77A"; g.font = "150px 'SBL Hebrew','Taamey Frank CLM','David','Times New Roman',serif";
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(ch, 128, 142);
    }
    var t = new T.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  function init(T) {
    var stage = panel.querySelector("#dgStage");
    var w = stage.clientWidth || 320, h = stage.clientHeight || 200;
    var renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    stage.insertBefore(renderer.domElement, stage.firstChild);
    var scene = new T.Scene();
    var cam = new T.PerspectiveCamera(38, w / h, 0.1, 50);
    cam.position.set(0, 0.5, 6.0); cam.lookAt(0, 0.1, 0);
    scene.add(new T.AmbientLight(0xffffff, 0.75));
    var key = new T.DirectionalLight(0xfff0c8, 0.9); key.position.set(3, 5, 5); scene.add(key);

    var BLUES = ["#1F3B8C", "#254aa8", "#1F3B8C", "#173070"];
    // BoxGeometry material order: +x, -x, +y, -y, +z, -z
    var mats = [
      faceTexture(T, "ג", BLUES[0]), faceTexture(T, "ש", BLUES[1]), faceTexture(T, "", "#C8A028"),
      faceTexture(T, "", "#C8A028"), faceTexture(T, "נ", BLUES[2]), faceTexture(T, "ה", BLUES[3])
    ].map(function (tx) { return new T.MeshStandardMaterial({ map: tx, roughness: 0.45, metalness: 0.15 }); });
    var gold = new T.MeshStandardMaterial({ color: 0xE2B33C, roughness: 0.3, metalness: 0.7 });
    var body = new T.Mesh(new T.BoxGeometry(1.5, 1.5, 1.5), mats);
    var tip = new T.Mesh(new T.ConeGeometry(1.06, 1.1, 4, 1), gold);
    tip.rotation.y = Math.PI / 4; tip.rotation.x = Math.PI; tip.position.y = -1.3;
    var stem = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.85, 16), gold); stem.position.y = 1.15;
    var knob = new T.Mesh(new T.SphereGeometry(0.2, 16, 12), gold); knob.position.y = 1.62;
    var d = new T.Group(); d.add(body, tip, stem, knob);
    var pivot = new T.Group(); pivot.add(d); scene.add(pivot);
    pivot.position.y = 0.1;

    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var S = { renderer: renderer, scene: scene, cam: cam, d: d, pivot: pivot, raf: 0, spin: null, bank: 10, pot: 0, idle: 0, reduce: reduce };
    S.dead = false;

    function frame(now) {
      if (S.dead) return;
      S.raf = requestAnimationFrame(frame);
      if (panel.classList.contains("min")) { if (S.spin) S.spin.t0 += now - (S.last || now); S.last = now; return; }
      S.last = now;
      var sp = S.spin;
      if (sp) {
        var t = Math.min(1, (now - sp.t0) / sp.dur);
        var e = 1 - Math.pow(1 - t, 3);                       // ease-out: fast, then slows
        d.rotation.y = sp.y0 + (sp.y1 - sp.y0) * e;
        var fall = Math.max(0, (t - 0.78) / 0.22);            // last 22%: wobble then topple toward camera
        var wob = (1 - t) * 0.1 * Math.sin(now / 55) * Math.min(1, t * 4);
        // slows, wobbles, then settles leaning back a little so the winning letter faces the player
        pivot.rotation.x = wob - Math.pow(fall, 2) * 0.32;
        pivot.rotation.z = (1 - fall) * wob * 0.8;
        pivot.position.y = 0.1 - Math.pow(fall, 2) * 0.12;
        if (t >= 1) { S.spin = null; sp.done(); }
      } else if (!S.reduce) {
        S.idle += 0.004; d.rotation.y += 0.004;
      }
      renderer.render(scene, cam);
    }
    S.raf = requestAnimationFrame(frame);
    return S;
  }

  function spin() {
    var S = state; if (!S || S.spin || S.dead) return;
    var btn = panel.querySelector("#dgSpin"), res = panel.querySelector("#dgRes");
    if (S.bank < 1) S.bank = 10;
    S.bank -= 1; S.pot += 1;
    var f = Math.floor(Math.random() * 4);
    // normalise current yaw so we always spin forward 4–7 turns and settle on the chosen face
    var cur = S.d.rotation.y % (Math.PI * 2);
    var turns = 4 + Math.floor(Math.random() * 4);
    var y1 = (S.d.rotation.y - cur) + Math.PI * 2 * turns + ((FACES[f].yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    btn.disabled = true; res.textContent = "…"; panel.querySelector("#dgBig").classList.remove("on");
    panel.querySelector(".hint") && (panel.querySelector(".hint").style.display = "none");
    S.pivot.rotation.set(0, 0, 0); S.pivot.position.y = 0.1;
    var dur = S.reduce ? 600 : 2600 + Math.random() * 900;
    S.spin = { t0: performance.now(), dur: dur, y0: S.d.rotation.y, y1: y1, done: function () {
      var F = FACES[f], msg = F.rule;
      if (f === 1) { S.bank += S.pot; S.pot = 0; }
      else if (f === 2) { var half = Math.ceil(S.pot / 2); S.bank += half; S.pot -= half; }
      else if (f === 3) { S.bank = Math.max(0, S.bank - 1); S.pot += 1; }
      if (S.bank <= 0) { S.bank = 10; msg += " (bank empty — here's 10 more gelt)"; }
      panel.querySelector("#dgBank").textContent = S.bank;
      panel.querySelector("#dgPot").textContent = S.pot;
      res.innerHTML = '<span class="l" lang="he">' + F.ch + "</span><b>" + F.name + ":</b> " + msg;
      var big = panel.querySelector("#dgBig"); big.textContent = F.ch; big.classList.add("on");
      btn.disabled = false;
    } };
  }

  // ---- minimize / move -------------------------------------------------------------
  function setMin(on) {
    panel.classList.toggle("min", on);
    var b = panel.querySelector("#dgMin");
    b.textContent = on ? "+" : "–";
    b.setAttribute("aria-label", on ? "Expand game" : "Minimize game");
    b.setAttribute("aria-expanded", on ? "false" : "true");
    b.title = on ? "Expand" : "Minimize";
    panel.querySelector("#dgTitle").textContent = on ? (panel.classList.contains("isdone") ? "✓ Portrait ready" : "🕎 Dreidel (paused)") : "🕎 Spin while we paint";
    try { sessionStorage.dgGameMin = on ? "1" : ""; } catch (e) {}
    clamp();
  }
  // Switch from the CSS corner anchor to explicit left/top so the panel can go anywhere on screen.
  function pin() {
    var r = panel.getBoundingClientRect();
    panel.style.transform = "none"; panel.style.bottom = "auto"; panel.style.right = "auto";
    panel.style.left = r.left + "px"; panel.style.top = r.top + "px";
  }
  function clamp() {
    if (!panel || panel.style.top === "") return;
    var r = panel.getBoundingClientRect(), m = 6;
    var x = Math.min(Math.max(m, r.left), Math.max(m, innerWidth - r.width - m));
    var y = Math.min(Math.max(m, r.top), Math.max(m, innerHeight - r.height - m));
    panel.style.left = x + "px"; panel.style.top = y + "px";
  }
  function wireDrag() {
    var hd = panel.querySelector("header"), sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
    hd.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button") || (e.button && e.button !== 0)) return;
      pin(); var r = panel.getBoundingClientRect();
      drag = true; sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
      panel.classList.add("dragging");
      try { hd.setPointerCapture(e.pointerId); } catch (x) {}
      e.preventDefault();
    });
    hd.addEventListener("pointermove", function (e) {
      if (!drag) return;
      panel.style.left = (ox + e.clientX - sx) + "px"; panel.style.top = (oy + e.clientY - sy) + "px";
      clamp();
    });
    function end(e) {
      if (!drag) return; drag = false; panel.classList.remove("dragging");
      try { hd.releasePointerCapture(e.pointerId); } catch (x) {}
      try { sessionStorage.dgGamePos = panel.style.left + "," + panel.style.top; } catch (x) {}
    }
    hd.addEventListener("pointerup", end); hd.addEventListener("pointercancel", end);
    // keyboard: focus the header, arrow keys move it (Shift = bigger steps), M toggles minimize
    hd.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 60 : 20, dx = 0, dy = 0;
      if (e.key === "ArrowLeft") dx = -step; else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step; else if (e.key === "ArrowDown") dy = step;
      else if (e.key === "m" || e.key === "M") { setMin(!panel.classList.contains("min")); e.preventDefault(); return; }
      else return;
      e.preventDefault(); pin();
      panel.style.left = (parseFloat(panel.style.left) + dx) + "px"; panel.style.top = (parseFloat(panel.style.top) + dy) + "px";
      clamp();
    });
    // double-click the bar = minimize/expand
    hd.addEventListener("dblclick", function (e) { if (!e.target.closest("button")) setMin(!panel.classList.contains("min")); });
    window.addEventListener("resize", clamp);
  }
  function restore() {
    try {
      var pos = sessionStorage.dgGamePos;
      if (pos) { var a = pos.split(","); panel.style.transform = "none"; panel.style.bottom = "auto"; panel.style.right = "auto"; panel.style.left = a[0]; panel.style.top = a[1]; }
      if (sessionStorage.dgGameMin === "1") setMin(true);
    } catch (e) {}
    clamp();
  }

  function open() {
    if (!panel) buildPanel();
    panel.classList.remove("isdone");
    panel.hidden = false;
    restore();
    loadThree().then(function (T) {
      three = T;
      if (panel.hidden || state) return;
      state = init(T);
      panel.querySelector("#dgStage").onclick = spin;
      panel.querySelector("#dgSpin").onclick = spin;
    }).catch(function () { if (panel) panel.hidden = true; });
  }

  function close() {
    if (!panel) return;
    panel.hidden = true;
    if (state) {
      state.dead = true; cancelAnimationFrame(state.raf);
      state.renderer.dispose();
      if (state.renderer.domElement.parentNode) state.renderer.domElement.parentNode.removeChild(state.renderer.domElement);
      state.scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      });
      state = null;
    }
  }

  // Art finished: keep the panel (they may be mid-game) and offer a button to dismiss it.
  function done(msg, cb) {
    if (!panel || panel.hidden) return;
    var r = panel.querySelector("#dgReady");
    r.textContent = msg || "Your portrait is ready →";
    r.onclick = function () { close(); if (cb) cb(); };
    panel.classList.add("isdone");
    if (panel.classList.contains("min")) panel.querySelector("#dgTitle").textContent = "✓ Portrait ready";
  }

  window.DreidelGame = { open: open, close: close, done: done };
})();
