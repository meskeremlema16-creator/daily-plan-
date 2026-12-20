/* =========================================================
  Daily Plan – script.js
  Sidebar pages: Dashboard, My Plan, Calendar, Statistics,
  Settings, Profile, Logout. Data is saved in localStorage.
  ========================================================= */
(function () {
    "use strict";

    var STORAGE_KEY = "dailyPlan.tasks.v1";
    var EVENTS_KEY = "dailyPlan.events.v1";
    var PROFILE_KEY = "dailyPlan.profile.v1";
    var SESSION_KEY = "dailyPlan.session.v1";
    var LOGIN_PAGE = "login.html";

    var STATUS = {
        done: { label: "Completed", next: "pending" },
        progress: { label: "In Progress", next: "done" },
        pending: { label: "Pending", next: "progress" },
    };
    var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    /* ---------- Helpers ---------- */
    var $ = function (sel, root) { return (root || document).querySelector(sel); };
    var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

    function load(key, fallback) {
        try {
            var v = JSON.parse(localStorage.getItem(key));
            return v == null ? fallback : v;
        } catch (e) { return fallback; }
    }
    function save(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
    }
    function readSession() {
        var s = load(SESSION_KEY, null);
        if (s) return s;
        try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
    }
    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }
    function formatDuration(mins) {
        var h = Math.floor(mins / 60), m = mins % 60;
        if (h && m) return h + "h " + m + "m";
        if (h) return h + "h 00m";
        return m + "m";
    }
    function durationLabel(mins) {
        if (mins % 60 === 0) { var h = mins / 60; return h + (h === 1 ? " hour" : " hours"); }
        return mins < 60 ? mins + " min" : formatDuration(mins);
    }
    function clockText(total) {
        var h = Math.floor(total / 60) % 24, m = total % 60, ap = h >= 12 ? "PM" : "AM";
        h = h % 12 || 12;
        return h + ":" + ("0" + m).slice(-2) + " " + ap;
    }
    function parseMinutes(text) {
        var hour = /(\d+(?:\.\d+)?)\s*hour/i.exec(text);
        var min = /(\d+)\s*min/i.exec(text);
        var total = 0;
        if (hour) total += Math.round(parseFloat(hour[1]) * 60);
        if (min) total += parseInt(min[1], 10);
        return total || 60;
    }
    function dayKey(y, m, d) { return y + "-" + m + "-" + d; }

    /* ---------- Elements ---------- */
    var main = $(".main");
    var dash = $(".dashboard");
    var taskList = $(".task-list");
    var statCards = $$(".stat-card");
    var searchInput = $('.search input[type="search"]');
    var modal = $("#taskModal");
    var modalForm = modal ? $("form", modal) : null;
    var taskNameInput = $("#taskName");
    var addTaskBtn = $("#addTask");
    var calendarDays = $("#calendarDays");
    var monthLabel = $(".month");
    var calendarNav = $$(".calendar-title button");
    var bellBadge = $(".bell span");
    var progressRing = $(".progress-ring");

    /* =========================================================
       STATE
       ========================================================= */
    var tasks = [];
    var sampleTasks = [];
    var events = load(EVENTS_KEY, {});
    var query = "";
    var current = "dashboard";

    function readTasksFromDOM() {
        return $$(".task", taskList).map(function (node, i) {
            var meta = $("small", node).textContent;
            var status = "pending";
            if (node.classList.contains("done")) status = "done";
            else if ($("em", node).classList.contains("progress-tag")) status = "progress";
            return {
                id: "t" + i,
                name: $("strong", node).textContent.trim(),
                meta: meta.trim(),
                minutes: parseMinutes(meta),
                status: status,
            };
        });
    }
    function saveTasks() { save(STORAGE_KEY, tasks); }
    function saveEvents() { save(EVENTS_KEY, events); }

    /* =========================================================
       PROFILE (name shown across the app)
       ========================================================= */
    function profileName() {
        var p = load(PROFILE_KEY, null);
        var s = readSession();
        return (p && p.name) || (s && s.name) || "Meskerem Lemma";
    }
    function initials(name) {
        return name.split(/\s+/).filter(Boolean).map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase() || "?";
    }
    function applyProfile() {
        var name = profileName();
        var first = name.split(/\s+/)[0];
        var h2 = $(".welcome h2");
        if (h2 && h2.firstChild) h2.firstChild.textContent = "Hello, " + first + "! ";
        var a = $(".welcome-avatar span"); if (a) a.textContent = initials(name);
        var b = $(".account-avatar"); if (b) b.textContent = initials(name);
        var c = $(".account > span:nth-child(2)"); if (c) c.textContent = name;
    }

    /* =========================================================
       DASHBOARD: task list, stats, progress
       ========================================================= */
    function createTaskElement(task) {
        var article = el("article", "task" + (task.status === "done" ? " done" : ""));
        article.dataset.id = task.id;

        var ring = el("span", "status-ring" + (task.status === "done" ? "" : " empty"));
        ring.textContent = task.status === "done" ? "✓" : "";
        ring.setAttribute("role", "button");
        ring.setAttribute("tabindex", "0");
        ring.setAttribute("aria-label", "Mark “" + task.name + "” as completed or not completed");
        ring.dataset.action = "toggle";

        var info = el("div");
        var title = el("strong"); title.textContent = task.name;
        var meta = el("small"); meta.textContent = task.meta;
        info.appendChild(title); info.appendChild(meta);

        var tag = el("em", task.status === "progress" ? "progress-tag" : "");
        tag.textContent = STATUS[task.status].label;
        tag.setAttribute("role", "button");
        tag.setAttribute("tabindex", "0");
        tag.setAttribute("title", "Click to change status");
        tag.style.cursor = "pointer";
        tag.dataset.action = "cycle";

        article.appendChild(ring); article.appendChild(info); article.appendChild(tag);
        return article;
    }

    function renderTasks() {
        if (!taskList) return;
        taskList.textContent = "";
        var q = query.trim().toLowerCase();
        var visible = tasks.filter(function (t) { return !q || t.name.toLowerCase().indexOf(q) !== -1; });
        if (!visible.length) {
            var empty = el("p", "task-empty");
            empty.style.cssText = "padding:1rem;text-align:center;opacity:.7;";
            empty.textContent = q ? "No tasks match your search." : "No tasks yet. Add your first task!";
            taskList.appendChild(empty);
        } else {
            visible.forEach(function (t) { taskList.appendChild(createTaskElement(t)); });
        }
        renderStats();
    }

    function totals() {
        var total = tasks.length;
        var completed = tasks.filter(function (t) { return t.status === "done"; }).length;
        var inProgress = tasks.filter(function (t) { return t.status === "progress"; }).length;
        var minutes = tasks.reduce(function (s, t) { return s + (t.minutes || 0); }, 0);
        var doneMinutes = tasks.reduce(function (s, t) { return s + (t.status === "done" ? t.minutes || 0 : 0); }, 0);
        return {
            total: total, completed: completed, inProgress: inProgress,
            pending: total - completed, minutes: minutes, doneMinutes: doneMinutes,
            percent: total ? Math.round((completed / total) * 100) : 0,
        };
    }

    function renderStats() {
        var t = totals();
        var values = [String(t.total), String(t.completed), formatDuration(t.minutes), t.percent + "%"];
        statCards.forEach(function (card, i) {
            var strong = $("strong", card);
            if (strong && values[i] !== undefined) strong.textContent = values[i];
        });
        if (progressRing) {
            var inner = $("strong", progressRing);
            if (inner) inner.textContent = t.percent + "%";
            progressRing.style.background = "conic-gradient(#2cc6b5 0 " + t.percent + "%, #d9e2f2 " + t.percent + "% 100%)";
        }
        var lv = $$(".legend p b");
        if (lv.length >= 3) { lv[0].textContent = t.completed; lv[1].textContent = t.pending; lv[2].textContent = t.total; }
        if (bellBadge) { bellBadge.textContent = t.pending; bellBadge.hidden = t.pending === 0; }
    }

    function refresh() {
        renderTasks();
        if (current === "plan") renderPlan();
        else if (current === "calendar") renderCalView();
        else if (current === "stats") renderStatsView();
        else if (current === "profile") renderProfile();
    }

    function applyAction(task, action) {
        if (action === "toggle") task.status = task.status === "done" ? "pending" : "done";
        else if (action === "cycle") task.status = STATUS[task.status].next;
        saveTasks();
        refresh();
    }

    if (taskList) {
        var onTask = function (target) {
            var actionEl = target.closest("[data-action]");
            if (!actionEl) return;
            var article = actionEl.closest(".task");
            var task = article && tasks.filter(function (t) { return t.id === article.dataset.id; })[0];
            if (task) applyAction(task, actionEl.dataset.action);
        };
        taskList.addEventListener("click", function (e) { onTask(e.target); });
        taskList.addEventListener("keydown", function (e) {
            if ((e.key === "Enter" || e.key === " ") && e.target.closest("[data-action]")) {
                e.preventDefault();
                onTask(e.target);
            }
        });
    }

    /* =========================================================
       EXTRA PAGES (built by script, styled by injected CSS)
       ========================================================= */
    var css = el("style");
    css.textContent = [
        "[hidden]{display:none!important}",
        ".v-view{padding-bottom:2rem}",
        ".v-head h2{font-size:1.6rem;margin:0 0 .25rem;outline:none}",
        ".v-head p{margin:0 0 1.25rem;opacity:.7}",
        ".v-card{background:#fff;color:#1b2040;border:1px solid rgba(120,130,170,.25);border-radius:1rem;padding:1.25rem;box-shadow:0 6px 24px rgba(60,50,130,.08);margin-bottom:1rem}",
        ".v-card h3{margin:0 0 .75rem;font-size:1.05rem}",
        ".v-form{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center}",
        ".v-form input,.v-form select,.v-field input{font:inherit;color:#1b2040;background:#f9faff;border:1.5px solid #dfe5f3;border-radius:.7rem;padding:.65rem .8rem;min-width:0}",
        ".v-form input[type=text]{flex:1 1 12rem}",
        ".v-form input:focus,.v-form select:focus,.v-field input:focus{outline:3px solid rgba(106,75,214,.25);border-color:#6a4bd6}",
        ".v-btn{font:inherit;font-weight:600;border:0;border-radius:.7rem;padding:.65rem 1.1rem;background:#6a4bd6;color:#fff;cursor:pointer}",
        ".v-btn:hover{background:#4a31a8}",
        ".v-btn.ghost{background:#eef0fa;color:#4a31a8}.v-btn.ghost:hover{background:#e0e4f7}",
        ".v-btn.danger{background:#fdecea;color:#b3261e}.v-btn.danger:hover{background:#f9d6d2}",
        ".v-btn:focus-visible,.v-day:focus-visible,.v-check:focus-visible,.v-chip:focus-visible,.v-del:focus-visible{outline:3px solid rgba(106,75,214,.5);outline-offset:2px}",
        ".v-filters{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}",
        ".v-filters button{font:inherit;border:1.5px solid #dfe5f3;background:#fff;color:#1b2040;border-radius:99px;padding:.4rem .95rem;cursor:pointer}",
        ".v-filters button[aria-pressed=true]{background:#6a4bd6;border-color:#6a4bd6;color:#fff}",
        ".v-row{display:flex;align-items:center;gap:.85rem;padding:.8rem 0;border-bottom:1px solid #eceff8}",
        ".v-row:last-child{border-bottom:0}",
        ".v-main{flex:1;min-width:0;display:grid}.v-main small{opacity:.65}",
        ".v-row.s-done .v-main strong{text-decoration:line-through;opacity:.6}",
        ".v-check{width:1.7rem;height:1.7rem;border-radius:50%;border:2px solid #b8c0dc;background:#fff;color:#fff;cursor:pointer;font-size:.8rem;flex:none}",
        ".v-row.s-done .v-check{background:#2cc6b5;border-color:#2cc6b5}",
        ".v-chip{font:inherit;font-size:.8rem;font-weight:600;border:0;border-radius:99px;padding:.3rem .8rem;cursor:pointer;background:#fdf0e0;color:#a35f10}",
        ".v-row.s-progress .v-chip{background:#e3f1ff;color:#1b66b3}.v-row.s-done .v-chip{background:#dcf7f3;color:#12806f}",
        ".v-del{border:0;background:transparent;color:#8a92ad;font-size:1.3rem;line-height:1;cursor:pointer;border-radius:.5rem;padding:.2rem .5rem}.v-del:hover{background:#fdecea;color:#b3261e}",
        ".v-empty{text-align:center;opacity:.65;padding:1.5rem 0}",
        ".v-cal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:.8rem}",
        ".v-cal-head strong{font-size:1.15rem}.v-cal-head div{display:flex;gap:.4rem}",
        ".v-cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem}",
        ".v-wd{text-align:center;font-size:.8rem;font-weight:600;opacity:.6;padding:.3rem 0}",
        ".v-day{position:relative;aspect-ratio:1.15;min-height:2.6rem;border:1.5px solid transparent;border-radius:.7rem;background:#f4f6fc;color:#1b2040;font:inherit;cursor:pointer}",
        ".v-day:hover{background:#e8ebfa}.v-day.muted{opacity:.4}",
        ".v-day.today{border-color:#6a4bd6;font-weight:700}",
        ".v-day.selected{background:#6a4bd6;color:#fff}",
        ".v-day.has::after{content:'';position:absolute;bottom:.3rem;left:50%;width:.4rem;height:.4rem;margin-left:-.2rem;border-radius:50%;background:#f5a04a}",
        ".v-stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr));gap:.8rem;margin-bottom:1rem}",
        ".v-stat{background:#fff;color:#1b2040;border:1px solid rgba(120,130,170,.25);border-radius:1rem;padding:1rem}",
        ".v-stat strong{display:block;font-size:1.7rem}.v-stat span{opacity:.65;font-size:.9rem}",
        ".v-bar-row{display:grid;grid-template-columns:minmax(6rem,12rem) 1fr auto;gap:.75rem;align-items:center;margin:.55rem 0;font-size:.92rem}",
        ".v-bar{height:.7rem;border-radius:99px;background:#eceff8;overflow:hidden}.v-bar span{display:block;height:100%;border-radius:inherit}",
        ".c-done{background:#2cc6b5}.c-progress{background:#70b8ff}.c-pending{background:#f5a04a}",
        ".v-field{display:grid;gap:.4rem;max-width:24rem;margin-bottom:1rem}.v-field label{font-weight:600;font-size:.9rem}",
        ".v-msg{min-height:1.3rem;margin-top:.6rem;font-size:.9rem;color:#12806f;font-weight:600}",
        ".v-actions{display:flex;flex-wrap:wrap;gap:.6rem}",
        ".v-profile{display:flex;align-items:center;gap:1.1rem;flex-wrap:wrap}",
        ".v-avatar{width:4.5rem;height:4.5rem;border-radius:50%;display:grid;place-items:center;font-size:1.5rem;font-weight:800;color:#fff;background:linear-gradient(135deg,#6a4bd6,#4b6bf0)}",
        ".v-profile h3{margin:0}.v-profile p{margin:.2rem 0 0;opacity:.7}",
        "@media(max-width:600px){.v-bar-row{grid-template-columns:1fr auto}.v-bar-row .v-bar{grid-column:1/-1;order:3}}",
    ].join("\n");
    document.head.appendChild(css);

    var views = { dashboard: dash };
    function makeView(name, title, sub) {
        var s = el("section", "v-view");
        s.id = "view-" + name;
        s.hidden = true;
        s.innerHTML = '<div class="v-head"><h2 tabindex="-1">' + title + "</h2><p>" + sub + '</p></div><div class="v-body"></div>';
        if (main) main.appendChild(s);
        views[name] = s;
        return $(".v-body", s);
    }
    var planBody = makeView("plan", "My Plan", "Add, finish and remove your tasks for today.");
    var calBody = makeView("calendar", "Calendar", "Pick a day and add notes or events for it.");
    var statsBody = makeView("stats", "Statistics", "See how your day is going.");
    var setBody = makeView("settings", "Settings", "Change your name and manage saved data.");
    var profBody = makeView("profile", "Profile", "Your account details.");

    /* ---------- My Plan ---------- */
    var planFilter = "all";
    var FILTERS = [["all", "All"], ["pending", "Pending"], ["progress", "In progress"], ["done", "Completed"]];

    planBody.innerHTML =
        '<form class="v-card v-form" id="v-add" novalidate>' +
        '<input type="text" name="name" placeholder="New task, for example: Revise Java notes" maxlength="80" aria-label="Task name" required>' +
        '<select name="mins" aria-label="Duration"><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60" selected>1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option></select>' +
        '<input type="time" name="time" aria-label="Start time (optional)">' +
        '<button class="v-btn" type="submit">Add task</button></form>' +
        '<div class="v-filters" role="group" aria-label="Filter tasks">' +
        FILTERS.map(function (f) { return '<button type="button" data-f="' + f[0] + '" aria-pressed="false">' + f[1] + "</button>"; }).join("") +
        '</div><div class="v-card" id="v-plan-list"></div>';

    function renderPlan() {
        var q = query.trim().toLowerCase();
        var items = tasks.filter(function (t) {
            return (planFilter === "all" || t.status === planFilter) && (!q || t.name.toLowerCase().indexOf(q) !== -1);
        });
        $$("[data-f]", planBody).forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.f === planFilter)); });
        $("#v-plan-list").innerHTML = items.length
            ? items.map(function (t) {
                return '<div class="v-row s-' + t.status + '" data-id="' + esc(t.id) + '">' +
                    '<button type="button" class="v-check" data-act="toggle" aria-label="Mark ' + esc(t.name) + ' as completed or not completed">' + (t.status === "done" ? "✓" : "") + "</button>" +
                    '<div class="v-main"><strong>' + esc(t.name) + "</strong><small>" + esc(t.meta) + "</small></div>" +
                    '<button type="button" class="v-chip" data-act="cycle" title="Change status">' + STATUS[t.status].label + "</button>" +
                    '<button type="button" class="v-del" data-act="delete" aria-label="Delete ' + esc(t.name) + '">×</button></div>';
            }).join("")
            : '<p class="v-empty">' + (tasks.length ? "No tasks match this filter or search." : "No tasks yet. Add your first task above.") + "</p>";
    }

    $("#v-add", planBody).addEventListener("submit", function (e) {
        e.preventDefault();
        var f = e.target;
        var name = f.name.value.trim();
        if (!name) { f.name.focus(); return; }
        var mins = parseInt(f.mins.value, 10);
        var meta = durationLabel(mins) + " • Anytime today";
        if (f.time.value) {
            var p = f.time.value.split(":");
            var start = parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
            meta = durationLabel(mins) + " • " + clockText(start) + " – " + clockText(start + mins);
        }
        tasks.push({ id: "t" + Date.now(), name: name, meta: meta, minutes: mins, status: "pending" });
        saveTasks();
        f.reset();
        f.mins.value = "60";
        refresh();
        f.name.focus();
    });

    planBody.addEventListener("click", function (e) {
        var fb = e.target.closest("[data-f]");
        if (fb) { planFilter = fb.dataset.f; renderPlan(); return; }
        var btn = e.target.closest("[data-act]");
        if (!btn) return;
        var row = btn.closest(".v-row");
        var task = row && tasks.filter(function (t) { return t.id === row.dataset.id; })[0];
        if (!task) return;
        if (btn.dataset.act === "delete") {
            tasks = tasks.filter(function (t) { return t.id !== task.id; });
            saveTasks();
            refresh();
        } else {
            applyAction(task, btn.dataset.act);
        }
    });

    /* ---------- Calendar page ---------- */
    var now = new Date();
    var calYear = now.getFullYear(), calMonth = now.getMonth();
    var calSel = dayKey(now.getFullYear(), now.getMonth(), now.getDate());

    function keyLabel(key) {
        var p = key.split("-").map(Number);
        return new Date(p[0], p[1], p[2]).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    }

    function renderCalView() {
        var first = new Date(calYear, calMonth, 1).getDay();
        var dim = new Date(calYear, calMonth + 1, 0).getDate();
        var prev = new Date(calYear, calMonth, 0).getDate();
        var cells = Math.ceil((first + dim) / 7) * 7;
        var todayKey = dayKey(now.getFullYear(), now.getMonth(), now.getDate());
        var html = '<div class="v-card"><div class="v-cal-head"><strong>' + MONTHS[calMonth] + " " + calYear + '</strong><div>' +
            '<button type="button" class="v-btn ghost" data-nav="-1" aria-label="Previous month">‹</button>' +
            '<button type="button" class="v-btn ghost" data-nav="today">Today</button>' +
            '<button type="button" class="v-btn ghost" data-nav="1" aria-label="Next month">›</button></div></div><div class="v-cal-grid">';
        ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (d) { html += '<div class="v-wd">' + d + "</div>"; });
        for (var i = 0; i < cells; i++) {
            var num, mo = calMonth, muted = false;
            if (i < first) { num = prev - first + i + 1; mo = calMonth - 1; muted = true; }
            else if (i >= first + dim) { num = i - first - dim + 1; mo = calMonth + 1; muted = true; }
            else num = i - first + 1;
            var d = new Date(calYear, mo, num);
            var key = dayKey(d.getFullYear(), d.getMonth(), d.getDate());
            var cls = "v-day" + (muted ? " muted" : "") + (key === todayKey ? " today" : "") + (key === calSel ? " selected" : "") + (events[key] && events[key].length ? " has" : "");
            html += '<button type="button" class="' + cls + '" data-key="' + key + '" aria-label="' + keyLabel(key) + (events[key] && events[key].length ? ", has events" : "") + '">' + num + "</button>";
        }
        html += "</div></div>";

        var list = events[calSel] || [];
        html += '<div class="v-card"><h3>' + keyLabel(calSel) + "</h3>" +
            (list.length
                ? list.map(function (ev) {
                    return '<div class="v-row" data-ev="' + esc(ev.id) + '"><div class="v-main"><strong>' + esc(ev.text) + '</strong></div><button type="button" class="v-del" data-evdel="' + esc(ev.id) + '" aria-label="Delete ' + esc(ev.text) + '">×</button></div>';
                }).join("")
                : '<p class="v-empty">Nothing planned for this day.</p>') +
            '<form class="v-form" id="v-ev-form" novalidate><input type="text" name="text" placeholder="Add a note or event" maxlength="100" aria-label="Event text" required><button class="v-btn" type="submit">Add event</button></form></div>';
        calBody.innerHTML = html;
    }

    calBody.addEventListener("click", function (e) {
        var nav = e.target.closest("[data-nav]");
        if (nav) {
            if (nav.dataset.nav === "today") { calYear = now.getFullYear(); calMonth = now.getMonth(); }
            else {
                calMonth += parseInt(nav.dataset.nav, 10);
                if (calMonth < 0) { calMonth = 11; calYear--; }
                if (calMonth > 11) { calMonth = 0; calYear++; }
            }
            renderCalView();
            return;
        }
        var day = e.target.closest(".v-day");
        if (day) { calSel = day.dataset.key; renderCalView(); return; }
        var del = e.target.closest("[data-evdel]");
        if (del) {
            events[calSel] = (events[calSel] || []).filter(function (x) { return x.id !== del.dataset.evdel; });
            if (!events[calSel].length) delete events[calSel];
            saveEvents();
            renderCalView();
        }
    });
    calBody.addEventListener("submit", function (e) {
        e.preventDefault();
        var input = e.target.text;
        var text = input.value.trim();
        if (!text) { input.focus(); return; }
        (events[calSel] = events[calSel] || []).push({ id: "e" + Date.now(), text: text });
        saveEvents();
        renderCalView();
        $("#v-ev-form input", calBody).focus();
    });

    /* ---------- Statistics page ---------- */
    function renderStatsView() {
        var t = totals();
        var max = tasks.reduce(function (m, x) { return Math.max(m, x.minutes || 0); }, 1);
        function bar(label, count, cls) {
            var pct = t.total ? Math.round((count / t.total) * 100) : 0;
            return '<div class="v-bar-row"><span>' + label + '</span><div class="v-bar"><span class="' + cls + '" style="width:' + pct + '%"></span></div><b>' + count + " (" + pct + "%)</b></div>";
        }
        statsBody.innerHTML =
            '<div class="v-stat-grid">' +
            '<div class="v-stat"><strong>' + t.total + "</strong><span>Total tasks</span></div>" +
            '<div class="v-stat"><strong>' + t.completed + "</strong><span>Completed</span></div>" +
            '<div class="v-stat"><strong>' + t.percent + "%</strong><span>Progress</span></div>" +
            '<div class="v-stat"><strong>' + formatDuration(t.minutes) + "</strong><span>Planned time</span></div>" +
            '<div class="v-stat"><strong>' + formatDuration(t.doneMinutes) + "</strong><span>Time finished</span></div></div>" +
            '<div class="v-card"><h3>Tasks by status</h3>' + bar("Completed", t.completed, "c-done") + bar("In progress", t.inProgress, "c-progress") + bar("Pending", t.pending - t.inProgress, "c-pending") + "</div>" +
            '<div class="v-card"><h3>Time per task</h3>' +
            (tasks.length
                ? tasks.map(function (x) {
                    return '<div class="v-bar-row"><span>' + esc(x.name) + '</span><div class="v-bar"><span class="c-' + x.status + '" style="width:' + Math.round(((x.minutes || 0) / max) * 100) + '%"></span></div><b>' + formatDuration(x.minutes || 0) + "</b></div>";
                }).join("")
                : '<p class="v-empty">Add tasks to see their time here.</p>') + "</div>";
    }

    /* ---------- Settings page ---------- */
    setBody.innerHTML =
        '<form class="v-card" id="v-name-form" novalidate><h3>Display name</h3>' +
        '<div class="v-field"><label for="v-name">Your name</label><input type="text" id="v-name" maxlength="60" autocomplete="name"></div>' +
        '<button class="v-btn" type="submit">Save name</button></form>' +
        '<div class="v-card"><h3>Saved data</h3><div class="v-actions">' +
        '<button type="button" class="v-btn ghost" data-set="restore">Restore sample tasks</button>' +
        '<button type="button" class="v-btn danger" data-set="cleartasks">Delete all tasks</button>' +
        '<button type="button" class="v-btn danger" data-set="clearevents">Delete calendar events</button></div></div>' +
        '<p class="v-msg" id="v-set-msg" role="status" aria-live="polite"></p>';

    function renderSettings() {
        $("#v-name").value = profileName();
        $("#v-set-msg").textContent = "";
    }
    setBody.addEventListener("submit", function (e) {
        e.preventDefault();
        var name = $("#v-name").value.trim();
        if (name.length < 2) { $("#v-set-msg").textContent = "Enter a name with at least 2 characters."; return; }
        save(PROFILE_KEY, { name: name });
        applyProfile();
        $("#v-set-msg").textContent = "Name saved.";
    });
    setBody.addEventListener("click", function (e) {
        var b = e.target.closest("[data-set]");
        if (!b) return;
        var msg = $("#v-set-msg");
        if (b.dataset.set === "restore") {
            if (!window.confirm("Replace your tasks with the original sample tasks?")) return;
            tasks = JSON.parse(JSON.stringify(sampleTasks));
            saveTasks(); refresh(); msg.textContent = "Sample tasks restored.";
        } else if (b.dataset.set === "cleartasks") {
            if (!window.confirm("Delete all tasks? This cannot be undone.")) return;
            tasks = []; saveTasks(); refresh(); msg.textContent = "All tasks deleted.";
        } else if (b.dataset.set === "clearevents") {
            if (!window.confirm("Delete all calendar events? This cannot be undone.")) return;
            events = {}; saveEvents(); msg.textContent = "Calendar events deleted.";
        }
    });

    /* ---------- Profile page ---------- */
    function logout() {
        try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
        try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
        window.location.href = LOGIN_PAGE;
    }
    function renderProfile() {
        var name = profileName();
        var s = readSession();
        var t = totals();
        profBody.innerHTML =
            '<div class="v-card v-profile"><div class="v-avatar" aria-hidden="true">' + esc(initials(name)) + "</div>" +
            "<div><h3>" + esc(name) + "</h3><p>" + (s && s.email ? esc(s.email) : "Not signed in") + "</p></div></div>" +
            '<div class="v-stat-grid"><div class="v-stat"><strong>' + t.completed + "/" + t.total + "</strong><span>Tasks completed</span></div>" +
            '<div class="v-stat"><strong>' + t.percent + "%</strong><span>Progress today</span></div></div>" +
            '<div class="v-actions"><button type="button" class="v-btn ghost" data-prof="settings">Edit name</button>' +
            '<button type="button" class="v-btn danger" data-prof="logout">' + (s ? "Sign out" : "Go to sign in") + "</button></div>";
    }
    profBody.addEventListener("click", function (e) {
        var b = e.target.closest("[data-prof]");
        if (!b) return;
        if (b.dataset.prof === "logout") logout(); else showView("settings");
    });

    /* =========================================================
       NAVIGATION
       ========================================================= */
    var navLinks = $$(".nav-link");
    var NAV = {
        Dashboard: "dashboard", "My Plan": "plan", Calendar: "calendar",
        Statistics: "stats", Settings: "settings", Profile: "profile", Logout: "logout",
    };
    var RENDER = { plan: renderPlan, calendar: renderCalView, stats: renderStatsView, settings: renderSettings, profile: renderProfile };

    function showView(name) {
        if (name === "logout") { logout(); return; }
        if (!views[name]) return;
        current = name;
        Object.keys(views).forEach(function (k) { if (views[k]) views[k].hidden = k !== name; });
        navLinks.forEach(function (l) {
            var label = $("span:last-child", l).textContent.trim();
            l.classList.toggle("active", NAV[label] === name);
        });
        if (RENDER[name]) RENDER[name]();
        window.scrollTo(0, 0);
        if (main && main.scrollTo) main.scrollTo(0, 0);
        var h = $("h2", views[name]);
        if (h && name !== "dashboard") h.focus({ preventScroll: true });
    }

    navLinks.forEach(function (link) {
        link.addEventListener("click", function () {
            showView(NAV[$("span:last-child", link).textContent.trim()]);
        });
    });

    // Shortcuts on the dashboard
    $$(".action-grid button").forEach(function (btn) {
        var label = $("span", btn).textContent.trim();
        if (label === "View Calendar") btn.addEventListener("click", function () { showView("calendar"); });
        else if (label === "Check Stats") btn.addEventListener("click", function () { showView("stats"); });
    });
    var viewAll = $(".today-panel .panel-header button");
    if (viewAll) viewAll.addEventListener("click", function () { planFilter = "all"; showView("plan"); });
    var bell = $(".bell");
    if (bell) bell.addEventListener("click", function () { planFilter = "pending"; showView("plan"); });
    var account = $(".account");
    if (account) account.addEventListener("click", function () { showView("profile"); });

    var focusBtn = $(".motivation > button");
    if (focusBtn) {
        focusBtn.addEventListener("click", function () {
            var next = tasks.filter(function (t) { return t.status !== "done"; })[0];
            window.alert(next ? "Next up: " + next.name + ". You can do it!" : "All tasks done. Great work today!");
        });
    }

    /* ---------- Search ---------- */
    if (searchInput) {
        searchInput.addEventListener("input", function () {
            query = searchInput.value;
            if (current !== "dashboard" && current !== "plan") showView("plan");
            else if (current === "plan") renderPlan();
            renderTasks();
        });
    }

    /* =========================================================
       ADD TASK MODAL
       ========================================================= */
    var lastFocused = null;
    function openModal() {
        if (!modal) return;
        lastFocused = document.activeElement;
        modal.hidden = false;
        if (taskNameInput) { taskNameInput.value = ""; taskNameInput.focus(); }
    }
    function closeModal() {
        if (!modal) return;
        modal.hidden = true;
        if (lastFocused && lastFocused.focus) lastFocused.focus();
    }
    if (addTaskBtn) addTaskBtn.addEventListener("click", openModal);
    if (modal) modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modal && !modal.hidden) closeModal(); });

    if (modalForm) {
        modalForm.addEventListener("submit", function (e) {
            e.preventDefault();
            var name = taskNameInput.value.trim();
            if (!name) return;
            tasks.push({ id: "t" + Date.now(), name: name, meta: durationLabel(60) + " • Anytime today", minutes: 60, status: "pending" });
            saveTasks();
            query = "";
            if (searchInput) searchInput.value = "";
            refresh();
            closeModal();
            var last = taskList && taskList.lastElementChild;
            if (last) last.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
    }

    /* =========================================================
       DASHBOARD MINI CALENDAR
       ========================================================= */
    var viewYear = now.getFullYear(), viewMonth = now.getMonth(), selectedKey = null;

    function renderCalendar() {
        if (!calendarDays) return;
        calendarDays.textContent = "";
        if (monthLabel) monthLabel.textContent = MONTHS[viewMonth] + " " + viewYear;
        var firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
        var daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        var daysInPrev = new Date(viewYear, viewMonth, 0).getDate();
        var cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
        var todayKey = dayKey(now.getFullYear(), now.getMonth(), now.getDate());

        for (var i = 0; i < cells; i++) {
            var btn = el("button", "day");
            btn.type = "button";
            var num, m = viewMonth;
            if (i < firstWeekday) { num = daysInPrev - firstWeekday + i + 1; m = viewMonth - 1; btn.classList.add("muted"); }
            else if (i >= firstWeekday + daysInMonth) { num = i - firstWeekday - daysInMonth + 1; m = viewMonth + 1; btn.classList.add("muted"); }
            else num = i - firstWeekday + 1;
            var actual = new Date(viewYear, m, num);
            var key = dayKey(actual.getFullYear(), actual.getMonth(), actual.getDate());
            btn.dataset.key = key;
            btn.textContent = num;
            btn.setAttribute("aria-label", MONTHS[actual.getMonth()] + " " + actual.getDate() + ", " + actual.getFullYear());
            if (key === todayKey) { btn.classList.add("today"); btn.setAttribute("aria-current", "date"); }
            if (key === selectedKey) btn.classList.add("selected");
            calendarDays.appendChild(btn);
        }
    }
    if (calendarDays) {
        calendarDays.addEventListener("click", function (e) {
            var btn = e.target.closest(".day");
            if (!btn) return;
            selectedKey = btn.dataset.key;
            $$(".day.selected", calendarDays).forEach(function (d) { d.classList.remove("selected"); });
            btn.classList.add("selected");
        });
    }
    if (calendarNav.length >= 2) {
        calendarNav[0].addEventListener("click", function () { viewMonth--; if (viewMonth < 0) { viewMonth = 11; viewYear--; } renderCalendar(); });
        calendarNav[1].addEventListener("click", function () { viewMonth++; if (viewMonth > 11) { viewMonth = 0; viewYear++; } renderCalendar(); });
    }

    function renderDate() {
        var d = new Date();
        var strong = $(".date-card strong"), small = $(".date-card small");
        if (strong) strong.textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
        if (small) {
            var h = d.getHours();
            small.textContent = (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening") + "! " +
                d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
        }
        // A new day has started: move "today" everywhere without needing a refresh
        if (d.toDateString() !== now.toDateString()) {
            var wasToday = calSel === dayKey(now.getFullYear(), now.getMonth(), now.getDate());
            now = d;
            if (wasToday) { calSel = dayKey(d.getFullYear(), d.getMonth(), d.getDate()); calYear = d.getFullYear(); calMonth = d.getMonth(); }
            viewYear = d.getFullYear(); viewMonth = d.getMonth();
            renderCalendar();
            if (current === "calendar") renderCalView();
        }
    }

    /* =========================================================
       INIT
       ========================================================= */
    sampleTasks = readTasksFromDOM();
    var saved = load(STORAGE_KEY, null);
    tasks = Array.isArray(saved) ? saved : JSON.parse(JSON.stringify(sampleTasks));
    applyProfile();
    renderDate();
    renderCalendar();
    renderTasks();

    /* Live clock: refresh the date card every 20 seconds and when the tab is shown again */
    window.setInterval(renderDate, 20000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) renderDate(); });

    /* Date card opens the Calendar page on today's date */
    var dateCard = $(".date-card");
    if (dateCard) {
        var openToday = function () {
            var t = new Date();
            calYear = t.getFullYear(); calMonth = t.getMonth();
            calSel = dayKey(t.getFullYear(), t.getMonth(), t.getDate());
            showView("calendar");
        };
        dateCard.setAttribute("role", "button");
        dateCard.setAttribute("tabindex", "0");
        dateCard.setAttribute("title", "Open calendar");
        dateCard.addEventListener("click", openToday);
        dateCard.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openToday(); }
        });
    }
})();