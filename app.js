// app.js
(() => {
  const STORAGE_KEY = "itinerary_hub_v2_single_user";

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function loadState() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const p = JSON.parse(raw);
        return { votes: p.votes || {} }; // votes: { activityId: number(1..10) }
      } catch (_) {}
    }
    return { votes: {} };
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getAllActivities() {
    const out = [];
    for (const d of window.ITINERARY_DATA.destinations) {
      for (const a of d.activities) out.push({ ...a, destId: d.id, destName: d.name });
    }
    return out;
  }

  function overallStats(state) {
    const acts = getAllActivities();
    const total = acts.length;
    const voted = acts.filter((a) => (state.votes[a.id] || 0) > 0).length;
    const percent = total ? Math.round((voted / total) * 100) : 0;
    return { total, voted, percent };
  }

  function setSliderVisual(slider) {
    const max = Number(slider.max || 10);
    const val = Number(slider.value || 0);
    const pct = max ? (val / max) * 100 : 0;
    slider.style.setProperty("--value", `${pct}%`);
    if (val > 0) slider.classList.add("slider-filled");
    else slider.classList.remove("slider-filled");
  }

  function toast(msg) {
    const el = document.createElement("div");
    el.className =
      "fixed left-1/2 top-6 -translate-x-1/2 z-[9999] bg-slate-900/90 text-white text-sm font-semibold px-4 py-2 rounded-full shadow-lg backdrop-blur";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }

  // ---- FAST IMAGE SLIDER (snap carousel + dots + arrows + lazy + prefetch next) ----
  function makeSlider(images, activityId) {
    const safe = (images || []).filter(Boolean);
    const imgId = (i) => `img-${activityId}-${i}`;

    const dots = safe
      .map(
        (_, i) => `
        <button class="dot size-2.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/40"}" data-i="${i}" aria-label="Go to image ${i + 1}"></button>
      `
      )
      .join("");

    const slides = safe
      .map(
        (src, i) => `
        <div class="snap-start shrink-0 w-full h-48 relative">
          <img
            id="${imgId(i)}"
            src="${src}"
            loading="${i === 0 ? "eager" : "lazy"}"
            decoding="async"
            class="w-full h-48 object-cover"
            alt=""
          />
        </div>
      `
      )
      .join("");

    return `
      <div class="relative w-full h-48 bg-slate-200 overflow-hidden">
        <div class="carousel flex w-full h-48 overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar" data-activity="${activityId}">
          ${slides}
        </div>

        <button class="prev absolute left-2 top-1/2 -translate-y-1/2 size-9 rounded-full bg-black/30 hover:bg-black/40 text-white flex items-center justify-center"
          data-activity="${activityId}" aria-label="Previous image">
          <span class="material-symbols-outlined text-[20px]">chevron_left</span>
        </button>
        <button class="next absolute right-2 top-1/2 -translate-y-1/2 size-9 rounded-full bg-black/30 hover:bg-black/40 text-white flex items-center justify-center"
          data-activity="${activityId}" aria-label="Next image">
          <span class="material-symbols-outlined text-[20px]">chevron_right</span>
        </button>

        <div class="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-2">${dots}</div>
      </div>
    `;
  }

  function initSliderBehaviors(root) {
    // Update dots based on scroll position; prefetch next image
    root.querySelectorAll(".carousel").forEach((carousel) => {
      const activityId = carousel.getAttribute("data-activity");
      const dots = root.querySelectorAll(`.dot[data-i][data-activity="${activityId}"]`); // (not used; we use closest container)
    });

    // Make dots clickable
    root.querySelectorAll(".dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        const i = Number(dot.getAttribute("data-i"));
        const card = dot.closest("[data-activity-card]");
        const carousel = card.querySelector(".carousel");
        const w = carousel.clientWidth;
        carousel.scrollTo({ left: i * w, behavior: "smooth" });
      });
    });

    // Prev/Next
    root.querySelectorAll("button.prev, button.next").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-activity-card]");
        const carousel = card.querySelector(".carousel");
        const w = carousel.clientWidth;
        const dir = btn.classList.contains("next") ? 1 : -1;
        const target = Math.round(carousel.scrollLeft / w) + dir;
        const clamped = Math.max(0, Math.min(target, carousel.children.length - 1));
        carousel.scrollTo({ left: clamped * w, behavior: "smooth" });
      });
    });

    // Scroll → dots + prefetch next image
    root.querySelectorAll(".carousel").forEach((carousel) => {
      const card = carousel.closest("[data-activity-card]");
      const dotsWrap = card.querySelectorAll(".dot");
      const imgs = Array.from(carousel.querySelectorAll("img"));

      function setActiveDot(idx) {
        dotsWrap.forEach((d, i) => {
          d.classList.toggle("bg-white", i === idx);
          d.classList.toggle("bg-white/40", i !== idx);
        });
      }

      function prefetch(idx) {
        const next = imgs[idx + 1];
        if (!next) return;
        // Hint browser: decode soon
        if (next.decode) next.decode().catch(() => {});
      }

      let ticking = false;
      carousel.addEventListener("scroll", () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          const w = carousel.clientWidth || 1;
          const idx = Math.round(carousel.scrollLeft / w);
          setActiveDot(idx);
          prefetch(idx);
          ticking = false;
        });
      });
    });
  }

  function exportCSV(state) {
    const acts = getAllActivities();
    const rows = acts.map((a) => ({
      destination: a.destName,
      area: a.area || "",
      activity: a.name,
      vote: state.votes[a.id],
    }));

    const header = ["destination", "area", "activity", "vote"];
    const csvLines = [
      header.join(","),
      ...rows.map((r) =>
        header
          .map((k) => {
            const s = String(r[k] ?? "");
            // CSV escape
            if (/[,"\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
            return s;
          })
          .join(",")
      ),
    ];

    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "philippines-itinerary-votes.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------- Dashboard ----------
  function initDashboard() {
    const state = loadState();
	
	// Set destination card background images from data.js
document.querySelectorAll("[data-dest-bg]").forEach((el) => {
  const destId = el.getAttribute("data-dest-bg");
  const dest = window.ITINERARY_DATA.destinations.find((d) => d.id === destId);
  if (!dest) return;

  // Use local optimized card image
  el.style.backgroundImage = `url("${dest.cardImage}")`;
});


    // Header text
    const dateEl = document.getElementById("tripDateRange");
    const titleEl = document.getElementById("tripTitle");
    if (dateEl) dateEl.textContent = window.ITINERARY_DATA.trip.dateRange;
    if (titleEl) titleEl.textContent = window.ITINERARY_DATA.trip.title;

    // Progress widget
    const stats = overallStats(state);
    const pctEl = document.getElementById("progressPercent");
    const barEl = document.getElementById("progressBar");
    const countEl = document.getElementById("progressCount");
    if (pctEl) pctEl.textContent = `${stats.percent}%`;
    if (barEl) barEl.style.width = `${stats.percent}%`;
    if (countEl) countEl.textContent = `${stats.voted}/${stats.total} Activities Voted`;

    // Export CSV button gating
    const exportBtn = document.getElementById("exportCsvBtn");
    if (exportBtn) {
      const ready = stats.voted === stats.total && stats.total > 0;
      exportBtn.disabled = !ready;
      exportBtn.classList.toggle("opacity-50", !ready);
      exportBtn.classList.toggle("cursor-not-allowed", !ready);
      exportBtn.addEventListener("click", () => {
        if (!ready) {
          toast("Finish voting ALL activities to export CSV.");
          return;
        }
        exportCSV(state);
      });
    }

    // Destination cards click
    document.querySelectorAll("[data-destination]").forEach((card) => {
      const destId = card.getAttribute("data-destination");
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      const go = () => (window.location.href = `place.html?dest=${encodeURIComponent(destId)}`);
      card.addEventListener("click", go);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") go();
      });

      // counts
      const dest = window.ITINERARY_DATA.destinations.find((d) => d.id === destId);
      if (!dest) return;
      const countNode = document.getElementById(`destCount-${destId}`);
      if (countNode) countNode.textContent = `${dest.activities.length} Activities`;
    });
  }

  // ---------- Place ----------
  function initPlace() {
    const state = loadState();
    const params = new URLSearchParams(window.location.search);
    const destId = params.get("dest") || "bohol";
    const dest = window.ITINERARY_DATA.destinations.find((d) => d.id === destId);

    if (!dest) {
      toast("Unknown destination");
      window.location.href = "index.html";
      return;
    }

    document.title = `${dest.name} Activities`;

    const hero = document.getElementById("placeHero");
    const title = document.getElementById("placeTitle");
    const sub = document.getElementById("placeSub");
    if (hero) hero.style.backgroundImage = `url("${dest.heroImage}")`;
    if (title) title.textContent = dest.name;
    if (sub) sub.textContent = `${dest.activities.length} activities available. Rate each 1–10.`;

    const back = document.getElementById("backBtn");
    if (back) back.addEventListener("click", () => (window.location.href = "index.html"));

    const list = document.getElementById("activitiesList");

    function updateFooter() {
      const stats = overallStats(state);
      const footerText = document.getElementById("footerProgressText");
      const exportBtn = document.getElementById("footerExportBtn");
      if (footerText) footerText.textContent = `${stats.voted}/${stats.total} total activities voted`;
      if (exportBtn) {
        const ready = stats.voted === stats.total && stats.total > 0;
        exportBtn.disabled = !ready;
        exportBtn.classList.toggle("opacity-50", !ready);
        exportBtn.classList.toggle("cursor-not-allowed", !ready);
      }
    }

    function render() {
      if (!list) return;
      list.innerHTML = "";

      // Group by area
      const byArea = new Map();
      for (const a of dest.activities) {
        const key = a.area || dest.name;
        if (!byArea.has(key)) byArea.set(key, []);
        byArea.get(key).push(a);
      }

      for (const [area, acts] of byArea.entries()) {
        list.insertAdjacentHTML(
          "beforeend",
          `
          <div class="pt-2">
            <div class="flex items-center justify-between mb-3">
              <h3 class="text-slate-900 dark:text-white text-base font-extrabold tracking-tight">${area}</h3>
              <span class="text-xs font-bold text-slate-500 dark:text-slate-400">${acts.length} items</span>
            </div>
          </div>
        `
        );

        for (const a of acts) {
          const v = state.votes[a.id] || 0;

          const sliderHtml = makeSlider(a.images || [], a.id);

          list.insertAdjacentHTML(
            "beforeend",
            `
            <div data-activity-card class="group flex flex-col bg-white dark:bg-slate-800 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border border-slate-100 dark:border-slate-700 overflow-hidden mb-5">

              ${sliderHtml}

              <div class="p-4 flex flex-col gap-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <h3 class="text-slate-900 dark:text-white text-lg font-bold leading-tight">${a.name}</h3>
                    <div class="mt-1 text-xs font-bold text-slate-500 dark:text-slate-400">⭐ ${a.rating.toFixed(1)}</div>
                  </div>
                  <button class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-xs font-bold"
                    data-clear="${a.id}">
                    Clear
                  </button>
                </div>

                <p class="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
  ${a.ai || ""}
</p>

${a.review ? `
  <p class="text-slate-500 dark:text-slate-400 text-sm italic leading-relaxed">
    ${a.review}
  </p>
` : ""}


                <div class="pt-3 mt-1 border-t border-slate-100 dark:border-slate-700">
                  <div class="flex justify-between items-center mb-2">
                    <span class="text-xs font-semibold ${v > 0 ? "text-slate-600 dark:text-slate-300" : "text-slate-400 dark:text-slate-500"}">
                      Your vote (1–10)
                    </span>
                    <span class="text-sm font-bold ${v > 0 ? "text-primary" : "text-slate-400 dark:text-slate-500"}" data-vote-display="${a.id}">
                      ${v > 0 ? `${v}/10` : "—"}
                    </span>
                  </div>

                  <div class="relative w-full h-4 flex items-center ${v > 0 ? "" : "opacity-80 hover:opacity-100"} transition-opacity">
                    <input
                      class="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer vote-slider"
                      type="range" min="0" max="10" step="1"
                      value="${v}"
                      data-activity-id="${a.id}"
                    />
                  </div>

                  <div class="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    Tip: set to <b>0</b> = not decided yet.
                  </div>
                </div>
              </div>
            </div>
          `
          );
        }
      }

      // slider behaviors (dots/arrows/prefetch)
      initSliderBehaviors(list);

      // vote sliders
      list.querySelectorAll("input.vote-slider").forEach((slider) => {
        setSliderVisual(slider);

        slider.addEventListener("input", () => {
          setSliderVisual(slider);
          const id = slider.getAttribute("data-activity-id");
          const val = Number(slider.value || 0);
          const display = list.querySelector(`[data-vote-display="${id}"]`);
          if (display) display.textContent = val > 0 ? `${val}/10` : "—";
        });

        slider.addEventListener("change", () => {
          const id = slider.getAttribute("data-activity-id");
          const val = clamp(Number(slider.value || 0), 0, 10);
          state.votes[id] = val;
          saveState(state);
          updateFooter();
        });
      });

      // clear buttons
      list.querySelectorAll("[data-clear]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-clear");
          state.votes[id] = 0;
          saveState(state);
          toast("Cleared");
          render();
          updateFooter();
        });
      });

      updateFooter();
    }

    render();

    // Footer export (overall gating)
    const exportBtn = document.getElementById("footerExportBtn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const stats = overallStats(state);
        const ready = stats.voted === stats.total && stats.total > 0;
        if (!ready) {
          toast("Finish voting ALL activities to export CSV.");
          return;
        }
        exportCSV(state);
      });
    }
  }

  // ---------- Theme ----------
  function initTheme() {
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      document.documentElement.classList.add("dark");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    const page = document.body?.dataset?.page;
    if (page === "dashboard") initDashboard();
    if (page === "place") initPlace();
  });
})();
