const STORAGE_KEY = "focusgrid_state_v2";
const PRO_STORAGE_KEY = "focusgrid_pro";
const PAYMENT_LINK_URL = "https://rzp.io/l/focusgrid-pro"; // Replace with your live Razorpay / Gumroad / Lemon Squeezy link
const VALID_KEYS = ["FG-PRO-2026-DEMO", "FG-PRO-2026-BETA", "FOCUS-PRO-2026"];
const FREE_HABIT_LIMIT = 3;
const FREE_ACTIVE_TASK_LIMIT = 5;
const PRO_THEMES = new Set(["matcha", "sunset"]);
const RING_CIRCUMFERENCE = 2 * Math.PI * 96;
const DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const todayIndex = () => (new Date().getDay() + 6) % 7;

let isPro = localStorage.getItem(PRO_STORAGE_KEY) === "true";

function isValidLicenseKey(rawKey) {
  const key = String(rawKey || "").trim().toUpperCase();
  if (!key) return false;
  if (VALID_KEYS.includes(key)) return true;
  return /^FG-PRO-2026-[A-Z0-9]{4}$/.test(key);
}

function syncProUI() {
  const headerBadge = document.getElementById("pro-header-badge");
  const rainLock = document.getElementById("rain-lock");
  const optMatcha = document.getElementById("opt-matcha");
  const optSunset = document.getElementById("opt-sunset");
  const btnPricing = document.getElementById("btn-pricing");

  if (headerBadge) {
    headerBadge.classList.toggle("hidden", !isPro);
    headerBadge.hidden = !isPro;
    headerBadge.style.display = isPro ? "inline-flex" : "none";
  }
  if (rainLock) rainLock.classList.toggle("hidden", isPro);
  if (optMatcha) optMatcha.textContent = isPro ? "🍵 Matcha" : "🍵 Matcha (PRO)";
  if (optSunset) optSunset.textContent = isPro ? "🌅 Sunset" : "🌅 Sunset (PRO)";
  if (btnPricing) btnPricing.textContent = isPro ? "Pro Active" : "Upgrade to Pro";

  const buyMonthly = document.getElementById("btn-buy-monthly");
  const buyPro = document.getElementById("btn-buy-pro");
  if (buyMonthly) buyMonthly.href = PAYMENT_LINK_URL;
  if (buyPro) buyPro.href = PAYMENT_LINK_URL;
}

function defaultState() {
  const t = todayIndex();
  return {
    theme: "light",
    focusMin: 25,
    shortMin: 5,
    longMin: 15,
    dailyGoal: 120,
    focusMinutesToday: 50,
    sessionsToday: 2,
    weeklyMinutes: [65, 90, 45, 110, 75, 40, 50].map((v, i) => (i === t ? 50 : v)),
    tasks: [
      { id: crypto.randomUUID(), text: "Finish chapter 3 notes", done: true },
      { id: crypto.randomUUID(), text: "Practice 20 quiz questions", done: false },
      { id: crypto.randomUUID(), text: "Review flashcards before bed", done: false },
    ],
    habits: [
      { id: crypto.randomUUID(), name: "Deep study (2+ hrs)", days: [true, true, true, true, false, false, false] },
      { id: crypto.randomUUID(), name: "No phone first 30m", days: [true, true, false, true, true, false, false] },
      { id: crypto.randomUUID(), name: "Read 20 pages", days: [true, false, true, true, false, false, false] },
    ],
  };
}

let state = loadState();
let taskFilter = "all";

function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("focusgrid_state_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...base,
        ...parsed,
        weeklyMinutes:
          Array.isArray(parsed.weeklyMinutes) && parsed.weeklyMinutes.length === 7
            ? parsed.weeklyMinutes
            : base.weeklyMinutes,
        tasks: Array.isArray(parsed.tasks) && parsed.tasks.length > 0 ? parsed.tasks : base.tasks,
        habits: Array.isArray(parsed.habits) && parsed.habits.length > 0 ? parsed.habits : base.habits,
      };
    }
  } catch (_) {}
  return base;
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2300);
}

