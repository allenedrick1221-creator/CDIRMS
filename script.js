// CDIRMS Interactive Portal: Simulated IoT telemetry + Live Supabase Database & Realtime Sync

const SUPABASE_URL = "https://webghoobimwuhjcsnusn.supabase.co";
const SUPABASE_KEY = "sb_publishable_euIOdV1J_0XTcE4ScGhnJw_W-x94jph";

const SENSOR_CONFIG = {
  rainfall:    { label: "Rainfall", icon: "🌧", unit: "mm/hr", thresholds: [7.5, 15, 30], max: 40, step: 1.2 },
  flood:       { label: "Flood Level", icon: "🌊", unit: "cm", thresholds: [15, 30, 60], max: 80, step: 2 },
  wind:        { label: "Wind", icon: "🌬", unit: "km/h", thresholds: [30, 50, 80], max: 100, step: 2.5 },
  temperature: { label: "Temperature", icon: "🌡", unit: "°C", thresholds: [33, 36, 39], max: 43, step: 0.3 },
  humidity:    { label: "Humidity", icon: "💧", unit: "%", thresholds: [80, 90, 97], max: 100, step: 1.5 },
  seismic:     { label: "Seismic", icon: "〽", unit: "Gal", thresholds: [0.5, 1, 2], max: 2.5, step: 0.08 }
};

const RAW_BARANGAYS = [
  ["Bubog","Rural",2780,1.8,10.7510,122.9580],
  ["Cabatangan","Rural",2150,2.1,10.7540,122.9760],
  ["Zone 4-A (Pob.)","Urban / Poblacion",1250,.3,10.7375,122.9660],
  ["Zone 4 (Pob.)","Urban / Poblacion",1180,.3,10.7382,122.9670],
  ["Concepcion","Rural",3220,2.4,10.7590,122.9690],
  ["Dos Hermanas","Rural",3910,3.1,10.7640,122.9510],
  ["Efigenio Lizares","Rural",3020,2.7,10.7430,122.9880],
  ["Zone 7 (Pob.)","Urban / Poblacion",1100,.2,10.7390,122.9650],
  ["Zone 14-B (Pob.)","Urban / Poblacion",980,.2,10.7360,122.9640],
  ["Zone 12-A (Pob.)","Urban / Poblacion",1050,.2,10.7350,122.9680],
  ["Zone 10 (Pob.)","Urban / Poblacion",1200,.3,10.7340,122.9650],
  ["Zone 5 (Pob.)","Urban / Poblacion",1300,.3,10.7400,122.9680],
  ["Zone 16 (Pob.)","Urban / Poblacion",950,.2,10.7330,122.9670],
  ["Matab-ang","Rural",2640,2.8,10.7280,122.9530],
  ["Zone 9 (Pob.)","Urban / Poblacion",1050,.2,10.7345,122.9630],
  ["Zone 6 (Pob.)","Urban / Poblacion",1150,.3,10.7395,122.9630],
  ["Zone 14 (Pob.)","Urban / Poblacion",1080,.2,10.7320,122.9640],
  ["San Fernando","Rural",2480,2.2,10.7240,122.9360],
  ["Zone 15 (Pob.)","Urban / Poblacion",970,.2,10.7310,122.9660],
  ["Zone 14-A (Pob.)","Urban / Poblacion",1020,.2,10.7300,122.9620],
  ["Zone 11 (Pob.)","Urban / Poblacion",1120,.3,10.7360,122.9600],
  ["Zone 8 (Pob.)","Urban / Poblacion",1240,.3,10.7410,122.9610],
  ["Zone 12 (Pob.)","Urban / Poblacion",1060,.2,10.7290,122.9680],
  ["Zone 1 (Pob.)","Urban / Poblacion",1350,.3,10.7420,122.9630],
  ["Zone 2 (Pob.)","Urban / Poblacion",1280,.3,10.7430,122.9660],
  ["Zone 3 (Pob.)","Urban / Poblacion",3120,.9,10.7370,122.9700],
  ["Katilingban","Rural",2264,2.0,10.7180,122.9740]
];

const CAPTAINS = ["Cirilo Ciocon","Maria Santos","Jose Dela Cruz","Ramon Flores","Elena Garcia","Pedro Lopez"];
const RISK_ORDER = { NORMAL: 0, ELEVATED: 1, HIGH: 2, CRITICAL: 3 };
const SENSOR_KEYS = Object.keys(SENSOR_CONFIG);
const $ = (id) => document.getElementById(id);

let db = null;
let dbConnected = false;
let authUser = null;
let authProfile = null;
let authRole = "user";
let authMode = "signin";
const authCooldowns = { signup: 0, resend: 0 };
let authCooldownTimer = null;

let BARANGAYS = RAW_BARANGAYS.map((r, i) => makeBarangayObj({
  id: r[0].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, ""),
  name: r[0],
  classification: r[1],
  population: r[2],
  land_area: r[3],
  lat: r[4],
  lng: r[5],
  captain: CAPTAINS[i % CAPTAINS.length],
  low_lying: ["Bubog", "Cabatangan", "Zone 3 (Pob.)", "San Fernando"].includes(r[0])
}));

let INCIDENTS = [];
let RESOURCES = [];
let STOCK_TRANSACTIONS = [];
let EVAC_CENTERS = [];
let ACTIVITY_LOGS = [];
let sensorEvents = [];
const pendingLocks = new Set();

let activeSection = "dashboard";
let activeFilter = "ALL";
let currentView = "grid";
let currentBarangay = null;
let rainUntil = 0;
let map = null;
let mapLayers = new Map();
let shelterLayerGroup = null;
let barangayGeoLayer = null;

let incidentStatusFilter = "ALL";
let resourceStockFilter = "ALL";
let evacStatusFilter = "ALL";
let activityCategoryFilter = "ALL";

function makeBarangayObj(row) {
  return {
    id: row.id,
    name: row.name,
    classification: row.classification,
    population: Number(row.population),
    landArea: Number(row.land_area ?? row.landArea ?? 1),
    lat: Number(row.lat),
    lng: Number(row.lng),
    captain: row.captain,
    lowLying: Boolean(row.low_lying ?? row.lowLying),
    readings: {
      rainfall: 2 + Math.random() * 10,
      flood: 3 + Math.random() * 18,
      wind: 12 + Math.random() * 25,
      temperature: 28 + Math.random() * 5,
      humidity: 58 + Math.random() * 22,
      seismic: 0.15 + Math.random() * 0.35
    }
  };
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "ok") {
  const stack = $("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function setDbStatus(state, text) {
  const dot = $("dbStatusDot");
  const label = $("dbStatusText");
  if (dot) dot.className = `db-dot ${state}`;
  if (label) label.textContent = text;
}

function timeAgo(iso) {
  if (!iso) return "just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatDateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-PH", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function nowTime() {
  return new Date().toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
}

function barangayName(id) {
  return BARANGAYS.find((b) => b.id === id)?.name || id || "Citywide";
}

function sensorLevel(key, value) {
  const t = SENSOR_CONFIG[key].thresholds;
  return value >= t[2] ? "CRITICAL" : value >= t[1] ? "HIGH" : value >= t[0] ? "ELEVATED" : "NORMAL";
}

function barangayStatus(b) {
  return SENSOR_KEYS.map((k) => sensorLevel(k, b.readings[k])).sort((a, c) => RISK_ORDER[c] - RISK_ORDER[a])[0];
}

function fmt(key, value) {
  const decimals = ["temperature", "seismic"].includes(key) ? 1 : (key === "rainfall" ? 1 : 0);
  return Number(value).toFixed(decimals);
}

function percent(key, value) {
  return Math.max(2, Math.min(100, (value / SENSOR_CONFIG[key].max) * 100));
}

function statusClass(s) {
  return String(s || "normal").toLowerCase();
}

function resourceStockState(r) {
  if (Number(r.quantity) <= 0) return "OUT";
  if (Number(r.quantity) <= Number(r.min_level)) return "LOW";
  return "OK";
}

// ==========================================
// SUPABASE DATA LOAD, MUTATIONS & REALTIME
// ==========================================

function setAuthMessage(message, type = "") {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = message;
  el.className = `auth-message ${type}`;
}

function setResendVisibility(visible) {
  $("authResendButton")?.classList.toggle("hidden", !visible);
}

function updateAuthCooldownLabels() {
  const submit = $("authSubmit");
  const resend = $("authResendButton");
  if (submit && authMode === "signup" && authCooldowns.signup > 0) {
    submit.textContent = `Create account (${authCooldowns.signup}s)`;
    submit.disabled = true;
  } else if (submit && authMode !== "signup" && authCooldowns.resend === 0) {
    submit.disabled = false;
  }
  if (resend && authCooldowns.resend > 0) {
    resend.textContent = `Resend confirmation email (${authCooldowns.resend}s)`;
    resend.disabled = true;
  }
}

function startAuthCooldown(kind) {
  authCooldowns[kind] = 60;
  if (!authCooldownTimer) {
    authCooldownTimer = setInterval(() => {
      Object.keys(authCooldowns).forEach((key) => {
        if (authCooldowns[key] > 0) authCooldowns[key] -= 1;
      });
      updateAuthCooldownLabels();
      if (!authCooldowns.signup && !authCooldowns.resend) {
        clearInterval(authCooldownTimer);
        authCooldownTimer = null;
        const submit = $("authSubmit");
        const resend = $("authResendButton");
        if (submit) { submit.disabled = false; setAuthMode(authMode); }
        if (resend) { resend.disabled = false; resend.textContent = "Resend confirmation email"; }
      }
    }, 1000);
  }
  updateAuthCooldownLabels();
}

function setAuthRole(role) {
  authRole = role;
  document.querySelectorAll("[data-auth-role]").forEach((btn) => {
    const active = btn.dataset.authRole === role;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  const isAdmin = role === "admin";
  $("authNameField")?.classList.toggle("hidden", isAdmin);
  const submit = $("authSubmit");
  if (submit) submit.textContent = `${authMode === "signup" && !isAdmin ? "Create account" : "Sign in"} as ${isAdmin ? "administrator" : "community user"}`;
  if (isAdmin && authMode === "signup") setAuthMode("signin");
  updateAuthCooldownLabels();
}

function setAuthMode(mode) {
  authMode = mode;
  const isSignup = mode === "signup" && authRole === "user";
  const toggle = $("authModeToggle");
  if (toggle) toggle.textContent = isSignup ? "Already have an account? Sign in" : "Need an account? Create a community user account";
  const nameField = $("authNameField");
  if (nameField) nameField.classList.toggle("hidden", !isSignup && authRole === "admin");
  const submit = $("authSubmit");
  if (submit) submit.textContent = `${isSignup ? "Create account" : "Sign in"} as ${authRole === "admin" ? "administrator" : "community user"}`;
  const subtitle = $("authSubtitle");
  if (subtitle) subtitle.textContent = isSignup ? "Create a community account to report incidents and follow local alerts." : "Choose your access type to continue.";
  updateAuthCooldownLabels();
}

async function getAuthProfile(user) {
  const { data, error } = await db.from("profiles").select("id, full_name, role, email").eq("id", user.id).maybeSingle();
  if (error) throw error;
  return data || { id: user.id, full_name: user.user_metadata?.full_name || user.email?.split("@")[0] || "User", role: "user", email: user.email || "" };
}

async function showAuthenticatedApp(user) {
  authUser = user;
  authProfile = await getAuthProfile(user);
  if (authRole === "admin" && authProfile.role !== "admin") {
    await db.auth.signOut();
    throw new Error("This account is not provisioned for administrator access.");
  }
  $("authGate")?.classList.add("hidden");
  $("appShell")?.classList.remove("hidden");
  const badge = $("authUserBadge");
  if (badge) badge.textContent = `${authProfile.role === "admin" ? "ADMIN" : "USER"} · ${authProfile.full_name || user.email} · ${authProfile.email || user.email || ""}`;
  await refreshAllData();
  dbConnected = true;
  setDbStatus("online", "Supabase Live DB");
  subscribeRealtime();
}

async function initSupabase() {
  if (!window.supabase?.createClient) {
    setAuthMessage("Supabase SDK unavailable. Please refresh and try again.", "error");
    return;
  }
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const { data: { session } } = await db.auth.getSession();
  if (session?.user) {
    try { await showAuthenticatedApp(session.user); } catch (err) { setAuthMessage(err.message, "error"); }
  } else {
    $("authGate")?.classList.remove("hidden");
    $("appShell")?.classList.add("hidden");
  }
  db.auth.onAuthStateChange(async (_event, session) => {
    if (!session?.user) {
      $("authGate")?.classList.remove("hidden");
      $("appShell")?.classList.add("hidden");
      return;
    }
    if (!authUser || authUser.id !== session.user.id) {
      try { await showAuthenticatedApp(session.user); } catch (err) { setAuthMessage(err.message, "error"); }
    }
  });
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $("authSubmit");
  const fd = new FormData(form);
  const email = String(fd.get("email")).trim();
  const password = String(fd.get("password"));
  const fullName = String(fd.get("full_name") || "").trim();
  const isSignup = authMode === "signup" && authRole === "user";
  if (isSignup && !fullName) return setAuthMessage("Please enter your full name.", "error");
  if (password.length < 8) return setAuthMessage("Password must be at least 8 characters.", "error");
  if (submit) { submit.disabled = true; submit.textContent = "Connecting…"; }
  setAuthMessage("");
  setResendVisibility(false);
  try {
    if (authMode === "signup" && authRole === "user") {
      const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: fullName, role: "user" } } });
      if (error) throw error;
      if (!data.session) {
        setAuthMessage(`Check your inbox at ${email} to confirm your CDIRMS account.`, "success");
        setAuthMode("signin");
      } else {
        setAuthMessage("Account created. Loading your portal…", "success");
      }
    } else {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await showAuthenticatedApp(data.user);
    }
  } catch (err) {
    const message = String(err.message || "Unable to complete sign in.");
    const lower = message.toLowerCase();
    if (lower.includes("rate limit") || lower.includes("too many") || lower.includes("email rate")) {
      setAuthMessage("Too many sign-up emails right now. Please try again in a few minutes.", "error");
    } else if (lower.includes("already registered") || lower.includes("user already exists")) {
      setAuthMode("signin");
      setAuthMessage("This email already has an account. Please sign in.", "error");
    } else if (lower.includes("email not confirmed") || lower.includes("email not verified")) {
      setAuthMode("signin");
      setResendVisibility(true);
      setAuthMessage("Please confirm your email first, then sign in.", "error");
    } else if (lower.includes("password") && (lower.includes("8") || lower.includes("weak") || lower.includes("short"))) {
      setAuthMessage("Password must be at least 8 characters.", "error");
    } else {
      setAuthMessage(message, "error");
    }
  } finally {
    if (isSignup) startAuthCooldown("signup");
    if (submit && !authCooldowns.signup) { submit.disabled = false; setAuthMode(authMode); }
  }
}

