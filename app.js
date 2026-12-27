/* ترحيل جلسة قديمة للمفتاح المشترك */
try {
  if (!localStorage.getItem('eduneers_shared_session')) {
    for (const k of ['eduneers_grades_session','eduneers_attendance_session','eduneers_session_token']) {
      const v = localStorage.getItem(k);
      if (v) { localStorage.setItem('eduneers_shared_session', v); break; }
    }
  }
} catch (e) {}
/* eduneers_session_migrate */

/* شريط تحميل حقيقي بالحالة لحد ما يظهر تم */
let loadRaf = null, loadPct = 0, loadSeq = 0, loadLastTs = 0;
/* 120Hz: الشريط بيتحرك بـrequestAnimationFrame (بيتبع معدل تحديث
   الشاشة 60/90/120 من غير أي سقف) وبـtransform scaleX بس، مش
   setInterval ولا width اللي بيعمل layout كل فريم. */
function loadPaint() {
  document.getElementById('loadBarFill').style.transform =
    'scaleX(' + (loadPct / 100) + ')';
}
function loadTick(ts) {
  const dt = loadLastTs ? Math.min(100, ts - loadLastTs) : 16;
  loadLastTs = ts;
  loadPct = Math.min(90, loadPct + (92 - loadPct) * (1 - Math.pow(0.92, dt / 220)));
  loadPaint();
  if (loadPct < 90) loadRaf = requestAnimationFrame(loadTick);
  else loadRaf = null;
}
function loadStart(text) {
  const bar = document.getElementById('loadBar');
  if (!bar) return;
  bar.hidden = false;
  bar.classList.remove('done', 'fail');
  document.getElementById('loadBarText').textContent = '⏳ ' + text;
  loadPct = 8;
  loadPaint();
  if (loadRaf) cancelAnimationFrame(loadRaf);
  loadLastTs = 0;
  loadRaf = requestAnimationFrame(loadTick);
}
function loadDone(text, seq) {
  if (seq && seq !== loadSeq) return;
  const bar = document.getElementById('loadBar');
  if (!bar) return;
  if (loadRaf) cancelAnimationFrame(loadRaf); loadRaf = null;
  bar.classList.add('done');
  loadPct = 100; loadPaint();
  document.getElementById('loadBarText').textContent = '✅ تم — ' + text;
  setTimeout(() => { bar.hidden = true; }, 1800);
}
function loadFail(text, seq) {
  if (seq && seq !== loadSeq) return;
  const bar = document.getElementById('loadBar');
  if (!bar) return;
  if (loadRaf) cancelAnimationFrame(loadRaf); loadRaf = null;
  bar.classList.add('fail');
  loadPct = 100; loadPaint();
  document.getElementById('loadBarText').textContent = '❗ ' + text;
  setTimeout(() => { bar.hidden = true; }, 3500);
}
const LOAD_LABELS = {
  login: 'تسجيل الدخول', me: 'التأكد من حسابك', logout: 'تسجيل الخروج',
  dashReps: 'تحميل المناديب من الشيت', dashRepSave: 'حفظ المندوب في الشيت',
  dashRepDelete: 'حذف المندوب من الشيت', dashAddUniversity: 'إضافة الجامعة في الشيت',
  dashUniversitySave: 'حفظ تعديل الجامعة', dashSetLink: 'حفظ ربط الشيت',
  dashTeam: 'تحميل Eduneers Team من الشيت', dashTeamSave: 'حفظ المتقدم في الشيت',
  dashTeamDelete: 'حذف المتقدم من الشيت',
};
/* اللي بيشتغل في الخلفية من غير ما مينا يطلبه صامت تماماً:
   التأكد من الحساب، التحميل التلقائي أول ما الصفحة تفتح،
   وتسجيل الخروج المحلي. اللي طلبه بنفسه (حفظ/حذف/إضافة/
   ربط شيت/تحديث يدوي/تسجيل دخول) بس هو اللي يظهر له
   شريط التقدم لحد «تم» أو الخطأ. */
const SILENT_ACTIONS = new Set(['me', 'dashReps', 'dashTeam', 'dashTeamPhoto', 'logout']);
async function api(action, payload = {}, opts = {}) {
  const label = LOAD_LABELS[action] || action;
  const visible = opts.show === true ||
    (opts.silent !== true && !SILENT_ACTIONS.has(action));
  const seq = visible ? ++loadSeq : 0;
  if (visible) loadStart(label + '…');
  try {
    const out = await apiRaw(action, payload, opts);
    if (visible) loadDone(label, seq);
    return out;
  } catch (e) {
    if (visible) loadFail(label + ': ' + e.message, seq);
    throw e;
  }
}

"use strict";
/* داش بورد Eduneers الخاصة بالمالك.
   نفس تسجيل دخول المنظومة ونفس الجلسة المشتركة مع مواقع الدرجات والحضور
   والمالك، لكن البيانات هنا للمالك بس والمنع من السيرفر نفسه.
   أرقام الفون مش في الكود: بتتقرأ حياً من الشيتات عن طريق الـBackend. */

const CFG = window.EDUNEERS_DASHBOARD_CONFIG || {};
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/* رابط config.js هو المرجع دائماً. المفتاح القديم كان بيخلي رابطاً
   محفوظاً في المتصفح يغلب على config.js بصمت، فأي قيمة فيه بتتمسح
   عند الإقلاع. التعديل اليدوي الصريح بس هو اللي يتحفظ في مفتاح
   التجاوز، ومرتبط برابط config وقت تأكيده: لو config اتغيّر بعدها،
   التجاوز بيتلغي تلقائياً ويرجع المرجع هو config.js. */
const BACKEND_KEY = "eduneers_backend_url";
const BACKEND_OVERRIDE_KEY = "eduneers_backend_url_override";
const BACKEND_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const configBackendUrl = () => String(CFG.backendUrl || "").trim();
function readBackendOverride() {
  try {
    const raw = localStorage.getItem(BACKEND_OVERRIDE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || o.manual !== true || o.base !== configBackendUrl() ||
        !BACKEND_URL_RE.test(String(o.url || "").trim()) ||
        String(o.url).trim() === configBackendUrl()) return null;
    return String(o.url).trim();
  } catch (e) { return null; }
}
(function migrateBackendUrl() {
  try {
    /* أي رابط قديم محفوظ، مختلف أو حتى مطابق، ما عادش له لازمة:
       config.js هو المرجع، فبيتمسح من غير ما المستخدم يعدّل حاجة. */
    localStorage.removeItem(BACKEND_KEY);
    if (localStorage.getItem(BACKEND_OVERRIDE_KEY) && !readBackendOverride()) {
      localStorage.removeItem(BACKEND_OVERRIDE_KEY);
    }
  } catch (e) {}
})();
/* جلسة الداش بورد معزولة بمفتاح خاص مرتبط برابط الـBackend الحالي.
   المواقع الشقيقة لسه على رابط Backend قديم وبتشارك مفتاح الجلسة
   المشترك: جلسة اتعملت على النشر الجديد ما بتتعرفش عندها، فكانت
   بتمسح المفتاح المشترك وتخرّج الداش بورد بعد ثواني من الدخول.
   الداش بورد بتكتب جلستها هنا بس، وبتقرأ المفتاح المشترك كمحاولة
   دخول مشترك لو مفيش جلسة خاصة، من غير ما تمسحه أبداً. لما كل
   المواقع تتوحد على نفس الرابط يرجع الدخول المشترك كاملاً. */
const SESSION_KEY = "eduneers_dashboard_session";
const SHARED_SESSION_KEY = "eduneers_shared_session";
const IDTOKEN_KEY = "eduneers_dashboard_id_token_fallback";
const SHARED_IDTOKEN_KEY = "eduneers_id_token_fallback";
const CACHE_KEY = "eduneers_dashboard_me_cache";
const TAB_KEY = "eduneers_dashboard_tab";
/* مفاتيح الثيم بتاعة باقي مواقع Eduneers على نفس الدومين:
   المالك eduneers_owner_theme والدرجات gk-theme، فالاختيار هنا
   يمشي هناك والعكس. الافتراضي الغامق. */
const THEME_KEYS = ["eduneers_owner_theme", "gk-theme", "eduneers_dashboard_theme"];
function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
function applyTheme(theme, save = true) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  document.documentElement.dataset.bsTheme = next;
  document.documentElement.style.background = next === "light" ? "#f4f6fb" : "#0c1118";
  const meta = document.getElementById("themeColorMeta");
  if (meta) meta.setAttribute("content", next === "light" ? "#ffffff" : "#0c1118");
  const btn = document.getElementById("themeBtn");
  if (btn) {
    btn.title = next === "dark" ? "الوضع الفاتح" : "الوضع الغامق";
    btn.setAttribute("aria-label",
      next === "dark" ? "التحويل للوضع الفاتح" : "التحويل للوضع الغامق");
    btn.setAttribute("aria-pressed", next === "dark" ? "true" : "false");
  }
  if (save) {
    try { THEME_KEYS.forEach((k) => localStorage.setItem(k, next)); } catch (e) {}
  }
}
function toggleTheme() {
  applyTheme(currentTheme() === "dark" ? "light" : "dark");
}
applyTheme(currentTheme(), false);
document.getElementById("themeBtn").addEventListener("click", toggleTheme);
document.getElementById("sideThemeBtn").addEventListener("click", toggleTheme);

/* تثبيت على الشاشة الرئيسية لما المتصفح يعرضه */
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  document.getElementById("installBtn").hidden = false;
  document.getElementById("sideInstallBtn").hidden = false;
});
async function runInstall() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch (e) {}
  installPrompt = null;
  document.getElementById("installBtn").hidden = true;
  document.getElementById("sideInstallBtn").hidden = true;
}
document.getElementById("installBtn").addEventListener("click", runInstall);
document.getElementById("sideInstallBtn").addEventListener("click", runInstall);
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  document.getElementById("installBtn").hidden = true;
  document.getElementById("sideInstallBtn").hidden = true;
});

const $ = (id) => document.getElementById(id);
const state = {
  idToken: null, sessionToken: null, me: null,
  universities: [], dataLoaded: false, links: { trainees: {}, staff: "" },
  team: [], teamLoaded: false, currentTeamGroup: null, currentTeamRow: null,
  cachedSummary: false, teamSummary: null, repsError: "", teamError: "", ownSession: false,
  currentUni: null, currentUniId: null, currentYear: null, currentTraineeGroup: null,
  repsSource: "",
  tab: "reps",
};

/* ---------- زرار رجوع أندرويد (history) ----------
   كل ضغطة تنقّل بتتسجل: تاب، جامعة، دفعة/مندوب، جروب متدربين،
   جروب تيم، شخص، إضافة متقدم، إعدادات، قائمة جانبية. الرجوع
   بيقفل أحدث طبقة الأول وبعدين يرجع للتاب اللي قبله، ومبيخرجش
   من السايت غير من أول حالة (depth 0). البحث والفلاتر inline
   مش تنقّل فمش بتتسجل. الاستعادة (popstate) عمرها ما بتعمل
   push، فمفيش لوب ولا فخ يمنع الخروج للأبد. */
