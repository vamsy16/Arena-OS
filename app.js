const STORAGE_KEY = "focusgrid_state_v2";
const PRO_STORAGE_KEY = "focusgrid_pro";
const LICENSE_STORAGE_KEY = "focusgrid_license_key";
const SUPABASE_URL = "https://ciarwgifubhprzecmqob.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpYXJ3Z2lmdWJocHJ6ZWNtcW9iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxNjY3MTEsImV4cCI6MjExMzc0MjcxMX0.Af1vN8DNmBod7WtY-yBalgQzEeNGZlR7xPJf1IdQNxE";
const PAYMENT_LINK_URL = "https://rzp.io/l/focusgrid-pro"; // Replace with your live Razorpay / Gumroad / Lemon Squeezy link
const VALID_KEYS = ["FG-PRO-2026-DEMO", "FG-PRO-2026-BETA", "FOCUS-PRO-2026"];
const FREE_HABIT_LIMIT = 3;
const FREE_ACTIVE_TASK_LIMIT = 5;
const DEFAULT_TAGS = ["Study", "Coding", "Work", "Reading"];
const PRO_THEMES = new Set(["matcha", "sunset"]);
const RING_CIRCUMFERENCE = 2 * Math.PI * 96;
const DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const todayIndex = () => (new Date().getDay() + 6) % 7;
const todayIso = () => new Date().toISOString().slice(0, 10);

const supabaseClient =
  window.supabase && typeof window.supabase.createClient === "function"
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;
let currentUser = null;
let syncTimer = null;

let isPro = localStorage.getItem(PRO_STORAGE_KEY) === "true";

function isValidLicenseKey(rawKey) {
  const key = String(rawKey || "").trim().toUpperCase();
  if (!key) return false;
  if (VALID_KEYS.includes(key)) return true;
  return /^FG-PRO-2026-[A-Z0-9]{4,}$/.test(key);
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
  const countdownPill = document.getElementById("countdown-pill");
  if (countdownPill && !isPro) {
    countdownPill.classList.add("hidden");
    countdownPill.hidden = true;
    countdownPill.style.display = "none";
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
  const history = {};
  for (let i = 0; i < 30; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    history[key] = i === 0 ? 50 : ((i * 23) % 115);
  }
  return {
    theme: "light",
    focusMin: 25,
    shortMin: 5,
    longMin: 15,
    dailyGoal: 120,
    focusMinutesToday: 50,
    sessionsToday: 2,
    weeklyMinutes: [65, 90, 45, 110, 75, 40, 50].map((v, i) => (i === t ? 50 : v)),
    activeTag: "Study",
    customTags: [],
    subjectMinutes: { Study: 50, Coding: 0, Work: 0, Reading: 0 },
    dailyHistory: history,
    countdownLabel: "",
    countdownDate: "",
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
  state.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (currentUser && supabaseClient) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => pushCloudState(), 800);
  }
}

async function pushCloudState() {
  if (!currentUser || !supabaseClient) return;
  const syncEl = document.getElementById("sync-status");
  try {
    if (syncEl) {
      syncEl.textContent = "Syncing...";
      syncEl.classList.remove("hidden");
    }
    const nowIso = new Date().toISOString();
    state.updatedAt = nowIso;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const { error } = await supabaseClient.from("profiles").upsert({
      id: currentUser.id,
      email: currentUser.email,
      is_pro: isPro,
      license_key: localStorage.getItem(LICENSE_STORAGE_KEY) || null,
      app_state: state,
      updated_at: nowIso,
    });
    if (!error && syncEl) {
      syncEl.textContent = "Synced ✓";
      syncEl.classList.remove("hidden");
      const lastEl = document.getElementById("sync-last-time");
      if (lastEl) lastEl.textContent = `Last synced at ${new Date().toLocaleTimeString()}`;
    } else if (error && syncEl) {
      syncEl.textContent = "Sync failed";
    }
  } catch (_) {}
}