async function refreshAllData() {
  if (!db) return;
  const [brgyRes, incRes, resRes, txRes, evacRes, logRes] = await Promise.all([
    db.from("barangays").select("*").order("name", { ascending: true }),
    db.from("incidents").select("*").order("created_at", { ascending: false }),
    db.from("resources").select("*").order("id", { ascending: true }),
    db.from("stock_transactions").select("*").order("created_at", { ascending: false }).limit(50),
    db.from("evacuation_centers").select("*").order("center_code", { ascending: true }),
    db.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(100)
  ]);

  if (brgyRes.error) throw brgyRes.error;
  if (incRes.error) throw incRes.error;
  if (resRes.error) throw resRes.error;
  if (txRes.error) throw txRes.error;
  if (evacRes.error) throw evacRes.error;
  if (logRes.error) throw logRes.error;

  if (brgyRes.data?.length) {
    const oldReadings = new Map(BARANGAYS.map((b) => [b.id, b.readings]));
    BARANGAYS = brgyRes.data.map((row) => {
      const obj = makeBarangayObj(row);
      if (oldReadings.has(obj.id)) obj.readings = oldReadings.get(obj.id);
      return obj;
    });
  }
  INCIDENTS = incRes.data || [];
  RESOURCES = resRes.data || [];
  STOCK_TRANSACTIONS = txRes.data || [];
  EVAC_CENTERS = evacRes.data || [];
  ACTIVITY_LOGS = logRes.data || [];

  populateBarangaySelects();
  renderAllViews();
}

function subscribeRealtime() {
  if (!db) return;
  db.channel("cdirms-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "incidents" }, () => fetchIncidents())
    .on("postgres_changes", { event: "*", schema: "public", table: "resources" }, () => fetchResources())
    .on("postgres_changes", { event: "*", schema: "public", table: "stock_transactions" }, () => fetchStockTransactions())
    .on("postgres_changes", { event: "*", schema: "public", table: "evacuation_centers" }, () => fetchEvacCenters())
    .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, () => fetchActivityLogs())
    .subscribe((status) => {
      if (status === "SUBSCRIBED") setDbStatus("online", "Supabase Realtime");
    });
}

async function fetchIncidents() {
  if (!db) return;
  const { data, error } = await db.from("incidents").select("*").order("created_at", { ascending: false });
  if (!error && data) {
    INCIDENTS = data;
    renderAllViews();
  }
}

async function fetchResources() {
  if (!db) return;
  const { data, error } = await db.from("resources").select("*").order("id", { ascending: true });
  if (!error && data) {
    RESOURCES = data;
    renderAllViews();
  }
}

async function fetchStockTransactions() {
  if (!db) return;
  const { data, error } = await db.from("stock_transactions").select("*").order("created_at", { ascending: false }).limit(50);
  if (!error && data) {
    STOCK_TRANSACTIONS = data;
    if (activeSection === "resources") renderStockLedger();
  }
}

async function fetchEvacCenters() {
  if (!db) return;
  const { data, error } = await db.from("evacuation_centers").select("*").order("center_code", { ascending: true });
  if (!error && data) {
    EVAC_CENTERS = data;
    renderAllViews();
  }
}

async function fetchActivityLogs() {
  if (!db) return;
  const { data, error } = await db.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(100);
  if (!error && data) {
    ACTIVITY_LOGS = data;
    renderAllViews();
  }
}

async function logActivity({ category, barangay_id = null, title, details = "", severity = "INFO", actor = "Admin Workspace" }) {
  if (!db) return;
  const { data, error } = await db
    .from("activity_logs")
    .insert({ category, barangay_id: barangay_id || null, title, details, severity, actor })
    .select()
    .single();
  if (!error && data) {
    ACTIVITY_LOGS.unshift(data);
    renderEvents();
    if (activeSection === "activity") renderActivitySection();
  }
}

// ==========================================
// NAVIGATION & ROUTING
// ==========================================

function navigate(hash) {
  location.hash = hash;
}

function setActiveSection(section) {
  activeSection = section;
  ["dashboard", "incidents", "resources", "evacuation", "activity"].forEach((s) => {
    const el = $(`section-${s}`);
    if (el) el.classList.toggle("hidden", s !== section);
  });
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === section);
  });
}

function route() {
  const hash = location.hash || "#/";
  const brgyMatch = hash.match(/^#\/barangay\/(.+)$/);
  if (brgyMatch) {
    currentBarangay = BARANGAYS.find((b) => b.id === brgyMatch[1]) || null;
  } else {
    currentBarangay = null;
  }

  $("detailPage").classList.toggle("hidden", !currentBarangay);

  if (currentBarangay) {
    ["dashboard", "incidents", "resources", "evacuation", "activity"].forEach((s) => {
      $(`section-${s}`).classList.add("hidden");
    });
    renderDetail();
    return;
  }

  const sectionMap = {
    "#/": "dashboard",
    "#/dashboard": "dashboard",
    "#/incidents": "incidents",
    "#/resources": "resources",
    "#/evacuation": "evacuation",
    "#/activity": "activity"
  };
  const nextSection = sectionMap[hash] || "dashboard";
  setActiveSection(nextSection);
  renderActiveWorkspace();
  if (nextSection === "dashboard" && currentView === "map" && map) {
    setTimeout(() => map.invalidateSize(), 100);
  }
}

function renderActiveWorkspace() {
  if (currentBarangay) renderDetail();
  else if (activeSection === "dashboard") renderDashboard();
  else if (activeSection === "incidents") renderIncidentsSection();
  else if (activeSection === "resources") renderResourcesSection();
  else if (activeSection === "evacuation") renderEvacSection();
  else if (activeSection === "activity") renderActivitySection();
}

function renderAllViews() {
  renderDashboard();
  if (currentBarangay) renderDetail();
  if (activeSection === "incidents") renderIncidentsSection();
  if (activeSection === "resources") renderResourcesSection();
  if (activeSection === "evacuation") renderEvacSection();
  if (activeSection === "activity") renderActivitySection();
}

function populateBarangaySelects() {
  const sorted = [...BARANGAYS].sort((a, b) => a.name.localeCompare(b.name));
  const options = sorted.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("");
  ["reportBarangaySelect", "evacBarangaySelect"].forEach((id) => {
    const el = $(id);
    if (el) el.innerHTML = options;
  });
  ["stockAdjustBarangay", "advisoryBarangaySelect"].forEach((id) => {
    const el = $(id);
    if (el) el.innerHTML = `<option value="">Citywide / Central Operations</option>${options}`;
  });
}

// ==========================================
// DASHBOARD & BARANGAY GRID / MAP
// ==========================================

function sensorRow(b, key) {
  const cfg = SENSOR_CONFIG[key], value = b.readings[key], level = sensorLevel(key, value);
  return `<div class="sensor-row"><div class="sensor-label-line"><span>${cfg.icon} &nbsp;${cfg.label}</span><strong class="level-${level}">${fmt(key, value)}${key === "temperature" ? "°C" : key === "humidity" ? "%" : ` ${cfg.unit}`}</strong></div><div class="progress"><i class="${level}" style="width:${percent(key, value)}%"></i></div></div>`;
}

function cardMarkup(b) {
  const status = barangayStatus(b);
  const activeInc = INCIDENTS.filter((i) => i.barangay_id === b.id && ["OPEN", "RESPONDING"].includes(i.status)).length;
  const incBadge = activeInc ? `<span class="sensor-online" style="color:#c52626">${activeInc} active inc.</span>` : `<span class="sensor-online"><i class="dot ${statusClass(status)}"></i>6/6</span>`;
  return `<article class="barangay-card status-${status}" role="button" tabindex="0" data-id="${esc(b.id)}" aria-label="Open details for ${esc(b.name)}">
    <div class="card-main"><div class="card-top"><div class="card-name"><small>BRGY.</small><h3>${esc(b.name)}</h3></div><div class="card-meta"><span class="status-badge ${status}">${status}</span>${incBadge}</div></div>
    ${SENSOR_KEYS.map((k) => sensorRow(b, k)).join("")}</div><div class="card-footer">Updated ${nowTime()}</div></article>`;
}

function filteredBarangays() {
  const q = $("searchInput").value.toLowerCase().trim();
  let list = BARANGAYS.filter((b) => (activeFilter === "ALL" || barangayStatus(b) === activeFilter) && (!q || b.name.toLowerCase().includes(q) || b.captain.toLowerCase().includes(q)));
  const sort = $("sortSelect").value;
  if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === "population") list.sort((a, b) => b.population - a.population);
  else list.sort((a, b) => RISK_ORDER[barangayStatus(b)] - RISK_ORDER[barangayStatus(a)]);
  return list;
}

