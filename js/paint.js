// the editor: a 512 x 512 ms paint. every mark is a hard pixel, so the bucket fills exactly what you'd expect.
(function () {
  "use strict";

  var P = window.FILLPX, FILL = window.FILL;
  var root = document.getElementById("paint");
  if (!root) return;

  var W = P.W, H = P.H;
  var DRAFT_KEY = "fill.draft";
  var MAX_UNDO = 40;
  var SIZES = { brush: [2, 5, 11], eraser: [4, 9, 18], line: [0, 2, 5], text: [20, 34, 56] };
  var NOTES = {
    fill: "fill with color. the bucket is the name. right click fills with the background color.",
    picker: "pick color. click the canvas to grab a color.",
    brush: "brush. pick a size below the tools.",
    pencil: "pencil. one pixel, no mercy.",
    eraser: "eraser. ask rauschenberg.",
    line: "line. drag from one end to the other.",
    text: "text. click where it goes, type, press enter."
  };

  var $ = function (s) { return root.querySelector(s); };
  var cv = $("[data-paper]");
  var ctx = cv.getContext("2d", { willReadFrequently: true });
  var image = ctx.createImageData(W, H);
  var px = new Uint32Array(image.data.buffer);
  var WHITE = 0xffffffff;
  var toolbox = $("[data-toolbox]");
  var palette = $("[data-palette]");
  var noteEl = $("[data-note]");
  var xyEl = $("[data-xy]");
  var stampIn = $("[data-text-stamp]");
  var undoBtn = $("[data-undo]");
  var redoBtn = $("[data-redo]");
  var titleEl = $("[data-paint-title]");

  FILL.buildToolbox(toolbox, true);
  FILL.buildPalette(palette, true);

  var st = {
    tool: "fill", prevTool: "fill", size: 1,
    fg: "#ff0000", bg: "#ffffff",
    undo: [], redo: [],
    unsaved: false, drawing: false, color: 0,
    last: null, lineStart: null, lineBase: null, stampAt: null,
    title: "", by: "", saved: null, active: false, queued: false
  };

  // ---------- pixels ----------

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
    if (r === 0) {
      if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = c;
      return;
    }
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
  function render() {
    if (st.queued) return;
    st.queued = true;
    requestAnimationFrame(function () {
      st.queued = false;
      ctx.putImageData(image, 0, 0);
    });
  }
  function pngNow() {
    ctx.putImageData(image, 0, 0);
    return cv.toDataURL("image/png");
  }

  // ---------- history ----------

  function snapshot() {
    st.undo.push(px.slice());
    if (st.undo.length > MAX_UNDO) st.undo.shift();
    st.redo.length = 0;
    syncHistory();
  }
  function dropSnapshot() { st.undo.pop(); syncHistory(); }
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
    if (st.saved) { st.saved = null; titleEl.textContent = "untitled - Paint"; }
    render();
    syncHistory();
    saveDraftSoon();
  }
  function edit(fn) {
    snapshot();
    fn();
    changed();
  }

  // ---------- drafts ----------

  var draftTimer = 0;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 500);
  }
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ png: isBlank() ? "" : pngNow(), title: st.title, by: st.by }));
    } catch (e) { /* storage full or blocked: drafts are a nicety */ }
  }
  function loadDraft() {
    var d;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (e) { d = null; }
    if (!d) return;
    st.title = d.title || "";
    st.by = d.by || "";
    if (!d.png) return;
    var img = new Image();
    img.onload = function () {
      if (st.unsaved) return;
      ctx.drawImage(img, 0, 0, W, H);
      image.data.set(ctx.getImageData(0, 0, W, H).data);
      for (var i = 0; i < px.length; i++) px[i] |= 0xff000000;
      st.unsaved = true;
      render();
      note("ur draft is back. it was waiting.");
    };
    img.src = d.png;
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }

  // ---------- input ----------

  function pos(e) {
    var r = cv.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left) * W / r.width))),
      y: Math.max(0, Math.min(H - 1, Math.floor((e.clientY - r.top) * H / r.height)))
    };
  }
  function strokeTo(p) {
    var t = st.tool, c = st.color;
    if (t === "line") {
      px.set(st.lineBase);
      segment(st.lineStart.x, st.lineStart.y, p.x, p.y, SIZES.line[st.size], c, false);
    } else {
      var l = st.last;
      if (t === "pencil") segment(l.x, l.y, p.x, p.y, 0, c, false);
      else if (t === "eraser") segment(l.x, l.y, p.x, p.y, SIZES.eraser[st.size], P.pack(st.bg), true);
      else segment(l.x, l.y, p.x, p.y, SIZES.brush[st.size], c, false);
    }
    st.last = p;
    render();
  }

  cv.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    var p = pos(e);
    var alt = e.button === 2;
    st.color = P.pack(alt ? st.bg : st.fg);
    if (st.tool === "fill") {
      snapshot();
      if (P.flood(px, p.x, p.y, st.color)) {
        changed();
        var r = cv.getBoundingClientRect();
        FILL.splat(p.x / W * r.width, p.y / H * r.height, alt ? st.bg : st.fg, 40, cv.parentNode);
      } else dropSnapshot();
      return;
    }
    if (st.tool === "picker") {
      var hex = P.unpack(px[p.y * W + p.x]);
      if (alt) st.bg = hex; else st.fg = hex;
      syncColors();
      setTool(st.prevTool);
      return;
    }
    if (st.tool === "text") { openStamp(p, alt); return; }
    snapshot();
    st.drawing = true;
    st.last = p;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (st.tool === "line") { st.lineStart = p; st.lineBase = px.slice(); }
    strokeTo(p);
  });
  cv.addEventListener("pointermove", function (e) {
    var p = pos(e);
    xyEl.textContent = p.x + "," + p.y;
    if (!st.drawing) return;
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!list || !list.length || st.tool === "line") list = [e];
    for (var i = 0; i < list.length; i++) strokeTo(pos(list[i]));
  });
  cv.addEventListener("pointerleave", function () { if (!st.drawing) xyEl.textContent = ""; });
  function endStroke() {
    if (!st.drawing) return;
    st.drawing = false;
    st.lineBase = null;
    changed();
  }
  cv.addEventListener("pointerup", endStroke);
  cv.addEventListener("pointercancel", endStroke);
  cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  // text: type into a little field on the canvas, enter burns it in as hard pixels
  var FONT = "'Comic Sans MS', 'Comic Sans', 'Comic Neue', cursive";
  function openStamp(p, alt) {
    var scale = cv.getBoundingClientRect().width / W;
    st.stampAt = p;
    st.stampColor = alt ? st.bg : st.fg;
    stampIn.hidden = false;
    stampIn.value = "";
    stampIn.style.left = (p.x / W * 100) + "%";
    stampIn.style.top = (p.y / H * 100) + "%";
    stampIn.style.fontSize = (SIZES.text[st.size] * scale) + "px";
    stampIn.style.color = st.stampColor;
    setTimeout(function () { stampIn.focus(); }, 0);
  }
  function commitStamp() {
    var text = stampIn.value.trim();
    stampIn.hidden = true;
    if (!text || !st.stampAt) return;
    var off = document.createElement("canvas");
    off.width = W; off.height = H;
    var o = off.getContext("2d", { willReadFrequently: true });
    o.font = "700 " + SIZES.text[st.size] + "px " + FONT;
    o.textBaseline = "top";
    o.fillText(text, st.stampAt.x + 3, st.stampAt.y + 1);
    var a = o.getImageData(0, 0, W, H).data;
    var c = P.pack(st.stampColor);
    edit(function () {
      for (var i = 0, j = 3; i < px.length; i++, j += 4) if (a[j] > 110) px[i] = c;
    });
    st.stampAt = null;
  }
  stampIn.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); commitStamp(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stampIn.hidden = true; }
  });
  stampIn.addEventListener("blur", function () { if (!stampIn.hidden) commitStamp(); });

  // ---------- tools, sizes, colours ----------

  function note(t) { noteEl.textContent = t; }
  function setTool(t) {
    if (!NOTES[t]) return;
    if (!stampIn.hidden) commitStamp();
    if (t === "picker" && st.tool !== "picker") st.prevTool = st.tool;
    st.tool = t;
    toolbox.querySelectorAll("[data-tool]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.tool === t));
    });
    cv.dataset.cursor = t;
    toolbox.dataset.tool = t;
    note(NOTES[t]);
  }
  function setSize(i) {
    st.size = Math.max(0, Math.min(2, i));
    toolbox.querySelectorAll("[data-size]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.dataset.size === st.size));
    });
  }
  function syncColors() { FILL.setColors(palette, st.fg, st.bg); }

  toolbox.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.size != null) setSize(+b.dataset.size);
  });
  palette.addEventListener("click", function (e) {
    var b = e.target.closest(".swatch");
    if (!b) return;
    st.fg = b.dataset.color;
    syncColors();
  });
  palette.addEventListener("contextmenu", function (e) {
    var b = e.target.closest(".swatch");
    if (!b) return;
    e.preventDefault();
    st.bg = b.dataset.color;
    syncColors();
  });
  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);
  $("[data-save]").addEventListener("click", function () { saveAs(); });

  // ---------- image menu ----------

  function clearImage() {
    if (isBlank()) return;
    edit(function () { px.fill(WHITE); });
    note("cleared. undo brings it back.");
  }
  function invert() { edit(function () { for (var i = 0; i < px.length; i++) px[i] = (~px[i] & 0xffffff) | 0xff000000; }); }
  function flipH() {
    edit(function () { for (var y = 0; y < H; y++) px.subarray(y * W, y * W + W).reverse(); });
  }
  function flipV() {
    edit(function () {
      var tmp = new Uint32Array(W);
      for (var y = 0; y < H / 2; y++) {
        var a = y * W, b = (H - 1 - y) * W;
        tmp.set(px.subarray(a, a + W));
        px.copyWithin(a, b, b + W);
        px.set(tmp, b);
      }
    });
  }
  function download() {
    var a = document.createElement("a");
    a.href = pngNow();
    a.download = (st.saved ? "my-fill-" + st.saved.id : "untitled") + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function newImage() {
    if (st.unsaved && !isBlank()) {
      askSave().then(function (go) { if (go) reset(); });
    } else reset();
  }

  // ---------- menus ----------

  var MENUS = {
    file: [["New", "Ctrl+N", newImage], ["Save As...", "Ctrl+S", function () { saveAs(); }], ["Download .png", "", download], null, ["Exit", "", function () { closePaint(); }]],
    edit: [["Undo", "Ctrl+Z", undo], ["Repeat", "Ctrl+Y", redo], null, ["Clear Image", "", clearImage]],
    image: [["Flip Horizontal", "", flipH], ["Flip Vertical", "", flipV], ["Invert Colors", "Ctrl+I", invert], null, ["Clear Image", "", clearImage]],
    help: [["Help Topics", "F1", help], null, ["About $FILL", "", function () { if (FILL.about) FILL.about(); }]]
  };
  var menuEl = null, menuBtn = null;
  function closeMenu() {
    if (!menuEl) return;
    menuEl.remove();
    menuBtn.classList.remove("is-open");
    menuEl = menuBtn = null;
  }
  function openMenu(btn) {
    var name = btn.dataset.menu;
    closeMenu();
    menuBtn = btn;
    btn.classList.add("is-open");
    menuEl = FILL.el("div", "menu95 window");
    menuEl.setAttribute("role", "menu");
    MENUS[name].forEach(function (m) {
      if (!m) { menuEl.appendChild(FILL.el("hr")); return; }
      var b = FILL.el("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.appendChild(FILL.el("span", null, m[0]));
      b.appendChild(FILL.el("kbd", null, m[1]));
      if (m[2] === undo) b.disabled = !st.undo.length;
      if (m[2] === redo) b.disabled = !st.redo.length;
      b.addEventListener("click", function () { closeMenu(); m[2](); });
      menuEl.appendChild(b);
    });
    btn.parentNode.appendChild(menuEl);
    menuEl.style.left = btn.offsetLeft + "px";
    var first = menuEl.querySelector("button:not(:disabled)");
    if (first) first.focus();
  }
  $("[data-menubar]").addEventListener("click", function (e) {
    var b = e.target.closest("[data-menu]");
    if (!b) return;
    if (menuBtn === b) closeMenu(); else openMenu(b);
  });
  document.addEventListener("pointerdown", function (e) {
    if (menuEl && !e.target.closest(".menu95") && !e.target.closest("[data-menu]")) closeMenu();
    st.active = !!e.target.closest("#paint");
  });

  function help() {
    var b = FILL.el("div", "help-keys");
    [["F", "fill (the bucket)"], ["P", "pencil"], ["B", "brush"], ["E", "eraser"], ["L", "line"], ["T", "text"], ["K", "pick color"],
     ["[ ]", "smaller / bigger"], ["Ctrl+Z / Ctrl+Y", "undo / redo"], ["Ctrl+S", "save to the wall"], ["right click", "uses the background color"]].forEach(function (k) {
      var row = FILL.el("p");
      row.appendChild(FILL.el("kbd", null, k[0]));
      row.appendChild(document.createTextNode(" " + k[1]));
      b.appendChild(row);
    });
    FILL.dialog({ title: "Paint Help", icon: "info", text: "draw something. or don't. then save it to the wall.", body: b, buttons: [{ label: "OK", isDefault: true }] });
  }

  document.addEventListener("keydown", function (e) {
    if (menuEl && e.key === "Escape") { closeMenu(); return; }
    if (!st.active || document.documentElement.classList.contains("has-dialog")) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    var k = e.key.toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod && k === "s") { e.preventDefault(); saveAs(); return; }
    if (mod && k === "i") { e.preventDefault(); invert(); return; }
    if (mod && k === "n") { e.preventDefault(); newImage(); return; }
    if (mod || e.altKey) return;
    var map = { f: "fill", b: "brush", p: "pencil", e: "eraser", l: "line", t: "text", k: "picker" };
    if (map[k]) { e.preventDefault(); setTool(map[k]); }
    else if (k === "[") setSize(st.size - 1);
    else if (k === "]") setSize(st.size + 1);
    else if (e.key === "F1") { e.preventDefault(); help(); }
  });

  // ---------- save as ----------

  function clean(s) { return String(s || "").replace(/[\u0000-\u001f\u007f]/g, "").trim(); }

  function saveAs() {
    if (!stampIn.hidden) commitStamp();
    var png = pngNow();
    var f = FILL.el("form", "saveas");
    f.noValidate = true;
    f.innerHTML =
      '<div class="sa-row"><span class="sa-lab">Save in:</span><span class="fake-select"><img src="img/icons/my-pictures.png" alt="">My Pictures</span></div>' +
      '<div class="sa-mid"><ul class="sa-files" aria-label="already on the wall"></ul><img class="sa-preview" alt="ur drawing" width="512" height="512"></div>' +
      '<div class="sa-row"><label class="sa-lab" for="sa-title">File name:</label><span class="sa-name"><span>my $FILL is</span><input id="sa-title" maxlength="60" autocomplete="off" spellcheck="false" placeholder="____"><span>.bmp</span></span></div>' +
      '<div class="sa-row"><label class="sa-lab" for="sa-by">by:</label><input id="sa-by" maxlength="24" autocomplete="off" spellcheck="false" placeholder="ur name or @handle (optional)"></div>' +
      '<div class="sa-row"><span class="sa-lab">Save as type:</span><span class="fake-select is-off">the wall (*.bmp)</span></div>';
    f.querySelector(".sa-preview").src = png;
    var files = f.querySelector(".sa-files");
    var titles = (FILL.wall && FILL.wall.titles().slice(0, 9)) || [];
    if (!titles.length) titles = ["a frog", "ur rent", "the moon", "gm"];
    titles.forEach(function (t) {
      var li = FILL.el("li");
      var i = FILL.el("img"); i.src = "img/icons/file-bmp.png"; i.alt = "";
      li.appendChild(i);
      li.appendChild(document.createTextNode("my $FILL is " + t + ".bmp"));
      files.appendChild(li);
    });
    var tIn = f.querySelector("#sa-title");
    var bIn = f.querySelector("#sa-by");
    tIn.value = st.title;
    bIn.value = st.by;
    tIn.addEventListener("input", function () { st.title = tIn.value; saveDraftSoon(); });
    bIn.addEventListener("input", function () { st.by = bIn.value; saveDraftSoon(); });

    var busy = false;
    var dlg = FILL.dialog({
      title: "Save As", body: f, cls: "dlg-saveas", focus: tIn,
      buttons: [{ label: "Save", isDefault: true, keepOpen: true, onClick: submit }, { label: "Cancel" }]
    });
    var saveBtn = dlg.el.querySelector(".is-default");
    f.addEventListener("submit", function (e) { e.preventDefault(); submit(); });

    function submit() {
      if (busy) return false;
      var title = clean(tIn.value), by = clean(bIn.value);
      if (!title) {
        FILL.error("the sentence needs an ending.\nmy $FILL is ____.", "Save As").then(function () { tIn.focus(); });
        return false;
      }
      busy = true;
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      dlg.el.classList.add("is-busy");
      post(png, title, by).then(function (id) {
        dlg.close("saved");
        onSaved({ id: id, title: title, by: by, png: png, t: Date.now() });
      }, function (msg) {
        FILL.error(msg, "Save As");
      }).then(function () {
        busy = false;
        saveBtn.disabled = false;
        saveBtn.textContent = "Save";
        dlg.el.classList.remove("is-busy");
      });
      return false;
    }
    return dlg.done;
  }

  function post(png, title, by) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    return fetch(window.API_BASE + "/api/fills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ png: png, title: title, by: by }),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (res.ok && body && body.id != null) return body.id;
        throw { shown: (body && body.error) ? String(body.error) : "the wall said no (" + res.status + "). try again." };
      });
    }).catch(function (err) {
      throw (err && err.shown) || "couldn't reach the wall. ur drawing is still here. try again in a moment.";
    }).then(function (id) { clearTimeout(timer); return id; }, function (m) { clearTimeout(timer); throw m; });
  }

  function onSaved(fill) {
    st.saved = fill;
    st.unsaved = false;
    st.title = "";
    clearDraft();
    titleEl.textContent = "my $FILL is " + fill.title + ".bmp - Paint";
    note("saved. my $FILL is " + fill.title);
    if (FILL.wall) FILL.wall.addPending(fill);
    celebrate(fill);

    var thumb = FILL.el("img", "dlg-thumb");
    thumb.src = fill.png;
    thumb.alt = "my $FILL is " + fill.title;
    var line = FILL.el("p", "dlg-quote", "my $FILL is " + fill.title);
    var b = FILL.el("div");
    b.appendChild(line);
    b.appendChild(thumb);
    FILL.dialog({
      title: "Paint", icon: "info", cls: "dlg-saved",
      text: "hung on the wall. a curator walks by soon.",
      body: b,
      buttons: [
        { label: "post it to x", href: "https://x.com/intent/tweet?text=" + encodeURIComponent("my $FILL is " + fill.title + "\n\nfill.fun") },
        { label: "keep a copy", href: fill.png, download: "my-fill-" + fill.id + ".png", keepOpen: true },
        { label: "fill another", isDefault: true, value: "again" }
      ]
    }).done.then(function (v) { if (v === "again") reset(); });
  }

  // paint confetti over the window, then a copy of the drawing flies off to the fridge
  function celebrate(fill) {
    var r = root.getBoundingClientRect();
    var pal = P.PALETTE;
    for (var i = 0; i < 16; i++) {
      (function (i) {
        setTimeout(function () {
          FILL.splat(r.left + window.scrollX + Math.random() * r.width, r.top + window.scrollY + Math.random() * r.height,
            pal[16 + ((Math.random() * 12) | 0)], 40 + Math.random() * 70);
        }, i * 45);
      })(i);
    }
    // the flight across the page is the one big move reduced motion skips; the fridge pops it in place
    if (P.reduced()) return;
    var c = cv.getBoundingClientRect();
    var fly = FILL.el("div", "fly-pic");
    var img = FILL.el("img");
    img.src = fill.png;
    img.alt = "";
    fly.appendChild(img);
    fly.style.left = c.left + "px";
    fly.style.top = c.top + "px";
    fly.style.width = c.width + "px";
    document.body.appendChild(fly);
    var wall = document.getElementById("wall");
    var wr = wall ? wall.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight * 2 };
    var dx = Math.max(40, wr.left + 80) - c.left;
    var dy = Math.min(wr.top + 160, innerHeight + 300) - c.top;
    var a = fly.animate([
      { transform: "translate(0,0) scale(1) rotate(0deg)" },
      { transform: "translate(" + dx * 0.15 + "px," + (-60) + "px) scale(.55) rotate(-8deg)", offset: 0.3 },
      { transform: "translate(" + dx + "px," + dy + "px) scale(.28) rotate(14deg)" }
    ], { duration: 1100, easing: "steps(14, end)", fill: "forwards" });
    a.onfinish = function () { fly.remove(); };
  }

  // ---------- reset / close ----------

  function reset() {
    st.undo.length = 0;
    st.redo.length = 0;
    st.unsaved = false;
    st.saved = null;
    st.title = "";
    titleEl.textContent = "untitled - Paint";
    px.fill(WHITE);
    render();
    syncHistory();
    clearDraft();
    setTool("fill");
  }

  function askSave() {
    return FILL.dialog({
      title: "Paint", icon: "warn", text: "save changes to untitled?",
      buttons: [{ label: "Yes", value: "yes", isDefault: true }, { label: "No", value: "no" }, { label: "Cancel", value: "cancel" }]
    }).done.then(function (v) {
      if (v === "yes") return saveAs().then(function (r) { return r === "saved"; });
      return v === "no";
    });
  }

  function closePaint() {
    var go = (st.unsaved && !isBlank()) ? askSave() : Promise.resolve(true);
    go.then(function (ok) {
      if (!ok) return;
      if (st.unsaved) reset();
      if (FILL.desk) FILL.desk.closePaint();
    });
  }
  $("[data-paint-close]").addEventListener("click", function (e) { e.stopPropagation(); closePaint(); });

  setTool("fill");
  setSize(1);
  syncColors();
  px.fill(WHITE);
  render();
  syncHistory();
  loadDraft();

  FILL.paint = {
    focus: function () { st.active = true; },
    saveAs: saveAs
  };
})();
