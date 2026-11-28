// site settings. edit these, nothing else needs a build.
(function () {
  var local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  // local dev talks to the api's dev server; ?api=http://localhost:8791 points it elsewhere (local only)
  var override = local ? new URLSearchParams(location.search).get("api") : null;
  window.API_BASE = override ? override.replace(/\/+$/, "") : local ? "http://localhost:8790" : "https://api.fill.fun";
  window.CA = ""; // token mint address. "" = not launched yet, the site shows "soon"
  window.X_URL = ""; // e.g. "https://x.com/fillfun". "" = hidden
  window.PUMP_URL = ""; // pump.fun page. "" = hidden
})();