function renderResourceAlertsBanner() {
  const container = $("resourceAlertList");
  if (!container) return;
  const flagged = RESOURCES.filter((r) => resourceStockState(r) !== "OK");
  if (!RESOURCES.length) {
    container.innerHTML = `<span class="muted-inline">Loading inventory alerts…</span>`;
    return;
  }
  if (!flagged.length) {
    container.innerHTML = `<div class="resource-alert ok-tag-box"><strong>All ${RESOURCES.length} resource items adequately stocked</strong></div>`;
    return;
  }
  container.innerHTML = flagged.map((r) => {
    const st = resourceStockState(r);
    const tag = st === "OUT" ? `<b class="out-tag">Out</b>` : `<b class="low-tag">Low</b>`;
    return `<button type="button" class="resource-alert" data-jump="resources"><strong>${esc(r.name)}</strong><span>· ${Number(r.quantity).toLocaleString()} ${esc(r.unit)}</span>${tag}</button>`;
  }).join("");
  container.querySelectorAll("[data-jump='resources']").forEach((btn) => {
    btn.addEventListener("click", () => navigate("#/resources"));
  });
}

function renderSummary() {
  const counts = { NORMAL: 0, ELEVATED: 0, HIGH: 0, CRITICAL: 0 };
  BARANGAYS.forEach((b) => counts[barangayStatus(b)]++);
  $("summaryPills").innerHTML = Object.entries(counts).map(([s, n]) => `<span class="summary-pill ${statusClass(s)}"><i class="dot ${statusClass(s)}"></i> &nbsp;${n} &nbsp;${s}</span>`).join("") + `<span class="summary-text">Showing ${filteredBarangays().length} of ${BARANGAYS.length} barangays</span>`;

  const alerts = BARANGAYS.filter((b) => barangayStatus(b) !== "NORMAL").length;
  $("statAlerts").textContent = alerts;
  $("statCritical").textContent = counts.CRITICAL;
  $("statPopulation").textContent = BARANGAYS.reduce((sum, b) => sum + b.population, 0).toLocaleString("en-US");
  $("statBarangays").textContent = `${BARANGAYS.length} / ${BARANGAYS.length}`;
  $("statSensors").textContent = `${BARANGAYS.length * 6} / ${BARANGAYS.length * 6}`;
  $("sensorLiveCount").textContent = `${BARANGAYS.length * 6} simulated sensors`;

  const totalCap = EVAC_CENTERS.reduce((sum, c) => sum + Number(c.capacity || 0), 0);
  const totalOcc = EVAC_CENTERS.reduce((sum, c) => sum + Number(c.occupancy || 0), 0);
  $("statCapacity").textContent = totalCap ? totalCap.toLocaleString("en-US") : "4,800";
  const capLabel = $("statCapacity")?.nextElementSibling;
  if (capLabel && totalCap) {
    capLabel.textContent = `Evacuation Capacity (${totalOcc.toLocaleString()} occupied)`;
  }
}