async function pullCloudProfile(user) {
  if (!supabaseClient || !user) return;
  currentUser = user;
  const btnSync = document.getElementById("btn-cloud-sync");
  if (btnSync) btnSync.textContent = "Synced";
  const signedOut = document.getElementById("sync-signed-out");
  const signedIn = document.getElementById("sync-signed-in");
  const emailEl = document.getElementById("sync-user-email");
  if (signedOut) signedOut.classList.add("hidden");
  if (signedIn) signedIn.classList.remove("hidden");
  if (emailEl) emailEl.textContent = user.email || "";

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("is_pro, license_key, app_state, updated_at")
      .eq("id", user.id)
      .single();

    if (!error && data) {
      if (data.is_pro || isPro) {
        isPro = true;
        localStorage.setItem(PRO_STORAGE_KEY, "true");
        if (data.license_key) localStorage.setItem(LICENSE_STORAGE_KEY, data.license_key);
      }

      const remote = data.app_state;
      const remoteHasObj = remote && typeof remote === "object" && Object.keys(remote).length > 0;
      const hasTasks = remoteHasObj && Array.isArray(remote.tasks) && remote.tasks.length > 0;
      const hasHabits = remoteHasObj && Array.isArray(remote.habits) && remote.habits.length > 0;
      const hasMinutes =
        remoteHasObj &&
        ((Array.isArray(remote.weeklyMinutes) && remote.weeklyMinutes.some((m) => Number(m) > 0)) ||
          Number(remote.focusMinutesToday) > 0);
      const remoteHasData = hasTasks || hasHabits || hasMinutes;

      const remoteMs = Date.parse(data.updated_at || (remote && remote.updatedAt) || "") || 0;
      const localMs = Date.parse(state.updatedAt || "") || 0;

      if (remoteHasData && remoteMs > localMs) {
        const base = defaultState();
        state = {
          ...base,
          ...state,
          ...remote,
          tasks: hasTasks ? remote.tasks : state.tasks?.length ? state.tasks : base.tasks,
          habits: hasHabits ? remote.habits : state.habits?.length ? state.habits : base.habits,
          weeklyMinutes:
            Array.isArray(remote.weeklyMinutes) && remote.weeklyMinutes.length === 7
              ? remote.weeklyMinutes
              : state.weeklyMinutes?.length === 7
              ? state.weeklyMinutes
              : base.weeklyMinutes,
          updatedAt: data.updated_at || remote.updatedAt || new Date().toISOString(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }

      syncProUI();
      applyTheme(state.theme);
      syncModeTabs();
      renderTags();
      renderTasks();
      renderHabits();
      renderStatsAndChart();
      renderHeatmap();
      renderSubjectBreakdown();
      renderCountdown();

      if (!remoteHasData || localMs >= remoteMs || (isPro && !data.is_pro)) {
        await pushCloudState();
      } else {
        const syncEl = document.getElementById("sync-status");
        if (syncEl) {
          syncEl.textContent = "Synced ✓";
          syncEl.classList.remove("hidden");
        }
      }
      return;
    }
    await pushCloudState();
  } catch (_) {}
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
  const key = todayIso();
  const tag = state.activeTag || "Study";
  state.focusMinutesToday += mins;
  state.sessionsToday += 1;
  state.weeklyMinutes[t] = (state.weeklyMinutes[t] || 0) + mins;
  state.dailyHistory = state.dailyHistory || {};
  state.dailyHistory[key] = (state.dailyHistory[key] || 0) + mins;
  state.subjectMinutes = state.subjectMinutes || {};
  state.subjectMinutes[tag] = (state.subjectMinutes[tag] || 0) + mins;
  saveState();
  renderStatsAndChart();
  renderHeatmap();
  renderSubjectBreakdown();
  showToast(`Logged +${mins} min (${tag})!`);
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

/* Web Audio Ambient Sound Generator & Pro Mixer ($0, zero audio files) */
let audioCtx = null;
const activeSounds = new Map(); // type -> { src, gain }

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function stopOneSound(type) {
  const entry = activeSounds.get(type);
  if (!entry) return;
  try { entry.src.stop(); } catch (_) {}
  entry.src.disconnect();
  entry.gain.disconnect();
  activeSounds.delete(type);
}

function stopAmbient() {
  Array.from(activeSounds.keys()).forEach(stopOneSound);
}

function updateSoundStatus() {
  const status = document.getElementById("sound-status");
  const keys = Array.from(activeSounds.keys());
  status.textContent = keys.length
    ? keys.map((k) => k[0].toUpperCase() + k.slice(1)).join(" + ")
    : "Off";
  document.querySelectorAll(".sound-btn").forEach((btn) => {
    const s = btn.dataset.sound;
    btn.classList.toggle("active", s === "off" ? keys.length === 0 : activeSounds.has(s));
  });
}

function startSoundLayer(type) {
  if (activeSounds.has(type)) return;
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
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.08) * 0.7;
    }
  }

  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const gain = audioCtx.createGain();
  const vol = Number(document.getElementById("sound-volume").value) / 100;
  gain.gain.value = vol * 0.35;

  src.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
  activeSounds.set(type, { src, gain });
}