/* Theme */
const themeSelect = document.getElementById("theme-select");
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeSelect.value = theme;
}
themeSelect.addEventListener("change", () => {
  const chosen = themeSelect.value;
  if (!isPro && PRO_THEMES.has(chosen)) {
    themeSelect.value = state.theme;
    openPricing("Matcha & Sunset themes are Pro features. Upgrade or enter your license key to unlock!");
    return;
  }
  state.theme = chosen;
  applyTheme(state.theme);
  saveState();
});

/* Timer Logic */
let mode = "focus";
let totalSeconds = state.focusMin * 60;
let remainingSeconds = totalSeconds;
let timerInterval = null;

const timerText = document.getElementById("timer-text");
const timerLabel = document.getElementById("timer-label");
const timerBadge = document.getElementById("timer-status-badge");
const ringProgress = document.getElementById("ring-progress");
const btnStart = document.getElementById("btn-start");

const MODE_LABELS = {
  focus: "Deep Focus",
  short: "Short Break",
  long: "Long Break",
};

function modeDuration(m) {
  if (m === "short") return state.shortMin;
  if (m === "long") return state.longMin;
  return state.focusMin;
}

function syncModeTabs() {
  document.getElementById("tab-focus").textContent = `Focus (${state.focusMin}m)`;
  document.getElementById("tab-short").textContent = `Short (${state.shortMin}m)`;
  document.getElementById("tab-long").textContent = `Long (${state.longMin}m)`;
  document.getElementById("btn-log-session").textContent = `+ Log ${state.focusMin}m`;
}

function updateTimerUI() {
  const m = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const s = String(remainingSeconds % 60).padStart(2, "0");
  timerText.textContent = `${m}:${s}`;
  timerLabel.textContent = MODE_LABELS[mode];
  const ratio = 1 - remainingSeconds / Math.max(1, totalSeconds);
  ringProgress.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - ratio);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  btnStart.textContent = "Start";
  timerBadge.textContent = "Paused";
}

function toggleTimer() {
  if (timerInterval) {
    stopTimer();
    return;
  }
  btnStart.textContent = "Pause";
  timerBadge.textContent = "Running";
  timerInterval = setInterval(() => {
    remainingSeconds -= 1;
    if (remainingSeconds <= 0) {
      remainingSeconds = 0;
      stopTimer();
      timerBadge.textContent = "Done!";
      playChime();
      if (mode === "focus") {
        logFocusMinutes(modeDuration("focus"));
      } else {
        showToast("Break finished — ready for deep focus!");
      }
      remainingSeconds = totalSeconds;
    }
    updateTimerUI();
  }, 1000);
}

function logFocusMinutes(mins) {
  const t = todayIndex();
  state.focusMinutesToday += mins;
  state.sessionsToday += 1;
  state.weeklyMinutes[t] = (state.weeklyMinutes[t] || 0) + mins;
  saveState();
  renderStatsAndChart();
  showToast(`Logged +${mins} min focus session!`);
}

btnStart.addEventListener("click", toggleTimer);

document.getElementById("btn-reset").addEventListener("click", () => {
  stopTimer();
  remainingSeconds = totalSeconds;
  timerBadge.textContent = "Ready";
  updateTimerUI();
});

document.getElementById("btn-log-session").addEventListener("click", () => {
  logFocusMinutes(state.focusMin);
});

document.querySelectorAll(".mode-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".mode-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    stopTimer();
    mode = tab.dataset.mode;
    totalSeconds = modeDuration(mode) * 60;
    remainingSeconds = totalSeconds;
    timerBadge.textContent = "Ready";
    updateTimerUI();
  });
});

document.addEventListener("keydown", (e) => {
  if (e.code !== "Space") return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  e.preventDefault();
  toggleTimer();
});