function renderGrid() {
  const list = filteredBarangays();
  $("barangayGrid").innerHTML = list.length ? list.map(cardMarkup).join("") : `<p class="empty-state">No barangays match your search.</p>`;
  const summaryText = $("summaryPills").querySelector(".summary-text");
  if (summaryText) summaryText.textContent = `Showing ${list.length} of ${BARANGAYS.length} barangays`;
  $("barangayGrid").querySelectorAll(".barangay-card").forEach((card) => {
    const open = () => navigate(`#/barangay/${card.dataset.id}`);
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
}

function pushEvent(b, key) {
  const cfg = SENSOR_CONFIG[key], level = barangayStatus(b);
  sensorEvents.unshift({
    name: b.name,
    status: level,
    reading: `${cfg.label} at ${fmt(key, b.readings[key])}${key === "rainfall" ? "mm/hr" : key === "flood" ? "cm" : key === "wind" ? "km/h" : ""}`,
    time: nowTime()
  });
  sensorEvents = sensorEvents.slice(0, 30);
  renderEvents();
}

function renderEvents() {
  const dbRows = ACTIVITY_LOGS.slice(0, 8).map((log) => ({
    name: log.barangay_id ? `Brgy. ${barangayName(log.barangay_id)}` : "Operations Center",
    status: log.severity === "INFO" ? "NORMAL" : log.severity,
    badgeText: log.severity,
    reading: log.title,
    time: timeAgo(log.created_at)
  }));
  const simRows = sensorEvents.slice(0, 12).map((e) => ({
    name: `Brgy. ${e.name}`,
    status: e.status,
    badgeText: e.status,
    reading: e.reading,
    time: e.time
  }));
  const combined = [...dbRows, ...simRows].slice(0, 20);
  $("eventLog").innerHTML = combined.map((e) => `<div class="event-item"><div class="event-title"><i class="dot ${statusClass(e.status)}"></i>${esc(e.name)}<span class="status-badge ${esc(e.badgeText)}">${esc(e.badgeText)}</span></div><p>${esc(e.reading)}</p><time>${esc(e.time)}</time></div>`).join("");
}

function renderDashboard() {
  renderResourceAlertsBanner();
  renderSummary();
  renderGrid();
  renderEvents();
  updateMapMarkers();
  updateShelterMarkers();
}

// ==========================================
// BARANGAY DETAIL PAGE
// ==========================================

function renderDetail() {
  const b = currentBarangay;
  if (!b) return;
  const status = barangayStatus(b);
  $("breadcrumbName").textContent = b.name;
  $("detailTitle").textContent = b.name;
  $("detailStatus").textContent = status;
  $("detailStatus").className = `status-badge ${status}`;
  $("detailOverall").textContent = status;
  $("detailPopulation").textContent = b.population.toLocaleString();
  $("detailClassification").textContent = b.classification;
  $("reportBarangay").textContent = b.name;

  const alert = $("alertBanner");
  if (status === "NORMAL") {
    alert.classList.add("hidden");
  } else {
    alert.className = `alert-banner ${status}`;
    alert.textContent = `⚠ ${status} ALERT — Rainfall ${fmt("rainfall", b.readings.rainfall)}mm/hr · Flood Level ${fmt("flood", b.readings.flood)}cm · Wind ${fmt("wind", b.readings.wind)}km/h · Temperature ${fmt("temperature", b.readings.temperature)}°C · Seismic ${fmt("seismic", b.readings.seismic)}Gal`;
  }

  $("sensorDetailGrid").innerHTML = SENSOR_KEYS.map((k) => {
    const c = SENSOR_CONFIG[k], v = b.readings[k], level = sensorLevel(k, v);
    return `<article class="sensor-detail-card"><div class="sensor-detail-top"><div class="sensor-detail-name"><span>${c.icon}</span>${c.label}</div><span class="status-badge ${level}">${level}</span></div><small>SENSOR · LIVE</small><div class="sensor-value">${fmt(k, v)} <em>${c.unit}</em></div><div class="progress"><i class="${level}" style="width:${percent(k, v)}%"></i></div><div class="threshold-line"><span>0</span><span>Threshold: ${c.thresholds[0]}</span><span>${c.max}</span></div></article>`;
  }).join("");

  $("barangayInfoRows").innerHTML = [
    ["Name", b.name],
    ["Captain", b.captain],
    ["City", "Talisay City, Negros Occidental"],
    ["Classification", b.classification],
    ["Population", `${b.population.toLocaleString()} residents`],
    ["Land Area", `${b.landArea} km²`]
  ].map(([k, v]) => `<div class="info-row"><span>${k}</span><b>${esc(v)}</b></div>`).join("");

  $("iotStatusRows").innerHTML = SENSOR_KEYS.map((k) => {
    const c = SENSOR_CONFIG[k], v = b.readings[k], l = sensorLevel(k, v);
    return `<div class="iot-row"><span>${c.icon} &nbsp;${c.label}</span><b>${fmt(k, v)} ${c.unit} &nbsp;<i class="dot ${statusClass(l)}"></i></b></div>`;
  }).join("");

  const localShelters = EVAC_CENTERS.filter((e) => e.barangay_id === b.id);
  $("barangaySheltersRows").innerHTML = localShelters.length
    ? localShelters.map((s) => `<div class="info-row"><span>${esc(s.name)} (${esc(s.status)})</span><b>${s.occupancy} / ${s.capacity} evacuees</b></div>`).join("")
    : `<p class="muted-inline" style="margin:6px 0 0">No shelter directly inside this barangay. Check the Evacuation Centers view for nearby open shelters.</p>`;

  renderDetailIncidents();
}

function renderDetailIncidents() {
  const b = currentBarangay;
  if (!b) return;
  const items = INCIDENTS.filter((i) => i.barangay_id === b.id);
  $("incidentList").innerHTML = items.length
    ? items.map((i) => `
      <article class="incident-card">
        <div class="incident-icon">🚨</div>
        <div class="incident-content">
          <strong>${esc(i.incident_type)}</strong>
          <span class="status-badge ${esc(i.severity)}">${esc(i.severity)}</span>
          <span class="status-badge ${esc(i.status)}">${esc(i.status)}</span>
          <p>${esc(i.incident_code)} · Brgy. ${esc(b.name)} · ${timeAgo(i.created_at)} · Reporter: ${esc(i.reporter_name)}</p>
        </div>
        <button class="view-incident" data-manage-incident="${i.id}">Manage</button>
      </article>`).join("")
    : `<p class="empty-state">No incident reports recorded for this barangay.</p>`;

  $("incidentList").querySelectorAll("[data-manage-incident]").forEach((btn) => {
    btn.addEventListener("click", () => openManageIncidentModal(Number(btn.dataset.manageIncident)));
  });
}

function switchTab(tab) {
  document.querySelectorAll(".tab-btn").forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
  ["sensors", "incidents", "info"].forEach((x) => {
    $(`${x === "sensors" ? "sensor" : x === "incidents" ? "incident" : "info"}Tab`).classList.toggle("hidden", x !== tab);
  });
}

// ==========================================
// INCIDENTS SECTION
// ==========================================

function renderIncidentsSection() {
  const total = INCIDENTS.length;
  const active = INCIDENTS.filter((i) => ["OPEN", "RESPONDING"].includes(i.status)).length;
  const resolved = INCIDENTS.filter((i) => ["RESOLVED", "CLOSED"].includes(i.status)).length;
  const critical = INCIDENTS.filter((i) => i.severity === "CRITICAL" && ["OPEN", "RESPONDING"].includes(i.status)).length;

  $("incidentsKpis").innerHTML = `
    <div class="kpi-card"><span>Total Reports</span><strong>${total}</strong><small>All recorded barangay incidents</small></div>
    <div class="kpi-card kpi-warn"><span>Active / Responding</span><strong>${active}</strong><small>Requires monitoring or dispatch</small></div>
    <div class="kpi-card kpi-ok"><span>Resolved / Closed</span><strong>${resolved}</strong><small>Completed response actions</small></div>
    <div class="kpi-card kpi-crit"><span>Active Critical</span><strong>${critical}</strong><small>Highest priority dispatches</small></div>
  `;

  const q = $("incidentSearchInput").value.toLowerCase().trim();
  const sev = $("incidentSeverityFilter").value;
  const filtered = INCIDENTS.filter((i) => {
    if (incidentStatusFilter !== "ALL" && i.status !== incidentStatusFilter) return false;
    if (sev !== "ALL" && i.severity !== sev) return false;
    if (!q) return true;
    const brgy = barangayName(i.barangay_id).toLowerCase();
    return (
      i.incident_code.toLowerCase().includes(q) ||
      i.incident_type.toLowerCase().includes(q) ||
      i.reporter_name.toLowerCase().includes(q) ||
      i.description.toLowerCase().includes(q) ||
      brgy.includes(q)
    );
  });

  $("incidentsDirectoryList").innerHTML = filtered.length
    ? filtered.map((i) => `
      <article class="directory-card">
        <div class="directory-card-main">
          <div class="directory-card-top">
            <span class="code-pill">${esc(i.incident_code)}</span>
            <strong>${esc(i.incident_type)} — Brgy. ${esc(barangayName(i.barangay_id))}</strong>
            <span class="status-badge ${esc(i.severity)}">${esc(i.severity)}</span>
            <span class="status-badge ${esc(i.status)}">${esc(i.status)}</span>
          </div>
          <p class="directory-desc">${esc(i.description || "No description provided.")}</p>
          <div class="directory-meta">
            <span>Reporter: ${esc(i.reporter_name)}</span>
            <span>Team: ${esc(i.assigned_team || "Unassigned")}</span>
            <span>Logged: ${formatDateTime(i.created_at)} (${timeAgo(i.created_at)})</span>
            ${i.notes ? `<span>Notes: ${esc(i.notes)}</span>` : ""}
          </div>
        </div>
        <div class="directory-actions">
          <button type="button" class="btn btn-outline btn-sm" data-view-brgy="${esc(i.barangay_id)}">Barangay</button>
          <button type="button" class="btn btn-navy btn-sm" data-manage-incident="${i.id}">Manage</button>
        </div>
      </article>`).join("")
    : `<p class="empty-state">No incidents match the selected filters.</p>`;

  $("incidentsDirectoryList").querySelectorAll("[data-manage-incident]").forEach((btn) => {
    btn.addEventListener("click", () => openManageIncidentModal(Number(btn.dataset.manageIncident)));
  });
  $("incidentsDirectoryList").querySelectorAll("[data-view-brgy]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(`#/barangay/${btn.dataset.viewBrgy}`));
  });
}

// ==========================================
// RESOURCES SECTION
// ==========================================

function renderResourcesSection() {
  const total = RESOURCES.length;
  const outCount = RESOURCES.filter((r) => resourceStockState(r) === "OUT").length;
  const lowCount = RESOURCES.filter((r) => resourceStockState(r) === "LOW").length;
  const okCount = total - outCount - lowCount;

  $("resourcesKpis").innerHTML = `
    <div class="kpi-card"><span>Tracked Item Types</span><strong>${total}</strong><small>Stored across city depots</small></div>
    <div class="kpi-card kpi-ok"><span>Adequately Stocked</span><strong>${okCount}</strong><small>Above minimum reserve</small></div>
    <div class="kpi-card kpi-warn"><span>Low Stock Alerts</span><strong>${lowCount}</strong><small>At or below threshold</small></div>
    <div class="kpi-card kpi-crit"><span>Out of Stock</span><strong>${outCount}</strong><small>Immediate replenishment needed</small></div>
  `;

  const q = $("resourceSearchInput").value.toLowerCase().trim();
  const cat = $("resourceCategoryFilter").value;
  const filtered = RESOURCES.filter((r) => {
    const st = resourceStockState(r);
    if (resourceStockFilter !== "ALL" && st !== resourceStockFilter) return false;
    if (cat !== "ALL" && r.category !== cat) return false;
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.resource_code.toLowerCase().includes(q) ||
      r.location.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q)
    );
  });

  $("resourcesGrid").innerHTML = filtered.length
    ? filtered.map((r) => {
      const st = resourceStockState(r);
      const badgeCls = st === "OUT" ? "CRITICAL" : st === "LOW" ? "HIGH" : "NORMAL";
      const badgeLabel = st === "OUT" ? "OUT OF STOCK" : st === "LOW" ? "LOW STOCK" : "IN STOCK";
      const pct = r.min_level > 0 ? Math.min(100, Math.max(2, (r.quantity / (r.min_level * 2)) * 100)) : 100;
      return `
        <article class="resource-card stock-${st}">
          <div class="resource-card-head">
            <div>
              <span class="resource-cat">${esc(r.resource_code)} · ${esc(r.category)}</span>
              <h3>${esc(r.name)}</h3>
            </div>
            <span class="status-badge ${badgeCls}">${badgeLabel}</span>
          </div>
          <div class="resource-qty-row">
            <strong>${Number(r.quantity).toLocaleString()} <small style="font-size:13px;font-weight:600;color:#61799e">${esc(r.unit)}</small></strong>
            <span>Min: ${Number(r.min_level).toLocaleString()} ${esc(r.unit)}</span>
          </div>
          <div class="progress"><i class="${badgeCls}" style="width:${r.quantity === 0 ? 0 : pct}%"></i></div>
          <div class="resource-meta">
            <div><b>Location:</b> ${esc(r.location)}</div>
            ${r.notes ? `<div>${esc(r.notes)}</div>` : ""}
          </div>
          <div class="resource-actions">
            <div class="stepper-group">
              <button type="button" class="step-btn" data-res-step="${r.id}" data-delta="-10" ${r.quantity === 0 ? "disabled" : ""}>-10</button>
              <button type="button" class="step-btn" data-res-step="${r.id}" data-delta="-1" ${r.quantity === 0 ? "disabled" : ""}>-1</button>
              <button type="button" class="step-btn" data-res-step="${r.id}" data-delta="1">+1</button>
              <button type="button" class="step-btn" data-res-step="${r.id}" data-delta="10">+10</button>
            </div>
            <div class="stepper-group">
              <button type="button" class="btn btn-outline btn-sm" data-res-adjust="${r.id}">+ Add / Dispatch</button>
              <button type="button" class="btn btn-navy btn-sm" data-res-edit="${r.id}">Edit</button>
            </div>
          </div>
        </article>`;
    }).join("")
    : `<p class="empty-state">No resources match the selected filters.</p>`;

  $("resourcesGrid").querySelectorAll("[data-res-step]").forEach((btn) => {
    btn.addEventListener("click", () => quickAdjustResource(Number(btn.dataset.resStep), Number(btn.dataset.delta)));
  });
  $("resourcesGrid").querySelectorAll("[data-res-adjust]").forEach((btn) => {
    btn.addEventListener("click", () => openStockAdjustModal(Number(btn.dataset.resAdjust)));
  });
  $("resourcesGrid").querySelectorAll("[data-res-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openResourceModal(Number(btn.dataset.resEdit)));
  });

  renderStockLedger();
}

function renderStockLedger() {
  const body = $("stockLedgerBody");
  const countEl = $("stockLedgerCount");
  if (!body) return;
  if (countEl) countEl.textContent = `${STOCK_TRANSACTIONS.length} latest records`;
  if (!STOCK_TRANSACTIONS.length) {
    body.innerHTML = `<tr><td colspan="6" class="muted-inline">No stock transactions recorded yet.</td></tr>`;
    return;
  }
  body.innerHTML = STOCK_TRANSACTIONS.map((tx) => {
    const delta = Number(tx.quantity_change);
    const deltaCls = delta > 0 ? "delta-pos" : delta < 0 ? "delta-neg" : "delta-zero";
    const deltaText = delta > 0 ? `+${delta} ${esc(tx.unit)}` : `${delta} ${esc(tx.unit)}`;
    const dest = tx.barangay_id ? `Brgy. ${barangayName(tx.barangay_id)}` : "Central Warehouse";
    const detail = tx.remarks ? `${dest} · ${tx.remarks}` : dest;
    return `
      <tr>
        <td>${formatDateTime(tx.created_at)}</td>
        <td><strong>${esc(tx.resource_name)}</strong> <span class="code-pill">${esc(tx.resource_code)}</span></td>
        <td><span class="status-badge ${esc(tx.action)}">${esc(tx.action.replace("_", " "))}</span></td>
        <td><span class="${deltaCls}">${deltaText}</span></td>
        <td>${tx.previous_quantity} → <strong>${tx.new_quantity}</strong> ${esc(tx.unit)}</td>
        <td>${esc(detail)}</td>
      </tr>`;
  }).join("");
}

