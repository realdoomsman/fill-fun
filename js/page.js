// everything on the page that isn't the easel or the wall: CA and links, scroll reveals, the history, the comic.
(function () {
  "use strict";

  var UI = window.UI;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------- CA, buy, x (config.js: "" means not yet) ----------

  var CA = String(window.CA || "").trim();
  $$("[data-ca]").forEach(function (b) {
    var text = $("[data-ca-text]", b);
    if (!CA) { b.disabled = true; return; }
    text.textContent = CA.slice(0, 4) + "..." + CA.slice(-4);
    b.title = "copy " + CA;
    b.addEventListener("click", function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(CA).then(function () {
        text.textContent = "copied";
        setTimeout(function () { text.textContent = CA.slice(0, 4) + "..." + CA.slice(-4); }, 1400);
      }, function () {});
    });
  });
  [["[data-x]", window.X_URL], ["[data-pump]", window.PUMP_URL]].forEach(function (l) {
    var url = String(l[1] || "").trim();
    if (!url) return;
    $$(l[0]).forEach(function (a) {
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      a.hidden = false;
    });
  });

  // ---------- reveals: manifesto lines, headings, cards ----------

  UI.reveal($$(".rise"));

  // every other coin: each line strikes itself out, one after another
  var strikes = $$("[data-strikes] li");
  strikes.forEach(function (li, i) { li.style.setProperty("--i", i); });
  UI.reveal(strikes);

  // ---------- it's been done before ----------

  var cards = $$("[data-history] button");
  var list = cards.map(function (b) {
    var d = b.dataset;
    var body = UI.el("div");
    var who = UI.el("p", "view-meta");
    who.appendChild(document.createTextNode(d.year + " · " + d.who + ", "));
    who.appendChild(UI.el("i", null, d.work));
    if (d.note) who.appendChild(document.createTextNode(" " + d.note));
    body.appendChild(who);
    body.appendChild(UI.el("p", "view-title", d.line));
    var img = $("img", b);
    return { src: img.getAttribute("src"), alt: img.alt, body: body };
  });
  cards.forEach(function (b, i) {
    b.addEventListener("click", function () { UI.viewer({ list: list, index: i, onClose: function () { b.focus({ preventScroll: true }); } }); });
  });

  // ---------- nfts ----------

  $$("[data-open-easel]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (!window.FILLEASEL) return;
      e.preventDefault();
      window.FILLEASEL.open();
    });
  });

  // live numbers once the minting side exists; a 404 (or anything odd) keeps the line hidden
  var live = $("[data-mint-live]");
  if (live) {
    fetch(window.API_BASE + "/api/mint").then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || typeof m.minted !== "number") return;
      var bits = [m.minted.toLocaleString("en-US") + " minted so far"];
      if (typeof m.queued === "number" && m.queued > 0) bits.push(m.queued.toLocaleString("en-US") + " waiting");
      if (m.launched === false) bits.push("minting opens at launch");
      live.textContent = bits.join(" · ");
      live.hidden = false;
    }, function () {});
  }

  // ---------- the comic: panels pop in one by one ----------

  var comic = $("[data-comic]");
  if (comic) {
    var src = $("img", comic).getAttribute("src");
    if ("IntersectionObserver" in window) {
      comic.classList.add("has-panels");
      for (var k = 0; k < 4; k++) {
        var p = UI.el("span", "panel panel--" + k);
        p.style.backgroundImage = "url(" + src + ")";
        comic.appendChild(p);
      }
      new IntersectionObserver(function (es, o) {
        if (!es[0].isIntersecting) return;
        o.disconnect();
        comic.classList.add("is-popping");
        // once the last panel lands, hand back to the plain image so nothing is left half-faded
        comic.querySelector(".panel--3").addEventListener("animationend", function () {
          comic.classList.remove("has-panels", "is-popping");
          $$(".panel", comic).forEach(function (n) { n.remove(); });
        });
      }, { threshold: 0.12 }).observe(comic);
    }
    comic.addEventListener("click", function () {
      UI.viewer({ list: [{ src: src, alt: $("img", comic).alt }], onClose: function () { comic.focus({ preventScroll: true }); } });
    });
  }
})();
