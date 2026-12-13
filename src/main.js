import "./styles.css";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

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
let realtimeChannel = null;
let authUser = null;
let authProfile = null;
let authRole = "user";
let authMode = "signin"; // "signin" | "signup" | "forgot"
let forgotStep = 1; // 1: email, 2: 6-digit code, 3: new password
let forgotEmail = "";
let forgotResendUntil = 0;
let forgotResendTimer = null;
let authSubmitInProgress = false;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 30000;
const LOGIN_RL_KEY = "cdirms_login_rate_limit";
let loginLockoutTimer = null;

let BARANGAYS = RAW_BARANGAYS.map((r, i) => makeBarangayObj({
  id: r[0].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, ""),
  name: r[0],
  classification: r[1],
  population: Number(r[2]),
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
let ALL_PROFILES = [];
let ADMIN_KPIS = null;
let sensorEvents = [];
const pendingLocks = new Set();

let activeSection = "home";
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
let userRoleFilter = "ALL";
let userStatusFilter = "ALL";

function isAdmin() {
  return authProfile?.role === "admin" && authProfile?.is_active !== false;
}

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

function safeClass(value, fallback = "normal") {
  const cleaned = String(value ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned || fallback;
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
// AUTHENTICATION, ROLES & SESSION HANDLING
// ==========================================

function setAuthMessage(message, type = "") {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = message;
  el.className = `auth-message ${type}`.trim();
}

function hasAuthCallbackParams() {
  const h = location.hash || "";
  const s = location.search || "";
  return /access_token=|refresh_token=|type=recovery|type=signup|error_description=/i.test(h) || /[?&](code|token_hash)=/i.test(s);
}

function getLoginRateLimit() {
  try {
    const raw = sessionStorage.getItem(LOGIN_RL_KEY);
    if (!raw) return { count: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw);
    return {
      count: Number(parsed?.count) || 0,
      lockedUntil: Number(parsed?.lockedUntil) || 0
    };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function saveLoginRateLimit(state) {
  try {
    sessionStorage.setItem(LOGIN_RL_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage unavailability
  }
}

function recordLoginFailure() {
  const cur = getLoginRateLimit();
  const baseCount = cur.lockedUntil && Date.now() >= cur.lockedUntil ? 0 : cur.count;
  const count = baseCount + 1;
  const lockedUntil = count >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCKOUT_MS : 0;
  const next = { count, lockedUntil };
  saveLoginRateLimit(next);
  return next;
}

function clearLoginRateLimit() {
  if (loginLockoutTimer) {
    clearInterval(loginLockoutTimer);
    loginLockoutTimer = null;
  }
  try {
    sessionStorage.removeItem(LOGIN_RL_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

function syncLoginLockoutUI() {
  const submit = $("authSubmit");
  if (authMode !== "signin") {
    if (submit) submit.disabled = authSubmitInProgress;
    return false;
  }
  const rl = getLoginRateLimit();
  const remaining = Math.ceil((rl.lockedUntil - Date.now()) / 1000);
  if (remaining > 0) {
    if (submit) submit.disabled = true;
    setAuthMessage(`Too many failed login attempts. Please wait ${remaining}s before trying again.`, "error");
    if (!loginLockoutTimer) {
      loginLockoutTimer = setInterval(() => {
        const left = Math.ceil((getLoginRateLimit().lockedUntil - Date.now()) / 1000);
        if (left <= 0) {
          clearInterval(loginLockoutTimer);
          loginLockoutTimer = null;
          saveLoginRateLimit({ count: 0, lockedUntil: 0 });
          if ($("authSubmit") && !authSubmitInProgress) $("authSubmit").disabled = false;
          setAuthMessage("");
        } else if (authMode === "signin") {
          if ($("authSubmit")) $("authSubmit").disabled = true;
          setAuthMessage(`Too many failed login attempts. Please wait ${left}s before trying again.`, "error");
        }
      }, 1000);
    }
    return true;
  }
  if (rl.lockedUntil && Date.now() >= rl.lockedUntil) {
    saveLoginRateLimit({ count: 0, lockedUntil: 0 });
  }
  if (submit) submit.disabled = authSubmitInProgress;
  return false;
}

function formatAuthError(err) {
  const raw = String(err?.message || err || "Unable to complete authentication.");
  const lower = raw.toLowerCase();
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("load failed") ||
    (typeof navigator !== "undefined" && navigator.onLine === false)
  ) {
    return "Network error. Please check your internet connection and try again.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password. Please check your credentials and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email address is not confirmed yet. Check your inbox for the confirmation link.";
  }
  if (lower.includes("password should be at least") || lower.includes("weak")) {
    return "Password is too weak. Use at least 8 characters.";
  }
  if (lower.includes("user already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many email requests right now. Wait a moment or sign in if your account already exists.";
  }
  if (lower.includes("invalid email")) {
    return "Please enter a valid email address.";
  }
  return raw;
}

function updateAuthFormUI() {
  const isAdminTab = authRole === "admin";
  if (isAdminTab && authMode !== "signin") authMode = "signin";

  const isSignup = !isAdminTab && authMode === "signup";
  const isForgot = !isAdminTab && authMode === "forgot";

  document.querySelectorAll("[data-auth-role]").forEach((btn) => {
    const active = btn.dataset.authRole === authRole;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  $("authForm")?.classList.toggle("hidden", isForgot);
  $("forgotFlow")?.classList.toggle("hidden", !isForgot);
  $("recoveryForm")?.classList.add("hidden");

  const nameWrap = $("authNameField");
  const nameInput = $("authFullNameInput");
  if (nameWrap && nameInput) {
    nameWrap.classList.toggle("hidden", !isSignup);
    nameInput.disabled = !isSignup;
    nameInput.required = isSignup;
    if (!isSignup) nameInput.value = "";
  }

  const passWrap = $("authPasswordField");
  const passInput = $("authPasswordInput");
  if (passWrap && passInput) {
    passWrap.classList.toggle("hidden", isForgot);
    passInput.disabled = isForgot;
    passInput.required = !isForgot;
    passInput.autocomplete = isSignup ? "new-password" : "current-password";
  }

  const confirmWrap = $("authConfirmPasswordField");
  const confirmInput = $("authConfirmPasswordInput");
  if (confirmWrap && confirmInput) {
    confirmWrap.classList.toggle("hidden", !isSignup);
    confirmInput.disabled = !isSignup;
    confirmInput.required = isSignup;
    if (!isSignup) confirmInput.value = "";
  }

  if (isForgot) {
    $("forgotStep1Form")?.classList.toggle("hidden", forgotStep !== 1);
    $("forgotStep2Form")?.classList.toggle("hidden", forgotStep !== 2);
    $("forgotStep3Form")?.classList.toggle("hidden", forgotStep !== 3);
  }

  const head = document.querySelector(".auth-card-head");
  head?.classList.toggle("admin-mode", isAdminTab);

  const badge = $("authPortalBadge");
  const title = $("authTitle");
  const subtitle = $("authSubtitle");
  const submit = $("authSubmit");
  const modeToggle = $("authModeToggle");
  const forgotBtn = $("forgotPasswordBtn");
  const userActions = $("authUserActions");
  const footnote = $("authFootnote");

  if (isAdminTab) {
    if (badge) badge.textContent = "RESTRICTED · ADMINISTRATOR ACCESS";
    if (title) title.textContent = "Administrator Sign In";
    if (subtitle) subtitle.textContent = "Sign in with an administrator account to manage incidents, resources, shelters, and users.";
    if (submit) submit.textContent = "Sign In as Administrator";
    userActions?.classList.add("hidden");
    if (footnote) footnote.textContent = "Administrator access is provisioned by the system owner.";
  } else if (isSignup) {
    if (badge) badge.textContent = "COMMUNITY REGISTRATION";
    if (title) title.textContent = "Create Community Account";
    if (subtitle) subtitle.textContent = "Register to view barangay alerts, evacuation centers, and submit incident reports.";
    if (submit) submit.textContent = "Create Community Account";
    userActions?.classList.remove("hidden");
    if (modeToggle) modeToggle.textContent = "Already have an account? Sign in";
    forgotBtn?.classList.add("hidden");
    if (footnote) footnote.textContent = "New accounts receive the Community User role automatically.";
  } else if (isForgot) {
    if (badge) badge.textContent = `ACCOUNT RECOVERY · STEP ${forgotStep} OF 3`;
    if (title) {
      title.textContent = forgotStep === 1
        ? "Reset Your Password"
        : forgotStep === 2
          ? "Check Your Email"
          : "Choose a New Password";
    }
    if (subtitle) {
      subtitle.textContent = forgotStep === 1
        ? "Enter your account email to receive a password reset link or 6-digit recovery code."
        : forgotStep === 2
          ? `Click the reset link sent to ${forgotEmail || "your email"}, or enter the 6-digit code below.`
          : "Enter and confirm your new password (at least 8 characters).";
    }
    userActions?.classList.add("hidden");
    if (footnote) footnote.textContent = "Check your inbox (and spam folder) for the password reset link or recovery code.";
  } else {
    if (badge) badge.textContent = "COMMUNITY ACCESS";
    if (title) title.textContent = "Community User Sign In";
    if (subtitle) subtitle.textContent = "Sign in to view alerts, evacuation centers, resources, and submit incident reports.";
    if (submit) submit.textContent = "Sign In as Community User";
    userActions?.classList.remove("hidden");
    if (modeToggle) modeToggle.textContent = "Need an account? Create a community account";
    forgotBtn?.classList.remove("hidden");
    if (footnote) footnote.textContent = "Community accounts can report incidents and view shelters, resources, and advisories. Administrator access is provisioned by the system owner.";
  }

  if (!isSignup && !isForgot) syncLoginLockoutUI();
}

function setAuthRole(role) {
  authRole = role === "admin" ? "admin" : "user";
  authMode = "signin";
  forgotStep = 1;
  setAuthMessage("");
  updateAuthFormUI();
}

function setAuthMode(mode) {
  authMode = mode;
  if (mode === "forgot") forgotStep = 1;
  setAuthMessage("");
  updateAuthFormUI();
}

function updateForgotResendButton() {
  const btn = $("forgotResendBtn");
  if (!btn) return;
  const remaining = Math.max(0, Math.ceil((forgotResendUntil - Date.now()) / 1000));
  if (remaining > 0) {
    btn.disabled = true;
    btn.textContent = `Resend code (${remaining}s)`;
  } else {
    btn.disabled = false;
    btn.textContent = "Resend reset email";
  }
}

function startForgotResendCooldown() {
  forgotResendUntil = Date.now() + 60000;
  if (forgotResendTimer) clearInterval(forgotResendTimer);
  updateForgotResendButton();
  forgotResendTimer = setInterval(() => {
    updateForgotResendButton();
    if (Date.now() >= forgotResendUntil) {
      clearInterval(forgotResendTimer);
      forgotResendTimer = null;
    }
  }, 1000);
}

function showRecoveryMode() {
  $("authLoading")?.classList.add("hidden");
  $("appShell")?.classList.add("hidden");
  $("authGate")?.classList.remove("hidden");
  $("authForm")?.classList.add("hidden");
  $("forgotFlow")?.classList.add("hidden");
  $("authUserActions")?.classList.add("hidden");
  $("recoveryForm")?.classList.remove("hidden");
  if ($("recoveryPasswordInput")) $("recoveryPasswordInput").value = "";
  if ($("recoveryConfirmPasswordInput")) $("recoveryConfirmPasswordInput").value = "";
  if ($("authPortalBadge")) $("authPortalBadge").textContent = "PASSWORD RECOVERY";
  if ($("authTitle")) $("authTitle").textContent = "Set New Password";
  if ($("authSubtitle")) $("authSubtitle").textContent = "Enter and confirm a new password (at least 8 characters) for your account.";
  if (location.hash !== "#/reset-password") {
    history.replaceState(null, "", "#/reset-password");
  }
  setAuthMessage("");
}

function applyRoleUI() {
  const admin = isAdmin();
  document.querySelectorAll("[data-admin-only='true']").forEach((el) => {
    el.classList.toggle("hidden", !admin);
  });

  $("userNavGroup")?.classList.toggle("hidden", admin && activeSection.startsWith("admin"));
  $("adminNavGroup")?.classList.toggle("hidden", !admin || !activeSection.startsWith("admin"));
  $("backToAdminBtn")?.classList.toggle("hidden", !admin);

  const badge = $("authUserBadge");
  if (badge && authUser) {
    badge.textContent = authProfile?.full_name || authUser.email;
  }

  const roleBadge = $("authRoleBadge");
  if (roleBadge) {
    roleBadge.textContent = admin ? "ADMIN" : "COMMUNITY";
    roleBadge.classList.toggle("admin", admin);
  }

  const incSub = $("incidentsSubtitle");
  if (incSub) {
    incSub.textContent = admin
      ? "Track, triage, assign response teams, and update field incident reports across all 27 barangays."
      : "View the status of your submitted incident reports and file new reports.";
  }

  const resSub = $("resourcesSubtitle");
  if (resSub) {
    resSub.textContent = admin
      ? "Monitor stock thresholds, add stock directly to Supabase, and dispatch relief supplies."
      : "Read-only view of city relief inventory levels and stock transactions.";
  }

  const evacSub = $("evacSubtitle");
  if (evacSub) {
    evacSub.textContent = admin
      ? "Check evacuees in or out in real time, update shelter availability, and coordinate overflow capacity."
      : "View live shelter capacity, locations, and focal contact details across Talisay City.";
  }

  const actSub = $("activitySubtitle");
  if (actSub) {
    actSub.textContent = admin
      ? "Chronological record of incident actions, stock movements, shelter updates, and public advisories."
      : "Read-only chronological record of public advisories, incidents, and operational updates.";
  }

  const teamWrap = $("reportTeamWrap");
  if (teamWrap) {
    const teamInput = teamWrap.querySelector("input");
    teamWrap.classList.toggle("hidden", !admin);
    if (teamInput) teamInput.disabled = !admin;
  }
}

async function fetchUserProfile(user) {
  const { data, error } = await db
    .from("profiles")
    .select("id, full_name, email, role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error("Account profile not found. Please contact the system administrator.");
  }
  return data;
}

async function enterAuthenticatedApp(user, { enforceAdminTab = false } = {}) {
  const profile = await fetchUserProfile(user);

  if (profile.is_active === false) {
    await db.auth.signOut();
    authUser = null;
    authProfile = null;
    throw new Error("This account has been deactivated. Please contact an administrator.");
  }

  if (enforceAdminTab && profile.role !== "admin") {
    await db.auth.signOut();
    authUser = null;
    authProfile = null;
    throw new Error("This account does not have administrator access.");
  }

  clearLoginRateLimit();
  authUser = user;
  authProfile = profile;

  $("authLoading")?.classList.add("hidden");
  $("authGate")?.classList.add("hidden");
  $("appShell")?.classList.remove("hidden");

  const defaultDash = profile.role === "admin" ? "#/admin" : "#/home";
  if (
    !location.hash ||
    location.hash === "#/" ||
    location.hash === "#" ||
    location.hash === "#/login" ||
    location.hash === "#/admin-login" ||
    location.hash === "#/reset-password"
  ) {
    history.replaceState(null, "", defaultDash);
  }

  applyRoleUI();
  await refreshAllData();
  setDbStatus("online", "Supabase Live DB");
  subscribeRealtime();
  route();
}

function handleSignedOutUI(message = "", msgType = "") {
  if (realtimeChannel && db) {
    db.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  authUser = null;
  authProfile = null;
  activeSection = "home";
  INCIDENTS = [];
  RESOURCES = [];
  STOCK_TRANSACTIONS = [];
  EVAC_CENTERS = [];
  ACTIVITY_LOGS = [];
  ALL_PROFILES = [];
  ADMIN_KPIS = null;
  currentBarangay = null;
  if (map) {
    map.remove();
    map = null;
    mapLayers.clear();
    shelterLayerGroup = null;
    barangayGeoLayer = null;
  }
  if ($("authPasswordInput")) $("authPasswordInput").value = "";
  if ($("authConfirmPasswordInput")) $("authConfirmPasswordInput").value = "";

  if (!hasAuthCallbackParams() && location.hash !== "#/login" && location.hash !== "#/admin-login") {
    history.replaceState(null, "", "#/login");
  }

  $("authLoading")?.classList.add("hidden");
  $("appShell")?.classList.add("hidden");
  $("authGate")?.classList.remove("hidden");
  updateAuthFormUI();
  if (message) setAuthMessage(message, msgType);
}

async function initSupabase() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    $("authLoading")?.classList.add("hidden");
    $("authGate")?.classList.remove("hidden");
    setAuthMessage("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables.", "error");
    return;
  }

  db = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  db.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      showRecoveryMode();
      return;
    }
    if (event === "SIGNED_OUT" || !session?.user) {
      if (!authSubmitInProgress) handleSignedOutUI();
      return;
    }
    if (authSubmitInProgress) return;
    if (!authUser || authUser.id !== session.user.id) {
      try {
        await enterAuthenticatedApp(session.user, { enforceAdminTab: false });
      } catch (err) {
        handleSignedOutUI(formatAuthError(err), "error");
      }
    }
  });

  try {
    const { data: { session }, error } = await db.auth.getSession();
    if (error) throw error;
    if (session?.user) {
      if (location.hash.includes("type=recovery")) {
        showRecoveryMode();
      } else {
        await enterAuthenticatedApp(session.user, { enforceAdminTab: false });
      }
    } else {
      handleSignedOutUI();
    }
  } catch (err) {
    handleSignedOutUI(formatAuthError(err), "error");
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!db || authSubmitInProgress) return;

  if (authMode === "signin" && syncLoginLockoutUI()) {
    return;
  }

  const submit = $("authSubmit");
  const email = String($("authEmailInput")?.value || "").trim();
  const password = String($("authPasswordInput")?.value || "");
  const confirmPassword = String($("authConfirmPasswordInput")?.value || "");
  const fullName = String($("authFullNameInput")?.value || "").trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return setAuthMessage("Please enter a valid email address.", "error");
  }

  if (authMode === "signup" && authRole === "user" && !fullName) {
    return setAuthMessage("Please enter your full name.", "error");
  }
  if (password.length < 8) {
    return setAuthMessage("Password must be at least 8 characters.", "error");
  }
  if (authMode === "signup" && authRole === "user" && password !== confirmPassword) {
    return setAuthMessage("Passwords do not match.", "error");
  }

  authSubmitInProgress = true;
  if (submit) {
    submit.disabled = true;
    submit.textContent = authMode === "signup" ? "Creating account…" : "Signing in…";
  }
  setAuthMessage("");

  let customErrorShown = false;
  try {
    if (authMode === "signup" && authRole === "user") {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: `${window.location.origin}${window.location.pathname}`
        }
      });
      if (error) throw error;
      if (!data.session) {
        authMode = "signin";
        updateAuthFormUI();
        setAuthMessage("Account created! Check your email to confirm your account, then sign in.", "success");
      } else if (data.user) {
        await enterAuthenticatedApp(data.user, { enforceAdminTab: false });
        showToast("Welcome to CDIRMS!");
      }
    } else {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data?.user) throw new Error("Sign-in did not return a valid session.");
      await enterAuthenticatedApp(data.user, { enforceAdminTab: authRole === "admin" });
    }
  } catch (err) {
    const formatted = formatAuthError(err);
    if (authMode === "signin") {
      const rl = recordLoginFailure();
      if (rl.lockedUntil > Date.now()) {
        customErrorShown = true;
      } else {
        setAuthMessage(formatted, "error");
        customErrorShown = true;
      }
    } else {
      setAuthMessage(formatted, "error");
      customErrorShown = true;
    }
  } finally {
    authSubmitInProgress = false;
    if (submit) submit.disabled = false;
    updateAuthFormUI();
    if (customErrorShown) {
      const rl = getLoginRateLimit();
      if (authMode === "signin" && rl.lockedUntil > Date.now()) {
        syncLoginLockoutUI();
      }
    }
  }
}

async function handleForgotStep1(event) {
  event.preventDefault();
  if (!db) return;
  const email = String($("forgotEmailInput")?.value || "").trim();
  const btn = $("forgotSendCodeBtn");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return setAuthMessage("Please enter a valid email address.", "error");
  }
  if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
  setAuthMessage("");
  try {
    await db.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${window.location.pathname}`
    });
  } catch {
    // Do not reveal whether the email exists
  } finally {
    forgotEmail = email;
    forgotStep = 2;
    startForgotResendCooldown();
    updateAuthFormUI();
    setAuthMessage("If that email exists, a reset email was sent. Click its link or enter the 6-digit code.", "success");
    if (btn) { btn.disabled = false; btn.textContent = "Send 6-Digit Code"; }
  }
}

async function handleForgotResend() {
  if (!db || !forgotEmail || Date.now() < forgotResendUntil) return;
  const btn = $("forgotResendBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
  try {
    await db.auth.resetPasswordForEmail(forgotEmail, {
      redirectTo: `${window.location.origin}${window.location.pathname}`
    });
  } catch {
    // Keep generic message
  } finally {
    startForgotResendCooldown();
    setAuthMessage("If that email exists, a new recovery email was sent.", "success");
  }
}

async function handleForgotStep2(event) {
  event.preventDefault();
  if (!db) return;
  const token = String($("forgotOtpInput")?.value || "").trim();
  const btn = $("forgotVerifyCodeBtn");
  if (!/^\d{6}$/.test(token)) {
    return setAuthMessage("Please enter the 6-digit code from your email.", "error");
  }
  if (btn) { btn.disabled = true; btn.textContent = "Verifying…"; }
  setAuthMessage("");
  try {
    const { error } = await db.auth.verifyOtp({
      email: forgotEmail,
      token,
      type: "recovery"
    });
    if (error) throw error;
    forgotStep = 3;
    updateAuthFormUI();
    setAuthMessage("Code verified. Please set your new password.", "success");
  } catch (err) {
    setAuthMessage(formatAuthError(err) || "Invalid or expired code. Please try again.", "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Verify Code"; }
  }
}

async function handleForgotStep3(event) {
  event.preventDefault();
  if (!db) return;
  const newPassword = String($("forgotNewPasswordInput")?.value || "");
  const confirmPassword = String($("forgotConfirmPasswordInput")?.value || "");
  const btn = $("forgotUpdatePasswordBtn");
  if (newPassword.length < 8) {
    return setAuthMessage("Password must be at least 8 characters.", "error");
  }
  if (newPassword !== confirmPassword) {
    return setAuthMessage("Passwords do not match.", "error");
  }
  if (btn) { btn.disabled = true; btn.textContent = "Updating…"; }
  setAuthMessage("");
  try {
    const { error } = await db.auth.updateUser({ password: newPassword });
    if (error) throw error;
    await db.auth.signOut();
    $("forgotNewPasswordInput").value = "";
    $("forgotConfirmPasswordInput").value = "";
    $("forgotOtpInput").value = "";
    forgotStep = 1;
    authMode = "signin";
    updateAuthFormUI();
    setAuthMessage("Password updated. Please sign in with your new password.", "success");
  } catch (err) {
    setAuthMessage(formatAuthError(err), "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Update Password"; }
  }
}

async function handleRecoverySubmit(event) {
  event.preventDefault();
  if (!db) return;
  const input = $("recoveryPasswordInput");
  const confirmInput = $("recoveryConfirmPasswordInput");
  const submit = $("recoverySubmit");
  const newPassword = String(input?.value || "");
  const confirmPassword = String(confirmInput?.value || "");
  if (newPassword.length < 8) {
    return setAuthMessage("New password must be at least 8 characters.", "error");
  }
  if (newPassword !== confirmPassword) {
    return setAuthMessage("Passwords do not match.", "error");
  }
  if (submit) { submit.disabled = true; submit.textContent = "Updating…"; }
  setAuthMessage("");
  try {
    const { data, error } = await db.auth.updateUser({ password: newPassword });
    if (error) throw error;
    if (input) input.value = "";
    if (confirmInput) confirmInput.value = "";
    if (data?.user) {
      await enterAuthenticatedApp(data.user, { enforceAdminTab: false });
      showToast("Password updated successfully.");
    } else {
      updateAuthFormUI();
      setAuthMessage("Password updated. Please sign in with your new password.", "success");
    }
  } catch (err) {
    setAuthMessage(formatAuthError(err), "error");
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = "Update Password"; }
  }
}

// ==========================================
// SUPABASE DATA LOAD, MUTATIONS & REALTIME
// ==========================================

async function refreshAllData() {
  if (!db || !authUser) return;
  const admin = isAdmin();
  const queries = [
    db.from("barangays").select("*").order("name", { ascending: true }),
    db.from("incidents").select("*").order("created_at", { ascending: false }),
    db.from("evacuation_centers").select("*").order("center_code", { ascending: true }),
    db.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(admin ? 100 : 30)
  ];

  if (admin) {
    queries.push(
      db.from("resources").select("*").order("id", { ascending: true }),
      db.from("stock_transactions").select("*").order("created_at", { ascending: false }).limit(50),
      db.from("profiles").select("id, full_name, email, role, is_active, created_at").order("created_at", { ascending: false }),
      db.rpc("admin_kpis")
    );
  }

  const results = await Promise.all(queries);
  const [brgyRes, incRes, evacRes, logRes, resRes, txRes, profRes, kpiRes] = results;

  if (brgyRes.error) throw brgyRes.error;
  if (incRes.error) throw incRes.error;
  if (evacRes.error) throw evacRes.error;
  if (logRes.error) throw logRes.error;
  if (resRes?.error) throw resRes.error;
  if (txRes?.error) throw txRes.error;
  if (profRes?.error) throw profRes.error;

  if (brgyRes.data?.length) {
    const oldReadings = new Map(BARANGAYS.map((b) => [b.id, b.readings]));
    BARANGAYS = brgyRes.data.map((row) => {
      const obj = makeBarangayObj(row);
      if (oldReadings.has(obj.id)) obj.readings = oldReadings.get(obj.id);
      return obj;
    });
  }
  INCIDENTS = incRes.data || [];
  EVAC_CENTERS = evacRes.data || [];
  ACTIVITY_LOGS = logRes.data || [];
  RESOURCES = admin ? (resRes?.data || []) : [];
  STOCK_TRANSACTIONS = admin ? (txRes?.data || []) : [];
  ALL_PROFILES = admin ? (profRes?.data || []) : [];
  ADMIN_KPIS = admin && !kpiRes?.error ? kpiRes?.data : null;

  populateBarangaySelects();
  renderAllViews();
}

function subscribeRealtime() {
  if (!db) return;
  if (realtimeChannel) {
    db.removeChannel(realtimeChannel);
  }
  realtimeChannel = db.channel("cdirms-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "incidents" }, () => fetchIncidents())
    .on("postgres_changes", { event: "*", schema: "public", table: "evacuation_centers" }, () => fetchEvacCenters())
    .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, () => fetchActivityLogs());

  if (isAdmin()) {
    realtimeChannel
      .on("postgres_changes", { event: "*", schema: "public", table: "resources" }, () => fetchResources())
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_transactions" }, () => fetchStockTransactions())
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => fetchProfiles());
  }

  realtimeChannel.subscribe((status) => {
    if (status === "SUBSCRIBED") setDbStatus("online", "Supabase Realtime");
  });
}

async function fetchProfiles() {
  if (!db || !isAdmin()) return;
  const { data, error } = await db
    .from("profiles")
    .select("id, full_name, email, role, is_active, created_at")
    .order("created_at", { ascending: false });
  if (!error && data) {
    ALL_PROFILES = data;
    if (activeSection === "admin/users") renderUsersSection();
    if (activeSection === "admin") renderAdminOverview();
  }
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
  if (!db || !isAdmin()) return;
  const { data, error } = await db.from("resources").select("*").order("id", { ascending: true });
  if (!error && data) {
    RESOURCES = data;
    renderAllViews();
  }
}

async function fetchStockTransactions() {
  if (!db || !isAdmin()) return;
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
  const { data, error } = await db.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(isAdmin() ? 100 : 20);
  if (!error && data) {
    ACTIVITY_LOGS = data;
    renderAllViews();
  }
}

async function logActivity({ category, barangay_id = null, title, details = "", severity = "INFO", actor = "Admin Workspace" }) {
  if (!db || !isAdmin()) return;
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

const SECTION_DOM_MAP = {
  home: "section-dashboard",
  reports: "section-incidents",
  evacuation: "section-evacuation",
  advisories: "section-advisories",
  admin: "section-admin-overview",
  "admin/incidents": "section-incidents",
  "admin/resources": "section-resources",
  "admin/evacuation": "section-evacuation",
  "admin/activity": "section-activity",
  "admin/users": "section-users"
};

const ALL_SECTION_IDS = [
  "section-dashboard",
  "section-incidents",
  "section-resources",
  "section-evacuation",
  "section-activity",
  "section-advisories",
  "section-admin-overview",
  "section-users"
];

function setActiveSection(routeKey) {
  if (!isAdmin() && routeKey.startsWith("admin")) {
    routeKey = "home";
    showToast("Administrator access required.", "warn");
  }
  activeSection = routeKey;
  const targetDomId = SECTION_DOM_MAP[routeKey] || "section-dashboard";
  ALL_SECTION_IDS.forEach((domId) => {
    const el = $(domId);
    if (el) el.classList.toggle("hidden", domId !== targetDomId);
  });

  const admin = isAdmin();
  const inAdminMode = admin && routeKey.startsWith("admin");
  $("appShell")?.setAttribute("data-portal-mode", inAdminMode ? "admin" : "user");
  $("userNavGroup")?.classList.toggle("hidden", inAdminMode);
  $("adminNavGroup")?.classList.toggle("hidden", !inAdminMode);
  $("backToAdminBtn")?.classList.toggle("hidden", !admin || inAdminMode);

  if ($("topStripTitle")) {
    $("topStripTitle").textContent = inAdminMode
      ? "CDIRMS · OPERATIONS COMMAND CENTER (ADMIN ONLY)"
      : "CDIRMS · Community Disaster Information & Resource Management System";
  }
  if ($("portalHeaderTitle")) {
    $("portalHeaderTitle").textContent = inAdminMode
      ? "CDIRMS Admin Operations Console"
      : "Community Disaster Portal";
  }
  if ($("portalHeaderSubtitle")) {
    $("portalHeaderSubtitle").textContent = inAdminMode
      ? "Incident Triage · Logistics & Stock · Shelter Ops · User Access Control"
      : "Talisay City, Negros Occidental · Public Alerts & Incident Reporting";
  }

  document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === routeKey);
  });
}

function route() {
  if (!authUser) return;
  const hash = location.hash || (isAdmin() ? "#/admin" : "#/home");
  const brgyMatch = hash.match(/^#\/barangay\/(.+)$/);
  if (brgyMatch) {
    currentBarangay = BARANGAYS.find((b) => b.id === brgyMatch[1]) || null;
  } else {
    currentBarangay = null;
  }

  $("detailPage").classList.toggle("hidden", !currentBarangay);

  if (currentBarangay) {
    ALL_SECTION_IDS.forEach((domId) => $(domId)?.classList.add("hidden"));
    renderDetail();
    return;
  }

  const routeMap = {
    "#/": isAdmin() ? "admin" : "home",
    "#/home": "home",
    "#/dashboard": "home",
    "#/reports": "reports",
    "#/incidents": isAdmin() ? "admin/incidents" : "reports",
    "#/evacuation": isAdmin() ? "admin/evacuation" : "evacuation",
    "#/advisories": "advisories",
    "#/admin": "admin",
    "#/admin/incidents": "admin/incidents",
    "#/admin/resources": "admin/resources",
    "#/admin/evacuation": "admin/evacuation",
    "#/admin/activity": "admin/activity",
    "#/admin/users": "admin/users",
    "#/resources": "admin/resources",
    "#/activity": "admin/activity"
  };

  let nextRoute = routeMap[hash] || (isAdmin() ? "admin" : "home");
  if (!isAdmin() && nextRoute.startsWith("admin")) {
    nextRoute = "home";
    history.replaceState(null, "", "#/home");
  }
  setActiveSection(nextRoute);
  renderActiveWorkspace();
  if (nextRoute === "home" && currentView === "map" && map) {
    setTimeout(() => map.invalidateSize(), 100);
  }
}

function renderActiveWorkspace() {
  if (currentBarangay) renderDetail();
  else if (activeSection === "home") renderDashboard();
  else if (activeSection === "reports" || activeSection === "admin/incidents") renderIncidentsSection();
  else if (activeSection === "admin/resources") renderResourcesSection();
  else if (activeSection === "evacuation" || activeSection === "admin/evacuation") renderEvacSection();
  else if (activeSection === "admin/activity") renderActivitySection();
  else if (activeSection === "advisories") renderAdvisoriesSection();
  else if (activeSection === "admin") renderAdminOverview();
  else if (activeSection === "admin/users") renderUsersSection();
}

function renderAllViews() {
  renderDashboard();
  if (currentBarangay) renderDetail();
  if (activeSection === "reports" || activeSection === "admin/incidents") renderIncidentsSection();
  if (activeSection === "admin/resources") renderResourcesSection();
  if (activeSection === "evacuation" || activeSection === "admin/evacuation") renderEvacSection();
  if (activeSection === "admin/activity") renderActivitySection();
  if (activeSection === "advisories") renderAdvisoriesSection();
  if (activeSection === "admin") renderAdminOverview();
  if (activeSection === "admin/users") renderUsersSection();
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
  if (!isAdmin()) return;
  const container = $("resourceAlertList");
  if (!container) return;
  const flagged = RESOURCES.filter((r) => resourceStockState(r) !== "OK");
  if (!RESOURCES.length) {
    container.innerHTML = `<span class="muted-inline">No resource records loaded.</span>`;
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
  const target = $("userAdvisoriesList");
  if (!target) return;
  const advisories = ACTIVITY_LOGS.filter((l) => l.category === "advisory" || ["HIGH", "CRITICAL"].includes(l.severity)).slice(0, 6);
  const simRows = sensorEvents.slice(0, 6).map((e) => ({
    name: `Brgy. ${e.name}`,
    status: e.status,
    badgeText: e.status,
    reading: e.reading,
    time: e.time
  }));
  const dbRows = advisories.map((log) => ({
    name: log.barangay_id ? `Brgy. ${barangayName(log.barangay_id)}` : "CDRRMO Advisory",
    status: log.severity === "INFO" ? "NORMAL" : log.severity,
    badgeText: log.severity,
    reading: log.title,
    time: timeAgo(log.created_at)
  }));
  const combined = [...dbRows, ...simRows].slice(0, 10);
  target.innerHTML = combined.length
    ? combined.map((e) => `<div class="event-item"><div class="event-title"><i class="dot ${statusClass(e.status)}"></i>${esc(e.name)}<span class="status-badge ${esc(e.badgeText)}">${esc(e.badgeText)}</span></div><p>${esc(e.reading)}</p><time>${esc(e.time)}</time></div>`).join("")
    : `<p class="empty-state">No active advisories right now.</p>`;
}

function renderUserOverviewExtras() {
  const evacEl = $("userEvacSummary");
  if (evacEl) {
    const openCenters = EVAC_CENTERS.filter((c) => c.status !== "Closed").slice(0, 4);
    evacEl.innerHTML = openCenters.length
      ? openCenters.map((c) => {
          const avail = Math.max(0, Number(c.capacity) - Number(c.occupancy));
          return `<div class="compact-summary-item">
            <div><strong>${esc(c.name)}</strong><small>${esc(barangayName(c.barangay_id))} · ${avail} slots available</small></div>
            <span class="status-badge ${esc(c.status)}">${esc(c.status)}</span>
          </div>`;
        }).join("")
      : `<p class="empty-state">No evacuation centers listed.</p>`;
  }

  const myEl = $("userMyReportsSummary");
  if (myEl) {
    const mine = INCIDENTS.filter((i) => i.reported_by === authUser?.id || !isAdmin()).slice(0, 4);
    myEl.innerHTML = mine.length
      ? mine.map((i) => `<div class="compact-summary-item">
          <div><strong>${esc(i.incident_type)} · ${esc(barangayName(i.barangay_id))}</strong><small>${esc(i.incident_code)} · ${timeAgo(i.created_at)}</small></div>
          <span class="status-badge ${esc(i.status)}">${esc(i.status)}</span>
        </div>`).join("")
      : `<p class="empty-state">You have not submitted any reports yet.</p>`;
  }
}

function renderDashboard() {
  renderResourceAlertsBanner();
  renderSummary();
  renderGrid();
  renderEvents();
  renderUserOverviewExtras();
  updateMapMarkers();
  updateShelterMarkers();
}

// ==========================================
// ADVISORIES, ADMIN OVERVIEW & USER MANAGEMENT
// ==========================================

function openConfirmModal({ title, message, okLabel = "Confirm", okClass = "btn-navy", onConfirm }) {
  $("confirmModalTitle").textContent = title;
  $("confirmModalMessage").textContent = message;
  const okBtn = $("confirmModalOkBtn");
  okBtn.textContent = okLabel;
  okBtn.className = `btn ${okClass}`;
  okBtn.onclick = async () => {
    okBtn.disabled = true;
    try {
      await onConfirm();
      closeModal("confirmModal");
    } finally {
      okBtn.disabled = false;
    }
  };
  openModal("confirmModal");
}

function renderAdvisoriesSection() {
  const el = $("advisoriesDirectoryList");
  if (!el) return;
  const list = ACTIVITY_LOGS.filter((l) => l.category === "advisory" || ["HIGH", "CRITICAL"].includes(l.severity));
  el.innerHTML = list.length
    ? list.map((l) => `
      <article class="activity-item">
        <div class="activity-icon">${l.category === "advisory" ? "📢" : "⚠"}</div>
        <div class="activity-body">
          <div class="activity-head">
            <strong>${esc(l.title)}</strong>
            <span class="status-badge ${esc(l.severity)}">${esc(l.severity)}</span>
          </div>
          ${l.details ? `<p>${esc(l.details)}</p>` : ""}
          <small>${l.barangay_id ? `${esc(barangayName(l.barangay_id))} · ` : ""}Issued by ${esc(l.actor)} · ${formatDateTime(l.created_at)}</small>
        </div>
      </article>`).join("")
    : `<p class="empty-state">No advisories or alerts posted yet.</p>`;
}

function renderBarChart(containerId, entries, warm = false) {
  const el = $(containerId);
  if (!el) return;
  if (!entries.length) {
    el.innerHTML = `<p class="empty-state">No data yet.</p>`;
    return;
  }
  const max = Math.max(1, ...entries.map(([, v]) => v));
  el.innerHTML = entries.map(([label, val]) => `
    <div class="chart-bar-row">
      <span class="chart-bar-label" title="${esc(label)}">${esc(label)}</span>
      <div class="chart-bar-track"><div class="chart-bar-fill ${warm ? "warm" : ""}" style="width:${Math.round((val / max) * 100)}%"></div></div>
      <span class="chart-bar-val">${val}</span>
    </div>`).join("");
}

function render14DayChart() {
  const el = $("chartIncidents14Days");
  if (!el) return;
  const days = [];
  for (let d = 13; d >= 0; d--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - d);
    const key = dt.toISOString().slice(0, 10);
    days.push({ key, label: String(dt.getDate()), count: 0 });
  }
  const byDay = new Map(days.map((x) => [x.key, x]));
  INCIDENTS.forEach((inc) => {
    const k = String(inc.created_at || "").slice(0, 10);
    if (byDay.has(k)) byDay.get(k).count++;
  });
  const max = Math.max(1, ...days.map((x) => x.count));
  el.innerHTML = `<div class="chart-14d">${days.map((x) => {
    const pct = Math.max(4, Math.round((x.count / max) * 100));
    return `<div class="chart-14d-col" title="${x.key}: ${x.count} incident(s)">
      <div class="chart-14d-bar" style="height:${pct}%"></div>
      <span class="chart-14d-lbl">${x.label}</span>
    </div>`;
  }).join("")}</div>`;
}

function renderAdminOverview() {
  if (!isAdmin()) return;

  // 1. Live KPIs (from admin_kpis() RPC with fallback to local state)
  const openCount = ADMIN_KPIS?.open_incidents ?? INCIDENTS.filter((i) => i.status === "OPEN").length;
  const respCount = ADMIN_KPIS?.responding_incidents ?? INCIDENTS.filter((i) => i.status === "RESPONDING").length;
  const critHighCount = ADMIN_KPIS?.critical_high_alerts ?? INCIDENTS.filter((i) => ["OPEN", "RESPONDING"].includes(i.status) && ["CRITICAL", "HIGH"].includes(i.severity)).length;
  const resolvedToday = ADMIN_KPIS?.resolved_today ?? 0;
  const sheltered = ADMIN_KPIS?.evacuees_sheltered ?? EVAC_CENTERS.reduce((s, c) => s + Number(c.occupancy || 0), 0);
  const totalCap = ADMIN_KPIS?.total_capacity ?? EVAC_CENTERS.reduce((s, c) => s + Number(c.capacity || 0), 0);
  const lowStock = ADMIN_KPIS?.low_stock_items ?? RESOURCES.filter((r) => resourceStockState(r) === "LOW").length;
  const outStock = ADMIN_KPIS?.out_of_stock_items ?? RESOURCES.filter((r) => resourceStockState(r) === "OUT").length;
  const totalUsers = ADMIN_KPIS?.total_users ?? ALL_PROFILES.length;
  const newUsers7d = ADMIN_KPIS?.new_users_7d ?? 0;

  const kpiEl = $("adminKpiGrid");
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-card"><span>Open Incidents</span><strong>${openCount}</strong></div>
      <div class="kpi-card"><span>Responding</span><strong>${respCount}</strong></div>
      <div class="kpi-card"><span>Critical / High</span><strong>${critHighCount}</strong></div>
      <div class="kpi-card"><span>Resolved Today</span><strong>${resolvedToday}</strong></div>
      <div class="kpi-card"><span>Evacuees / Capacity</span><strong>${sheltered.toLocaleString()} / ${totalCap.toLocaleString()}</strong></div>
      <div class="kpi-card"><span>Low / Out of Stock</span><strong>${lowStock} / ${outStock}</strong></div>
      <div class="kpi-card"><span>Total Users</span><strong>${totalUsers}</strong></div>
      <div class="kpi-card"><span>New Users (7d)</span><strong>${newUsers7d}</strong></div>
    `;
  }

  // 2. Charts
  const byType = new Map();
  const byBrgy = new Map();
  INCIDENTS.forEach((inc) => {
    byType.set(inc.incident_type, (byType.get(inc.incident_type) || 0) + 1);
    const bName = barangayName(inc.barangay_id);
    byBrgy.set(bName, (byBrgy.get(bName) || 0) + 1);
  });
  renderBarChart("chartIncidentsByType", [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8));
  renderBarChart("chartIncidentsByBarangay", [...byBrgy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10), true);
  render14DayChart();

  // 3. Triage Queue (highest severity & newest first)
  const sevWeight = { CRITICAL: 4, HIGH: 3, ELEVATED: 2, NORMAL: 1 };
  const triage = [...INCIDENTS]
    .filter((i) => ["OPEN", "RESPONDING"].includes(i.status))
    .sort((a, b) => (sevWeight[b.severity] || 0) - (sevWeight[a.severity] || 0) || new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 6);

  const triageEl = $("adminTriageList");
  if (triageEl) {
    triageEl.innerHTML = triage.length
      ? triage.map((inc) => `
        <div class="triage-item" data-triage-id="${inc.id}">
          <div class="triage-top">
            <div>
              <strong>${esc(inc.incident_code)} · ${esc(inc.incident_type)} (${esc(barangayName(inc.barangay_id))})</strong>
              <p style="margin:4px 0 0;font-size:0.85rem;color:#475569">${esc(inc.description)}</p>
              <small style="color:#64748b">Reported by ${esc(inc.reporter_name)} · ${timeAgo(inc.created_at)}</small>
            </div>
            <span class="status-badge ${esc(inc.severity)}">${esc(inc.severity)}</span>
          </div>
          <div class="triage-controls">
            <label>Status
              <select data-triage-field="status">
                ${["OPEN", "RESPONDING", "RESOLVED", "CLOSED"].map((s) => `<option value="${s}" ${inc.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </label>
            <label>Severity
              <select data-triage-field="severity">
                ${["NORMAL", "ELEVATED", "HIGH", "CRITICAL"].map((s) => `<option value="${s}" ${inc.severity === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </label>
            <label>Assigned Team
              <input type="text" data-triage-field="assigned_team" value="${esc(inc.assigned_team || "CDRRMO Rapid Response")}">
            </label>
            <button type="button" class="btn btn-navy" data-triage-save="${inc.id}">Save Triage</button>
          </div>
        </div>`).join("")
      : `<p class="empty-state">No open or responding incidents in triage queue.</p>`;

    triageEl.querySelectorAll("[data-triage-save]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.triageSave);
        const card = btn.closest("[data-triage-id]");
        const status = card.querySelector("[data-triage-field='status']").value;
        const severity = card.querySelector("[data-triage-field='severity']").value;
        const assigned_team = card.querySelector("[data-triage-field='assigned_team']").value.trim() || "CDRRMO Rapid Response";
        btn.disabled = true;
        btn.textContent = "Saving…";
        try {
          const { data, error } = await db.from("incidents").update({ status, severity, assigned_team }).eq("id", id).select().single();
          if (error) throw error;
          INCIDENTS = INCIDENTS.map((x) => (x.id === id ? data : x));
          await logActivity({
            category: "incident",
            barangay_id: data.barangay_id,
            title: `Triage updated ${data.incident_code}: ${status} (${severity})`,
            details: `Assigned to ${assigned_team}.`,
            severity,
            actor: authProfile?.full_name || authUser?.email || "Admin Console"
          });
          await refreshAllData();
          showToast(`Updated ${data.incident_code}.`);
        } catch (err) {
          showToast(`Update failed: ${err.message}`, "error");
        } finally {
          btn.disabled = false;
          btn.textContent = "Save Triage";
        }
      });
    });
  }

  // 4. Low-stock items + latest stock transactions
  const lowEl = $("adminLowStockList");
  if (lowEl) {
    const lowItems = RESOURCES.filter((r) => resourceStockState(r) !== "OK").slice(0, 5);
    lowEl.innerHTML = lowItems.length
      ? lowItems.map((r) => `
        <div class="compact-summary-item">
          <div>
            <strong>${esc(r.name)}</strong>
            <small>${r.quantity} ${esc(r.unit)} left (min ${r.min_level})</small>
          </div>
          <div class="compact-actions">
            <button type="button" class="btn btn-sm btn-navy" data-ov-stock-add="${r.id}">+ Add</button>
            <button type="button" class="btn btn-sm btn-outline" data-ov-stock-disp="${r.id}">- Dispatch</button>
          </div>
        </div>`).join("")
      : `<p class="empty-state">All inventory items are above minimum levels.</p>`;

    lowEl.querySelectorAll("[data-ov-stock-add]").forEach((b) => b.addEventListener("click", () => openStockAdjustModal(Number(b.dataset.ovStockAdd), "restock")));
    lowEl.querySelectorAll("[data-ov-stock-disp]").forEach((b) => b.addEventListener("click", () => openStockAdjustModal(Number(b.dataset.ovStockDisp), "dispatch")));
  }

  const txEl = $("adminRecentTransactions");
  if (txEl) {
    const txs = STOCK_TRANSACTIONS.slice(0, 5);
    txEl.innerHTML = txs.length
      ? txs.map((t) => `<div class="compact-summary-item">
          <div><strong>${esc(t.resource_name)}</strong><small>${esc(t.action)} (${t.quantity_change > 0 ? `+${t.quantity_change}` : t.quantity_change} ${esc(t.unit)}) · ${esc(t.performed_by)}</small></div>
          <small>${timeAgo(t.created_at)}</small>
        </div>`).join("")
      : `<p class="empty-state">No stock transactions recorded.</p>`;
  }

  // 5. Evacuation Centers quick ops
  const evacEl = $("adminEvacList");
  if (evacEl) {
    const list = EVAC_CENTERS.slice(0, 5);
    evacEl.innerHTML = list.length
      ? list.map((c) => {
          const pct = c.capacity > 0 ? Math.min(100, Math.round((c.occupancy / c.capacity) * 100)) : 0;
          return `<div class="compact-summary-item" style="flex-direction:column;align-items:stretch">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
              <div><strong>${esc(c.name)}</strong><small>${c.occupancy} / ${c.capacity} (${pct}%)</small></div>
              <span class="status-badge ${esc(c.status)}">${esc(c.status)}</span>
            </div>
            <div class="chart-bar-track"><div class="chart-bar-fill ${pct >= 90 ? "warm" : ""}" style="width:${pct}%"></div></div>
            <div class="compact-actions">
              <button type="button" class="btn btn-sm btn-outline" data-ov-evac-adj="${c.id}" data-delta="-1">-1</button>
              <button type="button" class="btn btn-sm btn-outline" data-ov-evac-adj="${c.id}" data-delta="1">+1</button>
              <button type="button" class="btn btn-sm btn-navy" data-ov-evac-adj="${c.id}" data-delta="10">+10</button>
              <button type="button" class="btn btn-sm btn-outline" data-ov-evac-status="${c.id}" data-next-status="${c.status === "Closed" ? "Open" : "Closed"}">${c.status === "Closed" ? "Reopen" : "Close"}</button>
            </div>
          </div>`;
        }).join("")
      : `<p class="empty-state">No evacuation centers found.</p>`;

    evacEl.querySelectorAll("[data-ov-evac-adj]").forEach((btn) => {
      btn.addEventListener("click", () => adjustEvacOccupancy(Number(btn.dataset.ovEvacAdj), Number(btn.dataset.delta)));
    });
    evacEl.querySelectorAll("[data-ov-evac-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.ovEvacStatus);
        const status = btn.dataset.nextStatus;
        const { error } = await db.from("evacuation_centers").update({ status }).eq("id", id);
        if (error) return showToast(`Failed: ${error.message}`, "error");
        await refreshAllData();
        showToast(`Shelter marked ${status}.`);
      });
    });
  }

  // 6. Last 5 Advisories + Activity Feed
  const advEl = $("adminAdvisoriesList");
  if (advEl) {
    const advs = ACTIVITY_LOGS.filter((l) => l.category === "advisory").slice(0, 5);
    advEl.innerHTML = advs.length
      ? advs.map((a) => `<div class="compact-summary-item">
          <div><strong>${esc(a.title)}</strong><small>${esc(a.actor)} · ${timeAgo(a.created_at)}</small></div>
          <span class="status-badge ${esc(a.severity)}">${esc(a.severity)}</span>
        </div>`).join("")
      : `<p class="empty-state">No advisories posted yet.</p>`;
  }

  const feedEl = $("adminActivityFeed");
  if (feedEl) {
    const logs = ACTIVITY_LOGS.slice(0, 8);
    feedEl.innerHTML = logs.length
      ? logs.map((l) => `<div class="event-item">
          <div class="event-title"><i class="dot ${statusClass(l.severity === "INFO" ? "NORMAL" : l.severity)}"></i>${esc(l.actor)}<span class="status-badge ${esc(l.severity)}">${esc(l.severity)}</span></div>
          <p>${esc(l.title)}</p>
          <time>${timeAgo(l.created_at)}</time>
        </div>`).join("")
      : `<p class="empty-state">No recent activity.</p>`;
  }
}