function playAmbient(type) {
  if (type === "off") {
    stopAmbient();
    updateSoundStatus();
    return;
  }
  if (!isPro) {
    stopAmbient();
    startSoundLayer(type);
  } else {
    if (activeSounds.has(type)) stopOneSound(type);
    else startSoundLayer(type);
  }
  updateSoundStatus();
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
      openPricing("Soft Rain & multi-sound Ambient Mixer are Pro features. Upgrade to unlock!");
      return;
    }
    playAmbient(sound);
  });
});

document.getElementById("sound-volume").addEventListener("input", (e) => {
  const level = (Number(e.target.value) / 100) * 0.35;
  activeSounds.forEach((entry) => {
    entry.gain.gain.value = level;
  });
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
  document.getElementById("set-countdown-label").value = state.countdownLabel || "";
  document.getElementById("set-countdown-date").value = state.countdownDate || "";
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
  const cLabel = document.getElementById("set-countdown-label").value.trim();
  const cDate = document.getElementById("set-countdown-date").value;
  if ((cLabel || cDate) && !isPro) {
    openPricing("Goal / Exam Countdown Pill is a Pro feature. Upgrade to unlock it!");
  } else {
    state.countdownLabel = cLabel;
    state.countdownDate = cDate;
  }
  stopTimer();
  totalSeconds = modeDuration(mode) * 60;
  remainingSeconds = totalSeconds;
  syncModeTabs();
  updateTimerUI();
  renderStatsAndChart();
  renderCountdown();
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
    localStorage.setItem(LICENSE_STORAGE_KEY, key.toUpperCase());
    syncProUI();
    renderHeatmap();
    renderCountdown();
    if (currentUser && supabaseClient) pushCloudState();
    licenseFeedback.textContent = "Pro unlocked! Enjoy unlimited habits, tasks, themes, Rain mixer & 30-day heatmap.";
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

/* Subject / Project Tags */
function allTags() {
  const custom = Array.isArray(state.customTags) ? state.customTags : [];
  return [...DEFAULT_TAGS, ...custom.filter((t) => !DEFAULT_TAGS.includes(t))];
}

function renderTags() {
  const sel = document.getElementById("tag-select");
  if (!sel) return;
  const tags = allTags();
  if (!tags.includes(state.activeTag)) state.activeTag = tags[0];
  sel.innerHTML = tags.map((t) => `<option value="${t}">${t}</option>`).join("");
  sel.value = state.activeTag;
}

document.getElementById("tag-select")?.addEventListener("change", (e) => {
  state.activeTag = e.target.value;
  saveState();
});

document.getElementById("btn-add-tag")?.addEventListener("click", () => {
  if (!isPro) {
    openPricing("Unlimited custom subject tags are a Pro feature. Upgrade to unlock!");
    return;
  }
  const name = prompt("Enter a new subject or project tag:");
  const clean = (name || "").trim();
  if (!clean) return;
  state.customTags = state.customTags || [];
  if (!allTags().includes(clean)) {
    state.customTags.push(clean);
  }
  state.activeTag = clean;
  saveState();
  renderTags();
  renderSubjectBreakdown();
  showToast(`Added tag "${clean}"`);
});

function renderSubjectBreakdown() {
  const wrap = document.getElementById("subject-breakdown-list");
  if (!wrap) return;
  const map = state.subjectMinutes || {};
  const entries = Object.entries(map).filter(([, v]) => v > 0);
  if (!entries.length) {
    wrap.innerHTML = `<span class="muted-text">Log a focus session to see your subject breakdown.</span>`;
    return;
  }
  wrap.innerHTML = entries
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<span class="subject-chip"><strong>${k}</strong> <span>${v}m</span></span>`)
    .join("");
}

/* 30-Day Consistency Heatmap (Pro) */
function renderHeatmap() {
  const wrap = document.getElementById("heatmap-wrap");
  const grid = document.getElementById("heatmap-grid");
  const overlay = document.getElementById("heatmap-overlay");
  const summary = document.getElementById("heatmap-summary");
  if (!wrap || !grid || !overlay) return;

  wrap.classList.toggle("locked", !isPro);
  overlay.classList.toggle("hidden", isPro);

  const history = state.dailyHistory || {};
  grid.innerHTML = "";
  let total30 = 0;
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const mins = history[key] || 0;
    total30 += mins;
    let lvl = 0;
    if (mins >= 100) lvl = 4;
    else if (mins >= 60) lvl = 3;
    else if (mins >= 30) lvl = 2;
    else if (mins > 0) lvl = 1;

    const cell = document.createElement("div");
    cell.className = `heatmap-cell${lvl ? ` lvl-${lvl}` : ""}`;
    cell.title = `${key}: ${mins} min`;
    grid.appendChild(cell);
  }
  if (summary) summary.textContent = isPro ? `${total30} min in last 30 days` : "Pro Feature";
}

document.getElementById("btn-unlock-heatmap")?.addEventListener("click", () => {
  openPricing("Unlock the 30-Day Consistency Heatmap and track your long-term focus with Pro!");
});

/* Goal / Exam Countdown Pill (Pro) */
function renderCountdown() {
  const pill = document.getElementById("countdown-pill");
  const lbl = document.getElementById("countdown-label");
  const daysEl = document.getElementById("countdown-days");
  if (!pill || !lbl || !daysEl) return;

  if (!isPro || !state.countdownDate) {
    pill.classList.add("hidden");
    pill.hidden = true;
    pill.style.display = "none";
    return;
  }
  const target = new Date(state.countdownDate + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  lbl.textContent = state.countdownLabel || "Goal";
  daysEl.textContent = diff >= 0 ? `${diff}d left` : "Reached!";
  pill.classList.remove("hidden");
  pill.hidden = false;
  pill.style.display = "flex";
}

/* Cloud Sync Modal & Supabase Auth */
const syncModal = document.getElementById("sync-modal");
const openSync = () => syncModal.classList.remove("hidden");
const closeSync = () => syncModal.classList.add("hidden");

document.getElementById("btn-cloud-sync")?.addEventListener("click", openSync);
document.getElementById("btn-close-sync")?.addEventListener("click", closeSync);
document.getElementById("btn-open-sync-from-pricing")?.addEventListener("click", () => {
  closePricing();
  openSync();
});
syncModal?.addEventListener("click", (e) => {
  if (e.target === syncModal) closeSync();
});

function friendlyAuthError(err) {
  const msg = (err?.message || "").toLowerCase();
  if (msg.includes("invalid login credentials")) return "Invalid email or password.";
  if (msg.includes("password") && msg.includes("6")) return "Password must be at least 6 characters.";
  if (msg.includes("already registered")) return "An account with this email already exists. Click Sign In.";
  return err?.message || "Authentication failed. Please try again.";
}

document.getElementById("sync-auth-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const feedback = document.getElementById("sync-feedback");
  const email = document.getElementById("sync-email").value.trim();
  const password = document.getElementById("sync-password").value;
  if (!supabaseClient) {
    feedback.textContent = "Supabase client not loaded. Check your internet connection.";
    feedback.className = "license-feedback err";
    return;
  }
  if (!email || password.length < 6) {
    feedback.textContent = "Password must be at least 6 characters.";
    feedback.className = "license-feedback err";
    return;
  }
  feedback.textContent = "Signing in...";
  feedback.className = "license-feedback";
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    feedback.textContent = friendlyAuthError(error);
    feedback.className = "license-feedback err";
    return;
  }
  if (data?.user) {
    await pullCloudProfile(data.user);
    feedback.textContent = "Signed in & synced!";
    feedback.className = "license-feedback ok";
    showToast("Signed in & synced!");
    setTimeout(closeSync, 600);
  }
});

document.getElementById("btn-auth-signup")?.addEventListener("click", async () => {
  const feedback = document.getElementById("sync-feedback");
  const email = document.getElementById("sync-email").value.trim();
  const password = document.getElementById("sync-password").value;
  if (!supabaseClient) {
    feedback.textContent = "Supabase client not loaded. Check your internet connection.";
    feedback.className = "license-feedback err";
    return;
  }
  if (!email) {
    feedback.textContent = "Please enter your email address.";
    feedback.className = "license-feedback err";
    return;
  }
  if (password.length < 6) {
    feedback.textContent = "Password must be at least 6 characters.";
    feedback.className = "license-feedback err";
    return;
  }
  feedback.textContent = "Creating account...";
  feedback.className = "license-feedback";
  const { data, error } = await supabaseClient.auth.signUp({ email, password });
  if (error) {
    feedback.textContent = friendlyAuthError(error);
    feedback.className = "license-feedback err";
    return;
  }
  if (data?.session?.user) {
    await pullCloudProfile(data.session.user);
    feedback.textContent = "Account created & synced!";
    feedback.className = "license-feedback ok";
    showToast("Account created & synced!");
    setTimeout(closeSync, 600);
  } else {
    feedback.textContent = "Account created! Please check your email to confirm, then click Sign In.";
    feedback.className = "license-feedback ok";
  }
});

document.getElementById("btn-google-signin")?.addEventListener("click", async () => {
  const feedback = document.getElementById("sync-feedback");
  if (!supabaseClient) {
    feedback.textContent = "Supabase client not loaded. Check your internet connection.";
    feedback.className = "license-feedback err";
    return;
  }
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + window.location.pathname },
  });
  if (error) {
    feedback.textContent = error.message;
    feedback.className = "license-feedback err";
  }
});

document.getElementById("btn-sync-now")?.addEventListener("click", async () => {
  await pushCloudState();
  showToast("Cloud sync complete!");
});

document.getElementById("btn-sign-out")?.addEventListener("click", async () => {
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentUser = null;
  document.getElementById("sync-signed-in").classList.add("hidden");
  document.getElementById("sync-signed-out").classList.remove("hidden");
  document.getElementById("btn-cloud-sync").textContent = "Cloud Sync";
  document.getElementById("sync-status").classList.add("hidden");
  closeSync();
  showToast("Signed out — local mode active");
});

if (supabaseClient) {
  supabaseClient.auth.getSession().then(({ data }) => {
    if (data?.session?.user) pullCloudProfile(data.session.user);
  });
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" && session?.user) pullCloudProfile(session.user);
  });
}

/* Catch Auth Errors in URL Hash (e.g., expired magic link) */
(function handleAuthUrlError() {
  const hash = window.location.hash;
  if (!hash || !hash.includes("error=")) return;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const errCode = params.get("error_code") || params.get("error") || "";
  const rawDesc = params.get("error_description") || "";
  const friendly =
    errCode === "otp_expired" || rawDesc.toLowerCase().includes("expired")
      ? "That magic link has expired or was already used. Please request a fresh login link."
      : rawDesc
      ? decodeURIComponent(rawDesc.replace(/\+/g, " "))
      : "Sign-in link was invalid. Please request a fresh login link.";

  const feedback = document.getElementById("sync-feedback");
  if (feedback) {
    feedback.textContent = friendly;
    feedback.className = "license-feedback err";
  }
  openSync();
  showToast("Login link expired — please request a new one.");
  if (window.history && window.history.replaceState) {
    window.history.replaceState(null, "", window.location.origin + window.location.pathname + window.location.search);
  }
})();

/* Init */
syncProUI();
applyTheme(state.theme);
syncModeTabs();
updateTimerUI();
renderTags();
renderTasks();
renderHabits();
renderStatsAndChart();
renderHeatmap();
renderSubjectBreakdown();
renderCountdown();