async function quickAdjustResource(id, delta) {
  const lockKey = `res-${id}`;
  if (!db || pendingLocks.has(lockKey)) return;
  const item = RESOURCES.find((r) => r.id === id);
  if (!item) return;
  if (delta < 0 && item.quantity <= 0) return;

  const actualDelta = delta < 0 ? -Math.min(Math.abs(delta), Number(item.quantity)) : delta;
  if (actualDelta === 0) return;

  pendingLocks.add(lockKey);
  try {
    const { data, error } = await db.rpc("adjust_resource_stock", {
      p_resource_id: id,
      p_delta: actualDelta,
      p_barangay_id: null,
      p_remarks: actualDelta > 0 ? "Quick stock addition" : "Quick stock dispatch",
      p_performed_by: "Admin Workspace"
    });
    if (error) {
      showToast(`Database update failed: ${error.message}`, "error");
      return;
    }
    RESOURCES = RESOURCES.map((r) => (r.id === id ? data : r));
    await Promise.all([fetchStockTransactions(), fetchActivityLogs()]);
    renderAllViews();
    const verb = actualDelta > 0 ? `Added +${actualDelta}` : `Dispatched ${Math.abs(actualDelta)}`;
    showToast(`${data.name}: ${verb} ${data.unit} saved to database (now ${data.quantity}).`);
  } finally {
    pendingLocks.delete(lockKey);
  }
}

// ==========================================
// EVACUATION CENTERS SECTION
// ==========================================

function renderEvacSection() {
  const total = EVAC_CENTERS.length;
  const openCount = EVAC_CENTERS.filter((c) => c.status === "Open").length;
  const totalCap = EVAC_CENTERS.reduce((sum, c) => sum + Number(c.capacity), 0);
  const totalOcc = EVAC_CENTERS.reduce((sum, c) => sum + Number(c.occupancy), 0);
  const avail = Math.max(0, totalCap - totalOcc);

  $("evacKpis").innerHTML = `
    <div class="kpi-card"><span>Evacuation Centers</span><strong>${total}</strong><small>${openCount} shelters currently open</small></div>
    <div class="kpi-card kpi-ok"><span>Available Capacity</span><strong>${avail.toLocaleString()}</strong><small>Out of ${totalCap.toLocaleString()} total slots</small></div>
    <div class="kpi-card kpi-warn"><span>Current Evacuees</span><strong>${totalOcc.toLocaleString()}</strong><small>${totalCap ? Math.round((totalOcc / totalCap) * 100) : 0}% citywide shelter load</small></div>
    <div class="kpi-card kpi-crit"><span>Full / Closed</span><strong>${total - openCount}</strong><small>Full or undergoing repair</small></div>
  `;

  const q = $("evacSearchInput").value.toLowerCase().trim();
  const filtered = EVAC_CENTERS.filter((c) => {
    if (evacStatusFilter !== "ALL" && c.status !== evacStatusFilter) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.center_code.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q) ||
      c.contact_person.toLowerCase().includes(q) ||
      barangayName(c.barangay_id).toLowerCase().includes(q)
    );
  });

  $("evacGrid").innerHTML = filtered.length
    ? filtered.map((c) => {
      const pct = c.capacity ? Math.min(100, Math.round((c.occupancy / c.capacity) * 100)) : 0;
      const badgeCls = c.status === "Open" ? "NORMAL" : c.status === "Full" ? "HIGH" : "CLOSED";
      const barCls = pct >= 95 ? "CRITICAL" : pct >= 75 ? "HIGH" : pct >= 45 ? "ELEVATED" : "NORMAL";
      const isClosed = c.status === "Closed";
      return `
        <article class="evac-card status-${esc(c.status)}">
          <div class="evac-card-head">
            <div>
              <span class="resource-cat">${esc(c.center_code)} · Brgy. ${esc(barangayName(c.barangay_id))}</span>
              <h3>${esc(c.name)}</h3>
            </div>
            <span class="status-badge ${badgeCls}">${esc(c.status.toUpperCase())}</span>
          </div>
          <div class="evac-occ-row">
            <strong>${Number(c.occupancy).toLocaleString()} <small style="font-size:13px;font-weight:600;color:#61799e">/ ${Number(c.capacity).toLocaleString()}</small></strong>
            <span>${pct}% occupied</span>
          </div>
          <div class="progress"><i class="${barCls}" style="width:${pct}%"></i></div>
          <div class="evac-meta">
            <div><b>Address:</b> ${esc(c.address)}</div>
            <div><b>Contact:</b> ${esc(c.contact_person)}${c.contact_phone ? ` · ${esc(c.contact_phone)}` : ""}</div>
          </div>
          <div class="evac-actions">
            <div class="stepper-group">
              <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="-10" ${isClosed || c.occupancy === 0 ? "disabled" : ""}>-10</button>
              <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="-1" ${isClosed || c.occupancy === 0 ? "disabled" : ""}>-1</button>
              <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="1" ${isClosed || c.occupancy >= c.capacity ? "disabled" : ""}>+1</button>
              <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="10" ${isClosed || c.occupancy >= c.capacity ? "disabled" : ""}>+10</button>
            </div>
            <button type="button" class="btn btn-navy btn-sm" data-evac-edit="${c.id}">Manage Shelter</button>
          </div>
        </article>`;
    }).join("")
    : `<p class="empty-state">No evacuation centers match your filter.</p>`;

  $("evacGrid").querySelectorAll("[data-evac-step]").forEach((btn) => {
    btn.addEventListener("click", () => quickAdjustOccupancy(Number(btn.dataset.evacStep), Number(btn.dataset.delta)));
  });
  $("evacGrid").querySelectorAll("[data-evac-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openEvacModal(Number(btn.dataset.evacEdit)));
  });
}

async function quickAdjustOccupancy(id, delta) {
  const lockKey = `evac-${id}`;
  if (!db || pendingLocks.has(lockKey)) return;
  const center = EVAC_CENTERS.find((c) => c.id === id);
  if (!center) return;
  const prevOcc = Number(center.occupancy);

  pendingLocks.add(lockKey);
  try {
    const { data, error } = await db.rpc("adjust_shelter_occupancy", {
      p_center_id: id,
      p_delta: delta,
      p_performed_by: "Camp Management"
    });
    if (error) {
      showToast(`Failed to update shelter: ${error.message}`, "error");
      return;
    }
    EVAC_CENTERS = EVAC_CENTERS.map((c) => (c.id === id ? data : c));
    await fetchActivityLogs();
    renderAllViews();
    const diff = Number(data.occupancy) - prevOcc;
    if (diff !== 0) {
      const action = diff > 0 ? `Checked in +${diff}` : `Checked out ${Math.abs(diff)}`;
      showToast(`${data.name}: ${action} (${data.occupancy}/${data.capacity})`);
    }
  } finally {
    pendingLocks.delete(lockKey);
  }
}

// ==========================================
// ACTIVITY LOG SECTION
// ==========================================

function renderActivitySection() {
  const q = $("activitySearchInput").value.toLowerCase().trim();
  const filtered = ACTIVITY_LOGS.filter((log) => {
    if (activityCategoryFilter !== "ALL" && log.category !== activityCategoryFilter) return false;
    if (!q) return true;
    return (
      log.title.toLowerCase().includes(q) ||
      (log.details || "").toLowerCase().includes(q) ||
      (log.actor || "").toLowerCase().includes(q) ||
      barangayName(log.barangay_id).toLowerCase().includes(q)
    );
  });

  $("activityTimeline").innerHTML = filtered.length
    ? filtered.map((log) => `
      <article class="activity-row">
        <div class="activity-row-main">
          <div class="activity-row-head">
            <span class="code-pill">${esc(log.category.toUpperCase())}</span>
            <span class="status-badge ${esc(log.severity)}">${esc(log.severity)}</span>
            <strong>${esc(log.title)}</strong>
          </div>
          ${log.details ? `<p>${esc(log.details)}</p>` : ""}
          <div class="activity-row-meta">
            <span>Actor: ${esc(log.actor)}</span>
            <span>Area: ${esc(log.barangay_id ? `Brgy. ${barangayName(log.barangay_id)}` : "Citywide")}</span>
            <span>Time: ${formatDateTime(log.created_at)} (${timeAgo(log.created_at)})</span>
          </div>
        </div>
      </article>`).join("")
    : `<p class="empty-state">No activity logs match the selected filters.</p>`;
}

// ==========================================
// MODALS & FORMS
// ==========================================

function openModal(id) {
  $(id)?.classList.remove("hidden");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
}

function setChangePasswordMessage(message, type = "") {
  const el = $("changePasswordMessage");
  if (!el) return;
  el.textContent = message;
  el.className = `auth-message ${type}`;
}

async function handleChangePassword(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $("changePasswordSubmit");
  const fd = new FormData(form);
  const currentPassword = String(fd.get("current_password") || "");
  const newPassword = String(fd.get("new_password") || "");
  const confirmPassword = String(fd.get("confirm_password") || "");
  if (newPassword.length < 8) return setChangePasswordMessage("New password must be at least 8 characters.", "error");
  if (newPassword !== confirmPassword) return setChangePasswordMessage("The new passwords do not match.", "error");
  if (!authUser?.email) return setChangePasswordMessage("Your authenticated email could not be determined. Please sign in again.", "error");
  if (submit) { submit.disabled = true; submit.textContent = "Updating password…"; }
  setChangePasswordMessage("");
  try {
    const { error: reauthError } = await db.auth.signInWithPassword({ email: authUser.email, password: currentPassword });
    if (reauthError) throw new Error("The current password is incorrect.");
    const { error } = await db.auth.updateUser({ password: newPassword });
    if (error) throw error;
    form.reset();
    setChangePasswordMessage("Password updated successfully.", "success");
    setTimeout(() => closeModal("changePasswordModal"), 900);
  } catch (err) {
    setChangePasswordMessage(String(err.message || "Unable to update your password."), "error");
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = "Update password"; }
  }
}

function openReportModal(prefillBarangayId = null) {
  const form = $("reportForm");
  form.reset();
  if (prefillBarangayId) $("reportBarangaySelect").value = prefillBarangayId;
  else if (currentBarangay) $("reportBarangaySelect").value = currentBarangay.id;
  openModal("reportModal");
}

function openManageIncidentModal(id) {
  const inc = INCIDENTS.find((x) => x.id === id);
  if (!inc) return;
  const form = $("manageIncidentForm");
  form.elements.id.value = inc.id;
  form.elements.status.value = inc.status;
  form.elements.severity.value = inc.severity;
  form.elements.assigned_team.value = inc.assigned_team || "";
  form.elements.notes.value = inc.notes || "";
  $("manageIncidentMeta").innerHTML = `
    <strong>${esc(inc.incident_code)} · ${esc(inc.incident_type)}</strong><br>
    Barangay: <b>${esc(barangayName(inc.barangay_id))}</b> · Reporter: ${esc(inc.reporter_name)}<br>
    ${esc(inc.description)}
  `;
  openModal("manageIncidentModal");
}