function renderUsersSection() {
  if (!isAdmin()) return;
  const q = String($("userSearchInput")?.value || "").trim().toLowerCase();
  const list = ALL_PROFILES.filter((u) => {
    const matchesQ = !q || `${u.full_name} ${u.email}`.toLowerCase().includes(q);
    const matchesRole = userRoleFilter === "ALL" || u.role === userRoleFilter;
    const activeBool = u.is_active !== false;
    const matchesStatus = userStatusFilter === "ALL" || (userStatusFilter === "ACTIVE" ? activeBool : !activeBool);
    return matchesQ && matchesRole && matchesStatus;
  });

  if ($("usersCountBadge")) $("usersCountBadge").textContent = `${list.length} of ${ALL_PROFILES.length} users`;

  const activeAdminCount = ALL_PROFILES.filter((u) => u.role === "admin" && u.is_active !== false).length;
  const tbody = $("usersTableBody");
  if (!tbody) return;

  tbody.innerHTML = list.length
    ? list.map((u) => {
        const isSelf = u.id === authUser?.id;
        const isActive = u.is_active !== false;
        const isLastAdmin = u.role === "admin" && isActive && activeAdminCount <= 1;
        const disableDemote = isSelf || isLastAdmin;
        const nextRole = u.role === "admin" ? "user" : "admin";
        return `<tr>
          <td><strong>${esc(u.full_name || "—")}</strong>${isSelf ? ` <small class="muted-inline">(You)</small>` : ""}</td>
          <td>${esc(u.email || "—")}</td>
          <td><span class="role-badge ${u.role === "admin" ? "admin" : ""}">${u.role === "admin" ? "ADMIN" : "USER"}</span></td>
          <td><span class="status-pill ${isActive ? "active" : "inactive"}">${isActive ? "Active" : "Inactive"}</span></td>
          <td>${formatDateTime(u.created_at)}</td>
          <td>
            <div class="user-actions-cell">
              <button type="button" class="btn btn-sm btn-outline" data-user-reset="${esc(u.email || "")}" ${!u.email ? "disabled" : ""}>Send Reset Email</button>
              <button type="button" class="btn btn-sm btn-navy" data-user-role="${u.id}" data-next-role="${nextRole}" ${u.role === "admin" && disableDemote ? "disabled title=\"Cannot demote yourself or the last admin\"" : ""}>${u.role === "admin" ? "Make User" : "Make Admin"}</button>
              <button type="button" class="btn btn-sm ${isActive ? "btn-danger-outline" : "btn-outline"}" data-user-active="${u.id}" data-next-active="${!isActive}" ${isActive && disableDemote ? "disabled title=\"Cannot deactivate yourself or the last admin\"" : ""}>${isActive ? "Deactivate" : "Activate"}</button>
            </div>
          </td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="6"><p class="empty-state">No users match your filters.</p></td></tr>`;

  tbody.querySelectorAll("[data-user-reset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const email = btn.dataset.userReset;
      openConfirmModal({
        title: "Send Password Reset Email",
        message: `Send a password reset code to ${email}?`,
        okLabel: "Send Reset Email",
        onConfirm: async () => {
          const { error } = await db.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}${window.location.pathname}`
          });
          if (error) return showToast(`Failed: ${error.message}`, "error");
          showToast(`Password reset email sent to ${email}.`);
        }
      });
    });
  });

  tbody.querySelectorAll("[data-user-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.userRole;
      const newRole = btn.dataset.nextRole;
      const user = ALL_PROFILES.find((x) => x.id === target);
      openConfirmModal({
        title: "Change User Role",
        message: `Change ${user?.email || "this user"} role to ${newRole.toUpperCase()}?`,
        okLabel: `Set Role: ${newRole.toUpperCase()}`,
        onConfirm: async () => {
          const { error } = await db.rpc("set_user_role", { target, new_role: newRole });
          if (error) return showToast(error.message, "error");
          await refreshAllData();
          showToast(`Updated role for ${user?.email || "user"} to ${newRole}.`);
        }
      });
    });
  });

  tbody.querySelectorAll("[data-user-active]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.userActive;
      const active = btn.dataset.nextActive === "true";
      const user = ALL_PROFILES.find((x) => x.id === target);
      openConfirmModal({
        title: active ? "Activate Account" : "Deactivate Account",
        message: `${active ? "Reactivate" : "Deactivate"} ${user?.email || "this account"}? ${active ? "" : "Inactive users are blocked from signing in."}`,
        okLabel: active ? "Activate" : "Deactivate",
        okClass: active ? "btn-navy" : "btn-red",
        onConfirm: async () => {
          const { error } = await db.rpc("set_user_active", { target, active });
          if (error) return showToast(error.message, "error");
          await refreshAllData();
          showToast(`${user?.email || "Account"} ${active ? "activated" : "deactivated"}.`);
        }
      });
    });
  });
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
  const admin = isAdmin();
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
        ${admin ? `<button type="button" class="view-incident" data-manage-incident="${i.id}">Manage</button>` : ""}
      </article>`).join("")
    : `<p class="empty-state">No incident reports recorded for this barangay.</p>`;

  if (admin) {
    $("incidentList").querySelectorAll("[data-manage-incident]").forEach((btn) => {
      btn.addEventListener("click", () => openManageIncidentModal(Number(btn.dataset.manageIncident)));
    });
  }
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
  const admin = isAdmin();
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
      (i.description || "").toLowerCase().includes(q) ||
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
            <span>Team: ${esc(i.assigned_team || "Pending Dispatch")}</span>
            <span>Logged: ${formatDateTime(i.created_at)} (${timeAgo(i.created_at)})</span>
            ${i.notes ? `<span>Notes: ${esc(i.notes)}</span>` : ""}
          </div>
        </div>
        <div class="directory-actions">
          <button type="button" class="btn btn-outline btn-sm" data-view-brgy="${esc(i.barangay_id)}">Barangay</button>
          ${admin ? `<button type="button" class="btn btn-navy btn-sm" data-manage-incident="${i.id}">Manage</button>` : ""}
        </div>
      </article>`).join("")
    : `<p class="empty-state">No incidents match the selected filters.</p>`;

  if (admin) {
    $("incidentsDirectoryList").querySelectorAll("[data-manage-incident]").forEach((btn) => {
      btn.addEventListener("click", () => openManageIncidentModal(Number(btn.dataset.manageIncident)));
    });
  }
  $("incidentsDirectoryList").querySelectorAll("[data-view-brgy]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(`#/barangay/${btn.dataset.viewBrgy}`));
  });
}

// ==========================================
// RESOURCES SECTION (ADMIN ONLY)
// ==========================================

function renderResourcesSection() {
  if (!isAdmin()) return;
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
  if (!isAdmin()) return;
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
      p_performed_by: authProfile?.full_name || authUser?.email || "Administrator"
    });
    if (error) {
      showToast(`Database update failed: ${error.message}`, "error");
      return;
    }
    RESOURCES = RESOURCES.map((r) => (r.id === id ? data : r));
    await Promise.all([fetchStockTransactions(), fetchActivityLogs()]);
    renderAllViews();
    const verb = actualDelta > 0 ? `Added +${actualDelta}` : `Dispatched ${Math.abs(actualDelta)}`;
    showToast(`${data.name}: ${verb} ${data.unit} saved (now ${data.quantity}).`);
  } finally {
    pendingLocks.delete(lockKey);
  }
}

