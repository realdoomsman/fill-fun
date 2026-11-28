// solana wallet sign-in for the hang form, no libraries: wallet standard wallets first, then the
// injected providers (phantom, solflare, backpack). holders of 1,000,000 $FILL get their drawing minted
// to their wallet once it's approved; without a wallet a drawing still goes on the wall.
// if the api has no /api/auth/nonce yet, the whole wallet row stays hidden.
(function () {
  "use strict";

  var row = document.querySelector("[data-wallet]");
  if (!row) return;
  var $ = function (s) { return row.querySelector(s); };
  var off = $("[data-wallet-off]"), pick = $("[data-wallet-pick]"), on = $("[data-wallet-on]"), none = $("[data-wallet-none]");
  var shortEl = $("[data-wallet-short]");

  // ---------- base58 ----------

  var ALPHA = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function b58(bytes) {
    var digits = [0];
    for (var i = 0; i < bytes.length; i++) {
      var carry = bytes[i];
      for (var j = 0; j < digits.length; j++) {
        carry += digits[j] << 8;
        digits[j] = carry % 58;
        carry = (carry / 58) | 0;
      }
      while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
    }
    var out = "";
    for (var k = 0; k < bytes.length && bytes[k] === 0; k++) out += "1";
    for (var q = digits.length - 1; q >= 0; q--) out += ALPHA[digits[q]];
    return out;
  }
  function short(a) { return a.slice(0, 4) + "…" + a.slice(-4); }

  // ---------- finding wallets ----------

  var standard = [];
  function register() {
    for (var i = 0; i < arguments.length; i++) {
      var w = arguments[i];
      var f = w && w.features || {};
      var solana = (w.chains || []).some(function (c) { return /^solana:/.test(c); });
      if (solana && f["standard:connect"] && f["solana:signMessage"] && standard.indexOf(w) < 0) standard.push(w);
    }
    return function () {};
  }
  window.addEventListener("wallet-standard:register-wallet", function (e) {
    try { e.detail({ register: register }); } catch (err) {}
  });
  try { window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: register } })); } catch (e) {}

  // one entry per wallet: { name, connect() -> address, sign(bytes) -> Uint8Array signature, disconnect() }
  function wallets() {
    var list = standard.map(function (w) {
      var account = null;
      return {
        name: w.name,
        connect: function (silent) {
          if (silent) return Promise.reject(new Error("no silent connect"));
          return w.features["standard:connect"].connect().then(function (r) {
            account = (r && r.accounts && r.accounts[0]) || (w.accounts && w.accounts[0]);
            if (!account) throw new Error("no account");
            return account.address;
          });
        },
        sign: function (bytes) {
          return w.features["solana:signMessage"].signMessage({ account: account, message: bytes }).then(function (out) {
            return (out && out[0] && out[0].signature) || out.signature;
          });
        },
        // -> an unsubscribe, so a wallet we moved away from can't overwrite the current one later
        watch: function (fn) {
          var ev = w.features["standard:events"];
          if (!ev) return function () {};
          var off = ev.on("change", function (c) {
            if (!c || !c.accounts) return;
            account = c.accounts[0] || null;
            fn(account ? account.address : "");
          });
          return typeof off === "function" ? off : function () {};
        },
        disconnect: function () {
          var d = w.features["standard:disconnect"];
          if (d) d.disconnect().catch(function () {});
        }
      };
    });
    var seen = {};
    list.forEach(function (w) { seen[w.name.toLowerCase()] = true; });
    // same detection as rare-coin's proven connect: the flags make sure it's the real wallet, not a lookalike
    [["Phantom", window.phantom && window.phantom.solana, "isPhantom"], ["Solflare", window.solflare, "isSolflare"], ["Backpack", window.backpack, "isBackpack"]].forEach(function (p) {
      var prov = p[1];
      if (!prov || !prov[p[2]] || seen[p[0].toLowerCase()] || typeof prov.signMessage !== "function") return;
      list.push({
        name: p[0],
        // silent = phantom's onlyIfTrusted reconnect (no popup if the site was approved before)
        connect: function (silent) {
          return Promise.resolve(prov.connect(silent ? { onlyIfTrusted: true } : undefined)).then(function (r) {
            var pk = (r && r.publicKey) || prov.publicKey;
            if (!pk) throw new Error("no account");
            return pk.toString();
          });
        },
        sign: function (bytes) {
          return Promise.resolve(prov.signMessage(bytes, "utf8")).then(function (out) {
            return out && out.signature ? out.signature : out;
          });
        },
        watch: function (fn) {
          if (typeof prov.on !== "function") return function () {};
          var acct = function (pk) { fn(pk ? pk.toString() : ""); };
          var gone = function () { fn(""); };
          prov.on("accountChanged", acct);
          prov.on("disconnect", gone);
          return function () {
            var off = prov.off || prov.removeListener;
            if (typeof off !== "function") return;
            off.call(prov, "accountChanged", acct);
            off.call(prov, "disconnect", gone);
          };
        },
        disconnect: function () { try { prov.disconnect(); } catch (e) {} }
      });
    });
    return list;
  }

  // ---------- state ----------

  var current = null; // { wallet entry, address }
  var supported = null;

  function show(which) {
    off.hidden = which !== "off";
    pick.hidden = which !== "pick";
    on.hidden = which !== "on";
    none.hidden = which !== "none";
  }

  function refresh() {
    if (current) { shortEl.textContent = short(current.address); show("on"); return; }
    if (wallets().length) { show("off"); return; }
    var phantom = row.querySelector("[data-phantom]");
    phantom.href = "https://phantom.app/ul/browse/" + encodeURIComponent(location.href) + "?ref=" + encodeURIComponent(location.origin);
    show("none");
  }

  // does the api know about wallets yet? /api/mint only exists on the wallet-aware api.
  // (never probe /api/auth/nonce: each call creates a real nonce and counts against the per-ip cap)
  function probe() {
    if (supported != null) return Promise.resolve(supported);
    return fetch(window.API_BASE + "/api/mint").then(function (r) {
      supported = r.ok;
      return supported;
    }, function () { supported = false; return false; });
  }

  // drop the current wallet and its event listeners (they live on the shared provider object)
  function forget() {
    if (current && current.unwatch) current.unwatch();
    current = null;
  }
  function connectWith(w, silent) {
    return w.connect(silent).then(function (address) {
      forget();
      var mine = current = { wallet: w, address: address };
      mine.unwatch = w.watch(function (addr) {
        if (current !== mine) return;
        // the wallet switched account or disconnected on its own
        if (addr) mine.address = addr; else forget();
        refresh();
      });
      refresh();
    }, function () {
      refresh();
    });
  }

  $("[data-connect]").addEventListener("click", function () {
    var list = wallets();
    if (list.length === 1) { connectWith(list[0]); return; }
    if (!list.length) { refresh(); return; }
    pick.textContent = "";
    pick.appendChild(document.createTextNode("which wallet? "));
    list.forEach(function (w) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "link";
      b.textContent = w.name.toLowerCase();
      b.addEventListener("click", function () { connectWith(w); });
      pick.appendChild(b);
      pick.appendChild(document.createTextNode(" "));
    });
    show("pick");
  });
  $("[data-disconnect]").addEventListener("click", function () {
    if (current) current.wallet.disconnect();
    forget();
    refresh();
  });

  window.FILLWALLET = {
    // called when the hang form opens
    ready: function () {
      probe().then(function (ok) {
        row.hidden = !ok;
        if (!ok) return;
        refresh();
        // phantom can reconnect without a popup if this site was approved before
        var ph = current ? null : wallets().filter(function (w) { return w.name === "Phantom"; })[0];
        if (ph) connectWith(ph, true);
      });
    },
    address: function () { return current ? current.address : ""; },
    short: function () { return current ? short(current.address) : ""; },
    // -> { wallet, nonce, signature } for POST /api/fills, or null when no wallet is connected.
    // rejects with a message to show when the nonce or the signature fails.
    signIn: function () {
      if (!current || !supported) return Promise.resolve(null);
      var addr = current.address;
      return fetch(window.API_BASE + "/api/auth/nonce?wallet=" + encodeURIComponent(addr)).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          if (!r.ok || !body.nonce || !body.message) throw (body && body.error) ? String(body.error) : "couldn't start the sign-in. try again.";
          return body;
        });
      }, function () { throw "couldn't reach the wall. try again in a moment."; }).then(function (n) {
        return current.wallet.sign(new TextEncoder().encode(n.message)).then(function (sig) {
          return { wallet: addr, nonce: n.nonce, signature: b58(new Uint8Array(sig)) };
        }, function () {
          throw "signing cancelled. sign it, or disconnect to hang it without a wallet.";
        });
      });
    }
  };
})();