function openResourceModal(id = null) {
  const form = $("resourceForm");
  form.reset();
  const delBtn = $("deleteResourceBtn");
  if (id) {
    const item = RESOURCES.find((r) => r.id === id);
    if (!item) return;
    $("resourceModalTitle").textContent = `Edit Resource (${item.resource_code})`;
    form.elements.id.value = item.id;
    form.elements.name.value = item.name;
    form.elements.category.value = item.category;
    form.elements.unit.value = item.unit;
    form.elements.quantity.value = item.quantity;
    form.elements.min_level.value = item.min_level;
    form.elements.location.value = item.location;
    form.elements.notes.value = item.notes || "";
    delBtn.classList.remove("hidden");
  } else {
    $("resourceModalTitle").textContent = "Add Resource Item";
    form.elements.id.value = "";
    form.elements.min_level.value = 20;
    form.elements.location.value = "CDRRMO Central Warehouse";
    delBtn.classList.add("hidden");
  }
  openModal("resourceModal");
}

function updateStockAdjustMeta() {
  const select = $("stockAdjustResourceSelect");
  const item = RESOURCES.find((r) => r.id === Number(select?.value));
  const meta = $("stockAdjustMeta");
  if (!meta) return;
  if (!item) {
    meta.innerHTML = `<span class="muted-inline">Select a resource item to update its stock in Supabase.</span>`;
    return;
  }
  meta.innerHTML = `
    <strong>${esc(item.name)}</strong> (${esc(item.resource_code)})<br>
    Current Stock in DB: <b>${item.quantity} ${esc(item.unit)}</b> · Min: ${item.min_level} · ${esc(item.location)}
  `;
}

function openStockAdjustModal(id = null, defaultMode = "restock") {
  if (!RESOURCES.length) {
    showToast("Add a resource item first before adding stock.", "warn");
    return openResourceModal();
  }
  const form = $("stockAdjustForm");
  form.reset();
  const select = $("stockAdjustResourceSelect");
  select.innerHTML = RESOURCES.map((r) => `<option value="${r.id}">${esc(r.name)} (${r.quantity} ${esc(r.unit)})</option>`).join("");
  select.value = String(id || RESOURCES[0].id);
  form.elements.mode.value = defaultMode;
  form.elements.amount.value = 10;
  updateStockAdjustMeta();
  openModal("stockAdjustModal");
}

function openEvacModal(id = null) {
  const form = $("evacForm");
  form.reset();
  const delBtn = $("deleteEvacBtn");
  if (id) {
    const center = EVAC_CENTERS.find((c) => c.id === id);
    if (!center) return;
    $("evacModalTitle").textContent = `Manage Shelter (${center.center_code})`;
    form.elements.id.value = center.id;
    form.elements.name.value = center.name;
    form.elements.barangay_id.value = center.barangay_id;
    form.elements.address.value = center.address;
    form.elements.capacity.value = center.capacity;
    form.elements.occupancy.value = center.occupancy;
    form.elements.status.value = center.status;
    form.elements.contact_person.value = center.contact_person;
    form.elements.contact_phone.value = center.contact_phone || "";
    delBtn.classList.remove("hidden");
  } else {
    $("evacModalTitle").textContent = "Add Evacuation Center";
    form.elements.id.value = "";
    form.elements.occupancy.value = 0;
    form.elements.status.value = "Open";
    delBtn.classList.add("hidden");
  }
  openModal("evacModal");
}

// ==========================================
// LEAFLET MAP & WEATHER & SIMULATION
// ==========================================

function setView(view) {
  currentView = view;
  $("gridToggle").classList.toggle("active", view === "grid");
  $("mapToggle").classList.toggle("active", view === "map");
  $("barangayGrid").classList.toggle("hidden", view !== "grid");
  $("mapPanel").classList.toggle("hidden", view !== "map");
  if (view === "map") {
    initMap();
    setTimeout(() => map && map.invalidateSize(), 100);
  }
}

function updateShelterMarkers() {
  if (!map || !shelterLayerGroup || !window.L) return;
  shelterLayerGroup.clearLayers();
  EVAC_CENTERS.forEach((c) => {
    const brgy = BARANGAYS.find((b) => b.id === c.barangay_id);
    const lat = c.lat ?? brgy?.lat;
    const lng = c.lng ?? brgy?.lng;
    if (!lat || !lng) return;
    const cls = c.status === "Full" ? "full" : c.status === "Closed" ? "closed" : "";
    const icon = L.divIcon({
      className: "",
      html: `<div class="shelter-map-pin ${cls}" title="${esc(c.name)}">⌂</div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
    L.marker([lat, lng], { icon })
      .bindPopup(`<div class="map-popup"><h4>${esc(c.name)}</h4><p><b>Status:</b> ${esc(c.status)}<br><b>Occupancy:</b> ${c.occupancy} / ${c.capacity}<br><b>Contact:</b> ${esc(c.contact_person)}</p><button type="button" onclick="location.hash='#/evacuation'">Manage Shelters</button></div>`)
      .addTo(shelterLayerGroup);
  });
}

async function initMap() {
  if (map || !window.L) return;
  map = L.map("barangayMap", { preferCanvas: true }).setView([10.7366, 122.9664], 12);

  const streets = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: 'Tiles &copy; Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community'
  });
  streets.addTo(map);
  shelterLayerGroup = L.layerGroup().addTo(map);
  L.control.layers({ "Street map": streets, "Satellite imagery": satellite }, { "Evacuation Centers": shelterLayerGroup }, { position: "topright" }).addTo(map);
  updateShelterMarkers();

  const statusColor = { NORMAL: "#22c55e", ELEVATED: "#eab308", HIGH: "#f97316", CRITICAL: "#ef4444" };
  const boundaryUrl = "https://portal.georisk.gov.ph/arcgis/rest/services/PSA/Barangay/MapServer/4/query?" + new URLSearchParams({
    where: "city_name='Talisay' AND prov_name='Negros Occidental'",
    outFields: "reg_name,prov_name,city_name,brgy_name,brgy_code",
    returnGeometry: "true", outSR: "4326", f: "geojson"
  }).toString();

  try {
    const response = await fetch(boundaryUrl);
    if (!response.ok) throw new Error("Boundary service returned " + response.status);
    const geojson = await response.json();
    if (!geojson.features || !geojson.features.length) throw new Error("No barangay boundary features were returned.");

    const normalize = (value) => String(value || "").toLowerCase().replace(/\(pob\.\)|\(poblacion\)/g, "").replace(/[^a-z0-9]/g, "");
    const featureByName = new Map(BARANGAYS.map((b) => [normalize(b.name), b]));
    const matched = geojson.features.filter((feature) => featureByName.has(normalize(feature.properties?.brgy_name)));

    barangayGeoLayer = L.geoJSON({ type: "FeatureCollection", features: matched }, {
      style: (feature) => {
        const b = featureByName.get(normalize(feature.properties?.brgy_name));
        const status = b ? barangayStatus(b) : "NORMAL";
        return { color: statusColor[status], weight: 2, opacity: 0.95, fillColor: statusColor[status], fillOpacity: 0.22 };
      },
      onEachFeature: (feature, layer) => {
        const sourceName = feature.properties?.brgy_name || "Barangay";
        const b = featureByName.get(normalize(sourceName));
        if (!b) return;
        mapLayers.set(b.id, layer);
        const center = layer.getBounds().getCenter();
        const previewUrl = "https://staticmap.openstreetmap.de/staticmap.php?" + new URLSearchParams({
          center: `${center.lat},${center.lng}`, zoom: "14", size: "280x150", maptype: "mapnik"
        }).toString();
        const preview = `<div class="barangay-hover-preview"><img src="${previewUrl}" alt="Map preview of ${esc(b.name)}" loading="lazy"><div class="preview-copy"><strong>${esc(b.name)}</strong><span class="preview-status" style="color:${statusColor[barangayStatus(b)]}">${barangayStatus(b)}</span><small>Rainfall: ${fmt("rainfall", b.readings.rainfall)} mm/hr · Flood: ${fmt("flood", b.readings.flood)} cm</small><small>Hover preview · Click to open details</small></div></div>`;
        layer.bindTooltip(preview, { sticky: true, direction: "auto", opacity: 1, className: "barangay-map-tooltip" });
        layer.on({
          mouseover: (event) => event.target.setStyle({ weight: 3, color: "#ffffff", fillOpacity: 0.48 }),
          mouseout: (event) => barangayGeoLayer.resetStyle(event.target),
          click: () => { location.hash = `#/barangay/${b.id}`; }
        });
      }
    }).addTo(map);

    if (matched.length) map.fitBounds(barangayGeoLayer.getBounds(), { padding: [18, 18] });
  } catch (error) {
    console.warn("Could not load PSA barangay boundaries, using markers:", error);
    BARANGAYS.forEach((b) => {
      const marker = L.circleMarker([b.lat, b.lng], { radius: 7, color: "#fff", weight: 1, fillColor: statusColor[barangayStatus(b)], fillOpacity: 0.9 }).addTo(map);
      marker.bindTooltip(`${esc(b.name)} · approximate location`);
      marker.on("click", () => { location.hash = `#/barangay/${b.id}`; });
      mapLayers.set(b.id, marker);
    });
  }
}

function updateMapMarkers() {
  if (!map) return;
  const colors = { NORMAL: "#22c55e", ELEVATED: "#eab308", HIGH: "#f97316", CRITICAL: "#ef4444" };
  BARANGAYS.forEach((b) => {
    const layer = mapLayers.get(b.id);
    if (!layer) return;
    const color = colors[barangayStatus(b)];
    if (layer.setStyle) layer.setStyle({ color, fillColor: color });
  });
}

function simulateTick() {
  const rainActive = Date.now() < rainUntil;
  BARANGAYS.forEach((b) => {
    SENSOR_KEYS.forEach((k) => {
      const c = SENSOR_CONFIG[k], old = b.readings[k];
      let drift = (Math.random() - 0.5) * c.step * 2;
      if (rainActive && ["rainfall", "flood", "humidity"].includes(k)) {
        const factor = b.lowLying ? 1.9 : 1.2;
        drift += k === "humidity" ? 1.1 * factor : (k === "rainfall" ? 2.8 : 2.1) * factor;
      }
      if (!rainActive && ["rainfall", "flood", "humidity"].includes(k) && old > ({ rainfall: 9, flood: 16, humidity: 78 }[k])) {
        drift -= c.step * 0.45;
      }
      b.readings[k] = Math.max(0, Math.min(c.max, old + drift));
      if (Math.random() < 0.05) pushEvent(b, k);
    });
  });
  if (activeSection === "dashboard" && !currentBarangay) renderDashboard();
  if (currentBarangay) renderDetail();
}

