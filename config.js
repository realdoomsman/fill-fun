// site settings. edit these, nothing else needs a build.
(function () {
  var local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  // local dev talks to the api's dev server; ?api=http://localhost:8791 points it elsewhere (local only)
  var override = local ? new URLSearchParams(location.search).get("api") : null;
  window.API_BASE = override ? override.replace(/\/+$/, "") : local ? "http://localhost:8790" : "https://api.fill.fun";
  window.CA = "H8LY9ihCwemc4Dnq4fYyMKgo8x9Y1mKs9mACB4123HDC"; // token mint address. "" = not launched yet, the site shows "soon"
  window.X_URL = "https://x.com/JustFillFun"; // "" = hidden
  window.PUMP_URL = "https://pump.fun/coin/H8LY9ihCwemc4Dnq4fYyMKgo8x9Y1mKs9mACB4123HDC"; // "" = hidden
})();