let navCur = null, navRestoring = false, navInitDone = false, pendingNav = null;
const navKey = (n) => JSON.stringify(n);
function navPush(n) {
  if (navRestoring) return;
  const { depth: _drop, ...rest } = n;
  n = rest;
  const next = { ...n, depth: ((navCur && navCur.depth) || 0) + 1 };
  if (navCur) {
    const { depth, ...curRest } = navCur;
    if (navKey(curRest) === navKey(n)) return; /* نفس الحالة: مفيش تكرار */
  }
  navCur = next;
  try { history.pushState(next, ""); } catch (e) {}
}
function navReplace(n) {
  navCur = { ...n, depth: (navCur && navCur.depth) || 0 };
  try { history.replaceState(navCur, ""); } catch (e) {}
}
const navHome = (tab) => ({ ed: "dash", view: "app", tab, layer: null });
function navBackOr(direct, layers) {
  if (!navRestoring && navCur && navCur.depth > 0 &&
      layers.includes(navCur.layer || navCur.view)) { history.back(); return; }
  direct();
}
function openSidebarDom() {
  $("sidebar").hidden = false;
  $("sidebarOverlay").hidden = false;
  document.body.classList.add("sidebar-open");
  $("menuBtn").setAttribute("aria-expanded", "true");
}
function closeSidebarDom() {
  if ($("sidebar").hidden) return;
  $("sidebar").hidden = true;
  $("sidebarOverlay").hidden = true;
  document.body.classList.remove("sidebar-open");
  $("menuBtn").setAttribute("aria-expanded", "false");
}
function resetRepsHome() {
  state.currentUni = null; state.currentUniId = null; state.currentYear = null;
  $("uniDetail").hidden = true; $("repDetail").hidden = true;
  $("repsHome").hidden = false;
}
function resetTraineeHome() {
  state.currentTraineeGroup = null;
  $("traineeDetail").hidden = true;
  $("traineesIntro").hidden = false;
  $("traineeGrid").hidden = false;
}
function resetTeamHome() {
  state.currentTeamGroup = null; state.currentTeamRow = null;
  $("teamGroupDetail").hidden = true;
  $("teamPersonDetail").hidden = true;
  $("teamHome").hidden = false;
  renderTeamGroups();
}
function applyNav(n) {
  navRestoring = true;
  try {
    if (n.sidebar) openSidebarDom(); else closeSidebarDom();
    if (n.view === "setup") { openSetup(false); pendingNav = null; return; }
    const owner = state.me && state.me.role === "Owner";
    if (!owner) { pendingNav = null; return; } /* بره الدخول: ما نرجّعش بيانات */
    if (n.view !== "app") { show("appView"); }
    else show("appView");
    setTab(["reps", "trainees", "coordinators", "cadres", "team"].includes(n.tab)
      ? n.tab : "reps", { nav: "none" });
    pendingNav = null;
    if (!n.layer) { resetRepsHome(); resetTraineeHome(); resetTeamHome(); return; }
    if (n.layer === "uni" || n.layer === "rep") {
      const uni = findUni(n.uni);
      if (!uni || (n.layer === "rep" && !state.dataLoaded)) {
        resetRepsHome(); pendingNav = n; return;
      }
      state.currentUni = uni.name; state.currentUniId = uni.id || null;
      if (n.layer === "uni") { state.currentYear = null; renderUniDetail(uni); }
      else { state.currentYear = n.year; renderRepDetail(uni, n.year, false); }
      return;
    }
    if (n.layer === "trainee") { openTraineeGroup(n.group); return; }
    if (n.layer === "teamGroup") {
      state.currentTeamGroup = n.group; state.currentTeamRow = null;
      if (!state.teamLoaded) { resetTeamHome(); state.currentTeamGroup = n.group; pendingNav = n; loadTeam(); return; }
      renderTeamGroup(n.group); return;
    }
    if (n.layer === "teamPerson") {
      const person = state.team.find((x) => x.row === n.row);
      if (!person) { resetTeamHome(); pendingNav = n; if (!state.teamLoaded) loadTeam(); return; }
      openTeamPerson(n.row); return;
    }
    if (n.layer === "teamAdd") {
      if (state.currentTeamRow !== null || $("teamPersonDetail").hidden) $("addTeamBtn").click();
      return;
    }
  } finally { navRestoring = false; }
}
function tryPendingNav() {
  if (pendingNav && navCur && navKey(navCur) === navKey(pendingNav)) {
    const n = pendingNav; pendingNav = null; applyNav(n);
  }
}
window.addEventListener("popstate", (e) => {
  const n = e.state;
  if (!n || n.ed !== "dash") { closeSidebarDom(); return; }
  navCur = n;
  applyNav(n);
  window.scrollTo({ top: 0 });
});
try {
  const saved = localStorage.getItem(TAB_KEY);
  navReplace({ ed: "dash", view: "login",
    tab: ["reps", "trainees", "coordinators", "cadres", "team"].includes(saved) ? saved : "reps",
    layer: null });
} catch (e) {}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/* ---------- الجلسة المشتركة ---------- */
function readOwnSession() {
  try {
    const o = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (o && o.token && o.backend === backendUrl()) return o.token;
  } catch (e) {}
  return null;
}
function saveSession(token) {
  const prev = state.sessionToken;
  state.sessionToken = token || null;
  state.ownSession = !!token;
  /* الكتابة عند التغيير بس عشان ما نفجّرش حدث storage في تابات
     تانية من غير داعي. الجلسة بتتكتب في مفتاح الداش بورد الخاص
     المرتبط برابط الـBackend، ومش في المفتاح المشترك، عشان موقع
     شقيق على Backend قديم ما يرفضهاش ويمسحها ويخرّجنا. */
  const cur = readOwnSession();
  if (token && cur !== token) {
    localStorage.setItem(SESSION_KEY,
      JSON.stringify({ token, backend: backendUrl() }));
  } else if (!token && localStorage.getItem(SESSION_KEY) !== null) {
    localStorage.removeItem(SESSION_KEY);
  }
  /* لو المفتاح المشترك شايل نفس جلستنا القديمة (قبل العزل) نمسحه
     مع الخروج بس، وأي جلسة تانية فيه بتاعة المواقع الشقيقة ما
     تتلمسش. */
  if (!token && prev && localStorage.getItem(SHARED_SESSION_KEY) === prev) {
    localStorage.removeItem(SHARED_SESSION_KEY);
  }
}
function saveIdTokenFallback(token) {
  const cur = localStorage.getItem(IDTOKEN_KEY);
  if (token && cur !== token) localStorage.setItem(IDTOKEN_KEY, token);
  else if (!token && cur !== null) localStorage.removeItem(IDTOKEN_KEY);
}
function clearStoredAuth() {
  saveSession(null);
  saveIdTokenFallback(null);
  state.idToken = null;
}
function idTokenAlive(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.exp && payload.exp * 1000 > Date.now() + 30000;
  } catch (e) { return false; }
}
/* كاش الهوية بس عشان الدخول الفوري من غير وميض شاشة دخول.
   بيانات المناديب وأرقامهم مش بتتخزن في المتصفح. */
function saveCache() {
  try {
    const prev = readCache() || {};
    localStorage.setItem(CACHE_KEY, JSON.stringify(
      { me: state.me, summary: prev.summary || null }));
  } catch (e) {}
}
/* ملخص أرقام وبلوكات بس عشان أول فتح يظهر فوراً من غير وميض
   فراغ أو «—». أسماء وأرقام تواصل المناديب والمتقدمين مش
   بتتخزن في المتصفح أبداً. */
function saveSummary() {
  try {
    const prev = readCache() || {};
    const summary = prev.summary || {};
    if (state.dataLoaded) {
      summary.universities = state.universities.map((u) => ({
        id: u.id || "", name: u.name, department: u.department || "",
        knownReps: u.knownReps, knownSizes: u.knownSizes,
        totalCohorts: u.totalCohorts,
        priority: u.priority || "", type: u.type || "",
        responsible: u.responsible || "",
        cohorts: (u.cohorts || []).map((c) => ({ year: c.year, size: c.size || "",
          exists: c.exists !== false, known: !!c.name, role: c.role || "",
          statusKey: c.statusKey || "", hasPhone: !!c.phone })),
      }));
      summary.repsSource = state.repsSource;
      summary.links = state.links;
    }
    if (state.teamLoaded) {
      const groups = {};
      state.team.forEach((person) => {
        const g = (person.group || "?").toUpperCase();
        groups[g] = groups[g] || { count: 0, top10: 0 };
        groups[g].count += 1;
        if (person.top10 === "نعم") groups[g].top10 += 1;
      });
      summary.team = { total: state.team.length, groups };
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify({ me: state.me, summary }));
  } catch (e) {}
}
function applyCachedSummary() {
  const cache = readCache();
  const summary = cache && cache.summary;
  if (!summary) return;
  if (!state.dataLoaded && Array.isArray(summary.universities) &&
      summary.universities.length) {
    state.universities = summary.universities;
    state.repsSource = summary.repsSource || "";
    if (summary.links) state.links = summary.links;
    state.cachedSummary = true;
  }
  if (!state.teamLoaded && summary.team) state.teamSummary = summary.team;
}
function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); }
  catch (e) { return null; }
}
function clearCache() { localStorage.removeItem(CACHE_KEY); }

/* ---------- رابط الـBackend ---------- */
function backendUrl() {
  return readBackendOverride() || configBackendUrl();
}
function backendSourceText() {
  const override = readBackendOverride();
  return override
    ? "الرابط الحالي الفعلي ده تعديل يدوي أكدته بنفسك، وبيغلب على config.js لحد ما رابط config.js يتغيّر. رابط config.js المرجعي: " + configBackendUrl()
    : "الرابط الحالي الفعلي جاي من config.js وهو المرجع. أي رابط قديم كان محفوظاً في المتصفح اتمسح تلقائياً.";
}
function refreshBackendSetup() {
  $("backendUrlInput").value = backendUrl();
  $("backendSourceStatus").textContent = backendSourceText();
  $("resetBackendBtn").hidden = !readBackendOverride();
}
function show(view) {
  ["setupView", "loginView", "deniedView", "appView"].forEach((v) => { $(v).hidden = v !== view; });
  $("mainTabs").hidden = view !== "appView";
}
function openSetup(push = true) {
  refreshBackendSetup();
  $("setupError").hidden = true;
  show("setupView");
  const n = { ed: "dash", view: "setup", tab: state.tab, layer: null };
  if (push) navPush(n); else if (!navRestoring) navReplace(n);
}
$("settingsBtn").addEventListener("click", () => openSetup(true));
$("setupBackBtn").addEventListener("click", () => {
  navBackOr(() => show(state.me && state.me.role === "Owner" ? "appView" : "loginView"),
    ["setup"]);
});
$("resetBackendBtn").addEventListener("click", () => {
  try {
    localStorage.removeItem(BACKEND_OVERRIDE_KEY);
    localStorage.removeItem(BACKEND_KEY);
  } catch (e) {}
  refreshBackendSetup();
  $("setupError").hidden = true;
});
$("saveBackendBtn").addEventListener("click", () => {
  const url = $("backendUrlInput").value.trim();
  if (!BACKEND_URL_RE.test(url)) {
    $("setupError").textContent = "الرابط مش شكله رابط Web App. لازم ينتهي بـ /exec ويبدأ بـ https://script.google.com/macros/s/";
    $("setupError").hidden = false;
    return;
  }
  try { localStorage.removeItem(BACKEND_KEY); } catch (e) {}
  if (url === configBackendUrl()) {
    try { localStorage.removeItem(BACKEND_OVERRIDE_KEY); } catch (e) {}
  } else {
    const ok = window.confirm(
      "الرابط ده مختلف عن رابط config.js المرجعي.\n\n" +
      "لو أكدت، هيبقى تعديلاً يدوياً صريحاً بيغلب على config.js، " +
      "وهيتلغي تلقائياً أول ما رابط config.js يتغيّر.\n\n" +
      "متأكد إنك عايز تستخدم الرابط اليدوي ده؟");
    if (!ok) { refreshBackendSetup(); return; }
    try {
      localStorage.setItem(BACKEND_OVERRIDE_KEY, JSON.stringify({
        url, base: configBackendUrl(), manual: true, savedAt: new Date().toISOString(),
      }));
    } catch (e) {}
  }
  refreshBackendSetup();
  if ((state.sessionToken || state.idToken) && state.me) {
    show("appView"); navReplace(navHome(state.tab)); loadReps(true); }
  else restoreOrLogin();
});

/* ---------- الاتصال بالـBackend ---------- */
async function apiRaw(action, payload = {}, opts = {}) {
  const url = backendUrl();
  if (!url) throw new Error("رابط الخادم مش موجود في config.js. افتح ⚙️ وراجع إعدادات الربط.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 25000);
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      signal: controller.signal,
      body: JSON.stringify({
        action, idToken: state.idToken, sessionToken: state.sessionToken, ...payload,
      }),
    });
  } catch (e) {
    clearTimeout(timer);
    const err = new Error(e && e.name === "AbortError"
      ? "الخادم ما ردش في الوقت المحدد، فوقفنا الانتظار بدل ما الصفحة تعلّق."
      : "مش قادر أوصل للخادم. اتأكد من الرابط ومن النت.");
    err.code = e && e.name === "AbortError" ? "timeout" : "network";
    throw err;
  }
  let data;
  try { data = await res.json(); }
  catch (e) {
    const err = new Error("رد الخادم مش مفهوم. اتأكد إن النشر خدمة ويب ومتاح للجميع.");
    err.code = "bad_response";
    throw err;
  } finally { clearTimeout(timer); }
  if (!data.ok) {
    const err = new Error(data.message || "حصل خطأ.");
    err.code = data.error;
    throw err;
  }
  return data;
}
const OLD_BACKEND_MSG =
  "الخادم اللي شغال دلوقتي لسه على نسخة قديمة أو ما بيردش على إجراءات الداش بورد. " +
  "الحل: الصق ملف Code.gs الجديد في Apps Script، شغّل setup مرة واحدة، " +
  "وبعدين Deploy ← Manage deployments ← New version، وارجع دوس «إعادة المحاولة».";
