// the wall: a salon hang of everyone's $FILL.
(function () {
  "use strict";

  var PENDING_KEY = "fill.pending";
  var PAGE = 60;
  var MOCK = /[?&]mock=1\b/.test(location.search);

  var hang = document.querySelector("[data-hang]");
  if (!hang) return;
  var countEl = document.querySelector("[data-count]");
  var nounEl = document.querySelector("[data-count-noun]");
  var subEl = document.querySelector("[data-wall-sub]");
  var moreBtn = document.querySelector("[data-more]");
  var sentinel = document.querySelector("[data-sentinel]");
  var lb = document.getElementById("lightbox");

  var items = [];      // { id, title, by, featured, src, pending, empty, invite, el }
  var next = null;
  var loading = false;
  var apiUp = false;
  var titleListeners = [];
  var approvedTitles = [];

  // ---------- helpers ----------

  function hash(s) {
    s = String(s);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return h >>> 0;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function pngUrl(id) { return window.API_BASE + "/api/fills/" + encodeURIComponent(id) + ".png"; }

  var STYLES = [
    { name: "gilt", fw: 0.075, lip: 3 },
    { name: "black", fw: 0.04, lip: 1 },
    { name: "white", fw: 0.055, lip: 1 },
    { name: "wood", fw: 0.062, lip: 2 },
    { name: "gilt", fw: 0.09, lip: 3 },
    { name: "black", fw: 0.06, lip: 1 },
    { name: "canvas", fw: 0, lip: 0 },
    { name: "white", fw: 0.035, lip: 1 }
  ];
  function look(item) {
    var h = hash(item.id);
    var s = STYLES[h % STYLES.length];
    // an empty frame needs a frame
    if (item.empty && s.name === "canvas") s = STYLES[(h >>> 3) % 2 === 0 ? 0 : 4];
    if (item.invite) s = STYLES[4];
    var mat = s.name !== "canvas" && ((h >>> 5) % 3 === 0) ? 0.085 : 0;
    return { h: h, style: s, mat: mat };
  }

  // ---------- pending (the visitor's own fills, kept locally) ----------

  function readPending() {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY) || "[]") || []; } catch (e) { return []; }
  }
  function writePending(list) {
    list = list.slice(0, 6);
    while (list.length) {
      try { localStorage.setItem(PENDING_KEY, JSON.stringify(list)); return; }
      catch (e) { list.pop(); }
    }
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
  }

  // ---------- frames ----------

  function buildFrame(item) {
    var lk = look(item);
    item.look = lk;
    var b = el(item.empty && !item.invite ? "div" : "button", "frame frame--" + lk.style.name);
    if (b.tagName === "BUTTON") b.type = "button";
    var lip = el("span", "frame-lip");
    var mat = el("span", "frame-mat");
    lip.appendChild(mat);
    b.appendChild(lip);
    if (item.empty) {
      b.classList.add("frame--empty");
      var hole = el("span", "frame-empty");
      if (item.invite) {
        b.classList.add("frame--invite");
        hole.textContent = "this frame is empty. fill it.";
        b.setAttribute("aria-label", "this frame is empty. fill it. opens the easel.");
        b.addEventListener("click", function () { if (window.fillEasel) window.fillEasel.open(); });
      } else {
        b.setAttribute("aria-hidden", "true");
      }
      mat.appendChild(hole);
    } else {
      var img = new Image();
      img.alt = "my $FILL is " + item.title + (item.by ? ", by " + item.by : "");
      img.loading = "lazy";
      img.decoding = "async";
      img.width = 512;
      img.height = 512;
      img.onload = function () { img.classList.add("is-loaded"); };
      img.src = item.src;
      if (img.complete) img.classList.add("is-loaded");
      mat.appendChild(img);
      b.setAttribute("aria-label", "my $FILL is " + item.title + ". open it.");
      b.addEventListener("click", function () { openLightbox(item); });
      if (item.pending) {
        var tag = el("span", "frame-tag");
        tag.innerHTML = '<span class="red-dot red-dot--hollow" aria-hidden="true"></span>';
        tag.appendChild(document.createTextNode("pending"));
        b.appendChild(tag);
      }
    }
    item.el = b;
    return b;
  }

  function columns(w) {
    if (w >= 1200) return 6;
    if (w >= 900) return 5;
    if (w >= 600) return 4;
    return 3;
  }

  function layout() {
    var W = hang.clientWidth;
    if (!W) return;
    var cols = columns(W);
    var gap = W < 600 ? 10 : 20;
    var colW = (W - gap * (cols - 1)) / cols;
    var heights = [];
    for (var c = 0; c < cols; c++) heights.push(0);
    // on a thin, padded wall the few real fills hang big and the empty frames step back
    var real = items.filter(function (it) { return !it.empty; }).length;
    var padded = real < items.length;
    items.forEach(function (it) {
      if (!it.el) return;
      var h = it.look.h;
      var lead = !it.empty && padded && real <= 3;
      var span = (it.featured || lead || (it.invite && real === 0)) ? 2 : 1;
      var best = 0, bestTop = Infinity;
      for (var c = 0; c <= cols - span; c++) {
        var top = 0;
        for (var k = 0; k < span; k++) top = Math.max(top, heights[c + k]);
        if (top < bestTop - 0.5) { bestTop = top; best = c; }
      }
      var slot = colW * span + gap * (span - 1);
      var scale = span === 2 ? 0.86 + (h >>> 7) % 12 / 100
        : (padded && !it.empty) ? 0.86 + (h >>> 7) % 14 / 100
        : 0.64 + (h >>> 7) % 37 / 100;
      var w = Math.round(slot * scale);
      var x = best * (colW + gap) + (slot - w) * (((h >>> 11) % 100) / 100);
      var vgap = bestTop === 0 ? ((h >>> 17) % 24) : gap + ((h >>> 17) % 26);
      var y = bestTop + vgap;
      var fw = Math.round(w * it.look.style.fw);
      var s = it.el.style;
      s.left = Math.round(x) + "px";
      s.top = Math.round(y) + "px";
      s.width = w + "px";
      s.setProperty("--fw", fw + "px");
      s.setProperty("--lip", (it.look.style.lip ? Math.max(1, Math.round(it.look.style.lip * w / 240)) : 0) + "px");
      s.setProperty("--mat", Math.round(w * it.look.mat) + "px");
      var bottom = y + w + (it.pending ? 30 : 0);
      for (var k2 = 0; k2 < span; k2++) heights[best + k2] = bottom;
    });
    hang.style.height = Math.ceil(Math.max.apply(null, heights)) + 24 + "px";
  }

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 120);
  });

  function append(list) {
    var frag = document.createDocumentFragment();
    list.forEach(function (it) {
      items.push(it);
      frag.appendChild(buildFrame(it));
    });
    hang.appendChild(frag);
    layout();
  }

  // ---------- count ----------

  function setCount(n) {
    countEl.textContent = Number(n || 0).toLocaleString("en-US");
    nounEl.textContent = n === 1 ? "version" : "versions";
    if (!n) subEl.textContent = apiUp ? "none yet. the first one is yours." : "the wall is quiet right now. yours still counts.";
    else subEl.textContent = "every version counts. there is no official version.";
  }

  // ---------- loading ----------

  function fetchPage(before) {
    if (MOCK) return mockPage(before);
    var url = window.API_BASE + "/api/fills?limit=" + PAGE + (before != null ? "&before=" + encodeURIComponent(before) : "");
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error("status " + r.status);
      return r.json();
    });
  }

  function toItem(f) {
    return {
      id: f.id, title: String(f.title || ""), by: String(f.by || ""), featured: !!f.featured,
      created_at: f.created_at, src: f.src || pngUrl(f.id)
    };
  }

  function emptyHang() {
    var list = [{ id: "empty-invite", empty: true, invite: true }];
    for (var i = 1; i <= 13; i++) list.push({ id: "empty-" + i, empty: true });
    return list;
  }

  // a salon with a handful of pictures looks abandoned. until enough real fills hang,
  // empty frames fill the wall after them (one of them is the invitation); they thin out as fills arrive.
  var PAD_BELOW = 12;
  var HANG_FULL = 14;
  function padding(real) {
    if (MOCK || real >= PAD_BELOW) return [];
    return emptyHang().slice(0, Math.max(4, HANG_FULL - real));
  }

  function first() {
    loading = true;
    var pending = readPending();
    fetchPage(null).then(function (data) {
      apiUp = true;
      var fills = (data && data.fills) || [];
      var ids = {};
      fills.forEach(function (f) { ids[String(f.id)] = true; });
      // anything of ours that is now approved no longer needs the local copy
      var still = pending.filter(function (p) { return !ids[String(p.id)]; });
      if (still.length !== pending.length) writePending(still);
      append(still.map(pendingItem));
      append(fills.map(toItem));
      append(padding(still.length + fills.length));
      next = data.next != null ? data.next : null;
      setCount(data.total != null ? data.total : fills.length);
      collectTitles(fills);
    }).catch(function () {
      apiUp = false;
      append(pending.map(pendingItem));
      append(padding(pending.length));
      next = null;
      setCount(0);
    }).then(function () {
      loading = false;
      syncMore();
    });
  }

  function more() {
    if (loading || next == null) return;
    loading = true;
    fetchPage(next).then(function (data) {
      var have = {};
      items.forEach(function (it) { have[String(it.id)] = true; });
      var fills = ((data && data.fills) || []).filter(function (f) { return !have[String(f.id)]; });
      append(fills.map(toItem));
      next = data.next != null ? data.next : null;
      collectTitles(fills);
    }).catch(function () {
      // leave next as is; the button lets them try again
    }).then(function () {
      loading = false;
      syncMore();
    });
  }

  function syncMore() {
    moreBtn.hidden = next == null;
  }
  moreBtn.addEventListener("click", more);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) more();
    }, { rootMargin: "0px 0px 900px 0px" }).observe(sentinel);
  }

  function pendingItem(p) {
    return { id: p.id, title: p.title, by: p.by || "", src: p.png, pending: true };
  }

  function collectTitles(fills) {
    fills.forEach(function (f) {
      var t = String(f.title || "").trim();
      if (t && t.length <= 40 && approvedTitles.indexOf(t) < 0) approvedTitles.push(t);
    });
    if (approvedTitles.length) titleListeners.forEach(function (fn) { fn(approvedTitles.slice()); });
  }

  // ---------- lightbox ----------

  var lbItem = null;
  function viewable() { return items.filter(function (it) { return !it.empty; }); }

  function openLightbox(item) {
    lbItem = item;
    var art = lb.querySelector("[data-lb-art]");
    art.textContent = "";
    var lk = item.look;
    var f = el("div", "frame frame--" + lk.style.name);
    var lip = el("span", "frame-lip");
    var mat = el("span", "frame-mat");
    var img = new Image();
    img.alt = "my $FILL is " + item.title;
    img.width = 512;
    img.height = 512;
    img.className = "is-loaded";
    img.src = item.src;
    mat.appendChild(img);
    lip.appendChild(mat);
    f.appendChild(lip);
    art.appendChild(f);

    var title = lb.querySelector("[data-lb-title]");
    title.textContent = "";
    title.appendChild(el("i", null, "my $FILL is " + item.title));
    var meta = lb.querySelector("[data-lb-meta]");
    meta.textContent = "by " + (item.by || "anonymous");
    meta.appendChild(document.createElement("br"));
    meta.appendChild(document.createTextNode("no. " + item.id));
    var stateEl = lb.querySelector("[data-lb-state]");
    stateEl.innerHTML = item.pending
      ? '<span class="red-dot red-dot--hollow" aria-hidden="true"></span>pending. a curator will be by.'
      : '<span class="red-dot" aria-hidden="true"></span>hung';

    if (!lb.open) {
      document.documentElement.style.overflow = "hidden";
      lb.showModal();
    }
    var w = f.getBoundingClientRect().width;
    f.style.setProperty("--fw", Math.round(w * lk.style.fw) + "px");
    f.style.setProperty("--lip", (lk.style.lip ? Math.max(1, Math.round(lk.style.lip * w / 240)) : 0) + "px");
    f.style.setProperty("--mat", Math.round(w * lk.mat) + "px");
    var list = viewable();
    var i = list.indexOf(item);
    lb.querySelector("[data-lb-prev]").disabled = i <= 0;
    lb.querySelector("[data-lb-next]").disabled = i < 0 || i >= list.length - 1;
  }
  function step(d) {
    var list = viewable();
    var i = list.indexOf(lbItem) + d;
    if (i >= 0 && i < list.length) openLightbox(list[i]);
    if (d > 0 && i >= list.length - 3) more();
  }
  lb.querySelector("[data-lb-prev]").addEventListener("click", function () { step(-1); });
  lb.querySelector("[data-lb-next]").addEventListener("click", function () { step(1); });
  lb.querySelector("[data-lb-close]").addEventListener("click", function () { lb.close(); });
  lb.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
  });
  lb.addEventListener("click", function (e) {
    if (e.target === lb || e.target.classList.contains("lightbox-shell")) lb.close();
  });
  lb.addEventListener("close", function () {
    document.documentElement.style.overflow = "";
    if (lbItem && lbItem.el) lbItem.el.focus({ preventScroll: true });
  });

  // ---------- public ----------

  function addPending(fill) {
    var list = readPending().filter(function (p) { return String(p.id) !== String(fill.id); });
    list.unshift({ id: fill.id, title: fill.title, by: fill.by || "", png: fill.png, t: fill.t || Date.now() });
    writePending(list);
    var it = pendingItem(fill);
    items.unshift(it);
    hang.insertBefore(buildFrame(it), hang.firstChild);
    it.el.classList.add("is-new");
    // the new fill takes the place of one empty frame (never the invitation)
    for (var i = items.length - 1; i >= 0; i--) {
      if (items[i].empty && !items[i].invite) { items[i].el.remove(); items.splice(i, 1); break; }
    }
    layout();
  }

  function reveal(id) {
    var it = items.find(function (x) { return String(x.id) === String(id); });
    var target = document.getElementById("wall");
    target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (it && it.el) {
      it.el.classList.remove("is-new");
      void it.el.offsetWidth;
      setTimeout(function () { it.el.classList.add("is-new"); }, 500);
    }
  }

  window.fillWall = {
    addPending: addPending,
    reveal: reveal,
    onTitles: function (fn) {
      titleListeners.push(fn);
      if (approvedTitles.length) fn(approvedTitles.slice());
    }
  };

  // ---------- ?mock=1: sample fills drawn in the browser, for previewing only ----------

  var mockAll = null;
  function mockPage(before) {
    if (!mockAll) mockAll = makeMock();
    var start = 0;
    if (before != null) start = mockAll.findIndex(function (f) { return f.id < before; });
    if (start < 0) start = mockAll.length;
    var page = mockAll.slice(start, start + 24);
    var rest = mockAll.slice(start + 24);
    return new Promise(function (res) {
      setTimeout(function () {
        res({ fills: page, next: rest.length ? page[page.length - 1].id : null, total: mockAll.length });
      }, 250);
    });
  }

  function makeMock() {
    var specs = [
      ["a dog", "@lena", "dog"], ["my rent", "", "rent"], ["the banana", "@tapeguy", "banana"],
      ["nothing", "", "blank"], ["everything", "@marta", "stripes"], ["a feeling", "jo", "scribble"],
      ["klein blue", "@yvesfan", "ikb"], ["the sun", "", "sun"], ["home", "@nadia", "house"],
      ["a frog", "@pond", "frog"], ["the sea", "", "sea"], ["monday", "@office", "grey"],
      ["my mom", "sam", "heart"], ["the void", "", "black"], ["a small dot", "@minimal", "dot"],
      ["gm", "@early", "gm"], ["tuesday", "", "smile"], ["a red square", "@kazimir", "redsq"],
      ["the moon", "@nightshift", "moon"], ["a door", "", "door"], ["my cat", "@purr", "cat"],
      ["lunch", "@deli", "pizza"], ["a lot of green", "", "green"], ["the first one", "@og", "dot2"],
      ["a flower", "@may", "flower"], ["static", "", "noise"], ["a window", "@lux", "window"],
      ["my landlord", "", "angry"], ["summer", "@june", "sunset"], ["an apple", "@pomme", "apple"]
    ];
    var out = [];
    var c = document.createElement("canvas");
    c.width = c.height = 512;
    var x = c.getContext("2d");
    specs.forEach(function (s, i) {
      drawMock(x, s[2], i);
      out.push({
        id: 1000 - i, title: s[0], by: s[1], featured: i % 9 === 2,
        created_at: new Date(Date.now() - i * 3600e3).toISOString(),
        src: c.toDataURL("image/png")
      });
    });
    return out;
  }

  function drawMock(x, kind, seed) {
    var r = seed * 9301 + 49297;
    function rnd() { r = (r * 9301 + 49297) % 233280; return r / 233280; }
    function bg(col) { x.fillStyle = col; x.fillRect(0, 0, 512, 512); }
    function circ(cx, cy, rad, col) { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.fill(); }
    function stroke(col, w) { x.strokeStyle = col; x.lineWidth = w; x.lineCap = "round"; x.lineJoin = "round"; }
    function text(t, size, col, y) {
      x.fillStyle = col; x.font = "700 " + size + "px Arial"; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(t, 256, y || 256);
    }
    x.save();
    bg("#ffffff");
    switch (kind) {
      case "dog":
        bg("#8fcbef");
        circ(256, 280, 140, "#a8743f");
        x.fillStyle = "#6b4423"; x.beginPath(); x.ellipse(140, 220, 50, 110, -0.3, 0, 7); x.fill();
        x.beginPath(); x.ellipse(372, 220, 50, 110, 0.3, 0, 7); x.fill();
        circ(205, 250, 16, "#1b1a18"); circ(307, 250, 16, "#1b1a18");
        circ(256, 320, 26, "#1b1a18");
        stroke("#1b1a18", 8); x.beginPath(); x.moveTo(256, 345); x.quadraticCurveTo(256, 380, 220, 375); x.moveTo(256, 345); x.quadraticCurveTo(256, 380, 292, 375); x.stroke();
        break;
      case "rent":
        text("RENT", 150, "#d7322a", 220); text("due friday", 52, "#1b1a18", 360); break;
      case "banana":
        stroke("#f5d02c", 60); x.beginPath(); x.arc(256, 120, 230, 0.55, 2.6); x.stroke();
        x.save(); x.translate(256, 330); x.rotate(-0.35); x.fillStyle = "#9a9894"; x.fillRect(-40, -90, 80, 180); x.restore();
        break;
      case "blank": break;
      case "stripes":
        ["#d7322a", "#f07a22", "#f5d02c", "#2f8f46", "#002fa7", "#7a4bb0", "#f2a0b8", "#1b1a18"].forEach(function (col, i) {
          x.fillStyle = col; x.fillRect(0, i * 64, 512, 64);
        });
        break;
      case "scribble":
        stroke("#d7322a", 6); x.beginPath(); x.moveTo(100, 260);
        for (var i = 0; i < 40; i++) x.lineTo(80 + rnd() * 350, 90 + rnd() * 330);
        x.stroke(); break;
      case "ikb": bg("#002fa7"); break;
      case "sun": bg("#8fcbef"); circ(256, 230, 110, "#f5d02c"); x.fillStyle = "#2f8f46"; x.fillRect(0, 400, 512, 112); break;
      case "house":
        bg("#cfeaf9"); x.fillStyle = "#d7322a"; x.fillRect(130, 250, 252, 200);
        x.fillStyle = "#1b1a18"; x.beginPath(); x.moveTo(100, 260); x.lineTo(256, 120); x.lineTo(412, 260); x.fill();
        x.fillStyle = "#7a4a2a"; x.fillRect(230, 350, 56, 100); x.fillStyle = "#2f8f46"; x.fillRect(0, 450, 512, 62); break;
      case "frog":
        bg("#f2a0b8"); circ(256, 300, 150, "#2f8f46"); circ(180, 170, 50, "#2f8f46"); circ(332, 170, 50, "#2f8f46");
        circ(180, 165, 26, "#fff"); circ(332, 165, 26, "#fff"); circ(185, 170, 12, "#1b1a18"); circ(327, 170, 12, "#1b1a18");
        stroke("#1b1a18", 8); x.beginPath(); x.arc(256, 300, 80, 0.3, 2.84); x.stroke(); break;
      case "sea": bg("#8fcbef"); x.fillStyle = "#1b2b5e"; x.fillRect(0, 280, 512, 232); break;
      case "grey": bg("#8e8a83"); break;
      case "heart":
        bg("#fff"); x.fillStyle = "#d7322a"; x.beginPath(); x.moveTo(256, 430);
        x.bezierCurveTo(40, 290, 90, 80, 256, 180); x.bezierCurveTo(422, 80, 472, 290, 256, 430); x.fill(); break;
      case "black": bg("#1b1a18"); break;
      case "dot": circ(300, 210, 7, "#1b1a18"); break;
      case "dot2": circ(256, 256, 120, "#d7322a"); break;
      case "gm": bg("#f5d02c"); text("gm", 220, "#1b1a18"); break;
      case "smile":
        circ(256, 256, 180, "#f5d02c"); circ(196, 210, 18, "#1b1a18"); circ(316, 210, 18, "#1b1a18");
        stroke("#1b1a18", 12); x.beginPath(); x.moveTo(176, 330); x.lineTo(336, 330); x.stroke(); break;
      case "redsq": bg("#fff"); x.save(); x.translate(256, 256); x.rotate(-0.2); x.fillStyle = "#d7322a"; x.fillRect(-120, -120, 240, 240); x.restore(); break;
      case "moon": bg("#1b2b5e"); circ(280, 220, 110, "#f5f1d8"); circ(320, 190, 100, "#1b2b5e"); break;
      case "door": bg("#f5d02c"); x.fillStyle = "#7a4a2a"; x.fillRect(176, 120, 160, 300); circ(306, 280, 10, "#f5d02c"); break;
      case "cat":
        bg("#9cc83a"); circ(256, 290, 140, "#1b1a18");
        x.fillStyle = "#1b1a18"; x.beginPath(); x.moveTo(140, 220); x.lineTo(160, 90); x.lineTo(230, 170); x.fill();
        x.beginPath(); x.moveTo(372, 220); x.lineTo(352, 90); x.lineTo(282, 170); x.fill();
        circ(206, 270, 18, "#f5d02c"); circ(306, 270, 18, "#f5d02c"); break;
      case "pizza":
        bg("#8fcbef"); x.fillStyle = "#f5d02c"; x.beginPath(); x.moveTo(256, 450); x.lineTo(90, 100); x.lineTo(422, 100); x.fill();
        x.fillStyle = "#c58b3c"; x.fillRect(80, 80, 352, 34);
        circ(220, 180, 24, "#d7322a"); circ(300, 200, 24, "#d7322a"); circ(256, 290, 24, "#d7322a"); break;
      case "green": bg("#2f8f46"); circ(400, 120, 30, "#9cc83a"); break;
      case "flower":
        bg("#fff"); stroke("#2f8f46", 14); x.beginPath(); x.moveTo(256, 260); x.lineTo(256, 480); x.stroke();
        for (var p = 0; p < 6; p++) circ(256 + Math.cos(p) * 80, 200 + Math.sin(p) * 80, 60, "#f2a0b8");
        circ(256, 200, 50, "#f5d02c"); break;
      case "noise":
        for (var n = 0; n < 1600; n++) { x.fillStyle = rnd() > 0.5 ? "#1b1a18" : "#8e8a83"; x.fillRect((rnd() * 64 | 0) * 8, (rnd() * 64 | 0) * 8, 8, 8); }
        break;
      case "window":
        bg("#f5f1d8"); x.fillStyle = "#8fcbef"; x.fillRect(116, 96, 280, 320);
        stroke("#fff", 18); x.strokeRect(116, 96, 280, 320); x.beginPath(); x.moveTo(256, 96); x.lineTo(256, 416); x.moveTo(116, 256); x.lineTo(396, 256); x.stroke(); break;
      case "angry":
        circ(256, 256, 180, "#d7322a"); stroke("#1b1a18", 14); x.beginPath();
        x.moveTo(160, 180); x.lineTo(230, 220); x.moveTo(352, 180); x.lineTo(282, 220);
        x.moveTo(176, 350); x.quadraticCurveTo(256, 290, 336, 350); x.stroke(); break;
      case "sunset":
        bg("#f07a22"); circ(256, 330, 120, "#f5d02c"); x.fillStyle = "#1b2b5e"; x.fillRect(0, 330, 512, 182); break;
      case "apple":
        circ(256, 290, 150, "#d7322a"); stroke("#7a4a2a", 14); x.beginPath(); x.moveTo(256, 150); x.lineTo(270, 90); x.stroke();
        x.fillStyle = "#2f8f46"; x.beginPath(); x.ellipse(310, 110, 40, 18, -0.4, 0, 7); x.fill(); break;
    }
    x.restore();
  }

  if (MOCK) document.querySelector("[data-mock-note]").hidden = false;
  first();
})();
