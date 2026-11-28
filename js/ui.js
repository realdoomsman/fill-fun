// small shared bits: element helper, paint splats, scroll reveals, the big picture viewer.
(function () {
  "use strict";

  var UI = window.UI = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  UI.el = el;

  // the bright paints, for splats
  UI.PAINTS = ["#ff0000", "#ff8040", "#ffff00", "#00ff00", "#00ffff", "#0080ff", "#8000ff", "#ff0080", "#ff00ff"];

  // a paint splat (img/splats: white blob, black outline). the colour layer is masked to the blob,
  // the art multiplied on top, so white takes the colour and the outline stays black. x, y in parent px.
  UI.splat = function (x, y, color, size, parent) {
    var s = el("span", "splat");
    s.style.setProperty("--c", color || UI.PAINTS[(Math.random() * UI.PAINTS.length) | 0]);
    s.style.left = x + "px";
    s.style.top = y + "px";
    s.style.setProperty("--s", (size || 60) + "px");
    s.style.setProperty("--r", ((Math.random() * 360) | 0) + "deg");
    s.style.setProperty("--img", "url(img/splats/splat-" + (1 + ((Math.random() * 6) | 0)) + ".png)");
    (parent || document.body).appendChild(s);
    setTimeout(function () { s.remove(); }, 1700);
  };

  // anything with .rise fades up the first time it scrolls into view
  UI.reveal = function (nodes, cls) {
    cls = cls || "in";
    if (!("IntersectionObserver" in window)) { nodes.forEach(function (n) { n.classList.add(cls); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add(cls);
        io.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px -12% 0px" });
    nodes.forEach(function (n) { io.observe(n); });
    return io;
  };

  UI.reduced = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };

  // the big view: one picture at a time, with words under it. opts: { list: [{src, alt, pixel, body}], index, more, onClose }
  UI.viewer = function (opts) {
    var d = el("dialog", "view");
    var top = el("div", "view-top");
    var close = el("button", "link view-close", "close");
    close.type = "button";
    top.appendChild(close);
    d.appendChild(top);
    var pic = el("div", "view-pic");
    var img = el("img");
    img.decoding = "async";
    pic.appendChild(img);
    d.appendChild(pic);
    var body = el("div", "view-body");
    d.appendChild(body);
    var nav = el("div", "view-nav");
    var prev = el("button", "link", "← prev");
    var next = el("button", "link", "next →");
    prev.type = next.type = "button";
    var list = opts.list, i = opts.index || 0;
    if (list.length > 1) { nav.appendChild(prev); nav.appendChild(next); d.appendChild(nav); }

    function show() {
      var it = list[i];
      img.src = it.src;
      img.alt = it.alt || "";
      img.className = it.pixel ? "is-pixel" : "";
      body.textContent = "";
      if (it.body) body.appendChild(it.body);
      prev.disabled = i <= 0;
      next.disabled = i >= list.length - 1;
    }
    function step(n) {
      var j = i + n;
      if (j < 0 || j >= list.length) return;
      i = j;
      show();
      if (n > 0 && opts.more && i >= list.length - 3) opts.more();
    }
    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });
    close.addEventListener("click", function () { d.close(); });
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    });
    d.addEventListener("close", function () {
      document.documentElement.classList.remove("is-viewing");
      d.remove();
      if (opts.onClose) opts.onClose();
    });
    show();
    document.body.appendChild(d);
    document.documentElement.classList.add("is-viewing");
    d.showModal();
    close.focus();
    return { refresh: function () { if (list.length > 1 && !nav.parentNode) d.appendChild(nav); next.disabled = i >= list.length - 1; } };
  };
})();