/* Web Audio Ambient Sound Generator ($0, zero audio files) */
let audioCtx = null;
let noiseNode = null;
let gainNode = null;
let currentSound = "off";

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function stopAmbient() {
  if (noiseNode) {
    try { noiseNode.stop(); } catch (_) {}
    noiseNode.disconnect();
    noiseNode = null;
  }
}

function playAmbient(type) {
  stopAmbient();
  currentSound = type;
  const status = document.getElementById("sound-status");
  if (type === "off") {
    status.textContent = "Off";
    return;
  }
  ensureAudio();
  const bufferSize = 2 * audioCtx.sampleRate;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);

  if (type === "white") {
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
  } else if (type === "brown") {
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (last + 0.02 * white) / 1.02;
      last = data[i];
      data[i] *= 2.2;
    }
  } else {
    // Soft rain (pink-ish filtered noise)
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.08) * 0.7;
    }
  }

  noiseNode = audioCtx.createBufferSource();
  noiseNode.buffer = buffer;
  noiseNode.loop = true;

  gainNode = audioCtx.createGain();
  const vol = Number(document.getElementById("sound-volume").value) / 100;
  gainNode.gain.value = vol * 0.35;

  noiseNode.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  noiseNode.start();
  status.textContent = type[0].toUpperCase() + type.slice(1);
}

function playChime() {
  try {
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(528, audioCtx.currentTime);
    g.gain.setValueAtTime(0.18, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.2);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 1.2);
  } catch (_) {}
}

document.querySelectorAll(".sound-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const sound = btn.dataset.sound;
    if (!isPro && sound === "rain") {
      openPricing("Soft Rain ambient sound is a Pro feature. Upgrade to unlock it!");
      return;
    }
    document.querySelectorAll(".sound-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    playAmbient(sound);
  });
});

document.getElementById("sound-volume").addEventListener("input", (e) => {
  if (gainNode && currentSound !== "off") {
    gainNode.gain.value = (Number(e.target.value) / 100) * 0.35;
  }
});

