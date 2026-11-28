// the museum: entrance, wall text, the seven rooms, room 8, the colophon.
(function () {
  "use strict";

  document.documentElement.classList.add("js");
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function prng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  function whenVisible(node, fn) {
    if (!("IntersectionObserver" in window)) return fn();
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { io.disconnect(); fn(); }
    }, { rootMargin: "300px" });
    io.observe(node);
  }

  // ---------- header, CA, links ----------

  var onScroll = function () {
    document.body.classList.toggle("is-scrolled", window.scrollY > window.innerHeight * 0.7);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var CA = String(window.CA || "").trim();
  if (CA) {
    $("[data-ca-text]").textContent = CA.slice(0, 4) + "…" + CA.slice(-4);
    $(".ticker").classList.add("is-live");
    $(".ticker").setAttribute("aria-label", "copy the $FILL contract address");
    $("[data-ca-full]").textContent = CA;
    $(".btn-copy").hidden = false;
    $$("[data-ca]").forEach(function (b) {
      b.addEventListener("click", function () {
        var done = function () {
          var target = b.classList.contains("ticker") ? $("[data-ca-text]") : b;
          var was = target.textContent;
          target.textContent = "copied";
          setTimeout(function () { target.textContent = was; }, 1600);
        };
        if (navigator.clipboard) navigator.clipboard.writeText(CA).then(done, function () {});
      });
    });
  } else {
    $(".ticker").setAttribute("aria-label", "$FILL, not launched yet. soon.");
  }

  var links = $("[data-links]");
  [["x", window.X_URL], ["pump.fun", window.PUMP_URL]].forEach(function (l) {
    if (!l[1]) return;
    var a = document.createElement("a");
    a.href = l[1];
    a.textContent = l[0];
    a.target = "_blank";
    a.rel = "noopener";
    links.appendChild(a);
  });

  $$("[data-open-easel]").forEach(function (b) {
    b.addEventListener("click", function () { if (window.fillEasel) window.fillEasel.open(); });
  });

  // ---------- wall text, line by line ----------

  var lines = $$("[data-vinyl] span");
  if (reduced || !("IntersectionObserver" in window)) {
    lines.forEach(function (s) { s.classList.add("is-on"); });
  } else {
    var vio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("is-on");
        vio.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px -18% 0px" });
    lines.forEach(function (s) { vio.observe(s); });
  }

  // ---------- room 1: malevich ----------

  var mal = $(".malevich");
  mal.addEventListener("click", function () {
    mal.setAttribute("aria-pressed", String(mal.getAttribute("aria-pressed") !== "true"));
  });

  // ---------- room 2: cage ----------

  (function () {
    var root = $("[data-cage]");
    var btn = $("[data-cage-btn]", root);
    var time = $("[data-cage-time]", root);
    var status = $("[data-cage-status]", root);
    var head = $(".score-head", root);
    var segs = $$(".score-seg", root);
    var mvts = $$("[data-mvt]", root);
    var DUR = [33, 160, 80], TOTAL = 273;
    var start = 0, timer = 0, lastMvt = -1;

    function mvtAt(t) {
      var acc = 0;
      for (var i = 0; i < 3; i++) { if (t < acc + DUR[i]) return [i, (t - acc) / DUR[i]]; acc += DUR[i]; }
      return [2, 1];
    }
    function paint(t) {
      var m = mvtAt(t);
      var seg = segs[m[0]];
      head.style.setProperty("--x", (seg.offsetLeft + seg.offsetWidth * m[1]) + "px");
      time.textContent = fmt(t) + " / 4:33";
      mvts.forEach(function (li, i) { li.classList.toggle("is-now", start > 0 && i === m[0]); });
      if (start && m[0] !== lastMvt) {
        lastMvt = m[0];
        status.textContent = ["I. tacet. listen to the room.", "II. tacet. still going.", "III. tacet. nearly there."][m[0]];
      }
    }
    function tick() {
      var t = (performance.now() - start) / 1000;
      if (t >= TOTAL) { finish(); return; }
      paint(t);
    }
    function finish() {
      clearInterval(timer);
      start = 0;
      paint(TOTAL);
      mvts.forEach(function (li) { li.classList.remove("is-now"); });
      btn.textContent = "perform again";
      status.textContent = "that was 4′33″. the music was whatever the room made.";
    }
    btn.addEventListener("click", function () {
      if (start) {
        var t = (performance.now() - start) / 1000;
        clearInterval(timer);
        start = 0;
        lastMvt = -1;
        mvts.forEach(function (li) { li.classList.remove("is-now"); });
        btn.textContent = "perform";
        status.textContent = "stopped at " + fmt(t) + ". that counts too.";
        return;
      }
      start = performance.now();
      lastMvt = -1;
      btn.textContent = "stop";
      paint(0);
      timer = setInterval(tick, 250);
    });
    paint(0);
    window.addEventListener("resize", function () { if (!start) paint(0); });
  })();

  // ---------- room 3: rauschenberg ----------

  (function () {
    var cv = $("[data-erase]");
    var status = $("[data-erase-status]");
    var CW = 360, CH = 440;
    cv.width = CW * DPR;
    cv.height = CH * DPR;
    var x = cv.getContext("2d", { willReadFrequently: true });
    var inkTotal = 1;
    var down = false, last = null, sampleTimer = 0, seed = 1953;

    var again = document.createElement("button");
    again.type = "button";
    again.className = "btn-quiet";
    again.textContent = "ask for another drawing";
    again.hidden = true;
    status.after(again);

    function draw() {
      var r = prng(seed++);
      x.setTransform(DPR, 0, 0, DPR, 0, 0);
      x.clearRect(0, 0, CW, CH);
      x.lineCap = "round";
      x.lineJoin = "round";
      var rr = function (a, b) { return a + r() * (b - a); };
      function ink(a, w) {
        x.strokeStyle = "rgba(38, 34, 30," + a + ")";
        x.lineWidth = w;
      }
      // smudges first, the way charcoal gets pushed around
      for (var s = 0; s < 5; s++) {
        ink(rr(0.05, 0.1), rr(16, 34));
        x.beginPath();
        x.moveTo(rr(60, 300), rr(80, 380));
        x.quadraticCurveTo(rr(40, 320), rr(60, 400), rr(60, 300), rr(80, 380));
        x.stroke();
      }
      // a loose figure: a head, a turned shoulder, a long hip line
      function curve(pts, a, w) {
        ink(a, w);
        x.beginPath();
        x.moveTo(pts[0], pts[1]);
        for (var i = 2; i < pts.length; i += 4) x.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
        x.stroke();
      }
      function jitter(base, amt) { return base.map(function (v) { return v + rr(-amt, amt); }); }
      var forms = [
        [150, 70, 205, 52, 222, 105, 238, 160, 186, 168, 130, 172, 132, 118, 128, 80, 165, 66],
        [120, 190, 175, 176, 250, 196, 300, 214, 296, 270],
        [110, 196, 86, 260, 104, 330, 118, 380, 170, 404],
        [250, 200, 268, 290, 236, 352, 214, 392, 260, 410],
        [140, 250, 190, 236, 236, 262, 262, 300, 214, 320],
        [60, 400, 160, 372, 300, 396]
      ];
      forms.forEach(function (f) {
        for (var k = 0; k < 3; k++) curve(jitter(f, 10 + k * 5), rr(0.35, 0.7), rr(1, 2.8));
      });
      // nervous strokes
      for (var n = 0; n < 34; n++) {
        var sx = rr(70, 300), sy = rr(50, 400);
        curve([sx, sy, sx + rr(-50, 50), sy + rr(-50, 50), sx + rr(-70, 70), sy + rr(-70, 70)], rr(0.25, 0.6), rr(0.6, 2));
      }
      // hatching
      for (var h = 0; h < 5; h++) {
        var hx = rr(80, 260), hy = rr(80, 360), ang = rr(-0.8, 0.8);
        ink(rr(0.35, 0.55), 1.1);
        x.beginPath();
        for (var k2 = 0; k2 < 9; k2++) {
          var ox = hx + k2 * 4;
          x.moveTo(ox, hy);
          x.lineTo(ox + Math.sin(ang) * 34, hy + Math.cos(ang) * 34);
        }
        x.stroke();
      }
      // a little crayon
      x.strokeStyle = "rgba(170, 70, 45, .3)";
      x.lineWidth = 3;
      x.beginPath(); x.moveTo(140, 300); x.bezierCurveTo(180, 260, 230, 330, 260, 290); x.stroke();
      inkTotal = measure() || 1;
      status.textContent = "erased 0%";
      again.hidden = true;
    }
    function measure() {
      var d = x.getImageData(0, 0, cv.width, cv.height).data, sum = 0;
      for (var i = 3; i < d.length; i += 4 * 7) sum += d[i];
      return sum;
    }
    function report() {
      sampleTimer = 0;
      var p = Math.max(0, Math.min(100, Math.round((1 - measure() / inkTotal) * 100)));
      if (p >= 97) {
        status.textContent = "erased " + p + "%. it took him weeks.";
        again.hidden = false;
      } else {
        status.textContent = "erased " + p + "%";
      }
    }
    function rub(p) {
      x.setTransform(DPR, 0, 0, DPR, 0, 0);
      x.globalCompositeOperation = "destination-out";
      var from = last || p;
      var dist = Math.hypot(p.x - from.x, p.y - from.y);
      var n = Math.max(1, Math.ceil(dist / 5));
      for (var i = 1; i <= n; i++) {
        var cx = from.x + (p.x - from.x) * i / n, cy = from.y + (p.y - from.y) * i / n;
        var g = x.createRadialGradient(cx, cy, 0, cx, cy, 20);
        g.addColorStop(0, "rgba(0,0,0,.16)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        x.fillStyle = g;
        x.beginPath(); x.arc(cx, cy, 20, 0, 7); x.fill();
      }
      x.globalCompositeOperation = "source-over";
      last = p;
      if (!sampleTimer) sampleTimer = setTimeout(report, 220);
    }
    function pos(e) {
      var b = cv.getBoundingClientRect();
      return { x: (e.clientX - b.left) * CW / b.width, y: (e.clientY - b.top) * CH / b.height };
    }
    cv.addEventListener("pointerdown", function (e) {
      down = true; last = null;
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      rub(pos(e));
    });
    cv.addEventListener("pointermove", function (e) { if (down) rub(pos(e)); });
    cv.addEventListener("pointerup", function () { down = false; last = null; });
    cv.addEventListener("pointercancel", function () { down = false; last = null; });
    again.addEventListener("click", draw);
    draw();
  })();

  // ---------- room 4: the void ----------

  (function () {
    var svg = $("[data-void]");
    var g = $("[data-queue]", svg);
    var btn = $("[data-void-join]");
    var status = $("[data-void-status]");
    var NS = "http://www.w3.org/2000/svg";
    var DOOR = { x: 420, y: 368 };
    // the queue goes out the door and down the street toward us
    var path = [[458, 394], [520, 396], [585, 404], [645, 416], [700, 432], [760, 450]];
    var GAP = 21, N = 14;
    var slots = (function () {
      var out = [], want = 0, acc = 0;
      for (var i = 0; i < path.length - 1 && out.length < N + 2; i++) {
        var a = path[i], b = path[i + 1];
        var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (want <= acc + len && out.length < N + 2) {
          var t = (want - acc) / len;
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          want += GAP;
        }
        acc += len;
      }
      return out;
    })();
    var queue = [];
    var r = prng(1958);
    var you = null;

    function figure(isYou) {
      var f = document.createElementNS(NS, "g");
      f.setAttribute("class", "void-fig" + (isYou ? " void-you" : ""));
      var h = 0.86 + r() * 0.28;
      var body = document.createElementNS(NS, "path");
      body.setAttribute("d", "M-3.6 0 V" + (-11 * h).toFixed(1) + " Q-3.6 " + (-14 * h).toFixed(1) + " 0 " + (-14 * h).toFixed(1) + " Q3.6 " + (-14 * h).toFixed(1) + " 3.6 " + (-11 * h).toFixed(1) + " V0 Z");
      var head = document.createElementNS(NS, "circle");
      head.setAttribute("cx", "0");
      head.setAttribute("cy", (-17.6 * h).toFixed(1));
      head.setAttribute("r", "3.1");
      f.appendChild(body);
      f.appendChild(head);
      f.setAttribute("fill", "currentColor");
      if (isYou) {
        var t = document.createElementNS(NS, "text");
        t.setAttribute("x", "0");
        t.setAttribute("y", (-26 * h).toFixed(1));
        t.setAttribute("text-anchor", "middle");
        t.textContent = "you";
        f.appendChild(t);
      }
      return f;
    }
    function place(f, i, instant) {
      var s = slots[Math.min(i, slots.length - 1)];
      var scale = 0.8 + i * 0.045;
      if (instant) f.style.transition = "none";
      f.style.transform = "translate(" + s[0] + "px," + s[1] + "px) scale(" + scale + ")";
      if (instant) { f.getBoundingClientRect(); f.style.transition = ""; }
    }
    for (var i = 0; i < N; i++) {
      var f = figure(false);
      g.appendChild(f);
      queue.push(f);
      place(f, i, true);
    }

    function advance() {
      var front = queue.shift();
      front.style.transform = "translate(" + DOOR.x + "px," + DOOR.y + "px) scale(.72)";
      front.classList.add("is-in");
      setTimeout(function () { front.remove(); }, 1700);
      if (front === you) {
        you = null;
        status.textContent = "you went in. it was empty. you stayed a while anyway.";
        btn.disabled = false;
        btn.textContent = "queue again";
      }
      queue.forEach(function (q, i) { place(q, i); });
      if (queue.length < N) {
        var nf = figure(false);
        nf.style.opacity = "0";
        g.appendChild(nf);
        place(nf, queue.length, true);
        queue.push(nf);
        requestAnimationFrame(function () { nf.style.opacity = ""; });
      }
      if (you) {
        var ahead = queue.indexOf(you);
        status.textContent = ahead ? ahead + " ahead of you." : "you’re next.";
      }
    }

    btn.addEventListener("click", function () {
      if (you) return;
      you = figure(true);
      // you go to the back of the line
      var last = queue.pop();
      if (last) last.remove();
      g.appendChild(you);
      place(you, queue.length, true);
      queue.push(you);
      btn.disabled = true;
      btn.textContent = "in the queue";
      status.textContent = (queue.length - 1) + " ahead of you.";
      if (reduced) { while (you) advance(); }
    });

    if (!reduced) {
      var visible = false;
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(svg);
      } else visible = true;
      setInterval(function () { if (visible && !document.hidden) advance(); }, 2400);
    }
  })();

  // ---------- room 5: zones of immaterial pictorial sensibility ----------

  (function () {
    var root = $("[data-zones]");
    var rc = $(".zones-receipt", root);
    var gc = $(".zones-gold", root);
    var btn = $("[data-zones-btn]");
    var status = $("[data-zones-status]");
    var RW = 300, RH = 380;
    rc.width = RW * DPR;
    rc.height = RH * DPR;
    var rx = rc.getContext("2d", { willReadFrequently: true });
    var gx = gc.getContext("2d");
    var base = null, map = null, burning = false, burnt = false, flakes = [], t0 = 0, raf = 0;
    var DURATION = 3600;

    function drawReceipt() {
      rx.setTransform(DPR, 0, 0, DPR, 0, 0);
      rx.clearRect(0, 0, RW, RH);
      rx.fillStyle = "#fbf9f2";
      rx.fillRect(0, 0, RW, RH);
      rx.strokeStyle = "rgba(27,26,24,.5)";
      rx.lineWidth = 0.6;
      rx.strokeRect(12.5, 12.5, RW - 25, RH - 25);
      rx.fillStyle = "#1b1a18";
      rx.textBaseline = "alphabetic";
      rx.font = "italic 30px 'EB Garamond', Garamond, serif";
      rx.fillText("reçu", 30, 62);
      rx.font = "14px 'EB Garamond', Garamond, serif";
      rx.fillText("zone de sensibilité", 30, 92);
      rx.fillText("picturale immatérielle", 30, 110);
      rx.beginPath(); rx.moveTo(30, 130.5); rx.lineTo(RW - 30, 130.5); rx.stroke();
      function row(y, k, v, v2) {
        rx.font = "500 9.5px 'Schibsted Grotesk', Arial, sans-serif";
        rx.fillStyle = "#6d6a64";
        rx.fillText(k, 30, y);
        rx.font = "15px 'EB Garamond', Garamond, serif";
        rx.fillStyle = "#1b1a18";
        rx.fillText(v, 30, y + 19);
        if (v2) rx.fillText(v2, 30, y + 36);
      }
      row(154, "received", "fine gold");
      row(200, "in exchange for", "one zone of immaterial", "pictorial sensibility");
      row(262, "delivered", "nothing you can see");
      rx.beginPath(); rx.moveTo(30, 334.5); rx.lineTo(170, 334.5); rx.stroke();
      rx.font = "italic 21px 'EB Garamond', Garamond, serif";
      rx.fillText("Yves Klein", 34, 328);
      rx.font = "500 9.5px 'Schibsted Grotesk', Arial, sans-serif";
      rx.fillStyle = "#6d6a64";
      rx.fillText("signed", 30, 350);
      base = rx.getImageData(0, 0, rc.width, rc.height);
    }

    function makeMap(ix, iy) {
      var w = rc.width, h = rc.height;
      var r = prng(1962 + (Math.random() * 1e6 | 0));
      var GW = 14, GH = 18, grid = [];
      for (var i = 0; i < (GW + 1) * (GH + 1); i++) grid.push(r());
      map = new Float32Array(w * h);
      var maxD = 0;
      [[0, 0], [w, 0], [0, h], [w, h]].forEach(function (c) { maxD = Math.max(maxD, Math.hypot(c[0] - ix, c[1] - iy)); });
      for (var y = 0; y < h; y++) {
        var gy = y / h * GH, y0 = gy | 0, fy = gy - y0;
        for (var x = 0; x < w; x++) {
          var gxp = x / w * GW, x0 = gxp | 0, fx = gxp - x0;
          var a = grid[y0 * (GW + 1) + x0], b = grid[y0 * (GW + 1) + x0 + 1];
          var c = grid[(y0 + 1) * (GW + 1) + x0], d = grid[(y0 + 1) * (GW + 1) + x0 + 1];
          var n = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
          map[y * w + x] = Math.hypot(x - ix, y - iy) / maxD * 0.78 + n * 0.28 + r() * 0.012;
        }
      }
    }

    function sizeGold() {
      var b = gc.getBoundingClientRect();
      gc.width = Math.round(b.width * DPR);
      gc.height = Math.round(b.height * DPR);
    }

    function spawn(t) {
      var w = rc.width, h = rc.height;
      var rb = rc.getBoundingClientRect(), gb = gc.getBoundingClientRect();
      var sx = rb.width / w, ox = rb.left - gb.left, oy = rb.top - gb.top;
      for (var tries = 0; tries < 60 && flakes.length < 140; tries++) {
        var x = Math.random() * w | 0, y = Math.random() * h | 0;
        if (Math.abs(map[y * w + x] - t) > 0.018) continue;
        flakes.push({
          x: (ox + x * sx) * DPR, y: (oy + y * sx) * DPR,
          vx: (Math.random() - 0.5) * 0.6, vy: -Math.random() * 0.6,
          rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.2,
          s: (2 + Math.random() * 3.6) * DPR, ph: Math.random() * 6.28,
          col: Math.random() < 0.5 ? "#d8b450" : (Math.random() < 0.5 ? "#f0d98a" : "#b38a2e"),
          life: 1
        });
        if (Math.random() < 0.5) break;
      }
    }

    function drawGold() {
      gx.clearRect(0, 0, gc.width, gc.height);
      var floor = gc.height;
      for (var i = flakes.length - 1; i >= 0; i--) {
        var f = flakes[i];
        f.vy = Math.min(f.vy + 0.035 * DPR, 1.1 * DPR);
        f.ph += 0.06;
        f.x += f.vx + Math.sin(f.ph) * 0.5 * DPR;
        f.y += f.vy;
        f.rot += f.vr;
        if (f.y > floor * 0.82) f.life -= 0.025;
        if (f.life <= 0 || f.y > floor) { flakes.splice(i, 1); continue; }
        gx.save();
        gx.globalAlpha = Math.max(0, f.life);
        gx.translate(f.x, f.y);
        gx.rotate(f.rot);
        gx.scale(Math.cos(f.ph * 1.7), 1);
        gx.fillStyle = f.col;
        gx.fillRect(-f.s / 2, -f.s / 3, f.s, f.s * 0.66);
        gx.restore();
      }
    }

    function frame(now) {
      var t = Math.min(1.12, (now - t0) / DURATION * 1.12);
      if (burning) {
        var w = rc.width, h = rc.height, src = base.data;
        var out = rx.createImageData(w, h), o = out.data;
        for (var i = 0, j = 0; i < map.length; i++, j += 4) {
          var bt = map[i];
          if (bt < t - 0.04) continue; // ash: gone
          if (bt < t) { // the glowing edge
            var k = (t - bt) / 0.04;
            o[j] = 255 - 215 * k; o[j + 1] = 150 - 130 * k; o[j + 2] = 40 - 30 * k; o[j + 3] = 255 * (1 - k * 0.3);
          } else if (bt < t + 0.07) { // scorch
            var s = 1 - (bt - t) / 0.07;
            o[j] = src[j] * (1 - 0.72 * s) + 40 * s; o[j + 1] = src[j + 1] * (1 - 0.8 * s) + 22 * s;
            o[j + 2] = src[j + 2] * (1 - 0.9 * s); o[j + 3] = 255;
          } else {
            o[j] = src[j]; o[j + 1] = src[j + 1]; o[j + 2] = src[j + 2]; o[j + 3] = src[j + 3];
          }
        }
        rx.putImageData(out, 0, 0);
        spawn(t);
        if (t >= 1.12) {
          burning = false;
          burnt = true;
          rx.clearRect(0, 0, w, h);
          status.textContent = "the receipt is gone. the zone is still there. you just can’t see it.";
          btn.textContent = "write another receipt";
          btn.disabled = false;
        }
      }
      drawGold();
      if (burning || flakes.length) raf = requestAnimationFrame(frame);
      else raf = 0;
    }

    function burn(ix, iy) {
      if (burning || burnt) return;
      makeMap(ix, iy);
      sizeGold();
      burning = true;
      btn.disabled = true;
      status.textContent = "";
      if (reduced) {
        rx.clearRect(0, 0, rc.width, rc.height);
        burning = false;
        burnt = true;
        status.textContent = "the receipt is gone. the zone is still there. you just can’t see it.";
        btn.textContent = "write another receipt";
        btn.disabled = false;
        return;
      }
      t0 = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    }

    rc.addEventListener("click", function (e) {
      var b = rc.getBoundingClientRect();
      burn((e.clientX - b.left) * rc.width / b.width, (e.clientY - b.top) * rc.height / b.height);
    });
    btn.addEventListener("click", function () {
      if (burnt) {
        burnt = false;
        drawReceipt();
        btn.textContent = "burn the receipt";
        status.textContent = "";
        return;
      }
      burn(rc.width * 0.5, rc.height * 0.98);
    });

    whenVisible(root, function () {
      var go = function () { drawReceipt(); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
    });
  })();

  // ---------- room 6: the currency ----------

  (function () {
    var cv = $("[data-currency]");
    var countEl = $("[data-currency-count]");
    var allBtn = $("[data-currency-all]");
    var status = $("[data-currency-status]");
    var N = 100, TOTAL = N * N, GOAL = 4851;
    var x = cv.getContext("2d");
    var r = prng(2022);
    var PAL = ["#e8463a", "#f6a01a", "#f7d33a", "#9bcf4b", "#3aa55d", "#1f8f8a", "#38a6db", "#2f5fc4", "#1b2b6b",
      "#8657c5", "#d8549a", "#f39ab0", "#b3461f", "#6b3a1e", "#9aa0a6", "#41474d", "#d9c7a3", "#5fc9b0",
      "#f2784b", "#c3d943", "#eb5f6d", "#7fb2e5", "#e0b02f", "#2a2a2a"];
    var col = new Array(TOTAL), stateArr = new Uint8Array(TOTAL), burnAt = new Float64Array(TOTAL);
    for (var i = 0; i < TOTAL; i++) col[i] = PAL[(r() * PAL.length) | 0];
    var burned = 0, active = [], raf = 0, size = 0, cell = 0, down = false, autoQueue = [];

    function resize() {
      var w = cv.getBoundingClientRect().width;
      if (!w) return;
      size = Math.round(w * DPR);
      cv.width = cv.height = size;
      cell = size / N;
      x.fillStyle = "#faf9f6";
      x.fillRect(0, 0, size, size);
      for (var i = 0; i < TOTAL; i++) drawDot(i, performance.now());
    }
    function drawDot(i, now) {
      var cx = (i % N + 0.5) * cell, cy = ((i / N | 0) + 0.5) * cell;
      x.fillStyle = "#faf9f6";
      x.fillRect(cx - cell / 2, cy - cell / 2, cell, cell);
      var s = stateArr[i], rad = cell * 0.33;
      if (s === 0) { x.fillStyle = col[i]; }
      else {
        var k = Math.min(1, (now - burnAt[i]) / 900);
        if (k < 0.25) x.fillStyle = "#f08a2a";
        else if (k < 0.55) x.fillStyle = "#4a2d1c";
        else x.fillStyle = "#c9c3b8";
        rad = cell * (0.33 + (k < 0.3 ? 0.06 : -0.2 * Math.min(1, (k - 0.3) / 0.7)));
        if (k >= 1) stateArr[i] = 2;
      }
      x.beginPath();
      x.arc(cx, cy, Math.max(0.6, rad), 0, 6.2832);
      x.fill();
    }
    function loop(now) {
      for (var a = 0; a < 70 && autoQueue.length; a++) ignite(autoQueue.pop(), now);
      for (var i = active.length - 1; i >= 0; i--) {
        drawDot(active[i], now);
        if (stateArr[active[i]] === 2) active.splice(i, 1);
      }
      raf = active.length || autoQueue.length ? requestAnimationFrame(loop) : 0;
    }
    function ignite(i, now) {
      if (stateArr[i] !== 0 || burned >= GOAL) return false;
      stateArr[i] = 1;
      burnAt[i] = now;
      active.push(i);
      burned++;
      if (reduced) { burnAt[i] = now - 1000; }
      return true;
    }
    function update() {
      countEl.textContent = burned.toLocaleString("en-US");
      if (burned >= GOAL) {
        status.textContent = "4,851 burned. the other 5,149 stayed paper.";
        allBtn.textContent = "start over";
      } else if (burned > 0) {
        allBtn.textContent = "burn the rest";
      }
      if (!raf) raf = requestAnimationFrame(loop);
    }
    function burnAround(e, radius) {
      var b = cv.getBoundingClientRect();
      var gx = (e.clientX - b.left) / b.width * N, gy = (e.clientY - b.top) / b.height * N;
      var now = performance.now();
      for (var yy = Math.floor(gy - radius); yy <= Math.ceil(gy + radius); yy++)
        for (var xx = Math.floor(gx - radius); xx <= Math.ceil(gx + radius); xx++) {
          if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
          if (Math.hypot(xx + 0.5 - gx, yy + 0.5 - gy) <= radius) ignite(yy * N + xx, now);
        }
      update();
    }
    cv.addEventListener("pointerdown", function (e) {
      down = true;
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      burnAround(e, 2.2);
    });
    cv.addEventListener("pointermove", function (e) { if (down) burnAround(e, 1.6); });
    cv.addEventListener("pointerup", function () { down = false; });
    cv.addEventListener("pointercancel", function () { down = false; });

    allBtn.addEventListener("click", function () {
      if (burned >= GOAL) {
        burned = 0;
        stateArr.fill(0);
        active.length = 0;
        autoQueue.length = 0;
        status.textContent = "";
        allBtn.textContent = "burn the rest";
        countEl.textContent = "0";
        resize();
        return;
      }
      var left = [];
      for (var i = 0; i < TOTAL; i++) if (stateArr[i] === 0) left.push(i);
      for (var k = left.length - 1; k > 0; k--) { var j = (Math.random() * (k + 1)) | 0; var t = left[k]; left[k] = left[j]; left[j] = t; }
      autoQueue = left.slice(0, GOAL - burned);
      // count them as they go
      var tickCount = setInterval(function () {
        countEl.textContent = burned.toLocaleString("en-US");
        if (!autoQueue.length) { clearInterval(tickCount); update(); }
      }, 60);
      if (!raf) raf = requestAnimationFrame(loop);
    });

    var rt = 0;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
    whenVisible(cv, resize);
  })();

  // ---------- room 7: comedian ----------

  (function () {
    var btn = $("[data-banana]");
    var bites = $("[data-bites]", btn);
    var status = $("[data-banana-status]");
    var SPOTS = [[42, 88, 34], [92, 122, 34], [146, 140, 38], [204, 130, 38], [256, 96, 36]];
    var n = 0;
    btn.addEventListener("click", function () {
      if (btn.classList.contains("is-eaten")) {
        bites.textContent = "";
        n = 0;
        btn.classList.remove("is-eaten");
        btn.setAttribute("aria-label", "eat the banana");
        status.textContent = "a new banana. that’s allowed.";
        return;
      }
      var c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      var s = SPOTS[n];
      c.setAttribute("cx", s[0]);
      c.setAttribute("cy", s[1]);
      c.setAttribute("r", s[2]);
      bites.appendChild(c);
      n++;
      if (n >= SPOTS.length) {
        btn.classList.add("is-eaten");
        btn.setAttribute("aria-label", "tape up a new banana");
        status.textContent = "eaten. the tape stays on the wall.";
      } else {
        status.textContent = ["a bite.", "another bite.", "the buyer would be proud.", "nearly."][n - 1];
      }
    });
  })();

  // ---------- room 8: my $FILL is ____ ----------

  (function () {
    var slot = $("[data-cycle]");
    var list = ["a dog", "my rent", "the banana", "nothing", "everything", "a feeling"];
    var i = 0;
    function show() {
      i = (i + 1) % list.length;
      if (reduced) { slot.textContent = list[i]; return; }
      slot.classList.add("is-out");
      setTimeout(function () {
        slot.textContent = list[i];
        slot.classList.remove("is-out");
      }, 450);
    }
    slot.textContent = list[0];
    setInterval(show, reduced ? 4000 : 2600);
    if (window.fillWall) window.fillWall.onTitles(function (titles) {
      if (titles.length >= 3) { list = titles; i = -1; }
    });
  })();
})();
