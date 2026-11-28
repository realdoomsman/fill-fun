// shared pixel helpers: the ms paint palette, hard-pixel flood fill, line-art loading.
(function () {
  "use strict";

  var W = 512, H = 512;

  // the 28 colours of ms paint, top row then bottom row
  var PALETTE = [
    "#000000", "#808080", "#800000", "#808000", "#008000", "#008080", "#000080",
    "#800080", "#808040", "#004040", "#0080ff", "#004080", "#8000ff", "#804000",
    "#ffffff", "#c0c0c0", "#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff",
    "#ff00ff", "#ffff80", "#00ff80", "#80ffff", "#8080ff", "#ff0080", "#ff8040"
  ];

  // canvas ImageData is RGBA bytes; read as little-endian uint32 that's 0xAABBGGRR
  function pack(hex) {
    var n = parseInt(hex.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0;
  }
  function unpack(c) {
    var n = ((c & 255) << 16) | (c & 0xff00) | ((c >>> 16) & 255);
    return "#" + (0x1000000 + n).toString(16).slice(1);
  }

  // scanline flood fill, exact colour match, in place
  function flood(px, x, y, c) {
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
          if (px[i - W] === target) { if (!up) { stack.push(x, y - 1); up = true; } } else up = false;
        }
        if (y < H - 1) {
          if (px[i + W] === target) { if (!down) { stack.push(x, y + 1); down = true; } } else down = false;
        }
        x++; i++;
      }
    }
    return true;
  }

  // the same fill, breadth first, returning the spans [y, x0, x1, ...] in the order the paint reaches them.
  // px is left untouched; play the spans back to watch it spread.
  function spans(px, x, y) {
    var work = px.slice();
    var target = work[y * W + x];
    var MARK = target === 0 ? 1 : 0;
    var out = [];
    var q = [x, y], head = 0;
    while (head < q.length) {
      x = q[head++]; y = q[head++];
      var i = y * W + x;
      if (work[i] !== target) continue;
      var x0 = x, x1 = x;
      while (x0 > 0 && work[i - (x - x0) - 1] === target) x0--;
      while (x1 < W - 1 && work[i + (x1 - x) + 1] === target) x1++;
      var row = y * W;
      work.fill(MARK, row + x0, row + x1 + 1);
      out.push(y, x0, x1);
      for (var d = -1; d <= 1; d += 2) {
        var yy = y + d;
        if (yy < 0 || yy >= H) continue;
        var r = yy * W, open = false;
        for (var xx = x0; xx <= x1; xx++) {
          if (work[r + xx] === target) { if (!open) { q.push(xx, yy); open = true; } } else open = false;
        }
      }
    }
    return out;
  }

  function paintSpans(px, list, from, to, c) {
    for (var k = from; k < to; k += 3) {
      var row = list[k] * W;
      px.fill(c, row + list[k + 1], row + list[k + 2] + 1);
    }
  }

  // decode an image into a 512 x 512 pixel buffer (opaque)
  var scratch = null;
  function load(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () {
        if (!scratch) {
          scratch = document.createElement("canvas");
          scratch.width = W; scratch.height = H;
        }
        var x = scratch.getContext("2d", { willReadFrequently: true });
        x.fillStyle = "#fff";
        x.fillRect(0, 0, W, H);
        x.drawImage(img, 0, 0, W, H);
        var px = new Uint32Array(x.getImageData(0, 0, W, H).data.buffer.slice(0));
        // anything not white is line: keeps the line art hard even if a pixel got softened
        for (var i = 0; i < px.length; i++) {
          var c = px[i];
          var lum = (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255);
          px[i] = lum > 600 ? 0xffffffff : 0xff000000;
        }
        res(px);
      };
      img.onerror = rej;
      img.src = src;
    });
  }

  var setP = null;
  function drawings() {
    if (!setP) {
      setP = fetch("img/fills/fills.json").then(function (r) {
        if (!r.ok) throw new Error("no fills");
        return r.json();
      }).then(function (list) {
        return (Array.isArray(list) ? list : []).filter(function (d) { return d && d.line && d.seeds; });
      });
    }
    return setP;
  }

  window.FILLPX = {
    W: W, H: H, PALETTE: PALETTE, pack: pack, unpack: unpack,
    flood: flood, spans: spans, paintSpans: paintSpans, load: load, drawings: drawings,
    reduced: function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
  };
})();
