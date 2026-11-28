// the easel: a 512 × 512 paint program. every mark is a hard pixel, like ms paint,
// so the bucket fills exactly what you'd expect.
(function () {
  "use strict";

  var W = 512, H = 512;
  var DRAFT_KEY = "fill.draft";
  var MAX_UNDO = 40;

  // laid out the way paint goes on a palette: light to dark around the rim
  var COLORS = [
    ["#ffffff", "white"], ["#f5d02c", "yellow"], ["#f07a22", "orange"], ["#d7322a", "red"],
    ["#f2a0b8", "pink"], ["#c8902e", "ochre"], ["#002fa7", "klein blue"], ["#1b2b5e", "navy"],
    ["#8fcbef", "sky"], ["#9cc83a", "lime"], ["#2f8f46", "green"], ["#7a4a2a", "brown"],
    ["#8e8a83", "grey"], ["#1b1a18", "black"]
  ];
  // where each blob sits on the palette, in % of the palette box (the last one is "mix")
  var SPOTS = [
    [13, 20], [24, 7], [37, 2], [51, 1], [64, 4], [76, 12], [83, 27], [84, 46],
    [78, 63], [66, 75], [53, 79], [39, 77], [36, 30], [50, 33], [64, 38]
  ];
  var SIZES = { brush: [2, 5, 11], eraser: [4, 9, 18], line: [0, 2, 5], text: [20, 34, 56] };
  var NOTES = {
    fill: "the bucket is selected. it’s the name.",
    brush: "brush. three sizes.",
    pencil: "pencil. one pixel, no mercy.",
    eraser: "eraser. ask rauschenberg.",
    line: "line. drag from one end to the other.",
    text: "text. click where it goes, type, press enter."
  };

  var dlg = document.getElementById("easel");
  if (!dlg) return;
  var $ = function (s) { return dlg.querySelector(s); };
  var cv = $("[data-paper]");
  var ctx = cv.getContext("2d", { willReadFrequently: true });
  var image = ctx.createImageData(W, H);
  var px = new Uint32Array(image.data.buffer);
  var WHITE = 0xffffffff;

  var form = $("[data-easel-form]");
  var stretcher = $("[data-stretcher]");
  var note = $("[data-stage-note]");
  var titleIn = $("[data-title]");
  var byIn = $("[data-by]");
  var status = $("[data-easel-status]");
  var hangBtn = $("[data-hang-btn]");
  var fields = $("[data-fields]");
  var hung = $("[data-hung]");
  var confirmBox = $("[data-confirm]");
  var stampIn = $("[data-text-stamp]");
  var undoBtn = $("[data-undo]");
  var redoBtn = $("[data-redo]");
  var toolsBox = $("[data-tools]");
  var palette = $("[data-palette]");

  var st = {
    tool: "fill",
    size: 1,
    color: "#002fa7",
    colorPacked: 0,
    undo: [],
    redo: [],
    unsaved: false,
    drawing: false,
    last: null,
    lineStart: null,
    lineBase: null,
    stampAt: null,
    hungFill: null,
    renderQueued: false
  };

  // ---------- pixels ----------

  function pack(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  st.colorPacked = pack(st.color);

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

  // scanline flood fill, exact colour match (every pixel here is hard, so exact is right)
  function flood(x, y, c) {
    var target = px[y * W + x];
    if (target === c) return false;
    var stack = [x, y];
    while (stack.length) {
      y = stack.pop();
      x = stack.pop();
      var i = y * W + x;
      while (x > 0 && px[i - 1] === target) { x--; i--; }
      var up = false, down = false;
      while (x < W && px[i] === target) {
        px[i] = c;
        if (y > 0) {
          if (px[i - W] === target) { if (!up) { stack.push(x, y - 1); up = true; } }
          else up = false;
        }
        if (y < H - 1) {
          if (px[i + W] === target) { if (!down) { stack.push(x, y + 1); down = true; } }
          else down = false;
        }
        x++; i++;
      }
    }
    return true;
  }

  function isBlank() {
    for (var i = 0; i < px.length; i++) if (px[i] !== WHITE) return false;
    return true;
  }

  function render() {
    if (st.renderQueued) return;
    st.renderQueued = true;
    requestAnimationFrame(function () {
      st.renderQueued = false;
      ctx.putImageData(image, 0, 0);
    });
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
    render();
    syncHistory();
    saveDraftSoon();
  }

  // ---------- drafts ----------

  var draftTimer = 0;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 500);
  }
  function saveDraft() {
    try {
      ctx.putImageData(image, 0, 0);
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        png: isBlank() ? "" : cv.toDataURL("image/png"),
        title: titleIn.value,
        by: byIn.value
      }));
    } catch (e) { /* storage full or blocked: drafts are a nicety */ }
  }
  function loadDraft() {
    var d;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (e) { d = null; }
    clearPaper();
    if (!d) return;
    titleIn.value = d.title || "";
    byIn.value = d.by || "";
    if (!d.png) return;
    var img = new Image();
    img.onload = function () {
      ctx.drawImage(img, 0, 0, W, H);
      image.data.set(ctx.getImageData(0, 0, W, H).data);
      for (var i = 0; i < px.length; i++) px[i] |= 0xff000000;
      render();
    };
    img.src = d.png;
  }
  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }
  function clearPaper() { px.fill(WHITE); render(); }

  // ---------- input ----------

  function pos(e) {
    var r = cv.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left) * W / r.width))),
      y: Math.max(0, Math.min(H - 1, Math.floor((e.clientY - r.top) * H / r.height)))
    };
  }

  function strokeTo(p) {
    var t = st.tool;
    if (t === "line") {
      px.set(st.lineBase);
      var a = st.lineStart;
      segment(a.x, a.y, p.x, p.y, SIZES.line[st.size], st.colorPacked, false);
    } else {
      var l = st.last;
      if (t === "pencil") segment(l.x, l.y, p.x, p.y, 0, st.colorPacked, false);
      else if (t === "eraser") segment(l.x, l.y, p.x, p.y, SIZES.eraser[st.size], WHITE, true);
      else segment(l.x, l.y, p.x, p.y, SIZES.brush[st.size], st.colorPacked, false);
    }
    st.last = p;
    render();
  }

  cv.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dlg.classList.contains("is-hung")) return;
    e.preventDefault();
    var p = pos(e);
    if (st.tool === "fill") {
      snapshot();
      if (flood(p.x, p.y, st.colorPacked)) changed(); else dropSnapshot();
      return;
    }
    if (st.tool === "text") { openStamp(p); return; }
    snapshot();
    st.drawing = true;
    st.last = p;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (st.tool === "line") { st.lineStart = p; st.lineBase = px.slice(); }
    strokeTo(p);
  });
  cv.addEventListener("pointermove", function (e) {
    if (!st.drawing) return;
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!list || !list.length || st.tool === "line") list = [e];
    for (var i = 0; i < list.length; i++) strokeTo(pos(list[i]));
  });
  function endStroke() {
    if (!st.drawing) return;
    st.drawing = false;
    st.lineBase = null;
    changed();
  }
  cv.addEventListener("pointerup", endStroke);
  cv.addEventListener("pointercancel", endStroke);
  cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  // text stamp: type into a little field on the canvas, enter burns it in as hard pixels
  function openStamp(p) {
    var scale = cv.getBoundingClientRect().width / W;
    var size = SIZES.text[st.size];
    st.stampAt = p;
    stampIn.hidden = false;
    stampIn.value = "";
    stampIn.style.left = (p.x / W * 100) + "%";
    stampIn.style.top = (p.y / H * 100) + "%";
    stampIn.style.fontSize = (size * scale) + "px";
    stampIn.style.color = st.color;
    setTimeout(function () { stampIn.focus(); }, 0);
  }
  function commitStamp() {
    var text = stampIn.value.trim();
    stampIn.hidden = true;
    if (!text || !st.stampAt) return;
    var size = SIZES.text[st.size];
    var off = document.createElement("canvas");
    off.width = W; off.height = H;
    var o = off.getContext("2d", { willReadFrequently: true });
    o.font = "600 " + size + "px 'Schibsted Grotesk', Arial, sans-serif";
    o.textBaseline = "top";
    o.fillStyle = "#000";
    o.fillText(text, st.stampAt.x + 3, st.stampAt.y + 1);
    var a = o.getImageData(0, 0, W, H).data;
    snapshot();
    for (var i = 0, j = 3; i < px.length; i++, j += 4) if (a[j] > 110) px[i] = st.colorPacked;
    changed();
    st.stampAt = null;
  }
  stampIn.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); commitStamp(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stampIn.hidden = true; }
  });
  stampIn.addEventListener("blur", function () { if (!stampIn.hidden) commitStamp(); });

  // ---------- tools, sizes, palette ----------

  function setTool(t) {
    if (!SIZES[t] && t !== "fill" && t !== "pencil") return;
    if (!stampIn.hidden) commitStamp();
    st.tool = t;
    toolsBox.querySelectorAll("[data-tool]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.tool === t));
    });
    cv.dataset.cursor = t;
    note.textContent = NOTES[t];
  }
  function setSize(i) {
    st.size = Math.max(0, Math.min(2, i));
    toolsBox.querySelectorAll("[data-size]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.dataset.size === st.size));
    });
  }
  function setColor(hex) {
    st.color = hex;
    st.colorPacked = pack(hex);
    palette.querySelectorAll(".blob").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.color === hex && !b.classList.contains("blob--mix")));
    });
    var mix = palette.querySelector(".blob--mix");
    var isMix = !COLORS.some(function (c) { return c[0] === hex; });
    mix.setAttribute("aria-pressed", String(isMix));
    if (isMix) mix.style.setProperty("--c", hex);
  }

  COLORS.forEach(function (c, i) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "blob";
    b.dataset.color = c[0];
    b.style.setProperty("--c", c[0]);
    b.style.left = SPOTS[i][0] + "%";
    b.style.top = SPOTS[i][1] + "%";
    b.setAttribute("aria-label", c[1]);
    b.title = c[1];
    b.addEventListener("click", function () { setColor(c[0]); });
    palette.appendChild(b);
  });
  (function () {
    var mix = document.createElement("label");
    mix.className = "blob blob--mix";
    mix.style.setProperty("--c", "#c9b79a");
    mix.style.left = SPOTS[14][0] + "%";
    mix.style.top = SPOTS[14][1] + "%";
    mix.title = "mix your own";
    mix.innerHTML = '<span aria-hidden="true">mix</span><input type="color" value="#c9b79a" aria-label="mix your own colour">';
    var input = mix.querySelector("input");
    input.addEventListener("input", function () { setColor(input.value); });
    input.addEventListener("click", function () { setColor(input.value); });
    palette.appendChild(mix);
  })();

  toolsBox.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.size != null) setSize(+b.dataset.size);
    else if (b.hasAttribute("data-undo")) undo();
    else if (b.hasAttribute("data-redo")) redo();
    else if (b.hasAttribute("data-clear")) {
      if (isBlank()) return;
      snapshot();
      px.fill(WHITE);
      changed();
      note.textContent = "cleared. undo brings it back.";
    }
  });

  // ---------- open / close ----------

  var lastFocus = null;
  function open() {
    if (dlg.open) return;
    lastFocus = document.activeElement;
    if (!dlg.classList.contains("is-hung")) {
      if (!st.unsaved) loadDraft();
      status.textContent = "";
    }
    confirmBox.hidden = true;
    document.documentElement.style.overflow = "hidden";
    dlg.showModal();
    render();
  }
  function close(force) {
    if (!force && st.unsaved && !isBlank() && !dlg.classList.contains("is-hung")) {
      saveDraft();
      confirmBox.hidden = false;
      $("[data-confirm-no]").focus();
      return;
    }
    confirmBox.hidden = true;
    if (dlg.classList.contains("is-hung")) resetAfterHang();
    dlg.close();
  }
  dlg.addEventListener("close", function () {
    document.documentElement.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  });
  dlg.addEventListener("cancel", function (e) {
    e.preventDefault();
    if (!stampIn.hidden) { stampIn.hidden = true; return; }
    if (!confirmBox.hidden) { close(true); return; }
    close(false);
  });
  $("[data-easel-close]").addEventListener("click", function () { close(false); });
  $("[data-confirm-yes]").addEventListener("click", function () { close(true); });
  $("[data-confirm-no]").addEventListener("click", function () { confirmBox.hidden = true; });

  dlg.addEventListener("keydown", function (e) {
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    var k = e.key.toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod || e.altKey || dlg.classList.contains("is-hung")) return;
    var map = { f: "fill", b: "brush", p: "pencil", e: "eraser", l: "line", t: "text" };
    if (map[k]) { e.preventDefault(); setTool(map[k]); }
    else if (k === "[") setSize(st.size - 1);
    else if (k === "]") setSize(st.size + 1);
  });

  titleIn.addEventListener("input", function () { saveDraftSoon(); if (status.textContent) status.textContent = ""; });
  byIn.addEventListener("input", saveDraftSoon);

  // ---------- hang it ----------

  function say(text, quiet) {
    status.textContent = text;
    status.classList.toggle("is-quiet", !!quiet);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (dlg.classList.contains("is-hung") || hangBtn.disabled) return;
    if (!stampIn.hidden) commitStamp();
    var title = titleIn.value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    var by = byIn.value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!title) {
      say("the sentence needs an ending. my $FILL is ____.");
      titleIn.focus();
      return;
    }
    ctx.putImageData(image, 0, 0);
    var png = cv.toDataURL("image/png");
    hangBtn.disabled = true;
    hangBtn.firstChild.nodeValue = "hanging";
    say("carrying it to the wall.", true);

    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    fetch(window.API_BASE + "/api/fills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ png: png, title: title, by: by }),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (res.ok && body && body.id != null) return body;
        var msg = (body && body.error) ? String(body.error) : "the wall said no (" + res.status + "). try again.";
        throw { shown: msg };
      });
    }).then(function (body) {
      onHung({ id: body.id, title: title, by: by, png: png, t: Date.now() });
    }).catch(function (err) {
      if (err && err.shown) say(err.shown);
      else say("couldn’t reach the wall. your drawing is still here. try again in a moment.");
    }).then(function () {
      clearTimeout(timer);
      hangBtn.disabled = false;
      hangBtn.firstChild.nodeValue = "hang it";
    });
  });

  function onHung(fill) {
    st.hungFill = fill;
    st.unsaved = false;
    clearDraft();
    say("");
    dlg.classList.add("is-hung");
    toolsBox.inert = true;
    palette.inert = true;
    stretcher.classList.add("is-framed");
    note.textContent = "my $FILL is " + fill.title;
    fields.hidden = true;
    hung.hidden = false;
    var post = $("[data-post]");
    post.href = "https://x.com/intent/tweet?text=" + encodeURIComponent("my $FILL is " + fill.title + "\n\nfill.fun");
    if (window.fillWall) window.fillWall.addPending(fill);
    $("[data-keep]").focus();
  }

  function resetAfterHang() {
    dlg.classList.remove("is-hung");
    toolsBox.inert = false;
    palette.inert = false;
    stretcher.classList.remove("is-framed");
    fields.hidden = false;
    hung.hidden = true;
    titleIn.value = "";
    st.undo.length = 0;
    st.redo.length = 0;
    st.unsaved = false;
    syncHistory();
    clearPaper();
    setTool(st.tool);
    st.hungFill = null;
  }

  $("[data-keep]").addEventListener("click", function () {
    var f = st.hungFill;
    if (!f) return;
    var a = document.createElement("a");
    a.href = f.png;
    a.download = "my-fill-" + f.id + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  $("[data-see]").addEventListener("click", function () {
    var f = st.hungFill;
    close(true);
    if (window.fillWall && f) window.fillWall.reveal(f.id);
  });
  $("[data-again]").addEventListener("click", function () {
    resetAfterHang();
    titleIn.focus();
  });

  setTool("fill");
  setSize(1);
  setColor(st.color);
  clearPaper();
  syncHistory();

  window.fillEasel = { open: open };
})();
