// the easel. while nobody is painting, its canvas fills line drawings by itself and wipes back to blank.
// click it and the canvas is yours: a 512 x 512 paint program where every mark is a hard pixel,
// so the bucket fills exactly what you'd expect. hang it and it goes to the wall.
(function () {
  "use strict";

  var P = window.FILLPX, UI = window.UI;
  var root = document.querySelector("[data-easel]");
  if (!root) return;
  var hero = root.closest(".hero");
  var $ = function (s) { return hero.querySelector(s); };

  var W = P.W, H = P.H;
  var WHITE = 0xffffffff;
  var DRAFT_KEY = "fill.draft";
  var MAX_UNDO = 40;
  var SIZES = { brush: [2, 5, 11], eraser: [5, 10, 18] };
  var COLORS = ["#000000", "#808080", "#804000", "#ff0000", "#ff8040", "#ffff00",
                "#00ff00", "#008000", "#00ffff", "#0000ff", "#8000ff", "#ff0080"];

  var cv = $("[data-canvas]");
  var ctx = cv.getContext("2d", { willReadFrequently: true });
  var image = ctx.createImageData(W, H);
  var px = new Uint32Array(image.data.buffer);   // what the canvas shows; the user's pixels while editing
  var demoPx = new Uint32Array(W * H);
  var userPx = new Uint32Array(W * H);
  demoPx.fill(WHITE);
  userPx.fill(WHITE);
  px.fill(WHITE);
  ctx.putImageData(image, 0, 0);

  var bucket = $("[data-bucket]");
  var mine = $("[data-mine]");
  var hint = $("[data-hint]");
  var tray = $("[data-tray]");
  var form = $("[data-form]");
  var titleIn = $("[data-title]");
  var byIn = $("[data-by]");
  var say = $("[data-say]");
  var submitBtn = $("[data-submit]");
  var hung = $("[data-hung]");
  var undoBtn = $("[data-undo]");
  var redoBtn = $("[data-redo]");

  var mode = "demo"; // demo | edit | hung
  var queued = false;
  function render() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      if (mode === "edit") ctx.putImageData(image, 0, 0);
    });
  }
  function showDemo() {
    if (mode !== "demo") return;
    px.set(demoPx);
    ctx.putImageData(image, 0, 0);
  }

  // ---------- the "my $FILL is ____" line ----------

  var typeTok = 0;
  function typeMine(text) {
    var tok = ++typeTok;
    var cur = mine.textContent === "____" ? "" : mine.textContent;
    // backspace to the common start, then type the rest
    (function back() {
      if (tok !== typeTok) return;
      if (cur && text.indexOf(cur) !== 0) {
        cur = cur.slice(0, -1);
        mine.textContent = cur || "____";
        setTimeout(back, 28);
        return;
      }
      (function fwd() {
        if (tok !== typeTok) return;
        if (cur.length < text.length) {
          cur = text.slice(0, cur.length + 1);
          mine.textContent = cur;
          setTimeout(fwd, 55 + Math.random() * 45);
        } else if (!text) mine.textContent = "____";
      })();
    })();
  }
  function setMine(text) { typeTok++; mine.textContent = text || "____"; }

  // ---------- demo: only runs while it can be seen and nobody is painting ----------

  var visible = false;
  var wakers = [];
  function awake() { return visible && !document.hidden && mode === "demo"; }
  function wake() {
    if (!awake()) return;
    var w = wakers; wakers = [];
    w.forEach(function (f) { f(); });
  }
  function gate() { return awake() ? Promise.resolve() : new Promise(function (r) { wakers.push(r); }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }).then(gate); }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; wake(); }, { threshold: 0.2 }).observe(root);
  } else visible = true;
  document.addEventListener("visibilitychange", wake);

  // the bucket: three frames (upright, tipping, pouring); each pins the paint's landing spot to the seed
  var FRAMES = { 1: [35, 43], 2: [33, 47], 3: [18, 53] };
  [1, 2, 3].forEach(function (f) { new Image().src = "img/bucket-pour-" + f + ".png"; });
  function bucketTo(x, y, frame, glide) {
    bucket.hidden = false;
    var k = bucket.clientWidth / 64 || 1;
    var hot = FRAMES[frame];
    bucket.src = "img/bucket-pour-" + frame + ".png";
    bucket.classList.toggle("is-gliding", !!glide);
    bucket.style.transform = "translate(" + Math.round(x / W * cv.clientWidth - hot[0] * k) + "px," + Math.round(y / H * cv.clientHeight - hot[1] * k) + "px)";
  }

  // play a fill back in bands so the paint visibly spreads from the seed
  function pour(x, y, color, g) {
    var list = P.spans(demoPx, x, y);
    var c = P.pack(color);
    if (!list.length) return Promise.resolve();
    var area = 0;
    for (var k = 0; k < list.length; k += 3) area += list[k + 2] - list[k + 1] + 1;
    var dur = Math.min(900, 220 + Math.sqrt(area) * 2.6);
    return new Promise(function (res) {
      var t0 = 0, done = 0;
      function frame(t) {
        if (g !== gen) { res(); return; }
        if (!awake()) { gate().then(function () { t0 = 0; requestAnimationFrame(frame); }); return; }
        if (!t0) t0 = t - (done / list.length) * dur;
        var p = Math.min(1, (t - t0) / dur);
        var want = p >= 1 ? list.length : Math.floor((1 - Math.pow(1 - p, 2)) * list.length / 3) * 3;
        P.paintSpans(demoPx, list, done, want, c);
        done = want;
        showDemo();
        if (done < list.length) requestAnimationFrame(frame); else res();
      }
      requestAnimationFrame(frame);
    });
  }

  // wipe back to white, top to bottom
  function wipe(g) {
    return new Promise(function (res) {
      var t0 = 0, row = 0, DUR = 420;
      function frame(t) {
        if (g !== gen) { res(); return; }
        if (!awake()) { gate().then(function () { t0 = 0; requestAnimationFrame(frame); }); return; }
        if (!t0) t0 = t - row / H * DUR;
        var to = Math.min(H, Math.ceil((t - t0) / DUR * H));
        demoPx.fill(WHITE, row * W, to * W);
        row = to;
        showDemo();
        if (row < H) requestAnimationFrame(frame); else res();
      }
      requestAnimationFrame(frame);
    });
  }

  var cache = {};
  function lineArt(d) {
    if (!cache[d.line]) cache[d.line] = P.load("img/fills/" + d.line);
    return cache[d.line];
  }

  // each drawing runs under a generation number; painting or hanging bumps it, which drops the drawing
  // mid-fill so the easel never comes back to a half-filled frame
  var gen = 0;
  var ABORT = {};
  function stopDemo() {
    gen++;
    demoPx.fill(WHITE);
    bucket.hidden = true;
  }
  function step(g, fn) {
    return function (v) {
      if (g !== gen) throw ABORT;
      return fn(v);
    };
  }

  function draw(d, art) {
    var g = gen;
    demoPx.set(art);
    showDemo();
    typeMine(d.caption || "");
    var chain = sleep(300);
    d.seeds.forEach(function (s) {
      var x = s[0] | 0, y = s[1] | 0, color = s[2];
      chain = chain.then(step(g, function () {
        bucketTo(x, y, 1, true);
        return sleep(380);
      })).then(step(g, function () {
        bucketTo(x, y, 2);
        return sleep(90);
      })).then(step(g, function () {
        bucketTo(x, y, 3);
        return pour(x, y, color, g);
      })).then(step(g, function () {
        bucketTo(x, y, 2);
        return sleep(60);
      }));
    });
    return chain.then(step(g, function () {
      bucket.hidden = true;
      return sleep(2200);
    })).then(step(g, function () {
      typeMine("");
      return wipe(g);
    })).then(step(g, function () {
      // blank is the point: hold it for a beat
      return sleep(1700);
    }));
  }

  function play(list) {
    var i = 0;
    (function next() {
      var d = list[i % list.length];
      i++;
      lineArt(d).then(function (art) {
        lineArt(list[i % list.length]);
        return gate().then(function () { return draw(d, art); });
      }).catch(function () {
        // aborted (someone picked up the brush) or a missing drawing: start the next one after a blank beat
        return sleep(1200);
      }).then(next);
    })();
  }
  sleep(900).then(function () { return P.drawings(); }).then(function (list) { if (list.length) play(list); }, function () {});

  // ---------- painting ----------

  var st = { tool: "fill", size: 1, color: "#ff0000", undo: [], redo: [], drawing: false, last: null, unsaved: false, hungFill: null };

  var discCache = {};
  function disc(r) {
    if (discCache[r]) return discCache[r];
    var out = [], rr = r * r + r * 0.6;
    for (var dy = -r; dy <= r; dy++)
      for (var dx = -r; dx <= r; dx++)
        if (dx * dx + dy * dy <= rr) out.push(dx, dy);
    return (discCache[r] = out);
  }
  function stamp(x, y, r, c, square) {
    if (square) {
      var x0 = Math.max(0, x - r), x1 = Math.min(W - 1, x + r);
      var y0 = Math.max(0, y - r), y1 = Math.min(H - 1, y + r);
      for (var yy = y0; yy <= y1; yy++) px.fill(c, yy * W + x0, yy * W + x1 + 1);
      return;
    }
    var o = disc(r);
    for (var i = 0; i < o.length; i += 2) {
      var X = x + o[i], Y = y + o[i + 1];
      if (X >= 0 && Y >= 0 && X < W && Y < H) px[Y * W + X] = c;
    }
  }
  function segment(x0, y0, x1, y1, r, c, square) {
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    for (;;) {
      stamp(x0, y0, r, c, square);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function isBlank() {
    for (var i = 0; i < px.length; i++) if (px[i] !== WHITE) return false;
    return true;
  }
  function png() {
    ctx.putImageData(image, 0, 0);
    return cv.toDataURL("image/png");
  }

  // history
  function snapshot() {
    st.undo.push(px.slice());
    if (st.undo.length > MAX_UNDO) st.undo.shift();
    st.redo.length = 0;
    syncHistory();
  }
  function undo() {
    if (!st.undo.length) return;
    st.redo.push(px.slice());
    px.set(st.undo.pop());
    changed();
  }
  function redo() {
    if (!st.redo.length) return;
    st.undo.push(px.slice());
    px.set(st.redo.pop());
    changed();
  }
  function syncHistory() {
    undoBtn.disabled = !st.undo.length;
    redoBtn.disabled = !st.redo.length;
  }
  function changed() {
    st.unsaved = true;
    render();
    syncHistory();
    saveDraftSoon();
  }

  // drafts: the canvas survives a reload
  var draftTimer = 0;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 500);
  }
  function saveDraft() {
    if (mode !== "edit") return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ png: isBlank() ? "" : png(), title: titleIn.value, by: byIn.value }));
    } catch (e) { /* storage full or blocked: drafts are a nicety */ }
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }
  function loadDraft() {
    var d;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (e) { d = null; }
    if (!d) return;
    titleIn.value = d.title || "";
    byIn.value = d.by || "";
    if (!d.png) return;
    var img = new Image();
    img.onload = function () {
      if (st.unsaved || mode !== "edit") return;
      ctx.drawImage(img, 0, 0, W, H);
      image.data.set(ctx.getImageData(0, 0, W, H).data);
      for (var i = 0; i < px.length; i++) px[i] |= 0xff000000;
      st.unsaved = true;
      render();
    };
    img.src = d.png;
  }

  function pos(e) {
    var r = cv.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left) * W / r.width))),
      y: Math.max(0, Math.min(H - 1, Math.floor((e.clientY - r.top) * H / r.height)))
    };
  }
  function strokeTo(p) {
    var l = st.last;
    if (st.tool === "eraser") segment(l.x, l.y, p.x, p.y, SIZES.eraser[st.size], WHITE, true);
    else segment(l.x, l.y, p.x, p.y, SIZES.brush[st.size], P.pack(st.color), false);
    st.last = p;
    render();
  }

  cv.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (mode !== "edit") { e.preventDefault(); open(); return; }
    e.preventDefault();
    var p = pos(e);
    if (st.tool === "fill") {
      snapshot();
      if (P.flood(px, p.x, p.y, P.pack(st.color))) {
        changed();
        var r = cv.getBoundingClientRect();
        UI.splat(p.x / W * r.width, p.y / H * r.height, st.color, 34, cv.parentNode);
      } else { st.undo.pop(); syncHistory(); }
      return;
    }
    snapshot();
    st.drawing = true;
    st.last = p;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    strokeTo(p);
  });
  cv.addEventListener("pointermove", function (e) {
    if (!st.drawing) return;
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!list || !list.length) list = [e];
    for (var i = 0; i < list.length; i++) strokeTo(pos(list[i]));
  });
  function endStroke() {
    if (!st.drawing) return;
    st.drawing = false;
    changed();
  }
  cv.addEventListener("pointerup", endStroke);
  cv.addEventListener("pointercancel", endStroke);
  cv.addEventListener("contextmenu", function (e) { if (mode === "edit") e.preventDefault(); });

  // tools, sizes, paints
  function setTool(t) {
    st.tool = t;
    tray.querySelectorAll("[data-tool]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tool === t)); });
    cv.dataset.paint = t;
  }
  function setSize(i) {
    st.size = Math.max(0, Math.min(2, i));
    tray.querySelectorAll("[data-size]").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.size === st.size)); });
  }
  function setColor(c) {
    st.color = c;
    dots.querySelectorAll(".dot").forEach(function (d) { d.setAttribute("aria-pressed", String(d.dataset.color === c)); });
    if (st.tool === "eraser") setTool("brush");
  }
  var dots = $("[data-dots]");
  COLORS.forEach(function (c) {
    var b = UI.el("button", "dot");
    b.type = "button";
    b.dataset.color = c;
    b.style.setProperty("--c", c);
    b.setAttribute("aria-label", c);
    b.addEventListener("click", function () { setColor(c); });
    dots.appendChild(b);
  });
  tray.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.size != null) setSize(+b.dataset.size);
    else if (b.hasAttribute("data-undo")) undo();
    else if (b.hasAttribute("data-redo")) redo();
    else if (b.hasAttribute("data-clear")) { if (!isBlank()) { snapshot(); px.fill(WHITE); changed(); } }
    else if (b.hasAttribute("data-done")) close();
    else if (b.hasAttribute("data-hang")) showForm();
  });
  document.addEventListener("keydown", function (e) {
    if (mode !== "edit") return;
    var tag = (e.target.tagName || "").toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    var k = e.key.toLowerCase();
    if (tag !== "input" && mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (tag !== "input" && mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (e.key === "Escape" && !document.querySelector("dialog[open]")) { if (!form.hidden) hideForm(); else close(); }
  });

  // ---------- open / close ----------

  function open() {
    if (mode === "edit") return;
    mode = "edit";
    hero.classList.add("is-editing");
    stopDemo();
    px.set(userPx);
    ctx.putImageData(image, 0, 0);
    if (!st.unsaved) loadDraft();
    hint.hidden = true;
    hung.hidden = true;
    tray.hidden = false;
    setMine(titleIn.value.trim());
    syncHistory();
    // the tray hangs below the easel: make sure it's on screen
    requestAnimationFrame(function () { tray.scrollIntoView({ behavior: UI.reduced() ? "auto" : "smooth", block: "nearest" }); });
  }
  function close() {
    if (mode !== "edit") return;
    saveDraft();
    userPx.set(px);
    hideForm();
    mode = "demo";
    hero.classList.remove("is-editing");
    tray.hidden = true;
    hint.hidden = false;
    setMine("");
    showDemo();
    wake();
  }
  $("[data-open]").addEventListener("click", function () { open(); });

  // while the form is open it owns the sentence and the button: the typed line and the tray's "hang it" step aside
  function showForm() {
    form.hidden = false;
    hero.classList.add("is-hanging");
    say.textContent = "";
    if (window.FILLWALLET) window.FILLWALLET.ready();
    titleIn.focus({ preventScroll: true });
  }
  function hideForm() {
    form.hidden = true;
    hero.classList.remove("is-hanging");
    say.textContent = "";
  }
  $("[data-cancel]").addEventListener("click", hideForm);
  titleIn.addEventListener("input", function () { setMine(titleIn.value.trim()); say.textContent = ""; saveDraftSoon(); });
  byIn.addEventListener("input", saveDraftSoon);

  // ---------- hang it ----------

  function clean(s) { return String(s || "").replace(/[\u0000-\u001f\u007f]/g, "").trim(); }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (submitBtn.disabled) return;
    var title = clean(titleIn.value), by = clean(byIn.value);
    if (!title) { say.textContent = "the sentence needs an ending. my $FILL is ____."; titleIn.focus(); return; }
    var data = png();
    var wallet = window.FILLWALLET;
    submitBtn.disabled = true;
    submitBtn.textContent = wallet && wallet.address() ? "sign it in ur wallet..." : "hanging...";
    say.textContent = "";
    var timer = 0;
    (wallet ? wallet.signIn() : Promise.resolve(null)).then(function (auth) {
      submitBtn.textContent = "hanging...";
      var body = { png: data, title: title, by: by };
      if (auth) { body.wallet = auth.wallet; body.nonce = auth.nonce; body.signature = auth.signature; }
      var ctrl = window.AbortController ? new AbortController() : null;
      timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
      return fetch(window.API_BASE + "/api/fills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (out) {
          if (res.ok && out && out.id != null) return out;
          throw { shown: (out && out.error) ? String(out.error) : "the wall said no (" + res.status + "). try again." };
        });
      }, function () { throw { shown: "couldn't reach the wall. ur drawing is still here. try again in a moment." }; }).then(function (out) {
        onHung({ id: out.id, title: title, by: by || (auth ? wallet.short() : ""), png: data, t: Date.now(), nft: out.nft || null });
      });
    }).catch(function (err) {
      say.textContent = typeof err === "string" ? err : (err && err.shown) || "couldn't reach the wall. ur drawing is still here. try again in a moment.";
    }).then(function () {
      clearTimeout(timer);
      submitBtn.disabled = false;
      submitBtn.textContent = "hang it";
    });
  });

  // the api says plainly whether this one becomes an NFT
  var NO_NFT = {
    no_wallet: "no wallet connected.",
    not_launched: "$FILL isn't launched yet.",
    not_holding: "this wallet holds less than 1,000,000 $FILL.",
    already_has_one: "this wallet already has one. one per wallet."
  };
  function nftWords(nft) {
    if (!nft) return "";
    if (nft.eligible) return "if a curator approves it, it gets minted to ur wallet. fees pay for the minting.";
    return "on the wall. no nft: " + (NO_NFT[nft.reason] || "not this time.");
  }

  function onHung(fill) {
    st.hungFill = fill;
    var r = cv.getBoundingClientRect();
    for (var i = 0; i < 4; i++) {
      (function (i) {
        setTimeout(function () { UI.splat(Math.random() * r.width, Math.random() * r.height, null, 60 + Math.random() * 40, cv.parentNode); }, i * 90);
      })(i);
    }
    slideToWall(fill.png, r);
    if (window.FILLWALL) window.FILLWALL.addPending(fill);

    // the easel is blank again
    st.undo.length = 0;
    st.redo.length = 0;
    st.unsaved = false;
    syncHistory();
    clearDraft();
    titleIn.value = "";
    px.fill(WHITE);
    userPx.fill(WHITE);
    stopDemo();
    ctx.putImageData(image, 0, 0);
    hideForm();
    tray.hidden = true;
    hero.classList.remove("is-editing");
    mode = "hung";
    setMine(fill.title);
    var nftLine = $("[data-hung-nft]");
    nftLine.textContent = nftWords(fill.nft);
    nftLine.hidden = !nftLine.textContent;
    hung.hidden = false;
    $("[data-post]").href = "https://x.com/intent/tweet?text=" + encodeURIComponent("my $FILL is " + fill.title + "\n\nfill.fun");
    var keep = $("[data-keep]");
    keep.href = fill.png;
    keep.download = "my-fill-" + fill.id + ".png";
    // after a beat, the easel goes back to filling itself
    setTimeout(function () {
      if (mode !== "hung") return;
      mode = "demo";
      wake();
    }, 3200);
  }

  // the drawing slides down off the easel, toward the wall
  function slideToWall(src, r) {
    var fly = UI.el("img", "fly");
    fly.src = src;
    fly.alt = "";
    fly.style.left = r.left + "px";
    fly.style.top = r.top + "px";
    fly.style.width = r.width + "px";
    fly.style.height = r.height + "px";
    document.body.appendChild(fly);
    var frames = UI.reduced()
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: "translateY(0) rotate(0deg) scale(1)", opacity: 1 },
          { transform: "translateY(40px) rotate(-3deg) scale(.96)", opacity: 1, offset: 0.25 },
          { transform: "translateY(" + Math.round(innerHeight - r.top + 40) + "px) rotate(5deg) scale(.7)", opacity: 1 }
        ];
    var a = fly.animate(frames, { duration: UI.reduced() ? 300 : 1100, easing: "cubic-bezier(.5,0,.75,0)", fill: "forwards" });
    a.onfinish = function () { fly.remove(); };
  }

  $("[data-again]").addEventListener("click", function () { open(); });
  $("[data-see]").addEventListener("click", function () { hung.hidden = true; hint.hidden = false; });

  setTool("fill");
  setSize(1);
  setColor(st.color);
  syncHistory();

  window.FILLEASEL = {
    // from anywhere on the page: scroll up to the easel and hand over the brush
    open: function () {
      open(false);
      // after the tray is laid out, so the scroll lands on the easel with the tray under it
      requestAnimationFrame(function () {
        hero.scrollIntoView({ behavior: UI.reduced() ? "auto" : "smooth", block: "start" });
      });
    }
  };
})();
