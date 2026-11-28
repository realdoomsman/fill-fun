// the desktop: boot, windows, taskbar, start menu, and every little program on it.
(function () {
  "use strict";

  var P = window.FILLPX, FILL = window.FILL;
  var el = FILL.el;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = P.reduced();
  var html = document.documentElement;
  var smooth = reduced ? "auto" : "smooth";

  // ---------- boot ----------

  var booted = new Promise(function (done) {
    var splash = $("[data-boot]");
    if (!splash || !html.classList.contains("boot")) { done(); return; }
    try { sessionStorage.setItem("fill.booted", "1"); } catch (e) {}
    var bar = $("[data-boot-bar]", splash);
    var t0 = performance.now(), DUR = reduced ? 1000 : 1300, over = false;
    function finish() {
      if (over) return;
      over = true;
      splash.classList.add("is-gone");
      html.classList.remove("boot");
      setTimeout(function () { splash.remove(); }, 400);
      done();
    }
    (function tick(t) {
      if (over) return;
      var p = Math.min(1, (t - t0) / DUR);
      bar.style.transform = "scaleX(" + (Math.floor(p * 14) / 14) + ")";
      if (p < 1) requestAnimationFrame(tick); else setTimeout(finish, 150);
    })(t0);
    splash.addEventListener("click", finish);
    document.addEventListener("keydown", finish, { once: true });
  });

  // ---------- config: CA, buy, x ----------

  var CA = String(window.CA || "").trim();
  var caField = $("[data-ca]");
  var caCopy = $("[data-ca-copy]");
  if (CA) {
    caField.textContent = CA;
    caField.classList.add("is-set");
    caCopy.disabled = false;
    $("[data-tray-ca]").textContent = "CA " + CA.slice(0, 4) + "..." + CA.slice(-4);
    caCopy.addEventListener("click", function () {
      var ok = function () { caCopy.textContent = "copied"; setTimeout(function () { caCopy.textContent = "copy"; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(CA).then(ok, function () {});
    });
  }
  [["[data-pump]", "[data-pump-item]", window.PUMP_URL], ["[data-x]", "[data-x-item]", window.X_URL]].forEach(function (l) {
    var url = String(l[2] || "").trim();
    var btn = $(l[0]), item = $(l[1]);
    if (url) {
      btn.href = item.href = url;
      btn.hidden = false;
      btn.target = item.target = "_blank";
      btn.rel = item.rel = "noopener";
    } else {
      item.removeAttribute("href");
      item.setAttribute("aria-disabled", "true");
      item.appendChild(el("small", null, " (soon)"));
    }
  });

  // ---------- clock ----------

  var clock = $("[data-clock]");
  function tick() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    clock.textContent = ((h % 12) || 12) + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "AM" : "PM");
    clock.dateTime = d.toISOString();
    clock.title = d.toDateString();
    setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
  }
  tick();

  // ---------- win95 zoom rectangle ----------

  function zoomRect(a, b) {
    if (reduced || !a || !b) return Promise.resolve();
    var z = el("div", "zoomrect");
    z.style.left = b.left + "px";
    z.style.top = b.top + "px";
    z.style.width = b.width + "px";
    z.style.height = b.height + "px";
    document.body.appendChild(z);
    var sx = Math.max(0.02, a.width / b.width), sy = Math.max(0.02, a.height / b.height);
    var anim = z.animate([
      { transform: "translate(" + (a.left - b.left) + "px," + (a.top - b.top) + "px) scale(" + sx + "," + sy + ")" },
      { transform: "translate(0,0) scale(1,1)" }
    ], { duration: 260, easing: "steps(7, end)", fill: "forwards" });
    return new Promise(function (res) {
      anim.onfinish = function () { z.remove(); res(); };
    });
  }

  // ---------- windows ----------

  var wins = $$("[data-win]");
  var tasksEl = $("[data-tasks]");
  var taskFor = new Map();
  var paintWin = document.getElementById("paint");
  var demoWin = document.getElementById("demo");

  // taskbar buttons; both paint windows share one
  var paintTask = null;
  wins.forEach(function (w) {
    var name = w.dataset.win;
    if ((w === demoWin || w === paintWin) && paintTask) { taskFor.set(w, paintTask); return; }
    var b = el("button", "task");
    b.type = "button";
    var ico = $(".title-bar-text img", w);
    if (ico) { var i = el("img"); i.src = ico.getAttribute("src"); i.alt = ""; b.appendChild(i); }
    b.appendChild(el("span", null, name));
    b.addEventListener("click", function () {
      var target = (w === demoWin || w === paintWin) ? (paintWin.closest("[data-slot=hero]") ? paintWin : demoWin) : w;
      reopen(target);
      target.scrollIntoView({ behavior: smooth, block: "center" });
      activate(target);
    });
    tasksEl.appendChild(b);
    taskFor.set(w, b);
    if (w === demoWin || w === paintWin) paintTask = b;
  });

  var active = null;
  function activate(w) {
    if (active === w) return;
    active = w;
    wins.forEach(function (x) {
      $(".title-bar", x).classList.toggle("inactive", x !== w);
    });
    taskFor.forEach(function (b, x) { b.classList.toggle("is-on", x === w || (b === paintTask && (w === demoWin || w === paintWin))); });
  }
  document.addEventListener("pointerdown", function (e) {
    var w = e.target.closest("[data-win]");
    if (w) activate(w);
  });

  function flash(w) {
    var bar = $(".title-bar", w);
    bar.classList.remove("is-flash");
    void bar.offsetWidth;
    bar.classList.add("is-flash");
  }

  // windows zoom open out of their taskbar button the first time they scroll into view
  var opened = new WeakSet();
  function openWin(w) {
    if (opened.has(w)) return;
    opened.add(w);
    var b = taskFor.get(w);
    var from = b && b.offsetParent ? b.getBoundingClientRect() : null;
    zoomRect(from, w.getBoundingClientRect()).then(function () {
      w.classList.remove("is-shut");
      activate(w);
      flash(w);
    });
  }
  if (!reduced && "IntersectionObserver" in window) {
    var openIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { openIO.unobserve(e.target); booted.then(function () { openWin(e.target); }); }
      });
    }, { threshold: 0.12 });
    wins.forEach(function (w) { w.classList.add("is-shut"); openIO.observe(w); });
  }

  // title bar buttons: minimise rolls it up, maximise widens it, close leaves an icon behind
  function closeWin(w) {
    var ph = w.nextElementSibling && w.nextElementSibling.classList.contains("closed-icon") ? w.nextElementSibling : null;
    if (!ph) {
      ph = el("button", "icon closed-icon");
      ph.type = "button";
      var src = $(".title-bar-text img", w);
      var i = el("img"); i.src = src ? src.getAttribute("src") : "img/icons/file-bmp.png"; i.alt = ""; i.width = i.height = 64;
      ph.appendChild(i);
      ph.appendChild(el("span", null, w.dataset.win));
      ph.setAttribute("aria-label", "reopen " + w.dataset.win);
      ph.addEventListener("click", function () { reopen(w); });
      w.parentNode.insertBefore(ph, w.nextSibling);
    }
    var r = w.getBoundingClientRect();
    w.hidden = true;
    ph.hidden = false;
    zoomRect(r, ph.getBoundingClientRect());
  }
  function reopen(w) {
    if (!w.hidden) return;
    var ph = w.nextElementSibling;
    var from = ph && ph.classList.contains("closed-icon") ? ph.getBoundingClientRect() : null;
    if (ph && from) ph.hidden = true;
    w.hidden = false;
    w.classList.remove("is-shade");
    zoomRect(from, w.getBoundingClientRect()).then(function () { activate(w); flash(w); });
  }

  wins.forEach(function (w) {
    var ctl = $(".title-bar-controls", w);
    ctl.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      var k = b.getAttribute("aria-label");
      if (k === "Minimize") w.classList.toggle("is-shade");
      else if (k === "Maximize") { w.classList.toggle("is-max"); w.style.translate = ""; }
      else if (k === "Close" && w !== paintWin) closeWin(w);
    });
    // drag by the title bar, mouse only, so touch scrolling never gets caught
    var bar = $(".title-bar", w);
    bar.addEventListener("dblclick", function (e) {
      if (e.target.closest(".title-bar-controls")) return;
      w.classList.toggle("is-max");
      w.style.translate = "";
    });
    bar.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest(".title-bar-controls")) return;
      if (matchMedia("(max-width: 760px)").matches || w.classList.contains("is-max")) return;
      e.preventDefault();
      var m = /(-?[\d.]+)px (-?[\d.]+)px/.exec(w.style.translate || "") || [0, 0, 0];
      var ox = +m[1], oy = +m[2], sx = e.clientX, sy = e.clientY;
      bar.setPointerCapture(e.pointerId);
      w.classList.add("is-drag");
      function move(ev) {
        w.style.translate = Math.round(ox + ev.clientX - sx) + "px " + Math.round(oy + ev.clientY - sy) + "px";
      }
      function up() {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", up);
        w.classList.remove("is-drag");
      }
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
      bar.addEventListener("pointercancel", up);
    });
  });

  // the taskbar shows which window you're looking at
  if ("IntersectionObserver" in window) {
    var seen = new Map();
    var taskIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen.set(e.target, e.intersectionRatio); });
      var best = null, r = 0;
      seen.forEach(function (v, w) { if (v > r) { r = v; best = w; } });
      taskFor.forEach(function (b, w) { b.classList.toggle("is-view", w === best || (b === paintTask && (best === demoWin || best === paintWin))); });
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    wins.forEach(function (w) { taskIO.observe(w); });
  }

  // ---------- ur turn: the hero window becomes the editor ----------

  var heroSlot = $("[data-slot=hero]");
  var turnSlot = $("[data-slot=turn]");
  function swap(toHero) {
    var a = toHero ? paintWin : demoWin, b = toHero ? demoWin : paintWin;
    var r = heroSlot.getBoundingClientRect();
    heroSlot.appendChild(a);
    turnSlot.appendChild(b);
    a.hidden = b.hidden = false;
    a.classList.remove("is-shut", "is-shade");
    b.classList.remove("is-shut", "is-shade");
    opened.add(a); opened.add(b);
    [a, b].forEach(function (w) {
      var ph = w.nextElementSibling;
      if (ph && ph.classList.contains("closed-icon")) ph.remove();
    });
    zoomRect({ left: r.left + r.width / 2 - 20, top: r.top + r.height / 2 - 20, width: 40, height: 40 }, a.getBoundingClientRect());
    activate(a);
    flash(a);
  }
  function turn(here) {
    if (here && demoWin.closest("[data-slot=hero]")) swap(true);
    reopen(paintWin);
    paintWin.scrollIntoView({ behavior: smooth, block: "start" });
    activate(paintWin);
    if (FILL.paint) FILL.paint.focus();
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-turn],[data-turn-here]");
    if (!t) return;
    e.preventDefault();
    closeStart();
    turn(t.hasAttribute("data-turn-here"));
  });

  FILL.desk = {
    turn: function () { turn(false); },
    closePaint: function () {
      if (paintWin.closest("[data-slot=hero]")) swap(false);
      else FILL.dialog({ title: "Paint", icon: "warn", text: "u can't close Paint.\nit's ur turn.", buttons: [{ label: "OK", isDefault: true }] });
    }
  };

  // ---------- start menu ----------

  var startBtn = $("[data-start]");
  var startMenu = $("[data-start-menu]");
  function openStart() {
    startMenu.hidden = false;
    startBtn.setAttribute("aria-expanded", "true");
    startBtn.classList.add("is-down");
    var f = $("[role=menuitem]", startMenu);
    if (f) f.focus();
  }
  function closeStart() {
    if (startMenu.hidden) return;
    startMenu.hidden = true;
    startBtn.setAttribute("aria-expanded", "false");
    startBtn.classList.remove("is-down");
  }
  startBtn.addEventListener("click", function () { if (startMenu.hidden) openStart(); else closeStart(); });
  document.addEventListener("pointerdown", function (e) {
    if (!e.target.closest("[data-start-menu]") && !e.target.closest("[data-start]")) closeStart();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeStart(); });
  startMenu.addEventListener("click", function (e) {
    var a = e.target.closest("[role=menuitem]");
    if (!a) return;
    if (a.getAttribute("aria-disabled") === "true") { e.preventDefault(); return; }
    closeStart();
    var href = a.getAttribute("href");
    if (href && href.charAt(0) === "#") {
      e.preventDefault();
      var t = $(href);
      if (t) {
        var w = $("[data-win]", t);
        if (w) reopen(w);
        t.scrollIntoView({ behavior: smooth });
      }
    }
  });

  FILL.about = function () {
    var b = el("div", "about");
    b.innerHTML = '<p class="about-name"><b>$FILL</b> version: untitled</p>' +
      '<p>it\'s whatever u believe it is.</p>' +
      '<p class="about-small">this product is licensed to: whoever believes in it.</p>' +
      '<hr><p class="about-small">$FILL is a memecoin. it has no intrinsic value and no expectation of financial return. it\'s whatever you believe it is.</p>';
    FILL.dialog({ title: "About $FILL", icon: "img/icons/start-logo.png", body: b, text: " ", cls: "dlg-about", buttons: [{ label: "OK", isDefault: true }] });
  };
  $("[data-about]").addEventListener("click", function () { closeStart(); FILL.about(); });

  $("[data-shutdown]").addEventListener("click", function () {
    closeStart();
    var form = el("div", "shut");
    form.innerHTML = '<p>are u sure u want to:</p>' +
      '<div class="field-row"><input type="radio" id="sd1" name="shut" checked><label for="sd1">shut down $FILL?</label></div>' +
      '<div class="field-row"><input type="radio" id="sd2" name="shut"><label for="sd2">restart belief?</label></div>' +
      '<div class="field-row"><input type="radio" id="sd3" name="shut"><label for="sd3">log on as a different believer?</label></div>';
    FILL.dialog({
      title: "Shut Down $FILL", icon: "img/icons/start-logo.png", text: " ", body: form, cls: "dlg-shut",
      buttons: [{ label: "Yes", value: "yes", isDefault: true }, { label: "No" }]
    }).done.then(function (v) {
      if (v !== "yes") return;
      var scr = el("div", "shutdown");
      scr.innerHTML = '<p>$FILL is shutting down...</p>';
      document.body.appendChild(scr);
      setTimeout(function () {
        scr.classList.add("is-safe");
        scr.innerHTML = "<p>it's now safe to turn off ur belief.</p>";
      }, 900);
      setTimeout(function () {
        scr.remove();
        FILL.error("u can't shut down belief.", "Shut Down $FILL");
      }, 2100);
    });
  });

  // ---------- desktop icons + paint splats on the empty desktop ----------

  $$(".icons .icon").forEach(function (a) {
    a.addEventListener("click", function () {
      $$(".icons .icon").forEach(function (x) { x.classList.toggle("is-sel", x === a); });
    });
  });
  document.querySelector(".desktop").addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;
    var t = e.target;
    if (t.closest(".window,a,button,input,label,.icon,.marquee,.hero-copy,.wordmark,dialog")) return;
    // the bright row of the palette: these read on teal
    FILL.splat(e.pageX, e.pageY, P.PALETTE[16 + ((Math.random() * 12) | 0)], 70 + Math.random() * 60);
  });

  // ---------- marquee ----------

  var track = $("[data-marquee]");
  var BASE = ["a dog", "a frog", "ur rent", "the moon", "gm", "a banana", "the mona lisa", "an empty wall", "nothing", "everything", "a feeling", "____"];
  var words = BASE.slice();
  function buildMarquee() {
    track.textContent = "";
    var COLORS = ["#ffff00", "#00ff00", "#00ffff", "#ff00ff", "#ff8040", "#ffffff", "#ff0000", "#80ffff"];
    for (var half = 0; half < 2; half++) {
      var row = el("span", "marquee-row");
      if (half) row.setAttribute("aria-hidden", "true");
      words.forEach(function (w, i) {
        var s = el("span", "mq", "$FILL is " + w);
        s.style.color = COLORS[i % COLORS.length];
        row.appendChild(s);
        row.appendChild(el("span", "mq-dot", "•"));
      });
      track.appendChild(row);
    }
    var wpx = track.firstChild.getBoundingClientRect().width;
    track.style.setProperty("--dur", Math.max(20, wpx / 90) + "s");
  }
  function addWords(list) {
    var seen = {};
    words.forEach(function (w) { seen[w] = 1; });
    var fresh = list.filter(function (w) { return w && !seen[w] && (seen[w] = 1); });
    if (!fresh.length) return;
    words = words.slice(0, -1).concat(fresh.slice(0, 24)).concat(["____"]);
    buildMarquee();
  }
  buildMarquee();
  P.drawings().then(function (list) { addWords(list.map(function (d) { return d.caption; })); }, function () {});
  if (FILL.wall) FILL.wall.onTitles(addWords);

  // ---------- notepad: the manifesto types itself ----------

  (function () {
    var pre = $("[data-type]");
    if (!pre) return;
    var lines = pre.textContent.replace(/\s+$/, "").split("\n");
    var last = lines.pop();
    var started = false, done = false;
    pre.textContent = "";
    var txt = document.createTextNode("");
    var bold = el("b");
    var caret = el("span", "caret");
    caret.setAttribute("aria-hidden", "true");
    pre.appendChild(txt);
    pre.appendChild(bold);
    pre.appendChild(caret);
    pre.setAttribute("aria-label", lines.join(" ") + " " + last);
    var body = lines.join("\n") + "\n";
    var i = 0;
    function finish() {
      done = true;
      txt.nodeValue = body;
      bold.textContent = last;
    }
    function step() {
      if (done) return;
      if (i < body.length) {
        var ch = body.charAt(i++);
        txt.nodeValue += ch;
        setTimeout(step, ch === "\n" ? 260 : ch === "." ? 120 : 14 + Math.random() * 30);
      } else if (bold.textContent.length < last.length) {
        bold.textContent = last.slice(0, bold.textContent.length + 1);
        setTimeout(step, 110);
      } else done = true;
    }
    pre.closest(".window").addEventListener("click", function () { if (started) finish(); });
    new IntersectionObserver(function (es, o) {
      if (!es[0].isIntersecting) return;
      o.disconnect();
      started = true;
      booted.then(function () { setTimeout(step, 500); });
    }, { threshold: 0.35 }).observe(pre);
  })();

  // ---------- the comic: panels pop in one by one, click to zoom ----------

  $$("[data-zoom]").forEach(function (b) {
    var src = b.dataset.zoom;
    if ("IntersectionObserver" in window) {
      b.classList.add("has-panels");
      for (var k = 0; k < 4; k++) {
        var p = el("span", "panel panel--" + k);
        p.style.backgroundImage = "url(" + src + ")";
        b.appendChild(p);
      }
      new IntersectionObserver(function (es, o) {
        if (!es[0].isIntersecting) return;
        o.disconnect();
        booted.then(function () { b.classList.add("is-in"); });
      }, { threshold: 0.3 }).observe(b);
    }
    b.addEventListener("click", function () {
      FILL.viewer({ title: b.dataset.zoomTitle + " - Image Viewer", src: src, alt: $("img", b).alt, cls: "dlg-comic" });
    });
  });

  // ---------- C:\history\of_nothing ----------

  var files = $$("[data-history] button");
  var historyList = files.map(function (b) {
    var d = b.dataset;
    var cap = el("div", "fact");
    var who = el("p", "fact-who");
    who.appendChild(document.createTextNode(d.year + "  ·  " + d.who + ", "));
    who.appendChild(el("i", null, d.work));
    cap.appendChild(who);
    cap.appendChild(el("p", "fact-line", d.line));
    var actions = [];
    if (d.extra === "play") {
      var play = el("button", "btn95", "play it in Media Player");
      play.type = "button";
      play.addEventListener("click", mediaPlayer);
      actions.push(play);
    } else if (d.extra === "burn") {
      var burn = el("button", "btn95", "burn the receipt");
      burn.type = "button";
      burn.addEventListener("click", receipt);
      actions.push(burn);
    }
    return { title: d.name + " - Image Viewer", src: $("img", b).getAttribute("src"), alt: d.who + ", " + d.work, caption: cap, actions: actions };
  });
  files.forEach(function (b, i) {
    b.addEventListener("click", function () {
      FILL.viewer({ list: historyList, index: i, titleIcon: "img/icons/file-bmp.png", cls: "dlg-history" });
    });
  });

  function mediaPlayer() {
    var LEN = 273;
    var box = el("div", "mplayer");
    box.innerHTML =
      '<div class="mp-screen"><p class="mp-now">John Cage - 4\'33" (1952)</p><p class="mp-sub" data-mp-sub>press play. then listen.</p></div>' +
      '<div class="mp-track"><span class="mp-fill" data-mp-fill></span></div>' +
      '<div class="mp-row"><button type="button" class="btn95 mp-btn" data-mp-play aria-label="play"><i class="mp-ico mp-ico--play"></i></button>' +
      '<button type="button" class="btn95 mp-btn" data-mp-stop aria-label="stop"><i class="mp-ico mp-ico--stop"></i></button>' +
      '<span class="mp-time" data-mp-time>00:00 / 04:33</span></div>';
    var sub = $("[data-mp-sub]", box), fill = $("[data-mp-fill]", box), time = $("[data-mp-time]", box);
    var LINES = ["someone coughed. that's part of it.", "a chair creaked. also part of it.", "ur fridge is humming. it's in the piece now.", "the music is whatever the room makes.", "still going. this is the good part.", "no, this is the good part."];
    var t = 0, timer = 0;
    function fmt(s) { s = Math.floor(s); return ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + s % 60).slice(-2); }
    function draw() {
      fill.style.transform = "scaleX(" + (t / LEN) + ")";
      time.textContent = fmt(t) + " / 04:33";
    }
    function play() {
      if (timer) return;
      if (t >= LEN) t = 0;
      sub.textContent = "now playing: nothing.";
      timer = setInterval(function () {
        t++;
        if (t % 20 === 0) sub.textContent = LINES[(t / 20 - 1) % LINES.length];
        if (t >= LEN) { stop(); sub.textContent = "that was it. u heard the whole thing."; }
        draw();
      }, 1000);
    }
    function stop() { clearInterval(timer); timer = 0; }
    $("[data-mp-play]", box).addEventListener("click", play);
    $("[data-mp-stop]", box).addEventListener("click", function () { stop(); t = 0; draw(); sub.textContent = "stopped. it sounded the same."; });
    FILL.dialog({ title: "Media Player - 4'33\"", titleIcon: "img/icons/file-exe.png", body: box, cls: "dlg-mp", onClose: stop });
  }

  function receipt() {
    var box = el("div", "receipt-box");
    box.innerHTML =
      '<div class="receipt-stage" data-receipt><div class="receipt-clip"><div class="receipt"><p class="r-head">RECEIPT</p><p>1 zone of immaterial</p><p>pictorial sensibility</p><p class="r-dots">..............................</p><p>paid: in gold</p><p>sold by: y. klein</p><p class="r-dots">..............................</p><p>keep this receipt</p></div></div><span class="r-fire" aria-hidden="true"></span></div>' +
      '<p class="receipt-msg" data-receipt-msg>the zone is only fully yours once the receipt is gone.</p>';
    var dlg = FILL.dialog({
      title: "receipt.txt", titleIcon: "img/icons/file-txt.png", body: box, cls: "dlg-receipt",
      buttons: [{ label: "burn it", isDefault: true, keepOpen: true, onClick: burn }, { label: "Close" }]
    });
    var btn = $(".is-default", dlg.el);
    function burn() {
      btn.disabled = true;
      var r = $("[data-receipt]", box);
      var msg = $("[data-receipt-msg]", box);
      function end() {
        r.classList.add("is-ash");
        msg.textContent = "the receipt is gone. the zone is still there. only the buyer knows where.";
        btn.textContent = "burned";
      }
      r.style.setProperty("--h", r.offsetHeight + "px");
      r.classList.add("is-burning");
      setTimeout(end, 1900);
    }
  }

  // ---------- recycle bin ----------

  var today = new Date();
  $$("[data-today]").forEach(function (c) {
    c.textContent = (today.getMonth() + 1) + "/" + today.getDate() + "/" + String(today.getFullYear()).slice(2) + " 4:20 PM";
  });
  var emptyBtn = $("[data-empty-bin]");
  emptyBtn.addEventListener("click", function () {
    var rows = $$("[data-bin-rows] tr");
    if (!rows.length) return;
    FILL.dialog({
      title: "Confirm Multiple File Delete", icon: "warn",
      text: "are u sure u want to delete these " + rows.length + " items?\nthis is everyone's perfect coin.",
      buttons: [{ label: "Yes", value: "yes", isDefault: true }, { label: "No" }]
    }).done.then(function (v) {
      if (v === "yes") emptyBin(rows);
    });
  });
  function emptyBin(rows) {
    emptyBtn.disabled = true;
    var status = $("[data-bin-status]");
    var binIco = $(".bin .title-bar-text img");
    var left = rows.length;
    function gone(tr) {
      tr.remove();
      left--;
      status.textContent = left + " object(s)";
      if (left) return;
      $$("[data-bin-icon]").forEach(function (i) { i.src = "img/icons/recycle-empty.png"; });
      $(".bin table").hidden = true;
      $("[data-bin-done]").hidden = false;
    }
    rows.forEach(function (tr, i) {
      setTimeout(function () {
        var cell = tr.firstElementChild;
        var a = cell.getBoundingClientRect(), b = binIco.getBoundingClientRect();
        var ball = el("span", "paperball");
        ball.style.left = a.left + "px";
        ball.style.top = a.top + "px";
        ball.appendChild(cell.querySelector("img").cloneNode());
        document.body.appendChild(ball);
        tr.classList.add("is-crumpled");
        var dx = b.left - a.left, dy = b.top - a.top;
        var anim = ball.animate([
          { transform: "translate(0,0) rotate(0) scale(1)" },
          { transform: "translate(" + dx * 0.4 + "px," + (dy * 0.4 - 70) + "px) rotate(200deg) scale(.6)", offset: 0.45 },
          { transform: "translate(" + dx + "px," + dy + "px) rotate(420deg) scale(.25)" }
        ], { duration: 620, easing: "steps(9, end)", fill: "forwards" });
        anim.onfinish = function () {
          ball.remove();
          binIco.classList.remove("is-gulp");
          void binIco.offsetWidth;
          binIco.classList.add("is-gulp");
        };
        setTimeout(function () { gone(tr); }, 380);
      }, i * 260);
    });
  }

  // ---------- start ----------

  activate(demoWin);
})();