/* Tasks Logic */
function renderTasks() {
  const list = document.getElementById("task-list");
  list.innerHTML = "";
  const doneCount = state.tasks.filter((t) => t.done).length;

  const filtered = state.tasks.filter((t) => {
    if (taskFilter === "active") return !t.done;
    if (taskFilter === "done") return t.done;
    return true;
  });

  filtered.forEach((task) => {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}`;

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "task-checkbox";
    cb.checked = task.done;
    cb.addEventListener("change", () => {
      task.done = cb.checked;
      saveState();
      renderTasks();
    });

    const span = document.createElement("span");
    span.className = "task-text";
    span.textContent = task.text;

    const del = document.createElement("button");
    del.className = "icon-del";
    del.textContent = "×";
    del.addEventListener("click", () => {
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      saveState();
      renderTasks();
    });

    li.append(cb, span, del);
    list.appendChild(li);
  });

  const left = state.tasks.length - doneCount;
  document.getElementById("tasks-remaining").textContent = `${left} left`;
  document.getElementById("stat-tasks").textContent = `${doneCount}/${state.tasks.length}`;
}

document.getElementById("task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("task-input");
  const text = input.value.trim();
  if (!text) return;
  const activeCount = state.tasks.filter((t) => !t.done).length;
  if (!isPro && activeCount >= FREE_ACTIVE_TASK_LIMIT) {
    openPricing(`Free plan allows up to ${FREE_ACTIVE_TASK_LIMIT} active tasks. Upgrade to Pro for unlimited tasks!`);
    return;
  }
  state.tasks.unshift({ id: crypto.randomUUID(), text, done: false });
  input.value = "";
  saveState();
  renderTasks();
});

document.querySelectorAll(".filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    taskFilter = pill.dataset.filter;
    renderTasks();
  });
});

document.getElementById("btn-clear-done").addEventListener("click", () => {
  const before = state.tasks.length;
  state.tasks = state.tasks.filter((t) => !t.done);
  saveState();
  renderTasks();
  if (before !== state.tasks.length) showToast("Cleared completed tasks");
});

/* Habits Logic */
function calcStreak(days) {
  let max = 0, cur = 0;
  days.forEach((done) => {
    if (done) {
      cur++;
      if (cur > max) max = cur;
    } else cur = 0;
  });
  return max;
}

function renderHabits() {
  const head = document.getElementById("habits-head");
  const body = document.getElementById("habits-body");
  const tIdx = todayIndex();

  head.innerHTML =
    "<th>Habit</th>" +
    DAY_KEYS.map((d, i) => `<th>${i === tIdx ? `<strong>${d}</strong>` : d}</th>`).join("") +
    "<th>Streak</th><th class='no-print'></th>";

  body.innerHTML = "";
  let bestStreak = 0;

  state.habits.forEach((habit) => {
    const streak = calcStreak(habit.days);
    if (streak > bestStreak) bestStreak = streak;

    const tr = document.createElement("tr");
    const nameTd = document.createElement("td");
    nameTd.textContent = habit.name;
    tr.appendChild(nameTd);

    habit.days.forEach((done, idx) => {
      const td = document.createElement("td");
      const btn = document.createElement("button");
      btn.className = `habit-cell-btn${done ? " checked" : ""}`;
      btn.textContent = "✓";
      btn.addEventListener("click", () => {
        habit.days[idx] = !habit.days[idx];
        saveState();
        renderHabits();
      });
      td.appendChild(btn);
      tr.appendChild(td);
    });

    const streakTd = document.createElement("td");
    streakTd.innerHTML = `<span class="streak-pill">${streak}d</span>`;
    tr.appendChild(streakTd);

    const delTd = document.createElement("td");
    delTd.className = "no-print";
    const delBtn = document.createElement("button");
    delBtn.className = "icon-del";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", () => {
      state.habits = state.habits.filter((h) => h.id !== habit.id);
      saveState();
      renderHabits();
    });
    delTd.appendChild(delBtn);
    tr.appendChild(delTd);

    body.appendChild(tr);
  });

  document.getElementById("stat-streak").textContent = `${bestStreak}d`;
}

document.getElementById("habit-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("habit-input");
  const name = input.value.trim();
  if (!name) return;
  if (!isPro && state.habits.length >= FREE_HABIT_LIMIT) {
    openPricing(`Free plan allows up to ${FREE_HABIT_LIMIT} habits. Upgrade to Pro for unlimited habits!`);
    return;
  }
  state.habits.push({
    id: crypto.randomUUID(),
    name,
    days: [false, false, false, false, false, false, false],
  });
  input.value = "";
  saveState();
  renderHabits();
  showToast("Habit added");
});

/* Stats & Weekly Chart */
function renderStatsAndChart() {
  document.getElementById("stat-minutes").textContent = `${state.focusMinutesToday}m`;
  document.getElementById("stat-sessions").textContent = state.sessionsToday;

  const pct = Math.min(100, Math.round((state.focusMinutesToday / Math.max(1, state.dailyGoal)) * 100));
  document.getElementById("goal-progress-text").textContent = `${state.focusMinutesToday} / ${state.dailyGoal} min`;
  document.getElementById("goal-progress-fill").style.width = `${pct}%`;

  const chart = document.getElementById("weekly-chart");
  chart.innerHTML = "";
  const maxVal = Math.max(60, ...state.weeklyMinutes);
  const tIdx = todayIndex();

  DAY_KEYS.forEach((day, idx) => {
    const val = state.weeklyMinutes[idx] || 0;
    const hPct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 4;
    const col = document.createElement("div");
    col.className = "chart-col";
    col.innerHTML = `
      <span class="chart-val">${val}</span>
      <div class="chart-bar-wrap">
        <div class="chart-bar${idx === tIdx ? " today" : ""}" style="height:${hPct}%"></div>
      </div>
      <span class="chart-day">${day}</span>
    `;
    chart.appendChild(col);
  });
}

/* Export Report & Backup */
document.getElementById("btn-export-report").addEventListener("click", () => window.print());

document.getElementById("btn-backup-json").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `focusgrid-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Backup downloaded");
});

