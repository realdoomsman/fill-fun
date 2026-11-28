// the hero: an untitled paint window that bucket-fills line art by itself, forever.
(function () {
  "use strict";

  var P = window.FILLPX, FILL = window.FILL;
  var root = document.getElementById("demo");
  if (!root) return;

  var W = P.W, H = P.H;
  var cv = root.querySelector("[data-demo-canvas]");
  var ctx = cv.getContext("2d");
  var image = ctx.createImageData(W, H);
  var px = new Uint32Array(image.data.buffer);
  var stage = cv.parentNode;
  var bucket = root.querySelector("[data-bucket]");
  var capEl = root.querySelector("[data-caption]");
  var xyEl = root.querySelector("[data-xy]");
  var palette = root.querySelector("[data-palette]");

  FILL.buildToolbox(root.querySelector("[data-toolbox]"), false);
  FILL.buildPalette(palette, false);
  FILL.setColors(palette, "#000000", "#ffffff");
  px.fill(0xffffffff);
  ctx.putImageData(image, 0, 0);

  // ---------- waking: only animate while someone can see it ----------

  var visible = false;
  var wakers = [];
  function awake() { return visible && !document.hidden; }
  function wake() {
    if (!awake()) return;
    var w = wakers; wakers = [];
    w.forEach(function (f) { f(); });
  }
  function gate() {
    return awake() ? Promise.resolve() : new Promise(function (r) { wakers.push(r); });
  }
  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); }).then(gate);
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; wake(); }, { threshold: 0.15 }).observe(root);
  } else visible = true;
  document.addEventListener("visibilitychange", wake);

  // ---------- caption: types itself into the status bar ----------

  var capToken = 0;
  function caption(text) {
    var tok = ++capToken;
    var full = "$FILL is " + text;
    var n = 9;
    capEl.textContent = full.slice(0, n);
    (function tick() {
      if (tok !== capToken) return;
      capEl.textContent = full.slice(0, ++n);
      if (n < full.length) setTimeout(tick, 45 + Math.random() * 40);
    })();
  }

  // ---------- the bucket ----------

  // three frames of the bucket (upright, tipping, pouring); each pins the paint's landing spot
  // to the seed. hotspots in the 64 px art, measured from brand/paint/make.py's output.
  var FRAMES = { 1: [35, 43], 2: [33, 47], 3: [18, 53] };
  [1, 2, 3].forEach(function (f) { new Image().src = "img/bucket-pour-" + f + ".png"; });
  function bucketTo(x, y, frame, glide) {
    bucket.hidden = false;
    var k = bucket.clientWidth / 64 || 1;
    var hot = FRAMES[frame];
    bucket.src = "img/bucket-pour-" + frame + ".png";
    bucket.classList.toggle("is-gliding", !!glide);
    bucket.style.transform = "translate(" + Math.round(x / W * stage.clientWidth - hot[0] * k) + "px," + Math.round(y / H * stage.clientHeight - hot[1] * k) + "px)";
    xyEl.textContent = x + "," + y;
  }

  function puff(x, y, color) {
    var r = stage.getBoundingClientRect();
    FILL.splat(x / W * r.width, y / H * r.height, color, 34 + Math.random() * 20, stage);
  }

  // play the fill back in bands so the paint visibly spreads from the seed
  function pour(x, y, color) {
    var list = P.spans(px, x, y);
    var c = P.pack(color);
    if (!list.length) return Promise.resolve();
    var area = 0;
    for (var k = 0; k < list.length; k += 3) area += list[k + 2] - list[k + 1] + 1;
    var dur = Math.min(1100, 260 + Math.sqrt(area) * 3.2);
    return new Promise(function (res) {
      var t0 = 0, done = 0;
      function frame(t) {
        if (!awake()) { gate().then(function () { t0 = 0; requestAnimationFrame(frame); }); return; }
        if (!t0) t0 = t - (done / list.length) * dur;
        var p = Math.min(1, (t - t0) / dur);
        // ease out: the bucket dumps most of it at once, the edges creep in after
        var want = Math.floor((1 - Math.pow(1 - p, 2)) * list.length / 3) * 3;
        if (p >= 1) want = list.length;
        P.paintSpans(px, list, done, want, c);
        done = want;
        ctx.putImageData(image, 0, 0);
        if (done < list.length) requestAnimationFrame(frame); else res();
      }
      requestAnimationFrame(frame);
    });
  }

  // ---------- the loop ----------

  var cache = {};
  function lineArt(d) {
    if (!cache[d.line]) cache[d.line] = P.load("img/fills/" + d.line);
    return cache[d.line];
  }

  function show(art) {
    px.set(art);
    ctx.putImageData(image, 0, 0);
  }

  function play(list) {
    var i = 0;
    (function nextDrawing() {
      var d = list[i % list.length];
      i++;
      lineArt(d).then(function (art) {
        // preload the next one while this one fills
        lineArt(list[i % list.length]);
        return gate().then(function () { return draw(d, art); });
      }, function () { /* a missing drawing is skipped */ }).then(function () {
        return sleep(1700);
      }).then(nextDrawing);
    })();
  }

  function draw(d, art) {
    show(art);
    caption(d.caption || "____");
    var chain = sleep(350);
    d.seeds.forEach(function (s) {
      var x = s[0] | 0, y = s[1] | 0, color = s[2];
      chain = chain.then(function () {
        FILL.setColors(palette, color);
        bucketTo(x, y, 1, true);
        return sleep(520);
      }).then(function () {
        bucketTo(x, y, 2);
        return sleep(120);
      }).then(function () {
        bucketTo(x, y, 3);
        puff(x, y, color);
        return pour(x, y, color);
      }).then(function () {
        bucketTo(x, y, 2);
        return sleep(90);
      });
    });
    return chain;
  }

  P.drawings().then(function (list) {
    if (list.length) play(list);
  }, function () {
    capEl.textContent = "$FILL is ____";
  });
})();