const isBackendStale = (e) =>
  ["unknown_action", "timeout", "network", "bad_response"].includes(e && e.code);
/* رسالة خطأ بيانات دقيقة بالسبب وخطوة الحل، بدل «البيانات ما
   وصلتش» العامة اللي كانت بتخفي سبب الخادم الحقيقي. */
function dataErrorMessage(e, what) {
  const code = e && e.code ? String(e.code) : "";
  if (code === "sheet_access" || code === "sheet_tab_missing") {
    return "مش قادر أوصل لشيت " + what + " من حساب الـBackend. " +
      "الحل: افتح الشيت وشاركه بصلاحية Editor مع الحساب اللي مشغّل " +
      "الـApps Script (الحساب اللي عمل النشر)، واتأكد إن التبويب " +
      "المطلوب موجود بنفس اسمه، وبعدين دوس «إعادة المحاولة». " +
      "(" + (e.message || code) + ")";
  }
  if (code === "server_error") {
    return "الخادم رجّع خطأ داخلي وهو بيقرأ " + what + ". " +
      "السبب المرجح صلاحية وصول الشيت لحساب الـBackend أو بنية " +
      "الشيت. شارك الشيت Editor مع حساب النشر ودوس «إعادة المحاولة»، " +
      "ولو فضل الخطأ يبقى الـBackend محتاج تحديث Code.gs. (" +
      (e.message || code) + ")";
  }
  if (code === "unknown_action") return OLD_BACKEND_MSG + " (" + e.message + ")";
  if (code === "timeout" || code === "network" || code === "bad_response") {
    return (e.message || "مش قادر أوصل للخادم.") +
      " اتأكد من النت ودوس «إعادة المحاولة».";
  }
  return (e && e.message ? e.message : "حصل خطأ غير معروف.") +
    (code ? " (" + code + ")" : "");
}
let retryAction = null;
function showError(msg, retryFn) {
  $("appErrorText").textContent = msg || "";
  $("appError").hidden = !msg;
  retryAction = msg && retryFn ? retryFn : null;
  $("appRetryBtn").hidden = !retryAction;
  if (msg) {
    $("appOk").hidden = true;
    $("appError").scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}
$("appRetryBtn").addEventListener("click", () => {
  if (retryAction) retryAction();
});
let okTimer = null;
function showOk(msg) {
  clearTimeout(okTimer);
  $("appOk").textContent = msg;
  $("appOk").hidden = !msg;
  if (msg) {
    $("appError").hidden = true;
    okTimer = setTimeout(() => { $("appOk").hidden = true; }, 6000);
  }
}

/* ---------- تسجيل الدخول: المالك بس ---------- */
function showLogin() {
  show("loginView");
  initGoogleButton();
}
let gisReady = false, gisRendered = false, gisTries = 0;
function showGoogleFallback(msg) {
  $("googleFallbackBtn").hidden = false;
  if (msg) { $("loginError").textContent = msg; $("loginError").hidden = false; }
}
function initGoogleButton() {
  /* التهيئة والرسم مرة واحدة بس في حاوية ثابتة، زي المواقع
     الشقيقة. إعادة الرسم عند كل showLogin كانت بتمسح iframe
     الزرار وترسمه من جديد، فالضغطة ما توصلش أبداً. */
  if (gisRendered) return;
  if (!window.google || !google.accounts || !google.accounts.id) {
    if (++gisTries > 20) {
      showGoogleFallback(
        "زر تسجيل دخول Google ما حمّلش. حدّث الصفحة، ولو فضل كده اتأكد إن النت شغال ومفيش مانع إعلانات بيحجب Google، أو دوس الزرار الاحتياطي تحت.");
      return;
    }
    setTimeout(initGoogleButton, 300);
    return;
  }
  gisTries = 0;
  if (!gisReady) {
    google.accounts.id.initialize({
      client_id: CFG.googleClientId,
      callback: onCredential,
      auto_select: false,
    });
    gisReady = true;
  }
  google.accounts.id.renderButton($("googleBtn"), {
    theme: "filled_blue", size: "large", text: "signin_with", locale: "ar",
    width: Math.min(300, Math.max(240, window.innerWidth - 72)),
  });
  gisRendered = true;
  /* لو iframe الزرار ما ظهرش في ثواني، الزرار الاحتياطي يظهر
     بدل ما تفضل الشاشة من غير طريقة دخول. */
  setTimeout(() => {
    if (!$("googleBtn").querySelector("iframe, [role=button]"))
      showGoogleFallback();
  }, 4000);
}
$("googleFallbackBtn").addEventListener("click", () => {
  $("loginError").hidden = true;
  if (!window.google || !google.accounts || !google.accounts.id) {
    showGoogleFallback("مكتبة Google لسه ما حمّلتش. اتأكد من النت وحدّث الصفحة.");
    return;
  }
  if (!gisReady) {
    google.accounts.id.initialize({
      client_id: CFG.googleClientId, callback: onCredential, auto_select: false,
    });
    gisReady = true;
  }
  google.accounts.id.prompt((n) => {
    if (n.isNotDisplayed() || n.isSkippedMoment()) {
      const reason = n.getNotDisplayedReason ? n.getNotDisplayedReason()
        : (n.getSkippedReason ? n.getSkippedReason() : "");
      showGoogleFallback(
        reason === "suppressed_by_user"
          ? "Google حجب نافذة الدخول لأنها اتقفلت كذا مرة قبل كده. حدّث الصفحة ودوس زرار Google الرسمي، أو اسمح بالنوافذ المنبثقة للموقع ده."
          : reason === "opt_out_or_no_session"
            ? "مفيش حساب Google مسجل دخول في المتصفح ده. سجّل دخولك في Google الأول وبعدين ارجع دوس الزرار."
            : "نافذة دخول Google ما ظهرتش. اسمح بالنوافذ المنبثقة للموقع ده وجرّب تاني، أو حدّث الصفحة.");
    }
  });
});
function handleMe(data, opts = {}) {
  state.me = data.user;
  $("loginStatus").hidden = true;
  saveCache();
  if (state.me.role !== "Owner") {
    $("deniedText").textContent =
      `حسابك (${state.me.email}) دوره ${state.me.role}` +
      (state.me.group ? ` في Group ${state.me.group}` : "") +
      "، والداش بورد دي للمالك بس، فمش هتظهرلك أي بيانات منها.";
    $("logoutBtn").hidden = false;
    $("userBadge").textContent = `${state.me.name} — ${state.me.role}`;
    $("userBadge").hidden = false;
    show("deniedView");
    return;
  }
  enterApp(opts);
}

async function onCredential(response) {
  state.idToken = response.credential;
  $("loginError").hidden = true;
  $("loginStatus").textContent = "جاري التحقق من حسابك ودورك…";
  $("loginStatus").hidden = false;
  try {
    try {
      const data = await api("login", {}, { timeoutMs: 15000 });
      saveSession(data.sessionToken);
      saveIdTokenFallback(null);
      state.idToken = null;
      handleMe(data);
      return;
    } catch (e) {
      if (e.code !== "unknown_action") throw e;
      saveIdTokenFallback(state.idToken);
    }
    handleMe(await api("me", {}, { timeoutMs: 15000 }));
  } catch (e) {
    $("loginStatus").hidden = true;
    clearStoredAuth();
    clearCache();
    showLogin();
    $("loginError").textContent = loginErrorMessage(e);
    $("loginError").hidden = false;
  }
}

const ACCOUNT_PROBLEM = "يوجد مشكلة في حسابك، برجاء الرجوع إلى المالك.";
function loginErrorMessage(e) {
  if (e.code === "unauthorized")
    return "الجلسة المحفوظة ما اتعرفتش عند الخادم الحالي، فمسحناها. دوس زرار تسجيل دخول Google تحت عشان تعمل جلسة جديدة.";
  if (e.code === "not_registered")
    return "إيميلك مش مسجل في سجل الخادم الحالي. لو ده نشر Backend جديد، شغّل setup مرة واحدة في Apps Script بتاع Eduneers Registry عشان حسابك يتسجل Owner، وبعدين سجّل دخول من جديد.";
  if (e.code === "disabled")
    return "حسابك موقوف في سجل الخادم الحالي. راجع تاب Users في Eduneers Registry وخلي حالتك active ودورك Owner.";
  if (e.code === "server_error")
    return "الخادم رجّع خطأ داخلي. اتأكد إن Apps Script مربوط بشيت Eduneers Registry نفسه وإن setup اتشغلت مرة، وبعدين جرّب تسجيل الدخول تاني.";
  if (e.code === "timeout" || e.code === "network")
    return "مش قادر أوصل للخادم دلوقتي. اتأكد من النت ودوس زرار تسجيل دخول Google للمحاولة من جديد.";
  return e.message;
}
function forceOut(message) {
  closeSidebarDom();
  navReplace({ ed: "dash", view: "login", tab: state.tab, layer: null });
  clearStoredAuth();
  clearCache();
  state.me = null;
  state.universities = [];
  state.dataLoaded = false;
  state.team = [];
  state.teamLoaded = false;
  state.cachedSummary = false;
  state.teamSummary = null;
  renderKpis();
  $("logoutBtn").hidden = true;
  $("userBadge").hidden = true;
  $("userBadge").textContent = "";
  showLogin();
  $("loginStatus").hidden = true;
  $("loginError").textContent = message || ACCOUNT_PROBLEM;
  $("loginError").hidden = false;
}
const isAccountGone = (e) =>
  ["unauthorized", "not_registered", "disabled"].includes(e.code);

async function restoreOrLogin() {
  /* الجلسة الخاصة الأول، وبعدها المشتركة كمحاولة دخول مشترك.
     المشتركة ما بتتمسحش من هنا أبداً: دي بتاعة المواقع الشقيقة. */
  const own = readOwnSession();
  const session = own || localStorage.getItem(SHARED_SESSION_KEY);
  state.ownSession = !!own;
  const fallback = localStorage.getItem(IDTOKEN_KEY) ||
    localStorage.getItem(SHARED_IDTOKEN_KEY);
  if (!session && !(fallback && idTokenAlive(fallback))) {
    clearStoredAuth();
    clearCache();
    showLogin();
    return;
  }
  if (session) state.sessionToken = session; /* من غير إعادة كتابة: ما نفجّرش storage في التابات التانية */
  else state.idToken = fallback;

  const cache = readCache();
  const instant = !!(cache && cache.me && cache.me.role === "Owner");
  if (instant) {
    handleMe({ user: cache.me }, { skipLoad: true });
  } else {
    show("loginView");
    initGoogleButton();
    $("loginError").hidden = true;
    $("loginStatus").hidden = true;
  }

  try {
    if (!session) {
      try {
        const data = await api("login", {}, { silent: true });
        saveSession(data.sessionToken);
        saveIdTokenFallback(null);
        state.idToken = null;
        handleMe(data);
        return;
      } catch (e) {
        if (e.code !== "unknown_action") throw e;
      }
    }
    handleMe(await api("me", {}, { timeoutMs: 15000 }));
  } catch (e) {
    if (e.code === "unauthorized" && session && fallback && idTokenAlive(fallback)) {
      /* جلسة من ريجستري/نشر قديم اترفضت: نمسحها ونجرب تبادل
         Google token الحي لجلسة جديدة على الخادم الحالي. */
      saveSession(null);
      state.idToken = fallback;
      try {
        const data = await api("login", {}, { silent: true, timeoutMs: 15000 });
        saveSession(data.sessionToken);
        saveIdTokenFallback(null);
        state.idToken = null;
        handleMe(data);
        return;
      } catch (e2) {
        forceOut(loginErrorMessage(e2));
        return;
      }
    }
    if (isAccountGone(e)) { forceOut(loginErrorMessage(e)); return; }
    if (instant) {
      /* تأكد خلفي فشل لسبب عابر أو خادم قديم: ما نزعجش مينا
         ولا نطرده. البيانات هتحاول توصل في الخلفية، ولو الخادم
         قديم فعلاً رسالة التحميل هي اللي هتوضح الحل. */
      loadReps();
    } else {
      $("loginStatus").hidden = true;
      showLogin();
      $("loginError").textContent = loginErrorMessage(e);
      $("loginError").hidden = false;
    }
  }
}

async function logout() {
  closeSidebarDom();
  navReplace({ ed: "dash", view: "login", tab: state.tab, layer: null });
  if (state.sessionToken) api("logout").catch(() => {}); /* صامت، والمسح المحلي فوري */
  clearStoredAuth();
  clearCache();
  state.me = null;
  state.universities = [];
  state.dataLoaded = false;
  state.team = [];
  state.teamLoaded = false;
  state.cachedSummary = false;
  state.teamSummary = null;
  renderKpis();
  $("logoutBtn").hidden = true;
  $("userBadge").hidden = true;
  $("userBadge").textContent = "";
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  showLogin();
}
$("logoutBtn").addEventListener("click", logout);
$("deniedLogoutBtn").addEventListener("click", logout);

function enterApp(opts = {}) {
  $("userBadge").textContent = `${state.me.name} — المالك`;
  $("userBadge").hidden = false;
  $("logoutBtn").hidden = false;
  show("appView");
  const savedTab = localStorage.getItem(TAB_KEY);
  setTab(["reps", "trainees", "coordinators", "cadres", "team"].includes(savedTab) ? savedTab : "reps",
    { nav: "init" });
  applyCachedSummary();
  renderGroupBlocks();
  renderKpis();
  renderUniversities();
  if (!opts.skipLoad) loadReps();
}

/* ---------- التابات ---------- */
const TAB_IDS = { reps: "tabReps", trainees: "tabTrainees",
  coordinators: "tabCoordinators", cadres: "tabCadres", team: "tabTeam" };
function setTab(which, opts = {}) {
  const prevTab = state.tab;
  state.tab = which;
  try { localStorage.setItem(TAB_KEY, which); } catch (e) {}
  Object.entries(TAB_IDS).forEach(([key, id]) => {
    $(id).classList.toggle("active", key === which);
    $(id).setAttribute("aria-selected", key === which ? "true" : "false");
  });
  $("repsPane").hidden = which !== "reps";
  $("traineesPane").hidden = which !== "trainees";
  $("coordinatorsPane").hidden = which !== "coordinators";
  $("cadresPane").hidden = which !== "cadres";
  $("teamPane").hidden = which !== "team";
  if (which === "team" && !state.teamLoaded) loadTeam();
  if (opts.nav === "init") {
    /* أول دخول/ريفريش: replace على أول حالة، والتاب المحفوظ يرجع */
    if (!navInitDone) { navInitDone = true; navReplace(navHome(which)); }
  } else if (opts.nav !== "none" && !navRestoring) {
    if (which === prevTab && navCur && !navCur.layer && navCur.view === "app") return;
    resetRepsHome(); resetTraineeHome(); resetTeamHome();
    navPush(navHome(which));
    window.scrollTo({ top: 0 });
  }
}
$("tabReps").addEventListener("click", () => setTab("reps"));
$("tabTrainees").addEventListener("click", () => setTab("trainees"));
$("tabCoordinators").addEventListener("click", () => setTab("coordinators"));
$("tabCadres").addEventListener("click", () => setTab("cadres"));
$("tabTeam").addEventListener("click", () => setTab("team"));
$("mainTabs").addEventListener("keydown", (e) => {
  const order = ["reps", "trainees", "coordinators", "cadres", "team"];
  const i = order.indexOf(state.tab);
  let next = null;
  if (e.key === "ArrowLeft") next = order[(i + 1) % order.length];
  else if (e.key === "ArrowRight") next = order[(i - 1 + order.length) % order.length];
  else if (e.key === "Home") next = order[0];
  else if (e.key === "End") next = order[order.length - 1];
  if (next) { e.preventDefault(); setTab(next); $(TAB_IDS[next]).focus(); }
});

/* ---------- المناديب ---------- */
async function loadReps(manual = false) {
  if (manual) showError("");
  try {
    const data = await api("dashReps", {}, { show: manual });
    state.repsError = "";
    applyDashData(data);
  } catch (e) {
    if (isAccountGone(e)) { forceOut(loginErrorMessage(e)); return; }
    if (e.code === "forbidden") {
      $("deniedText").textContent = e.message;
      show("deniedView");
      return;
    }
    /* فشل خلفي وفيه بيانات ظاهرة: تفضل زي ما هي بهدوء. */
    if (!manual && (state.dataLoaded || state.cachedSummary) &&
        e.code !== "unknown_action") return;
    /* مفيش بيانات ظاهرة: السبب الحقيقي يظهر فوراً حتى لو التحميل
       كان تلقائياً، لأنه محتاج خطوة من مينا. */
    state.repsError = dataErrorMessage(e, "المناديب");
    showError(state.repsError, () => loadReps(true));
    renderKpis("error");
    renderUniversities();
  }
}
$("refreshRepsBtn").addEventListener("click", () => loadReps(true));
$("refreshTraineesBtn").addEventListener("click", () => loadReps(true));
$("refreshCoordBtn").addEventListener("click", () => loadReps(true));
$("refreshCadreBtn").addEventListener("click", () => loadReps(true));

function applyDashData(data) {
  if (Array.isArray(data.universities)) {
    state.universities = data.universities;
    state.repsSource = data.source || "";
    state.dataLoaded = true;
  }
  if (data.links) state.links = data.links;
  if (state.dataLoaded) state.cachedSummary = false;
  saveSummary();
  renderKpis();
  renderUniversities();
  renderGroupBlocks();
  syncLinkInputs();
  if (state.currentUni || state.currentUniId) {
    const uni = findUni(state.currentUniId || state.currentUni);
    if (uni && state.currentYear) renderRepDetail(uni, state.currentYear, false);
    else if (uni) renderUniDetail(uni);
  }
  tryPendingNav();
}
function findUni(key) {
  return state.universities.find((u) => u.id && u.id === key) ||
    state.universities.find((u) => u.name === key) || null;
}
function uniTotal(u) {
  return u.totalCohorts != null ? Number(u.totalCohorts) || 0 : 4;
}
const UNI_EXTRA_LABELS = [
  ["cadres2", "كوادر مطلوبة — دفعة تانية"], ["cadres3", "كوادر مطلوبة — دفعة تالتة"],
  ["coordinators4", "منسقين من دفعة رابعة"], ["families", "الأسر المؤثرة"],
  ["event", "الايفنت المطلوب"], ["eventDate", "الموعد المقترح"],
  ["accreditation", "اعتماد التدريب كتدريب صيفي"], ["notes", "ملاحظات"],
  ["target2", "تارجت دبلومة 2027 — دفعة تانية"],
  ["target3", "تارجت دبلومة 2027 — دفعة تالتة"],
  ["target4", "تارجت دبلومة 2027 — دفعة رابعة"],
  ["targetTotal", "تارجت دبلومة 2027 — الإجمالي"],
  ["bookings", "أعداد الحجز حتى الآن"],
  ["roundsTotal", "الإجمالي في راوند 7 وراوند 8"],
];
function isOriginalSource() { return state.repsSource === "original2027"; }
function syncUniFormMode() {
  const orig = isOriginalSource();
  ["newUniPriority", "newUniType", "newUniResponsible",
   "editUniPriority", "editUniType", "editUniResponsible"].forEach((id) => {
    const el = $(id);
    if (el && el.closest("label")) el.closest("label").hidden = orig;
  });
  if ($("newUniDepartmentField")) $("newUniDepartmentField").hidden = !orig;
  if ($("editUniDepartmentField")) $("editUniDepartmentField").hidden = !orig;
}


/* ---------- فلاتر المناديب ---------- */
/* تصنيف نوع الجامعة من الاسم، لأن الشيت المرجعي مفيهوش عمود نوع.
   لو البيانات فيها نوع صريح من Backend قديم بيُستخدم الأول.
   القوائم دي هي مكان التعديل الوحيد لو ظهرت جامعة جديدة. */
const UNI_TYPE_LABELS = { gov: "حكومية", private: "خاصة", ahlia: "أهلية", institute: "معهد" };
const AHLIA_NAMES = ["الأهلية", "الملك سلمان", "الجلالة", "العلمين الدولية",
  "المنصورة الجديدة", "شرق بورسعيد", "الإسماعيلية الجديدة"];
const PRIVATE_NAMES = ["6 أكتوبر", "٦ أكتوبر", "أكتوبر للعلوم الحديثة",
  "مصر للعلوم والتكنولوجيا", "الألمانية", "البريطانية", "الأمريكية",
  "المستقبل", "بدر", "حورس", "الدلتا للعلوم", "فاروس", "النهضة", "سيناء",
  "النيل", "زويل", "هليوبوليس", "الجيزة الجديدة", "الأهرام الكندية",
  "مصر الدولية", "الحديثة للتكنولوجيا", "العربية المفتوحة", "الفرنسية",
  "الروسية", "الصينية", "الكندية", "السلام", "اللوتس", "الريادة",
  "هيرتفوردشاير", "كوفنتري", "المعرفة", "الحياة", "سفنكس", "ميريت",
  "دراية", "الصالحية الجديدة", "المصرية للتعلم الإلكتروني", "وادي النيل",
  "الجامعة البريطانية", "الجامعة الألمانية", "جامعة مصر", "نيو جيزة",
  "New Giza", "MUST", "GUC", "BUE", "AUC", "FUE", "MSA", "MIU", "MTI"];
function uniTypeKey(u) {
  const explicit = String(u.uniType || (!isOriginalSource() ? u.type : "") || "").trim();
  if (explicit) {
    if (/معهد|معاهد/.test(explicit)) return "institute";
    if (/أهلي/.test(explicit)) return "ahlia";
    if (/خاص/.test(explicit)) return "private";
    if (/حكوم/.test(explicit)) return "gov";
  }
  const name = String(u.name || "");
  if (/معهد|أكاديمية|اكاديمية|أكاديمي|العمالية/.test(name)) return "institute";
  if (AHLIA_NAMES.some((n) => name.includes(n))) return "ahlia";
  if (PRIVATE_NAMES.some((n) => name.includes(n))) return "private";
  return "gov";
}
function existingCohorts(u) {
  return (u.cohorts || []).filter((c) => c.exists !== false);
}
function cohortKnown(c) { return !!(c.name || c.known); }
function cohortHasPhone(c) { return !!(c.phone || c.hasPhone); }
function uniCompletionKey(u) {
  const total = uniTotal(u), n = Number(u.knownReps) || 0;
  if (total > 0 && n >= total) return "complete";
  return n >= 1 ? "partial" : "none";
}
function uniRecordedSizes(u) {
  return existingCohorts(u).reduce((sum, c) => sum + cohortSizeNumber(c.size), 0);
}
const repsFilters = { type: "", year: "", completion: "", role: "", status: "",
  phone: "", size: "", department: "", priority: "", sort: "" };
function uniMatchesSearch(u, q) {
  if (!q) return true;
  const hay = normalizeSearchText([u.name, u.department, UNI_TYPE_LABELS[uniTypeKey(u)],
    ...UNI_EXTRA_LABELS.map(([key]) => (u.extra || {})[key] || ""),
    ...(u.cohorts || []).flatMap((c) => [c.name, c.phone, c.year, c.role, c.size, c.status, c.notes])
  ].join(" "));
  return hay.includes(q);
}
function uniMatchesFilters(u) {
  const f = repsFilters, cohorts = existingCohorts(u);
  if (f.type && uniTypeKey(u) !== f.type) return false;
  if (f.completion && uniCompletionKey(u) !== f.completion) return false;
  if (f.department && (u.department || "") !== f.department) return false;
  if (f.priority && (u.priority || "") !== f.priority) return false;
  if (f.year) {
    const [mode, year] = f.year.split(":");
    if (mode === "known" &&
        !cohorts.some((c) => c.year === year && cohortKnown(c))) return false;
    if (mode === "missing" && year &&
        !cohorts.some((c) => c.year === year && !cohortKnown(c))) return false;
    if (mode === "missing" && !year &&
        !cohorts.some((c) => !cohortKnown(c))) return false;
  }
  if (f.role && !cohorts.some((c) => (c.role || "").includes(f.role))) return false;
  if (f.status && !cohorts.some((c) => (c.statusKey || "") === f.status)) return false;
  if (f.phone === "has" && !cohorts.some(cohortHasPhone)) return false;
  if (f.phone === "none" && cohorts.some(cohortHasPhone)) return false;
  if (f.size === "known" && !cohorts.some((c) => cohortSizeNumber(c.size) > 0)) return false;
  if (f.size === "unknown" && !cohorts.some((c) => !(cohortSizeNumber(c.size) > 0))) return false;
  const q = normalizeSearchText(($("globalSearch") || {}).value || "");
  return uniMatchesSearch(u, q);
}
function sortedUniversities(list) {
  const arr = list.slice(), ratio = (u) =>
    uniTotal(u) ? (Number(u.knownReps) || 0) / uniTotal(u) : 0;
  if (repsFilters.sort === "name")
    arr.sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
  else if (repsFilters.sort === "completeDesc") arr.sort((a, b) => ratio(b) - ratio(a));
  else if (repsFilters.sort === "completeAsc") arr.sort((a, b) => ratio(a) - ratio(b));
  else if (repsFilters.sort === "sizesDesc")
    arr.sort((a, b) => uniRecordedSizes(b) - uniRecordedSizes(a));
  return arr;
}
function syncFilterOptions() {
  const deps = [...new Set(state.universities.map((u) => u.department).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ar"));
  const depField = $("filterDepartmentField"), depSel = $("filterDepartment");
  if (depField && depSel) {
    depField.hidden = !deps.length;
    const cur = repsFilters.department;
    depSel.innerHTML = '<option value="">الكل</option>' +
      deps.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
    depSel.value = deps.includes(cur) ? cur : "";
    repsFilters.department = depSel.value;
  }
  const priField = $("filterPriorityField");
  if (priField) priField.hidden =
    !state.universities.some((u) => u.priority);
}
[["filterUniType", "type"], ["filterYear", "year"],
 ["filterCompletion", "completion"], ["filterRole", "role"],
 ["filterStatus", "status"], ["filterPhone", "phone"], ["filterSize", "size"],
 ["filterDepartment", "department"], ["filterPriority", "priority"],
 ["filterSort", "sort"]].forEach(([id, key]) => {
  const el = $(id);
  if (el) el.addEventListener("change", () => {
    repsFilters[key] = el.value;
    renderUniversities();
  });
});
const clearFiltersBtn = $("clearRepsFiltersBtn");
if (clearFiltersBtn) clearFiltersBtn.addEventListener("click", () => {
  Object.keys(repsFilters).forEach((k) => { repsFilters[k] = ""; });
  ["filterUniType", "filterYear", "filterCompletion", "filterRole", "filterStatus",
   "filterPhone", "filterSize", "filterDepartment", "filterPriority", "filterSort"]
    .forEach((id) => { if ($(id)) $(id).value = ""; });
  renderUniversities();
});

function renderUniversities() {
  const grid = $("uniGrid");
  $("repsCount").textContent = state.universities.length
    ? `(${state.universities.length} جامعة)` : "";
  $("repsEmpty").hidden = state.universities.length > 0 || !state.dataLoaded;
  if (!state.universities.length) {
    $("uniLegend").hidden = true;
    grid.innerHTML = state.repsError
      ? '<p class="empty-note">' + esc(state.repsError) + ' ' +
        '<button class="btn ghost" type="button" id="repsRetryBtn">إعادة المحاولة</button></p>'
      : "";
    const retry = $("repsRetryBtn");
    if (retry) retry.addEventListener("click", () => loadReps(true));
    return;
  }
  syncUniFormMode();
  syncFilterOptions();
  const visibleUnis = sortedUniversities(state.universities.filter(uniMatchesFilters));
  const countEl = $("repsFilterCount");
  if (countEl) countEl.textContent =
    `عرض ${visibleUnis.length} من ${state.universities.length} جامعة`;
  const uniStatus = (u) => {
    const total = uniTotal(u);
    const n = Math.max(0, Math.min(total, Number(u.knownReps) || 0));
    if (total > 0 && n >= total) return { cls: "uni-complete", label: "مكتملة ✅" };
    if (n >= 1) {
      const ratio = total ? n / total : 0;
      const step = ratio <= 0.34 ? 1 : ratio <= 0.67 ? 2 : 3;
      return { cls: "uni-partial-" + step, label: "شغالين فيها" };
    }
    return { cls: "uni-none", label: "لسه مفيش حد" };
  };
  const counts = { complete: 0, partial: 0, none: 0 };
  state.universities.forEach((u) => {
    const total = uniTotal(u), n = Number(u.knownReps) || 0;
    if (total > 0 && n >= total) counts.complete++;
    else if (n >= 1) counts.partial++;
    else counts.none++;
  });
  const legend = $("uniLegend");
  legend.hidden = false;
  legend.innerHTML =
    `<span class="uni-legend-item uni-complete"><i></i>مكتملة (${counts.complete})</span>` +
    `<span class="uni-legend-item uni-partial-2"><i></i>شغالين فيها (${counts.partial})</span>` +
    `<span class="uni-legend-item uni-none"><i></i>لسه مفيش حد (${counts.none})</span>`;
  if (!visibleUnis.length) {
    grid.innerHTML = '<p class="empty-note">مفيش جامعات مطابقة للفلاتر والبحث الحاليين. ' +
      'جرّب تخفف فلتر أو دوس «مسح الفلاتر».</p>';
    return;
  }
  grid.innerHTML = visibleUnis.map((u) => {
    const st = uniStatus(u);
    const total = uniTotal(u), known = Number(u.knownReps) || 0;
    return `
    <button class="block uni-block ${st.cls}" type="button" data-uni="${esc(u.id || u.name)}"
      aria-label="${esc(u.name)} — ${st.label} — المناديب المعروفين ${known} من ${total}">
      <h3>${esc(u.name)} <span class="uni-status-badge">${st.label}</span><span class="uni-type-badge">${UNI_TYPE_LABELS[uniTypeKey(u)]}</span></h3>
      <div class="sub">
        المناديب المعروفين: ${known} من ${total}<br>
        أعداد الدفعات المعروفة: ${u.knownSizes} من ${total}
        ${u.department ? `<br>القسم: ${esc(u.department)}` : ""}
        ${u.priority ? `<br>الأولوية ${esc(u.priority)}` : ""}
        ${!u.department && u.type ? ` — ${esc(u.type)}` : ""}
        ${u.responsible ? `<br>المسؤول: ${esc(u.responsible)}` : ""}
      </div>
      <div class="uni-progress" aria-hidden="true"><i style="transform:scaleX(${total ? (known / total).toFixed(3) : 0})"></i></div>
      <div class="uni-progress-label">اكتمال المناديب ${known} من ${total}</div>
    </button>`;
  }).join("");
  grid.querySelectorAll("[data-uni]").forEach((btn) =>
    btn.addEventListener("click", () => openUni(btn.dataset.uni)));
}

function focusHeading(id) {
  window.scrollTo({ top: 0, behavior: "smooth" });
  const el = $(id);
  if (el) el.focus({ preventScroll: true });
}
function openUni(key) {
  const uni = findUni(key);
  if (!uni) return;
  state.currentUni = uni.name;
  state.currentUniId = uni.id || null;
  state.currentYear = null;
  renderUniDetail(uni);
  navPush({ ed: "dash", view: "app", tab: "reps", layer: "uni", uni: uni.id || uni.name });
  focusHeading("uniTitle");
}
function renderUniDetail(uni) {
  $("repsHome").hidden = true;
  $("repDetail").hidden = true;
  $("uniDetail").hidden = false;
  $("uniTitle").textContent = uni.name;
  syncUniFormMode();
  $("uniMeta").textContent =
    [uni.department ? "القسم: " + uni.department : "",
     uni.priority ? "الأولوية " + uni.priority : "",
     !uni.department ? uni.type : "",
     uni.responsible ? "المسؤول: " + uni.responsible : "",
     `المناديب المعروفين ${uni.knownReps} من ${uniTotal(uni)}`].filter(Boolean).join(" — ");
  $("editUniName").value = uni.name;
  $("editUniPriority").value = uni.priority || "";
  $("editUniType").value = uni.type || "";
  $("editUniResponsible").value = uni.responsible || "";
  if ($("editUniDepartment")) $("editUniDepartment").value = uni.department || "";
  const extraBox = $("editUniExtraFields");
  if (extraBox) {
    extraBox.innerHTML = isOriginalSource() ? UNI_EXTRA_LABELS.map(([key, label]) => `
      <label class="field"><span>${esc(label)}</span>
        <input type="text" data-extra="${key}" value="${esc((uni.extra || {})[key] || "")}"></label>`).join("") : "";
  }
  const extraCard = $("uniExtraCard");
  if (extraCard) {
    const hasExtra = isOriginalSource() && uni.extra &&
      UNI_EXTRA_LABELS.some(([key]) => uni.extra[key]);
    extraCard.hidden = !isOriginalSource();
    $("uniExtraBody").hidden = true;
    $("toggleUniExtra").textContent = "إظهار باقي البيانات";
    $("toggleUniExtra").setAttribute("aria-expanded", "false");
    $("uniExtraBody").innerHTML = hasExtra
      ? '<dl class="kv">' + UNI_EXTRA_LABELS
          .filter(([key]) => uni.extra[key])
          .map(([key, label]) => `<dt>${esc(label)}</dt><dd>${esc(uni.extra[key])}</dd>`)
          .join("") + "</dl>"
      : '<p class="hint">مفيش بيانات إضافية مسجلة للجامعة دي في الشيت.</p>';
  }
  $("cohortGrid").innerHTML = uni.cohorts.map((c) => `
    <button class="block" type="button" data-year="${esc(c.year)}">
      <h3 class="cohort-head"><span>دفعة ${esc(c.year)} كهرباء</span>
        <span class="size-badge">${c.size ? esc(c.size) + " طالب" : "العدد غير معروف"}</span>
        ${c.role ? `<span class="role-badge">${esc(c.role)}</span>` : ""}
        ${c.status ? `<span class="status-badge status-${esc(c.statusKey || "")}">${esc(c.status)}</span>` : ""}
      </h3>
      <div class="sub">${c.exists === false ? '<span class="unknown">الدفعة مش موجودة في الجامعة دي</span>'
        : !state.dataLoaded ? '<span class="unknown">تفاصيل المندوب لسه بتوصل</span>'
        : c.name ? esc(c.name) : '<span class="unknown">المندوب غير معروف</span>'}
        ${c.phone ? "<br>في رقم فون مسجل" : ""}
        ${c.link ? "<br>في لينك جروب دفعة" : ""}
      </div>
    </button>`).join("");
  $("cohortGrid").querySelectorAll("[data-year]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.currentYear = btn.dataset.year;
      renderRepDetail(uni, state.currentYear);
      if (state.dataLoaded) navPush({ ed: "dash", view: "app", tab: "reps",
        layer: "rep", uni: uni.id || uni.name, year: state.currentYear });
    }));
}
$("toggleUniExtra").addEventListener("click", () => {
  const body = $("uniExtraBody");
  body.hidden = !body.hidden;
  $("toggleUniExtra").setAttribute("aria-expanded", body.hidden ? "false" : "true");
  $("toggleUniExtra").textContent = body.hidden ? "إظهار باقي البيانات" : "إخفاء باقي البيانات";
});
$("uniBackBtn").addEventListener("click", () => {
  navBackOr(() => {
    resetRepsHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, ["uni"]);
});
$("repBackBtn").addEventListener("click", () => {
  navBackOr(() => {
    state.currentYear = null;
    const uni = findUni(state.currentUniId || state.currentUni);
    if (uni) { renderUniDetail(uni); focusHeading("uniTitle"); }
  }, ["rep"]);
});

function phoneNumbers(phone) {
  return String(phone || "").split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
}
function waNumber(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "20" + digits.slice(1);
  return digits;
}

function renderRepDetail(uni, year, moveFocus = true) {
  if (!state.dataLoaded) return; /* ملخص محفوظ بس، التفاصيل لسه بتوصل */
  const c = uni.cohorts.find((x) => x.year === year);
  if (!c) return;
  $("repsHome").hidden = true;
  $("uniDetail").hidden = true;
  $("repDetail").hidden = false;
  $("repCrumbs").innerHTML =
    `المناديب ← ${esc(uni.name)} ← <b>دفعة ${esc(year)} كهرباء</b>`;
  $("repTitle").textContent = c.name || "المندوب غير معروف";
  const phones = phoneNumbers(c.phone);
  $("repContact").innerHTML = `
    ${phones.length ? "" : '<p class="hint">مفيش رقم فون مسجل للدفعة دي.</p>'}
    <dl class="kv">
      <dt>الجامعة</dt><dd>${esc(uni.name)}</dd>
      <dt>الدفعة</dt><dd>${esc(year)} كهرباء</dd>
      <dt>عدد الدفعة</dt><dd>${c.size ? esc(c.size) + " طالب" : "غير معروف"}</dd>
      ${c.role ? `<dt>الصفة</dt><dd>${esc(c.role)}</dd>` : ""}
      ${c.status ? `<dt>الحالة</dt><dd>${esc(c.status)}</dd>` : ""}
      ${c.link ? `<dt>لينك الجروب</dt><dd><a href="${esc(c.link)}">فتح جروب الدفعة</a></dd>` : ""}
      ${(c.notes || (uni.extra && uni.extra.notes)) ? `<dt>ملاحظات</dt><dd>${esc(c.notes || uni.extra.notes)}</dd>` : ""}
    </dl>`;
  $("repActions").innerHTML = phones.map((p) => `
    <div class="phone-actions">
      <div class="phone-line">${esc(p)}</div>
      <div class="contact-actions">
        <a class="btn primary" href="https://wa.me/${waNumber(p)}" aria-label="واتساب ${esc(p)}">واتساب</a>
        <a class="btn" href="tel:${esc(p.replace(/\s/g, ""))}" aria-label="اتصال بـ ${esc(p)}">اتصال</a>
        <button class="btn ghost" type="button" data-copy="${esc(p)}" aria-label="نسخ رقم ${esc(p)}">نسخ الرقم</button>
      </div>
    </div>`).join("");
  $("repActions").querySelectorAll("[data-copy]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        showOk("اتنسخ الرقم ✅");
      } catch (e) {
        showError("المتصفح منع النسخ. انسخه يدوي: " + btn.dataset.copy);
      }
    }));

  $("repName").value = c.name || "";
  const roleSel = $("repRole");
  if (c.role && ![...roleSel.options].some((o) => o.value === c.role)) {
    const opt = document.createElement("option");
    opt.textContent = c.role; opt.value = c.role;
    roleSel.appendChild(opt);
  }
  roleSel.value = c.role || "";
  const linkField = $("repLink").closest("label");
  if (linkField) linkField.hidden = isOriginalSource();
  $("repPhone").value = c.phone || "";
  $("repSize").value = c.size || "";
  $("repLink").value = c.link || "";
  $("repNotes").value = c.notes || (uni.extra && uni.extra.notes) || "";
  $("deleteRepBtn").hidden = !c.name;
  $("deleteRepBox").hidden = true;
  $("deleteRepConfirm").value = "";
  if (c.name) {
    $("deleteRepLabel").textContent =
      `للحذف اكتب اسم المندوب بالظبط: «${c.name}»`;
  }
  $("deleteRepConfirmBtn").disabled = true;
  if (moveFocus) focusHeading("repTitle");
}

