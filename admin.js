// curator: moderation for the wall. plain and fast.
(function () {
  "use strict";
  var KEY = "fill.adminToken";
  var $ = function (s) { return document.querySelector(s); };
  var tokIn = $("[data-token]");
  var list = $("[data-list]");
  var msg = $("[data-msg]");
  var tabs = $("[data-tabs]");
  var status = "pending";
  var fills = [];
  var cur = 0;

  function token() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  tokIn.value = token();
  $("[data-token-form]").addEventListener("submit", function (e) {
    e.preventDefault();
    try { localStorage.setItem(KEY, tokIn.value.trim()); } catch (err) {}
    load();
  });

  function say(t, err) { msg.textContent = t; msg.classList.toggle("is-err", !!err); }

  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: "Bearer " + token() }, opts.headers || {});
    return fetch(window.API_BASE + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) throw new Error((b && b.error) || ("status " + r.status));
        return b;
      });
    });
  }

  function load() {
    if (!token()) { say("paste the admin token, then save.", true); list.textContent = ""; return; }
    say("loading " + status + "…");
    api("/api/admin/queue?status=" + status).then(function (b) {
      fills = b.fills || [];
      cur = Math.min(cur, Math.max(0, fills.length - 1));
      render();
      say(fills.length + " " + status + ".");
    }).catch(function (e) { say(e.message, true); });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // queue images need the token, which never goes in a url: fetch with the header, show a blob url.
  // one request per id, however often the list re-renders; urls for fills that left the list are revoked.
  var blobUrls = {};   // id -> promise of object url
  function showImage(img, id) {
    if (!blobUrls[id]) {
      var p = fetch(window.API_BASE + "/api/fills/" + encodeURIComponent(id) + ".png", {
        headers: { Authorization: "Bearer " + token() }
      }).then(function (r) {
        if (!r.ok) throw new Error("status " + r.status);
        return r.blob();
      }).then(function (b) { return URL.createObjectURL(b); });
      p.catch(function () { if (blobUrls[id] === p) delete blobUrls[id]; });
      blobUrls[id] = p;
    }
    blobUrls[id].then(function (url) { img.src = url; }, function () { img.alt = "image failed to load"; });
  }
  function dropStaleImages() {
    var keep = {};
    fills.forEach(function (f) { keep[String(f.id)] = true; });
    Object.keys(blobUrls).forEach(function (id) {
      if (keep[id]) return;
      blobUrls[id].then(function (url) { URL.revokeObjectURL(url); }, function () {});
      delete blobUrls[id];
    });
  }

  function render() {
    dropStaleImages();
    list.textContent = "";
    fills.forEach(function (f, i) {
      var card = el("article", "adm-item" + (i === cur ? " is-cur" : ""));
      card.tabIndex = -1;
      var img = new Image();
      img.alt = f.title;
      showImage(img, String(f.id));
      card.appendChild(img);
      var t = el("p", "adm-title");
      t.appendChild(document.createTextNode("my $FILL is "));
      t.appendChild(el("i", null, f.title));
      card.appendChild(t);
      var when = f.created_at ? new Date(f.created_at).toLocaleString() : "";
      card.appendChild(el("p", "adm-meta", "no. " + f.id + " · " + (f.by || "anonymous") + " · " + when));
      if (f.ip_hash) card.appendChild(el("p", "adm-meta", "ip " + String(f.ip_hash).slice(0, 12)));
      if (f.featured) card.appendChild(el("p", "adm-meta feat", "featured"));
      var acts = el("div", "adm-actions");
      [["approve", "approve"], ["reject", "reject"], [f.featured ? "unfeature" : "feature", f.featured ? "unfeature" : "feature"]].forEach(function (a) {
        if (a[0] === "approve" && status === "approved") return;
        if (a[0] === "reject" && status === "rejected") return;
        var b = el("button", null, a[1]);
        b.type = "button";
        b.dataset.act = a[0];
        b.addEventListener("click", function () { cur = i; act(a[0]); });
        acts.appendChild(b);
      });
      card.appendChild(acts);
      card.addEventListener("click", function (e) { if (e.target.tagName !== "BUTTON") { cur = i; mark(); } });
      list.appendChild(card);
    });
  }

  function mark() {
    Array.prototype.forEach.call(list.children, function (c, i) { c.classList.toggle("is-cur", i === cur); });
    var c = list.children[cur];
    if (c) c.scrollIntoView({ block: "nearest" });
  }

  function act(action) {
    var f = fills[cur];
    if (!f) return;
    api("/api/admin/fills/" + encodeURIComponent(f.id), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: action })
    }).then(function (b) {
      say("no. " + f.id + ": " + action + "d.");
      var moved = (action === "approve" && status !== "approved") || (action === "reject" && status !== "rejected");
      if (moved) {
        fills.splice(cur, 1);
        if (cur >= fills.length) cur = Math.max(0, fills.length - 1);
      } else if (b && b.fill) {
        fills[cur] = Object.assign({}, f, b.fill);
      }
      render();
      mark();
    }).catch(function (e) { say(e.message, true); });
  }

  tabs.addEventListener("click", function (e) {
    var b = e.target.closest("[data-status]");
    if (!b) return;
    status = b.dataset.status;
    cur = 0;
    Array.prototype.forEach.call(tabs.children, function (t) { t.setAttribute("aria-selected", String(t === b)); });
    load();
  });

  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.toLowerCase();
    if (k === "a") act("approve");
    else if (k === "r") act("reject");
    else if (k === "f") { var f = fills[cur]; if (f) act(f.featured ? "unfeature" : "feature"); }
    else if (k === "j" || k === "arrowright" || k === "n") { cur = Math.min(fills.length - 1, cur + 1); mark(); }
    else if (k === "k" || k === "arrowleft" || k === "p") { cur = Math.max(0, cur - 1); mark(); }
    else if (k === "u") load();
  });

  load();
})();
