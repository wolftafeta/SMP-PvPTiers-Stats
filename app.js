/* PvPTiers stats site – reads data/snapshot.json written by the bot. No build step, no framework. */
(function () {
  "use strict";
  var DATA_URL = "data/snapshot.json";
  var TIER_ORDER = ["HT1", "LT1", "HT2", "LT2", "HT3", "LT3"];
  var snap = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") e.className = attrs[k];
      else if (k === "text") e.textContent = attrs[k];
      else if (k === "html") e.innerHTML = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function fmt(n) { return Number.isInteger(n) ? String(n) : String(Math.round(n * 2) / 2); }
  function headUrl(p) { return p.uuid ? "https://minotar.net/helm/" + p.uuid.replace(/-/g, "") + "/64.png" : "https://minotar.net/helm/" + encodeURIComponent(p.ign) + "/64.png"; }
  function tierRank(t) { var i = TIER_ORDER.indexOf(t); return i < 0 ? 99 : i; }
  function ago(iso) {
    if (!iso) return "";
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return Math.round(s / 86400) + " d ago";
  }
  function date(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : ""; }
  function warnClass(w, max) {
    if (w >= max) return "warn-3";
    if (w >= max - 1) return "warn-2";
    if (w > 0) return "warn-1";
    return "warn-0";
  }
  function playerCell(p) {
    return el("div", { class: "player" }, [
      el("img", { class: "head", src: headUrl(p), alt: "", loading: "lazy" }),
      el("strong", { text: p.ign }),
      p.retired ? el("span", { class: "muted", text: "retired" }) : null
    ]);
  }
  function tierBadge(t) { return el("span", { class: "tier " + (t || ""), text: t || "?" }); }

  // ---------------------------------------------------------------- tabs
  document.querySelectorAll(".tab").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
      document.querySelectorAll(".panel").forEach(function (p) { p.classList.toggle("active", p.id === "tab-" + b.dataset.tab); });
      try { localStorage.setItem("tab", b.dataset.tab); } catch (e) { /* ignore */ }
    });
  });
  try { var saved = localStorage.getItem("tab"); if (saved) { var sb = $('.tab[data-tab="' + saved + '"]'); if (sb) sb.click(); } } catch (e) { /* ignore */ }

  // ---------------------------------------------------------------- warns
  function renderWarns() {
    var max = snap.rules.demotion_warns, maxD = snap.rules.max_defenses;
    var showRetired = $("#warns-retired").checked;
    var rows = snap.players.filter(function (p) {
      return snap.rules.warn_tiers.indexOf(p.tier) >= 0 && (showRetired || !p.retired);
    }).sort(function (a, b) { return tierRank(a.tier) - tierRank(b.tier) || b.warns - a.warns || a.ign.localeCompare(b.ign); });
    var tb = $("#warns-table tbody"); tb.innerHTML = "";
    rows.forEach(function (p) {
      var tr = el("tr", { class: "clickable" + (p.retired ? " retired" : "") }, [
        el("td", null, [playerCell(p)]),
        el("td", null, [tierBadge(p.tier)]),
        el("td", { class: "num " + warnClass(p.warns, max) }, [
          fmt(p.warns) + " / " + fmt(max),
          p.pending_warns ? el("span", { class: "pending", text: " +" + fmt(p.pending_warns) + " pending" }) : null
        ]),
        el("td", { class: "num", text: fmt(p.defenses) + " / " + fmt(maxD) }),
        el("td", { class: "num muted", text: p.warns_record.wins + "W – " + p.warns_record.losses + "L" })
      ]);
      tr.addEventListener("click", function () { openPlayer(p); });
      tb.appendChild(tr);
    });
    $("#warns-count").textContent = rows.length + " players";
    if (!rows.length) tb.appendChild(el("tr", null, [el("td", { colspan: "5", class: "empty", text: "nobody yet" })]));
  }
  $("#warns-retired").addEventListener("change", renderWarns);

  // ---------------------------------------------------------------- points
  function renderPoints() {
    var rows = snap.players.filter(function (p) { return p.total_points > 0 || p.points_record.wins + p.points_record.losses > 0; })
      .sort(function (a, b) { return b.points - a.points || b.total_points - a.total_points || a.ign.localeCompare(b.ign); });
    var tb = $("#points-table tbody"); tb.innerHTML = "";
    rows.forEach(function (p, i) {
      var r = p.points_record, n = r.wins + r.losses;
      var tr = el("tr", { class: "clickable" }, [
        el("td", { class: "muted", text: String(i + 1) }),
        el("td", null, [playerCell(p)]),
        el("td", { class: "num", html: "<strong>" + p.points + "</strong>" }),
        el("td", { class: "num muted", text: String(p.points_spent) }),
        el("td", { class: "num", text: String(p.total_points) }),
        el("td", { class: "num muted", text: r.wins + "W – " + r.losses + "L" + (n ? " · " + Math.round(100 * r.wins / n) + "%" : "") })
      ]);
      tr.addEventListener("click", function () { openPlayer(p); });
      tb.appendChild(tr);
    });
    $("#points-count").textContent = rows.length + " HT3 testers";
  }

  // ---------------------------------------------------------------- players
  function renderPlayers() {
    var q = ($("#search").value || "").trim().toLowerCase();
    var list = $("#player-list"); list.innerHTML = "";
    snap.players.filter(function (p) { return !q || p.ign.toLowerCase().indexOf(q) >= 0; })
      .sort(function (a, b) { return tierRank(a.tier) - tierRank(b.tier) || a.ign.localeCompare(b.ign); })
      .forEach(function (p) {
        var meta = [];
        if (snap.rules.warn_tiers.indexOf(p.tier) >= 0) meta.push(fmt(p.warns) + "W / " + fmt(p.defenses) + "D");
        if (p.total_points) meta.push(p.points + " pts");
        var c = el("div", { class: "card" + (p.retired ? " retired" : "") }, [
          el("div", { class: "player" }, [el("img", { class: "head", src: headUrl(p), alt: "", loading: "lazy" }), el("strong", { text: p.ign }), tierBadge(p.tier)]),
          el("div", { class: "meta", text: meta.join(" · ") || "no record yet" })
        ]);
        c.addEventListener("click", function () { openPlayer(p); });
        list.appendChild(c);
      });
    if (!list.children.length) list.appendChild(el("div", { class: "empty", text: "no player matches" }));
  }
  $("#search").addEventListener("input", renderPlayers);

  // ---------------------------------------------------------------- events
  function renderEvents() {
    var ul = $("#events"); ul.innerHTML = "";
    snap.events.forEach(function (e) {
      ul.appendChild(el("li", { class: e.undone ? "undone" : "" }, [
        el("time", { text: date(e.at), datetime: e.at || "" }),
        el("span", { class: "kind", text: e.kind.replace("test:", "").replace("manual:", "") }),
        el("span", { text: (e.summary || "").replace(/\*/g, "") })
      ]));
    });
    if (!snap.events.length) ul.appendChild(el("li", { class: "empty", text: "nothing yet" }));
  }

  // ---------------------------------------------------------------- player modal
  function fightLine(f) {
    var parts = [el("span", { class: "score", text: f.score }), el("span", { class: f.won ? "W" : "L", text: f.won ? "W" : "L" })];
    if (f.opponent) parts.push(el("span", { text: "vs " + f.opponent + (f.opponent_tier ? " (" + f.opponent_tier + ")" : "") }));
    if (f.kind === "points") parts.push(el("span", { class: "delta", text: "+" + f.points_delta + " pts" }));
    else if (f.own_test) parts.push(el("span", { class: "muted", text: "own test" }));
    else {
      var d = [];
      if (f.warns_delta) d.push((f.warns_delta > 0 ? "+" : "") + fmt(f.warns_delta) + "W");
      if (f.defenses_delta) d.push((f.defenses_delta > 0 ? "+" : "") + fmt(f.defenses_delta) + "D");
      parts.push(el("span", { class: "delta", text: d.join(" ") || "±0" }));
      if (f.pending) parts.push(el("span", { class: "pending", text: "pending" }));
    }
    if (f.at) parts.push(el("span", { class: "muted", text: date(f.at) }));
    if (f.link) parts.push(el("a", { href: f.link, target: "_blank", rel: "noopener", text: "↗" }));
    return el("li", null, parts);
  }
  function openPlayer(p) {
    var body = $("#modal-body"); body.innerHTML = "";
    body.appendChild(el("h2", null, [el("img", { class: "head", src: headUrl(p), alt: "" }), p.ign, tierBadge(p.tier), p.retired ? el("span", { class: "muted", text: "retired" }) : null]));
    if (p.uuid) body.appendChild(el("div", null, [el("code", { text: p.uuid })]));
    var stats = el("div", { class: "stats" });
    function stat(label, value) { stats.appendChild(el("div", { class: "stat" }, [el("div", { class: "label", text: label }), el("div", { class: "value", text: value })])); }
    if (snap.rules.warn_tiers.indexOf(p.tier) >= 0 || p.warns || p.defenses) {
      stat("Warns", fmt(p.warns) + " / " + fmt(snap.rules.demotion_warns) + (p.pending_warns ? " (+" + fmt(p.pending_warns) + ")" : ""));
      stat("Defenses", fmt(p.defenses) + " / " + fmt(snap.rules.max_defenses));
    }
    stat("HT3 points", p.points + " left");
    stat("Spent / total", p.points_spent + " / " + p.total_points);
    body.appendChild(stats);
    var wf = p.fights.filter(function (f) { return f.kind === "warns"; }).reverse();
    var pf = p.fights.filter(function (f) { return f.kind === "points"; }).reverse();
    if (wf.length) { body.appendChild(el("h3", { text: "Warns & defenses fights (" + wf.length + ")" })); body.appendChild(el("ul", { class: "fights" }, wf.map(fightLine))); }
    if (pf.length) { body.appendChild(el("h3", { text: "HT3 points fights (" + pf.length + ")" })); body.appendChild(el("ul", { class: "fights" }, pf.map(fightLine))); }
    if (p.purchases.length) {
      body.appendChild(el("h3", { text: "Shop" }));
      body.appendChild(el("ul", { class: "fights" }, p.purchases.slice().reverse().map(function (x) {
        return el("li", null, [el("span", { class: "delta", text: "−" + x.amount }), el("span", { text: x.item }), el("span", { class: "muted", text: date(x.at) })]);
      })));
    }
    if (p.notes) body.appendChild(el("p", { class: "muted", text: "📝 " + p.notes }));
    $("#modal").hidden = false;
  }
  $("#modal-close").addEventListener("click", function () { $("#modal").hidden = true; });
  $("#modal").addEventListener("click", function (e) { if (e.target === $("#modal")) $("#modal").hidden = true; });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") $("#modal").hidden = true; });

  // ---------------------------------------------------------------- load
  function render() { renderWarns(); renderPoints(); renderPlayers(); renderEvents(); $("#updated").textContent = "updated " + ago(snap.generated_at) + " · " + snap.players.length + " players"; }
  function load() {
    fetch(DATA_URL + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { snap = d; render(); })
      .catch(function (e) { $("#updated").textContent = "could not load data (" + e.message + ")"; });
  }
  load();
  setInterval(load, 120000);
})();