/* إضافة جامعة */
$("toggleAddUni").addEventListener("click", () => {
  const form = $("addUniForm");
  form.hidden = !form.hidden;
  $("toggleAddUni").setAttribute("aria-expanded", form.hidden ? "false" : "true");
  if (!form.hidden) $("newUniName").focus();
  $("toggleAddUni").textContent = form.hidden ? "إظهار إضافة جامعة" : "إخفاء إضافة جامعة";
});
$("addUniForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("dashAddUniversity", {
      name: $("newUniName").value.trim(),
      priority: $("newUniPriority").value,
      type: $("newUniType").value,
      responsible: $("newUniResponsible").value.trim(),
      department: $("newUniDepartment") ? $("newUniDepartment").value.trim() : "",
    });
    $("addUniForm").reset();
    $("addUniForm").hidden = true;
    $("toggleAddUni").textContent = "إظهار إضافة جامعة";
    applyDashData(data);
    showOk("اتضافت الجامعة في الشيت ✅");
  } catch (err) { showError(err.message); }
});

/* تعديل جامعة */
$("toggleEditUni").addEventListener("click", () => {
  const form = $("editUniForm");
  form.hidden = !form.hidden;
  $("toggleEditUni").setAttribute("aria-expanded", form.hidden ? "false" : "true");
  if (!form.hidden) $("editUniName").focus();
  $("toggleEditUni").textContent = form.hidden ? "إظهار تعديل الجامعة" : "إخفاء تعديل الجامعة";
});
$("editUniForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const extra = {};
    document.querySelectorAll("#editUniExtraFields [data-extra]").forEach((el) => {
      extra[el.dataset.extra] = el.value.trim();
    });
    const data = await api("dashUniversitySave", {
      oldName: state.currentUni,
      universityId: state.currentUniId || "",
      name: $("editUniName").value.trim(),
      priority: $("editUniPriority").value,
      type: $("editUniType").value,
      responsible: $("editUniResponsible").value.trim(),
      department: $("editUniDepartment") ? $("editUniDepartment").value.trim() : "",
      extra,
    });
    state.currentUni = $("editUniName").value.trim();
    $("editUniForm").hidden = true;
    $("toggleEditUni").textContent = "إظهار تعديل الجامعة";
    applyDashData(data);
    showOk("اتحفظ تعديل الجامعة في الشيت ✅");
  } catch (err) { showError(err.message); }
});

