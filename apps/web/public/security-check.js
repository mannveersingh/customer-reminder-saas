// The security check for shops on their own domain: see src/lib/framedCheck.ts. This page is only
// ever shown in a frame on such a domain, and tells results to exactly that address.
(function () {
  var box = document.getElementById("check");
  var shop = box.dataset.shop;
  var id;
  function tell(what, value) {
    window.parent.postMessage({ shopCheck: what, value: value }, shop);
  }
  if (!window.turnstile) return tell("error", "script");
  window.addEventListener("message", function (e) {
    if (e.origin === shop && e.source === window.parent && e.data === "shopCheck:reset") window.turnstile.reset(id);
  });
  try {
    id = window.turnstile.render(box, {
      sitekey: box.dataset.sitekey,
      theme: "light",
      appearance: "interaction-only",
      retry: "never",
      "refresh-expired": "never",
      "refresh-timeout": "never",
      callback: function (token) { tell("token", token); },
      "expired-callback": function () { tell("expired"); },
      "timeout-callback": function () { tell("timeout"); },
      "error-callback": function (code) { tell("error", String(code)); return true; },
      "before-interactive-callback": function () { tell("tap"); },
      "after-interactive-callback": function () { tell("tapped"); },
    });
    tell("ready");
  } catch (e) {
    tell("error", "render");
  }
})();
