// win95 dialogs and image viewers, built on <dialog>.
(function () {
  "use strict";

  var FILL = window.FILL = window.FILL || {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  FILL.el = el;

  var open = 0;
  function lock(on) {
    open += on ? 1 : -1;
    document.documentElement.classList.toggle("has-dialog", open > 0);
  }

  // opts: { title, icon ("error" | "info" | "warn" | "question" | image url), text, body (node),
  //         buttons: [{ label, value, href, download, isDefault }], cls, wide }
  // returns { el, body, close(value), done: Promise<value> }
  function dialog(opts) {
    var d = el("dialog", "window dlg" + (opts.cls ? " " + opts.cls : ""));
    d.setAttribute("aria-label", opts.title || "dialog");
    var bar = el("div", "title-bar");
    var t = el("div", "title-bar-text");
    if (opts.titleIcon) {
      var ti = el("img", "tb-ico");
      ti.src = opts.titleIcon; ti.alt = "";
      t.appendChild(ti);
    }
    t.appendChild(document.createTextNode(opts.title || ""));
    var ctl = el("div", "title-bar-controls");
    var x = el("button");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    ctl.appendChild(x);
    bar.appendChild(t);
    bar.appendChild(ctl);
    d.appendChild(bar);

    var body = el("div", "window-body dlg-body");
    if (opts.icon || opts.text) {
      var row = el("div", "dlg-msg");
      if (opts.icon) {
        var ic;
        if (/\.(png|gif|svg)$/.test(opts.icon)) { ic = el("img", "dlg-ico"); ic.src = opts.icon; ic.alt = ""; }
        else { ic = el("span", "sys-ico sys-ico--" + opts.icon); ic.setAttribute("aria-hidden", "true"); }
        row.appendChild(ic);
      }
      var txt = el("div", "dlg-text");
      if (opts.text) String(opts.text).split("\n").forEach(function (line) { txt.appendChild(el("p", null, line)); });
      if (opts.body) txt.appendChild(opts.body);
      row.appendChild(txt);
      body.appendChild(row);
    } else if (opts.body) {
      body.appendChild(opts.body);
    }

    var resolve;
    var done = new Promise(function (r) { resolve = r; });
    var result = null;

    if (opts.buttons && opts.buttons.length) {
      var btns = el("div", "dlg-btns");
      opts.buttons.forEach(function (b) {
        var n;
        if (b.href) {
          n = el("a", "btn95", b.label);
          n.href = b.href;
          if (b.download) n.download = b.download;
          else { n.target = "_blank"; n.rel = "noopener"; }
        } else {
          n = el("button", "btn95", b.label);
          n.type = "button";
        }
        if (b.isDefault) n.classList.add("is-default");
        n.addEventListener("click", function (e) {
          if (b.onClick && b.onClick(e) === false) return;
          if (b.keepOpen) return;
          close(b.value != null ? b.value : b.label);
        });
        btns.appendChild(n);
      });
      body.appendChild(btns);
    }
    d.appendChild(body);

    function close(v) {
      if (!d.open) return;
      result = v;
      d.close();
    }
    x.addEventListener("click", function () { close(null); });
    d.addEventListener("close", function () {
      lock(false);
      d.remove();
      resolve(result);
      if (opts.onClose) opts.onClose(result);
    });
    // a click on the backdrop of a viewer closes it; message boxes stay put, like windows
    if (opts.backdropClose) {
      d.addEventListener("click", function (e) { if (e.target === d) close(null); });
    }

    document.body.appendChild(d);
    lock(true);
    d.showModal();
    var def = d.querySelector(".is-default") || d.querySelector(".dlg-btns .btn95");
    if (opts.focus) opts.focus.focus();
    else if (def) def.focus();
    return { el: d, body: body, close: close, done: done };
  }
  FILL.dialog = dialog;

  FILL.error = function (text, title) {
    return dialog({ title: title || "$FILL", icon: "error", text: text, buttons: [{ label: "OK", isDefault: true }] }).done;
  };
  FILL.info = function (text, title) {
    return dialog({ title: title || "$FILL", icon: "info", text: text, buttons: [{ label: "OK", isDefault: true }] }).done;
  };

  // a big picture in an image viewer window. opts: { title, src, alt, caption (node), actions, list, index, more }
  FILL.viewer = function (opts) {
    var wrap = el("div", "view");
    var pic = el("div", "view-pic");
    var img = el("img");
    img.decoding = "async";
    pic.appendChild(img);
    wrap.appendChild(pic);
    var cap = el("div", "view-cap");
    wrap.appendChild(cap);
    var nav = el("div", "dlg-btns view-nav");
    var prev = el("button", "btn95", "< prev");
    var next = el("button", "btn95", "next >");
    prev.type = next.type = "button";
    var actions = el("span", "view-actions");
    var hasList = opts.list && opts.list.length > 1;
    if (hasList) nav.appendChild(prev);
    nav.appendChild(actions);
    if (hasList) nav.appendChild(next);
    wrap.appendChild(nav);

    var dlg = dialog({ title: "", body: wrap, cls: "dlg-view" + (opts.cls ? " " + opts.cls : ""), titleIcon: opts.titleIcon || "img/icons/file-bmp.png", backdropClose: true, onClose: opts.onClose });
    var titleNode = dlg.el.querySelector(".title-bar-text").lastChild;
    var i = opts.index || 0;

    function show(item) {
      titleNode.nodeValue = item.title;
      dlg.el.setAttribute("aria-label", item.title);
      img.src = item.src;
      img.alt = item.alt || "";
      img.className = item.pixel ? "is-pixel" : "";
      cap.textContent = "";
      if (item.caption) cap.appendChild(item.caption);
      actions.textContent = "";
      (item.actions || []).forEach(function (a) { actions.appendChild(a); });
      if (hasList) {
        prev.disabled = i <= 0;
        next.disabled = i >= opts.list.length - 1;
      }
    }
    function step(d) {
      var n = i + d;
      if (n < 0 || n >= opts.list.length) return;
      i = n;
      show(opts.list[i]);
      if (d > 0 && opts.more && i >= opts.list.length - 3) opts.more();
    }
    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });
    dlg.el.addEventListener("keydown", function (e) {
      if (!hasList) return;
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    });
    show(hasList ? opts.list[i] : opts);
    return dlg;
  };

  // ms paint's toolbox and colour box, shared by the demo window and the real editor
  FILL.TOOLS = [
    ["select", "free-form select (there's nothing to select)"], ["eraser", "eraser"],
    ["fill", "fill with color"], ["picker", "pick color"],
    ["pencil", "pencil"], ["brush", "brush"],
    ["line", "line"], ["text", "text"]
  ];
  FILL.buildToolbox = function (box, live) {
    var grid = el("div", "tools");
    FILL.TOOLS.forEach(function (t) {
      var b = el("button", "tool");
      b.type = "button";
      b.dataset.tool = t[0];
      b.title = t[1];
      b.setAttribute("aria-label", t[1]);
      b.setAttribute("aria-pressed", String(t[0] === "fill"));
      if (t[0] === "select" || !live) b.disabled = true;
      if (!live) b.tabIndex = -1;
      var i = el("img");
      i.src = "img/icons/tool-" + t[0] + ".png";
      i.alt = "";
      i.width = i.height = 16;
      b.appendChild(i);
      grid.appendChild(b);
    });
    box.appendChild(grid);
    var opts = el("div", "tool-opts");
    for (var s = 0; s < 3; s++) {
      var o = el("button", "tool-size");
      o.type = "button";
      o.dataset.size = s;
      o.setAttribute("aria-label", ["small", "medium", "big"][s]);
      o.setAttribute("aria-pressed", String(s === 1));
      if (!live) { o.disabled = true; o.tabIndex = -1; }
      o.appendChild(el("i"));
      opts.appendChild(o);
    }
    box.appendChild(opts);
  };
  FILL.buildPalette = function (box, live) {
    var cur = el("div", "pal-cur");
    cur.appendChild(el("span", "pal-bg"));
    cur.appendChild(el("span", "pal-fg"));
    cur.title = "left click a color for the paint, right click for the background";
    box.appendChild(cur);
    var sw = el("div", "pal-swatches");
    window.FILLPX.PALETTE.forEach(function (c) {
      var b = el(live ? "button" : "span", "swatch");
      if (live) { b.type = "button"; b.setAttribute("aria-label", c); }
      b.dataset.color = c;
      b.style.setProperty("--c", c);
      sw.appendChild(b);
    });
    box.appendChild(sw);
  };
  FILL.setColors = function (box, fg, bg) {
    box.querySelector(".pal-fg").style.background = fg;
    if (bg) box.querySelector(".pal-bg").style.background = bg;
    box.querySelectorAll(".swatch").forEach(function (s) { s.classList.toggle("is-on", s.dataset.color === String(fg).toLowerCase()); });
  };

  // a paint splat: a chunky blob of one colour that pops and fades. x, y in page px.
  FILL.splat = function (x, y, color, size, parent) {
    var s = el("span", "splat");
    s.style.setProperty("--c", color);
    s.style.left = x + "px";
    s.style.top = y + "px";
    s.style.setProperty("--s", (size || 60) + "px");
    s.style.setProperty("--r", (Math.random() * 360 | 0) + "deg");
    s.style.setProperty("--img", "url(img/splats/splat-" + (1 + (Math.random() * 6 | 0)) + ".png)");
    (parent || document.body).appendChild(s);
    setTimeout(function () { s.remove(); }, 1600);
  };
})();