/* تعديل وحذف مندوب */
$("toggleEditRep").addEventListener("click", () => {
  const form = $("editRepForm");
  form.hidden = !form.hidden;
  $("toggleEditRep").setAttribute("aria-expanded", form.hidden ? "false" : "true");
  if (!form.hidden) $("repName").focus();
  $("toggleEditRep").textContent = form.hidden ? "إظهار التعديل" : "إخفاء التعديل";
});
$("editRepForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("dashRepSave", {
      university: state.currentUni,
      universityId: state.currentUniId || "",
      year: state.currentYear,
      name: $("repName").value.trim(),
      role: $("repRole").value,
      phone: $("repPhone").value.trim(),
      size: $("repSize").value.trim(),
      link: $("repLink").value.trim(),
      notes: $("repNotes").value.trim(),
    });
    applyDashData(data);
    showOk("اتحفظ المندوب في الشيت واتأكدت القراءة ✅");
  } catch (err) { showError(err.message); }
});
$("deleteRepBtn").addEventListener("click", () => {
  $("deleteRepBox").hidden = false;
  $("deleteRepConfirm").focus();
});
$("deleteRepConfirm").addEventListener("input", () => {
  const uni = findUni(state.currentUniId || state.currentUni);
  const c = uni && uni.cohorts.find((x) => x.year === state.currentYear);
  $("deleteRepConfirmBtn").disabled =
    !c || $("deleteRepConfirm").value.trim() !== (c.name || "");
});
$("deleteRepCancelBtn").addEventListener("click", () => {
  $("deleteRepBox").hidden = true;
  $("deleteRepConfirm").value = "";
  $("deleteRepConfirmBtn").disabled = true;
  $("deleteRepBtn").focus();
});
$("deleteRepConfirmBtn").addEventListener("click", async () => {
  try {
    const data = await api("dashRepDelete", {
      university: state.currentUni,
      universityId: state.currentUniId || "",
      year: state.currentYear,
      confirmName: $("deleteRepConfirm").value.trim(),
    });
    applyDashData(data);
    showOk("اتحذف المندوب وبيانات تواصله من الشيت، وعدد الدفعة فضل زي ما هو ✅");
  } catch (err) { showError(err.message); }
});


