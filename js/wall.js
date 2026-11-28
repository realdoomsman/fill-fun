// the wall: everyone's $FILL, canvases leaning in a row like a gallery before the hang.
(function () {
  "use strict";

  var P = window.FILLPX, UI = window.UI;
  var PENDING_KEY = "fill.pending";
  var PAGE = 60;
  var mockParam = /[?&]mock=(\d+)/.exec(location.search);
  var MOCK = mockParam ? (+mockParam[1] === 1 ? 30 : Math.min(60, +mockParam[1])) : 0;

  var grid = document.querySelector("[data-grid]");
  if (!grid) return;
  var countEl = document.querySelector("[data-count]");
  var nounEl = document.querySelector("[data-count-noun]");
  var subEl = document.querySelector("[data-wall-sub]");
  var moreBtn = document.querySelector("[data-more]");
  var sentinel = document.querySelector("[data-sentinel]");
  var el = UI.el;

  var items = [];      // { id, title, by, featured, src, pending, empty, el }
  var next = null;
  var loading = false;
  var apiUp = false;
  var titleListeners = [];
  var approvedTitles = [];
  var viewList = null;
  var viewer = null;

  function hash(s) {
    s = String(s);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return h >>> 0;
  }
  function pngUrl(id) { return window.API_BASE + "/api/fills/" + encodeURIComponent(id) + ".png"; }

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

  // ---------- canvases ----------

  var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    var k = 0;
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.style.setProperty("--d", (k++ * 60) + "ms");
      e.target.classList.add("in");
      io.unobserve(e.target);
    });
  }, { rootMargin: "0px 0px -8% 0px" }) : null;

  function build(item) {
    var h = hash(item.id);
    var li = el("li", "piece");
    li.style.setProperty("--tilt", ((((h >>> 4) % 31) - 15) / 10) + "deg");
    if (item.featured) li.classList.add("piece--big");
    var b = el("button", "piece-btn");
    b.type = "button";
    var cvs = el("span", "piece-canvas");
    b.appendChild(cvs);
    var cap = el("span", "piece-cap");
    b.appendChild(cap);

    if (item.invite) {
      li.classList.add("piece--empty", "piece--big", "piece--invite");
      li.style.setProperty("--tilt", "-.6deg");
      cvs.appendChild(el("span", "invite-big", "the first one is urs."));
      cvs.appendChild(el("span", "invite-small", "click to fill it"));
      b.setAttribute("aria-label", "the first one is urs. click to fill it. takes u to the easel.");
      b.addEventListener("click", function () { if (window.FILLEASEL) window.FILLEASEL.open(); });
    } else if (item.empty) {
      li.classList.add("piece--empty");
      cap.textContent = "this one's empty. fill it.";
      b.setAttribute("aria-label", "this one's empty. fill it. takes u to the easel.");
      b.addEventListener("click", function () { if (window.FILLEASEL) window.FILLEASEL.open(); });
    } else {
      var img = new Image();
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.width = img.height = 512;
      img.src = item.src;
      cvs.appendChild(img);
      cap.appendChild(document.createTextNode("my $FILL is "));
      cap.appendChild(el("b", null, item.title));
      if (item.by) b.appendChild(el("span", "piece-by", "by " + item.by));
      if (item.pending) {
        li.classList.add("piece--pending");
        b.appendChild(el("span", "piece-tag", "pending. only u can see it for now."));
      }
      b.setAttribute("aria-label", "my $FILL is " + item.title + (item.by ? ", by " + item.by : "") + ". open it.");
      b.addEventListener("click", function () { openViewer(item); });
    }
    li.appendChild(b);
    // once minting is on, approved fills carry nft: { asset, url }; a link can't live inside the button
    if (item.nft) {
      var a = el("a", "piece-nft", "nft");
      a.href = item.nft;
      a.target = "_blank";
      a.rel = "noopener";
      li.appendChild(a);
    }
    item.el = li;
    if (io) io.observe(li); else li.classList.add("in");
    return li;
  }

  function append(list) {
    var frag = document.createDocumentFragment();
    list.forEach(function (it) {
      items.push(it);
      frag.appendChild(build(it));
      if (viewList && !it.empty) { viewList.push(view(it)); if (viewer) viewer.refresh(); }
    });
    grid.appendChild(frag);
  }

  // ---------- count ----------

  // everyone approved, plus the visitor's own pending ones (they hang on this wall too)
  var approvedTotal = 0;
  function setCount(n) {
    if (n != null) approvedTotal = n;
    var mine = items.filter(function (it) { return it.pending; }).length;
    var total = approvedTotal + mine;
    countEl.textContent = Number(total).toLocaleString("en-US");
    nounEl.textContent = total === 1 ? "version" : "versions";
    if (mine && !approvedTotal) subEl.textContent = "urs is up first. a curator walks by soon.";
    else if (!total) subEl.textContent = apiUp ? "nothing on the wall yet. the first one is urs." : "the wall is quiet right now. urs still counts.";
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
      id: f.id, title: String(f.title || ""), by: String(f.by || f.wallet_short || ""), featured: !!f.featured, src: f.src || pngUrl(f.id),
      nft: f.nft && /^https:\/\//.test(String(f.nft.url || "")) ? String(f.nft.url) : ""
    };
  }
  function pendingItem(p) {
    return { id: p.id, title: p.title, by: p.by || "", src: p.png, pending: true };
  }

  // an empty wall gets one big invitation and a few blanks around it; a thin wall is padded to 8 canvases.
  // blank ones thin out as fills arrive.
  var PAD_TO = 8;
  function padding(real) {
    var list = [];
    if (real === 0) {
      list.push({ id: "invite", empty: true, invite: true });
      for (var j = 0; j < 6; j++) list.push({ id: "empty-" + j, empty: true });
      return list;
    }
    for (var i = 0, n = Math.max(0, PAD_TO - real); i < n; i++) list.push({ id: "empty-" + i, empty: true });
    return list;
  }
  // drop every blank canvas and lay out fresh ones for the current number of real fills
  function repad() {
    items.filter(function (it) { return it.empty; }).forEach(function (it) { it.el.remove(); });
    items = items.filter(function (it) { return !it.empty; });
    append(padding(items.length));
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
      repad();
      next = data.next != null ? data.next : null;
      setCount(data.total != null ? data.total : fills.length);
      collectTitles(fills);
    }).catch(function () {
      apiUp = false;
      append(pending.map(pendingItem));
      repad();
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
      repad();
      next = data.next != null ? data.next : null;
      collectTitles(fills);
    }).catch(function () {
      // leave next as is; the button lets them try again
    }).then(function () {
      loading = false;
      syncMore();
    });
  }
  function syncMore() { moreBtn.hidden = next == null; }
  moreBtn.addEventListener("click", more);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) more();
    }, { rootMargin: "0px 0px 700px 0px" }).observe(sentinel);
  }

  function collectTitles(fills) {
    fills.forEach(function (f) {
      var t = String(f.title || "").trim();
      if (t && t.length <= 40 && approvedTitles.indexOf(t) < 0) approvedTitles.push(t);
    });
    if (approvedTitles.length) titleListeners.forEach(function (fn) { fn(approvedTitles.slice()); });
  }

  // ---------- the big view ----------

  function view(item) {
    var body = el("div");
    body.appendChild(el("p", "view-title", "my $FILL is " + item.title));
    body.appendChild(el("p", "view-by", "by " + (item.by || "anonymous")));
    if (item.pending) body.appendChild(el("p", "view-note", "pending. a curator walks by soon. only u can see it for now."));
    return { src: item.src, alt: "my $FILL is " + item.title, body: body, pixel: true };
  }
  function openViewer(item) {
    var real = items.filter(function (it) { return !it.empty; });
    viewList = real.map(view);
    viewer = UI.viewer({
      list: viewList, index: Math.max(0, real.indexOf(item)), more: more,
      onClose: function () {
        viewList = viewer = null;
        if (item.el) item.el.querySelector("button").focus({ preventScroll: true });
      }
    });
  }

  // ---------- public ----------

  function addPending(fill) {
    var list = readPending().filter(function (p) { return String(p.id) !== String(fill.id); });
    list.unshift({ id: fill.id, title: fill.title, by: fill.by || "", png: fill.png, t: fill.t || Date.now() });
    writePending(list);
    var it = pendingItem(fill);
    items.unshift(it);
    var node = build(it);
    node.classList.add("piece--new");
    grid.insertBefore(node, grid.firstChild);
    // the blank canvases re-lay around it (the big invitation goes once there's a real one)
    repad();
    setCount();
  }

  window.FILLWALL = {
    addPending: addPending,
    onTitles: function (fn) {
      titleListeners.push(fn);
      if (approvedTitles.length) fn(approvedTitles.slice());
    }
  };

  // ---------- ?mock=1 (or ?mock=N for N fills): sample fills painted from the line art, for previewing ----------

  var mockAll = null;
  function mockPage(before) {
    if (!mockAll) mockAll = makeMock();
    return mockAll.then(function (all) {
      var start = 0;
      if (before != null) start = all.findIndex(function (f) { return f.id < before; });
      if (start < 0) start = all.length;
      var page = all.slice(start, start + 24);
      var rest = all.slice(start + 24);
      return new Promise(function (res) {
        setTimeout(function () {
          res({ fills: page, next: rest.length ? page[page.length - 1].id : null, total: all.length });
        }, 250);
      });
    });
  }

  function makeMock() {
    var specs = [
      ["a frog", "@pond"], ["my rent", ""], ["the banana", "@tapeguy"], ["the moon", "@nightshift"],
      ["gm", "@early"], ["a dog", "@lena"], ["my cat", "@purr"], ["lunch", "@deli"], ["a feeling", "jo"],
      ["the sea", ""], ["monday", "@office"], ["my mom", "sam"], ["the void", ""], ["green candles", "@chart"],
      ["tuesday", ""], ["a rocket", "@nasa_intern"], ["nothing", ""], ["everything", "@marta"], ["home", "@nadia"],
      ["my landlord", ""], ["summer", "@june"], ["a sad guy", "@me"], ["klein blue", "@yvesfan"], ["a burger", ""],
      ["the first one", "@og"], ["a question", "@hmm"], ["my ex", ""], ["the sun", "@ra"], ["dinner", "@chef"], ["a door", ""]
    ].slice(0, MOCK);
    return P.drawings().catch(function () { return []; }).then(function (set) {
      return Promise.all(set.map(function (d) { return P.load("img/fills/" + d.line).catch(function () { return null; }); }))
        .then(function (arts) {
          var c = document.createElement("canvas");
          c.width = c.height = 512;
          var x = c.getContext("2d");
          var img = x.createImageData(512, 512);
          var px = new Uint32Array(img.data.buffer);
          var seed = 7;
          function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
          return specs.map(function (s, i) {
            var k = set.length ? i % set.length : -1;
            px.fill(0xffffffff);
            if (k >= 0 && arts[k]) {
              px.set(arts[k]);
              // same drawing, different believer: every region gets its own colour
              set[k].seeds.forEach(function (sd) {
                P.flood(px, sd[0] | 0, sd[1] | 0, P.pack(P.PALETTE[1 + ((rnd() * (P.PALETTE.length - 1)) | 0)]));
              });
            }
            x.putImageData(img, 0, 0);
            return {
              id: 1000 - i, title: s[0], by: s[1], featured: i % 9 === 2,
              created_at: new Date(Date.now() - i * 3600e3).toISOString(), src: c.toDataURL("image/png")
            };
          });
        });
    });
  }

  if (MOCK) document.querySelector("[data-mock-note]").hidden = false;
  first();
})();