function simulateRain() {
  rainUntil = Date.now() + 30000;
  BARANGAYS.forEach((b) => {
    b.readings.rainfall = Math.min(40, b.readings.rainfall + (b.lowLying ? 13 : 8));
    b.readings.flood = Math.min(80, b.readings.flood + (b.lowLying ? 17 : 10));
    b.readings.humidity = Math.min(100, b.readings.humidity + 10);
    pushEvent(b, "rainfall");
  });
  simulateTick();
  $("rainButton").textContent = "🌧 Rain Event Active";
  showToast("Simulated rain event active for 30s across all 27 barangays.", "warn");
  logActivity({
    category: "sensor",
    title: "Simulated Rain Event triggered across Talisay City",
    details: "Low-lying barangays (Bubog, Cabatangan, Zone 3, San Fernando) receiving elevated runoff.",
    severity: "ELEVATED",
    actor: "Simulation Control"
  });
  setTimeout(() => { $("rainButton").textContent = "Simulate Rain Event"; }, 30000);
}

async function loadWeather() {
  const url = "https://api.open-meteo.com/v1/forecast?latitude=10.7366&longitude=122.9664&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,precipitation,weather_code";
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Weather service unavailable");
    const data = await res.json(), c = data.current;
    $("weatherTemp").textContent = `${c.temperature_2m}°C`;
    $("weatherFeels").textContent = `${c.apparent_temperature}°C`;
    $("weatherHumidity").textContent = `${c.relative_humidity_2m}%`;
    $("weatherWind").textContent = `${c.wind_speed_10m} km/h`;
    $("weatherPrecip").textContent = `${c.precipitation} mm`;
    $("weatherCondition").textContent = weatherText(c.weather_code);
    $("weatherUpdated").textContent = `Updated ${nowTime()}`;
  } catch {
    $("weatherTemp").textContent = "27.5°C";
    $("weatherFeels").textContent = "31.4°C";
    $("weatherHumidity").textContent = "78%";
    $("weatherWind").textContent = "12 km/h";
    $("weatherPrecip").textContent = "0 mm";
    $("weatherCondition").textContent = "Offline · Sample fallback";
    $("weatherUpdated").textContent = "Weather service unavailable · Sample values";
  }
}

function weatherText(code) {
  if (code === 0) return "Mainly Clear";
  if ([1, 2, 3].includes(code)) return "Partly Cloudy";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return "Rain";
  if ([95, 96, 99].includes(code)) return "Thunderstorm";
  return "Current Conditions";
}

