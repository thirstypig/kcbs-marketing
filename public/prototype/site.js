/* Imported from the design prototype by scripts/import-prototype.mjs. */
/* Site search (the magnifier in the menu) and the blog page filters.
   Both read search-index.json, which the build writes for each language. The one-file preview
   puts the indexes in window.KCBS_SEARCH_INDEX instead, with links that point at its sections. */
(function () {
  "use strict";
  var D = document;

  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\u00df/g, "ss").replace(/barbe(?:cue|que)|bar-?b-?q(?:ue)?/g, "bbq");
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function words(q) {
    return String(q || "").split(/[\s\u3000,\u3001\uff0c]+/).filter(function (w) {
      return w && (w.length > 1 || /[^\x00-\x7f]/.test(w));
    });
  }
  function langOf(el) {
    var x = el.closest("[lang]");
    return ((x && x.getAttribute("lang")) || D.documentElement.lang || "en").slice(0, 2);
  }
  function strings(el) {
    try { return JSON.parse(el.getAttribute("data-strings") || "{}"); } catch (e) { return {}; }
  }

  /* Index: fetched once per language, then kept */
  var cache = {};
  function prep(list) {
    return (list || []).map(function (e) {
      e.nt = norm(e.t); e.nd = norm(e.d); e.ng = norm([e.c, e.g, e.a].join(" ")); e.nx = norm(e.x);
      return e;
    });
  }
  function loadIndex(lang) {
    if (cache[lang]) return cache[lang];
    var pre = window.KCBS_SEARCH_INDEX;
    var p = pre && pre[lang] ? Promise.resolve(pre[lang]) :
      fetch(window.KCBS_SEARCH_URL || "/search/" + lang + ".json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    cache[lang] = p.then(prep);
    cache[lang].catch(function () { cache[lang] = null; });
    return cache[lang];
  }

  /* Scoring: every word has to match somewhere; title beats topics beats summary beats body text */
  function count(hay, w) { var n = 0, i = hay.indexOf(w); while (i > -1 && n < 9) { n++; i = hay.indexOf(w, i + w.length); } return n; }
  function score(e, ws, phrase) {
    var total = 0;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], s = 0;
      if (e.nt.indexOf(w) > -1) s = 10 + (new RegExp("(^|[^a-z0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(e.nt) ? 5 : 0);
      if (!s && e.ng.indexOf(w) > -1) s = 7;
      if (!s && e.nd.indexOf(w) > -1) s = 4;
      var c = count(e.nx, w);
      if (!s && !c) return 0;
      total += s + Math.min(3, c / 2);
    }
    if (ws.length > 1 && e.nt.indexOf(phrase) > -1) total += 12;
    return total;
  }
  function search(index, q, kind) {
    var ws = words(q).map(norm);
    if (!ws.length) return [];
    var phrase = ws.join(" "), out = [];
    for (var i = 0; i < index.length; i++) {
      var e = index[i];
      if (kind && e.k !== kind) continue;
      var s = score(e, ws, phrase);
      if (s) out.push({ e: e, s: s });
    }
    return out.sort(function (a, b) { return b.s - a.s; });
  }

  /* A short piece of text around the first match, with the matched words marked */
  function snippet(e, q) {
    var ws = words(q), src = e.x || e.d || "", low = src.toLowerCase(), at = -1;
    for (var i = 0; i < ws.length && at < 0; i++) at = low.indexOf(ws[i].toLowerCase());
    var piece;
    if (at < 0 || e.d && e.nd.indexOf(norm(ws[0])) > -1) piece = e.d || src.slice(0, 180);
    else {
      var a = Math.max(0, at - 60), b = Math.min(src.length, at + 150);
      piece = (a ? "…" : "") + src.slice(a, b).replace(/^\S*\s/, a ? "" : "$&") + (b < src.length ? "…" : "");
    }
    return mark(piece, ws);
  }
  function mark(text, ws) {
    var h = esc(text);
    ws.forEach(function (w) {
      var ew = esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (ew) h = h.replace(new RegExp("(" + ew + ")(?![^<]*>)", "gi"), "<mark>$1</mark>");
    });
    return h;
  }

  /* ---------- The menu search ---------- */
  function initPanel(btn) {
    var nav = btn.closest("nav"), panel = nav && nav.querySelector("[data-search-panel]");
    if (!panel) return;
    var T = strings(panel), input = panel.querySelector(".sp-input"), list = panel.querySelector(".sp-results"),
      status = panel.querySelector(".sp-status"), kinds = panel.querySelectorAll("[data-kind]"), kind = "", timer = 0,
      lang = langOf(btn), names = { page: T.page, guide: T.guide, post: T.post };

    function open() {
      panel.hidden = false; btn.setAttribute("aria-expanded", "true"); D.body.classList.add("sp-open");
      setTimeout(function () { input.focus(); input.select(); }, 20);
      if (!cache[lang]) { status.textContent = T.loading; }
      loadIndex(lang).then(run, function () { status.textContent = T.error; });
    }
    function close() {
      panel.hidden = true; btn.setAttribute("aria-expanded", "false"); D.body.classList.remove("sp-open"); btn.focus();
    }
    function run() {
      var q = input.value.trim();
      if (!q) { list.innerHTML = ""; status.textContent = T.hint; return; }
      var p = cache[lang];
      if (!p) { status.textContent = T.loading; loadIndex(lang).then(run, function () { status.textContent = T.error; }); return; }
      p.then(function (index) {
        /* Pages and guides by best match, then blog posts newest first */
        var hits = search(index, q, kind), rest = hits.filter(function (h) { return h.e.k !== "post"; }),
          posts = hits.filter(function (h) { return h.e.k === "post"; }).sort(function (a, b) {
            return String(b.e.o || "").localeCompare(String(a.e.o || "")) || b.s - a.s;
          });
        hits = rest.concat(posts);
        status.textContent = !hits.length ? String(T.none || "").replace("{q}", q) :
          hits.length === 1 ? T.one : String(T.many || "").replace("{n}", hits.length);
        list.innerHTML = hits.slice(0, 40).map(function (h) {
          var e = h.e, meta = names[e.k] + (e.c ? " · " + e.c : "");
          return "<li><a class='sp-hit' href='" + esc(e.u) + "'><span class='sp-meta'>" + esc(meta) + "</span>" +
            "<span class='sp-title'>" + mark(e.t, words(q)) + "</span><span class='sp-snip'>" + snippet(e, q) + "</span></a></li>";
        }).join("");
      });
    }
    btn.addEventListener("click", function () { panel.hidden ? open() : close(); });
    panel.addEventListener("click", function (e) {
      if (e.target === panel || e.target.closest("[data-search-close]")) close();
      var k = e.target.closest("[data-kind]");
      if (k) {
        kind = k.getAttribute("data-kind");
        kinds.forEach(function (b) { b.setAttribute("aria-pressed", b === k ? "true" : "false"); });
        run(); input.focus();
      }
      if (e.target.closest(".sp-hit")) { panel.hidden = true; btn.setAttribute("aria-expanded", "false"); D.body.classList.remove("sp-open"); }
    });
    input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 90); });
    panel.addEventListener("keydown", function (e) {
      var hits = [].slice.call(list.querySelectorAll(".sp-hit")), i = hits.indexOf(D.activeElement);
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Enter" && D.activeElement === input && hits[0]) { e.preventDefault(); hits[0].click(); }
      else if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); (hits[i + 1] || hits[0]).focus(); }
      else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); i > 0 ? hits[i - 1].focus() : input.focus(); }
    });
    btn._open = open;
  }

  /* "/" or Ctrl+K opens the search from anywhere */
  D.addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) {
      var btns = [].slice.call(D.querySelectorAll("[data-search-open]")).filter(function (b) { return b.offsetParent; });
      if (btns[0] && btns[0]._open) { e.preventDefault(); btns[0]._open(); }
    }
  });

  /* ---------- The blog page: search, type and topic ---------- */
  function initBlog(tools) {
    var T = strings(tools), sec = tools.closest(".view") || D, grid = sec.querySelector(".bt-grid");
    if (!grid) return;
    var cards = [].slice.call(grid.querySelectorAll(".card")), input = tools.querySelector(".bt-input"),
      countEl = tools.querySelector(".bt-count"), clear = tools.querySelector(".bt-clear"),
      none = sec.querySelector(".bt-none"), lang = langOf(tools), st = { q: "", type: "", topic: "" }, timer = 0, ranks = null;
    cards.forEach(function (c, i) { c._i = i; c._k = norm(c.getAttribute("data-k")); });
    tools.hidden = false;

    function press(group, value) {
      tools.querySelectorAll('[data-group="' + group + '"] .chip').forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-value") === value ? "true" : "false");
      });
    }
    function rank() {
      ranks = null;
      if (!st.q) return Promise.resolve();
      return loadIndex(lang).then(function (index) {
        ranks = {};
        search(index, st.q, "post").forEach(function (h) { if (h.e.s) ranks[h.e.s] = h.s; });
      }, function () { ranks = null; });
    }
    function apply() {
      var ws = words(st.q).map(norm), shown = [];
      cards.forEach(function (c) {
        var ok = (!st.type || c.getAttribute("data-type") === st.type) &&
          (!st.topic || (" " + c.getAttribute("data-topics") + " ").indexOf(" " + st.topic + " ") > -1);
        if (ok && ws.length) {
          if (ranks) ok = !!ranks[c.getAttribute("data-slug")];
          else ok = ws.every(function (w) { return c._k.indexOf(w) > -1; });
        }
        c.hidden = !ok;
        if (ok) shown.push(c);
      });
      /* Posts stay newest first, the order the page was built in, whatever is searched or filtered */
      var order = cards.slice().sort(function (a, b) { return a._i - b._i; });
      order.forEach(function (c) { grid.appendChild(c); });
      countEl.textContent = String(T.showing || "").replace("{n}", shown.length).replace("{total}", cards.length);
      none.hidden = shown.length > 0;
      clear.hidden = !(st.q || st.type || st.topic);
      if (/^https?:$/.test(location.protocol) && !window.KCBS_SEARCH_INDEX && history.replaceState) {
        var u = new URL(location.href);
        ["q", "type", "topic"].forEach(function (k) { st[k] ? u.searchParams.set(k, st[k]) : u.searchParams.delete(k); });
        history.replaceState(null, "", u);
      }
    }
    function set(k, v) { st[k] = v; if (k !== "q") press(k, v); if (k === "q") rank().then(apply); apply(); }

    tools.addEventListener("click", function (e) {
      var b = e.target.closest(".chip");
      if (b) {
        var g = b.closest("[data-group]").getAttribute("data-group"), v = b.getAttribute("data-value");
        set(g, st[g] === v ? "" : v);
      }
      if (e.target.closest(".bt-clear")) { input.value = ""; st.q = ""; set("type", ""); set("topic", ""); ranks = null; apply(); }
    });
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { set("q", input.value.trim()); }, 120);
    });
    input.addEventListener("focus", function () { loadIndex(lang).catch(function () {}); }, { once: true });

    function fromOutside() {
      var p = new URLSearchParams(location.search), t = null, ty = null;
      try { ty = sessionStorage.getItem("kcbs-type"); sessionStorage.removeItem("kcbs-type"); } catch (e) {}
      try { t = sessionStorage.getItem("kcbs-topic"); sessionStorage.removeItem("kcbs-topic"); } catch (e) {}
      var topic = p.get("topic") || t || "", type = p.get("type") || ty || "", q = p.get("q") || "";
      if (topic) st.topic = topic;
      if (type) st.type = type;
      if (q) { st.q = q; input.value = q; }
      press("type", st.type); press("topic", st.topic);
      rank().then(apply); apply();
    }
    fromOutside();
    /* the one-file preview shows the blog by changing the #address instead of loading a page */
    window.addEventListener("hashchange", function () {
      if (sec.matches && sec.matches(":target")) {
        var t = null; try { t = sessionStorage.getItem("kcbs-topic") || sessionStorage.getItem("kcbs-type"); } catch (e) {}
        if (t) { st.q = ""; input.value = ""; st.type = ""; st.topic = ""; fromOutside(); }
      }
    });
  }

  /* A topic on a post leads to the blog, already filtered to that topic */
  D.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-topic]");
    if (a) { try { sessionStorage.setItem("kcbs-topic", a.getAttribute("data-topic")); } catch (x) {} }
    var b = e.target.closest && e.target.closest("a[data-blog-type]");
    if (b) { try { sessionStorage.setItem("kcbs-type", b.getAttribute("data-blog-type")); } catch (x) {} }
  });

  D.querySelectorAll("[data-search-open]").forEach(initPanel);
  D.querySelectorAll("[data-blogtools]").forEach(initBlog);
})();
/* The language menu closes with Escape or a click outside it. Closed answers open for printing, then close again. */
(function(){document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;document.querySelectorAll("details.langpick[open]").forEach(function(d){d.removeAttribute("open");d.querySelector("summary").focus();});});
document.addEventListener("click",function(e){document.querySelectorAll("details.langpick[open]").forEach(function(d){if(!d.contains(e.target))d.removeAttribute("open");});});
var P=[];window.addEventListener("beforeprint",function(){P=[].slice.call(document.querySelectorAll("details.qa:not([open])")).filter(function(d){return d.getClientRects().length>0;});P.forEach(function(d){d.open=true;});});
window.addEventListener("afterprint",function(){P.forEach(function(d){d.open=false;});P=[];});})();