/* ---------- مؤشرات سريعة ---------- */
function cohortSizeNumber(size) {
  const western = String(size || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[,،\s]/g, "");
  const match = western.match(/\d+/);
  if (!match) return 0;
  const n = Number(match[0]);
  return n >= 1 && n <= 5000 ? n : 0; // "220 / 217" = 220؛ رقم شبه تليفون بيترفض
}
function renderKpis(status) {
  const set = (id, value) => { const el = $(id); if (el) el.textContent = value; };
  if (!state.dataLoaded && !state.cachedSummary) {
    const note = status === "error" ? "شوف رسالة الخطأ فوق" : "";
    set("kpiUniversities", "—");
    set("kpiReps", "—");
    set("kpiSizes", "—");
    set("kpiGroups", "—");
    if (!state.teamLoaded && state.teamSummary) {
      set("kpiTeam", String(state.teamSummary.total));
      set("kpiTeamSub", "متقدم من " +
        Object.keys(state.teamSummary.groups || {}).length + " جروب سابق");
    } else if (!state.teamLoaded) { set("kpiTeam", "—"); set("kpiTeamSub", note); }
    set("kpiUniversitiesSub", note);
    set("kpiRepsSub", note);
    set("kpiSizesSub", note);
    set("kpiStaff", "شيت الكوردينتور/الكوادر: " + note);
    return;
  }
  set("kpiUniversitiesSub", "جامعة ومعهد");
  set("kpiRepsSub", "من خانات الدفعات");
  set("kpiSizesSub", "مجموع الأعداد المعروفة بس");
  const totalCohorts = state.universities.reduce((sum, u) => sum + uniTotal(u), 0);
  const knownReps = state.universities.reduce(
    (sum, u) => sum + (Number(u.knownReps) || 0), 0);
  const recordedSizes = state.universities.reduce((sum, u) =>
    sum + (u.cohorts || []).reduce((s2, c) => s2 + cohortSizeNumber(c.size), 0), 0);
  const linkedGroups = LETTERS.filter(
    (letter) => !!((state.links.trainees || {})[letter])).length;
  set("kpiUniversities", String(state.universities.length));
  set("kpiReps", knownReps + " من " + totalCohorts);
  set("kpiSizes", recordedSizes.toLocaleString("en-US"));
  set("kpiGroups", linkedGroups + " من 26");
  set("kpiStaff", "شيت الكوردينتور/الكوادر: " +
    (state.links.staff ? "مربوط" : "لسه ما اتوصلش"));
  if (state.teamLoaded) {
    set("kpiTeam", String(state.team.length));
    set("kpiTeamSub", "متقدم من " +
      new Set(state.team.map((p) => p.group || "?")).size + " جروب سابق");
  } else if (state.teamSummary) {
    set("kpiTeam", String(state.teamSummary.total));
    set("kpiTeamSub", "متقدم من " +
      Object.keys(state.teamSummary.groups || {}).length + " جروب سابق");
  }
}

/* تطبيع عربي للبحث: تجاهل الهمزات والتشكيل والتطويل، وتوحيد ة/ه وى/ي والأرقام المشرقية */
function normalizeSearchText(value) {
  return String(value || "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\s\-()]+/g, "")
    .toLowerCase();
}

/* ---------- البحث العام ---------- */
function clearSearch() {
  $("globalSearch").value = "";
  renderUniversities();
  $("clearSearchBtn").hidden = true;
  $("searchResults").hidden = true;
  $("searchResults").innerHTML = "";
}
$("clearSearchBtn").addEventListener("click", () => {
  clearSearch();
  $("globalSearch").focus();
});
$("globalSearch").addEventListener("keydown", (e) => {
  if (e.key === "Escape") clearSearch();
});
$("globalSearch").addEventListener("input", () => {
  renderUniversities();
  const raw = $("globalSearch").value;
  const q = normalizeSearchText(raw);
  const box = $("searchResults");
  $("clearSearchBtn").hidden = !raw;
  if (!q) { box.hidden = true; box.innerHTML = ""; return; }
  const hits = [];
  state.universities.forEach((u) => {
    const uniHay = normalizeSearchText([u.name, u.department,
      ...UNI_EXTRA_LABELS.map(([key]) => (u.extra || {})[key] || "")].join(" "));
    if (uniHay.includes(q)) {
      hits.push({ title: u.name,
        sub: `جامعة — المناديب المعروفين ${u.knownReps} من ${uniTotal(u)}`,
        uni: u.id || u.name, year: null });
    }
    u.cohorts.forEach((c) => {
      const hay = normalizeSearchText(
        [c.name, c.phone, u.name, c.year, c.role, c.size, c.status, c.notes].join(" "));
      if ((c.name || c.phone) && hay.includes(q)) {
        hits.push({ title: c.name || "المندوب غير معروف",
          sub: `${u.name} — دفعة ${c.year} كهرباء${c.size ? " — العدد " + c.size : ""}`,
          uni: u.id || u.name, year: c.year });
      }
    });
  });
  state.team.forEach((person) => {
    const hay = normalizeSearchText([person.name, person.phone, person.email,
      person.university, person.group, "Group " + person.group, person.gradYear,
      person.rank, person.military, person.why, person.qualifications].join(" "));
    if (hay.includes(q)) {
      hits.push({ title: person.name,
        sub: `Eduneers Team — كان في Group ${person.group || "؟"} — ${person.university || ""}`,
        teamRow: person.row });
    }
  });
  const groupQuery = raw.trim().toLowerCase()
    .replace(/^(group|جروب)\s*/i, "").trim().toUpperCase();
  if (/^[A-Z]$/.test(groupQuery)) {
    hits.push({ title: "Group " + groupQuery,
      sub: "جروب متدربين — " +
        (((state.links.trainees || {})[groupQuery]) ? "الشيت مربوط" : "الشيت لسه ما اتوصلش"),
      group: groupQuery });
  }
  box.hidden = false;
  box.innerHTML = hits.length
    ? `<p class="search-count">${hits.length} نتيجة${hits.length > 30 ? " — أول 30 بس، كمّل كتابة عشان تضيّق البحث" : ""}</p>` +
      hits.slice(0, 30).map((h, i) => `
        <button class="search-hit" type="button" data-hit="${i}">
          <b>${esc(h.title)}</b><br><span>${esc(h.sub)}</span>
        </button>`).join("")
    : '<p class="hint center">مفيش نتائج مطابقة في البيانات اللي وصلت لحد دلوقتي.</p>';
  box.querySelectorAll("[data-hit]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const hit = hits[Number(btn.dataset.hit)];
      clearSearch();
      if (hit.teamRow) { setTab("team", { nav: "none" }); openTeamPerson(hit.teamRow); return; }
      if (hit.group) { setTab("trainees", { nav: "none" }); openTraineeGroup(hit.group); return; }
      setTab("reps", { nav: "none" });
      const uni = findUni(hit.uni);
      if (!uni) return;
      if (hit.year) {
        state.currentUni = uni.name; state.currentUniId = uni.id || null;
        state.currentYear = hit.year; renderRepDetail(uni, hit.year);
        if (state.dataLoaded) navPush({ ed: "dash", view: "app", tab: "reps",
          layer: "rep", uni: uni.id || uni.name, year: hit.year });
      } else openUni(hit.uni);
    }));
});