/* Settings Modal */
const settingsModal = document.getElementById("settings-modal");
const openSettings = () => {
  document.getElementById("set-focus").value = state.focusMin;
  document.getElementById("set-short").value = state.shortMin;
  document.getElementById("set-long").value = state.longMin;
  document.getElementById("set-goal").value = state.dailyGoal;
  settingsModal.classList.remove("hidden");
};
const closeSettings = () => settingsModal.classList.add("hidden");

document.getElementById("btn-settings").addEventListener("click", openSettings);
document.getElementById("btn-close-settings").addEventListener("click", closeSettings);
document.getElementById("btn-cancel-settings").addEventListener("click", closeSettings);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeSettings();
});

document.getElementById("settings-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.focusMin = Math.max(1, Number(document.getElementById("set-focus").value) || 25);
  state.shortMin = Math.max(1, Number(document.getElementById("set-short").value) || 5);
  state.longMin = Math.max(1, Number(document.getElementById("set-long").value) || 15);
  state.dailyGoal = Math.max(15, Number(document.getElementById("set-goal").value) || 120);
  stopTimer();
  totalSeconds = modeDuration(mode) * 60;
  remainingSeconds = totalSeconds;
  syncModeTabs();
  updateTimerUI();
  renderStatsAndChart();
  saveState();
  closeSettings();
  showToast("Settings saved!");
});

/* Pricing Modal & License Activation */
const pricingModal = document.getElementById("pricing-modal");
const upgradeReasonEl = document.getElementById("upgrade-reason");
const licenseInput = document.getElementById("license-input");
const licenseFeedback = document.getElementById("license-feedback");

const openPricing = (reason = "") => {
  if (reason) {
    upgradeReasonEl.textContent = reason;
    upgradeReasonEl.classList.remove("hidden");
  } else {
    upgradeReasonEl.classList.add("hidden");
  }
  licenseFeedback.textContent = "";
  licenseFeedback.className = "license-feedback";
  pricingModal.classList.remove("hidden");
};
const closePricing = () => pricingModal.classList.add("hidden");

document.getElementById("btn-pricing").addEventListener("click", () => openPricing());
document.getElementById("btn-close-modal").addEventListener("click", closePricing);
pricingModal.addEventListener("click", (e) => {
  if (e.target === pricingModal) closePricing();
});

document.getElementById("btn-activate-key").addEventListener("click", () => {
  const key = licenseInput.value.trim();
  if (isValidLicenseKey(key)) {
    isPro = true;
    localStorage.setItem(PRO_STORAGE_KEY, "true");
    syncProUI();
    licenseFeedback.textContent = "Pro unlocked! Enjoy unlimited habits, tasks, themes & Rain sound.";
    licenseFeedback.className = "license-feedback ok";
    showToast("FocusGrid Pro activated!");
    setTimeout(closePricing, 900);
  } else {
    licenseFeedback.textContent = "Invalid key. Use format FG-PRO-2026-XXXX (or check your purchase email).";
    licenseFeedback.className = "license-feedback err";
  }
});

/* Share My Streak — HTML5 Canvas Generator */
const shareModal = document.getElementById("share-modal");
const shareCanvas = document.getElementById("share-canvas");