// ==========================================
// EVACUATION CENTERS SECTION
// ==========================================

function renderEvacSection() {
  const admin = isAdmin();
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
      const adminFooter = admin ? `
        <div class="evac-actions">
          <div class="stepper-group">
            <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="-10" ${isClosed || c.occupancy === 0 ? "disabled" : ""}>-10</button>
            <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="-1" ${isClosed || c.occupancy === 0 ? "disabled" : ""}>-1</button>
            <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="1" ${isClosed || c.occupancy >= c.capacity ? "disabled" : ""}>+1</button>
            <button type="button" class="step-btn" data-evac-step="${c.id}" data-delta="10" ${isClosed || c.occupancy >= c.capacity ? "disabled" : ""}>+10</button>
          </div>
          <button type="button" class="btn btn-navy btn-sm" data-evac-edit="${c.id}">Manage Shelter</button>
        </div>` : "";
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
          ${adminFooter}
        </article>`;
    }).join("")
    : `<p class="empty-state">No evacuation centers match your filter.</p>`;

  if (admin) {
    $("evacGrid").querySelectorAll("[data-evac-step]").forEach((btn) => {
      btn.addEventListener("click", () => quickAdjustOccupancy(Number(btn.dataset.evacStep), Number(btn.dataset.delta)));
    });
    $("evacGrid").querySelectorAll("[data-evac-edit]").forEach((btn) => {
      btn.addEventListener("click", () => openEvacModal(Number(btn.dataset.evacEdit)));
    });
  }
}

async function quickAdjustOccupancy(id, delta) {
  if (!isAdmin()) return;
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
      p_performed_by: authProfile?.full_name || authUser?.email || "Camp Management"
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
// ACTIVITY LOG SECTION (ADMIN ONLY)
// ==========================================

function renderActivitySection() {
  if (!isAdmin()) return;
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

function openReportModal(prefillBarangayId = null) {
  const form = $("reportForm");
  form.reset();
  if (prefillBarangayId) $("reportBarangaySelect").value = prefillBarangayId;
  else if (currentBarangay) $("reportBarangaySelect").value = currentBarangay.id;
  if ($("reportReporterInput") && authProfile?.full_name) {
    $("reportReporterInput").value = authProfile.full_name;
  }
  applyRoleUI();
  openModal("reportModal");
}

function openManageIncidentModal(id) {
  if (!isAdmin()) return;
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
  if (!isAdmin()) return;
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
  if (!isAdmin()) return;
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
  if (!isAdmin()) return;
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
// LEAFLET MAP, WEATHER & IOT SIMULATION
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
      .bindPopup(`<div class="map-popup"><h4>${esc(c.name)}</h4><p><b>Status:</b> ${esc(c.status)}<br><b>Occupancy:</b> ${c.occupancy} / ${c.capacity}<br><b>Contact:</b> ${esc(c.contact_person)}</p><button type="button" onclick="location.hash='#/evacuation'">View Shelters</button></div>`)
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
  if (!authUser) return;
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
  if (!isAdmin()) return;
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
    actor: authProfile?.full_name || "Simulation Control"
  });
  setTimeout(() => {
    if ($("rainButton")) $("rainButton").textContent = "Simulate Rain Event";
  }, 30000);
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
  if ($("detailClock")) {
    $("detailClock").textContent = new Date().toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
}

// ==========================================
// INITIALIZATION & EVENT LISTENERS
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
  setAuthRole(location.hash === "#/admin-login" ? "admin" : "user");
  $("authForm")?.addEventListener("submit", handleAuthSubmit);
  $("recoveryForm")?.addEventListener("submit", handleRecoverySubmit);

  document.querySelectorAll("[data-auth-role]").forEach((btn) => {
    btn.addEventListener("click", () => setAuthRole(btn.dataset.authRole));
  });
  $("authModeToggle")?.addEventListener("click", () => {
    if (authRole === "admin") return;
    setAuthMode(authMode === "signin" ? "signup" : "signin");
  });
  $("forgotPasswordBtn")?.addEventListener("click", () => {
    if (authRole === "user") setAuthMode("forgot");
  });

  $("togglePassword")?.addEventListener("click", () => {
    const input = $("authPasswordInput");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    $("togglePassword").textContent = input.type === "password" ? "Show" : "Hide";
  });
  $("toggleConfirmPassword")?.addEventListener("click", () => {
    const input = $("authConfirmPasswordInput");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    $("toggleConfirmPassword").textContent = input.type === "password" ? "Show" : "Hide";
  });
  $("toggleForgotNewPassword")?.addEventListener("click", () => {
    const input = $("forgotNewPasswordInput");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    $("toggleForgotNewPassword").textContent = input.type === "password" ? "Show" : "Hide";
  });
  $("toggleRecoveryPassword")?.addEventListener("click", () => {
    const input = $("recoveryPasswordInput");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    $("toggleRecoveryPassword").textContent = input.type === "password" ? "Show" : "Hide";
  });

  $("forgotStep1Form")?.addEventListener("submit", handleForgotStep1);
  $("forgotStep2Form")?.addEventListener("submit", handleForgotStep2);
  $("forgotStep3Form")?.addEventListener("submit", handleForgotStep3);
  $("forgotResendBtn")?.addEventListener("click", handleForgotResend);
  $("forgotBackBtn")?.addEventListener("click", () => setAuthMode("signin"));

  $("logoutBtn")?.addEventListener("click", async () => {
    const btn = $("logoutBtn");
    if (btn) btn.disabled = true;
    try {
      await db?.auth.signOut();
    } finally {
      if (btn) btn.disabled = false;
      handleSignedOutUI("You have been signed out.", "success");
    }
  });

  // Sidebar collapse / open controls
  const shell = $("appShell");
  const setSidebarCollapsed = (collapsed) => {
    if (!shell) return;
    shell.classList.toggle("sidebar-collapsed", collapsed);
    if (map && currentView === "map") {
      setTimeout(() => map.invalidateSize(), 240);
    }
  };
  $("sidebarCloseBtn")?.addEventListener("click", () => setSidebarCollapsed(true));
  $("sidebarOpenBtn")?.addEventListener("click", () => setSidebarCollapsed(false));

  populateBarangaySelects();

  // Sidebar & inline route navigation
  document.querySelectorAll("[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      navigate(`#/${btn.dataset.route}`);
      if (window.innerWidth <= 768 && btn.classList.contains("nav-item")) setSidebarCollapsed(true);
    });
  });

  // Admin Overview & Advisories & User Management controls
  $("adminRefreshBtn")?.addEventListener("click", async () => {
    await refreshAllData();
    showToast("Admin Overview refreshed.");
  });
  $("adminPostAdvisoryBtn")?.addEventListener("click", () => openModal("advisoryModal"));
  $("adminPanelAdvisoryBtn")?.addEventListener("click", () => openModal("advisoryModal"));
  $("advisoriesPostBtn")?.addEventListener("click", () => openModal("advisoryModal"));
  $("adminAddStockBtn")?.addEventListener("click", () => openStockAdjustModal(null, "restock"));

  $("usersRefreshBtn")?.addEventListener("click", async () => {
    await fetchProfiles();
    showToast("User list refreshed.");
  });
  $("userSearchInput")?.addEventListener("input", renderUsersSection);
  $("userRoleFilter")?.addEventListener("change", (e) => {
    userRoleFilter = e.target.value;
    renderUsersSection();
  });
  $("userStatusFilter")?.addEventListener("change", (e) => {
    userStatusFilter = e.target.value;
    renderUsersSection();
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

  // FORM: New Incident Report (allowed for authenticated users & admins)
  $("reportForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !authUser) return showToast("Please sign in first.", "error");
    withFormLock(e.target, async () => {
      const fd = new FormData(e.target);
      const barangay_id = fd.get("barangay_id");
      const incident_type = String(fd.get("type")).trim();
      const severity = String(fd.get("severity")).trim();
      const assigned_team = isAdmin()
        ? (String(fd.get("assigned_team") || "").trim() || "CDRRMO Rapid Response")
        : "Pending Dispatch";
      const description = String(fd.get("description")).trim();
      const reporter_name = String(fd.get("reporter")).trim();
      const incident_code = `INC-2026-${String(Math.floor(Math.random() * 9000) + 1000)}`;

      const { data, error } = await db
        .from("incidents")
        .insert({
          incident_code,
          barangay_id,
          incident_type,
          severity,
          status: isAdmin() ? "RESPONDING" : "OPEN",
          description,
          reporter_name,
          reported_by: authUser.id,
          assigned_team
        })
        .select()
        .single();

      if (error) {
        showToast(`Failed to submit incident: ${error.message}`, "error");
        return;
      }

      INCIDENTS.unshift(data);
      closeModal("reportModal");
      e.target.reset();
      await fetchActivityLogs();
      renderAllViews();
      showToast(`Incident ${incident_code} saved to Supabase.`);
    });
  });

  // FORM: Manage Incident (Admin only)
  $("manageIncidentForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !isAdmin()) return showToast("Administrator access required.", "error");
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
        severity: data.status === "RESOLVED" || data.status === "CLOSED" ? "NORMAL" : data.severity,
        actor: authProfile?.full_name || "Administrator"
      });
    });
  });

  $("deleteIncidentBtn").addEventListener("click", async () => {
    if (!db || !isAdmin() || pendingLocks.has("del-inc")) return;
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
        severity: "INFO",
        actor: authProfile?.full_name || "Administrator"
      });
    } finally {
      pendingLocks.delete("del-inc");
    }
  });

  // FORM: Add / Edit Resource (Admin only)
  $("resourceForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !isAdmin()) return showToast("Administrator access required.", "error");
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
            performed_by: authProfile?.full_name || "Administrator"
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
          severity: data.quantity === 0 ? "CRITICAL" : data.quantity <= data.min_level ? "ELEVATED" : "INFO",
          actor: authProfile?.full_name || "Administrator"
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
          performed_by: authProfile?.full_name || "Administrator"
        });
        await fetchStockTransactions();
        closeModal("resourceModal");
        renderAllViews();
        showToast(`Added ${data.name} (${data.quantity} ${data.unit}) to Supabase.`);
        await logActivity({
          category: "resource",
          title: `Added new resource: ${data.name} (${data.quantity} ${data.unit})`,
          details: `Category: ${data.category} · ${data.location}`,
          severity: "INFO",
          actor: authProfile?.full_name || "Administrator"
        });
      }
    });
  });

  $("deleteResourceBtn").addEventListener("click", async () => {
    if (!db || !isAdmin() || pendingLocks.has("del-res")) return;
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
      await logActivity({
        category: "resource",
        title: `Removed resource ${item.name} (${item.resource_code})`,
        severity: "INFO",
        actor: authProfile?.full_name || "Administrator"
      });
    } finally {
      pendingLocks.delete("del-res");
    }
  });

  // FORM: Add / Dispatch Stock (Admin only)
  $("stockAdjustForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !isAdmin()) return showToast("Administrator access required.", "error");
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
        p_performed_by: authProfile?.full_name || "Logistics Desk"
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

  // FORM: Add / Edit Evacuation Center (Admin only)
  $("evacForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !isAdmin()) return showToast("Administrator access required.", "error");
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
          actor: authProfile?.full_name || "Camp Management"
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
          actor: authProfile?.full_name || "Camp Management"
        });
      }
    });
  });

  $("deleteEvacBtn").addEventListener("click", async () => {
    if (!db || !isAdmin() || pendingLocks.has("del-evac")) return;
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
      await logActivity({
        category: "evacuation",
        barangay_id: center.barangay_id,
        title: `Removed shelter ${center.name}`,
        severity: "INFO",
        actor: authProfile?.full_name || "Camp Management"
      });
    } finally {
      pendingLocks.delete("del-evac");
    }
  });

  // FORM: Post Advisory (Admin only)
  $("advisoryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db || !isAdmin()) return showToast("Administrator access required.", "error");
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

  BARANGAYS.slice(0, 5).forEach((b) => pushEvent(b, "rainfall"));
  loadWeather();
  initSupabase();

  setInterval(simulateTick, 3000);
  setInterval(loadWeather, 300000);
  setInterval(updateClock, 1000);
});