/* ---------- المتدربين والكوردينتور والكوادر: هيكل وربط بس ---------- */
function groupBlock(letter, linked, kindLabel) {
  return `
    <button class="block" type="button" data-group="${letter}" data-kind="${kindLabel}">
      <h3>Group ${letter}</h3>
      <div class="sub">
        ${linked
          ? '<span class="status-pill wait">الشيت مربوط — مستني تفعيل الأعمدة</span>'
          : '<span class="unknown">لسه الشيت ما اتوصلش</span>'}
      </div>
    </button>`;
}
function renderGroupBlocks() {
  ["traineeGrid", "coordGrid", "cadreGrid"].forEach((id) => $(id).classList.add("group-grid"));
  $("traineeGrid").innerHTML = LETTERS.map((letter) =>
    groupBlock(letter, !!(state.links.trainees || {})[letter], "trainees")).join("");
  $("coordGrid").innerHTML = LETTERS.map((letter) =>
    groupBlock(letter, !!state.links.staff, "coordinators")).join("");
  $("cadreGrid").innerHTML = LETTERS.map((letter) =>
    groupBlock(letter, !!state.links.staff, "cadres")).join("");
  document.querySelectorAll("[data-group]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.dataset.kind === "trainees") openTraineeGroup(btn.dataset.group);
      else {
        const kind = btn.dataset.kind === "coordinators" ? "Coord" : "Cadre";
        const box = $("staffLinkBox" + kind);
        if (box.hidden) $("toggleStaffLink" + kind).click();
        showOk(state.links.staff
          ? "الشيت مربوط، وبلوكات Group " + btn.dataset.group +
            " هتتفعّل أول ما نشوف شكل أعمدة الشيت ونثبتها."
          : "شيت الكوردينتور والكوادر لسه ما وصلش. اربط لينكه من فوق، " +
            "وبعد ما نشوف أعمدته هنفعّل بلوكات Group " + btn.dataset.group + ".");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }));
}
function openTraineeGroup(letter) {
  state.currentTraineeGroup = letter;
  navPush({ ed: "dash", view: "app", tab: "trainees", layer: "trainee", group: letter });
  $("traineesIntro").hidden = true;
  $("traineeGrid").hidden = true;
  $("traineeDetail").hidden = false;
  $("traineeTitle").textContent = "Group " + letter + " — المتدربين";
  const linked = (state.links.trainees || {})[letter] || "";
  $("traineeSheetUrl").value = linked;
  $("traineeStatus").innerHTML = linked
    ? '<span class="status-pill wait">الشيت مربوط — مستني نشوف شكل الأعمدة ونفعّل البيانات</span>'
    : "لسه الشيت ما اتوصلش للجروب ده. الصق لينكه لما يجهز.";
}
$("traineeBackBtn").addEventListener("click", () => {
  navBackOr(() => {
    resetTraineeHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, ["trainee"]);
});

function syncLinkInputs() {
  $("staffSheetUrlCoord").value = state.links.staff || "";
  $("staffSheetUrlCadre").value = state.links.staff || "";
  const status = state.links.staff
    ? "الشيت مربوط — مستني نشوف شكل أعمدته ونفعّل الكوردينتور والكوادر."
    : "لسه الشيت ما اتوصلش.";
  $("staffStatusCoord").textContent = status;
  $("staffStatusCadre").textContent = status;
  if (state.currentTraineeGroup && !$("traineeDetail").hidden) {
    openTraineeGroup(state.currentTraineeGroup);
  }
}

async function saveLink(payload, okText) {
  try {
    const data = await api("dashSetLink", payload);
    if (data.links) state.links = data.links;
    renderGroupBlocks();
    syncLinkInputs();
    showOk(okText);
  } catch (err) { showError(err.message); }
}
$("saveTraineeLinkBtn").addEventListener("click", () =>
  saveLink({ kind: "trainee", letter: state.currentTraineeGroup,
             url: $("traineeSheetUrl").value.trim() },
           "اتحفظ ربط شيت الجروب ✅ التفعيل يستنى شكل الأعمدة."));
$("saveStaffLinkCoordBtn").addEventListener("click", () =>
  saveLink({ kind: "staff", url: $("staffSheetUrlCoord").value.trim() },
           "اتحفظ ربط شيت الكوردينتور والكوادر ✅ التفعيل يستنى شكل الأعمدة."));
$("saveStaffLinkCadreBtn").addEventListener("click", () =>
  saveLink({ kind: "staff", url: $("staffSheetUrlCadre").value.trim() },
           "اتحفظ ربط شيت الكوردينتور والكوادر ✅ التفعيل يستنى شكل الأعمدة."));

["Coord", "Cadre"].forEach((kind) => {
  $("toggleStaffLink" + kind).addEventListener("click", () => {
    const box = $("staffLinkBox" + kind);
    box.hidden = !box.hidden;
    $("toggleStaffLink" + kind).setAttribute("aria-expanded", box.hidden ? "false" : "true");
    $("toggleStaffLink" + kind).textContent = box.hidden ? "إظهار ربط الشيت" : "إخفاء ربط الشيت";
    if (!box.hidden) $("staffSheetUrl" + kind).focus();
  });
});


/* ---------- Eduneers Team: متقدمون من ردود الفورم ---------- */
const TEAM_FIELDS = [
  ["name", "الاسم", "text"], ["email", "الإيميل", "email"],
  ["university", "الجامعة", "text"], ["gradYear", "سنة التخرج", "text"],
  ["photo", "لينك الصورة الشخصية", "url"], ["group", "كان في جروب (حرف)", "text"],
  ["top10", "من الـ10 الأوائل؟", "text"], ["rank", "الترتيب من 1 إلى 10", "text"],
  ["military", "موقف التجنيد", "text"], ["phone", "الموبايل (واتساب)", "tel"],
  ["volunteer", "انضم لأنشطة تطوعية؟", "text"],
  ["why", "ليه عايز ينضم لتيم الشركة؟", "textarea"],
  ["qualifications", "المؤهلات الشخصية", "textarea"],
];
async function loadTeam(manual = false) {
  if (manual) showError("");
  if (!state.teamLoaded) renderTeamGroups();
  try {
    const data = await api("dashTeam", {}, { show: manual });
    state.teamError = "";
    applyTeamData(data);
  } catch (e) {
    if (isAccountGone(e)) { forceOut(loginErrorMessage(e)); return; }
    if (e.code === "forbidden") {
      $("deniedText").textContent = e.message;
      show("deniedView");
      return;
    }
    if (!manual && (state.teamLoaded || state.teamSummary) &&
        e.code !== "unknown_action") return;
    state.teamError = dataErrorMessage(e, "Eduneers Team");
    renderTeamGroups(state.teamError);
    showError(state.teamError, () => loadTeam(true));
  }
}
$("refreshTeamBtn").addEventListener("click", () => loadTeam(true));
function applyTeamData(data) {
  if (Array.isArray(data.team)) {
    state.team = data.team;
    state.teamLoaded = true;
  }
  if (state.teamLoaded) state.teamSummary = null;
  saveSummary();
  renderKpis();
  renderTeamGroups();
  if (state.currentTeamGroup && !$("teamGroupDetail").hidden) {
    renderTeamGroup(state.currentTeamGroup);
  }
  if (state.currentTeamRow && !$("teamPersonDetail").hidden) {
    const person = state.team.find((p) => p.row === state.currentTeamRow);
    if (person) renderTeamPerson(person, false);
  }
  tryPendingNav();
}
function teamGroups() {
  const map = new Map();
  state.team.forEach((p) => {
    const g = (p.group || "?").toUpperCase();
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(p);
  });
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
function renderTeamGroups(errorText) {
  const grid = $("teamGroupGrid");
  $("teamCount").textContent = state.teamLoaded
    ? `(${state.team.length} متقدم)`
    : state.teamSummary ? `(${state.teamSummary.total} متقدم)` : "";
  $("teamEmpty").hidden = !(state.teamLoaded && !state.team.length);
  if (!state.teamLoaded && state.teamSummary && !errorText) {
    grid.innerHTML = Object.entries(state.teamSummary.groups || {})
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([g, info]) => `
        <div class="block" aria-hidden="true">
          <h3>Group ${esc(g)}</h3>
          <div class="sub">${info.count} متقدم<br>من الأوائل: ${info.top10}</div>
        </div>`).join("");
    return;
  }
  if (!state.teamLoaded) {
    grid.innerHTML = errorText
      ? '<p class="empty-note">' + esc(errorText) + ' ' +
        '<button class="btn ghost" type="button" id="teamRetryBtn">إعادة المحاولة</button></p>'
      : "";
    const retry = $("teamRetryBtn");
    if (retry) retry.addEventListener("click", () => loadTeam(true));
    return;
  }
  grid.innerHTML = teamGroups().map(([g, people]) => `
    <button class="block" type="button" data-team-group="${esc(g)}">
      <h3>Group ${esc(g)}</h3>
      <div class="sub">${people.length} متقدم<br>
        من الأوائل: ${people.filter((p) => p.top10 === "نعم").length}</div>
    </button>`).join("");
  grid.querySelectorAll("[data-team-group]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.currentTeamGroup = btn.dataset.teamGroup;
      renderTeamGroup(state.currentTeamGroup);
      navPush({ ed: "dash", view: "app", tab: "team", layer: "teamGroup",
        group: state.currentTeamGroup });
      focusHeading("teamGroupTitle");
    }));
}
/* صور الفورم مش مشاركة «أي حد معاه اللينك»، فالمتصفح ما يقدرش
   يعرضها من Drive مباشرة (بيتحول لصفحة دخول Google). بتتجاب من
   الباك إند بالجلسة (dashTeamPhoto) وترجع data URI. لو الباك إند
   لسه قديم، بنوقف المحاولات ونعرض الحروف الأولى. */
function driveFileId(url){var m=String(url||"").match(/[?&]id=([\w-]+)/)||String(url||"").match(/\/d\/([\w-]+)/);return m?m[1]:""}
const photoCache=new Map();let photoProxyDown=false,photoRunning=0;const photoQueue=[];
function photoSlot(){return new Promise(function(res){const run=function(){if(photoRunning<4){photoRunning++;res()}else photoQueue.push(run)};run()})}
function fetchPhoto(fileId){
  if(photoCache.has(fileId))return photoCache.get(fileId);
  const p=(async function(){if(photoProxyDown)return null;await photoSlot();
    try{const d=await api("dashTeamPhoto",{fileId},{silent:true});return d.dataUri||null}
    catch(e){if(e.code==="unknown_action")photoProxyDown=true;return null}
    finally{photoRunning--;const n=photoQueue.shift();if(n)n()}})();
  photoCache.set(fileId,p);return p}
function hydratePhotos(root){
  (root||document).querySelectorAll("img[data-photo-id]").forEach(function(img){
    const id=img.dataset.photoId;delete img.dataset.photoId;
    const load=function(){fetchPhoto(id).then(function(u){
      if(u){img.src=u;img.hidden=false}else img.remove()})};
    if("IntersectionObserver"in window){
      const io=new IntersectionObserver(function(es){
        if(es.some(function(e){return e.isIntersecting})){io.disconnect();load()}
      },{rootMargin:"200px"});
      io.observe(img);
    }else load();
  });
}
function personInitials(name){return String(name||"?").trim().split(/\s+/).slice(0,2).map(function(w){return w[0]}).join("")||"?"}
function avatarHtml(person,size){size=size||56;var id=driveFileId(person.photo);
  return '<span class="avatar-wrap" style="width:'+size+'px;height:'+size+'px">'
  +'<span class="avatar initials" style="font-size:'+Math.round(size*.38)+'px">'+esc(personInitials(person.name))+'</span>'
  +(id?'<img class="avatar" data-photo-id="'+esc(id)+'" alt="" hidden onerror="this.remove()">':"")
  +'</span>'}