function renderShareCard() {
  const ctx = shareCanvas.getContext("2d");
  const W = shareCanvas.width;
  const H = shareCanvas.height;
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue("--bg").trim() || "#f3f5fa";
  const surface = cs.getPropertyValue("--surface").trim() || "#ffffff";
  const border = cs.getPropertyValue("--border").trim() || "#e2e8f0";
  const text = cs.getPropertyValue("--text").trim() || "#0f172a";
  const muted = cs.getPropertyValue("--muted").trim() || "#64748b";
  const primary = cs.getPropertyValue("--primary").trim() || "#4f46e5";
  const accent2 = cs.getPropertyValue("--accent-2").trim() || "#06b6d4";
  const success = cs.getPropertyValue("--success").trim() || "#10b981";

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Inner card
  ctx.fillStyle = surface;
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  roundRect(ctx, 44, 40, W - 88, H - 80, 28);
  ctx.fill();
  ctx.stroke();

  // Header brand
  const grad = ctx.createLinearGradient(88, 80, 148, 140);
  grad.addColorStop(0, primary);
  grad.addColorStop(1, accent2);
  ctx.fillStyle = grad;
  roundRect(ctx, 88, 82, 56, 56, 14);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 30px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("F", 116, 121);

  ctx.textAlign = "left";
  ctx.fillStyle = text;
  ctx.font = "800 30px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("FocusGrid", 162, 114);
  ctx.fillStyle = muted;
  ctx.font = "500 17px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("My Daily Focus & Streak Snapshot", 162, 138);

  // Stats pills row
  const bestStreak = state.habits.reduce((m, h) => Math.max(m, calcStreak(h.days)), 0);
  const stats = [
    { label: "FOCUS TODAY", value: `${state.focusMinutesToday}m` },
    { label: "SESSIONS", value: `${state.sessionsToday}` },
    { label: "BEST STREAK", value: `${bestStreak}d` },
  ];

  stats.forEach((st, i) => {
    const x = 88 + i * 310;
    const y = 178;
    ctx.fillStyle = bg;
    roundRect(ctx, x, y, 284, 112, 18);
    ctx.fill();

    ctx.fillStyle = muted;
    ctx.font = "700 14px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(st.label, x + 24, y + 36);

    ctx.fillStyle = text;
    ctx.font = "800 44px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(st.value, x + 24, y + 86);
  });

  // Weekly Bar Chart
  const chartX = 88;
  const chartY = 330;
  const chartW = W - 176;
  const chartH = 160;
  const maxVal = Math.max(60, ...state.weeklyMinutes);
  const tIdx = todayIndex();
  const barGap = 24;
  const barW = (chartW - barGap * 6) / 7;

  DAY_KEYS.forEach((day, idx) => {
    const val = state.weeklyMinutes[idx] || 0;
    const h = Math.max(10, Math.round((val / maxVal) * (chartH - 36)));
    const bx = chartX + idx * (barW + barGap);
    const by = chartY + chartH - 26 - h;

    ctx.fillStyle = idx === tIdx ? success : primary;
    roundRect(ctx, bx, by, barW, h, 10);
    ctx.fill();

    ctx.fillStyle = muted;
    ctx.textAlign = "center";
    ctx.font = "700 15px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(day, bx + barW / 2, chartY + chartH);
    ctx.font = "600 14px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(`${val}m`, bx + barW / 2, by - 8);
  });

  // Watermark footer
  ctx.textAlign = "center";
  ctx.fillStyle = muted;
  ctx.font = "600 16px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("Tracked with FocusGrid · vamsy16.github.io/Arena-OS", W / 2, H - 62);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const openShare = () => {
  renderShareCard();
  shareModal.classList.remove("hidden");
};
const closeShare = () => shareModal.classList.add("hidden");

document.getElementById("btn-share-streak").addEventListener("click", openShare);
document.getElementById("btn-close-share").addEventListener("click", closeShare);
document.getElementById("btn-cancel-share").addEventListener("click", closeShare);
shareModal.addEventListener("click", (e) => {
  if (e.target === shareModal) closeShare();
});

document.getElementById("btn-download-png").addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = `focusgrid-streak-${new Date().toISOString().slice(0, 10)}.png`;
  link.href = shareCanvas.toDataURL("image/png");
  link.click();
  showToast("Streak card PNG downloaded!");
});

/* Init */
syncProUI();
applyTheme(state.theme);
syncModeTabs();
updateTimerUI();
renderTasks();
renderHabits();
renderStatsAndChart();