function updateClock() {
  $("detailClock").textContent = new Date().toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// ==========================================
// INITIALIZATION & EVENT LISTENERS
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
  setAuthRole("user");
  setAuthMode("signin");
  $("authForm")?.addEventListener("submit", handleAuthSubmit);
  document.querySelectorAll("[data-auth-role]").forEach((btn) => btn.addEventListener("click", () => setAuthRole(btn.dataset.authRole)));
  $("authModeToggle")?.addEventListener("click", () => setAuthMode(authMode === "signup" ? "signin" : "signup"));
  $("authResendButton")?.addEventListener("click", async () => {
    const email = String(document.querySelector("#authForm input[name=email]")?.value || "").trim();
    if (!email) return setAuthMessage("Enter your email address first, then resend the confirmation email.", "error");
    const button = $("authResendButton");
    if (button) { button.disabled = true; button.textContent = "Sending confirmation email…"; }
    try {
      const { error } = await db.auth.resend({ type: "signup", email });
      if (error) throw error;
      setAuthMessage(`A new confirmation email was sent to ${email}.`, "success");
      startAuthCooldown("resend");
    } catch (err) {
      setAuthMessage(String(err.message || "Unable to resend the confirmation email."), "error");
      if (button) { button.disabled = false; button.textContent = "Resend confirmation email"; }
    }
  });
  $("forgotPasswordBtn")?.addEventListener("click", async () => {
    const email = String(document.querySelector("#authForm input[name=email]")?.value || "").trim();
    if (!email) return setAuthMessage("Enter your email address first, then choose password reset.", "error");
    const button = $("forgotPasswordBtn");
    if (button) { button.disabled = true; button.textContent = "Sending reset link…"; }
    try {
      const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${window.location.pathname}` });
      if (error) throw error;
      setAuthMessage("If that email has an account, a password-reset link has been sent.", "success");
    } catch (err) {
      setAuthMessage(String(err.message || "Unable to send password reset email."), "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Forgot your password?"; }
    }
  });
  $("togglePassword")?.addEventListener("click", () => {
    const input = document.querySelector("#authForm input[name=password]");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    $("togglePassword").textContent = input.type === "password" ? "Show" : "Hide";
  });
  $("changePasswordBtn")?.addEventListener("click", () => {
    $("changePasswordForm")?.reset();
    setChangePasswordMessage("");
    openModal("changePasswordModal");
  });
  $("changePasswordForm")?.addEventListener("submit", handleChangePassword);
  document.querySelectorAll(".password-toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.querySelector(`#changePasswordForm input[name="${button.dataset.passwordTarget}"]`);
      if (!input) return;
      input.type = input.type === "password" ? "text" : "password";
      button.textContent = input.type === "password" ? "Show" : "Hide";
    });
  });
  $("logoutBtn")?.addEventListener("click", async () => { await db?.auth.signOut(); authUser = null; authProfile = null; setAuthMessage("You have been signed out.", "success"); });

  populateBarangaySelects();

  // Sidebar navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.section;
      navigate(target === "dashboard" ? "#/" : `#/${target}`);
    });
  });
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(`#/${btn.dataset.nav}`));
  });

  // Dashboard controls
  $("searchInput").addEventListener("input", renderGrid);
  $("sortSelect").addEventListener("change", renderGrid);
  document.querySelectorAll(".filter-btn[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      document.querySelectorAll(".filter-btn[data-filter]").forEach((x) => x.classList.toggle("active", x === btn));
      renderGrid();
    });
  });
  $("gridToggle").addEventListener("click", () => setView("grid"));
  $("mapToggle").addEventListener("click", () => setView("map"));
  $("rainButton").addEventListener("click", simulateRain);
  $("quickIncidentBtn").addEventListener("click", () => openReportModal());

  // Detail page controls
  $("backButton").addEventListener("click", () => navigate("#/"));
  document.querySelectorAll(".tab-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
  $("newReportButton").addEventListener("click", () => openReportModal(currentBarangay?.id));

  // Workspace filters & action buttons
  $("incidentsNewBtn").addEventListener("click", () => openReportModal());
  $("incidentSearchInput").addEventListener("input", renderIncidentsSection);
  $("incidentSeverityFilter").addEventListener("change", renderIncidentsSection);
  document.querySelectorAll("[data-istatus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      incidentStatusFilter = btn.dataset.istatus;
      document.querySelectorAll("[data-istatus]").forEach((x) => x.classList.toggle("active", x === btn));
      renderIncidentsSection();
    });
  });

  $("resourcesAddStockBtn").addEventListener("click", () => openStockAdjustModal(null, "restock"));
  $("resourcesRefreshBtn").addEventListener("click", async () => {
    const btn = $("resourcesRefreshBtn");
    btn.disabled = true;
    try {
      await refreshAllData();
      showToast("Synced latest data from Supabase.");
    } catch (err) {
      showToast(`Refresh failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });
  $("stockAdjustResourceSelect").addEventListener("change", updateStockAdjustMeta);
  $("resourcesNewBtn").addEventListener("click", () => openResourceModal());
  $("resourceSearchInput").addEventListener("input", renderResourcesSection);
  $("resourceCategoryFilter").addEventListener("change", renderResourcesSection);
  document.querySelectorAll("[data-rstock]").forEach((btn) => {
    btn.addEventListener("click", () => {
      resourceStockFilter = btn.dataset.rstock;
      document.querySelectorAll("[data-rstock]").forEach((x) => x.classList.toggle("active", x === btn));
      renderResourcesSection();
    });
  });

  $("evacNewBtn").addEventListener("click", () => openEvacModal());
  $("evacSearchInput").addEventListener("input", renderEvacSection);
  document.querySelectorAll("[data-estatus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      evacStatusFilter = btn.dataset.estatus;
      document.querySelectorAll("[data-estatus]").forEach((x) => x.classList.toggle("active", x === btn));
      renderEvacSection();
    });
  });

  $("advisoryNewBtn").addEventListener("click", () => {
    $("advisoryForm").reset();
    openModal("advisoryModal");
  });
  $("activitySearchInput").addEventListener("input", renderActivitySection);
  document.querySelectorAll("[data-acat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activityCategoryFilter = btn.dataset.acat;
      document.querySelectorAll("[data-acat]").forEach((x) => x.classList.toggle("active", x === btn));
      renderActivitySection();
    });
  });

  // Generic modal close handlers
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal").forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("hidden");
    });
  });

  async function withFormLock(form, fn) {
    if (form.dataset.saving === "1") return;
    form.dataset.saving = "1";
    const submitBtn = form.querySelector("button[type='submit']");
    const origText = submitBtn?.textContent;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving…";
    }
    try {
      await fn();
    } finally {
      delete form.dataset.saving;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    }
  }

  // FORM: New Incident Report
  $("reportForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return showToast("Database not connected.", "error");
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const barangay_id = fd.get("barangay_id");
      const incident_type = String(fd.get("type")).trim();
      const severity = String(fd.get("severity")).trim();
      const assigned_team = String(fd.get("assigned_team")).trim() || "CDRRMO Rapid Response";
      const description = String(fd.get("description")).trim();
      const reporter_name = String(fd.get("reporter")).trim();
      const incident_code = `INC-2026-${String(Math.floor(Math.random() * 9000) + 1000)}`;

      const { data, error } = await db
        .from("incidents")
        .insert({ incident_code, barangay_id, incident_type, severity, status: "RESPONDING", description, reporter_name, assigned_team })
        .select()
        .single();

      if (error) {
        showToast(`Failed to submit incident: ${error.message}`, "error");
        return;
      }

      INCIDENTS.unshift(data);
      closeModal("reportModal");
      e.target.reset();
      renderAllViews();
      showToast(`Incident ${incident_code} saved to Supabase.`);
      await logActivity({
        category: "incident",
        barangay_id,
        title: `New incident ${incident_code}: ${incident_type} (${severity})`,
        details: `${description} — Reported by ${reporter_name}.`,
        severity,
        actor: reporter_name
      });
    });
  });

  // FORM: Manage Incident (Update / Delete)
  $("manageIncidentForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return;
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const id = Number(fd.get("id"));
      const existing = INCIDENTS.find((x) => x.id === id);
      const updates = {
        status: String(fd.get("status")),
        severity: String(fd.get("severity")),
        assigned_team: String(fd.get("assigned_team")).trim(),
        notes: String(fd.get("notes")).trim()
      };
      const { data, error } = await db.from("incidents").update(updates).eq("id", id).select().single();
      if (error) {
        showToast(`Failed to update incident: ${error.message}`, "error");
        return;
      }
      INCIDENTS = INCIDENTS.map((x) => (x.id === id ? data : x));
      closeModal("manageIncidentModal");
      renderAllViews();
      showToast(`${data.incident_code} updated to ${data.status}.`);
      await logActivity({
        category: "incident",
        barangay_id: data.barangay_id,
        title: `Incident ${data.incident_code} updated: ${existing?.status || ""} → ${data.status}`,
        details: data.notes || `Assigned to ${data.assigned_team} (${data.severity}).`,
        severity: data.status === "RESOLVED" || data.status === "CLOSED" ? "NORMAL" : data.severity
      });
    });
  });

  $("deleteIncidentBtn").addEventListener("click", async () => {
    if (!db || pendingLocks.has("del-inc")) return;
    const id = Number($("manageIncidentForm").elements.id.value);
    const inc = INCIDENTS.find((x) => x.id === id);
    if (!inc) return;
    pendingLocks.add("del-inc");
    try {
      const { error } = await db.from("incidents").delete().eq("id", id);
      if (error) {
        showToast(`Delete failed: ${error.message}`, "error");
        return;
      }
      INCIDENTS = INCIDENTS.filter((x) => x.id !== id);
      closeModal("manageIncidentModal");
      renderAllViews();
      showToast(`Deleted incident ${inc.incident_code}.`, "warn");
      await logActivity({
        category: "incident",
        barangay_id: inc.barangay_id,
        title: `Removed incident ${inc.incident_code} (${inc.incident_type})`,
        severity: "INFO"
      });
    } finally {
      pendingLocks.delete("del-inc");
    }
  });

  // FORM: Add / Edit Resource
  $("resourceForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return;
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const idVal = fd.get("id");
      const payload = {
        name: String(fd.get("name")).trim(),
        category: String(fd.get("category")),
        unit: String(fd.get("unit")).trim(),
        quantity: Math.max(0, Number(fd.get("quantity"))),
        min_level: Math.max(0, Number(fd.get("min_level"))),
        location: String(fd.get("location")).trim(),
        notes: String(fd.get("notes")).trim()
      };

      if (idVal) {
        const id = Number(idVal);
        const prevItem = RESOURCES.find((r) => r.id === id);
        const { data, error } = await db.from("resources").update(payload).eq("id", id).select().single();
        if (error) return showToast(`Failed to update resource: ${error.message}`, "error");
        RESOURCES = RESOURCES.map((r) => (r.id === id ? data : r));
        if (prevItem && Number(prevItem.quantity) !== Number(data.quantity)) {
          await db.from("stock_transactions").insert({
            resource_id: data.id,
            resource_code: data.resource_code,
            resource_name: data.name,
            action: "ADJUSTMENT",
            quantity_change: Number(data.quantity) - Number(prevItem.quantity),
            previous_quantity: Number(prevItem.quantity),
            new_quantity: Number(data.quantity),
            unit: data.unit,
            remarks: "Manual quantity edit",
            performed_by: "Admin Workspace"
          });
          await fetchStockTransactions();
        }
        closeModal("resourceModal");
        renderAllViews();
        showToast(`Updated ${data.name} in Supabase.`);
        await logActivity({
          category: "resource",
          title: `Updated resource ${data.name} (${data.quantity} ${data.unit})`,
          details: `Location: ${data.location}. Min level: ${data.min_level}.`,
          severity: data.quantity === 0 ? "CRITICAL" : data.quantity <= data.min_level ? "ELEVATED" : "INFO"
        });
      } else {
        const resource_code = `RES-${String(Math.floor(Math.random() * 900) + 100)}`;
        const { data, error } = await db.from("resources").insert({ resource_code, ...payload }).select().single();
        if (error) return showToast(`Failed to add resource: ${error.message}`, "error");
        RESOURCES.push(data);
        await db.from("stock_transactions").insert({
          resource_id: data.id,
          resource_code: data.resource_code,
          resource_name: data.name,
          action: "INITIAL_STOCK",
          quantity_change: Number(data.quantity),
          previous_quantity: 0,
          new_quantity: Number(data.quantity),
          unit: data.unit,
          remarks: `New item added at ${data.location}`,
          performed_by: "Admin Workspace"
        });
        await fetchStockTransactions();
        closeModal("resourceModal");
        renderAllViews();
        showToast(`Added ${data.name} (${data.quantity} ${data.unit}) to Supabase.`);
        await logActivity({
          category: "resource",
          title: `Added new resource: ${data.name} (${data.quantity} ${data.unit})`,
          details: `Category: ${data.category} · ${data.location}`,
          severity: "INFO"
        });
      }
    });
  });

  $("deleteResourceBtn").addEventListener("click", async () => {
    if (!db || pendingLocks.has("del-res")) return;
    const id = Number($("resourceForm").elements.id.value);
    const item = RESOURCES.find((r) => r.id === id);
    if (!item) return;
    pendingLocks.add("del-res");
    try {
      const { error } = await db.from("resources").delete().eq("id", id);
      if (error) return showToast(`Delete failed: ${error.message}`, "error");
      RESOURCES = RESOURCES.filter((r) => r.id !== id);
      closeModal("resourceModal");
      renderAllViews();
      showToast(`Removed ${item.name}.`, "warn");
      await logActivity({ category: "resource", title: `Removed resource ${item.name} (${item.resource_code})`, severity: "INFO" });
    } finally {
      pendingLocks.delete("del-res");
    }
  });

  // FORM: Add / Dispatch Stock (Atomic RPC -> updates resources + inserts stock_transactions + activity_logs)
  $("stockAdjustForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return showToast("Database not connected.", "error");
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const id = Number(fd.get("resource_id"));
      const item = RESOURCES.find((r) => r.id === id);
      if (!item) return;
      const mode = String(fd.get("mode"));
      const amount = Math.max(1, Number(fd.get("amount")));
      const barangay_id = String(fd.get("barangay_id")) || null;
      const remarks = String(fd.get("remarks")).trim();
      const delta = mode === "restock" ? amount : -amount;

      const { data, error } = await db.rpc("adjust_resource_stock", {
        p_resource_id: id,
        p_delta: delta,
        p_barangay_id: barangay_id,
        p_remarks: remarks || (mode === "restock" ? "Stock delivery received" : "Dispatched from warehouse"),
        p_performed_by: "Logistics Desk"
      });
      if (error) return showToast(`Stock update failed: ${error.message}`, "error");

      RESOURCES = RESOURCES.map((r) => (r.id === id ? data : r));
      await Promise.all([fetchStockTransactions(), fetchActivityLogs()]);
      closeModal("stockAdjustModal");
      renderAllViews();
      const actionLabel = mode === "restock" ? `Added +${amount}` : `Dispatched ${amount}`;
      showToast(`${data.name}: ${actionLabel} ${data.unit} saved to database (now ${data.quantity}).`);
    });
  });

  // FORM: Add / Edit Evacuation Center
  $("evacForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return;
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const idVal = fd.get("id");
      const capacity = Math.max(1, Number(fd.get("capacity")));
      const occupancy = Math.max(0, Number(fd.get("occupancy")));
      if (occupancy > capacity) {
        return showToast(`Occupancy (${occupancy}) cannot exceed capacity (${capacity}).`, "error");
      }
      let status = String(fd.get("status"));
      if (status !== "Closed" && occupancy >= capacity) status = "Full";

      const barangay_id = String(fd.get("barangay_id"));
      const brgy = BARANGAYS.find((b) => b.id === barangay_id);
      const payload = {
        name: String(fd.get("name")).trim(),
        barangay_id,
        address: String(fd.get("address")).trim(),
        capacity,
        occupancy,
        status,
        contact_person: String(fd.get("contact_person")).trim(),
        contact_phone: String(fd.get("contact_phone")).trim(),
        lat: brgy?.lat ?? 10.7366,
        lng: brgy?.lng ?? 122.9664
      };

      if (idVal) {
        const id = Number(idVal);
        const { data, error } = await db.from("evacuation_centers").update(payload).eq("id", id).select().single();
        if (error) return showToast(`Failed to update shelter: ${error.message}`, "error");
        EVAC_CENTERS = EVAC_CENTERS.map((c) => (c.id === id ? data : c));
        closeModal("evacModal");
        renderAllViews();
        showToast(`Updated ${data.name}.`);
        await logActivity({
          category: "evacuation",
          barangay_id,
          title: `Updated shelter ${data.name} (${data.occupancy}/${data.capacity} · ${data.status})`,
          severity: data.status === "Full" ? "HIGH" : "INFO",
          actor: "Camp Management"
        });
      } else {
        const center_code = `EC-${String(EVAC_CENTERS.length + 1).padStart(2, "0")}-${Math.floor(Math.random() * 90 + 10)}`;
        const { data, error } = await db.from("evacuation_centers").insert({ center_code, ...payload }).select().single();
        if (error) return showToast(`Failed to add shelter: ${error.message}`, "error");
        EVAC_CENTERS.push(data);
        closeModal("evacModal");
        renderAllViews();
        showToast(`Added shelter ${data.name}.`);
        await logActivity({
          category: "evacuation",
          barangay_id,
          title: `Added evacuation center ${data.name} (capacity ${data.capacity})`,
          severity: "INFO",
          actor: "Camp Management"
        });
      }
    });
  });

  $("deleteEvacBtn").addEventListener("click", async () => {
    if (!db || pendingLocks.has("del-evac")) return;
    const id = Number($("evacForm").elements.id.value);
    const center = EVAC_CENTERS.find((c) => c.id === id);
    if (!center) return;
    pendingLocks.add("del-evac");
    try {
      const { error } = await db.from("evacuation_centers").delete().eq("id", id);
      if (error) return showToast(`Delete failed: ${error.message}`, "error");
      EVAC_CENTERS = EVAC_CENTERS.filter((c) => c.id !== id);
      closeModal("evacModal");
      renderAllViews();
      showToast(`Removed ${center.name}.`, "warn");
      await logActivity({ category: "evacuation", barangay_id: center.barangay_id, title: `Removed shelter ${center.name}`, severity: "INFO" });
    } finally {
      pendingLocks.delete("del-evac");
    }
  });

  // FORM: Post Advisory
  $("advisoryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db) return;
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const title = String(fd.get("title")).trim();
      const severity = String(fd.get("severity"));
      const barangay_id = String(fd.get("barangay_id")) || null;
      const details = String(fd.get("details")).trim();
      const actor = String(fd.get("actor")).trim() || "CDRRMO Operations Center";

      await logActivity({ category: "advisory", barangay_id, title, details, severity, actor });
      closeModal("advisoryModal");
      e.target.reset();
      showToast("Advisory published to Activity Log.");
    });
  });

  window.addEventListener("hashchange", route);

  // Initial render + live timers + Supabase boot
  BARANGAYS.slice(0, 5).forEach((b) => pushEvent(b, "rainfall"));
  renderDashboard();
  route();
  loadWeather();
  initSupabase();

  setInterval(simulateTick, 3000);
  setInterval(loadWeather, 300000);
  setInterval(updateClock, 1000);
});