function renderTeamGroup(group) {
  const people = state.team.filter(
    (p) => (p.group || "?").toUpperCase() === group);
  $("teamHome").hidden = true;
  $("teamPersonDetail").hidden = true;
  $("teamGroupDetail").hidden = false;
  $("teamGroupTitle").textContent = "Group " + group + " — Eduneers Team";
  $("teamGroupMeta").textContent = people.length + " متقدم كانوا في الجروب ده";
  $("teamPeopleGrid").innerHTML = people.length ? people.map((p) => `
    <button class="block" type="button" data-team-row="${p.row}">
      <div class="person-head">${avatarHtml(p)}<h3>${esc(p.name)}</h3></div>
      <div class="sub">${esc(p.university || "")}
        ${p.gradYear ? "<br>تخرج " + esc(p.gradYear) : ""}
        ${p.top10 === "نعم" ? '<br><span class="status-pill">من الأوائل' +
          (p.rank ? " — ترتيب " + esc(p.rank) : "") + "</span>" : ""}
      </div>
    </button>`).join("")
    : '<p class="empty-note">مفيش متقدمين في الجروب ده.</p>';
  hydratePhotos($("teamPeopleGrid"));
  $("teamPeopleGrid").querySelectorAll("[data-team-row]").forEach((btn) =>
    btn.addEventListener("click", () => openTeamPerson(Number(btn.dataset.teamRow))));
}
$("teamGroupBackBtn").addEventListener("click", () => {
  navBackOr(() => {
    resetTeamHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, ["teamGroup"]);
});
$("teamPersonBackBtn").addEventListener("click", () => {
  navBackOr(() => {
    state.currentTeamRow = null;
    if (state.currentTeamGroup) {
      renderTeamGroup(state.currentTeamGroup);
      focusHeading("teamGroupTitle");
    } else {
      $("teamPersonDetail").hidden = true;
      $("teamHome").hidden = false;
      renderTeamGroups();
    }
  }, ["teamPerson", "teamAdd"]);
});
function openTeamPerson(row) {
  const person = state.team.find((p) => p.row === row);
  if (!person) return;
  state.currentTeamGroup = (person.group || "?").toUpperCase();
  state.currentTeamRow = row;
  renderTeamPerson(person);
  navPush({ ed: "dash", view: "app", tab: "team", layer: "teamPerson", row });
}
function teamFieldInput([key, label, type], value) {
  const wide = type === "textarea" ? " full" : "";
  const dir = ["email", "photo", "phone"].includes(key) ? ' dir="ltr"' : "";
  const input = type === "textarea"
    ? `<textarea id="teamF_${key}" rows="3">${esc(value || "")}</textarea>`
    : `<input id="teamF_${key}" type="${type}"${dir} value="${esc(value || "")}">`;
  return `<label class="field${wide}"><span>${esc(label)}</span>${input}</label>`;
}
function renderTeamPerson(person, moveFocus = true) {
  $("teamHome").hidden = true;
  $("teamGroupDetail").hidden = true;
  $("teamPersonDetail").hidden = false;
  $("teamContactCard").hidden = false;
  $("teamCrumbs").innerHTML =
    `Eduneers Team ← Group ${esc(state.currentTeamGroup || "?")} ← <b>${esc(person.name)}</b>`;
  $("teamPersonTitle").textContent = person.name;
  const phones = phoneNumbers(person.phone);
  $("teamContact").innerHTML = `
    <div class="person-head big">${avatarHtml(person,84)}${person.photo ? `<a href="${esc(person.photo)}" target="_blank" rel="noreferrer">فتح الصورة الشخصية</a>` : ""}</div>
    ${phones.length ? "" : '<p class="hint">مفيش رقم موبايل مسجل.</p>'}
    <dl class="kv">
      <dt>كان في جروب</dt><dd>Group ${esc(person.group || "غير معروف")}</dd>
      ${person.university ? `<dt>الجامعة</dt><dd>${esc(person.university)}</dd>` : ""}
      ${person.gradYear ? `<dt>سنة التخرج</dt><dd>${esc(person.gradYear)}</dd>` : ""}
      ${person.email ? `<dt>الإيميل</dt><dd><a href="mailto:${esc(person.email)}">${esc(person.email)}</a></dd>` : ""}
      ${person.top10 ? `<dt>من الأوائل</dt><dd>${esc(person.top10)}${person.rank ? " — الترتيب: " + esc(person.rank) : ""}</dd>` : ""}
      ${person.photo ? `<dt>الصورة</dt><dd><a href="${esc(person.photo)}">فتح الصورة الشخصية</a></dd>` : ""}
    </dl>`;
  hydratePhotos($("teamContact"));
  $("teamActions").innerHTML = phones.map((phone) => `
    <div class="phone-actions">
      <div class="phone-line">${esc(phone)}</div>
      <div class="contact-actions">
        <a class="btn primary" href="https://wa.me/${waNumber(phone)}">واتساب</a>
        <a class="btn" href="tel:${esc(phone.replace(/\s/g, ""))}">اتصال</a>
        <button class="btn ghost" type="button" data-team-copy="${esc(phone)}">نسخ الرقم</button>
        ${person.email ? `<a class="btn ghost" href="mailto:${esc(person.email)}">إيميل</a>` : ""}
      </div>
    </div>`).join("");
  $("teamActions").querySelectorAll("[data-team-copy]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.teamCopy);
        showOk("اتنسخ الرقم ✅");
      } catch (e) {
        showError("المتصفح منع النسخ. انسخه يدوي: " + btn.dataset.teamCopy);
      }
    }));
  const more = [
    ["موقف التجنيد", person.military], ["أنشطة تطوعية", person.volunteer],
    ["ليه عايز ينضم", person.why], ["المؤهلات", person.qualifications],
    ["وقت التقديم", person.timestamp],
  ].filter(([, v]) => v);
  $("toggleTeamMore").hidden = !more.length;
  $("teamMore").hidden = true;
  $("toggleTeamMore").textContent = "إظهار باقي البيانات";
  $("toggleTeamMore").setAttribute("aria-expanded", "false");
  $("teamMore").innerHTML = `<dl class="kv">${more.map(([k, v]) =>
    `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  $("teamFormTitle").textContent = "تعديل المتقدم";
  $("teamFormFields").innerHTML =
    TEAM_FIELDS.map((f) => teamFieldInput(f, person[f[0]])).join("");
  $("deleteTeamBtn").hidden = false;
  $("deleteTeamBox").hidden = true;
  $("deleteTeamConfirm").value = "";
  $("deleteTeamLabel").textContent =
    `للحذف اكتب اسم المتقدم بالظبط: «${person.name}»`;
  $("deleteTeamConfirmBtn").disabled = true;
  if (moveFocus) focusHeading("teamPersonTitle");
}
$("toggleTeamMore").addEventListener("click", () => {
  const box = $("teamMore");
  box.hidden = !box.hidden;
  $("toggleTeamMore").setAttribute("aria-expanded", box.hidden ? "false" : "true");
  $("toggleTeamMore").textContent = box.hidden
    ? "إظهار باقي البيانات" : "إخفاء باقي البيانات";
});
$("addTeamBtn").addEventListener("click", () => {
  state.currentTeamRow = null;
  navPush({ ed: "dash", view: "app", tab: "team", layer: "teamAdd" });
  $("teamHome").hidden = true;
  $("teamGroupDetail").hidden = true;
  $("teamPersonDetail").hidden = false;
  $("teamContactCard").hidden = true;
  $("teamCrumbs").innerHTML = "Eduneers Team ← <b>متقدم جديد</b>";
  $("teamFormTitle").textContent = "إضافة متقدم";
  $("teamFormFields").innerHTML =
    TEAM_FIELDS.map((f) => teamFieldInput(f, "")).join("");
  $("deleteTeamBtn").hidden = true;
  $("deleteTeamBox").hidden = true;
  $("editTeamForm").hidden = false;
  $("toggleEditTeam").textContent = "إخفاء التعديل";
  $("toggleEditTeam").setAttribute("aria-expanded", "true");
  const nameInput = $("teamF_name");
  if (nameInput) nameInput.focus();
});
$("toggleEditTeam").addEventListener("click", () => {
  const form = $("editTeamForm");
  form.hidden = !form.hidden;
  $("toggleEditTeam").setAttribute("aria-expanded", form.hidden ? "false" : "true");
  if (!form.hidden) { const el = $("teamF_name"); if (el) el.focus(); }
  $("toggleEditTeam").textContent = form.hidden ? "إظهار التعديل" : "إخفاء التعديل";
});
$("editTeamForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { row: state.currentTeamRow || 0 };
  TEAM_FIELDS.forEach(([key]) => {
    const el = $("teamF_" + key);
    payload[key] = el ? el.value.trim() : "";
  });
  try {
    const data = await api("dashTeamSave", payload);
    const saved = (data.team || []).find((p) =>
      payload.row ? p.row === payload.row : p.name === payload.name);
    applyTeamData(data);
    if (saved) openTeamPerson(saved.row);
    showOk("اتحفظ المتقدم في الشيت واتأكدت القراءة ✅");
  } catch (err) { showError(err.message); }
});
$("deleteTeamBtn").addEventListener("click", () => {
  $("deleteTeamBox").hidden = false;
  $("deleteTeamConfirm").focus();
});
$("deleteTeamConfirm").addEventListener("input", () => {
  const person = state.team.find((p) => p.row === state.currentTeamRow);
  $("deleteTeamConfirmBtn").disabled =
    !person || $("deleteTeamConfirm").value.trim() !== person.name;
});
$("deleteTeamCancelBtn").addEventListener("click", () => {
  $("deleteTeamBox").hidden = true;
  $("deleteTeamConfirm").value = "";
  $("deleteTeamConfirmBtn").disabled = true;
  $("deleteTeamBtn").focus();
});
$("deleteTeamConfirmBtn").addEventListener("click", async () => {
  try {
    const data = await api("dashTeamDelete", {
      row: state.currentTeamRow,
      confirmName: $("deleteTeamConfirm").value.trim(),
    });
    state.currentTeamRow = null;
    applyTeamData(data);
    if (state.currentTeamGroup) {
      renderTeamGroup(state.currentTeamGroup);
      navReplace({ ed: "dash", view: "app", tab: "team", layer: "teamGroup",
        group: state.currentTeamGroup });
    }
    showOk("اتحذف المتقدم من الشيت ✅");
  } catch (err) { showError(err.message); }
});

/* ---------- البداية ---------- */
if (backendUrl()) restoreOrLogin();
else openSetup(false);

/* قائمة المنصة الجانبية */
const menuBtn = document.getElementById('menuBtn');
if (menuBtn) {
  const openSidebar = () => {
    openSidebarDom();
    if (navCur && !navCur.sidebar) navPush({ ...navCur, sidebar: true });
    document.getElementById('sidebarClose').focus();
  };
  menuBtn.onclick = openSidebar;
  const closeSidebar = () => {
    if (navCur && navCur.sidebar && navCur.depth > 0) { history.back(); return; }
    closeSidebarDom();
    menuBtn.focus();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.getElementById('sidebar').hidden) closeSidebar();
  });
  document.getElementById('sidebarClose').onclick = closeSidebar;
  document.getElementById('sidebarOverlay').onclick = closeSidebar;
}

/* تزامن فوري للدخول والخروج بين مواقع Eduneers كلها */
window.addEventListener('storage', (e) => {
  if (THEME_KEYS.includes(e.key) && (e.newValue === "light" || e.newValue === "dark")) {
    applyTheme(e.newValue, false);
    return;
  }
  if (e.key === SESSION_KEY) {
    /* مزامنة بين تابات الداش بورد نفسها بس. */
    const next = readOwnSession();
    if (next === (state.sessionToken || null)) return;
    if (next) { state.sessionToken = next; state.ownSession = true; restoreOrLogin(); }
    else if (state.me && state.ownSession) {
      forceOut("اتسجل خروجك من تاب داش بورد تانية، فخرجت من هنا كمان.");
    }
    return;
  }
  if (e.key !== SHARED_SESSION_KEY) return;
  /* جلسة خاصة شغالة: أي تغيير في المفتاح المشترك (موقع شقيق على
     Backend قديم رفض جلستنا أو خرج) ما يخرّجناش من هنا. */
  if (state.ownSession && state.sessionToken) return;
  const next = e.newValue || null;
  if (next === (state.sessionToken || null)) return;
  if (next) restoreOrLogin();
  else if (state.me) forceOut("اتسجل خروجك من موقع Eduneers تاني، فخرجت من هنا كمان.");
});
/* eduneers_shared_session_sync */
