// Usage events (how the app and the guides are used), sent with Cloudflare Zaraz (/cdn-cgi/zaraz/i.js,
// loaded just before this file). Zaraz forwards them to Google Analytics 4 only after the visitor agrees
// in its consent banner (the GA4 tool is assigned to the "Analytics" purpose in the Zaraz dashboard).
// Where Zaraz is not there (wrangler dev, preview builds, blocked by the browser), nothing is sent.
//
// Never send what the visitor made or opened: no file names, titles, text they typed, names they gave,
// or the content itself. Only which control was used, counts, durations, file kinds, and results.
//
// Common events (see docs/analytics.md; the parameters are registered in GA4 as custom definitions):
//   <p>_tap      button            every tap on a button or link (named by tapName)
//   <p>_change   control, value    a setting changed (select, slider, number, checkbox, radio, file kind)
//   <p>_engaged  seconds[, play_seconds]  time the page was visible (and sound played) since the last one,
//                                  sent when the page is hidden or closed
// The app adds its own events with usage.track("name", { ... }) → "<p>_name".
// Every event also has ui_lang (en / ja).
//
// Copied from ktkwmr/webapp-baseline templates/public/__slug__/usage-events.js. Only PREFIX differs.
(function () {
  "use strict";
  const PREFIX = "kt";
  const lang = () => (document.documentElement.lang || "en").slice(0, 2);

  function send(name, params) {
    try {
      if (window.zaraz && typeof window.zaraz.track === "function") window.zaraz.track(name, Object.assign({ ui_lang: lang() }, params || {}));
    } catch (e) { /* analytics must never break the app */ }
  }
  const track = (name, params) => send(PREFIX + "_" + name, params);
  const clip = (s) => String(s).slice(0, 100);

  // The key of a data-i18n / data-i18n-html / data-i18n-attr (the first one), which names the control
  // the same way in every language
  function i18nKey(el) {
    const d = el.dataset;
    if (d.i18n) return d.i18n;
    if (d.i18nHtml) return d.i18nHtml;
    if (d.i18nAttr) { const m = /:([^;]+)/.exec(d.i18nAttr); if (m) return m[1].trim(); }
    return "";
  }
  // Named by data-track, the id, the i18n key, the page (same-site link) or host (other site), or else
  // the nearest id above it and the element's first class (list items made by the app, ...)
  function nameOf(el) {
    if (el.dataset.track) return el.dataset.track;
    if (el.id) return el.id;
    if (el.classList.contains("cookie-settings")) return "cookie-settings";
    if (el.tagName === "A" && el.href) {
      if (/^(blob|data):/.test(el.href)) return "download";
      try {
        const u = new URL(el.href, document.baseURI);
        if (u.origin === location.origin) return "link:" + u.pathname + (u.hash || "");
        return "link:" + u.host;
      } catch (e) { return "link"; }
    }
    const key = i18nKey(el) || (el.querySelector && (() => { const c = el.querySelector("[data-i18n],[data-i18n-attr]"); return c ? i18nKey(c) : ""; })());
    const box = el.parentElement && el.parentElement.closest("[id]");
    if (key) return (box ? box.id + ":" : "") + key;
    if (el.name) return (box ? box.id + ":" : "") + el.name;
    const cls = (el.getAttribute("class") || "").trim().split(/\s+/)[0];
    return (box ? box.id : "page") + ":" + (cls || el.tagName.toLowerCase());
  }

  // ---- Taps -------------------------------------------------------------------------------------
  document.addEventListener("click", function (e) {
    // Only what the visitor tapped (the app's own clicks, such as starting a download, are not counted)
    if (!e.isTrusted) return;
    const el = e.target && e.target.closest && e.target.closest("button, a[href], summary, [role=button], [role=tab], [role=menuitem], [role=option]");
    if (!el || el.disabled) return;
    // "Cookie settings" in the footer: open Zaraz's consent banner again
    if (el.classList.contains("cookie-settings")) {
      e.preventDefault();
      showHiddenConsent();
      try { if (window.zaraz && typeof window.zaraz.showConsentModal === "function") window.zaraz.showConsentModal(); } catch (err) {}
      setTimeout(function () { fitSoon(true); }, 100);
    }
    track("tap", { button: clip(nameOf(el)) });
  }, true);

  // ---- Settings -----------------------------------------------------------------------------------
  // Text the visitor types is never sent. A <select> whose options are names the visitor gave (songs,
  // sets, tracks) has data-track-value="off": only that it changed is sent.
  function valueOf(el) {
    const type = (el.type || "").toLowerCase();
    if (type === "checkbox") return el.checked ? "on" : "off";
    if (type === "file") {
      const kinds = Array.from(el.files || []).map((f) => (/\.([a-z0-9]{1,8})$/i.exec(f.name) || [, "other"])[1].toLowerCase());
      return Array.from(new Set(kinds)).sort().join("+") || "none";
    }
    if (el.dataset.trackValue === "off" || (el.closest && el.closest("[data-track-value=off]"))) return "";
    if (type === "range" || type === "number") return el.value;
    if (type === "radio" || el.tagName === "SELECT") return el.value;
    return "";
  }
  document.addEventListener("change", function (e) {
    const el = e.target;
    if (!el || !el.matches || !el.matches("select, input[type=range], input[type=number], input[type=checkbox], input[type=radio], input[type=file]")) return;
    // Only what the visitor changed (not values the app sets itself). Files can only be chosen by the
    // visitor (the change event of a file input is not "trusted" in some browsers and test tools)
    if (!e.isTrusted && el.type !== "file") return;
    const params = { control: clip(nameOf(el)) };
    const value = valueOf(el);
    if (value !== "") params.value = clip(value);
    if (el.type === "file") params.files = (el.files || []).length;
    track("change", params);
  }, true);

  // ---- Time on the page ---------------------------------------------------------------------------
  // Counted only while the page is visible; sound playing is counted while it plays (also in the
  // background). Sent each time the page is hidden, then counted again from zero.
  let shownAt = document.visibilityState === "visible" ? performance.now() : null, shown = 0;
  let playAt = null, played = 0, plays = false;
  function flush() {
    const now = performance.now();
    if (shownAt != null) { shown += now - shownAt; shownAt = null; }
    if (playAt != null) { played += now - playAt; playAt = now; }
    const seconds = Math.round(shown / 1000), playSeconds = Math.round(played / 1000);
    shown = 0; played = 0;
    if (seconds < 1 && playSeconds < 1) return;
    const params = { seconds: seconds };
    if (plays) params.play_seconds = playSeconds;
    track("engaged", params);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flush();
    else if (shownAt == null) shownAt = performance.now();
  });
  window.addEventListener("pagehide", function () { if (shownAt != null || playAt != null) flush(); });

  // ---- Zaraz's consent dialog: keep it inside the visible screen ---------------------------------
  // On some phones the dialog was taller than the screen and its buttons sat under the browser's
  // bottom address bar, out of reach (2026-12). Its markup is Zaraz's, so it is found by what we put in
  // it: the link to the privacy policy in its text (/privacy/, /ja/privacy/) or its buttons. Then the
  // outermost fixed box around it, and the box just inside that, are limited to the visible height
  // (dvh, which leaves out the browser's bars; vh does not) and scroll inside.
  // Zaraz dashboard → Consent → Consent modal text: keep the privacy link in both languages.
  const CONSENT_BUTTON = /^(accept all|reject all|save my choices|すべて同意|すべて拒否|選択を保存)/i;
  const VH = window.CSS && CSS.supports && CSS.supports("height", "100dvh") ? "dvh" : "vh";
  const upOne = (n) => n.parentElement || (n.parentNode && n.parentNode.host) || null;
  function consentMarks(root) {
    const out = [];
    root.querySelectorAll("a[href], button").forEach(function (el) {
      if (el.tagName === "A") {
        try { if (/^\/(ja\/)?privacy\/$/.test(new URL(el.href, document.baseURI).pathname)) out.push(el); } catch (e) {}
      } else if (CONSENT_BUTTON.test((el.textContent || "").trim())) out.push(el);
    });
    root.querySelectorAll("*").forEach(function (el) { if (el.shadowRoot) out.push.apply(out, consentMarks(el.shadowRoot)); });
    return out;
  }
  // ---- On a privacy policy page, the dialog is not shown by itself ----
  // Its text links to the policy, and the policy page showed the dialog again over itself, so the
  // policy could not be read before choosing (2026-12). On /privacy/ (and /<slug>/privacy/) the dialog
  // Zaraz shows by itself is hidden; "Cookie settings" at the bottom of the page opens it as usual.
  const ON_POLICY = /\/privacy\/$/.test(location.pathname);
  let userOpened = false;
  const hiddenBoxes = new Set();
  function hideOnPolicy(outer) {
    if (!ON_POLICY || userOpened) return false;
    try {
      if (outer.tagName === "DIALOG" && outer.open) outer.close();
      outer.style.setProperty("display", "none", "important");
      hiddenBoxes.add(outer);
      // Zaraz may stop the page from scrolling while its dialog is open
      [document.documentElement, document.body].forEach(function (el) {
        if (el && el.style.overflow === "hidden") el.style.removeProperty("overflow");
      });
    } catch (e) {}
    return true;
  }
  // "Cookie settings" on the policy page: show again what was hidden here (a <dialog> closed here is
  // opened again), and let Zaraz show its dialog. On the real page the dialog did not come back with
  // Zaraz's showConsentModal() alone (2026-12), so if no button of the dialog can be seen shortly
  // after, Zaraz's own switch (zaraz.consent.modal) is turned off and on again.
  function showHiddenConsent() {
    const wasHidden = hiddenBoxes.size > 0 || ON_POLICY;
    userOpened = true;
    hiddenBoxes.forEach(function (box) {
      try {
        box.style.removeProperty("display");
        if (box.tagName === "DIALOG" && !box.open && box.isConnected) {
          try { box.showModal(); } catch (e) { box.show(); }
        }
      } catch (e) {}
    });
    hiddenBoxes.clear();
    setModal(true);
    if (!wasHidden) return;
    setTimeout(function () {
      if (consentVisible()) return;
      setModal(false);
      setTimeout(function () { setModal(true); fitSoon(true); }, 50);
    }, 400);
  }
  function setModal(on) {
    try { if (window.zaraz && window.zaraz.consent && "modal" in window.zaraz.consent) window.zaraz.consent.modal = on; } catch (e) {}
  }
  // A button of Zaraz's dialog that can be seen (inside a fixed box, with a size)
  function consentVisible() {
    try {
      return consentMarks(document).some(function (m) {
        if (m.tagName !== "BUTTON") return false;
        const r = m.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0)) return false;
        for (let n = m; n && n !== document.documentElement; n = upOne(n)) {
          if (n.nodeType === 1 && getComputedStyle(n).position === "fixed") return true;
        }
        return false;
      });
    } catch (e) { return true; }
  }
  function hideModalOnPolicy() {
    if (!ON_POLICY || userOpened) return;
    setModal(false);
  }
  document.addEventListener("zarazConsentAPIReady", hideModalOnPolicy);
  hideModalOnPolicy();

  // Only when a button (or the link) is out of the visible screen: a dialog that fits is left as
  // Zaraz draws it (its button bar is drawn past the edge of its box, and scrolling the box cut it).
  const FIT_PROPS = ["max-height", "overflow-y", "overscroll-behavior", "-webkit-overflow-scrolling", "padding-bottom"];
  const fitted = new Map(); // outer box → the boxes styled here
  function unfit(outer) {
    (fitted.get(outer) || []).forEach(function (box) { FIT_PROPS.forEach(function (p) { box.style.removeProperty(p); }); });
    fitted.delete(outer);
  }
  function fitConsent(root, again) {
    try {
      const groups = new Map();
      consentMarks(root).forEach(function (mark) {
        // The outermost box with position: fixed around the mark (a modal <dialog> is fixed too);
        // the page's own links (the footer) have none
        let outer = null, inner = null;
        for (let n = mark, below = null; n && n !== document.documentElement; below = n, n = upOne(n)) {
          if (n.nodeType === 1 && getComputedStyle(n).position === "fixed") { outer = n; inner = below; }
        }
        if (!outer) return;
        if (hideOnPolicy(outer)) return;
        const g = groups.get(outer) || { inner: inner, marks: [] };
        g.marks.push(mark);
        groups.set(outer, g);
      });
      groups.forEach(function (g, outer) {
        if (fitted.has(outer)) { if (!again) return; unfit(outer); }
        const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        const rects = g.marks.map(function (m) { return m.getBoundingClientRect(); }).filter(function (r) { return r.height > 0; });
        if (!rects.length) return; // hidden for now: decided when it is shown
        if (rects.every(function (r) { return r.top >= 0 && r.bottom <= h; })) return;
        const boxes = [];
        [[outer, "100" + VH], [g.inner, "calc(100" + VH + " - 16px)"]].forEach(function (p) {
          const box = p[0];
          if (!box || g.marks.indexOf(box) >= 0) return;
          box.style.setProperty("max-height", p[1], "important");
          box.style.setProperty("overflow-y", "auto", "important");
          box.style.setProperty("overscroll-behavior", "contain", "important");
          box.style.setProperty("-webkit-overflow-scrolling", "touch");
          boxes.push(box);
        });
        outer.style.setProperty("padding-bottom", "env(safe-area-inset-bottom)");
        fitted.set(outer, boxes.indexOf(outer) >= 0 ? boxes : boxes.concat(outer));
      });
      fitted.forEach(function (boxes, outer) { if (!outer.isConnected) fitted.delete(outer); });
    } catch (e) { /* never break the page */ }
  }
  // Turning the phone or the browser's bars changing the height: decide again
  let refitTimer = 0;
  function refit() {
    clearTimeout(refitTimer);
    refitTimer = setTimeout(function () {
      const kept = [];
      fitted.forEach(function (boxes, outer) { boxes.forEach(function (b) { kept.push([b, b.scrollTop]); }); unfit(outer); });
      fitConsent(document, true);
      kept.forEach(function (k) { k[0].scrollTop = k[1]; });
    }, 150);
  }
  window.addEventListener("resize", refit);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", refit);
  // Zaraz adds the dialog to the page after load (and may fill or show it later). Only what is added
  // at the top of the page after load is watched and searched, not every change the app makes.
  const added = new Set();
  let fitQueued = false;
  function fitSoon(all) {
    if (all) added.add(document);
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(function () {
      fitQueued = false;
      added.forEach(function (n) { if (n === document || n.isConnected) fitConsent(n); else added.delete(n); });
      added.delete(document);
    });
  }
  const watchInside = new MutationObserver(function () { fitSoon(); });
  const watchAdded = new MutationObserver(function (list) {
    list.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|META)$/.test(n.tagName)) return;
        added.add(n);
        watchInside.observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "style", "class"] });
        if (n.shadowRoot) { added.add(n.shadowRoot); watchInside.observe(n.shadowRoot, { childList: true, subtree: true }); }
      });
    });
    fitSoon();
  });
  function startWatching() {
    watchAdded.observe(document.documentElement, { childList: true });
    watchAdded.observe(document.body, { childList: true });
    fitSoon(true);
  }
  if (document.body) startWatching(); else document.addEventListener("DOMContentLoaded", startWatching);

  window.usage = {
    track: track,
    // The app calls this when sound starts and stops
    playing: function (on) {
      plays = true;
      const now = performance.now();
      if (on && playAt == null) playAt = now;
      else if (!on && playAt != null) { played += now - playAt; playAt = null; }
    },
  };
})();
