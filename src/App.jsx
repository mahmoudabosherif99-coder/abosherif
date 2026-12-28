import React, { useState, useEffect, useRef } from "react";
import { PHOTOS } from "./assets";
const ph = (n) => PHOTOS[n] || "/farm-photos/" + n;

// ========== CONSTANTS ==========
const SITES = [
  { id: "qatour", name: "عنبر قطور", barns: ["عنبر 1"] },
  { id: "sayari", name: "مزرعة العزبة", barns: ["عنبر 1", "عنبر 2", "عنبر 3"] },
  { id: "elwad", name: "مزرعة الوادي", barns: ["عنبر 1", "عنبر 2", "عنبر 3", "عنبر 4"] },
  { id: "taha", name: "عنبر طه", barns: ["عنبر 1", "عنبر 2", "عنبر 3", "عنبر 4"] },
];

// سلالات الدواجن الثابتة المتاحة عند بدء الدورة
const BREEDS = ["اربو", "كب", "هابرد", "اڤين", "روص", "IR"];

// معامل الوزن المتوقع لكل سلالة ولكل أسبوع (الوزن المتوقع = وزن الاستلام × المعامل)
const BREED_WEIGHT_MULTIPLIERS = {
  "كب": { 1: 4.8, 2: 13.6, 3: 26.6, 4: 42.5, 5: 60 },
  "اربو": { 1: 4.75, 2: 12, 3: 22.9, 4: 36.6, 5: 52 },
};
// المعامل بيمثل الوزن في نهاية كل أسبوع (يوم 7، 14، 21، 28، 35)
// للأيام اللي في النص، بنحسب الوزن بالتدريج بين نهاية الأسبوع اللي فات ونهاية الأسبوع الجاي
const breedExpectedWeight = (breed, ageDays, receiveWeight) => {
  const table = BREED_WEIGHT_MULTIPLIERS[breed];
  const day = num(ageDays);
  if (!table || !day || !receiveWeight) return null;
  const lastWeek = Math.max(...Object.keys(table).map(Number));
  if (day > lastWeek * 7) return null;
  const w0 = Math.floor(day / 7);
  const m0 = w0 === 0 ? 1 : table[w0];
  const m1 = table[w0 + 1] ?? table[w0];
  const mult = m0 + (m1 - m0) * ((day - w0 * 7) / 7);
  return num(receiveWeight) * mult;
};

const SUPA_URL = "https://devxozrfoxvypllmhijj.supabase.co";
const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRldnhvenJmb3h2eXBsbG1oaWpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyMTA1NzgsImV4cCI6MjA5Njc4NjU3OH0.JnYQyOnYf501SjkNtMBp1GGyLhtQQ8gAY6ElXnjrVRk";
const SUPA_HDR = { "apikey": SUPA_KEY, "Authorization": `Bearer ${SUPA_KEY}`, "Content-Type": "application/json" };

// ========== DATA HELPERS ==========
const num = (v) => parseFloat(v) || 0;
const genId = () => Math.random().toString(36).slice(2, 9);

const emptyShift = () => ({ mortality: "", feed: "" });
const emptySession = (barnName) => ({
  barnName, startDate: "", birdCount: "", active: true,
  dailyRecords: [], weeklyWeights: [],
});

const makeEmpty = () => {
  const sites = {};
  SITES.forEach(s => {
    sites[s.id] = { sessions: {}, archive: [], feedStore: { received: [], dispatched: [], returned: [] }, medStore: { received: [], returned: [] }, gasStore: { received: [] }, injections: [] };
    s.barns.forEach(b => { sites[s.id].sessions[b] = null; });
  });
  return { sites };
};

// المواقع اللي المدير ضافها من الإعدادات بيتم مزامنتها هنا مع قائمة SITES الأساسية
const syncCustomSites = (d) => {
  (d?.customSites || []).forEach(cs => {
    if (cs?.id && !SITES.find(s => s.id === cs.id)) SITES.push(cs);
  });
  // الأسماء الجديدة اللي المدير غيّرها للمواقع
  Object.entries(d?.siteNames || {}).forEach(([siteId, name]) => {
    const s = SITES.find(x => x.id === siteId);
    if (s && name) s.name = name;
  });
  // العنابر اللي اتضافت بعدين لأي موقع (سواء موقع أساسي أو مُضاف) بتتزامن هنا
  Object.entries(d?.extraBarns || {}).forEach(([siteId, barns]) => {
    const s = SITES.find(x => x.id === siteId);
    if (s && Array.isArray(barns)) {
      barns.forEach(b => { if (!s.barns.includes(b)) s.barns.push(b); });
    }
  });
};

const mergeData = (d) => {
  syncCustomSites(d);
  const empty = makeEmpty();
  if (!d || !d.sites) return empty;
  SITES.forEach(site => {
    if (!d.sites[site.id]) { d.sites[site.id] = empty.sites[site.id]; return; }
    site.barns.forEach(b => { if (!(b in d.sites[site.id].sessions)) d.sites[site.id].sessions[b] = null; });
    if (!d.sites[site.id].feedStore) d.sites[site.id].feedStore = { received: [], dispatched: [], returned: [] };
    if (!d.sites[site.id].feedStore.returned) d.sites[site.id].feedStore.returned = [];
    if (!d.sites[site.id].archive) d.sites[site.id].archive = [];
    if (!d.sites[site.id].medStore || Array.isArray(d.sites[site.id].medStore)) d.sites[site.id].medStore = { received: [], returned: [] };
    if (!d.sites[site.id].medStore.received) d.sites[site.id].medStore.received = [];
    if (!d.sites[site.id].medStore.returned) d.sites[site.id].medStore.returned = [];
    if (!d.sites[site.id].gasStore) d.sites[site.id].gasStore = { received: [] };
    if (!d.sites[site.id].gasStore.received) d.sites[site.id].gasStore.received = [];
    if (!d.sites[site.id].injections) d.sites[site.id].injections = [];
  });
  return d;
};

const calcDayStats = (r) => ({
  mortality: num(r.night.mortality) + num(r.day.mortality),
  feed: num(r.night.feed) + num(r.day.feed),
});

const calcAge = (startDate, endDate) => {
  if (!startDate) return 0;
  const end = endDate ? new Date(endDate) : new Date();
  return Math.floor((end - new Date(startDate)) / 86400000);
};

const calcFCR = (totalFeed, avgWeightG, birds) => {
  if (!avgWeightG || !birds || !totalFeed) return "-";
  const meat = (num(avgWeightG) / 1000) * num(birds);
  return meat ? (totalFeed / meat).toFixed(2) : "-";
};

// ========== ALERTS ==========
// يفحص كل المواقع والعنابر النشطة ويطلع إنذارات: ارتفاع نسبة النافق اليومي، أو انخفاض العلف عن متوسط آخر 3 أيام
// يفحص هل المستخدم مسموح له بمشاهدة عنبر معين (تحصيص أدق من allowed_sites)
// لو allowed_barns فيها تحديد لموقع معين، بيتقيد بيه؛ لو مفيش تحديد، بيرجع لصلاحية الموقع كاملة (توافق مع الإعداد القديم)
const userCanSeeBarn = (user, siteId, barn) => {
  if (!user) return false;
  if (user.role === "admin") return true;
  const ab = user.allowed_barns || {};
  if (Array.isArray(ab[siteId]) && ab[siteId].length > 0) return ab[siteId].includes(barn);
  const allowedSites = user.allowed_sites || [];
  return allowedSites.length === 0 || allowedSites.includes(siteId);
};

const getFarmAlerts = (data) => {
  const alerts = [];
  SITES.forEach(site => {
    const siteData = data?.sites?.[site.id];
    if (!siteData) return;
    site.barns.forEach(barn => {
      const session = siteData.sessions?.[barn];
      if (!session) return;
      const recs = [...(session.dailyRecords || [])].sort((a, b) => a.date > b.date ? 1 : -1);
      if (recs.length === 0) return;
      const birdCount = num(session.birdCount);
      const last = recs[recs.length - 1];
      const lastStats = calcDayStats(last);

      // لو عدى على تاريخ آخر تسجيل أكتر من 24 ساعة، التنبيه يتمسح تلقائي ومنعرضوش تاني
      const hoursSinceLast = (new Date() - new Date(last.date)) / 3600000;
      if (hoursSinceLast > 24) return;

      // 1) إنذار لو نافق اليوم (آخر تسجيل) تعدى 1 في الألف (0.1%) من إجمالي طيور العنبر
      if (birdCount > 0) {
        const dayMortRate = (lastStats.mortality / birdCount) * 100;
        if (dayMortRate > 0.1) {
          alerts.push({ siteName: site.name, siteId: site.id, barn, type: "mortality", message: `نافق يوم ${last.date} كان ${lastStats.mortality} طائر — بمعدل ${dayMortRate.toFixed(2)}% (تعدى حد 1 في الألف من إجمالي طيور العنبر)` });
        }
      }

      // 2) إنذار انخفاض العلف مقارنة بمتوسط آخر 3 أيام السابقة
      if (recs.length >= 4) {
        const prev3 = recs.slice(-4, -1);
        const avgPrev3 = prev3.reduce((s, r) => s + calcDayStats(r).feed, 0) / prev3.length;
        if (avgPrev3 > 0 && lastStats.feed < avgPrev3) {
          const dropPct = (((avgPrev3 - lastStats.feed) / avgPrev3) * 100).toFixed(0);
          alerts.push({ siteName: site.name, siteId: site.id, barn, type: "feed", message: `العلف في ${last.date} (${lastStats.feed.toFixed(0)} كجم) أقل من متوسط آخر 3 أيام (${avgPrev3.toFixed(0)} كجم) بنسبة ${dropPct}%` });
        }
      }
    });
  });
  return alerts;
};

// يدمج مصفوفات من نفس النوع من عنابر مختلفة بدون تكرار (بالاعتماد على id) — يُستخدم لعرض مخزن موحد لكل دورة
const mergeById = (...arrays) => {
  const map = new Map();
  arrays.flat().forEach(item => { if (item && item.id != null) map.set(item.id, item); });
  return [...map.values()];
};

// ========== SUPABASE ==========
const supaCall = async (path, query = "", method = "GET", body = null, prefer = "") => {
  try {
    const h = { ...SUPA_HDR };
    if (prefer) h["Prefer"] = prefer;
    const url = `${SUPA_URL}/rest/v1/${path}${query ? "?" + query : ""}`;
    const res = await fetch(url, { method, headers: h, body: body ? JSON.stringify(body) : null, cache: "no-store" });
    if (!res.ok) return null;
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  } catch { return null; }
};

// آخر وقت تحديث اتزامن مع السيرفر (من حفظنا أو من تحميلنا) — بنستخدمه لاكتشاف تعديلات الأجهزة التانية
let lastSyncedAt = 0;

const saveToSupa = async (data) => {
  try {
    const ts = new Date().toISOString();
    lastSyncedAt = new Date(ts).getTime();
    await fetch(`${SUPA_URL}/rest/v1/farm_data`, {
      method: "POST",
      headers: { ...SUPA_HDR, "Prefer": "resolution=merge-duplicates" },
      body: JSON.stringify({ id: "main", data, updated_at: ts })
    });
  } catch {}
};

const loadFromSupa = async () => {
  try {
    const rows = await supaCall("farm_data", "id=eq.main&select=*");
    if (rows?.[0]?.updated_at) lastSyncedAt = new Date(rows[0].updated_at).getTime();
    return rows?.[0]?.data || null;
  } catch { return null; }
};

// بيرجع البيانات الجديدة لو جهاز تاني عدّل بعد آخر مزامنة، وإلا null
const fetchIfRemoteChanged = async () => {
  try {
    const head = await supaCall("farm_data", "id=eq.main&select=updated_at");
    const ts = head?.[0]?.updated_at ? new Date(head[0].updated_at).getTime() : 0;
    if (!ts || ts <= lastSyncedAt) return null;
    const rows = await supaCall("farm_data", "id=eq.main&select=*");
    const row = rows?.[0];
    if (!row?.data) return null;
    lastSyncedAt = new Date(row.updated_at).getTime();
    return row.data;
  } catch { return null; }
};

const saveData = async (data) => {
  try { localStorage.setItem("poultry_data", JSON.stringify(data)); } catch {}
  await saveToSupa(data);
};

const loadSaved = async () => {
  try {
    const remote = await loadFromSupa();
    if (remote) { try { localStorage.setItem("poultry_data", JSON.stringify(remote)); } catch {} return mergeData(remote); }
  } catch {}
  try { const s = localStorage.getItem("poultry_data"); if (s) return mergeData(JSON.parse(s)); } catch {}
  return null;
};

const downloadBackup = (data) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `backup_${new Date().toISOString().split("T")[0]}.json`; a.click();
  URL.revokeObjectURL(url);
};

const restoreBackup = (file, onSuccess) => {
  const r = new FileReader();
  r.onload = async (e) => { try { const d = JSON.parse(e.target.result); await saveData(d); onSuccess(d); } catch { alert("ملف غلط!"); } };
  r.readAsText(file);
};

// ========== SUPABASE BACKUP ==========
const fetchBackups = async () => { try { return await supaCall("backups", "select=id,label,created_at&order=created_at.desc&limit=10") || []; } catch { return []; } };
const saveBackup = async (data, label) => { await supaCall("backups", "", "POST", { data, label: label || `نسخة ${new Date().toLocaleString("ar-EG")}` }); };
const restoreBackupById = async (id) => { try { const rows = await supaCall("backups", `id=eq.${id}&select=data`); return rows?.[0]?.data || null; } catch { return null; } };
const deleteBackupById = async (id) => { await supaCall("backups", `id=eq.${id}`, "DELETE"); };

// ========== SUPABASE USERS ==========
const fetchUsers = async () => {
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/users?select=*`, { headers: SUPA_HDR });
    return await res.json() || [];
  } catch { return []; }
};
const createUser = async (u) => { try { await fetch(`${SUPA_URL}/rest/v1/users`, { method: "POST", headers: { ...SUPA_HDR, "Prefer": "return=representation" }, body: JSON.stringify(u) }); } catch {} };
const updateUser = async (id, u) => { try { await fetch(`${SUPA_URL}/rest/v1/users?id=eq.${id}`, { method: "PATCH", headers: SUPA_HDR, body: JSON.stringify(u) }); } catch {} };
const deleteUser = async (id) => { try { await fetch(`${SUPA_URL}/rest/v1/users?id=eq.${id}`, { method: "DELETE", headers: SUPA_HDR }); } catch {} };

// ========== الإشعارات (Web Push) ==========
// بيوصل إشعار لكل أجهزة المستخدمين اللي فعّلوا الإشعارات، حتى لو البرنامج مقفول تماماً على أجهزتهم
const VAPID_PUBLIC_KEY = "BK_kuuSTp45LjleDMwIHkmTemFEZ9J5HeTPppAVHwQSKOklGMyyJGea0St4gelaPdxnFy5QwcRm6wIwtN2h9Jzg";

const urlBase64ToUint8Array = (base64String) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

const registerSW = async () => {
  if (!("serviceWorker" in navigator)) return null;
  try { return await navigator.serviceWorker.register("/sw.js"); } catch { return null; }
};

const getNotifStatus = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

// يفعّل الإشعارات على الجهاز الحالي ويربطه بحساب المستخدم في قاعدة البيانات
const enablePush = async (userId) => {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
    return { ok: false, err: "الجهاز أو المتصفح ده مش بيدعم الإشعارات" };
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return { ok: false, err: "لازم توافق على إذن الإشعارات من المتصفح" };
    const reg = await registerSW();
    if (!reg) return { ok: false, err: "تعذر تسجيل خدمة الإشعارات" };
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
    }
    const json = sub.toJSON();
    await fetch(`${SUPA_URL}/rest/v1/push_subscriptions`, {
      method: "POST",
      headers: { ...SUPA_HDR, "Prefer": "resolution=merge-duplicates" },
      body: JSON.stringify({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, user_id: userId, updated_at: new Date().toISOString() }),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, err: "حصلت مشكلة أثناء تفعيل الإشعارات" };
  }
};

// يوقف الإشعارات على الجهاز الحالي بس
const disablePush = async () => {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await fetch(`${SUPA_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, { method: "DELETE", headers: SUPA_HDR });
      await sub.unsubscribe();
    }
  } catch {}
};

// يبعث إشعار لكل المستخدمين اللي مفعّلين الإشعارات (غير اللي بعت هو نفسه، اختياري)
const notifyAll = async (title, body, excludeUserId, onlyBarn) => {
  try {
    await fetch("/api/send-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body, excludeUserId, onlyBarn }),
    });
  } catch {}
};

// بيقارن نسخة البيانات القديمة بالجديدة عشان يعرف "الحاجة اللي اتسجلت فعلاً" ويكتب إشعار مفهوم عنها
const describeChange = (oldD, newD) => {
  try {
    const oldSites = oldD?.sites || {};
    const newSites = newD?.sites || {};
    for (const siteId of Object.keys(newSites)) {
      const os = oldSites[siteId] || {};
      const ns = newSites[siteId] || {};
      const site = SITES.find((s) => s.id === siteId);
      const siteName = site?.name || "موقع";

      const barns = Object.keys(ns.sessions || {});
      for (const b of barns) {
        const oldSess = os.sessions?.[b];
        const newSess = ns.sessions?.[b];
        if (!oldSess && newSess) return { title: "🐣 بدء دورة جديدة", body: `${siteName} — ${b}` };
        if (oldSess && newSess) {
          if ((newSess.dailyRecords || []).length > (oldSess.dailyRecords || []).length) {
            return { title: "📝 تسجيل يومية جديد", body: `${siteName} — ${b}` };
          }
          if ((newSess.weeklyWeights || []).length > (oldSess.weeklyWeights || []).length) {
            return { title: "⚖️ وزن أسبوعي جديد", body: `${siteName} — ${b}` };
          }
        }
      }

      for (const k of ["received", "dispatched", "returned"]) {
        if ((ns.feedStore?.[k] || []).length > (os.feedStore?.[k] || []).length) {
          return { title: "🌾 حركة جديدة في مخزن العلف", body: siteName };
        }
      }
      for (const k of ["received", "returned"]) {
        if ((ns.medStore?.[k] || []).length > (os.medStore?.[k] || []).length) {
          return { title: "💊 حركة جديدة في مخزن الدواء", body: siteName };
        }
      }
      if ((ns.gasStore?.received || []).length > (os.gasStore?.received || []).length) {
        return { title: "🔥 حركة جديدة في خزان الجاز", body: siteName };
      }
      if ((ns.injections || []).length > (os.injections || []).length) {
        return { title: "💉 تسجيل حقن وتقطير جديد", body: siteName };
      }
    }
    if (Object.keys(newSites).length > Object.keys(oldSites).length) {
      return { title: "🏭 تم إضافة موقع جديد", body: "" };
    }
  } catch {}
  return null;
};

// ========== COLORS ==========
// هوية بصرية خضراء وبيضاء — أخضر غامق كلون أساسي مع لمسات ذهبية
// بدل الأزرق التقليدي، وألوان حالة مستوحاة من المزرعة (أخضر مرعى / أحمر طوب / تركواز حوض مياه)
const C = {
  bg: "#12311D", card: "#1A3F26", cardAlt: "#1D492C",
  accent: "#3BFF7C", accentD: "#1EA34A", accentL: "#9CFFBD",
  green: "#2EA84A", red: "#E5473A", blue: "#4A86D8", purple: "#B58CE0", orange: "#F0A030", gold: "#FFE53B",
  text: "#EEF8F1", muted: "#9FC2AB", border: "rgba(190,255,190,.28)", input: "#153A22",
};
// تحويل الكود اللوني السداسي لصيغة rgb عشان نقدر نستخدمه في rgba() بشفافية متغيرة
const hexToRgb = (hex) => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map(c => c + c).join("") : h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

// ========== CSS ==========
const css = `
@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Cairo',sans-serif;background:${C.bg};color:${C.text};direction:rtl;min-height:100vh}
::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-thumb{background:${C.border};border-radius:3px}
input,select,textarea{font-family:'Cairo',sans-serif;direction:rtl}

.topbar{background:linear-gradient(135deg,${C.accentD},${C.accent});border-bottom:3px solid ${C.gold};border-radius:0 0 26px 26px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;height:64px;position:sticky;top:0;z-index:100;box-shadow:0 6px 18px rgba(20,82,43,.28);color:#fff}
.topbar .btn-n{background:#fff;color:${C.accentL};border:none;border-radius:12px;padding:8px 12px;font-size:16px;box-shadow:0 2px 8px rgba(0,0,0,.18)}
.topbar .menu-btn{background:rgba(255,255,255,.16);border-radius:12px;color:#fff;width:40px;height:40px;display:flex;align-items:center;justify-content:center;padding:0}
.logo img{background:none;border-radius:50%;padding:0;width:46px !important;height:46px !important;object-fit:contain}
.logo{font-size:18px;font-weight:800;color:#fff;display:flex;align-items:center;gap:8px;letter-spacing:1.5px}
.logo-sub{font-size:10px;color:#E9D98A;font-weight:600}
@keyframes lgPop{0%{transform:scale(.2) rotate(-25deg);opacity:0}60%{transform:scale(1.12) rotate(6deg);opacity:1}100%{transform:scale(1) rotate(0)}}
@keyframes lgFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes lgRing{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.65);opacity:0}}
@keyframes lgUp{0%{transform:translateY(34px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes lgPanel{0%{transform:translateY(90px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes lgSheen{0%{left:-60%}55%,100%{left:130%}}
@keyframes lgFade{0%{opacity:0}100%{opacity:1}}
.lg-logo{animation:lgPop .9s cubic-bezier(.2,.9,.3,1.2) both,lgFloat 3.4s ease-in-out 1s infinite}
.lg-ring{position:absolute;inset:0;border-radius:50%;border:3px solid #FFE53B;animation:lgRing 2.2s ease-out .9s infinite}
.lg-panel{animation:lgPanel .75s cubic-bezier(.2,.8,.2,1) .15s both}
.lg-in{animation:lgUp .6s cubic-bezier(.2,.8,.2,1) both}
.lg-btn{position:relative;overflow:hidden}
.lg-btn::after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-60%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);animation:lgSheen 3s ease-in-out 1.6s infinite}
.app.home-dark .content > *{animation:lgUp .45s cubic-bezier(.2,.8,.2,1) backwards}
.app.home-dark .content > *:nth-child(2){animation-delay:.06s}
.app.home-dark .content > *:nth-child(3){animation-delay:.12s}
.app.home-dark .content > *:nth-child(4){animation-delay:.18s}
.app.home-dark .content > *:nth-child(5){animation-delay:.24s}
.app.home-dark .content > *:nth-child(n+6){animation-delay:.3s}
.app.home-dark .topbar{animation:lgFade .6s both}
@keyframes spOut{0%,82%{opacity:1}100%{opacity:0}}
@keyframes spBar{0%{width:0}100%{width:100%}}
@keyframes spLetter{0%{letter-spacing:12px;opacity:0}100%{letter-spacing:3px;opacity:1}}
@keyframes spGlow{0%,100%{box-shadow:0 0 22px rgba(255,229,59,.25)}50%{box-shadow:0 0 52px rgba(255,229,59,.65)}}
.sp-wrap{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:radial-gradient(circle at 50% 42%,#1c7a39 0%,#125428 45%,#0c2a17 100%);animation:spOut 2.3s ease-in-out both;overflow:hidden}
.sp-logo{position:relative;width:170px;height:170px;border-radius:50%;animation:lgPop 1s cubic-bezier(.2,.9,.3,1.2) .1s both,spGlow 1.6s ease-in-out 1s infinite}
.sp-logo img{width:100%;height:100%;border-radius:50%;border:4px solid #FFE53B;box-sizing:border-box;display:block}
.sp-r1,.sp-r2{position:absolute;inset:0;border-radius:50%;border:3px solid #FFE53B;opacity:0;animation:lgRing 1.8s ease-out 1s infinite}
.sp-r2{animation-delay:1.6s}
.sp-name{font-size:30px;font-weight:900;color:#fff;animation:lgUp .7s cubic-bezier(.2,.8,.2,1) 1s both}
.sp-sub{font-size:13px;font-weight:800;color:#FFE53B;animation:spLetter 1s ease-out 1.2s both}
.sp-bar{width:150px;height:5px;border-radius:5px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:10px;animation:lgFade .4s ease 1.2s both}
.sp-bar i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#FFF27A,#E6B800);animation:spBar 1.1s ease-in-out 1.2s both}
@media (prefers-reduced-motion:reduce){.sp-wrap,.sp-logo,.sp-r1,.sp-r2,.sp-name,.sp-sub,.sp-bar,.sp-bar i{animation:none !important}.sp-r1,.sp-r2{display:none}}
@media (prefers-reduced-motion:reduce){.lg-logo,.lg-ring,.lg-panel,.lg-in,.lg-btn::after,.app.home-dark .content > *{animation:none !important}}

.menu-btn{background:none;border:none;color:${C.text};font-size:22px;cursor:pointer;padding:4px 8px}

.main{display:flex;min-height:calc(100vh - 56px)}
.sidebar{width:240px;background:${C.card};border-left:1px solid ${C.border};padding:12px 0;flex-shrink:0;box-shadow:2px 0 8px rgba(${hexToRgb(C.text)},.04)}
.sec-lbl{padding:6px 14px;font-size:10px;color:${C.muted};font-weight:800;text-transform:uppercase;letter-spacing:1.5px;margin-top:8px}
.site-btn{width:100%;text-align:right;padding:10px 14px;background:none;border:none;color:${C.text};font-family:'Cairo',sans-serif;font-size:13px;font-weight:700;cursor:pointer;border-right:3px solid transparent;transition:all .2s;display:flex;align-items:center;gap:7px}
.site-btn:hover,.site-btn.active{background:${C.cardAlt};color:${C.accentL};border-right-color:${C.accent}}
.barn-btn{width:100%;text-align:right;padding:8px 14px 8px 28px;background:none;border:none;color:${C.muted};font-family:'Cairo',sans-serif;font-size:12px;font-weight:600;cursor:pointer;border-right:3px solid transparent;transition:all .2s;display:flex;align-items:center;gap:6px}
.barn-btn:hover{color:${C.text};background:rgba(${hexToRgb(C.accent)},.06)}
.barn-btn.active{color:${C.accentL};border-right-color:${C.accent};background:rgba(${hexToRgb(C.accent)},.1)}
.dot{width:7px;height:7px;border-radius:50%;background:${C.border};flex-shrink:0}
.dot.on{background:${C.green}}

.content{flex:1;padding:18px;overflow-y:auto}
.pg-title{font-size:18px;font-weight:900;color:${C.text};margin-bottom:3px;position:relative;padding-right:13px}
.pg-title::before{content:"";position:absolute;right:0;top:2px;bottom:2px;width:5px;border-radius:3px;background:linear-gradient(180deg,${C.accent},${C.green})}
.pg-sub{font-size:11px;color:${C.muted};margin-bottom:16px;font-weight:600;padding-right:13px}

.card{background:linear-gradient(160deg,#1D492C,#12391F);border:1.5px solid rgba(190,255,190,.4);border-radius:20px;padding:16px;margin-bottom:14px;box-shadow:0 10px 20px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.12)}
.card-t{font-size:13px;font-weight:800;color:${C.text};margin-bottom:12px;display:flex;align-items:center;gap:5px}

.btn{padding:8px 16px;border-radius:8px;border:none;font-family:'Cairo',sans-serif;font-size:12px;font-weight:700;cursor:pointer;transition:all .15s;display:inline-flex;align-items:center;gap:4px}
.btn:active{transform:scale(.96)}
.btn-p{background:linear-gradient(180deg,#FFF27A,#E6B800);color:#2a1b05;box-shadow:0 2px 8px rgba(${hexToRgb(C.accent)},.3)}.btn-p:hover{background:${C.accentD};box-shadow:0 3px 10px rgba(${hexToRgb(C.accent)},.4)}
.btn-s{background:${C.green};color:#fff;box-shadow:0 2px 8px rgba(${hexToRgb(C.green)},.28)}.btn-s:hover{filter:brightness(1.12)}
.btn-d{background:${C.red};color:#fff}.btn-d:hover{filter:brightness(1.12)}
.btn-n{background:${C.cardAlt};color:${C.text};border:1px solid ${C.border}}.btn-n:hover{border-color:${C.accent};color:${C.accentL}}
.btn-back{background:linear-gradient(180deg,#154d27,#0a2a14);color:#a8f0b4;border:1.5px solid #33c24d;box-shadow:0 2px 8px rgba(${hexToRgb(C.green)},.3)}.btn-back:hover{filter:brightness(1.1)}
.btn-w{background:rgba(${hexToRgb(C.orange)},.13);color:${C.orange};border:1px solid rgba(${hexToRgb(C.orange)},.4)}
.btn-sm{padding:5px 11px;font-size:11px}
.btn-xs{padding:3px 8px;font-size:11px}

.fg{display:flex;flex-direction:column;gap:4px}
.lbl{font-size:11px;color:${C.muted};font-weight:700;letter-spacing:.2px}
.inp{background:${C.input};border:1.5px solid ${C.border};border-radius:8px;padding:9px 11px;color:${C.text};font-family:'Cairo',sans-serif;font-size:13px;outline:none;transition:border .2s,background .2s;width:100%}
.inp:focus{border-color:#FFE53B;background:#12311D}
.inp option{background:#1A3F26;color:#EEF8F1}
.inp::placeholder{color:#6F967C}
@media (hover:none) and (pointer:coarse){input,select,textarea,.inp{font-size:16px !important}}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.g4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}

.shift-wrap{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.shift-box{background:${C.cardAlt};border-radius:10px;padding:13px;border:1px solid ${C.border}}
.dr-card .shift-box{background:${C.card};border-radius:18px;padding:13px;box-shadow:0 6px 16px rgba(${hexToRgb(C.accentD)},.12)}
.dr-card .shift-box .inp{text-align:center;font-size:18px;font-weight:900}
.dr-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.dr-stats .ds{background:rgba(255,255,255,.14);border-radius:12px;padding:8px 10px}
.dr-stats .ds .v{font-size:18px;font-weight:900;color:#fff}
.dr-stats .ds .l{font-size:10px;color:#CFE8D6;font-weight:700}
.shift-t{font-size:12px;font-weight:800;margin-bottom:10px}
.night{color:${C.purple}}.day{color:${C.orange}}

.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:14px}
.stat{background:${C.card};border-radius:10px;padding:12px;border:1px solid ${C.border};border-top:3px solid ${C.border};text-align:center;box-shadow:0 1px 4px rgba(${hexToRgb(C.text)},.04);transition:transform .15s,box-shadow .15s}
.stat:hover{transform:translateY(-2px);box-shadow:0 4px 10px rgba(${hexToRgb(C.text)},.08)}
.stat:has(.cg){border-top-color:${C.green}}
.stat:has(.cr){border-top-color:${C.red}}
.stat:has(.cy){border-top-color:${C.accent}}
.stat:has(.cb){border-top-color:${C.blue}}
.stat:has(.cp){border-top-color:${C.purple}}
.sv{font-size:20px;font-weight:900;letter-spacing:.2px}
.sl{font-size:11px;color:${C.muted};margin-top:3px;font-weight:700}
.cg{color:${C.green}}.cr{color:${C.red}}.cy{color:${C.accent}}.cb{color:${C.blue}}.cp{color:${C.purple}}

.tbl{width:100%;border-collapse:collapse;font-size:12px;border-radius:8px;overflow:hidden}
.tbl th{background:linear-gradient(180deg,#8a5a10,#5c3b08);color:#fff !important;padding:9px 8px;text-align:center;color:${C.text};font-weight:800;border-bottom:2px solid ${C.border}}
.tbl td{padding:8px 8px;text-align:center;border-bottom:1px solid ${C.border};color:${C.text}}
.tbl tr:nth-child(even) td{background:rgba(${hexToRgb(C.accent)},.025)}
.tbl tr:hover td{background:rgba(${hexToRgb(C.accent)},.06)}
.tbl-grid{border-collapse:collapse;border-radius:0;overflow:visible}
.tbl-grid th,.tbl-grid td{border:1px solid ${C.border};padding:7px 8px;text-align:center;vertical-align:middle}
.tbl-grid th{border-bottom:2px solid ${C.border}}
.tbl-grid .fit{width:1%;white-space:nowrap}
.tbl-grid .nm{text-align:right;font-weight:700;min-width:90px}
.tbl-grid .nt{min-width:70px;white-space:normal;word-break:break-word}

.tabs{display:flex;gap:8px;margin-bottom:14px;padding:4px 2px 8px;overflow-x:auto;flex-wrap:nowrap}
.tabs::-webkit-scrollbar{display:none}
.app.home-dark{background:#12311D}
.app.home-dark .topbar{background:linear-gradient(180deg,#0D2515,#12311D);border-bottom:2px solid #FFE53B;border-radius:0;box-shadow:none;height:72px}
.app.home-dark .topbar .logo{color:#fff}
.app.home-dark .topbar .logo-sub{color:#FFE53B;letter-spacing:2px}
.app.home-dark .topbar .menu-btn{background:#1A3F26;border:1.5px solid rgba(255,255,255,.18)}
.app.home-dark .topbar .btn-n{background:#1A3F26;color:#FFE53B;border:1.5px solid rgba(190,255,190,.5);box-shadow:none}
.app.home-dark .content{background:#12311D;padding:0 !important}
.app.home-dark.padded .content{padding:14px !important}
.app.home-dark .sidebar{background:linear-gradient(160deg,#1D492C,#12391F);border-left:1.5px solid rgba(190,255,190,.4)}
.app.home-dark .card{border-radius:22px;box-shadow:0 12px 24px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.14);border:1.5px solid rgba(190,255,190,.45)}
.app.home-dark .logo img{border:2px solid #FFE53B;border-radius:50%;background:transparent;padding:0;box-sizing:border-box;width:52px !important;height:52px !important}
.barn-actions .btn{background:linear-gradient(180deg,#2457b0,#0d2a5e);color:#fff;border:1.5px solid #4a86d8;border-radius:18px;font-size:14px;font-weight:900;padding:9px 6px;box-shadow:0 6px 12px rgba(0,0,0,.5),inset 0 2px 0 rgba(255,255,255,.3);flex:1;justify-content:center}
.barn-actions .btn-d{background:linear-gradient(180deg,#e0352b,#8a120c);border-color:#ff6b63}
.tab{padding:9px 16px;border-radius:20px;border:1.5px solid ${C.border};font-family:'Cairo',sans-serif;font-size:12px;font-weight:800;cursor:pointer;transition:all .2s;background:#fff;color:${C.accentL};white-space:nowrap;flex-shrink:0;box-shadow:0 3px 8px rgba(${hexToRgb(C.accentD)},.1)}
.tab.active{background:${C.accent};color:#fff;border-color:${C.accent};box-shadow:0 4px 12px rgba(${hexToRgb(C.accent)},.4)}
.app.home-dark .tab{background:linear-gradient(180deg,#176C33,#0F4923);color:#fff;border:1.5px solid rgba(120,230,157,.4);box-shadow:0 5px 10px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.2);font-size:13px;padding:10px 14px}
.app.home-dark .tab.active{background:linear-gradient(180deg,#FFF27A,#E6B800);color:#2a1b05;border-color:#FFE53B;box-shadow:0 6px 12px rgba(217,149,26,.45),inset 0 2px 0 rgba(255,255,255,.6)}

.badge{display:inline-block;padding:2px 8px;border-radius:16px;font-size:11px;font-weight:700;border:1px solid transparent}
.bg{background:rgba(${hexToRgb(C.green)},.12);color:${C.green};border-color:rgba(${hexToRgb(C.green)},.25)}
.br{background:rgba(${hexToRgb(C.red)},.12);color:${C.red};border-color:rgba(${hexToRgb(C.red)},.25)}
.by{background:rgba(${hexToRgb(C.accent)},.12);color:${C.accentL};border-color:rgba(${hexToRgb(C.accent)},.25)}
.bb{background:rgba(${hexToRgb(C.blue)},.12);color:${C.blue};border-color:rgba(${hexToRgb(C.blue)},.25)}

.alert{padding:10px 14px;border-radius:8px;font-size:12px;margin-bottom:12px;font-weight:700}
.alert-ok{background:rgba(${hexToRgb(C.green)},.1);border:1px solid rgba(${hexToRgb(C.green)},.3);color:${C.green}}
.alert-err{background:rgba(${hexToRgb(C.red)},.1);border:1px solid rgba(${hexToRgb(C.red)},.3);color:${C.red}}

.home-grid{display:flex;flex-direction:column;gap:16px}
.site-card{background:${C.card};border:1.5px solid ${C.border};border-radius:16px;padding:0;cursor:pointer;transition:all .25s;box-shadow:0 2px 9px rgba(${hexToRgb(C.text)},.07);overflow:hidden;display:flex;align-items:stretch;min-height:118px}
.site-card:hover{transform:translateY(-3px);box-shadow:0 10px 22px rgba(${hexToRgb(C.text)},.12)}
.site-card-body{flex:1;padding:14px 16px;display:flex;flex-direction:column;justify-content:center;min-width:0}
.site-card-title{font-weight:800;font-size:15px;display:flex;align-items:center;gap:6px}
.site-card-sub{display:flex;align-items:center;justify-content:space-between;margin-top:4px}
.site-card-sub-text{font-size:11.5px;color:${C.muted}}
.site-card-chevron{font-size:18px;color:${C.muted};opacity:.6}
.site-card-img{width:104px;flex:0 0 104px;position:relative;display:flex;align-items:center;justify-content:center;font-size:36px}
.site-card-img .emblem{position:absolute;bottom:8px;left:8px;width:30px;height:30px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 1px 6px rgba(${hexToRgb(C.text)},.3)}
.barn-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.btag{font-size:11px;padding:4px 11px 4px 8px;border-radius:20px;background:${C.cardAlt};color:${C.muted};border:1px solid ${C.border};font-weight:700;display:inline-flex;align-items:center;gap:5px}
.btag .dot{width:6px;height:6px;border-radius:50%;background:${C.muted};display:inline-block}
.btag.on{background:rgba(${hexToRgb(C.green)},.1);color:${C.green};border-color:rgba(${hexToRgb(C.green)},.3)}
.btag.on .dot{background:${C.green}}

.empty{text-align:center;padding:36px 20px;color:${C.muted};background:${C.cardAlt};border:1.5px dashed ${C.border};border-radius:14px}
.empty .ico{font-size:38px;margin-bottom:10px;opacity:.85}

.modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:500;display:flex;align-items:center;justify-content:center;padding:14px}
.modal{position:relative;background:linear-gradient(160deg,#1D492C,#12391F);border:1.5px solid rgba(190,255,190,.5);border-radius:22px;padding:22px;width:100%;max-width:420px;max-height:90vh;overflow-y:auto;box-shadow:0 16px 40px rgba(0,0,0,.7)}
.modal::before{content:"";position:absolute;top:0;left:0;right:0;height:5px;background:linear-gradient(90deg,#FFF27A,#E6B800);border-radius:22px 22px 0 0}
.modal-t{font-size:14px;font-weight:800;color:${C.accentL};margin-bottom:14px}

@media(max-width:700px){
  .sidebar{position:fixed;top:56px;right:-250px;width:240px;height:calc(100vh - 56px);z-index:300;transition:right .3s;overflow-y:auto}
  .sidebar.open{right:0}
  .content{padding:12px}
  .shift-wrap{grid-template-columns:1fr}
  .stats{grid-template-columns:repeat(2,1fr)}
  .tabs{width:100%}.tab{flex:1;text-align:center;font-size:11px;padding:6px 4px}
  .g2,.g3,.g4{grid-template-columns:1fr 1fr}
  .tbl{font-size:11px}.tbl th,.tbl td{padding:6px 4px}
  .sv{font-size:18px}
}
@media(min-width:701px){.menu-btn{display:none}}
`;

// ========== CONFIRM ==========
function Confirm({ msg, onOk, onCancel }) {
  return (
    <div className="modal-bg">
      <div className="modal" style={{ textAlign: "center", borderColor: C.red, maxWidth: 360 }}>
        <div style={{ fontSize: 30, marginBottom: 8 }}>⚠️</div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 18, lineHeight: 1.7 }}>{msg}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-n" style={{ flex: 1 }} onClick={onCancel}>إلغاء</button>
          <button className="btn btn-d" style={{ flex: 1 }} onClick={onOk}>تأكيد</button>
        </div>
      </div>
    </div>
  );
}

// ========== LOGIN ==========

// صوت الديك: بيشتغل من الملف public/rooster.mp3 (لو الملف مش موجود مفيش صوت). المتصفح بيمنع الصوت قبل أول لمسة، فلو اتمنع بيشتغل عند أول لمسة
let _roosterAudio = null, _roosterDone = false;
const playRooster = () => {
  if (_roosterDone) return;
  try {
    if (!_roosterAudio) { _roosterAudio = new Audio("/rooster.mp3"); _roosterAudio.preload = "auto"; _roosterAudio.volume = 0.9; }
    const a = _roosterAudio;
    const evs = ["pointerdown", "touchstart", "click", "keydown"];
    const arm = () => {
      const once = () => { evs.forEach(e => window.removeEventListener(e, once, true)); if (_roosterDone) return; a.play().then(() => { _roosterDone = true; }).catch(() => {}); };
      evs.forEach(e => window.addEventListener(e, once, true));
    };
    const p = a.play();
    if (p && p.then) p.then(() => { _roosterDone = true; }).catch(arm); else _roosterDone = true;
  } catch (e) {}
};

function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [splash, setSplash] = useState(true);
  useEffect(() => { playRooster(); const t = setTimeout(() => setSplash(false), 2300); return () => clearTimeout(t); }, []);

  const go = async () => {
    if (!username || !pass) return;
    setLoading(true); setErr("");
    try {
      const res = await fetch(`${SUPA_URL}/rest/v1/users?username=eq.${encodeURIComponent(username)}&select=*`, { headers: SUPA_HDR });
      const rows = await res.json();
      if (!rows || rows.length === 0 || rows[0].password !== pass) {
        setErr("اسم المستخدم أو كلمة المرور غلط!"); setLoading(false); return;
      }
      onLogin(rows[0]);
    } catch { setErr("مشكلة في الاتصال"); }
    setLoading(false);
  };

  const lblStyle = { display: "block", fontSize: 12, fontWeight: 800, color: C.muted, letterSpacing: .5, marginBottom: 8, textAlign: "right" };
  const inpStyle = { width: "100%", padding: "14px 16px", borderRadius: 16, border: "1.5px solid rgba(190,255,190,.5)", background: "linear-gradient(180deg,#13361F,#1C4A2B)", boxShadow: "inset 0 4px 10px rgba(0,0,0,.6)", fontSize: 14, color: "#fff", outline: "none", fontFamily: "Cairo" };

  if (splash) return (
    <div className="sp-wrap">
      <style>{css}</style>
      <div className="sp-logo"><div className="sp-r1" /><div className="sp-r2" /><img src="/logo-round.png" alt="مزارع أبوشريف" /></div>
      <div className="sp-name">مزارع أبوشريف</div>
      <div className="sp-sub">MAZARIE ABO SHERIF</div>
      <div className="sp-bar"><i /></div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: C.input }}>
      <style>{css}</style>

      {/* الجزء العلوي الغامق بلون البرنامج */}
      <div style={{
        background: "linear-gradient(180deg,#176C33 0%,#125428 50%,#12311D 100%)", borderBottom: "2px solid #FFE53B",
        minHeight: "34vh", display: "flex", alignItems: "center", justifyContent: "center", paddingTop: 30, paddingBottom: 60,
      }}>
        <div className="lg-logo" style={{ width: 118, height: 118, borderRadius: "50%", position: "relative", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 12px 30px rgba(0,0,0,.35)" }}>
          <div className="lg-ring" />
          <img src="/logo-round.png" alt="مزارع أبوشريف" style={{ width: 118, height: 118, objectFit: "contain", borderRadius: "50%", border: "3px solid #FFE53B", boxSizing: "border-box" }} onError={e => { e.target.style.display = 'none'; }} />
        </div>
      </div>

      {/* اللوحة الفاتحة بحواف دائرية */}
      <div className="lg-panel" style={{ flex: 1, background: C.input, borderRadius: "34px 34px 0 0", marginTop: -40, padding: "44px 26px 30px", boxShadow: "0 -4px 20px rgba(0,0,0,.4)", border: "1.5px solid rgba(190,255,190,.35)", borderBottom: "none" }}>
        <div style={{ maxWidth: 380, margin: "0 auto" }}>
          <div className="lg-in" style={{ animationDelay: ".45s", textAlign: "center", fontSize: 28, fontWeight: 900, color: C.accentL, marginBottom: 6 }}>تسجيل الدخول</div>
          <div className="lg-in" style={{ animationDelay: ".55s", textAlign: "center", fontSize: 14, color: C.muted, marginBottom: 30, lineHeight: 1.7 }}>دخول آمن لنظام إدارة مزارع أبوشريف</div>

          {err && <div className="alert alert-err" style={{ marginBottom: 14 }}>{err}</div>}

          <div className="lg-in" style={{ animationDelay: ".7s", marginBottom: 20 }}>
            <label style={lblStyle}>اسم المستخدم</label>
            <input style={inpStyle} placeholder="اسم المستخدم" value={username} onChange={e => setUsername(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} autoFocus />
          </div>
          <div className="lg-in" style={{ animationDelay: ".85s", marginBottom: 28 }}>
            <label style={lblStyle}>كلمة المرور</label>
            <input style={inpStyle} type="password" placeholder="كلمة المرور" value={pass} onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} />
          </div>

          <button className="lg-btn lg-in" onClick={go} disabled={loading} style={{
            animationDelay: "1s", width: "100%", padding: "15px", borderRadius: 14, border: "none", cursor: "pointer",
            background: "linear-gradient(180deg,#FFF27A,#E6B800)", color: "#2a1b05", fontSize: 16, fontWeight: 900, fontFamily: "Cairo",
            boxShadow: "0 8px 16px rgba(217,149,26,.45), inset 0 2px 0 rgba(255,255,255,.6), inset 0 -4px 8px rgba(130,70,0,.45)", opacity: loading ? .7 : 1,
          }}>{loading ? "جاري التحقق..." : "دخول"}</button>

          <div style={{ textAlign: "center", fontSize: 11, color: C.muted, marginTop: 22 }}>MAZARIE ABO SHERIF</div>
        </div>
      </div>
    </div>
  );
}

// يعرض أدوية اليوم مجمّعة حسب "الخلطة" — الأدوية اللي اتحطت مع بعض في نفس الخزان بتظهر جوا إطار واحد
const groupMedsByMix = (meds) => {
  const groups = [];
  (meds || []).forEach((m, i) => {
    const key = m.mixId || m.id || `solo-${i}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push({ m, i });
    else groups.push({ key, items: [{ m, i }] });
  });
  return groups;
};

function MedMixList({ meds, onRemove }) {
  return groupMedsByMix(meds).map((g, gi) => {
    const isMix = g.items.length > 1;
    return (
      <div key={g.key + gi} style={isMix ? { border: `1.5px dashed ${C.blue}`, borderRadius: 8, padding: "6px 6px 2px", marginTop: 8, background: `rgba(${hexToRgb(C.blue)},.05)` } : {}}>
        {isMix && <div style={{ fontSize: 10, fontWeight: 800, color: C.blue, marginBottom: 2 }}>🔗 على بعض في نفس الخزان</div>}
        {g.items.map(({ m, i }) => (
          <div key={m.id || i} style={{ display: "flex", gap: 8, padding: "5px 10px", background: C.input, borderRadius: 6, marginTop: isMix ? 4 : 6, marginBottom: isMix ? 4 : 0, fontSize: 11, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700 }}>💊 {m.name}</span>
            {m.conc && <span className="badge bb">🧪 {m.conc}</span>}
            {m.hours && <span className="badge by">⏱️ {m.hours} ساعة</span>}
            {onRemove && <button style={{ marginRight: "auto", background: "none", border: "none", color: C.red, cursor: "pointer", fontSize: 13 }} onClick={() => onRemove(i)}>✕</button>}
          </div>
        ))}
      </div>
    );
  });
}

// ========== DAILY TAB ==========
function DailyTab({ session, siteId, onUpdate, feedStore, medStore, onSaveRecord, onEditRecord, onDeleteRecord, isAdmin }) {
  const canEdit = !!onUpdate;
  const today = new Date().toISOString().split("T")[0];
  const hideFeed = siteId === "qatour"; // عنبر قطور: بدون تسجيل علف في الشفتين
  const [form, setForm] = useState({ id: genId(), date: today, night: emptyShift(), day: emptyShift(), medicines: [] });
  const [medForm, setMedForm] = useState({ name: "", hours: "", conc: "", withPrev: false });
  const [saved, setSaved] = useState(false);
  const [editRec, setEditRec] = useState(null);
  const [editMedForm, setEditMedForm] = useState({ name: "", hours: "", conc: "", withPrev: false });
  const [confirm, setConfirm] = useState(null);
  const [err, setErr] = useState("");
  const [editErr, setEditErr] = useState("");
  const [showMeds, setShowMeds] = useState(false);
  const [openRec, setOpenRec] = useState(null);
  const shiftFormDay = (n) => { const d = new Date(form.date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); setForm(p => ({ ...p, date: d.toISOString().split("T")[0] })); };

  const setShift = (s, f, v) => setForm(p => ({ ...p, [s]: { ...p[s], [f]: v } }));

  const addMed = () => {
    if (!medForm.name.trim()) return;
    setForm(p => {
      const prev = p.medicines[p.medicines.length - 1];
      const id = genId();
      const mixId = medForm.withPrev && prev ? (prev.mixId || prev.id) : id;
      const medicines = prev && medForm.withPrev && !prev.mixId ? p.medicines.map((m, j) => j === p.medicines.length - 1 ? { ...m, mixId } : m) : p.medicines;
      return { ...p, medicines: [...medicines, { id, mixId, name: medForm.name.trim(), hours: medForm.hours, conc: medForm.conc }] };
    });
    setMedForm(f => ({ name: "", hours: "", conc: "", withPrev: f.withPrev }));
  };

  const save = () => {
    if (!onSaveRecord) return;
    const result = onSaveRecord({ ...form });
    if (!result.ok) { setErr(result.err || "حدث خطأ"); setTimeout(() => setErr(""), 4000); return; }
    setSaved(true); setTimeout(() => setSaved(false), 2500);
    setForm({ id: genId(), date: today, night: emptyShift(), day: emptyShift(), medicines: [] });
  };

  const saveEdit = () => {
    if (!editRec) return;
    if (onEditRecord) {
      const result = onEditRecord(editRec.id, editRec);
      if (!result.ok) { setEditErr(result.err || "حدث خطأ"); setTimeout(() => setEditErr(""), 4000); return; }
    } else if (onUpdate) {
      onUpdate({ ...session, dailyRecords: session.dailyRecords.map(r => r.id === editRec.id ? editRec : r) });
    }
    setEditRec(null);
  };

  const addEditMed = () => {
    if (!editMedForm.name.trim()) return;
    setEditRec(p => {
      const list = p.medicines || [];
      const prev = list[list.length - 1];
      const id = genId();
      const mixId = editMedForm.withPrev && prev ? (prev.mixId || prev.id) : id;
      const medicines = prev && editMedForm.withPrev && !prev.mixId ? list.map((m, j) => j === list.length - 1 ? { ...m, mixId } : m) : list;
      return { ...p, medicines: [...medicines, { id, mixId, name: editMedForm.name.trim(), hours: editMedForm.hours, conc: editMedForm.conc }] };
    });
    setEditMedForm(f => ({ name: "", hours: "", conc: "", withPrev: f.withPrev }));
  };

  const deleteRec = (id) => {
    setConfirm({ msg: "هتمسح السجل اليومي ده؟ سيتم إرجاع العلف والدواء المسحوبين تلقائياً للمخزن.", fn: () => onDeleteRecord && onDeleteRecord(id) });
  };

  const tot = { mortality: num(form.night.mortality) + num(form.day.mortality), feed: num(form.night.feed) + num(form.day.feed) };
  const feedBalance = (feedStore?.received || []).reduce((s, r) => s + num(r.qty), 0) - (feedStore?.dispatched || []).reduce((s, r) => s + num(r.qty), 0) - (feedStore?.returned || []).reduce((s, r) => s + num(r.qty), 0);

  return (
    <div>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editRec && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل السجل — {editRec.date}</div>
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>تعديل كمية العلف هنا بيتحدث تلقائياً في مخزن العلف بتاع الموقع</div>
            {editErr && <div className="alert alert-err" style={{ marginBottom: 10 }}>⚠️ {editErr}</div>}
            <div className="shift-wrap">
              {["night", "day"].map(s => (
                <div className="shift-box" key={s}>
                  <div className={`shift-t ${s}`}>{s === "night" ? "🌙 ليل" : "☀️ نهار"}</div>
                  <div className="g2">
                    <div className="fg"><label className="lbl">نافق</label><input className="inp" type="number" value={editRec[s].mortality} onChange={e => setEditRec(p => ({ ...p, [s]: { ...p[s], mortality: e.target.value } }))} /></div>
                    {!hideFeed && <div className="fg"><label className="lbl">علف (كجم)</label><input className="inp" type="number" value={editRec[s].feed} onChange={e => setEditRec(p => ({ ...p, [s]: { ...p[s], feed: e.target.value } }))} /></div>}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 14 }}>
              <label className="lbl" style={{ display: "block", marginBottom: 6 }}>💊 أدوية اليوم ده</label>
              <div className="g3" style={{ marginBottom: 8 }}>
                <div className="fg"><input className="inp" placeholder="اسم الدواء" value={editMedForm.name} onChange={e => setEditMedForm(p => ({ ...p, name: e.target.value }))} onKeyDown={e => e.key === "Enter" && addEditMed()} /></div>
                <div className="fg"><input className="inp" placeholder="التركيز" value={editMedForm.conc} onChange={e => setEditMedForm(p => ({ ...p, conc: e.target.value }))} onKeyDown={e => e.key === "Enter" && addEditMed()} /></div>
                <div className="fg"><input className="inp" type="number" placeholder="عدد الساعات" value={editMedForm.hours} onChange={e => setEditMedForm(p => ({ ...p, hours: e.target.value }))} onKeyDown={e => e.key === "Enter" && addEditMed()} /></div>
              </div>
              {(editRec.medicines || []).length > 0 && (
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, marginBottom: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={editMedForm.withPrev} onChange={e => setEditMedForm(p => ({ ...p, withPrev: e.target.checked }))} />
                  🔗 الدواء ده على بعض مع اللي قبله (نفس الخزان)
                </label>
              )}
              <button className="btn btn-n btn-sm" onClick={addEditMed}>+ إضافة دواء</button>
              <MedMixList meds={editRec.medicines || []} onRemove={i => setEditRec(p => ({ ...p, medicines: p.medicines.filter((_, j) => j !== i) }))} />
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="btn btn-n" style={{ flex: 1 }} onClick={() => { setEditRec(null); setEditErr(""); }}>إلغاء</button>
              <button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button>
            </div>
          </div>
        </div>
      )}

      {saved && <div className="alert alert-ok">✅ تم الحفظ — تم خصم العلف والدواء من المخزن تلقائي</div>}
      {err && <div className="alert alert-err">⚠️ {err}</div>}
      {(() => {
        const GOLD = "#FFE53B", GOLD2 = "#E6B800";
        const BP = "linear-gradient(160deg,#176C33,#0F4923)";
        const fade = { WebkitMaskImage: "linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent)", maskImage: "linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent)" };
        const arrow = { width: 44, height: 44, borderRadius: "50%", border: `2px solid ${GOLD}`, background: "linear-gradient(180deg,#165029,#0F4923)", color: "#fff", fontSize: 22, fontWeight: 900, cursor: "pointer", flexShrink: 0, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
        const goldTab = (txt, img) => (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px 7px 30px", background: `linear-gradient(180deg,#FFF27A,${GOLD2})`, color: "#2a1b05", fontWeight: 900, fontSize: 16, borderRadius: "0 0 0 22px", boxShadow: "0 4px 8px rgba(0,0,0,.4)" }}>{txt}<img src={ph(img)} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /></div>
        );
        const blueTab = (txt, img) => (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px 6px 30px", background: "linear-gradient(180deg,#145F2D,#0F4923)", border: `1.5px solid ${GOLD}`, borderRadius: 18, color: "#fff", fontWeight: 900, fontSize: 16 }}>{txt}<img src={ph(img)} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} /></div>
        );
        const tileInputs = (sh) => (
          <div style={{ display: "grid", gridTemplateColumns: hideFeed ? "1fr" : "1fr 1fr", gap: 8, padding: "0 10px 12px" }}>
            {!hideFeed && (
              <div style={{ position: "relative", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "1.5px solid #5fe06f", borderRadius: 18, padding: "8px 8px", minHeight: 92, overflow: "hidden", boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 2px 0 rgba(255,255,255,.3)" }}>
                <img src={ph("b-sack.png")} alt="" style={{ position: "absolute", left: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
                <div style={{ position: "relative", textAlign: "center", paddingLeft: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>علف (كجم)</div>
                  <input type="number" placeholder="0" value={form[sh].feed} onChange={e => setShift(sh, "feed", e.target.value)} style={{ width: "70%", background: "transparent", border: "none", borderBottom: "1px solid rgba(255,255,255,.35)", outline: "none", textAlign: "center", color: "#fff", fontFamily: "Cairo", fontSize: 26, fontWeight: 900, padding: 0 }} />
                </div>
              </div>
            )}
            <div style={{ position: "relative", background: "linear-gradient(180deg,#d1281d,#7a0f09)", border: "1.5px solid #ff6b63", borderRadius: 18, padding: "8px 8px", minHeight: 92, overflow: "hidden", boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 2px 0 rgba(255,255,255,.3)" }}>
              <img src={ph("b-dead.png")} alt="" style={{ position: "absolute", right: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
              <div style={{ position: "relative", textAlign: "center", paddingRight: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>نافق</div>
                <input type="number" placeholder="0" value={form[sh].mortality} onChange={e => setShift(sh, "mortality", e.target.value)} style={{ width: "70%", background: "transparent", border: "none", borderBottom: "1px solid rgba(255,255,255,.35)", outline: "none", textAlign: "center", color: "#fff", fontFamily: "Cairo", fontSize: 26, fontWeight: 900, padding: 0 }} />
              </div>
            </div>
          </div>
        );
        const card = { background: BP, border: "1.5px solid rgba(190,255,190,.55)", borderRadius: 24, overflow: "hidden", marginBottom: 14, boxShadow: "0 12px 24px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)", color: "#fff" };
        const banner = (bg, h, children) => (
          <div style={{ position: "relative", height: h, background: "#0F4923", marginBottom: 6 }}>
            <img src={ph(bg)} alt="" style={{ position: "absolute", left: 0, top: 0, width: "75%", height: "100%", objectFit: "cover", ...fade }} />
            <div style={{ position: "absolute", right: 0, top: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, width: "66%" }}>{children}</div>
          </div>
        );
        const tile = (img, label, value, color) => (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#1B783A,#105627)", border: "1.5px solid rgba(120,230,157,.45)", borderRadius: 16, padding: "8px 10px", boxShadow: "0 5px 10px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}><div style={{ fontSize: 11.5, fontWeight: 700, color: "#E5F2E9", lineHeight: 1.3 }}>{label}</div><div style={{ fontSize: 22, fontWeight: 900, color: color || "#fff" }}>{value}</div></div>
            <img src={ph(img)} alt="" style={{ width: 44, height: 50, objectFit: "contain", flexShrink: 0 }} />
          </div>
        );
        const prevMort = (session.dailyRecords || []).filter(r => r.date < form.date).reduce((x, r) => x + calcDayStats(r).mortality, 0);
        const birdsToday = num(session.birdCount) - prevMort - num(tot.mortality);
        const avgG = feedPerBirdG(tot.feed, birdsToday);
        return (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "linear-gradient(180deg,#145F2D,#0F4923)", border: `1.5px solid ${GOLD}`, borderRadius: 40, padding: 8, marginBottom: 14, boxShadow: "0 8px 18px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
              <button onClick={() => shiftFormDay(-1)} aria-label="اليوم السابق" style={arrow}>→</button>
              <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  <input type="date" value={form.date} onChange={e => e.target.value && setForm(p => ({ ...p, date: e.target.value }))} style={{ width: 150, border: "none", background: "transparent", textAlign: "center", fontFamily: "Cairo", fontSize: 18, fontWeight: 900, color: "#fff", outline: "none", colorScheme: "dark" }} />
                  <img src={ph("d-cal.png")} alt="" style={{ width: 24, height: 26 }} />
                </div>
                <div style={{ fontSize: 12, color: GOLD, fontWeight: 800 }}>عمر الدورة: {session.startDate ? Math.floor((new Date(form.date) - new Date(session.startDate)) / 86400000) : "-"} يوم · {(session.dailyRecords || []).some(r => r.date === form.date) ? "متسجل قبل كده" : "لم يُسجل بعد"}</div>
              </div>
              <button onClick={() => shiftFormDay(1)} aria-label="اليوم التالي" style={arrow}>←</button>
            </div>

            <div style={card}>
              {banner("d-nightbg.jpg", 112, <>{goldTab("تسجيل يومي جديد", "b-t2.png")}<div style={{ marginRight: 8 }}>{blueTab("شفت الليل", "b-moon.png")}</div></>)}
              {tileInputs("night")}
            </div>
            <div style={card}>
              {banner("d-daybg.jpg", 62, <>{goldTab("شفت النهار", "b-sun.png")}</>)}
              {tileInputs("day")}
            </div>

            <div style={{ background: "linear-gradient(180deg,#FFF27A,#E6B800)", borderRadius: 26, padding: 3, marginBottom: 14, boxShadow: "0 12px 24px rgba(217,149,26,.3), 0 10px 20px rgba(0,0,0,.5)" }}>
              <div style={{ background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", borderRadius: 24, padding: "8px 10px 10px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 16, fontWeight: 900, color: "#fff", marginBottom: 8 }}>الإجمالي (يتحسب تلقائي)<img src={ph("d-bars.png")} alt="" style={{ width: 22, height: 26 }} /></div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {tile("d-chick.png", "إجمالي النافق", tot.mortality)}
                  {!hideFeed && tile("d-sack.png", "إجمالي العلف", `${tot.feed} كجم`)}
                  {!hideFeed && tile("d-silo.png", "رصيد المخزن المتاح", `${feedBalance.toFixed(0)} كجم`, feedBalance >= tot.feed ? "#fff" : "#FFB4AA")}
                  {!hideFeed && tile("d-feeder.png", "متوسط الاستهلاك للطائر اليوم", fmtG(avgG))}
                </div>
              </div>
            </div>

            <div onClick={() => setShowMeds(v => !v)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(180deg,#ffffff,#E6F2EA)", border: "1px solid #CFE4D6", borderRadius: 22, padding: "10px 14px", marginBottom: 12, cursor: "pointer", color: "#1A4C2B", boxShadow: "0 6px 12px rgba(0,0,0,.45)" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 900 }}><img src={ph("d-pill.png")} alt="" style={{ width: 26, height: 26 }} />الأدوية المستخدمة اليوم (اختياري){form.medicines.length > 0 ? ` · ${form.medicines.length}` : ""}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 900, color: "#1e8a3a" }}>{showMeds || form.medicines.length > 0 ? "▲" : "إضافة"}{!(showMeds || form.medicines.length > 0) && <img src={ph("d-plus.png")} alt="" style={{ width: 28, height: 28 }} />}</span>
            </div>
          </>
        );
      })()}
      {(showMeds || form.medicines.length > 0) && <div className="card" style={{ borderRadius: 20 }}>
        <div className="g3" style={{ marginBottom: 10 }}>
          <div className="fg">
            <label className="lbl">اسم الدواء المستخدم</label>
            <input className="inp" value={medForm.name} onChange={e => setMedForm(p => ({ ...p, name: e.target.value }))} onKeyDown={e => e.key === "Enter" && addMed()} placeholder="اكتب اسم الدواء" />
          </div>
          <div className="fg">
            <label className="lbl">التركيز</label>
            <input className="inp" value={medForm.conc} onChange={e => setMedForm(p => ({ ...p, conc: e.target.value }))} onKeyDown={e => e.key === "Enter" && addMed()} placeholder="مثال: 1 جم / لتر" />
          </div>
          <div className="fg">
            <label className="lbl">عدد الساعات</label>
            <input className="inp" type="number" value={medForm.hours} onChange={e => setMedForm(p => ({ ...p, hours: e.target.value }))} onKeyDown={e => e.key === "Enter" && addMed()} placeholder="مثال: 6" />
          </div>
        </div>
        {form.medicines.length > 0 && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginBottom: 8, cursor: "pointer" }}>
            <input type="checkbox" checked={medForm.withPrev} onChange={e => setMedForm(p => ({ ...p, withPrev: e.target.checked }))} />
            🔗 الدواء ده على بعض مع اللي قبله (نفس الخزان)
          </label>
        )}
        <button className="btn btn-n btn-sm" onClick={addMed}>+ إضافة دواء</button>
        <MedMixList meds={form.medicines} onRemove={i => setForm(p => ({ ...p, medicines: p.medicines.filter((_, j) => j !== i) }))} />
      </div>}

      {canEdit && <button onClick={save} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontFamily: "Cairo", fontSize: 18, fontWeight: 900, padding: "14px 24px", marginBottom: 18, borderRadius: 26, color: "#fff", cursor: "pointer", background: "linear-gradient(180deg,#145F2D,#0F4923)", border: "2px solid #FFE53B", boxShadow: "0 10px 20px rgba(0,0,0,.55), 0 0 14px rgba(190,255,190,.25), inset 0 1px 0 rgba(255,255,255,.2)" }}><img src={ph("d-print.png")} alt="" style={{ width: 30, height: 30 }} />حفظ تسجيل اليوم</button>}

      {session.dailyRecords.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "0 4px 10px" }}>
            <span style={{ fontSize: 14, fontWeight: 900, color: "#fff" }}>📋 السجلات السابقة</span>
            <span style={{ fontSize: 11, fontWeight: 800, background: C.cardAlt, color: C.accentL, borderRadius: 12, padding: "3px 10px" }}>{session.dailyRecords.length} يوم</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[...session.dailyRecords].sort((x, y) => (x.date < y.date ? 1 : -1)).map(r => {
              const st = calcDayStats(r);
              const age = session.startDate ? Math.floor((new Date(r.date) - new Date(session.startDate)) / 86400000) : "-";
              const open = openRec === r.id;
              const dayName = new Date(r.date + "T00:00:00Z").toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
              const birdsAt = num(session.birdCount) - (session.dailyRecords || []).filter(x => x.date <= r.date).reduce((q, x) => q + calcDayStats(x).mortality, 0);
              const g = feedPerBirdG(st.feed, birdsAt);
              const pill = (bg, col, t) => <span style={{ background: bg, color: col, borderRadius: 10, padding: "2px 9px", fontSize: 11, fontWeight: 800 }}>{t}</span>;
              return (
                <div key={r.id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: "10px 12px", boxShadow: `0 4px 12px rgba(${hexToRgb(C.accentD)},.08)` }}>
                  <div onClick={() => setOpenRec(open ? null : r.id)} style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                    <div style={{ width: 42, height: 42, borderRadius: "50%", background: open ? C.accent : C.cardAlt, color: open ? "#fff" : C.accentD, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, flexShrink: 0 }}>{age}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>{dayName}</div>
                      <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                        {pill("rgba(180,55,43,.12)", C.red, `نافق ${st.mortality}`)}
                        {!hideFeed && pill(C.cardAlt, C.accentD, `علف ${st.feed}`)}
                        {!hideFeed && g !== null && pill(C.input, C.muted, fmtG(g))}
                        {(r.medicines || []).length > 0 && pill(`rgba(${hexToRgb(C.purple)},.12)`, C.purple, `${r.medicines.length} 💊`)}
                      </div>
                    </div>
                    <span style={{ color: C.muted, fontSize: 12 }}>{open ? "▲" : "▼"}</span>
                  </div>
                  {open && (
                    <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, fontSize: 12 }}>
                        <div style={{ background: C.input, borderRadius: 12, padding: "8px 10px" }}><div style={{ color: C.muted, fontSize: 11 }}>🌙 الليل</div>نافق {r.night.mortality || 0}{!hideFeed && ` · علف ${r.night.feed || 0}`}</div>
                        <div style={{ background: C.input, borderRadius: 12, padding: "8px 10px" }}><div style={{ color: C.muted, fontSize: 11 }}>☀️ النهار</div>نافق {r.day.mortality || 0}{!hideFeed && ` · علف ${r.day.feed || 0}`}</div>
                      </div>
                      {(r.medicines || []).length > 0 && (
                        <div style={{ marginTop: 8, fontSize: 12, color: C.purple, fontWeight: 700 }}>💊 {r.medicines.map(m => m.name + (m.hours ? ` (${m.hours} س)` : "")).join(" ، ")}</div>
                      )}
                      {canEdit && (
                        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                          <button className="btn btn-n" style={{ flex: 1, justifyContent: "center" }} onClick={() => setEditRec({ ...r })}>✏️ تعديل</button>
                          {isAdmin && <button className="btn" style={{ flex: 1, justifyContent: "center", background: "rgba(180,55,43,.08)", color: C.red, border: `1px solid ${C.red}` }} onClick={() => deleteRec(r.id)}>🗑️ حذف</button>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ========== WEIGHT TAB ==========
// ========== WEIGHT TAB ==========
function WeightTab({ session, onUpdate, isAdmin, siteBreed, siteReceiveWeight }) {
  const canEdit = !!onUpdate;
  const [form, setForm] = useState({ age: "", sampleCount: "", totalWeight: "", note: "" });
  const [editW, setEditW] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const avg = form.sampleCount && form.totalWeight ? ((num(form.totalWeight) * 1000) / num(form.sampleCount)).toFixed(0) : "";
  const totalMort = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
  const remaining = num(session.birdCount) - totalMort;

  // يدعم السجلات القديمة اللي كانت مسجلة بالأسبوع بدل العمر
  const ageOf = (w) => w.age != null && w.age !== "" ? num(w.age) : (w.week != null ? num(w.week) * 7 : 0);

  const feedUpToAge = (ageDays) => {
    const start = new Date(session.startDate);
    return (session.dailyRecords || []).filter(r => (new Date(r.date) - start) / 86400000 <= ageDays).reduce((s, r) => s + calcDayStats(r).feed, 0);
  };

  const formFeedToAge = form.age ? feedUpToAge(num(form.age)) : 0;
  const formFcr = form.age && avg ? calcFCR(formFeedToAge, num(avg), remaining) : "-";
  const hasExpectedTable = !!BREED_WEIGHT_MULTIPLIERS[siteBreed];
  const formExpected = hasExpectedTable ? breedExpectedWeight(siteBreed, form.age, siteReceiveWeight) : null;

  const save = () => {
    if (!form.age || !form.sampleCount || !form.totalWeight || !onUpdate) return;
    const rec = { id: genId(), ...form, avgWeight: avg };
    onUpdate({ ...session, weeklyWeights: [...session.weeklyWeights, rec] });
    setSaved(true); setTimeout(() => setSaved(false), 2000);
    setForm({ age: "", sampleCount: "", totalWeight: "", note: "" });
  };

  const saveEdit = () => {
    if (!onUpdate || !editW) return;
    const newAvg = editW.sampleCount && editW.totalWeight ? ((num(editW.totalWeight) * 1000) / num(editW.sampleCount)).toFixed(0) : editW.avgWeight;
    onUpdate({ ...session, weeklyWeights: session.weeklyWeights.map(w => w.id === editW.id ? { ...editW, avgWeight: newAvg } : w) });
    setEditW(null);
  };

  return (
    <div>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editW && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل وزن عمر {ageOf(editW)} يوم</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">العمر (يوم)</label><input className="inp" type="number" value={editW.age ?? ""} onChange={e => setEditW(p => ({ ...p, age: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">عدد العينة</label><input className="inp" type="number" value={editW.sampleCount} onChange={e => setEditW(p => ({ ...p, sampleCount: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">إجمالي الوزن (كجم)</label><input className="inp" type="number" value={editW.totalWeight} onChange={e => setEditW(p => ({ ...p, totalWeight: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">ملاحظة</label><input className="inp" value={editW.note || ""} onChange={e => setEditW(p => ({ ...p, note: e.target.value }))} /></div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditW(null)}>إلغاء</button>
              <button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button>
            </div>
          </div>
        </div>
      )}
      {saved && <div className="alert alert-ok">✅ تم الحفظ</div>}
      {session.weeklyWeights.length > 0 && (() => {
        const lw = session.weeklyWeights[session.weeklyWeights.length - 1];
        const la = ageOf(lw);
        const ex = hasExpectedTable ? breedExpectedWeight(siteBreed, la, siteReceiveWeight) : null;
        const dif = ex != null ? num(lw.avgWeight) - ex : null;
        const GOLD = "#FFE53B";
        return (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              <div style={{ position: "relative", background: "linear-gradient(160deg,#178A3D,#0E5626)", border: "1.5px solid rgba(120,230,157,.6)", borderRadius: 24, padding: "10px 10px", minHeight: 140, overflow: "hidden", color: "#fff", boxShadow: "0 10px 20px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>


                <div style={{ position: "relative", textAlign: "center" }}>
                  <div style={{ fontSize: 12, fontWeight: 800 }}>آخر وزن (يوم {la})</div>
                  <div style={{ fontSize: 30, fontWeight: 900, color: GOLD, marginTop: 14, textShadow: "0 2px 8px rgba(190,255,190,.4)" }}>{lw.avgWeight} <span style={{ fontSize: 16 }}>جم</span></div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 6 }}><img src={ph("w-scale.png")} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} /><img src={ph("w-chick.png")} alt="" style={{ height: 62, objectFit: "contain" }} /></div>
              </div>
              <div style={{ position: "relative", background: "linear-gradient(160deg,#1f9a3a,#0a4a1a)", border: "1.5px solid #8ad43a", borderRadius: 24, padding: "10px 10px", minHeight: 140, overflow: "hidden", color: "#fff", boxShadow: "0 10px 20px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>


                <div style={{ position: "relative", textAlign: "center" }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>المتوقع</div>
                  <div style={{ fontSize: 30, fontWeight: 900, color: GOLD, marginTop: 4, textShadow: "0 2px 8px rgba(190,255,190,.4)" }}>{ex != null ? ex.toFixed(0) : "-"} <span style={{ fontSize: 16 }}>جم</span></div>
                  {dif !== null && <div style={{ fontSize: 12, fontWeight: 800, color: dif >= 0 ? "#b6ffc0" : "#ffd2cd", marginTop: 2 }}>{dif >= 0 ? "+" : "-"} {Math.abs(dif).toFixed(0)} {dif >= 0 ? "فوق" : "تحت"} المتوقع</div>}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 6 }}><img src={ph("w-trend.png")} alt="" style={{ width: 46, height: 40, objectFit: "contain" }} /><img src={ph("w-scale.png")} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} /></div>
              </div>
            </div>
          </>
        );
      })()}
      {canEdit && session.weeklyWeights.length > 0 && (
        <div onClick={() => setShowForm(v => !v)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(180deg,#FFF27A,#E6B800)", borderRadius: 30, padding: "9px 16px", marginBottom: 14, cursor: "pointer", color: "#2a1b05", boxShadow: "0 8px 16px rgba(217,149,26,.4), inset 0 2px 0 rgba(255,255,255,.6), inset 0 -4px 8px rgba(130,70,0,.4)" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 900 }}><img src={ph("w-scale2.png")} alt="" style={{ width: 32, height: 32, borderRadius: 8 }} />تسجيل وزن جديد</span>
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 900 }}>{showForm ? "▲ إغلاق" : <>إضافة +<img src={ph("w-plus.png")} alt="" style={{ width: 34, height: 34, borderRadius: "50%" }} /></>}</span>
        </div>
      )}
      {(showForm || session.weeklyWeights.length === 0) && <div className="card" style={{ borderRadius: 20 }}>
        <div className="g4">
          <div className="fg"><label className="lbl">العمر (يوم)</label><input className="inp" type="number" placeholder="7" value={form.age} onChange={e => setForm(p => ({ ...p, age: e.target.value }))} /></div>
          <div className="fg"><label className="lbl">عدد العينة</label><input className="inp" type="number" placeholder="50" value={form.sampleCount} onChange={e => setForm(p => ({ ...p, sampleCount: e.target.value }))} /></div>
          <div className="fg"><label className="lbl">إجمالي الوزن (كجم)</label><input className="inp" type="number" value={form.totalWeight} onChange={e => setForm(p => ({ ...p, totalWeight: e.target.value }))} /></div>
          <div className="fg"><label className="lbl">متوسط (جم) — تلقائي</label><input className="inp" value={avg ? `${avg} جم` : ""} readOnly style={{ background: C.cardAlt, color: C.accent, fontWeight: 700 }} /></div>
        </div>
        <div className="fg" style={{ marginTop: 10 }}><label className="lbl">ملاحظة</label><input className="inp" value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} placeholder="اكتب أي ملاحظة عن هذا الوزن (اختياري)" /></div>
        {form.age && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 12px", fontSize: 12 }}>📦 إجمالي العلف حتى عمر {form.age} يوم: <strong>{formFeedToAge.toFixed(0)} كجم</strong></div>
            {avg && <div style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 12px", fontSize: 12 }}>⚖️ FCR المتوقع: <strong style={{ color: num(formFcr) < 2 ? C.green : C.red }}>{formFcr}</strong></div>}
            {hasExpectedTable && formExpected != null && (
              <div style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 12px", fontSize: 12 }}>
                🎯 الوزن المتوقع ({siteBreed}): <strong style={{ color: C.purple }}>{formExpected.toFixed(0)} جم</strong>
                {avg && <span style={{ color: num(avg) >= formExpected ? C.green : C.red, marginRight: 6 }}>({num(avg) >= formExpected ? "✅ أعلى من المتوقع" : "⚠️ أقل من المتوقع"})</span>}
              </div>
            )}
          </div>
        )}
        {canEdit && <button className="btn btn-p" style={{ marginTop: 12, width: "100%", justifyContent: "center", padding: "12px", borderRadius: 14 }} onClick={save}>💾 حفظ الوزن</button>}
      </div>}
      {session.weeklyWeights.length > 0 && (
        <div>
          <div style={{ fontSize: 14, fontWeight: 900, margin: "4px 4px 10px", color: "#fff" }}>📊 الأوزان ومعامل التحويل</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[...session.weeklyWeights].sort((x, y) => ageOf(y) - ageOf(x)).map(w => {
              const ageDays = ageOf(w);
              const tf = feedUpToAge(ageDays);
              const fcr = calcFCR(tf, num(w.avgWeight), remaining);
              const expected = hasExpectedTable ? breedExpectedWeight(siteBreed, ageDays, siteReceiveWeight) : null;
              const above = expected != null ? num(w.avgWeight) >= expected : null;
              const fcrBad = !(num(fcr) < 2);
              return (
                <div key={w.id} style={{ background: "linear-gradient(160deg,#176C33,#0F4923)", border: "1.5px solid rgba(190,255,190,.6)", borderRadius: 22, padding: "10px 10px", color: "#fff", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {canEdit && <div onClick={() => setEditW({ ...w })} style={{ display: "flex", alignItems: "center", gap: 4, padding: "9px 8px", borderRadius: 14, border: "1.5px solid #4a86d8", background: "linear-gradient(180deg,#2457b0,#0d2a5e)", fontSize: 12, fontWeight: 900, cursor: "pointer", flexShrink: 0, boxShadow: "0 4px 8px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}><img src={ph("w-edit.png")} alt="" style={{ width: 16, height: 20, borderRadius: 3 }} />تعديل</div>}
                    <div style={{ width: 38, height: 38, borderRadius: "50%", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "2px solid #5fe06f", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, flexShrink: 0 }}>{ageDays}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 900 }}>{w.avgWeight} جم {above !== null && <span style={{ fontSize: 10.5, fontWeight: 800, color: above ? "#6cf08a" : "#ff8b82" }}>{above ? "أعلى من المتوقع" : "أقل من المتوقع"}</span>}</div>
                      <div style={{ fontSize: 11, color: "#C7DECF" }}>{expected != null ? `المتوقع ${expected.toFixed(0)} جم - ` : ""}علف {tf.toFixed(0)} كجم</div>
                    </div>
                    <div style={{ width: 2, alignSelf: "stretch", background: "linear-gradient(180deg,transparent,#FFE53B,transparent)" }} />
                    {isAdmin && canEdit && <div onClick={() => setConfirm({ msg: "هتمسح الوزن ده؟", fn: () => onUpdate({ ...session, weeklyWeights: session.weeklyWeights.filter(x => x.id !== w.id) }) })} style={{ display: "flex", alignItems: "center", gap: 4, padding: "9px 8px", borderRadius: 14, border: "1.5px solid #ff6b63", background: "linear-gradient(180deg,#e0352b,#8a120c)", fontSize: 12, fontWeight: 900, cursor: "pointer", flexShrink: 0, boxShadow: "0 4px 8px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}><img src={ph("w-trash.png")} alt="" style={{ width: 16, height: 18, borderRadius: 3 }} />حذف</div>}
                    <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 12, flexShrink: 0, minWidth: 48, background: fcrBad ? "linear-gradient(180deg,#d1281d,#7a0f09)" : "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: `1.5px solid ${fcrBad ? "#ff6b63" : "#8ad43a"}`, boxShadow: "inset 0 2px 0 rgba(255,255,255,.3)" }}><div style={{ fontSize: 11, fontWeight: 900 }}>FCR</div><div style={{ fontSize: 16, fontWeight: 900 }}>{fcr}</div></div>
                  </div>
                  {w.note && <div style={{ fontSize: 11, color: "#C7DECF", marginTop: 6 }}>📝 {w.note}</div>}
                </div>
              );
            })}
          </div>
          <div style={{ margin: "14px -14px 0", height: 110, overflow: "hidden", position: "relative" }}>
            <img src={ph("w-banner.jpg")} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,#12311D 0%,transparent 35%)" }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ========== MEDICINE TAB ==========
function MedicineTab({ session, onEditMed, onDeleteMed, barnName, siteName, currentUser }) {
  const [editEntry, setEditEntry] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [showReport, setShowReport] = useState(false);

  const allMeds = (session?.dailyRecords || [])
    .flatMap(r => (r.medicines || []).map(m => ({
      ...m,
      recordId: r.id,
      date: r.date,
      age: session.startDate ? Math.floor((new Date(r.date) - new Date(session.startDate)) / 86400000) : "-"
    })))
    .sort((a, b) => a.date > b.date ? 1 : -1);

  // ==== دمج ذكي لأسماء الأدوية المتشابهة ====
  // 1- توحيد الحروف المتقاربة والتشكيل والمسافات
  const normalizeMedName = (s) => (s || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .toLowerCase();

  // 2- شيل كلمات ووحدات الجرعة/التوقيت اللي ممكن تتكتب جوا اسم الدواء زي "12 ساعة" أو "نص جرعة"
  const dosageWords = ["ساعة", "ساعه", "ساعات", "جرعة", "جرعه", "جرعات", "نص", "كامل", "صباحا", "صباحاً", "مساء", "مساءً", "ليل", "نهار", "يوميا", "يومي", "مرتين", "مره", "مرة"];
  const stripDosage = (s) => {
    let out = s;
    dosageWords.forEach(w => { out = out.split(w).join(" "); });
    out = out.replace(/\d+/g, " "); // شيل أي أرقام (زي 12، 24)
    return out.replace(/\s+/g, " ").trim();
  };

  // 3- مسافةليفنشتاين لقياس التشابه بين اسمين
  const levenshtein = (a, b) => {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
      }
    }
    return dp[m][n];
  };
  const tokenize = (s) => s.split(" ").filter(Boolean);
  const isSimilar = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    // احتواء بادئة/لاحقة فقط — امتداد لنفس الكلمة (زي "اموكسي" جوا "اموكسيسيلين")
    // من غير ما يبلع كلمة إضافية كاملة (زي "تتراسيكلين" جوا "أوكسي تتراسيكلين" أو "أموكسيسيلين" جوا "أموكسيسيلين كلافيولانيك")
    if (a.length >= 4 && b.length >= 4) {
      const shorter = a.length <= b.length ? a : b;
      const longer = a.length <= b.length ? b : a;
      let extra = null;
      if (longer.startsWith(shorter)) extra = longer.slice(shorter.length);
      else if (longer.endsWith(shorter)) extra = longer.slice(0, longer.length - shorter.length);
      if (extra !== null && !extra.includes(" ") && shorter.length / longer.length >= 0.4) return true;
    }
    // لو الاسمين بنفس عدد الكلمات وبيختلفوا في كلمة واحدة بس قصيرة (زي حرف أو رمز مميز)، امنع الدمج
    // ده بيحمي حالات زي "فيتامين ج" و"فيتامين ك3" — دول فيتامينات مختلفة تمامًا مش خطأ إملائي
    const ta = tokenize(a), tb = tokenize(b);
    if (ta.length === tb.length && ta.length > 0) {
      const diffIdx = [];
      for (let i = 0; i < ta.length; i++) if (ta[i] !== tb[i]) diffIdx.push(i);
      if (diffIdx.length === 1) {
        const t1 = ta[diffIdx[0]], t2 = tb[diffIdx[0]];
        if (Math.min(t1.length, t2.length) <= 3) return false;
      }
    }
    // خطأ إملائي بسيط بس — مش سماح بفروق كبيرة، عشان منجمعش أدوية مختلفة شكلها قريب زي "أموكسيسيلين" و"أمبيسيلين"
    const dist = levenshtein(a, b);
    const maxLen = Math.max(a.length, b.length);
    const sim = maxLen > 0 ? 1 - dist / maxLen : 1;
    return dist <= 2 && sim >= 0.85;
  };

  // 4- تجميع كل الأدوية في مجموعات حسب التشابه
  const clusters = []; // [{ key, names:{}, count, dates:[], totalHours }]
  allMeds.forEach(m => {
    const cleanKey = stripDosage(normalizeMedName(m.name)) || normalizeMedName(m.name) || "-";
    let cluster = clusters.find(c => isSimilar(c.key, cleanKey));
    if (!cluster) {
      cluster = { key: cleanKey, names: {}, count: 0, dates: [], totalHours: 0 };
      clusters.push(cluster);
    }
    cluster.count++;
    cluster.dates.push(m.date);
    cluster.totalHours += num(m.hours);
    cluster.names[m.name] = (cluster.names[m.name] || 0) + 1;
  });

  const summary = {};
  clusters.forEach((c, i) => {
    const displayName = Object.entries(c.names).sort((a, b) => b[1] - a[1])[0][0];
    summary[`cluster_${i}`] = { count: c.count, dates: c.dates, totalHours: c.totalHours, displayName, variantCount: Object.keys(c.names).length };
  });

  const saveEdit = () => {
    if (!onEditMed || !editEntry) return;
    onEditMed(editEntry.recordId, editEntry.id, editEntry.name, editEntry.hours, editEntry.conc);
    setEditEntry(null);
  };

  return (
    <div>
      {showReport && (
        <SimpleReport
          title="تقرير سجل الأدوية"
          badge={`العنبر: ${barnName || "-"} — ${siteName || "-"}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">ملخص الأدوية</div>
              <table className="a4tbl">
                <thead><tr><th>الدواء</th><th>عدد الأيام</th><th>إجمالي الساعات</th><th>آخر استخدام</th></tr></thead>
                <tbody>
                  {Object.entries(summary).map(([key, info], i) => (
                    <tr key={i}><td><strong>{info.displayName}</strong></td><td>{info.count}</td><td>{info.totalHours ? `${info.totalHours} ساعة` : "-"}</td><td>{info.dates[info.dates.length - 1]}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="a4sechead">سجل الأدوية يوم بيوم</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>العمر</th><th>الدواء</th></tr></thead>
                <tbody>
                  {allMeds.map((m, i) => (
                    <tr key={i}><td>{m.date}</td><td>{m.age}</td><td>{m.name}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          }
        />
      )}
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editEntry && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل دواء — {editEntry.date}</div>
            <div className="fg" style={{ marginBottom: 12 }}>
              <label className="lbl">اسم الدواء</label>
              <input className="inp" value={editEntry.name} onChange={e => setEditEntry(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div className="fg" style={{ marginBottom: 12 }}>
              <label className="lbl">التركيز</label>
              <input className="inp" value={editEntry.conc || ""} onChange={e => setEditEntry(p => ({ ...p, conc: e.target.value }))} />
            </div>
            <div className="fg" style={{ marginBottom: 12 }}>
              <label className="lbl">عدد الساعات</label>
              <input className="inp" type="number" value={editEntry.hours || ""} onChange={e => setEditEntry(p => ({ ...p, hours: e.target.value }))} />
            </div>
            <div style={{ display: "flex", gap: 8 }}><button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditEntry(null)}>إلغاء</button><button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button></div>
          </div>
        </div>
      )}

      {allMeds.length === 0 ? (
        <div style={{ textAlign: "center", color: "#9FC2AB", padding: 30 }}><div style={{ fontSize: 36 }}>💊</div><p>لا توجد أدوية مسجلة</p></div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(160deg,#176C33,#0F4923)", border: "1.5px solid rgba(190,255,190,.6)", color: "#fff", borderRadius: 24, padding: "12px 14px", boxShadow: "0 12px 24px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ textAlign: "center", minWidth: 80, background: "linear-gradient(180deg,#1B783A,#105627)", border: "1.5px solid rgba(120,230,157,.45)", borderRadius: 16, padding: "6px 10px", boxShadow: "inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}><div style={{ fontSize: 11, color: "#D5E8DB" }}>أدوية مختلفة</div><div style={{ fontSize: 24, fontWeight: 900, color: "#FFE53B" }}>{Object.keys(summary).length}</div></div>
              <div style={{ textAlign: "center", minWidth: 80, background: "linear-gradient(180deg,#1B783A,#105627)", border: "1.5px solid rgba(120,230,157,.45)", borderRadius: 16, padding: "6px 10px", boxShadow: "inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}><div style={{ fontSize: 11, color: "#D5E8DB" }}>أيام علاج</div><div style={{ fontSize: 24, fontWeight: 900, color: "#FFE53B" }}>{new Set(allMeds.map(m => m.date)).size}</div></div>
            </div>
            <div onClick={() => setShowReport(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: "linear-gradient(180deg,#f2f2f2,#bdbdbd)", color: "#222", borderRadius: 14, padding: "9px 14px", fontSize: 13, fontWeight: 900, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 #fff" }}><img src={ph("b-print.png")} alt="" style={{ width: 22, height: 22 }} />طباعة</div>
          </div>

          <div style={{ fontSize: 13, fontWeight: 900, margin: "14px 4px 8px", color: "#fff" }}>ملخص الأدوية</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {Object.entries(summary).map(([key, info], i) => (
              <div key={i} style={{ background: "linear-gradient(160deg,#176C33,#0F4923)", border: "1.5px solid rgba(190,255,190,.5)", color: "#fff", borderRadius: 20, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
                <img src={ph("b-t4.png")} alt="" style={{ width: 38, height: 38, objectFit: "contain", flexShrink: 0, borderRadius: 10 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{info.displayName}</div>
                  <div style={{ fontSize: 11, color: "#C7DECF" }}>آخر استخدام {info.dates[info.dates.length - 1]}</div>
                  {info.variantCount > 1 && <div style={{ fontSize: 10, color: "#C7DECF" }}>(جمعنا {info.variantCount} أشكال كتابة متشابهة)</div>}
                </div>
                <div style={{ textAlign: "center", flexShrink: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 900, color: "#FFE53B" }}>{info.count} يوم</div>
                  <div style={{ fontSize: 11, color: "#C7DECF" }}>{info.totalHours ? `${info.totalHours} ساعة` : "-"}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ fontSize: 13, fontWeight: 900, margin: "14px 4px 8px", color: "#fff" }}>سجل يوم بيوم</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {Object.entries(allMeds.reduce((acc, m) => {
              (acc[m.date] = acc[m.date] || []).push(m);
              return acc;
            }, {})).sort((a, b) => a[0] > b[0] ? -1 : 1).map(([date, meds]) => (
              <div key={date} style={{ background: "linear-gradient(160deg,#176C33,#0F4923)", border: "1.5px solid rgba(190,255,190,.5)", color: "#fff", borderRadius: 20, padding: "10px 12px", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 38, height: 38, borderRadius: "50%", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "2px solid #5fe06f", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 14 }}>{meds[0].age}</div>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{date}</div>
                </div>
                {meds.map((m, j) => (
                  <div key={m.id || `${date}-${j}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: C.input, borderRadius: 12, padding: "8px 10px", marginTop: j ? 6 : 0, gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 800 }}>
                        {m.name}
                        {m.mixId && meds.filter(x => x.mixId === m.mixId).length > 1 && <span style={{ fontSize: 10, background: "rgba(190,255,190,.2)", color: "#FFE53B", borderRadius: 8, padding: "1px 7px", marginRight: 6 }}>🔗 نفس الخزان</span>}
                      </div>
                      <div style={{ fontSize: 11, color: "#C7DECF" }}>{m.conc || "-"} · {m.hours ? `${m.hours} ساعة` : "-"}</div>
                    </div>
                    {(onEditMed || onDeleteMed) && (
                      <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                        {onEditMed && <img src={ph("w-edit.png")} alt="تعديل" onClick={() => setEditEntry({ ...m })} style={{ width: 28, height: 34, objectFit: "contain", cursor: "pointer", background: "linear-gradient(180deg,#2457b0,#0d2a5e)", border: "1.5px solid #4a86d8", borderRadius: 9, padding: "2px 5px", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />}
                        {onDeleteMed && <img src={ph("w-trash.png")} alt="حذف" onClick={() => setConfirm({ msg: `هتمسح دواء "${m.name}" من يوم ${m.date}؟`, fn: () => onDeleteMed(m.recordId, m.id) })} style={{ width: 34, height: 34, borderRadius: 9, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ========== DAY SUMMARY TAB ==========// ========== DAY SUMMARY TAB ==========
function DaySummaryTab({ session, hideFeed }) {
  const today = new Date().toISOString().split("T")[0];
  const [date, setDate] = useState(today);
  const record = (session.dailyRecords || []).find(r => r.date === date);
  const age = session.startDate && date ? Math.floor((new Date(date) - new Date(session.startDate)) / 86400000) : "-";
  const shiftDay = (n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); setDate(d.toISOString().split("T")[0]); };
  const cardSh = { margin: 0, borderRadius: 20, boxShadow: `0 8px 20px rgba(${hexToRgb(C.accentD)},.15)` };

  const GOLD = "#FFE53B", GOLD2 = "#E6B800";
  const BP = "linear-gradient(160deg,#176C33,#0F4923)";
  const arrow = { width: 44, height: 44, borderRadius: "50%", border: `2px solid ${GOLD}`, background: "linear-gradient(180deg,#165029,#0F4923)", color: "#fff", fontSize: 22, fontWeight: 900, cursor: "pointer", flexShrink: 0, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
  const fade = { WebkitMaskImage: "linear-gradient(90deg,transparent,#000 35%,#000 70%,transparent)", maskImage: "linear-gradient(90deg,transparent,#000 35%,#000 70%,transparent)" };
  const shift = (title, img, bgImg, mort, feed) => (
    <div style={{ background: BP, border: "1.5px solid rgba(190,255,190,.55)", borderRadius: 24, overflow: "hidden", boxShadow: "0 12px 24px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
      <div style={{ position: "relative", height: 62, background: "#0F4923" }}>
        <img src={ph(bgImg)} alt="" style={{ position: "absolute", left: 0, top: 0, width: "70%", height: "100%", objectFit: "cover", ...fade }} />
        <div style={{ position: "absolute", right: 0, top: 0, height: "100%", display: "flex", alignItems: "center", gap: 8, padding: "0 16px 0 40px", background: "linear-gradient(90deg,transparent,#125428 35%)", clipPath: "none" }}>
          <span style={{ fontSize: 17, fontWeight: 900 }}>{title}</span>
          <img src={ph(img)} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} />
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: hideFeed ? "1fr" : "1fr 1fr", gap: 8, padding: "0 10px 12px" }}>
        {!hideFeed && (
          <div style={{ position: "relative", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "1.5px solid #5fe06f", borderRadius: 18, padding: "10px 8px", minHeight: 78, boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 2px 0 rgba(255,255,255,.3)", overflow: "hidden" }}>
            <img src={ph("b-sack.png")} alt="" style={{ position: "absolute", left: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
            <div style={{ position: "relative", textAlign: "center", paddingLeft: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 22, fontWeight: 900 }}>{feed || 0} <span style={{ fontSize: 14 }}>كجم</span></div><div style={{ fontSize: 13, fontWeight: 800, color: "#e8ffe8" }}>علف {title.replace("شفت ", "")}</div></div>
          </div>
        )}
        <div style={{ position: "relative", background: "linear-gradient(180deg,#d1281d,#7a0f09)", border: "1.5px solid #ff6b63", borderRadius: 18, padding: "10px 8px", minHeight: 78, boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 2px 0 rgba(255,255,255,.3)", overflow: "hidden" }}>
          <img src={ph("b-dead.png")} alt="" style={{ position: "absolute", right: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
          <div style={{ position: "relative", textAlign: "center", paddingRight: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 24, fontWeight: 900 }}>{mort || 0}</div><div style={{ fontSize: 13, fontWeight: 800, color: "#ffe3e0" }}>نافق {title.replace("شفت ", "")}</div></div>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "linear-gradient(180deg,#145F2D,#0F4923)", border: `1.5px solid ${GOLD}`, borderRadius: 40, padding: 8, marginBottom: 14, boxShadow: "0 8px 18px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
        <button onClick={() => shiftDay(-1)} aria-label="اليوم السابق" style={arrow}>→</button>
        <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
          <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ width: "100%", border: "none", background: "transparent", textAlign: "center", fontFamily: "Cairo", fontSize: 18, fontWeight: 900, color: "#fff", outline: "none", colorScheme: "dark" }} />
          <div style={{ fontSize: 12, color: GOLD, fontWeight: 800 }}>عمر الدورة : {age} يوم</div>
        </div>
        <button onClick={() => shiftDay(1)} aria-label="اليوم التالي" style={arrow}>←</button>
      </div>
      {!record ? (
        <div style={{ textAlign: "center", color: "#9FC2AB", padding: 30 }}><div style={{ fontSize: 36 }}>📭</div><p>لم يتم التسجيل في هذا اليوم</p></div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {shift("شفت الليل", "b-moon.png", "b-nightbg.jpg", record.night.mortality, record.night.feed)}
            {shift("شفت النهار", "b-sun.png", "b-daybg.jpg", record.day.mortality, record.day.feed)}
          </div>
          <div style={{ marginTop: 14, background: "linear-gradient(180deg,#FFF27A,#E6B800)", borderRadius: 26, padding: 3, boxShadow: "0 12px 24px rgba(217,149,26,.35), 0 10px 20px rgba(0,0,0,.5)" }}>
            <div style={{ background: "linear-gradient(180deg,#FFF27A,#E6B800)", borderRadius: 24, padding: "8px 10px 0", textAlign: "center", color: "#2a1b05", fontSize: 18, fontWeight: 900, display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}>إجمالي اليوم <img src={ph("b-chart.png")} alt="" style={{ width: 22, height: 26 }} /></div>
            <div style={{ display: "grid", gridTemplateColumns: hideFeed ? "1fr" : "1fr 1fr", gap: 8, padding: 10, background: "linear-gradient(180deg,#E6B800,#a86f0e)", borderRadius: "0 0 24px 24px" }}>
              {!hideFeed && (
                <div style={{ position: "relative", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "1.5px solid #5fe06f", borderRadius: 18, padding: "12px 8px", minHeight: 84, overflow: "hidden", color: "#fff", boxShadow: "inset 0 2px 0 rgba(255,255,255,.3)" }}>
                  <img src={ph("b-sackbig.png")} alt="" style={{ position: "absolute", left: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
                  <div style={{ position: "relative", textAlign: "center", paddingLeft: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 24, fontWeight: 900 }}>{num(record.night.feed) + num(record.day.feed)} <span style={{ fontSize: 14 }}>كجم</span></div><div style={{ fontSize: 13, fontWeight: 800 }}>إجمالي العلف</div></div>
                </div>
              )}
              <div style={{ position: "relative", background: "linear-gradient(180deg,#d1281d,#7a0f09)", border: "1.5px solid #ff6b63", borderRadius: 18, padding: "12px 8px", minHeight: 84, overflow: "hidden", color: "#fff", boxShadow: "inset 0 2px 0 rgba(255,255,255,.3)" }}>
                <img src={ph("b-deadbig.png")} alt="" style={{ position: "absolute", right: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
                <div style={{ position: "relative", textAlign: "center", paddingRight: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 26, fontWeight: 900 }}>{num(record.night.mortality) + num(record.day.mortality)}</div><div style={{ fontSize: 13, fontWeight: 800 }}>إجمالي النافق</div></div>
              </div>
            </div>
          </div>
          {(record.medicines || []).length > 0 && (
            <div className="card">
              <div className="card-t">💊 الأدوية</div>
              <table className="tbl">
                <thead><tr><th>الدواء</th><th>عدد الساعات</th></tr></thead>
                <tbody>
                  {record.medicines.map((m, i) => (
                    <tr key={i}><td style={{ fontWeight: 700 }}>💊 {m.name}</td><td>{m.hours ? `${m.hours} ساعة` : "-"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ========== SUMMARY TAB ==========
// متوسط استهلاك العلف للطائر بالجرام = علف (كجم) × 1000 ÷ عدد الطيور الحية
const feedPerBirdG = (feedKg, birds) => (num(birds) > 0 && num(feedKg) > 0 ? (num(feedKg) * 1000) / num(birds) : null);
const fmtG = (v) => (v === null || v === undefined ? "-" : `${v.toFixed(1)} جم`);

function FeedPerBirdTab({ session, barnName, siteName, currentUser }) {
  const [showReport, setShowReport] = useState(false);
  const recs = [...(session.dailyRecords || [])].sort((a, b) => (a.date > b.date ? 1 : -1));
  let cumMort = 0;
  const rows = recs.map(r => {
    const st = calcDayStats(r);
    cumMort += st.mortality;
    const birds = num(session.birdCount) - cumMort;
    const age = session.startDate ? Math.floor((new Date(r.date) - new Date(session.startDate)) / 86400000) : "-";
    return { date: r.date, age, feed: st.feed, birds, g: feedPerBirdG(st.feed, birds) };
  });
  const totalFeed = rows.reduce((x, r) => x + r.feed, 0);
  const birdsNow = rows.length ? rows[rows.length - 1].birds : num(session.birdCount);
  const cycleAvg = feedPerBirdG(totalFeed, birdsNow);
  const todayRow = rows.length ? rows[rows.length - 1] : null;
  const GOLD = "#FFE53B", GOLD2 = "#E6B800";
  const BP = "linear-gradient(160deg,#176C33,#0F4923)";
  const big = { background: BP, border: "1.5px solid rgba(190,255,190,.6)", borderRadius: 26, boxShadow: "0 10px 20px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)", color: "#fff", position: "relative", overflow: "hidden" };
  const ageNow = todayRow ? todayRow.age : "-";
  const fadeL = { WebkitMaskImage: "linear-gradient(90deg,#000 70%,transparent)", maskImage: "linear-gradient(90deg,#000 70%,transparent)" };
  return (
    <div>
      {showReport && (
        <SimpleReport
          title="تقرير متوسط الاستهلاك للطائر"
          badge={`العنبر: ${barnName || "-"} — ${siteName || "-"}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">الملخص</div>
              <table className="a4tbl"><tbody>
                <tr><td>متوسط الاستهلاك حتى اليوم</td><td>{fmtG(cycleAvg)}</td></tr>
                <tr><td>آخر يوم مسجل</td><td>{todayRow ? fmtG(todayRow.g) : "-"}</td></tr>
                <tr><td>إجمالي العلف</td><td>{totalFeed.toFixed(0)} كجم</td></tr>
                <tr><td>الطيور الحية</td><td>{birdsNow.toLocaleString()}</td></tr>
              </tbody></table>
              <div className="a4sechead">السجل اليومي</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>العمر</th><th>العلف (كجم)</th><th>الطيور</th><th>جم / طائر</th></tr></thead>
                <tbody>{rows.map((r, i) => (<tr key={i}><td>{r.date}</td><td>{r.age}</td><td>{r.feed.toFixed(0)}</td><td>{r.birds.toLocaleString()}</td><td>{fmtG(r.g)}</td></tr>))}</tbody>
              </table>
            </>
          }
        />
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
        <div style={{ ...big, padding: "10px 12px", minHeight: 92 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}><div style={{ fontSize: 11, fontWeight: 800 }}>حتى اليوم (إجمالي العلف ÷ الطيور)</div><div style={{ fontSize: 24, fontWeight: 900, color: GOLD, marginTop: 6 }}>{fmtG(cycleAvg)}</div></div>
            <img src={ph("p-chart.png")} alt="" style={{ width: 44, height: 44, objectFit: "contain", flexShrink: 0 }} />
          </div>
        </div>
        <div style={{ ...big, padding: "10px 12px", minHeight: 92 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}><div style={{ fontSize: 12, fontWeight: 800 }}>آخر يوم مسجل</div><div style={{ fontSize: 24, fontWeight: 900, color: GOLD, marginTop: 6 }}>{todayRow ? fmtG(todayRow.g) : "-"}</div></div>
            <img src={ph("p-scale.png")} alt="" style={{ width: 44, height: 58, objectFit: "contain", flexShrink: 0 }} />
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
        <div style={{ ...big, borderRadius: 20, padding: "8px 6px", minHeight: 76 }}>
          <img src={ph("p-cal.png")} alt="" style={{ display: "block", margin: "0 auto 2px", width: 28, height: 34, objectFit: "contain" }} />
          <div style={{ position: "relative", textAlign: "center" }}><div style={{ fontSize: 11.5, fontWeight: 800 }}>العمر الحالي</div><div style={{ fontSize: 24, fontWeight: 900 }}>{ageNow}</div></div>
        </div>
        <div style={{ ...big, borderRadius: 20, padding: "8px 6px", minHeight: 76 }}>
          <img src={ph("p-hen.png")} alt="" style={{ display: "block", margin: "0 auto 2px", width: 36, height: 40, objectFit: "contain" }} />
          <div style={{ position: "relative", textAlign: "center" }}><div style={{ fontSize: 11.5, fontWeight: 800 }}>الطيور الحية</div><div style={{ fontSize: 19, fontWeight: 900 }}>{birdsNow.toLocaleString()}</div></div>
        </div>
        <div style={{ ...big, background: "linear-gradient(160deg,#1f9a3a,#0a4a1a)", border: "1.5px solid #8ad43a", borderRadius: 20, padding: "8px 6px", minHeight: 76 }}>
          <img src={ph("p-sack.png")} alt="" style={{ display: "block", margin: "0 auto 2px", width: 44, height: 40, objectFit: "contain" }} />
          <div style={{ position: "relative", textAlign: "center" }}><div style={{ fontSize: 11.5, fontWeight: 800 }}>إجمالي العلف</div><div style={{ fontSize: 19, fontWeight: 900 }}>{totalFeed.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div></div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 34px", borderRadius: "28px 28px 0 0", background: `linear-gradient(180deg,#FFF27A,${GOLD2})`, color: "#2a1b05", fontSize: 19, fontWeight: 900, boxShadow: "0 6px 12px rgba(217,149,26,.4), inset 0 2px 0 rgba(255,255,255,.6)" }}><img src={ph("p-title.png")} alt="" style={{ width: 28, height: 30, borderRadius: 6 }} />سجل الاستهلاك اليومي</div>
      </div>
      {rows.length === 0 ? <div style={{ textAlign: "center", color: "#9FC2AB", padding: 30 }}><div style={{ fontSize: 36 }}>📭</div><p>لا توجد سجلات</p></div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[...rows].map((r, i) => {
            const prev = i > 0 ? rows[i - 1].g : null;
            const diff = r.g !== null && prev !== null ? r.g - prev : null;
            return { r, diff };
          }).reverse().map(({ r, diff }, k) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(90deg,#105828,#0F4923)", border: "1.5px solid rgba(190,255,190,.6)", borderRadius: 18, overflow: "hidden", padding: "6px 10px 6px 0", boxShadow: "0 6px 12px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)", color: "#fff" }}>
              <div style={{ minWidth: 92, alignSelf: "stretch", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "linear-gradient(180deg,#ffffff,#DFEFE4)", color: "#1A4C2B", borderRadius: "0 14px 14px 0", padding: "4px 8px" }}>
                <div style={{ fontSize: 16, fontWeight: 900 }}>{fmtG(r.g)}</div>
                <div style={{ fontSize: 11, fontWeight: 900, color: diff === null ? "#667" : diff >= 0 ? "#1e8a3a" : "#d1281d" }}>{diff === null ? "-" : `${Math.abs(diff).toFixed(1)} عن أمس ${diff >= 0 ? "↑" : "↓"}`}</div>
              </div>
              <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}>
                <div style={{ fontSize: 14, fontWeight: 900 }}>{r.date}</div>
                <div style={{ fontSize: 11.5, color: "#C7DECF" }}>علف {r.feed.toFixed(0)} · طيور {r.birds.toLocaleString()}</div>
              </div>
              <div style={{ width: 38, height: 38, borderRadius: "50%", background: "linear-gradient(180deg,#1f9a3a,#0d5a1f)", border: "2px solid #5fe06f", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, flexShrink: 0 }}>{r.age}</div>
              <img src={ph("p-cal2.png")} alt="" style={{ width: 24, height: 28, flexShrink: 0 }} />
            </div>
          ))}
        </div>
      )}
      <div style={{ position: "relative", margin: "14px -14px 0", height: 110, overflow: "hidden", background: "#12311D" }}>
        <img src={ph("p-chicks.png")} alt="" style={{ position: "absolute", left: 0, bottom: 0, height: "100%", ...fadeL }} />
        <img src={ph("p-sackb.png")} alt="" style={{ position: "absolute", right: 0, bottom: 0, height: "100%", WebkitMaskImage: "linear-gradient(270deg,#000 70%,transparent)", maskImage: "linear-gradient(270deg,#000 70%,transparent)" }} />
        <div onClick={() => setShowReport(true)} style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", display: "flex", alignItems: "center", gap: 10, padding: "12px 30px", borderRadius: 30, background: `linear-gradient(180deg,#FFF27A,${GOLD2})`, color: "#2a1b05", fontSize: 19, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap", border: "2px solid #fff3c4", boxShadow: "0 8px 16px rgba(0,0,0,.55), inset 0 2px 0 rgba(255,255,255,.6)" }}><img src={ph("b-print.png")} alt="" style={{ width: 28, height: 28, borderRadius: 6 }} />طباعة التقرير</div>
      </div>
    </div>
  );
}

function SummaryTab({ session }) {
  const totalMort = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
  const totalFeed = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).feed, 0);
  const remaining = num(session.birdCount) - totalMort;
  const mortRate = session.birdCount ? ((totalMort / num(session.birdCount)) * 100).toFixed(2) : 0;
  const age = calcAge(session.startDate, session.endDate);
  const lastW = (session.weeklyWeights || []).slice(-1)[0];
  const fcr = lastW ? calcFCR(totalFeed, num(lastW.avgWeight), remaining) : "-";

  const GOLD = "#FFE53B";
  const BP = "linear-gradient(160deg,#176C33,#0F4923)";
  const box = { background: BP, border: "1.5px solid rgba(190,255,190,.6)", borderRadius: 24, color: "#fff", position: "relative", overflow: "hidden", boxShadow: "0 10px 20px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
  const fadeL = { WebkitMaskImage: "linear-gradient(90deg,#000 65%,transparent)", maskImage: "linear-gradient(90deg,#000 65%,transparent)" };
  const fadeR = { WebkitMaskImage: "linear-gradient(270deg,#000 65%,transparent)", maskImage: "linear-gradient(270deg,#000 65%,transparent)" };
  const cell = (img, label, val, border) => (
    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6, padding: "0 6px", borderLeft: border ? "2px solid rgba(190,255,190,.7)" : "none", minWidth: 0 }}>
      <img src={ph(img)} alt="" style={{ width: 42, height: 46, objectFit: "contain", flexShrink: 0 }} />
      <div style={{ minWidth: 0, textAlign: "right" }}><div style={{ fontSize: 11.5, fontWeight: 800 }}>{label}</div><div style={{ fontSize: 19, fontWeight: 900, color: GOLD }}>{val}</div></div>
    </div>
  );
  return (
    <div>
      <div style={{ ...box, display: "flex", alignItems: "center", padding: "12px 8px", marginBottom: 12 }}>
        {cell("p-cal.png", "عمر الدورة", `${age} يوم`, true)}
        {cell("p-hen.png", "طيور البداية", num(session.birdCount).toLocaleString(), true)}
        {cell("p-hen.png", "الطيور الحالية", remaining.toLocaleString(), false)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
        <div style={{ ...box, background: "linear-gradient(180deg,#d1281d,#7a0f09)", border: "1.5px solid #ff6b63", minHeight: 108, padding: "10px 12px" }}>
          <img src={ph("b-dead.png")} alt="" style={{ position: "absolute", left: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
          <div style={{ position: "relative", textAlign: "right", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 14, fontWeight: 900 }}>إجمالي النافق</div><div style={{ fontSize: 30, fontWeight: 900 }}>{totalMort.toLocaleString()}</div><div style={{ fontSize: 15, fontWeight: 900, color: GOLD }}>{mortRate}%</div></div>
        </div>
        <div style={{ ...box, background: "linear-gradient(180deg,#1f9a3a,#0a4a1a)", border: "1.5px solid #8ad43a", minHeight: 108, padding: "10px 12px" }}>
          <img src={ph("b-sack.png")} alt="" style={{ position: "absolute", left: 4, bottom: 4, height: "80%", width: "38%", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.5))" }} />
          <div style={{ position: "relative", textAlign: "center", paddingLeft: "38%", textShadow: "0 2px 4px rgba(0,0,0,.55)" }}><div style={{ fontSize: 14, fontWeight: 900 }}>إجمالي العلف</div><div style={{ fontSize: 28, fontWeight: 900 }}>{totalFeed.toFixed(0)}</div><div style={{ fontSize: 14, fontWeight: 900, color: GOLD }}>كجم</div></div>
        </div>
        <div style={{ ...box, minHeight: 92, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}><div style={{ fontSize: 13, fontWeight: 900 }}>معامل التحويل FCR</div><div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{fcr}</div></div>
            <img src={ph("s2-gauge.png")} alt="" style={{ width: 46, height: 38, objectFit: "contain", flexShrink: 0 }} />
          </div>
        </div>
        <div style={{ ...box, minHeight: 92, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <img src={ph("s2-sack.png")} alt="" style={{ width: 46, height: 50, objectFit: "contain", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}><div style={{ fontSize: 12.5, fontWeight: 900 }}>متوسط استهلاك الطائر</div><div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }}>{fmtG(feedPerBirdG(totalFeed, remaining))}</div></div>
          </div>
        </div>
      </div>
      {lastW && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(180deg,#ffffff,#E3F1E8)", border: "2px solid #FFE53B", borderRadius: 26, padding: "10px 18px", color: "#1A4C2B", boxShadow: "0 8px 16px rgba(0,0,0,.5)" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 900 }}><img src={ph("s2-chart.png")} alt="" style={{ width: 30, height: 32 }} />آخر متوسط وزن</span>
          <span style={{ fontSize: 24, fontWeight: 900 }}>{lastW.avgWeight} جم</span>
        </div>
      )}
    </div>
  );
}

// ========== SITE STORE (FEED) ==========
function SiteStorePage({ siteId, data, onUpdate, isAdmin, currentUser, onBack }) {
  const canEdit = !!onUpdate;
  const site = SITES.find(s => s.id === siteId);
  const siteData = data?.sites?.[siteId] || { feedStore: { received: [], dispatched: [], returned: [] } };
  const store = siteData.feedStore || { received: [], dispatched: [], returned: [] };
  if (!store.returned) store.returned = [];
  const [recForm, setRecForm] = useState({ date: new Date().toISOString().split("T")[0], item: "", qty: "", notes: "" });
  const [dispForm, setDispForm] = useState({ date: new Date().toISOString().split("T")[0], barn: site.barns[0], item: "", qty: "" });
  const [retForm, setRetForm] = useState({ date: new Date().toISOString().split("T")[0], item: "", qty: "", notes: "" });
  const [editRec, setEditRec] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saved, setSaved] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [logFilter, setLogFilter] = useState("all");
  const [openForm, setOpenForm] = useState(null);

  const totalIn = store.received.reduce((s, r) => s + num(r.qty), 0);
  const totalOut = store.dispatched.reduce((s, r) => s + num(r.qty), 0);
  const totalReturned = store.returned.reduce((s, r) => s + num(r.qty), 0);
  const balance = totalIn - totalOut - totalReturned;

  const deepUpdate = (newStore) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites[siteId]) return;
    d.sites[siteId].feedStore = newStore;
    onUpdate(d);
  };

  const addRec = (type, form, reset) => {
    if (!form.qty || !canEdit) return;
    deepUpdate({ ...store, [type]: [...store[type], { id: genId(), ...form }] });
    setSaved(type); setTimeout(() => setSaved(""), 2000); reset();
  };

  const deleteEntry = (type, id) => {
    setConfirm({ msg: "هتمسح السجل ده؟", fn: () => deepUpdate({ ...store, [type]: store[type].filter(r => r.id !== id) }) });
  };

  const saveEdit = () => {
    if (!editRec) return;
    const type = editRec._type;
    deepUpdate({ ...store, [type]: store[type].map(r => r.id === editRec.id ? editRec : r) });
    setEditRec(null);
  };

  const allRows = [...store.received.map(r => ({ ...r, _type: "received" })), ...store.dispatched.map(r => ({ ...r, _type: "dispatched" })), ...store.returned.map(r => ({ ...r, _type: "returned" }))].sort((a, b) => a.date > b.date ? 1 : -1);
  const barnBalance = site.barns.map(b => ({ barn: b, total: store.dispatched.filter(r => r.barn === b).reduce((s, r) => s + num(r.qty), 0) }));

  // إجمالي الأصناف المتشابهة (مجمّعة بالاسم)
  const itemTotals = {};
  store.received.forEach(r => {
    const key = (r.item || "بدون اسم").trim();
    if (!itemTotals[key]) itemTotals[key] = { in: 0, out: 0, ret: 0 };
    itemTotals[key].in += num(r.qty);
  });
  store.dispatched.forEach(r => {
    const key = (r.item || "بدون اسم").trim();
    if (!itemTotals[key]) itemTotals[key] = { in: 0, out: 0, ret: 0 };
    itemTotals[key].out += num(r.qty);
  });
  store.returned.forEach(r => {
    const key = (r.item || "بدون اسم").trim();
    if (!itemTotals[key]) itemTotals[key] = { in: 0, out: 0, ret: 0 };
    itemTotals[key].ret += num(r.qty);
  });
  const itemTotalsList = Object.entries(itemTotals).filter(([name]) => name !== "علف (استهلاك يومي)").map(([name, v]) => ({ name, in: v.in, out: v.out, ret: v.ret, balance: v.in - v.out - v.ret }));

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";
  const panel = { background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, boxShadow: "0 14px 28px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
  const itemImg = (name) => (name || "").includes("بادي") ? ph("f-chick.jpg") : ph("f-hen.jpg");
  const spentPct = totalIn > 0 ? Math.min(100, Math.round(((totalOut + totalReturned) / totalIn) * 100)) : 0;

  return (
    <div style={{ padding: "14px 14px 20px", background: "#12311D", color: "#fff", minHeight: "100vh" }}>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editRec && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل السجل</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={editRec.date} onChange={e => setEditRec(p => ({ ...p, date: e.target.value }))} /></div>
              {editRec._type === "dispatched" && <div className="fg"><label className="lbl">العنبر</label><select className="inp" value={editRec.barn} onChange={e => setEditRec(p => ({ ...p, barn: e.target.value }))}>{site.barns.map(b => <option key={b}>{b}</option>)}</select></div>}
              <div className="fg"><label className="lbl">الصنف</label><input className="inp" value={editRec.item || ""} onChange={e => setEditRec(p => ({ ...p, item: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الكمية</label><input className="inp" type="number" value={editRec.qty} onChange={e => setEditRec(p => ({ ...p, qty: e.target.value }))} /></div>
            </div>
            <div style={{ display: "flex", gap: 8 }}><button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditRec(null)}>إلغاء</button><button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button></div>
          </div>
        </div>
      )}

      {showReport && (
        <SimpleReport
          title="تقرير مخزن العلف"
          badge={`الموقع: ${site.name}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">ملخص المخزن</div>
              <div className="a4stats">
                <div className="a4box"><div className="v">+{totalIn.toFixed(0)} كجم</div><div className="l">إجمالي الوارد</div></div>
                <div className="a4box"><div className="v">-{totalOut.toFixed(0)} كجم</div><div className="l">إجمالي الصادر</div></div>
                <div className="a4box"><div className="v">-{totalReturned.toFixed(0)} كجم</div><div className="l">إجمالي المرتجع للمكتب</div></div>
                <div className="a4box"><div className="v">{balance.toFixed(0)} كجم</div><div className="l">الرصيد الحالي</div></div>
              </div>
              <div className="a4sechead">إجمالي الأصناف المتشابهة</div>
              <table className="a4tbl">
                <thead><tr><th>الصنف</th><th>إجمالي الوارد</th><th>إجمالي الصادر</th><th>مرتجع للمكتب</th><th>الرصيد</th></tr></thead>
                <tbody>
                  {itemTotalsList.map((it, i) => (
                    <tr key={i}><td><strong>{it.name}</strong></td><td>+{it.in.toFixed(0)}</td><td>-{it.out.toFixed(0)}</td><td>-{it.ret.toFixed(0)}</td><td><strong>{it.balance.toFixed(0)}</strong></td></tr>
                  ))}
                </tbody>
              </table>
              <div className="a4sechead">سجل المخزن</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>النوع</th><th>العنبر</th><th>الصنف</th><th>وارد</th><th>صادر</th><th>مرتجع للمكتب</th></tr></thead>
                <tbody>
                  {allRows.map((r, i) => (
                    <tr key={i}><td>{r.date}</td><td>{r._type === "received" ? "وارد" : r._type === "dispatched" ? "صرف" : "مرتجع للمكتب"}</td><td>{r.barn || "-"}</td><td>{r.item || "-"}</td><td>{r._type === "received" ? `+${r.qty}` : ""}</td><td>{r._type === "dispatched" ? `-${r.qty}` : ""}</td><td>{r._type === "returned" ? `-${r.qty}` : ""}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          }
        />
      )}

      <div style={{ ...panel, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div onClick={onBack} style={{ padding: "8px 14px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>رجوع ←</div>
          <div style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 900, minWidth: 0 }}>مخزن علف {site.name}</div>
          <img src={ph("f-titlewheat.png")} alt="" style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0 }} />
          <div onClick={() => setShowReport(true)} style={{ padding: "8px 12px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>🖨️ تقرير</div>
        </div>
        <div style={{ fontSize: 10.5, color: "#C7DECF", textAlign: "center", marginTop: 8 }}>مخزن مشترك لكل العنابر – يُسحب منه تلقائياً عند تسجيل العلف اليومي</div>
      </div>

      <div style={{ ...panel, overflow: "hidden", marginBottom: 14, position: "relative", borderRadius: 28 }}>
        <div style={{ display: "flex", flexDirection: "row-reverse", minHeight: 150 }}>
          <div style={{ flex: 1, padding: "14px 16px 4px", textAlign: "right", minWidth: 0 }}>
            <img src={ph("f-wheat.png")} alt="" style={{ width: 52, height: 46, objectFit: "contain", display: "block", marginRight: "auto", marginLeft: 0, filter: "drop-shadow(0 5px 6px rgba(0,0,0,.6))" }} />
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 4 }}>الرصيد المتاح</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6, justifyContent: "flex-end" }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: GOLD }}>كجم</span>
              <span style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.1, color: balance >= 0 ? "#fff" : "#ff6b63", textShadow: "0 4px 10px rgba(0,0,0,.7)" }}>{balance.toLocaleString()}</span>
            </div>
          </div>
          <div style={{ width: "46%", backgroundImage: "url(/farm-photos/f-hero.jpg)", backgroundSize: "cover", backgroundPosition: "center", clipPath: "polygon(0 0, 100% 0, 80% 100%, 0 100%)", boxShadow: "inset -10px 0 18px rgba(0,0,0,.5)" }} />
        </div>
        <div style={{ padding: "6px 16px 0" }}>
          <div style={{ height: 14, background: "rgba(255,255,255,.1)", borderRadius: 8, overflow: "hidden", boxShadow: "inset 0 3px 6px rgba(0,0,0,.6)" }}>
            <div style={{ width: `${spentPct}%`, height: "100%", background: `linear-gradient(180deg, #FFF27A, ${GOLD2})`, borderRadius: 8, boxShadow: "inset 0 2px 0 rgba(255,255,255,.5)" }} />
          </div>
          <div style={{ fontSize: 11, color: "#C7DECF", textAlign: "right", margin: "5px 0 10px" }}>تم صرف {spentPct}% من الوارد</div>
        </div>
        <div style={{ margin: "0 12px 14px", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", textAlign: "center", background: "linear-gradient(180deg,#163C23,#1D492C)", border: "1.5px solid rgba(255,255,255,.12)", borderRadius: 22, padding: "10px 0", boxShadow: "inset 0 4px 10px rgba(0,0,0,.5), 0 1px 0 rgba(255,255,255,.1)" }}>
          {[["f-in", totalIn, "وارد"], ["f-out", totalOut, "صادر"], ["f-ret", totalReturned, "مرتجع"]].map(([ic, v, l], i) => (
            <div key={l} style={{ borderLeft: i < 2 ? "1px solid rgba(190,255,190,.35)" : "none" }}>
              <img src={ph(`${ic}.png`)} alt="" style={{ width: 30, height: 30, objectFit: "contain", borderRadius: "50%" }} />
              <div style={{ fontSize: 20, fontWeight: 900 }}>{v.toLocaleString()}</div>
              <div style={{ fontSize: 11, color: "#C7DECF" }}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      {canEdit && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
            <button onClick={() => setOpenForm(openForm === "received" ? null : "received")} style={{ background: "linear-gradient(180deg,#2f9a3f,#0f5a23)", color: "#fff", border: "1.5px solid #4be063", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 800, fontSize: 14, cursor: "pointer", boxShadow: openForm === "received" ? "inset 0 4px 10px rgba(0,0,0,.5)" : "0 8px 16px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.35)" }}>⬇️ إضافة وارد</button>
            <button onClick={() => setOpenForm(openForm === "returned" ? null : "returned")} style={{ background: "linear-gradient(180deg,#1F6E39,#104F25)", color: "#fff", border: "1.5px solid #4a86d8", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 800, fontSize: 14, cursor: "pointer", boxShadow: openForm === "returned" ? "inset 0 4px 10px rgba(0,0,0,.5)" : "0 8px 16px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}>↩️ مرتجع للمكتب</button>
          </div>
          {openForm === "received" && (
          <div className="card">
            <div className="card-t">📥 إضافة وارد</div>
            {saved === "received" && <div className="alert alert-ok">✅ تم</div>}
            <div className="g4">
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={recForm.date} onChange={e => setRecForm(p => ({ ...p, date: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الصنف</label><input className="inp" value={recForm.item} onChange={e => setRecForm(p => ({ ...p, item: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الكمية (كجم)</label><input className="inp" type="number" value={recForm.qty} onChange={e => setRecForm(p => ({ ...p, qty: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">ملاحظات</label><input className="inp" value={recForm.notes} onChange={e => setRecForm(p => ({ ...p, notes: e.target.value }))} /></div>
            </div>
            <button className="btn btn-s btn-sm" style={{ marginTop: 10 }} onClick={() => addRec("received", recForm, () => setRecForm(p => ({ ...p, item: "", qty: "", notes: "" })))}>+ وارد</button>
          </div>

          )}
          {openForm === "returned" && (
          <div className="card">
            <div className="card-t">↩️ مرتجع للمكتب</div>
            {saved === "returned" && <div className="alert alert-ok">✅ تم تسجيل المرتجع</div>}
            <div className="g4">
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={retForm.date} onChange={e => setRetForm(p => ({ ...p, date: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الصنف</label><input className="inp" value={retForm.item} onChange={e => setRetForm(p => ({ ...p, item: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الكمية (كجم)</label><input className="inp" type="number" value={retForm.qty} onChange={e => setRetForm(p => ({ ...p, qty: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">ملاحظات</label><input className="inp" value={retForm.notes} onChange={e => setRetForm(p => ({ ...p, notes: e.target.value }))} /></div>
            </div>
            <button className="btn btn-d btn-sm" style={{ marginTop: 10 }} onClick={() => addRec("returned", retForm, () => setRetForm(p => ({ ...p, item: "", qty: "", notes: "" })))}>↩️ تسجيل مرتجع</button>
          </div>
          )}
        </>
      )}

      <div style={{ ...panel, padding: "12px 12px 8px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ fontSize: 16, fontWeight: 900 }}>الصرف على العنابر</div>
          <img src={ph("f-barn.png")} alt="" style={{ width: 42, height: 40, borderRadius: 8 }} />
        </div>
        {(() => {
          const mx = Math.max(1, ...barnBalance.map(x => x.total));
          return barnBalance.map(b => (
            <div key={b.barn} style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 4px", borderTop: "1px solid rgba(255,255,255,.1)" }}>
              <img src={ph("f-b1.png")} alt="" style={{ width: 28, height: 26, borderRadius: 6, flexShrink: 0 }} />
              <span style={{ width: 52, fontSize: 13, fontWeight: 800, flexShrink: 0 }}>{b.barn}</span>
              <div style={{ flex: 1, height: 12, background: "rgba(255,255,255,.1)", borderRadius: 7, boxShadow: "inset 0 3px 5px rgba(0,0,0,.6)", overflow: "hidden" }}><div style={{ width: `${(b.total / mx) * 100}%`, height: "100%", background: `linear-gradient(180deg, #FFF27A, ${GOLD2})`, borderRadius: 7, boxShadow: "inset 0 2px 0 rgba(255,255,255,.5)" }} /></div>
              <span style={{ width: 62, fontSize: 13, fontWeight: 900, textAlign: "left", flexShrink: 0 }}>{b.total.toLocaleString()}</span>
            </div>
          ));
        })()}
      </div>

      {itemTotalsList.length > 0 && (
        <div style={{ ...panel, padding: 12, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 900 }}>إجمالي الأصناف</div>
            <img src={ph("f-items.png")} alt="" style={{ width: 36, height: 38, borderRadius: 8 }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {itemTotalsList.map((it, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 8, background: "linear-gradient(160deg,#1B4B2B,#12331D)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 18, padding: 6, boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.12)" }}>
                <img src={itemImg(it.name)} alt="" style={{ width: 62, height: 62, borderRadius: 16, objectFit: "cover", flexShrink: 0, boxShadow: "0 5px 10px rgba(0,0,0,.6)" }} />
                <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}>
                  <div style={{ fontSize: 13, fontWeight: 800, wordBreak: "break-word" }}>{it.name}</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: it.balance >= 0 ? GOLD : "#ff6b63", lineHeight: 1.2 }}>{it.balance.toLocaleString()} <span style={{ fontSize: 10, fontWeight: 700 }}>كجم</span></div>
                  <div style={{ fontSize: 9, color: "#9FC2AB" }}>وارد {it.in.toLocaleString()} • صادر {it.out.toLocaleString()}{it.ret ? ` • مرتجع ${it.ret.toLocaleString()}` : ""}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {allRows.length > 0 && (() => {
        const meta = {
          received: { label: "وارد", icon: "⬇️", color: C.green, sign: "+", bg: "rgba(46,139,78,.12)" },
          dispatched: { label: "صرف", icon: "⬆️", color: C.red, sign: "-", bg: "rgba(180,55,43,.12)" },
          returned: { label: "مرتجع للمكتب", icon: "↩️", color: C.red, sign: "-", bg: "rgba(180,55,43,.12)" },
        };
        const filters = [["all", "الكل"], ["received", "وارد"], ["dispatched", "صرف"], ["returned", "مرتجع"]];
        const rows = allRows.filter(r => logFilter === "all" || r._type === logFilter).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        const days = [];
        rows.forEach(r => { let d = days[days.length - 1]; if (!d || d.date !== r.date) { d = { date: r.date, rows: [] }; days.push(d); } d.rows.push(r); });
        return (
          <div className="card">
            <div className="card-t">📋 سجل المخزن</div>
            <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
              {filters.map(([k, l]) => (
                <button key={k} onClick={() => setLogFilter(k)} style={{ border: `1px solid ${logFilter === k ? C.accent : C.border}`, background: logFilter === k ? C.accent : "transparent", color: logFilter === k ? "#fff" : C.text, borderRadius: 14, padding: "4px 12px", fontSize: 12, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>{l}</button>
              ))}
            </div>
            {days.length === 0 && <div className="empty"><div className="ico">📭</div><p>لا توجد حركات</p></div>}
            {days.map(d => (
              <div key={d.date}>
                <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, padding: "8px 2px 4px", borderBottom: `1px solid ${C.border}` }}>📅 {d.date}</div>
                {d.rows.map(r => {
                  const m = meta[r._type];
                  const title = r._type === "received" ? "وارد" : r._type === "dispatched" ? (r.barn || "صرف") : "مرتجع للمكتب";
                  const sub = [r.item, r.notes].filter(Boolean).join(" — ");
                  return (
                    <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 2px", borderBottom: `1px solid ${C.border}` }}>
                      <div style={{ width: 34, height: 34, borderRadius: 8, background: m.bg, display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 auto", fontSize: 16 }}>{m.icon}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
                        {sub && <div style={{ fontSize: 12, color: C.muted, wordBreak: "break-word" }}>{sub}</div>}
                      </div>
                      <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: m.color }}>{m.sign}{num(r.qty).toLocaleString()}</div>
                        <div style={{ fontSize: 11, color: C.muted }}>كجم</div>
                      </div>
                      {canEdit && <div style={{ display: "flex", gap: 3, flex: "0 0 auto" }}><button className="btn btn-n btn-xs" onClick={() => setEditRec({ ...r })}>✏️</button>{isAdmin && <button className="btn btn-d btn-xs" onClick={() => deleteEntry(r._type, r.id)}>🗑️</button>}</div>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}

// ========== MEDICINE STORE ==========
function MedStorePage({ siteId, data, onUpdate, isAdmin, currentUser, onBack }) {
  const canEdit = !!onUpdate;
  const site = SITES.find(s => s.id === siteId);
  const medStore = data?.sites?.[siteId]?.medStore || { received: [], returned: [] };
  const receivedList = medStore.received || [];
  const returnedList = medStore.returned || [];
  const emptyItem = () => ({ id: genId(), name: "", qty: "", unit: "مل", notes: "" });
  const [form, setForm] = useState({ date: new Date().toISOString().split("T")[0], items: [emptyItem()] });
  const [retForm, setRetForm] = useState({ date: new Date().toISOString().split("T")[0], items: [emptyItem()] });
  const [editRec, setEditRec] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saved, setSaved] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [search, setSearch] = useState("");
  const [openForm, setOpenForm] = useState(null);
  const [showAllItems, setShowAllItems] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedRec, setSelectedRec] = useState(null);

  const updateItem = (setter, id, field, val) => setter(p => ({ ...p, items: p.items.map(it => it.id === id ? { ...it, [field]: val } : it) }));
  const addItemRow = (setter) => setter(p => ({ ...p, items: [...p.items, emptyItem()] }));
  const removeItemRow = (setter, id) => setter(p => ({ ...p, items: p.items.length > 1 ? p.items.filter(it => it.id !== id) : p.items }));

  const deepUpdate = (newReceived, newReturned) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites[siteId]) return;
    d.sites[siteId].medStore = { received: newReceived !== undefined ? newReceived : receivedList, returned: newReturned !== undefined ? newReturned : returnedList };
    onUpdate(d);
  };

  const addRec = () => {
    if (!canEdit) return;
    const validItems = form.items.filter(it => it.name && it.qty);
    if (validItems.length === 0) return;
    const invoiceId = genId();
    const newRecords = validItems.map(it => ({ id: genId(), invoiceId, date: form.date, name: it.name.trim(), qty: it.qty, unit: it.unit, notes: it.notes || "" }));
    deepUpdate([...receivedList, ...newRecords], undefined);
    setSaved("received"); setTimeout(() => setSaved(""), 2000);
    setForm({ date: form.date, items: [emptyItem()] });
  };

  const addReturn = () => {
    if (!canEdit) return;
    const validItems = retForm.items.filter(it => it.name && it.qty);
    if (validItems.length === 0) return;
    const invoiceId = genId();
    const newRecords = validItems.map(it => ({ id: genId(), invoiceId, date: retForm.date, name: it.name.trim(), qty: it.qty, unit: it.unit, notes: it.notes || "" }));
    deepUpdate(undefined, [...returnedList, ...newRecords]);
    setSaved("returned"); setTimeout(() => setSaved(""), 2000);
    setRetForm({ date: retForm.date, items: [emptyItem()] });
  };

  const saveEdit = () => {
    if (!editRec) return;
    if (editRec._type === "returned") {
      deepUpdate(undefined, returnedList.map(r => r.id === editRec.id ? editRec : r));
    } else {
      deepUpdate(receivedList.map(r => r.id === editRec.id ? editRec : r), undefined);
    }
    setEditRec(null);
  };

  const deleteEntry = (type, id) => {
    setConfirm({ msg: "هتمسح السجل ده؟", fn: () => {
      if (type === "returned") deepUpdate(undefined, returnedList.filter(r => r.id !== id));
      else deepUpdate(receivedList.filter(r => r.id !== id), undefined);
    }});
  };

  // إجمالي كل صنف (وارد - مرتجع للمكتب = الرصيد)
  const itemTotals = {};
  receivedList.forEach(r => {
    const key = (r.name || "بدون اسم").trim();
    if (!itemTotals[key]) itemTotals[key] = { in: 0, ret: 0, unit: r.unit || "" };
    itemTotals[key].in += num(r.qty);
  });
  returnedList.forEach(r => {
    const key = (r.name || "بدون اسم").trim();
    if (!itemTotals[key]) itemTotals[key] = { in: 0, ret: 0, unit: r.unit || "" };
    itemTotals[key].ret += num(r.qty);
    if (!itemTotals[key].unit) itemTotals[key].unit = r.unit || "";
  });
  const itemTotalsList = Object.entries(itemTotals).map(([name, v]) => ({ name, in: v.in, ret: v.ret, total: v.in - v.ret, unit: v.unit }));

  const totalReturnedAll = returnedList.reduce((s, r) => s + num(r.qty), 0);

  const filteredTotals = itemTotalsList.filter(it => !search || it.name.toLowerCase().includes(search.toLowerCase()));
  const allRows = [...receivedList.map(r => ({ ...r, _type: "received" })), ...returnedList.map(r => ({ ...r, _type: "returned" }))];
  const filteredRows = allRows.filter(r => (!search || (r.name || "").toLowerCase().includes(search.toLowerCase())) && (!selectedItem || r.name === selectedItem)).sort((a, b) => a.date === b.date ? String(a.invoiceId || "").localeCompare(String(b.invoiceId || "")) : (a.date > b.date ? 1 : -1));

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";
  const panel = { background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, boxShadow: "0 14px 28px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
  const bottleFor = (name) => ((name || "").length % 2 ? ph("m-b1.png") : ph("m-b2.png"));

  return (
    <div style={{ padding: "14px 14px 20px", background: "#12311D", color: "#fff", minHeight: "100vh" }}>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editRec && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل سجل {editRec._type === "returned" ? "المرتجع" : "الوارد"}</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={editRec.date} onChange={e => setEditRec(p => ({ ...p, date: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">اسم الدواء</label><input className="inp" value={editRec.name} onChange={e => setEditRec(p => ({ ...p, name: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الكمية</label><input className="inp" type="number" value={editRec.qty} onChange={e => setEditRec(p => ({ ...p, qty: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الوحدة</label><select className="inp" value={editRec.unit} onChange={e => setEditRec(p => ({ ...p, unit: e.target.value }))}><option value="مل">مل</option><option value="جم">جم</option><option value="كجم">كجم</option><option value="لتر">لتر</option><option value="عبوة">عبوة</option></select></div>
              <div className="fg"><label className="lbl">ملاحظات</label><input className="inp" value={editRec.notes || ""} onChange={e => setEditRec(p => ({ ...p, notes: e.target.value }))} /></div>
            </div>
            <div style={{ display: "flex", gap: 8 }}><button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditRec(null)}>إلغاء</button><button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button></div>
          </div>
        </div>
      )}

      {showReport && (
        <SimpleReport
          title="تقرير مخزن الدواء"
          badge={`الموقع: ${site.name}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">إجمالي الأصناف</div>
              <table className="a4tbl">
                <thead><tr><th>الدواء</th><th>إجمالي الوارد</th><th>مرتجع للمكتب</th><th>الرصيد</th><th>الوحدة</th></tr></thead>
                <tbody>{itemTotalsList.map((it, i) => (<tr key={i}><td><strong>{it.name}</strong></td><td>+{it.in}</td><td>-{it.ret}</td><td><strong>{it.total}</strong></td><td>{it.unit}</td></tr>))}</tbody>
              </table>
              <div className="a4sechead">سجل الوارد والمرتجع</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>النوع</th><th>الدواء</th><th>الكمية</th><th>الوحدة</th><th>ملاحظات</th></tr></thead>
                <tbody>{[...allRows].sort((a, b) => a.date > b.date ? 1 : -1).map((r, i) => (<tr key={i}><td>{r.date}</td><td>{r._type === "received" ? "وارد" : "مرتجع للمكتب"}</td><td>{r.name}</td><td>{r._type === "received" ? "+" : "-"}{r.qty}</td><td>{r.unit}</td><td>{r.notes || "-"}</td></tr>))}</tbody>
              </table>
            </>
          }
        />
      )}

      <div style={{ ...panel, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div onClick={onBack} style={{ padding: "8px 14px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>رجوع ←</div>
          <div style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 900, minWidth: 0 }}>مخزن دواء {site.name}</div>
          <img src={ph("m-pill.png")} alt="" style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0 }} />
          <div onClick={() => setShowReport(true)} style={{ padding: "8px 12px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>🖨️ تقرير</div>
        </div>
        <div style={{ fontSize: 10.5, color: "#C7DECF", textAlign: "center", marginTop: 8 }}>مخزن الدواء — وارد ومرتجع للمكتب، رصيد تراكمي بالكمية</div>
      </div>

      {saved === "received" && <div className="alert alert-ok">✅ تم إضافة الوارد</div>}
      {saved === "returned" && <div className="alert alert-ok">✅ تم تسجيل المرتجع للمكتب</div>}

      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#13361F,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 26, padding: "4px 6px 4px 16px", marginBottom: 12, boxShadow: "inset 0 4px 10px rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.1)" }}>
        <input style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "#fff", fontFamily: "Cairo", fontSize: 14, padding: "11px 4px", minWidth: 0 }} placeholder="ابحث عن دواء..." value={search} onChange={e => setSearch(e.target.value)} />
        <span style={{ fontSize: 18, padding: "0 8px" }}>🔍</span>
      </div>

      {canEdit && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 14 }}>
          <button onClick={() => setOpenForm(openForm === "received" ? null : "received")} style={{ background: `linear-gradient(180deg, #FFF27A, ${GOLD2})`, color: "#2a1b05", border: "none", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 900, fontSize: 14, cursor: "pointer", boxShadow: openForm === "received" ? "inset 0 4px 10px rgba(0,0,0,.45)" : "0 8px 16px rgba(217,149,26,.45), inset 0 2px 0 rgba(255,255,255,.6), inset 0 -4px 8px rgba(130,70,0,.45)" }}>⬇️ إضافة فاتورة وارد</button>
          <button onClick={() => setOpenForm(openForm === "returned" ? null : "returned")} style={{ background: "linear-gradient(180deg,#1F6E39,#104F25)", color: "#fff", border: "1.5px solid #4a86d8", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 800, fontSize: 14, cursor: "pointer", boxShadow: openForm === "returned" ? "inset 0 4px 10px rgba(0,0,0,.5)" : "0 8px 16px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}>↩️ مرتجع للمكتب</button>
        </div>
      )}

      {canEdit && openForm === "received" && (
        <div className="card">
          <div className="card-t">📥 إضافة وارد دواء (فاتورة)</div>
          <div className="fg" style={{ marginBottom: 10, maxWidth: 220 }}><label className="lbl">تاريخ الفاتورة</label><input className="inp" type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} /></div>
          {form.items.map((it, idx) => (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 8, flexWrap: "wrap", background: C.cardAlt, padding: 10, borderRadius: 8, border: `1px solid ${C.border}` }}>
              <div className="fg" style={{ flex: "2 1 140px" }}><label className="lbl">صنف {idx + 1}</label><input className="inp" value={it.name} onChange={e => updateItem(setForm, it.id, "name", e.target.value)} placeholder="اسم الدواء" /></div>
              <div className="fg" style={{ flex: "1 1 90px" }}><label className="lbl">الكمية</label><input className="inp" type="number" value={it.qty} onChange={e => updateItem(setForm, it.id, "qty", e.target.value)} /></div>
              <div className="fg" style={{ flex: "1 1 90px" }}><label className="lbl">الوحدة</label><select className="inp" value={it.unit} onChange={e => updateItem(setForm, it.id, "unit", e.target.value)}><option value="مل">مل</option><option value="جم">جم</option><option value="كجم">كجم</option><option value="لتر">لتر</option><option value="عبوة">عبوة</option></select></div>
              <div className="fg" style={{ flex: "2 1 140px" }}><label className="lbl">ملاحظة على الصنف (اختياري)</label><input className="inp" value={it.notes} onChange={e => updateItem(setForm, it.id, "notes", e.target.value)} placeholder="مثال: رقم التشغيلة..." /></div>
              {form.items.length > 1 && <button className="btn btn-d btn-xs" onClick={() => removeItemRow(setForm, it.id)}>🗑️</button>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            <button className="btn btn-n btn-sm" onClick={() => addItemRow(setForm)}>➕ إضافة صنف تاني</button>
            <button className="btn btn-s btn-sm" onClick={addRec}>💾 حفظ الفاتورة ({form.items.filter(i => i.name && i.qty).length} صنف)</button>
          </div>
        </div>
      )}

      {canEdit && openForm === "returned" && (
        <div className="card">
          <div className="card-t">↩️ مرتجع للمكتب (فاتورة)</div>
          <div className="fg" style={{ marginBottom: 10, maxWidth: 220 }}><label className="lbl">التاريخ</label><input className="inp" type="date" value={retForm.date} onChange={e => setRetForm(p => ({ ...p, date: e.target.value }))} /></div>
          {retForm.items.map((it, idx) => (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 8, flexWrap: "wrap", background: C.cardAlt, padding: 10, borderRadius: 8, border: `1px solid ${C.border}` }}>
              <div className="fg" style={{ flex: "2 1 140px" }}><label className="lbl">صنف {idx + 1}</label><input className="inp" value={it.name} onChange={e => updateItem(setRetForm, it.id, "name", e.target.value)} placeholder="اسم الدواء" /></div>
              <div className="fg" style={{ flex: "1 1 90px" }}><label className="lbl">الكمية</label><input className="inp" type="number" value={it.qty} onChange={e => updateItem(setRetForm, it.id, "qty", e.target.value)} /></div>
              <div className="fg" style={{ flex: "1 1 90px" }}><label className="lbl">الوحدة</label><select className="inp" value={it.unit} onChange={e => updateItem(setRetForm, it.id, "unit", e.target.value)}><option value="مل">مل</option><option value="جم">جم</option><option value="كجم">كجم</option><option value="لتر">لتر</option><option value="عبوة">عبوة</option></select></div>
              <div className="fg" style={{ flex: "2 1 140px" }}><label className="lbl">ملاحظة على الصنف (اختياري)</label><input className="inp" value={it.notes} onChange={e => updateItem(setRetForm, it.id, "notes", e.target.value)} /></div>
              {retForm.items.length > 1 && <button className="btn btn-d btn-xs" onClick={() => removeItemRow(setRetForm, it.id)}>🗑️</button>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            <button className="btn btn-n btn-sm" onClick={() => addItemRow(setRetForm)}>➕ إضافة صنف تاني</button>
            <button className="btn btn-d btn-sm" onClick={addReturn}>↩️ حفظ المرتجع ({retForm.items.filter(i => i.name && i.qty).length} صنف)</button>
          </div>
        </div>
      )}

      <div style={{ ...panel, padding: 12, marginBottom: 14 }}>
        {(() => {
          // الأقل رصيدًا أولًا؛ مع البحث بنعرض كل المطابق، وبدون بحث بنعرض أول 5 والباقي تحت "عرض الكل"
          const sorted = filteredTotals.slice().sort((a, b) => num(a.total) - num(b.total));
          const visible = search || showAllItems ? sorted : sorted.slice(0, 5);
          const hidden = sorted.length - visible.length;
          const statusColor = (it) => {
            const bal = num(it.total), inn = num(it.in);
            if (bal <= 0) return "#ff6b63";
            if (inn > 0 && bal / inn < 0.2) return "#ffa23a";
            return "#33e05a";
          };
          return (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 20, background: `linear-gradient(180deg, #FFC94D, ${GOLD2})`, color: "#2a1b05", fontWeight: 900, fontSize: 13, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.5)" }}><img src={ph("m-box.png")} alt="" style={{ width: 24, height: 24, borderRadius: 6 }} />{filteredTotals.length} صنف</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ fontSize: 17, fontWeight: 900 }}>إجمالي الأصناف</div>
                  <img src={ph("m-items.png")} alt="" style={{ width: 34, height: 40, borderRadius: 8 }} />
                </div>
              </div>
              {selectedItem && <div style={{ fontSize: 11, color: GOLD, marginBottom: 6 }}>الفواتير معروضة لـ "{selectedItem}" فقط — اضغط عليه تاني لإلغاء التحديد</div>}
              {sorted.length === 0 ? (
                <div style={{ textAlign: "center", color: "#9FC2AB", padding: 24 }}>{search ? "لا توجد نتائج مطابقة" : "لا توجد أدوية في المخزن"}</div>
              ) : (
                <div style={{ background: "linear-gradient(180deg,#163C23,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.1)", borderRadius: 18, overflow: "hidden", boxShadow: "inset 0 4px 10px rgba(0,0,0,.45)" }}>
                  <div style={{ display: "flex", alignItems: "center", padding: "9px 12px", fontSize: 12, fontWeight: 800, color: "#E5F2E9", borderBottom: "1px solid rgba(255,255,255,.1)" }}>
                    <span style={{ flex: 1 }}>🏷️ الصنف</span><span style={{ width: 60, textAlign: "center" }}>وارد ↑</span><span style={{ width: 84, textAlign: "center" }}>الرصيد 🪙</span>
                  </div>
                  {visible.map((it) => {
                    const isSel = selectedItem === it.name;
                    const col = statusColor(it);
                    return (
                      <div key={it.name} onClick={() => setSelectedItem(isSel ? null : it.name)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderTop: "1px solid rgba(255,255,255,.08)", cursor: "pointer", background: isSel ? "rgba(190,255,190,.18)" : undefined }}>
                        <img src={bottleFor(it.name)} alt="" style={{ width: 28, height: 38, objectFit: "contain", borderRadius: 4, flexShrink: 0, filter: "drop-shadow(0 3px 4px rgba(0,0,0,.6))" }} />
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: col, boxShadow: `0 0 6px ${col}`, flexShrink: 0 }} />
                        <span style={{ flex: 1, fontSize: 13.5, fontWeight: 800, minWidth: 0, wordBreak: "break-word" }}>{it.name}</span>
                        <span style={{ width: 52, textAlign: "center", fontSize: 14, fontWeight: 900 }}>{it.in}</span>
                        <span style={{ width: 84, textAlign: "center", fontSize: 14, fontWeight: 900, color: col }}>{it.total} {it.unit}</span>
                      </div>
                    );
                  })}
                  {!search && sorted.length > 5 && (
                    <div onClick={() => setShowAllItems(v => !v)} style={{ textAlign: "center", padding: "10px", fontSize: 12.5, fontWeight: 800, color: GOLD, cursor: "pointer", borderTop: "1px solid rgba(255,255,255,.08)" }}>{showAllItems ? "عرض أقل" : `عرض الكل (${hidden} صنف إضافي)`}</div>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </div>

      {filteredRows.length > 0 && (() => {
        // كل فاتورة في بطاقة لوحدها: نجمع الأصناف اللي ليها نفس invoiceId (ونفس النوع)
        const invoices = [];
        const byKey = {};
        filteredRows.forEach(r => {
          const key = `${r.invoiceId || r.id}-${r._type}`;
          if (!byKey[key]) { byKey[key] = { key, date: r.date, type: r._type, rows: [] }; invoices.push(byKey[key]); }
          byKey[key].rows.push(r);
        });
        return (
          <div style={{ ...panel, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ padding: "6px 14px", borderRadius: 20, background: `linear-gradient(180deg, #FFC94D, ${GOLD2})`, color: "#2a1b05", fontWeight: 900, fontSize: 13, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.5)" }}>{invoices.length} فاتورة</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}><div style={{ fontSize: 17, fontWeight: 900 }}>الفواتير</div><img src={ph("m-doc.png")} alt="" style={{ width: 28, height: 32, borderRadius: 4 }} /></div>
            </div>
            {invoices.map(inv => (
              <div key={inv.key} style={{ background: "linear-gradient(160deg,#1B4B2B,#12331D)", border: `1.5px solid ${inv.type === "received" ? "rgba(51,224,90,.4)" : "rgba(255,107,99,.4)"}`, borderRadius: 18, padding: 10, marginBottom: 10, boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.12)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                  <strong style={{ fontSize: 14 }}>📅 {inv.date}</strong>
                  <span style={{ fontSize: 11.5, fontWeight: 800, padding: "4px 12px", borderRadius: 16, background: inv.type === "received" ? "linear-gradient(160deg, rgba(51,194,77,.4), rgba(10,70,25,.5))" : "linear-gradient(160deg, rgba(255,107,99,.4), rgba(80,20,20,.5))", border: `1px solid ${inv.type === "received" ? "#33c24d" : "#ff6b63"}`, color: inv.type === "received" ? "#a8f0b4" : "#ffb4ae" }}>{inv.type === "received" ? "✔ فاتورة وارد" : "↩ مرتجع للمكتب"} · {inv.rows.length} صنف</span>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead><tr style={{ background: `linear-gradient(180deg, #8a5a10, #5c3b08)`, color: "#fff" }}>{["الدواء", "الكمية", "الوحدة", "ملاحظات"].concat(canEdit ? ["إجراء"] : []).map(t => <th key={t} style={{ padding: "8px 6px", fontWeight: 800, textAlign: "center", whiteSpace: "nowrap" }}>{t}</th>)}</tr></thead>
                    <tbody>
                      {inv.rows.map(r => {
                        const isSel = selectedRec === r.id;
                        return (
                          <tr key={r.id} onClick={() => setSelectedRec(isSel ? null : r.id)} style={{ cursor: "pointer", background: isSel ? "rgba(190,255,190,.18)" : undefined, borderTop: "1px solid rgba(255,255,255,.08)" }}>
                            <td style={{ padding: "8px 6px", fontWeight: 800 }}>💊 {r.name}</td>
                            <td style={{ padding: "8px 6px", textAlign: "center", fontWeight: 900, color: r._type === "received" ? "#33e05a" : "#ff6b63" }}>{r._type === "received" ? "+" : "-"}{r.qty}</td>
                            <td style={{ padding: "8px 6px", textAlign: "center" }}>{r.unit}</td>
                            <td style={{ padding: "8px 6px", textAlign: "center", color: "#C7DECF" }}>{r.notes || "-"}</td>
                            {canEdit && <td style={{ padding: "6px" }}><div style={{ display: "flex", gap: 5, justifyContent: "center" }}><img src={ph("m-edit.png")} alt="تعديل" onClick={e => { e.stopPropagation(); setEditRec({ ...r }); }} style={{ width: 30, height: 30, borderRadius: 8, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />{isAdmin && <img src={ph("m-del.png")} alt="حذف" onClick={e => { e.stopPropagation(); deleteEntry(r._type, r.id); }} style={{ width: 30, height: 30, borderRadius: 8, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />}</div></td>}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}

// ========== PRINT REPORT ==========
// ========== SIMPLE A4 REPORT (generic, for medicine/feed/gas store pages) ==========
function SimpleReport({ title, badge, currentUser, sections, onClose }) {
  const now = new Date();
  const reportNo = `${now.toISOString().split("T")[0].replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6)}`;

  return (
    <div className="print-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.85)", zIndex: 600, overflowY: "auto", padding: "14px 8px" }}>
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          html, body { height: auto !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          body * { visibility: hidden !important; }
          .printable-report, .printable-report * { visibility: visible !important; }
          .print-overlay { position: static !important; inset: auto !important; overflow: visible !important; height: auto !important; padding: 0 !important; background: #fff !important; }
          .printable-report { position: static !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 6mm 8mm !important; border: none !important; box-shadow: none !important; background: #fff !important; }
          .np { display: none !important; }
        }
        .a4page{background:#fff;color:#111;direction:rtl;font-family:Arial,Cairo,sans-serif;max-width:780px;margin:0 auto;padding:30px 34px;border:1px solid #000;box-shadow:0 0 0 1px #000}
        .a4head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:14px;margin-bottom:14px}
        .a4title{font-size:19px;font-weight:800;text-align:center;flex:1}
        .a4sub{font-size:14px;font-weight:700;text-align:center;margin-top:2px}
        .a4badge{background:#000;color:#fff;padding:6px 18px;border-radius:6px;font-size:12px;font-weight:700;display:inline-block;margin:8px auto 14px;text-align:center}
        .a4meta{display:flex;justify-content:space-between;border-top:1px solid #000;border-bottom:1px solid #000;padding:10px 0;margin-bottom:16px;font-size:11px}
        .a4meta .mlabel{color:#444;font-size:10px}
        .a4meta .mval{font-weight:700;font-size:12px}
        .a4sechead{text-align:center;font-size:13px;font-weight:800;margin:18px 0 10px;position:relative}
        .a4sechead::before,.a4sechead::after{content:"";display:inline-block;width:60px;height:1px;background:#999;vertical-align:middle;margin:0 8px}
        .a4stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-bottom:6px}
        .a4box{border:1px solid #000;border-radius:8px;padding:12px 16px;text-align:center;min-width:110px;flex:1}
        .a4box .v{font-size:20px;font-weight:800}
        .a4box .l{font-size:10px;color:#444;margin-top:3px}
        .a4tbl{width:100%;border-collapse:collapse;margin-bottom:6px;font-size:11px}
        .a4tbl th{background:#f2f2f2;border:1px solid #000;padding:7px;font-weight:800}
        .a4tbl td{border:1px solid #000;padding:6px}
        .siggrid{display:flex;justify-content:space-between;margin-top:30px;padding-top:16px}
        .sigbox{text-align:center;width:45%}
        .sigline{border-bottom:1px solid #000;height:50px;margin-bottom:6px}
        .stampcircle{width:90px;height:90px;border:2px dashed #999;border-radius:50%;margin:0 auto 6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:11px;text-align:center}
        .a4footer{text-align:center;font-size:10px;color:#666;margin-top:20px;border-top:1px solid #000;padding-top:8px}
      `}</style>

      <div className="np" style={{ display: "flex", gap: 10, justifyContent: "center", marginBottom: 12 }}>
        <button onClick={() => window.print()} style={{ padding: "8px 20px", background: "#1AE85F", color: "#fff", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>🖨️ طباعة</button>
        <button onClick={onClose} style={{ padding: "8px 20px", background: "#eee", color: "#333", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>✕ إغلاق</button>
      </div>

      <div className="a4page printable-report">
        <div className="a4head">
          <img src="/logo-round.png" alt="logo" style={{ width: 70, height: 70, objectFit: "contain" }} onError={e => { e.target.style.display = "none"; }} />
          <div style={{ flex: 1 }}>
            <div className="a4title">{title}</div>
            <div className="a4sub">مزارع أبوشريف</div>
          </div>
          <div style={{ width: 70 }} />
        </div>

        {badge && <div style={{ textAlign: "center" }}><span className="a4badge">{badge}</span></div>}

        <div className="a4meta">
          <div><div className="mlabel">رقم التقرير</div><div className="mval">{reportNo}</div></div>
          <div><div className="mlabel">اسم المستخدم</div><div className="mval">👤 {currentUser?.username || "-"}</div></div>
          <div><div className="mlabel">تاريخ ووقت الطباعة</div><div className="mval">{now.toLocaleDateString("en-GB")} {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div></div>
        </div>

        {sections}

        <div className="siggrid">
          <div className="sigbox">
            <div className="sigline" />
            <div style={{ fontWeight: 700, fontSize: 12 }}>توقيع مدير المزرعة</div>
          </div>
          <div className="sigbox">
            <div className="stampcircle">ختم<br />المدير</div>
          </div>
        </div>

        <div className="a4footer">مزارع أبوشريف | ABO SHERIF FARMS — تم إنشاء التقرير بتاريخ {now.toLocaleDateString("en-GB")} الساعة {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div>
      </div>
    </div>
  );
}

// ========== PRINT REPORT (PER BARN) ==========
function PrintReport({ session, siteName, barnName, currentUser, onClose, siteBreed, siteReceiveWeight }) {
  const totalMort = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
  const totalFeed = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).feed, 0);
  const remaining = num(session.birdCount) - totalMort;
  const mortRate = session.birdCount ? ((totalMort / num(session.birdCount)) * 100).toFixed(2) : 0;
  const age = calcAge(session.startDate, session.endDate);
  const lastW = (session.weeklyWeights || []).slice(-1)[0];
  const fcr = lastW ? calcFCR(totalFeed, num(lastW.avgWeight), remaining) : "-";
  const allMeds = (session.dailyRecords || []).flatMap(r => (r.medicines || []).map(m => ({ ...m, date: r.date, age: session.startDate ? Math.floor((new Date(r.date) - new Date(session.startDate)) / 86400000) : "-" })));
  const ageOfW = (w) => w.age != null && w.age !== "" ? num(w.age) : (w.week != null ? num(w.week) * 7 : 0);
  const feedUpToAge = (ageDays) => {
    const start = new Date(session.startDate);
    return (session.dailyRecords || []).filter(r => (new Date(r.date) - start) / 86400000 <= ageDays).reduce((s, r) => s + calcDayStats(r).feed, 0);
  };
  const now = new Date();
  const reportNo = `${now.toISOString().split("T")[0].replace(/-/g, "")}-${barnName ? barnName.replace(/\D/g, "") || "1" : "1"}`;

  return (
    <div className="print-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.85)", zIndex: 600, overflowY: "auto", padding: "14px 8px" }}>
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          html, body { height: auto !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          body * { visibility: hidden !important; }
          .printable-report, .printable-report * { visibility: visible !important; }
          .print-overlay { position: static !important; inset: auto !important; overflow: visible !important; height: auto !important; padding: 0 !important; background: #fff !important; }
          .printable-report { position: static !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 6mm 8mm !important; border: none !important; box-shadow: none !important; background: #fff !important; }
          .np { display: none !important; }
        }
        .a4page{background:#fff;color:#111;direction:rtl;font-family:Arial,Cairo,sans-serif;max-width:780px;margin:0 auto;padding:30px 34px;border:1px solid #000;box-shadow:0 0 0 1px #000}
        .a4head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:14px;margin-bottom:14px}
        .a4title{font-size:19px;font-weight:800;text-align:center;flex:1}
        .a4sub{font-size:14px;font-weight:700;text-align:center;margin-top:2px}
        .a4badge{background:#000;color:#fff;padding:6px 18px;border-radius:6px;font-size:12px;font-weight:700;display:inline-block;margin:8px auto 14px;text-align:center}
        .a4meta{display:flex;justify-content:space-between;border-top:1px solid #000;border-bottom:1px solid #000;padding:10px 0;margin-bottom:16px;font-size:11px}
        .a4meta .mlabel{color:#444;font-size:10px}
        .a4meta .mval{font-weight:700;font-size:12px}
        .a4sechead{text-align:center;font-size:13px;font-weight:800;margin:18px 0 10px;position:relative}
        .a4sechead::before,.a4sechead::after{content:"";display:inline-block;width:60px;height:1px;background:#999;vertical-align:middle;margin:0 8px}
        .a4stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-bottom:6px}
        .a4box{border:1px solid #000;border-radius:8px;padding:12px 16px;text-align:center;min-width:110px;flex:1}
        .a4box .v{font-size:20px;font-weight:800}
        .a4box .l{font-size:10px;color:#444;margin-top:3px}
        .a4tbl{width:100%;border-collapse:collapse;margin-bottom:6px;font-size:11px}
        .a4tbl th{background:#f2f2f2;border:1px solid #000;padding:7px;font-weight:800}
        .a4tbl td{border:1px solid #000;padding:6px}
        .siggrid{display:flex;justify-content:space-between;margin-top:30px;padding-top:16px}
        .sigbox{text-align:center;width:45%}
        .sigline{border-bottom:1px solid #000;height:50px;margin-bottom:6px;display:flex;align-items:flex-end;justify-content:center}
        .stampcircle{width:90px;height:90px;border:2px dashed #999;border-radius:50%;margin:0 auto 6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:11px;text-align:center}
        .a4footer{text-align:center;font-size:10px;color:#666;margin-top:20px;border-top:1px solid #000;padding-top:8px}
      `}</style>
      <div className="np" style={{ display: "flex", gap: 10, justifyContent: "center", marginBottom: 12 }}>
        <button onClick={() => window.print()} style={{ padding: "8px 20px", background: "#1AE85F", color: "#fff", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>🖨️ طباعة</button>
        <button onClick={onClose} style={{ padding: "8px 20px", background: "#eee", color: "#333", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>✕ إغلاق</button>
      </div>

      <div className="a4page printable-report">
        <div className="a4head">
          <img src="/logo-round.png" alt="logo" style={{ width: 70, height: 70, objectFit: "contain" }} onError={e => { e.target.style.display = "none"; }} />
          <div style={{ flex: 1 }}>
            <div className="a4title">تقرير دورة تسمين</div>
            <div className="a4sub">مزارع أبوشريف</div>
          </div>
          <div style={{ width: 70 }} />
        </div>

        <div style={{ textAlign: "center" }}><span className="a4badge">العنبر: {barnName} — {siteName}</span></div>

        <div className="a4meta">
          <div><div className="mlabel">رقم التقرير</div><div className="mval">{reportNo}</div></div>
          <div><div className="mlabel">اسم المستخدم</div><div className="mval">👤 {currentUser?.username || "-"}</div></div>
          <div><div className="mlabel">تاريخ ووقت الطباعة</div><div className="mval">{now.toLocaleDateString("en-GB")} {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div></div>
        </div>

        <div className="a4sechead">ملخص الدورة</div>
        <div className="a4stats">
          <div className="a4box"><div className="v">{num(session.birdCount).toLocaleString()}</div><div className="l">الطيور الأولية</div></div>
          <div className="a4box"><div className="v">{remaining.toLocaleString()}</div><div className="l">الطيور الحالية</div></div>
          <div className="a4box"><div className="v">{totalMort.toLocaleString()}</div><div className="l">إجمالي النافق</div></div>
          <div className="a4box"><div className="v">{mortRate}%</div><div className="l">نسبة النفوق</div></div>
          <div className="a4box"><div className="v">{totalFeed.toFixed(0)} كجم</div><div className="l">إجمالي العلف</div></div>
          <div className="a4box"><div className="v">{fmtG(feedPerBirdG(totalFeed, remaining))}</div><div className="l">متوسط استهلاك الطائر</div></div>
          {lastW && <div className="a4box"><div className="v">{lastW.avgWeight} جم</div><div className="l">آخر متوسط وزن</div></div>}
          <div className="a4box"><div className="v">{fcr}</div><div className="l">FCR</div></div>
          <div className="a4box"><div className="v">{age} يوم</div><div className="l">عمر الدورة</div></div>
          {siteBreed && <div className="a4box"><div className="v" style={{ fontSize: 15 }}>{siteBreed}</div><div className="l">السلالة</div></div>}
          {siteReceiveWeight && <div className="a4box"><div className="v">{siteReceiveWeight} جم</div><div className="l">وزن الاستلام</div></div>}
        </div>

        {(session.dailyRecords || []).length > 0 && (
          <>
            <div className="a4sechead">السجلات اليومية</div>
            <table className="a4tbl">
              <thead><tr><th>التاريخ</th><th>العمر</th><th>نافق ل</th><th>نافق ن</th><th>إج نافق</th><th>علف ل</th><th>علف ن</th><th>إج علف</th></tr></thead>
              <tbody>
                {(session.dailyRecords || []).map((r, i) => {
                  const s = calcDayStats(r);
                  const dayAge = session.startDate ? Math.floor((new Date(r.date) - new Date(session.startDate)) / 86400000) : "-";
                  return (<tr key={i}><td>{r.date}</td><td><strong>{dayAge}</strong></td><td>{r.night.mortality || 0}</td><td>{r.day.mortality || 0}</td><td><strong>{s.mortality}</strong></td><td>{r.night.feed || 0}</td><td>{r.day.feed || 0}</td><td><strong>{s.feed}</strong></td></tr>);
                })}
              </tbody>
            </table>
          </>
        )}

        {(session.weeklyWeights || []).length > 0 && (
          <>
            <div className="a4sechead">الوزن حسب العمر ومعامل التحويل</div>
            <table className="a4tbl">
              <thead><tr><th>العمر</th><th>متوسط الوزن</th><th>إجمالي العلف</th><th>FCR</th><th>ملاحظة</th></tr></thead>
              <tbody>
                {(session.weeklyWeights || []).map((w, i) => {
                  const ad = ageOfW(w);
                  const tf = feedUpToAge(ad);
                  const f = calcFCR(tf, num(w.avgWeight), remaining);
                  return (<tr key={i}><td>{ad} يوم</td><td>{w.avgWeight} جم</td><td>{tf.toFixed(0)} كجم</td><td><strong>{f}</strong></td><td>{w.note || "-"}</td></tr>);
                })}
              </tbody>
            </table>
          </>
        )}

        {allMeds.length > 0 && (
          <>
            <div className="a4sechead">سجل الأدوية</div>
            <table className="a4tbl">
              <thead><tr><th>التاريخ</th><th>العمر</th><th>الدواء</th><th>عدد الساعات</th></tr></thead>
              <tbody>{allMeds.map((m, i) => (<tr key={i}><td>{m.date}</td><td>{m.age}</td><td>{m.name}</td><td>{m.hours ? `${m.hours} ساعة` : "-"}</td></tr>))}</tbody>
            </table>
          </>
        )}

        <div className="siggrid">
          <div className="sigbox">
            <div className="sigline" />
            <div style={{ fontWeight: 700, fontSize: 12 }}>توقيع مدير المزرعة</div>
          </div>
          <div className="sigbox">
            <div className="stampcircle">ختم<br />المدير</div>
          </div>
        </div>

        <div className="a4footer">مزارع أبوشريف | ABO SHERIF FARMS — تم إنشاء التقرير بتاريخ {now.toLocaleDateString("en-GB")} الساعة {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div>
      </div>
    </div>
  );
}


// ========== START SESSION ==========
function StartSession({ barnName, siteName, onStart, onBack, defaultBreed, defaultReceiveWeight }) {
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [birds, setBirds] = useState("");
  const [breed, setBreed] = useState(defaultBreed || "");
  const [receiveWeight, setReceiveWeight] = useState(defaultReceiveWeight || "");
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <button className="btn btn-back btn-sm" onClick={onBack}>← رجوع</button>
        <div className="pg-title" style={{ margin: 0 }}>🐔 {barnName}</div>
      </div>
      <div className="pg-sub">{siteName}</div>
      <div className="empty">
        <div className="ico">🐣</div>
        <p style={{ marginBottom: 16, fontSize: 14, fontWeight: 700 }}>لا توجد دورة نشطة</p>
        {onStart ? (
          <div className="card" style={{ maxWidth: 360, margin: "0 auto", textAlign: "right" }}>
            <div className="card-t">🚀 بدء دورة جديدة</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">تاريخ البداية</label><input className="inp" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
              <div className="fg"><label className="lbl">عدد الطيور</label><input className="inp" type="number" placeholder="25000" value={birds} onChange={e => setBirds(e.target.value)} /></div>
              <div className="fg"><label className="lbl">السلالة</label>
                <select className="inp" value={breed} onChange={e => setBreed(e.target.value)}>
                  <option value="">اختر السلالة</option>
                  {BREEDS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="fg"><label className="lbl">وزن الاستلام (جم)</label><input className="inp" type="number" inputMode="decimal" placeholder="39" value={receiveWeight} onChange={e => setReceiveWeight(e.target.value)} /></div>
            </div>
            <button className="btn btn-s" onClick={() => { if (date && birds) onStart(date, birds, breed, receiveWeight); }}>✅ بدء الدورة</button>
          </div>
        ) : (
          <p style={{ color: C.muted, fontSize: 13 }}>ليس لديك صلاحية بدء دورة جديدة</p>
        )}
      </div>
    </div>
  );
}

// ========== BARN PAGE ==========
function BarnPage({ siteId, barnName, data, onUpdate, canEdit, isAdmin, currentUser, onBack }) {
  const siteData = data?.sites?.[siteId] || { sessions: {}, archive: [], feedStore: { received: [], dispatched: [] } };
  const session = siteData?.sessions?.[barnName] || null;
  const [activeTab, setActiveTab] = useState("daySummary");
  const [confirmAct, setConfirmAct] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const siteName = SITES.find(s => s.id === siteId)?.name;

  const deepUpdateSession = (val) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites) d.sites = {};
    if (!d.sites[siteId]) d.sites[siteId] = { sessions: {}, archive: [], feedStore: { received: [], dispatched: [] } };
    if (!d.sites[siteId].sessions) d.sites[siteId].sessions = {};
    d.sites[siteId].sessions[barnName] = val;
    onUpdate(d);
  };

  const startSession = (date, birds, breed, receiveWeight) => {
    if (!onUpdate) return;
    const s = emptySession(barnName);
    s.startDate = date; s.birdCount = birds;
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites) d.sites = {};
    if (!d.sites[siteId]) d.sites[siteId] = { sessions: {}, archive: [], feedStore: { received: [], dispatched: [] } };
    if (!d.sites[siteId].sessions) d.sites[siteId].sessions = {};
    d.sites[siteId].sessions[barnName] = s;
    if (breed) d.sites[siteId].breed = breed;
    if (receiveWeight) d.sites[siteId].receiveWeight = receiveWeight;
    onUpdate(d);
  };

  // Saves a daily record AND atomically deducts feed/medicine stock in a single update
  const saveDailyRecord = (record) => {
    if (!onUpdate) return { ok: false, err: "لا تملك صلاحية" };
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites[siteId]) d.sites[siteId] = { sessions: {}, archive: [], feedStore: { received: [], dispatched: [] }, medStore: { received: [] } };
    const fs = d.sites[siteId].feedStore || { received: [], dispatched: [] };

    const totalFeedToday = num(record.night.feed) + num(record.day.feed);
    if (totalFeedToday > 0) {
      const totalIn = fs.received.reduce((s, r) => s + num(r.qty), 0);
      const totalOut = fs.dispatched.reduce((s, r) => s + num(r.qty), 0);
      const totalReturned = (fs.returned || []).reduce((s, r) => s + num(r.qty), 0);
      const balance = totalIn - totalOut - totalReturned;
      if (balance < totalFeedToday) return { ok: false, err: "الكمية المتاحة في مخزن العلف غير كافية!" };
      fs.dispatched.push({ id: genId(), date: record.date, barn: barnName, item: "علف (استهلاك يومي)", qty: totalFeedToday });
    }

    d.sites[siteId].feedStore = fs;
    if (!d.sites[siteId].sessions) d.sites[siteId].sessions = {};
    const currentSession = d.sites[siteId].sessions[barnName] || session;
    d.sites[siteId].sessions[barnName] = { ...currentSession, dailyRecords: [...(currentSession.dailyRecords || []), record] };

    onUpdate(d);

    // إشعار واتساب تلقائي بعد كل تسجيل يومي جديد
    const siteNameForMsg = SITES.find(s => s.id === siteId)?.name || siteId;
    const msg = `📋 تسجيل يومي جديد\nالموقع: ${siteNameForMsg}\nالعنبر: ${barnName}\nالتاريخ: ${record.date}\nالنافق (ليل/نهار): ${num(record.night.mortality)} / ${num(record.day.mortality)}\nالعلف (ليل/نهار): ${num(record.night.feed)} / ${num(record.day.feed)} كجم`;
    fetch("/api/send-whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: msg }) }).catch(() => {});

    // إشعار Push فوري لو السجل ده يمثل إنذار (نافق مرتفع أو انخفاض علف) — بنفس معايير getFarmAlerts
    const updatedSession = d.sites[siteId].sessions[barnName];
    const alertsForThisBarn = getFarmAlerts(d).filter(a => a.siteId === siteId && a.barn === barnName);
    alertsForThisBarn.forEach(a => {
      notifyAll(a.type === "mortality" ? "🚨 إنذار ارتفاع نافق" : "⚠️ إنذار انخفاض علف", `${siteNameForMsg} — ${barnName}: ${a.message}`, null, { siteId, barn: barnName });
    });

    return { ok: true };
  };

  // Edits a daily record (mortality/feed/medicines) AND keeps the feed store balance in sync
  const editDailyRecord = (recordId, updatedRecord) => {
    if (!onUpdate) return { ok: false, err: "لا تملك صلاحية" };
    const d = JSON.parse(JSON.stringify(data));
    const fs = d.sites[siteId].feedStore || { received: [], dispatched: [], returned: [] };
    const recs = d.sites[siteId].sessions[barnName].dailyRecords;
    const oldRec = recs.find(r => r.id === recordId);
    if (!oldRec) return { ok: false, err: "السجل غير موجود" };

    const oldFeed = num(oldRec.night.feed) + num(oldRec.day.feed);
    const newFeed = num(updatedRecord.night.feed) + num(updatedRecord.day.feed);
    const entry = fs.dispatched.find(x => x.barn === barnName && x.date === oldRec.date && x.item === "علف (استهلاك يومي)" && num(x.qty) === oldFeed);

    if (newFeed !== oldFeed) {
      const totalIn = (fs.received || []).reduce((s, r) => s + num(r.qty), 0);
      const totalOut = (fs.dispatched || []).reduce((s, r) => s + num(r.qty), 0);
      const totalReturned = (fs.returned || []).reduce((s, r) => s + num(r.qty), 0);
      const currentBalance = totalIn - totalOut - totalReturned;
      const extraNeeded = newFeed - oldFeed;
      if (extraNeeded > 0 && currentBalance < extraNeeded) return { ok: false, err: "الكمية المتاحة في مخزن العلف غير كافية للتعديل!" };
      if (entry) {
        if (newFeed > 0) { entry.qty = newFeed; entry.date = updatedRecord.date; }
        else fs.dispatched = fs.dispatched.filter(x => x !== entry);
      } else if (newFeed > 0) {
        fs.dispatched.push({ id: genId(), date: updatedRecord.date, barn: barnName, item: "علف (استهلاك يومي)", qty: newFeed });
      }
    } else if (entry && updatedRecord.date !== oldRec.date) {
      entry.date = updatedRecord.date;
    }

    d.sites[siteId].feedStore = fs;
    d.sites[siteId].sessions[barnName].dailyRecords = recs.map(r => r.id === recordId ? updatedRecord : r);
    onUpdate(d);
    return { ok: true };
  };

  // Reverts feed stock when a daily record is deleted, and removes the record
  const deleteDailyRecord = (recordId) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    const fs = d.sites[siteId].feedStore || { received: [], dispatched: [] };
    const rec = (session.dailyRecords || []).find(r => r.id === recordId);
    if (rec) {
      fs.dispatched = fs.dispatched.filter(x => !(x.barn === barnName && x.date === rec.date && x.item === "علف (استهلاك يومي)" && num(x.qty) === num(rec.night.feed) + num(rec.day.feed)));
    }
    d.sites[siteId].feedStore = fs;
    d.sites[siteId].sessions[barnName] = { ...session, dailyRecords: session.dailyRecords.filter(r => r.id !== recordId) };
    onUpdate(d);
  };

  // Edits a medicine entry's name/hours inside a specific daily record (no stock tracking anymore)
  const editMedInRecord = (recordId, medId, newName, newHours, newConc) => {
    if (!onUpdate) return { ok: false, err: "لا تملك صلاحية" };
    const d = JSON.parse(JSON.stringify(data));
    const recs = d.sites[siteId].sessions[barnName].dailyRecords;
    const rec = recs.find(r => r.id === recordId);
    if (!rec) return { ok: false, err: "السجل غير موجود" };
    rec.medicines = (rec.medicines || []).map(m => m.id === medId ? { ...m, name: newName, hours: newHours, conc: newConc } : m);
    onUpdate(d);
    return { ok: true };
  };

  // Deletes a medicine entry from a daily record
  const deleteMedFromRecord = (recordId, medId) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    const recs = d.sites[siteId].sessions[barnName].dailyRecords;
    const rec = recs.find(r => r.id === recordId);
    if (!rec) return;
    rec.medicines = (rec.medicines || []).filter(m => m.id !== medId);
    onUpdate(d);
  };

  if (!session) return <div style={{ padding: 14, background: "#12311D", minHeight: "100vh" }}><StartSession barnName={barnName} siteName={siteName} onStart={isAdmin ? startSession : null} onBack={onBack} defaultBreed={siteData.breed} defaultReceiveWeight={siteData.receiveWeight} /></div>;


  return (
    <div style={{ padding: "14px 14px 20px", background: "#12311D", minHeight: "100vh" }}>
      {confirmAct && <Confirm msg={confirmAct.msg} onOk={() => { confirmAct.fn(); setConfirmAct(null); }} onCancel={() => setConfirmAct(null)} />}
      {showReport && <PrintReport session={session} siteName={siteName} barnName={barnName} currentUser={currentUser} onClose={() => setShowReport(false)} siteBreed={siteData.breed} siteReceiveWeight={siteData.receiveWeight} />}

      <div style={{ background: "linear-gradient(160deg,#176C33,#0F4923)", border: "1.5px solid rgba(190,255,190,.6)", borderRadius: 26, padding: 12, marginBottom: 12, color: "#fff", boxShadow: "0 14px 28px rgba(0,0,0,.6), 0 0 16px rgba(190,255,190,.2), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div onClick={onBack} style={{ width: 38, height: 38, borderRadius: "50%", background: "linear-gradient(180deg,#154d27,#0a2a14)", border: "1.5px solid #33c24d", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, cursor: "pointer", flexShrink: 0, boxShadow: "0 4px 8px rgba(0,0,0,.5)" }}>→</div>
          <img src={ph("b-house.png")} alt="" style={{ width: 54, height: 54, objectFit: "contain", flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 900 }}>{barnName}</div>
            <div style={{ fontSize: 12, color: "#D5E8DB", fontWeight: 600 }}>{siteName}</div>
          </div>
          <div style={{ width: 2, alignSelf: "stretch", background: "linear-gradient(180deg,transparent,#FFE53B,transparent)" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 4px" }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.1, color: "#fff" }}>{calcAge(session.startDate)}</div>
              <div style={{ fontSize: 12, fontWeight: 800 }}>يوم</div>
            </div>
            <img src={ph("b-cal.png")} alt="" style={{ width: 38, height: 42, objectFit: "contain" }} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#1B783A,#105627)", border: "1.5px solid rgba(120,230,157,.4)", borderRadius: 18, padding: "8px 10px", boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
            <img src={ph("b-cal2.png")} alt="" style={{ width: 28, height: 32, flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: "#D5E8DB" }}>تاريخ البداية</div><div style={{ fontSize: 14, fontWeight: 900, color: "#FFE53B" }}>{session.startDate}</div></div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#1B783A,#105627)", border: "1.5px solid rgba(120,230,157,.4)", borderRadius: 18, padding: "8px 10px", boxShadow: "0 6px 12px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
            <img src={ph("b-chick.png")} alt="" style={{ width: 40, height: 40, objectFit: "contain", flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: "#D5E8DB" }}>عدد الطيور</div><div style={{ fontSize: 17, fontWeight: 900, color: "#FFE53B" }}>{num(session.birdCount).toLocaleString()}</div></div>
          </div>
        </div>
        <div className="barn-actions" style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
          <button className="btn btn-n btn-sm" onClick={() => setShowReport(true)}><img src={ph("b-print.png")} alt="" style={{ width: 24, height: 24, marginLeft: 6 }} />تقرير</button>
          {isAdmin && <button className="btn btn-w btn-sm" onClick={() => setConfirmAct({ msg: "هل تريد أرشفة الدورة؟ سيتم أرشفة ملخص وتفاصيل الدورة كاملة مع بيانات كل المخازن خلال فترتها.", fn: () => {
            const d = JSON.parse(JSON.stringify(data));
            d.sites[siteId].archive = d.sites[siteId].archive || [];
            const fs = d.sites[siteId].feedStore || { received: [], dispatched: [], returned: [] };
            const gs = d.sites[siteId].gasStore || { received: [] };
            const ms = d.sites[siteId].medStore || { received: [], returned: [] };
            const inj = d.sites[siteId].injections || [];
            const startD = session.startDate ? new Date(session.startDate) : null;
            const endD = new Date();
            const endDateStr = endD.toISOString().split("T")[0];
            const inPeriod = (dateStr) => !!dateStr && (!startD || (new Date(dateStr) >= startD && new Date(dateStr) <= endD));

            // صرف العلف الخاص بهذا العنبر تحديداً طوال الدورة
            const feedDispatchedForBarn = (fs.dispatched || []).filter(r => r.barn === barnName);
            // أرشفة كاملة لمخزن العلف (وارد/صادر/مرتجع) خلال فترة الدورة
            const feedStoreSnapshot = {
              received: (fs.received || []).filter(r => inPeriod(r.date)),
              dispatched: (fs.dispatched || []).filter(r => inPeriod(r.date)),
              returned: (fs.returned || []).filter(r => inPeriod(r.date)),
            };
            // أرشفة كاملة لمخزن الدواء (وارد/مرتجع) خلال فترة الدورة
            const medStoreSnapshot = {
              received: (ms.received || []).filter(r => inPeriod(r.date)),
              returned: (ms.returned || []).filter(r => inPeriod(r.date)),
            };
            // أرشفة خزان الجاز خلال فترة الدورة
            const gasSnapshot = (gs.received || []).filter(r => inPeriod(r.date));
            // أرشفة سجل الحقن خلال فترة الدورة
            const injectionsSnapshot = inj.filter(r => inPeriod(r.date));
            // الأدوية المستخدمة فعلياً في هذا العنبر (من السجل اليومي)
            const medSnapshot = (session.dailyRecords || []).flatMap(r => (r.medicines || []).map(m => ({ ...m, date: r.date })));

            d.sites[siteId].archive.push({
              ...session,
              endDate: endDateStr,
              archivedAt: new Date().toISOString(),
              breed: d.sites[siteId]?.breed || "",
              receiveWeight: d.sites[siteId]?.receiveWeight || "",
              feedSnapshot: feedDispatchedForBarn,
              feedStoreSnapshot,
              medStoreSnapshot,
              gasSnapshot,
              medSnapshot,
              injectionsSnapshot,
            });
            d.sites[siteId].sessions[barnName] = null;
            onUpdate(d);
          } })}><img src={ph("b-box.png")} alt="" style={{ width: 24, height: 24, marginLeft: 6 }} />أرشفة</button>}
          {isAdmin && <button className="btn btn-d btn-sm" onClick={() => setConfirmAct({ msg: "⚠️ هتمسح الدورة نهائي!", fn: () => deepUpdateSession(null) })}><img src={ph("b-trash.png")} alt="" style={{ width: 22, height: 24, marginLeft: 6 }} />حذف</button>}
        </div>
      </div>

      <div className="tabs">
        <button className={`tab ${activeTab === "daySummary" ? "active" : ""}`} onClick={() => setActiveTab("daySummary")}><img src={ph("b-t1.png")} alt="" style={{ width: 22, height: 22, objectFit: "contain", marginLeft: 6, verticalAlign: "middle" }} />ملخص اليوم</button>
        <button className={`tab ${activeTab === "daily" ? "active" : ""}`} onClick={() => setActiveTab("daily")}><img src={ph("b-t2.png")} alt="" style={{ width: 22, height: 22, objectFit: "contain", marginLeft: 6, verticalAlign: "middle" }} />التسجيل</button>
        <button className={`tab ${activeTab === "weight" ? "active" : ""}`} onClick={() => setActiveTab("weight")}><img src={ph("b-t3.png")} alt="" style={{ width: 22, height: 22, objectFit: "contain", marginLeft: 6, verticalAlign: "middle" }} />الوزن</button>
        <button className={`tab ${activeTab === "medicine" ? "active" : ""}`} onClick={() => setActiveTab("medicine")}><img src={ph("b-t4.png")} alt="" style={{ width: 22, height: 22, objectFit: "contain", marginLeft: 6, verticalAlign: "middle" }} />الدواء</button>
        {siteId !== "qatour" && <button className={`tab ${activeTab === "feedPerBird" ? "active" : ""}`} onClick={() => setActiveTab("feedPerBird")}><img src={ph("b-t5.png")} alt="" style={{ width: 22, height: 22, objectFit: "contain", marginLeft: 6, verticalAlign: "middle" }} />متوسط الاستهلاك</button>}
        <button className={`tab ${activeTab === "summary" ? "active" : ""}`} onClick={() => setActiveTab("summary")}>📊 ملخص الدورة</button>
      </div>

      {activeTab === "daySummary" && <DaySummaryTab session={session} hideFeed={siteId === "qatour"} />}
      {activeTab === "daily" && <DailyTab session={session} siteId={siteId} onUpdate={canEdit ? deepUpdateSession : null} feedStore={siteData.feedStore} medStore={siteData.medStore} onSaveRecord={canEdit ? saveDailyRecord : null} onEditRecord={canEdit ? editDailyRecord : null} onDeleteRecord={isAdmin ? deleteDailyRecord : null} isAdmin={isAdmin} />}
      {activeTab === "weight" && <WeightTab session={session} onUpdate={canEdit ? deepUpdateSession : null} isAdmin={isAdmin} siteBreed={siteData.breed} siteReceiveWeight={siteData.receiveWeight} />}
      {activeTab === "medicine" && <MedicineTab session={session} onEditMed={canEdit ? editMedInRecord : null} onDeleteMed={isAdmin ? deleteMedFromRecord : null} barnName={barnName} siteName={siteName} currentUser={currentUser} />}
      {activeTab === "feedPerBird" && <FeedPerBirdTab session={session} barnName={barnName} siteName={siteName} currentUser={currentUser} />}
      {activeTab === "summary" && <SummaryTab session={session} />}
    </div>
  );
}

// ========== ARCHIVE PAGE ==========
function ArchivePage({ data, onUpdate, siteId, onBack, currentUser, isAdmin }) {
  const [selectedArchive, setSelectedArchive] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [groupView, setGroupView] = useState(null);
  const [medSearch, setMedSearch] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const [showGroupReport, setShowGroupReport] = useState(false);
  const site = SITES.find(s => s.id === siteId);

  const allArchived = (data?.sites?.[siteId]?.archive || []).map((s, idx) => ({ ...s, siteName: site.name, siteId, idx }));

  // تجميع عنابر نفس الدورة مع بعض (العنابر اللي بدأت في نفس التاريخ = دورة واحدة)
  const groups = {};
  allArchived.forEach(s => {
    const key = s.startDate || "بدون تاريخ";
    if (!groups[key]) groups[key] = { startDate: s.startDate, items: [] };
    groups[key].items.push(s);
  });
  const groupList = Object.entries(groups).map(([key, g]) => {
    const endDateDisp = g.items.reduce((max, it) => {
      const d = it.endDate || it.archivedAt?.split("T")[0] || "";
      return d > max ? d : max;
    }, "");
    return { ...g, key, endDate: endDateDisp };
  }).sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));

  const oldArchivesCount = (data?.sites?.[siteId]?.archive || []).filter(s => !s.feedStoreSnapshot).length;

  const migrateOldArchives = () => {
    setConfirm({ msg: `هيتم تحديث ${oldArchivesCount} دورة قديمة مؤرشفة، وإضافة تاريخ النهاية وأرشفة كاملة للمخازن (العلف/الدواء/الحقن) بناءً على البيانات الحالية الموجودة في المخازن خلال فترة كل دورة. ملاحظة: أي حركة مخزن اتمسحت أو اتعدلت بعد الأرشفة مش هترجع. متابعة؟`, fn: () => {
      const d = JSON.parse(JSON.stringify(data));
      const arch = d.sites[siteId].archive || [];
      const fs = d.sites[siteId].feedStore || { received: [], dispatched: [], returned: [] };
      const gs = d.sites[siteId].gasStore || { received: [] };
      const ms = d.sites[siteId].medStore || { received: [], returned: [] };
      const inj = d.sites[siteId].injections || [];

      d.sites[siteId].archive = arch.map(a => {
        if (a.feedStoreSnapshot) return a; // اتحدثت قبل كده
        const endDateStr = a.endDate || a.archivedAt?.split("T")[0] || new Date().toISOString().split("T")[0];
        const startD = a.startDate ? new Date(a.startDate) : null;
        const endD = new Date(endDateStr);
        const inPeriod = (dateStr) => !!dateStr && (!startD || (new Date(dateStr) >= startD && new Date(dateStr) <= endD));
        return {
          ...a,
          endDate: endDateStr,
          feedStoreSnapshot: {
            received: (fs.received || []).filter(r => inPeriod(r.date)),
            dispatched: (fs.dispatched || []).filter(r => inPeriod(r.date)),
            returned: (fs.returned || []).filter(r => inPeriod(r.date)),
          },
          medStoreSnapshot: {
            received: (ms.received || []).filter(r => inPeriod(r.date)),
            returned: (ms.returned || []).filter(r => inPeriod(r.date)),
          },
          injectionsSnapshot: inj.filter(r => inPeriod(r.date)),
          gasSnapshot: a.gasSnapshot && a.gasSnapshot.length > 0 ? a.gasSnapshot : (gs.received || []).filter(r => inPeriod(r.date)),
        };
      });
      onUpdate(d);
    }});
  };

  const deleteArchive = (sid, idx) => {
    setConfirm({ msg: "هتمسح الدورة من الأرشيف نهائي؟", fn: () => {
      const d = JSON.parse(JSON.stringify(data));
      d.sites[sid].archive.splice(idx, 1);
      onUpdate(d); setSelectedArchive(null);
    }});
  };

  if (selectedArchive) {
    const s = allArchived.find(x => x.idx === selectedArchive.idx);
    if (!s) { setSelectedArchive(null); return null; }
    const endDateDisplay = s.endDate || s.archivedAt?.split("T")[0];
    return (
      <div>
        {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
        {showReport && <PrintReport session={s} siteName={s.siteName} barnName={s.barnName} currentUser={currentUser} onClose={() => setShowReport(false)} siteBreed={s.breed} siteReceiveWeight={s.receiveWeight} />}
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
          <button className="btn btn-back btn-sm" onClick={() => setSelectedArchive(null)}>← رجوع</button>
          <div className="pg-title" style={{ margin: 0 }}>📦 {s.barnName} — {s.siteName}</div>
          <div style={{ marginRight: "auto", display: "flex", gap: 6 }}>
            <button className="btn btn-n btn-sm" onClick={() => setShowReport(true)}>🖨️ تقرير الدورة الكامل</button>
            <button className="btn btn-d btn-sm" onClick={() => deleteArchive(s.siteId, s.idx)}>🗑️ حذف</button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 12px", fontSize: 11 }}>📅 تاريخ البداية: <strong>{s.startDate}</strong></div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 12px", fontSize: 11 }}>📅 تاريخ النهاية: <strong>{endDateDisplay}</strong></div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 12px", fontSize: 11 }}>🐔 طيور: <strong>{num(s.birdCount).toLocaleString()}</strong></div>
        </div>
        <div className="card-t" style={{ margin: "6px 2px" }}>📊 ملخص الدورة</div>
        <SummaryTab session={s} />
        <div className="card-t" style={{ margin: "16px 2px 6px" }}>📋 تفاصيل الدورة</div>
        {(s.dailyRecords || []).length > 0 && (
          <div className="card">
            <div className="card-t">📅 السجلات اليومية</div>
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead><tr><th>التاريخ</th><th>العمر</th><th>إج نافق</th><th>إج علف</th></tr></thead>
                <tbody>{(s.dailyRecords || []).map((r, i) => {
                  const st = calcDayStats(r);
                  const dayAge = s.startDate ? Math.floor((new Date(r.date) - new Date(s.startDate)) / 86400000) : "-";
                  return (<tr key={i}><td>{r.date}</td><td><span className="badge by">{dayAge} يوم</span></td><td><span className="badge br">{st.mortality}</span></td><td><span className="badge by">{st.feed} كجم</span></td></tr>);
                })}</tbody>
              </table>
            </div>
          </div>
        )}
        <MedicineTab session={s} onEditMed={null} onDeleteMed={null} medStore={[]} />
        <FeedPerBirdTab session={s} />

        {(s.weeklyWeights || []).length > 0 && (
          <div className="card">
            <div className="card-t">⚖️ الوزن حسب العمر</div>
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead><tr><th>التاريخ التقريبي</th><th>العمر</th><th>متوسط الوزن</th><th>عدد العينة</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {(s.weeklyWeights || []).map((w, i) => {
                    const ad = w.age != null && w.age !== "" ? num(w.age) : (w.week != null ? num(w.week) * 7 : 0);
                    const approxDate = s.startDate ? new Date(new Date(s.startDate).getTime() + ad * 86400000).toISOString().split("T")[0] : "-";
                    return (<tr key={i}><td>{approxDate}</td><td><span className="badge by">{ad} يوم</span></td><td style={{ color: C.accent, fontWeight: 700 }}>{w.avgWeight} جم</td><td>{w.sampleCount}</td><td style={{ fontSize: 11, color: C.muted }}>{w.note || "-"}</td></tr>);
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(s.feedSnapshot || []).length > 0 && (
          <div className="card">
            <div className="card-t">🌾 علف مصروف على هذا العنبر خلال الدورة</div>
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead><tr><th>التاريخ</th><th>العمر</th><th>الصنف</th><th>الكمية المصروفة</th></tr></thead>
                <tbody>
                  {(s.feedSnapshot || []).map((r, i) => {
                    const dayAge = s.startDate ? Math.floor((new Date(r.date) - new Date(s.startDate)) / 86400000) : "-";
                    return (<tr key={i}><td>{r.date}</td><td><span className="badge by">{dayAge} يوم</span></td><td>{r.item || "-"}</td><td style={{ color: C.red }}>-{r.qty} كجم</td></tr>);
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== صفحة الدورة: العنابر جوا، والتاريخ برا =====
  if (selectedGroup) {
    const g = groups[selectedGroup];
    if (!g) { setSelectedGroup(null); return null; }

    const feedSnap = { received: mergeById(...g.items.map(s => s.feedStoreSnapshot?.received || [])), dispatched: mergeById(...g.items.map(s => s.feedStoreSnapshot?.dispatched || [])), returned: mergeById(...g.items.map(s => s.feedStoreSnapshot?.returned || [])) };
    const medSnap = { received: mergeById(...g.items.map(s => s.medStoreSnapshot?.received || [])), returned: mergeById(...g.items.map(s => s.medStoreSnapshot?.returned || [])) };
    const gasSnap = mergeById(...g.items.map(s => s.gasSnapshot || []));
    const injSnap = mergeById(...g.items.map(s => s.injectionsSnapshot || []));

    if (groupView) {
      const backBtn = <button className="btn btn-back btn-sm" onClick={() => setGroupView(null)}>← رجوع لعناصر الدورة</button>;
      if (groupView === "feed") {
        const totalIn = feedSnap.received.reduce((s, r) => s + num(r.qty), 0);
        const totalOut = feedSnap.dispatched.reduce((s, r) => s + num(r.qty), 0);
        const totalRet = feedSnap.returned.reduce((s, r) => s + num(r.qty), 0);
        const perBarn = g.items.map(it => ({ barn: it.barnName, total: feedSnap.dispatched.filter(r => r.barn === it.barnName).reduce((x, r) => x + num(r.qty), 0) }));
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>{backBtn}<div className="pg-title" style={{ margin: 0 }}>🌾 مخزن العلف — دورة {g.startDate}</div></div>
            <div className="stats" style={{ marginBottom: 14 }}>
              <div className="stat"><div className="sv cg">{totalIn.toFixed(0)} كجم</div><div className="sl">إجمالي الوارد</div></div>
              <div className="stat"><div className="sv cr">{totalOut.toFixed(0)} كجم</div><div className="sl">إجمالي الصادر</div></div>
              <div className="stat"><div className="sv cy">{(totalIn - totalOut - totalRet).toFixed(0)} كجم</div><div className="sl">الرصيد المتبقي</div></div>
              {perBarn.map(b => (
                <div className="stat" key={b.barn}><div className="sv" style={{ color: C.accent }}>{b.total.toFixed(0)} كجم</div><div className="sl">{b.barn} — إجمالي الأكل</div></div>
              ))}
            </div>
          </div>
        );
      }
      if (groupView === "med") {
        const q = medSearch.trim();
        const match = (r) => !q || [r.name, r.notes, r.date, r.unit].some(v => String(v || "").includes(q));
        const rows = [...medSnap.received.map(r => ({ ...r, _t: "received" })), ...medSnap.returned.map(r => ({ ...r, _t: "returned" }))];
        const groupsMap = [];
        rows.forEach(r => {
          const key = r._t + "|" + (r.invoiceId || r.date);
          let grp = groupsMap.find(x => x.key === key);
          if (!grp) { grp = { key, date: r.date, type: r._t, rows: [] }; groupsMap.push(grp); }
          grp.rows.push(r);
        });
        const shown = groupsMap.map(x => ({ ...x, rows: x.rows.filter(match) })).filter(x => x.rows.length).sort((a, b) => a.date > b.date ? 1 : -1);
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>{backBtn}<div className="pg-title" style={{ margin: 0 }}>💊 مخزن الدواء — دورة {g.startDate}</div></div>
            <input className="inp" style={{ marginBottom: 12 }} placeholder="🔍 بحث باسم الدواء أو التاريخ أو الملاحظة" value={medSearch} onChange={e => setMedSearch(e.target.value)} />
            {shown.length === 0 ? <div className="empty"><div className="ico">📭</div><p>لا توجد فواتير</p></div> : shown.map((grp, gi) => (
              <div className="card" key={gi} style={{ marginBottom: 10 }}>
                <div className="card-t" style={{ margin: 0 }}>🧾 {grp.type === "received" ? "فاتورة" : "مرتجع للمكتب"} — {grp.date}</div>
                <div style={{ overflowX: "auto", marginTop: 8 }}>
                  <table className="tbl"><thead><tr><th>الدواء</th><th>الكمية</th><th>الوحدة</th><th>ملاحظات</th></tr></thead>
                    <tbody>{grp.rows.map((r, i) => (<tr key={i}><td>{r.name}</td><td>{grp.type === "received" ? "+" : "-"}{r.qty}</td><td>{r.unit}</td><td>{r.notes || "-"}</td></tr>))}</tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        );
      }
      if (groupView === "gas") {
        const totalIn = gasSnap.reduce((s, r) => s + num(r.qty), 0);
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>{backBtn}<div className="pg-title" style={{ margin: 0 }}>🔥 خزان الجاز — دورة {g.startDate}</div></div>
            <div className="stats" style={{ marginBottom: 14 }}><div className="stat"><div className="sv cy">{totalIn.toFixed(0)} لتر</div><div className="sl">إجمالي الجاز الوارد</div></div></div>
            <div className="card"><div className="card-t">📋 سجل الوارد</div><div style={{ overflowX: "auto" }}>
              <table className="tbl"><thead><tr><th>التاريخ</th><th>الكمية</th></tr></thead>
                <tbody>{gasSnap.sort((a, b) => a.date > b.date ? 1 : -1).map((r, i) => (<tr key={i}><td>{r.date}</td><td>+{r.qty} لتر</td></tr>))}</tbody>
              </table>
            </div></div>
          </div>
        );
      }
      if (groupView === "inj") {
        const antibiotic = injSnap.filter(r => (r.category || "antibiotic") === "antibiotic").sort((a, b) => a.date > b.date ? 1 : -1);
        const vaccine = injSnap.filter(r => (r.category || "antibiotic") === "vaccine").sort((a, b) => a.date > b.date ? 1 : -1);
        const renderList = (list) => list.length === 0 ? <div className="empty"><div className="ico">💉</div><p>لا توجد سجلات</p></div> : (
          <table className="tbl"><thead><tr><th>التاريخ</th><th>النوع</th><th>الأدوية</th><th>ملاحظات</th></tr></thead>
            <tbody>{list.map((r, i) => (<tr key={i}><td>{r.date}</td><td>{r.type}</td><td>{getMeds(r).map(m => `${m.name}${m.qty ? " (" + m.qty + ")" : ""}`).join("، ")}</td><td>{getMeds(r).map(m => m.notes).filter(Boolean).join("، ") || "-"}</td></tr>))}</tbody>
          </table>
        );
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>{backBtn}<div className="pg-title" style={{ margin: 0 }}>💉 حقن وتقطير — دورة {g.startDate}</div></div>
            <div className="card"><div className="card-t">💊 حقن مضاد حيوي</div><div style={{ overflowX: "auto" }}>{renderList(antibiotic)}</div></div>
            <div className="card"><div className="card-t">💉 تحصينات</div><div style={{ overflowX: "auto" }}>{renderList(vaccine)}</div></div>
          </div>
        );
      }
      if (groupView === "report") {
        const barnStats = g.items.map(s => {
          const tm = (s.dailyRecords || []).reduce((x, r) => x + calcDayStats(r).mortality, 0);
          const tf = (s.dailyRecords || []).reduce((x, r) => x + calcDayStats(r).feed, 0);
          const remaining = num(s.birdCount) - tm;
          const lastW = (s.weeklyWeights || []).slice(-1)[0];
          return { barn: s.barnName, age: calcAge(s.startDate, s.endDate), birdsStart: num(s.birdCount), birds: remaining, mortality: tm, feed: tf, lastWeight: lastW?.avgWeight ? num(lastW.avgWeight) : null };
        });
        const siteAge = barnStats.reduce((m, b) => (b.age > m ? b.age : m), 0);
        const gBreed = (g.items.find(x => x.breed) || {}).breed || "";
        const gReceiveW = (g.items.find(x => x.receiveWeight) || {}).receiveWeight || "";
        const totalBirdsStart = barnStats.reduce((s, b) => s + b.birdsStart, 0);
        const totalBirdsNow = barnStats.reduce((s, b) => s + b.birds, 0);
        const totalMortAll = barnStats.reduce((s, b) => s + b.mortality, 0);
        const mortRateAll = totalBirdsStart ? ((totalMortAll / totalBirdsStart) * 100).toFixed(2) : "0.00";
        const totalFeedConsumed = barnStats.reduce((s, b) => s + b.feed, 0);
        const totalFeedIn = feedSnap.received.reduce((s, r) => s + num(r.qty), 0);
        const siteFeedPerBird = feedPerBirdG(totalFeedConsumed, totalBirdsNow);
        const totalGasIn = gasSnap.reduce((s, r) => s + num(r.qty), 0);
        let totalMeatKg = 0, birdsWithWeight = 0;
        barnStats.forEach(b => { if (b.lastWeight) { totalMeatKg += (b.lastWeight / 1000) * b.birds; birdsWithWeight += b.birds; } });
        const siteAvgWeight = birdsWithWeight ? (totalMeatKg * 1000 / birdsWithWeight).toFixed(0) : "-";
        const siteFCR = totalMeatKg > 0 ? (totalFeedConsumed / totalMeatKg).toFixed(2) : "-";
        return (
          <div>
            {showGroupReport && (
              <SimpleReport
                title={`تقارير الموقع — دورة ${g.startDate}`}
                badge={`الموقع: ${site.name}`}
                currentUser={currentUser}
                onClose={() => setShowGroupReport(false)}
                sections={
                  <>
                    <div className="a4sechead">مؤشرات الدورة</div>
                    <table className="a4tbl">
                      <thead><tr><th>المؤشر</th><th>القيمة</th></tr></thead>
                      <tbody>
                        <tr><td>عمر الموقع</td><td>{siteAge} يوم</td></tr>
                        <tr><td>التاريخ</td><td>{g.endDate || "-"}</td></tr>
                        <tr><td>عدد الطيور في البداية</td><td>{totalBirdsStart.toLocaleString()}</td></tr>
                        <tr><td>عدد الطيور عند الأرشفة</td><td>{totalBirdsNow.toLocaleString()}</td></tr>
                        <tr><td>إجمالي النافق</td><td>{totalMortAll.toLocaleString()}</td></tr>
                        <tr><td>نسبة النافق</td><td>{mortRateAll}%</td></tr>
                        <tr><td>معامل التحويل ككل</td><td>{siteFCR}</td></tr>
                        <tr><td>متوسط الوزن ككل</td><td>{siteAvgWeight}{siteAvgWeight !== "-" ? " جم" : ""}</td></tr>
                        <tr><td>إجمالي العلف الواصل</td><td>{totalFeedIn.toFixed(0)} كجم</td></tr>
                        <tr><td>إجمالي العلف المستهلك</td><td>{totalFeedConsumed.toFixed(0)} كجم</td></tr>
                        <tr><td>متوسط استهلاك الطائر حتى اليوم</td><td>{fmtG(siteFeedPerBird)}</td></tr>
                        <tr><td>إجمالي الجاز الواصل</td><td>{totalGasIn.toFixed(0)} لتر</td></tr>
                        {gBreed && <tr><td>السلالة</td><td>{gBreed}</td></tr>}
                        {gReceiveW && <tr><td>وزن الاستلام</td><td>{gReceiveW} جم</td></tr>}
                      </tbody>
                    </table>
                    <div className="a4sechead">تفاصيل العنابر</div>
                    <table className="a4tbl">
                      <thead><tr><th>العنبر</th><th>الحالة</th><th>العمر</th><th>طيور البداية</th><th>الحالية</th><th>النافق</th><th>نسبة النافق</th><th>العلف المستهلك</th><th>جم / طائر</th><th>آخر وزن</th></tr></thead>
                      <tbody>
                        {barnStats.map((b, i) => (
                          <tr key={i}><td>{b.barn}</td><td>منتهية</td><td>{b.age} يوم</td><td>{b.birdsStart.toLocaleString()}</td><td>{b.birds.toLocaleString()}</td><td>{b.mortality}</td><td>{b.birdsStart ? `${((b.mortality / b.birdsStart) * 100).toFixed(2)}%` : "-"}</td><td>{b.feed.toFixed(0)} كجم</td><td>{fmtG(feedPerBirdG(b.feed, b.birds))}</td><td>{b.lastWeight ? `${b.lastWeight} جم` : "-"}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                }
              />
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>{backBtn}<div className="pg-title" style={{ margin: 0 }}>📊 تقارير الموقع — دورة {g.startDate}</div><button className="btn btn-n btn-sm" style={{ marginRight: "auto" }} onClick={() => setShowGroupReport(true)}>🖨️ طباعة</button></div>
            <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
              <div className="stat"><div className="sv" style={{ color: C.accentL }}>{siteAge} يوم</div><div className="sl">🐥 عمر الموقع</div></div>
              <div className="stat"><div className="sv" style={{ color: C.accentL, fontSize: 16 }}>{g.endDate || "-"}</div><div className="sl">📅 التاريخ</div></div>
              <div className="stat"><div className="sv cy">{totalBirdsStart.toLocaleString()}</div><div className="sl">🐣 عدد الطيور في البداية</div></div>
              <div className="stat"><div className="sv cg">{totalBirdsNow.toLocaleString()}</div><div className="sl">🐔 عدد الطيور عند الأرشفة</div></div>
              <div className="stat"><div className="sv cr">{totalMortAll.toLocaleString()}</div><div className="sl">💀 إجمالي النافق</div></div>
              <div className="stat"><div className="sv cr">{mortRateAll}%</div><div className="sl">📉 نسبة النافق</div></div>
              <div className="stat"><div className="sv" style={{ color: C.purple }}>{siteFCR}</div><div className="sl">⚖️ معامل التحويل ككل</div></div>
              <div className="stat"><div className="sv" style={{ color: C.purple }}>{siteAvgWeight}{siteAvgWeight !== "-" ? " جم" : ""}</div><div className="sl">⚖️ متوسط الوزن ككل</div></div>
              <div className="stat"><div className="sv cy">{totalFeedIn.toFixed(0)} كجم</div><div className="sl">🌾 إجمالي العلف الواصل</div></div>
              <div className="stat"><div className="sv" style={{ color: C.accent }}>{totalFeedConsumed.toFixed(0)} كجم</div><div className="sl">🌾 إجمالي العلف المستهلك</div></div>
              <div className="stat"><div className="sv" style={{ color: C.accent }}>{fmtG(siteFeedPerBird)}</div><div className="sl">🐔 متوسط استهلاك الطائر حتى اليوم</div></div>
              <div className="stat"><div className="sv" style={{ color: C.orange }}>{totalGasIn.toFixed(0)} لتر</div><div className="sl">🔥 إجمالي الجاز الواصل</div></div>
              {gBreed && <div className="stat"><div className="sv" style={{ color: C.accentL }}>{gBreed}</div><div className="sl">🧬 السلالة</div></div>}
              {gReceiveW && <div className="stat"><div className="sv" style={{ color: C.accentL }}>{gReceiveW} جم</div><div className="sl">⚖️ وزن الاستلام</div></div>}
            </div>
            <div className="card" style={{ marginTop: 16 }}>
              <div className="card-t">🐔 تفاصيل العنابر</div>
              <div style={{ overflowX: "auto" }}>
                <table className="tbl">
                  <thead><tr><th>العنبر</th><th>الحالة</th><th>العمر</th><th>طيور البداية</th><th>الحالية</th><th>النافق</th><th>نسبة النافق</th><th>العلف المستهلك</th><th>جم / طائر</th><th>آخر وزن</th></tr></thead>
                  <tbody>
                    {barnStats.map((b, i) => (
                      <tr key={i}>
                        <td><strong>{b.barn}</strong></td>
                        <td><span className="badge by">منتهية</span></td>
                        <td>{b.age} يوم</td>
                        <td>{b.birdsStart.toLocaleString()}</td>
                        <td>{b.birds.toLocaleString()}</td>
                        <td>{b.mortality}</td>
                        <td>{b.birdsStart ? `${((b.mortality / b.birdsStart) * 100).toFixed(2)}%` : "-"}</td>
                        <td>{b.feed.toFixed(0)} كجم</td>
                        <td>{fmtG(feedPerBirdG(b.feed, b.birds))}</td>
                        <td>{b.lastWeight ? `${b.lastWeight} جم` : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      }
    }

    return (
      <div>
        {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
          <button className="btn btn-back btn-sm" onClick={() => { setSelectedGroup(null); setGroupView(null); }}>← رجوع</button>
          <div className="pg-title" style={{ margin: 0 }}>📦 دورة {site.name}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 12px", fontSize: 11 }}>📅 تاريخ البداية: <strong>{g.startDate}</strong></div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 12px", fontSize: 11 }}>📅 تاريخ النهاية: <strong>{g.endDate || "-"}</strong></div>
        </div>

        <div className="pg-sub">مخازن وتقارير الدورة</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
          <button onClick={() => setGroupView("feed")} style={{ flex: "1 1 140px", background: C.card, border: `1.5px solid ${C.accent}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 700, fontSize: 12, color: C.accent }}>🌾 مخزن العلف</button>
          <button onClick={() => setGroupView("med")} style={{ flex: "1 1 140px", background: C.card, border: `1.5px solid ${C.purple}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 700, fontSize: 12, color: C.purple }}>💊 مخزن الدواء</button>
          <button onClick={() => setGroupView("gas")} style={{ flex: "1 1 140px", background: C.card, border: `1.5px solid ${C.orange}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 700, fontSize: 12, color: C.orange }}>🔥 خزان الجاز</button>
          <button onClick={() => setGroupView("inj")} style={{ flex: "1 1 140px", background: C.card, border: `1.5px solid ${C.red}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 700, fontSize: 12, color: C.red }}>💉 حقن وتقطير</button>
          <button onClick={() => setGroupView("report")} style={{ flex: "1 1 140px", background: C.card, border: `1.5px solid ${C.muted}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 700, fontSize: 12, color: C.text }}>📊 تقارير الموقع</button>
        </div>

        <div className="pg-sub">اختار العنبر لعرض تفاصيله</div>
        {g.items.map(s => {
          const tm = (s.dailyRecords || []).reduce((x, r) => x + calcDayStats(r).mortality, 0);
          const tf = (s.dailyRecords || []).reduce((x, r) => x + calcDayStats(r).feed, 0);
          return (
            <div key={s.idx} onClick={() => setSelectedArchive({ idx: s.idx })}
              style={{ background: C.card, borderRadius: 10, padding: 14, marginBottom: 10, border: `1px solid ${C.border}`, cursor: "pointer", transition: "all .2s" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 3, fontSize: 13 }}>🐔 {s.barnName}</div>
                  <div style={{ fontSize: 11, color: C.muted }}>طيور: {num(s.birdCount).toLocaleString()} | نافق: {tm} | علف: {tf} كجم</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <span className="badge by">منتهية</span>
                  <button className="btn btn-d btn-xs" onClick={e => { e.stopPropagation(); deleteArchive(s.siteId, s.idx); }}>🗑️</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
        <button className="btn btn-back btn-sm" onClick={onBack}>← رجوع</button>
        <div className="pg-title" style={{ margin: 0 }}>📦 أرشيف {site.name}</div>
        {isAdmin && oldArchivesCount > 0 && (
          <button className="btn btn-w btn-sm" style={{ marginRight: "auto" }} onClick={migrateOldArchives}>🔄 تحديث {oldArchivesCount} دورة قديمة (إضافة أرشفة المخازن)</button>
        )}
      </div>
      <div className="pg-sub">اضغط على دورة لعرض العنابر</div>
      {groupList.length === 0 ? (
        <div className="empty"><div className="ico">📭</div><p>لا توجد دورات مؤرشفة في هذا الموقع</p></div>
      ) : (() => {
        // ترقيم الدورات بالتسلسل الزمني (الأقدم = دورة 1) — يُحسب مرة واحدة بدل ما يتكرر لكل كارت
        const cycleNumbers = new Map(
          [...groupList].sort((a, b) => (a.startDate || "").localeCompare(b.startDate || "")).map((g, i) => [g.key, i + 1])
        );
        return groupList.map((g, gi) => (
          <div key={gi} onClick={() => setSelectedGroup(g.key)}
            style={{ background: C.card, borderRadius: 12, padding: 18, marginBottom: 10, border: `1px solid ${C.border}`, cursor: "pointer", transition: "all .2s", textAlign: "center" }}>
            <div style={{ fontWeight: 900, fontSize: 22, color: C.accentL, marginBottom: 6 }}>📅 {g.startDate}</div>
            <span className="badge by" style={{ fontSize: 12 }}>الدورة رقم {cycleNumbers.get(g.key)}</span>
          </div>
        ));
      })()}
    </div>
  );
}

// ========== SETTINGS PAGE ==========
function SettingsPage({ currentUser, data, onUpdate, onDataRestore, notifStatus, onEnableNotif, onDisableNotif }) {
  const isAdmin = currentUser?.role === "admin";
  const [activeTab, setActiveTab] = useState("backup");
  const [renameForm, setRenameForm] = useState({});
  const [notifMsg, setNotifMsg] = useState("");
  const [notifBusy, setNotifBusy] = useState(false);
  const [backups, setBackups] = useState([]);
  const [loadingBk, setLoadingBk] = useState(false);
  const [bkLabel, setBkLabel] = useState("");
  const [savingBk, setSavingBk] = useState(false);
  const [bkMsg, setBkMsg] = useState("");
  const [users, setUsers] = useState([]);
  const [loadingU, setLoadingU] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [newUser, setNewUser] = useState({ username: "", password: "", role: "viewer", can_edit: false, allowed_sites: [], allowed_barns: {} });
  const [showNew, setShowNew] = useState(false);
  const [uMsg, setUMsg] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [newSiteForm, setNewSiteForm] = useState({ name: "", barnCount: "" });
  const [siteMsg, setSiteMsg] = useState("");
  const [addBarnForm, setAddBarnForm] = useState({});

  useEffect(() => {
    if (activeTab === "backup") { setLoadingBk(true); fetchBackups().then(b => { setBackups(Array.isArray(b) ? b : []); setLoadingBk(false); }); }
    if (activeTab === "users" && isAdmin) { setLoadingU(true); fetchUsers().then(u => { setUsers(Array.isArray(u) ? u : []); setLoadingU(false); }); }
  }, [activeTab]);

  const doSaveBk = async () => {
    setSavingBk(true);
    await saveBackup(data, bkLabel || `نسخة ${new Date().toLocaleString("ar-EG")}`);
    setBkLabel(""); setBkMsg("✅ تم حفظ النسخة"); setTimeout(() => setBkMsg(""), 3000);
    const b = await fetchBackups(); setBackups(Array.isArray(b) ? b : []);
    setSavingBk(false);
  };

  const doRestoreBk = (id) => {
    setConfirm({ msg: "هتستبدل كل البيانات الحالية؟", fn: async () => {
      const d = await restoreBackupById(id);
      if (d) { await saveData(d); onDataRestore(d); setBkMsg("✅ تم الاستعادة"); setTimeout(() => setBkMsg(""), 3000); }
    }});
  };

  const doSaveUser = async () => {
    if (!editUser?.username || !editUser?.password) return;
    await updateUser(editUser.id, { username: editUser.username, password: editUser.password, role: editUser.role, can_edit: editUser.can_edit, allowed_sites: editUser.allowed_sites || [], allowed_barns: editUser.allowed_barns || {} });
    setEditUser(null); setUMsg("✅ تم الحفظ"); setTimeout(() => setUMsg(""), 2000);
    fetchUsers().then(u => setUsers(Array.isArray(u) ? u : []));
  };

  const doCreateUser = async () => {
    if (!newUser.username || !newUser.password) return;
    await createUser(newUser);
    setNewUser({ username: "", password: "", role: "viewer", can_edit: false, allowed_sites: [], allowed_barns: {} });
    setShowNew(false); setUMsg("✅ تم إضافة المستخدم"); setTimeout(() => setUMsg(""), 2000);
    fetchUsers().then(u => setUsers(Array.isArray(u) ? u : []));
  };

  const toggleSite = (u, setU, siteId) => {
    const sites = u.allowed_sites || [];
    setU(p => ({ ...p, allowed_sites: sites.includes(siteId) ? sites.filter(s => s !== siteId) : [...sites, siteId] }));
  };

  const toggleBarn = (u, setU, siteId, barn) => {
    const ab = { ...(u.allowed_barns || {}) };
    const current = ab[siteId] || [];
    ab[siteId] = current.includes(barn) ? current.filter(b => b !== barn) : [...current, barn];
    setU(p => ({ ...p, allowed_barns: ab }));
  };

  const addSite = () => {
    const name = newSiteForm.name.trim();
    const barnCount = Math.floor(num(newSiteForm.barnCount));
    if (!name || barnCount < 1) return;
    if (SITES.some(s => s.name === name)) { setSiteMsg("⚠️ فيه موقع بنفس الاسم ده"); setTimeout(() => setSiteMsg(""), 3000); return; }
    const id = "custom_" + genId();
    const barns = Array.from({ length: barnCount }, (_, i) => `عنبر ${i + 1}`);
    const newSite = { id, name, barns, custom: true };
    SITES.push(newSite);
    const d = JSON.parse(JSON.stringify(data));
    d.customSites = [...(d.customSites || []), newSite];
    d.sites[id] = { sessions: {}, archive: [], feedStore: { received: [], dispatched: [], returned: [] }, medStore: { received: [], returned: [] }, gasStore: { received: [] }, injections: [] };
    barns.forEach(b => { d.sites[id].sessions[b] = null; });
    onUpdate(d);
    setNewSiteForm({ name: "", barnCount: "" });
    setSiteMsg("✅ تم إضافة الموقع"); setTimeout(() => setSiteMsg(""), 3000);
  };

  const renameSite = (siteId) => {
    const site = SITES.find(s => s.id === siteId);
    const name = (renameForm[siteId] || "").trim();
    if (!site || !name || name === site.name) return;
    if (SITES.some(s => s.id !== siteId && s.name === name)) { setSiteMsg("⚠️ فيه موقع بنفس الاسم ده"); setTimeout(() => setSiteMsg(""), 3000); return; }
    site.name = name;
    const d = JSON.parse(JSON.stringify(data));
    d.siteNames = { ...(d.siteNames || {}), [siteId]: name };
    if (d.customSites) d.customSites = d.customSites.map(cs => cs.id === siteId ? { ...cs, name } : cs);
    onUpdate(d);
    setRenameForm(p => ({ ...p, [siteId]: "" }));
    setSiteMsg("✅ تم تغيير اسم الموقع"); setTimeout(() => setSiteMsg(""), 3000);
  };

  const addBarnsToSite = (siteId) => {
    const site = SITES.find(s => s.id === siteId);
    if (!site) return;
    const count = Math.floor(num(addBarnForm[siteId]));
    if (!count || count < 1) return;
    const startIdx = site.barns.length + 1;
    const newBarns = Array.from({ length: count }, (_, i) => `عنبر ${startIdx + i}`);
    site.barns.push(...newBarns);
    const d = JSON.parse(JSON.stringify(data));
    d.extraBarns = { ...(d.extraBarns || {}) };
    d.extraBarns[siteId] = [...(d.extraBarns[siteId] || []), ...newBarns];
    if (d.customSites) {
      d.customSites = d.customSites.map(cs => cs.id === siteId ? { ...cs, barns: [...cs.barns, ...newBarns] } : cs);
    }
    d.sites[siteId] = d.sites[siteId] || { sessions: {}, archive: [], feedStore: { received: [], dispatched: [], returned: [] }, medStore: { received: [], returned: [] }, gasStore: { received: [] }, injections: [] };
    newBarns.forEach(b => { d.sites[siteId].sessions[b] = null; });
    onUpdate(d);
    setAddBarnForm(p => ({ ...p, [siteId]: "" }));
    setSiteMsg("✅ تم إضافة العنابر"); setTimeout(() => setSiteMsg(""), 3000);
  };

  const UserForm = ({ u, setU, onSave, onCancel }) => (
    <div className="card" style={{ border: `1.5px solid ${C.accent}` }}>
      <div className="g2" style={{ marginBottom: 10 }}>
        <div className="fg"><label className="lbl">اسم المستخدم</label><input className="inp" value={u.username} onChange={e => setU(p => ({ ...p, username: e.target.value }))} /></div>
        <div className="fg"><label className="lbl">كلمة المرور</label><input className="inp" value={u.password} onChange={e => setU(p => ({ ...p, password: e.target.value }))} /></div>
        <div className="fg"><label className="lbl">الدور</label><select className="inp" value={u.role} onChange={e => setU(p => ({ ...p, role: e.target.value }))}>
          <option value="admin">مدير</option><option value="editor">محرر</option><option value="viewer">مشاهد</option>
        </select></div>
        <div className="fg"><label className="lbl">يقدر يعدل البيانات؟</label>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            <button className={`btn btn-sm ${u.can_edit ? "btn-s" : "btn-n"}`} onClick={() => setU(p => ({ ...p, can_edit: true }))}>✅ نعم</button>
            <button className={`btn btn-sm ${!u.can_edit ? "btn-d" : "btn-n"}`} onClick={() => setU(p => ({ ...p, can_edit: false }))}>❌ لا</button>
          </div>
        </div>
      </div>
      {u.role !== "admin" && (
        <div style={{ marginBottom: 10 }}>
          <div className="lbl" style={{ marginBottom: 6 }}>المواقع المسموحة (فاضية = كل المواقع)</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {SITES.map(s => (
              <button key={s.id} className={`btn btn-sm ${(u.allowed_sites || []).includes(s.id) ? "btn-p" : "btn-n"}`} onClick={() => toggleSite(u, setU, s.id)}>{s.name}</button>
            ))}
          </div>
        </div>
      )}
      {u.role !== "admin" && (
        <div style={{ marginBottom: 10 }}>
          <div className="lbl" style={{ marginBottom: 6 }}>تحصيص عنابر معينة (اختياري — لو حددت عنبر هنا، التنبيهات والإشعارات هتوصله بس لعنابره المحددة مش كل عنابر الموقع)</div>
          {(u.allowed_sites && u.allowed_sites.length > 0 ? SITES.filter(s => u.allowed_sites.includes(s.id)) : SITES).map(s => (
            <div key={s.id} style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 3 }}>{s.name}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {s.barns.map(b => (
                  <button key={b} className={`btn btn-xs ${((u.allowed_barns || {})[s.id] || []).includes(b) ? "btn-p" : "btn-n"}`} onClick={() => toggleBarn(u, setU, s.id, b)}>{b}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-n btn-sm" onClick={onCancel}>إلغاء</button>
        <button className="btn btn-p btn-sm" onClick={onSave}>💾 حفظ</button>
      </div>
    </div>
  );

  return (
    <div>
      {confirm && <Confirm msg={confirm.msg} onOk={async () => { await confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      <div className="pg-title">⚙️ الإعدادات</div>
      <div className="tabs">
        <button className={`tab ${activeTab === "backup" ? "active" : ""}`} onClick={() => setActiveTab("backup")}>💾 النسخ الاحتياطي</button>
        <button className={`tab ${activeTab === "notif" ? "active" : ""}`} onClick={() => setActiveTab("notif")}>🔔 الإشعارات</button>
        {isAdmin && <button className={`tab ${activeTab === "users" ? "active" : ""}`} onClick={() => setActiveTab("users")}>👥 المستخدمين</button>}
        {isAdmin && <button className={`tab ${activeTab === "sites" ? "active" : ""}`} onClick={() => setActiveTab("sites")}>🏭 المواقع</button>}
      </div>

      {activeTab === "notif" && (
        <div>
          {notifMsg && <div className={`alert ${notifStatus === "granted" ? "alert-ok" : "alert-err"}`}>{notifMsg}</div>}
          <div className="card">
            <div className="card-t">🔔 إشعارات هذا الجهاز</div>
            <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.9, marginBottom: 12 }}>
              لما تفعّل الإشعارات، هيجيلك تنبيه على الجهاز ده أول ما حد يسجل أي حاجة في البرنامج (يومية، وزن، علف، دواء، جاز، حقن، دورة جديدة...) — حتى لو البرنامج مقفول، طول ما الجهاز شغال ومتصل بالنت.
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>الحالة الحالية:</span>
              {notifStatus === "granted" && <span className="badge bg">✅ مفعّلة</span>}
              {notifStatus === "denied" && <span className="badge br">🚫 ممنوعة من المتصفح</span>}
              {notifStatus === "default" && <span className="badge by">⚪ غير مفعّلة بعد</span>}
              {notifStatus === "unsupported" && <span className="badge br">❌ غير مدعومة على الجهاز ده</span>}
            </div>
            {notifStatus === "denied" && (
              <div style={{ fontSize: 11.5, color: C.red, marginBottom: 10, lineHeight: 1.8 }}>
                لازم تسمح بالإشعارات يدوي من إعدادات المتصفح لموقع البرنامج (🔒 بجانب شريط العنوان) عشان تقدر تفعّلها.
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              {notifStatus !== "granted" && notifStatus !== "unsupported" && (
                <button className="btn btn-p btn-sm" disabled={notifBusy} onClick={async () => {
                  setNotifBusy(true); setNotifMsg("");
                  const r = await onEnableNotif();
                  setNotifMsg(r.ok ? "✅ تم تفعيل الإشعارات على الجهاز ده" : `⚠️ ${r.err || "تعذر التفعيل"}`);
                  setNotifBusy(false); setTimeout(() => setNotifMsg(""), 4000);
                }}>{notifBusy ? "..." : "🔔 تفعيل الإشعارات"}</button>
              )}
              {notifStatus === "granted" && (
                <button className="btn btn-n btn-sm" disabled={notifBusy} onClick={async () => {
                  setNotifBusy(true); await onDisableNotif(); setNotifBusy(false);
                  setNotifMsg("🔕 تم إيقاف الإشعارات على الجهاز ده"); setTimeout(() => setNotifMsg(""), 4000);
                }}>{notifBusy ? "..." : "🔕 إيقاف على هذا الجهاز"}</button>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-t">ℹ️ ملاحظات مهمة</div>
            <ul style={{ fontSize: 11.5, color: C.muted, lineHeight: 2, paddingRight: 18 }}>
              <li>لازم تفعّل الإشعارات من كل جهاز بيستخدم فيه أي حد البرنامج (موبايل، تابلت، لابتوب) على حدة.</li>
              <li>على الآيفون: لازم تضيف البرنامج للشاشة الرئيسية (زر المشاركة ← Add to Home Screen) الأول، وبعدين تفتحه من الأيقونة وتفعّل الإشعارات من جواه.</li>
              <li>لو مسحت البرنامج من على الجهاز أو غيرت المتصفح، هتحتاج تفعّل الإشعارات تاني.</li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === "sites" && isAdmin && (
        <div>
          {siteMsg && <div className="alert alert-ok">{siteMsg}</div>}
          <div className="card">
            <div className="card-t">➕ إضافة موقع جديد</div>
            <div className="g2" style={{ marginBottom: 10 }}>
              <div className="fg"><label className="lbl">اسم الموقع</label><input className="inp" value={newSiteForm.name} onChange={e => setNewSiteForm(p => ({ ...p, name: e.target.value }))} placeholder="مثال: مزرعة الأمل" /></div>
              <div className="fg"><label className="lbl">عدد العنابر</label><input className="inp" type="number" min="1" value={newSiteForm.barnCount} onChange={e => setNewSiteForm(p => ({ ...p, barnCount: e.target.value }))} placeholder="مثال: 3" /></div>
            </div>
            <button className="btn btn-p btn-sm" onClick={addSite}>💾 إضافة الموقع</button>
          </div>
          <div className="card">
            <div className="card-t">📋 المواقع الحالية</div>
            {SITES.map(s => (
              <div key={s.id} style={{ padding: "8px 4px", borderBottom: `1px solid ${C.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                  <span style={{ fontWeight: 700 }}>🏭 {s.name}</span>
                  <span style={{ color: C.muted }}>{s.barns.length} عنابر{s.custom && <span className="badge by" style={{ marginRight: 6 }}>مُضاف</span>}</span>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6 }}>
                  <input className="inp" style={{ flex: 1 }} placeholder="الاسم الجديد للموقع" value={renameForm[s.id] || ""} onChange={e => setRenameForm(p => ({ ...p, [s.id]: e.target.value }))} onKeyDown={e => e.key === "Enter" && renameSite(s.id)} />
                  <button className="btn btn-n btn-xs" onClick={() => renameSite(s.id)}>✏️ تغيير الاسم</button>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6 }}>
                  <input className="inp" type="number" min="1" style={{ maxWidth: 90 }} placeholder="عدد" value={addBarnForm[s.id] || ""} onChange={e => setAddBarnForm(p => ({ ...p, [s.id]: e.target.value }))} />
                  <button className="btn btn-p btn-xs" onClick={() => addBarnsToSite(s.id)}>➕ إضافة عنابر</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "backup" && (
        <div>
          {bkMsg && <div className="alert alert-ok">{bkMsg}</div>}
          <div className="card">
            <div className="card-t">☁️ حفظ نسخة على Supabase</div>
            <div className="g2" style={{ marginBottom: 10 }}>
              <div className="fg"><label className="lbl">اسم النسخة (اختياري)</label><input className="inp" placeholder="مثال: قبل التسليم" value={bkLabel} onChange={e => setBkLabel(e.target.value)} /></div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-s btn-sm" onClick={doSaveBk} disabled={savingBk}>{savingBk ? "..." : "☁️ حفظ الآن"}</button>
              <button className="btn btn-n btn-sm" onClick={() => downloadBackup(data)}>⬇️ تنزيل JSON</button>
            </div>
          </div>
          <div className="card">
            <div className="card-t">📋 آخر النسخ</div>
            {loadingBk ? <div style={{ color: C.muted, fontSize: 12 }}>جاري التحميل...</div> :
              backups.length === 0 ? <div style={{ color: C.muted, fontSize: 12 }}>لا توجد نسخ بعد</div> :
              backups.map(b => (
                <div key={b.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.border}`, gap: 8, flexWrap: "wrap" }}>
                  <div><div style={{ fontSize: 12, fontWeight: 700 }}>💾 {b.label}</div><div style={{ fontSize: 10, color: C.muted }}>{new Date(b.created_at).toLocaleString("ar-EG")}</div></div>
                  <div style={{ display: "flex", gap: 5 }}>
                    <button className="btn btn-w btn-xs" onClick={() => doRestoreBk(b.id)}>↩️ استعادة</button>
                    <button className="btn btn-d btn-xs" onClick={() => setConfirm({ msg: "هتمسح النسخة دي؟", fn: async () => { await deleteBackupById(b.id); const bks = await fetchBackups(); setBackups(Array.isArray(bks) ? bks : []); } })}>🗑️</button>
                  </div>
                </div>
              ))
            }
          </div>
          <div className="card">
            <div className="card-t">⬆️ استعادة من ملف</div>
            <label style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-block", color: C.text }}>
              📂 اختر ملف JSON
              <input type="file" accept=".json" style={{ display: "none" }} onChange={e => {
                const file = e.target.files[0]; if (!file) return;
                setConfirm({ msg: "هتستبدل كل البيانات الحالية؟", fn: () => restoreBackup(file, d => { onDataRestore(d); setBkMsg("✅ تم الاستعادة"); setTimeout(() => setBkMsg(""), 3000); }) });
              }} />
            </label>
          </div>
        </div>
      )}

      {activeTab === "users" && isAdmin && (
        <div>
          {uMsg && <div className="alert alert-ok">{uMsg}</div>}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>إجمالي: {users.length} مستخدمين</div>
            <button className="btn btn-s btn-sm" onClick={() => { setShowNew(true); setEditUser(null); }}>+ إضافة مستخدم</button>
          </div>
          {showNew && <UserForm u={newUser} setU={setNewUser} onSave={doCreateUser} onCancel={() => setShowNew(false)} />}
          {loadingU ? <div style={{ color: C.muted }}>جاري التحميل...</div> :
            users.map(u => (
              <div key={u.id}>
                {editUser?.id === u.id ? (
                  <UserForm u={editUser} setU={setEditUser} onSave={doSaveUser} onCancel={() => setEditUser(null)} />
                ) : (
                  <div style={{ background: C.cardAlt, borderRadius: 10, padding: 12, marginBottom: 8, border: `1px solid ${C.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>👤 {u.username}</div>
                        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                          <span className={`badge ${u.role === "admin" ? "by" : u.role === "editor" ? "bb" : "bg"}`}>{u.role === "admin" ? "مدير" : u.role === "editor" ? "محرر" : "مشاهد"}</span>
                          {" "}{u.can_edit ? <span className="badge bg">يعدل</span> : <span className="badge br">مشاهدة فقط</span>}
                          {(u.allowed_sites || []).length > 0 && <span style={{ marginRight: 6 }}>| {(u.allowed_sites || []).map(id => SITES.find(s => s.id === id)?.name).join("، ")}</span>}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 5 }}>
                        <button className="btn btn-n btn-xs" onClick={() => { setEditUser({ ...u }); setShowNew(false); }}>✏️</button>
                        {u.username !== currentUser.username && <button className="btn btn-d btn-xs" onClick={() => setConfirm({ msg: "هتمسح المستخدم ده؟", fn: async () => { await deleteUser(u.id); fetchUsers().then(us => setUsers(Array.isArray(us) ? us : [])); } })}>🗑️</button>}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))
          }
        </div>
      )}
    </div>
  );
}

// ========== SITE REPORT ==========
function SiteReport({ siteId, data, currentUser, onClose }) {
  const site = SITES.find(s => s.id === siteId);
  const siteData = data?.sites?.[siteId] || { sessions: {}, feedStore: { received: [], dispatched: [] } };

  const barnStats = site.barns.map(barn => {
    const session = siteData?.sessions?.[barn];
    if (!session) return { barn, hasSession: false, birds: 0, feed: 0, mortality: 0, birdsStart: 0 };
    const totalMort = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
    const totalFeed = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).feed, 0);
    const remaining = num(session.birdCount) - totalMort;
    return { barn, hasSession: true, birds: remaining, birdsStart: num(session.birdCount), feed: totalFeed, mortality: totalMort, startDate: session.startDate, age: calcAge(session.startDate) };
  });

  const totalBirdsStart = barnStats.reduce((s, b) => s + b.birdsStart, 0);
  const totalBirds = barnStats.reduce((s, b) => s + b.birds, 0);
  const totalMortAll = barnStats.reduce((s, b) => s + b.mortality, 0);
  const mortRateAll = totalBirdsStart ? ((totalMortAll / totalBirdsStart) * 100).toFixed(2) : "0.00";
  const totalFeedConsumed = barnStats.reduce((s, b) => s + b.feed, 0);
  const totalFeedIn = (siteData.feedStore?.received || []).reduce((s, r) => s + num(r.qty), 0);
  const gasBalance = (siteData.gasStore?.received || []).reduce((s, r) => s + num(r.qty), 0);
  const totalInjections = (siteData.injections || []).length;
  const activeBarns = barnStats.filter(b => b.hasSession).length;
  const now = new Date();
  const reportNo = `${now.toISOString().split("T")[0].replace(/-/g, "")}-${siteId}`;

  return (
    <div className="print-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.85)", zIndex: 600, overflowY: "auto", padding: "14px 8px" }}>
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          html, body { height: auto !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          body * { visibility: hidden !important; }
          .printable-report, .printable-report * { visibility: visible !important; }
          .print-overlay { position: static !important; inset: auto !important; overflow: visible !important; height: auto !important; padding: 0 !important; background: #fff !important; }
          .printable-report { position: static !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 6mm 8mm !important; border: none !important; box-shadow: none !important; background: #fff !important; }
          .np { display: none !important; }
        }
        .a4page{background:#fff;color:#111;direction:rtl;font-family:Arial,Cairo,sans-serif;max-width:780px;margin:0 auto;padding:30px 34px;border:1px solid #000;box-shadow:0 0 0 1px #000}
        .a4head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:14px;margin-bottom:14px}
        .a4title{font-size:19px;font-weight:800;text-align:center;flex:1}
        .a4sub{font-size:14px;font-weight:700;text-align:center;margin-top:2px}
        .a4badge{background:#000;color:#fff;padding:6px 18px;border-radius:6px;font-size:12px;font-weight:700;display:inline-block;margin:8px auto 14px;text-align:center}
        .a4meta{display:flex;justify-content:space-between;border-top:1px solid #000;border-bottom:1px solid #000;padding:10px 0;margin-bottom:16px;font-size:11px}
        .a4meta .mlabel{color:#444;font-size:10px}
        .a4meta .mval{font-weight:700;font-size:12px}
        .a4sechead{text-align:center;font-size:13px;font-weight:800;margin:18px 0 10px;position:relative}
        .a4sechead::before,.a4sechead::after{content:"";display:inline-block;width:60px;height:1px;background:#999;vertical-align:middle;margin:0 8px}
        .a4stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-bottom:6px}
        .a4box{border:1px solid #000;border-radius:8px;padding:12px 16px;text-align:center;min-width:110px;flex:1}
        .a4box .v{font-size:20px;font-weight:800}
        .a4box .l{font-size:10px;color:#444;margin-top:3px}
        .a4tbl{width:100%;border-collapse:collapse;margin-bottom:6px;font-size:11px}
        .a4tbl th{background:#f2f2f2;border:1px solid #000;padding:7px;font-weight:800}
        .a4tbl td{border:1px solid #000;padding:6px}
        .siggrid{display:flex;justify-content:space-between;margin-top:30px;padding-top:16px}
        .sigbox{text-align:center;width:45%}
        .sigline{border-bottom:1px solid #000;height:50px;margin-bottom:6px}
        .stampcircle{width:90px;height:90px;border:2px dashed #999;border-radius:50%;margin:0 auto 6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:11px;text-align:center}
        .a4footer{text-align:center;font-size:10px;color:#666;margin-top:20px;border-top:1px solid #000;padding-top:8px}
      `}</style>

      <div className="np" style={{ display: "flex", gap: 10, justifyContent: "center", marginBottom: 12 }}>
        <button onClick={() => window.print()} style={{ padding: "8px 20px", background: "#1AE85F", color: "#fff", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>🖨️ طباعة</button>
        <button onClick={onClose} style={{ padding: "8px 20px", background: "#eee", color: "#333", border: "none", borderRadius: 8, fontFamily: "Cairo", fontWeight: 700, cursor: "pointer" }}>✕ إغلاق</button>
      </div>

      <div className="a4page printable-report">
        <div className="a4head">
          <img src="/logo-round.png" alt="logo" style={{ width: 70, height: 70, objectFit: "contain" }} onError={e => { e.target.style.display = "none"; }} />
          <div style={{ flex: 1 }}>
            <div className="a4title">تقرير متابعة المزرعة</div>
            <div className="a4sub">مزارع أبوشريف</div>
          </div>
          <div style={{ width: 70 }} />
        </div>

        <div style={{ textAlign: "center" }}><span className="a4badge">موقع التقرير: {site.name}</span></div>

        <div className="a4meta">
          <div><div className="mlabel">رقم التقرير</div><div className="mval">{reportNo}</div></div>
          <div><div className="mlabel">اسم المستخدم</div><div className="mval">👤 {currentUser?.username || "-"}</div></div>
          <div><div className="mlabel">تاريخ ووقت الطباعة</div><div className="mval">{now.toLocaleDateString("en-GB")} {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div></div>
        </div>

        <div className="a4sechead">ملخص الموقع</div>
        <div className="a4stats">
          <div className="a4box"><div className="v">{totalBirds.toLocaleString()}</div><div className="l">إجمالي الطيور الحالية</div></div>
          <div className="a4box"><div className="v">{totalMortAll.toLocaleString()}</div><div className="l">إجمالي النافق</div></div>
          <div className="a4box"><div className="v">{mortRateAll}%</div><div className="l">نسبة النفوق</div></div>
          <div className="a4box"><div className="v">{totalFeedConsumed.toFixed(0)} كجم</div><div className="l">إجمالي العلف المستهلك</div></div>
          <div className="a4box"><div className="v">{gasBalance.toFixed(0)} لتر</div><div className="l">رصيد خزان الجاز</div></div>
          <div className="a4box"><div className="v">{totalInjections}</div><div className="l">عدد عمليات الحقن والتقطير</div></div>
        </div>

        <div className="a4sechead">تفاصيل العنابر</div>
        <table className="a4tbl">
          <thead><tr><th>العنبر</th><th>تاريخ البداية</th><th>العمر</th><th>طيور البداية</th><th>الطيور الحالية</th><th>النافق</th><th>نسبة النفوق</th><th>العلف المستهلك</th><th>الحالة</th></tr></thead>
          <tbody>
            {barnStats.map((b, i) => (
              <tr key={i}>
                <td><strong>{b.barn}</strong></td>
                <td>{b.hasSession ? b.startDate : "-"}</td>
                <td>{b.hasSession ? `${b.age} يوم` : "-"}</td>
                <td>{b.hasSession ? b.birdsStart.toLocaleString() : "-"}</td>
                <td><strong>{b.hasSession ? b.birds.toLocaleString() : "-"}</strong></td>
                <td>{b.hasSession ? b.mortality : "-"}</td>
                <td>{b.hasSession ? `${((b.mortality / b.birdsStart) * 100 || 0).toFixed(2)}%` : "-"}</td>
                <td>{b.hasSession ? `${b.feed.toFixed(0)} كجم` : "-"}</td>
                <td>{b.hasSession ? "نشطة ✅" : "فارغ"}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="a4sechead">إحصائيات الدورة</div>
        <div className="a4stats">
          <div className="a4box"><div className="v">{activeBarns}</div><div className="l">عدد العنابر النشطة</div></div>
          <div className="a4box"><div className="v">{totalBirdsStart.toLocaleString()}</div><div className="l">إجمالي طيور البداية</div></div>
          <div className="a4box"><div className="v">{totalBirds.toLocaleString()}</div><div className="l">إجمالي الطيور الحالية</div></div>
          <div className="a4box"><div className="v">{totalMortAll.toLocaleString()}</div><div className="l">إجمالي النافق</div></div>
          <div className="a4box"><div className="v">{mortRateAll}%</div><div className="l">نسبة النفوق الكلية</div></div>
          <div className="a4box"><div className="v">{totalFeedConsumed.toFixed(0)} كجم</div><div className="l">إجمالي العلف المستهلك</div></div>
        </div>

        <div className="siggrid">
          <div className="sigbox">
            <div className="sigline" />
            <div style={{ fontWeight: 700, fontSize: 12 }}>توقيع مدير المزرعة</div>
          </div>
          <div className="sigbox">
            <div className="stampcircle">ختم<br />المدير</div>
          </div>
        </div>

        <div className="a4footer">مزارع أبوشريف | ABO SHERIF FARMS — تم إنشاء التقرير بتاريخ {now.toLocaleDateString("en-GB")} الساعة {now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</div>
      </div>
    </div>
  );
}

// ========== GAS TANK (SITE-LEVEL, RECEIVED ONLY) ==========
function GasStorePage({ siteId, data, onUpdate, isAdmin, currentUser, onBack }) {
  const canEdit = !!onUpdate;
  const site = SITES.find(s => s.id === siteId);
  const gasStore = data?.sites?.[siteId]?.gasStore || { received: [] };
  const [recForm, setRecForm] = useState({ date: new Date().toISOString().split("T")[0], qty: "", notes: "" });
  const [editRec, setEditRec] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [openForm, setOpenForm] = useState(false);

  const totalIn = (gasStore.received || []).reduce((s, r) => s + num(r.qty), 0);

  const deepUpdate = (newReceived) => {
    if (!onUpdate) return;
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites[siteId]) return;
    d.sites[siteId].gasStore = { received: newReceived };
    onUpdate(d);
  };

  const addRec = () => {
    if (!recForm.qty || !canEdit) return;
    deepUpdate([...(gasStore.received || []), { id: genId(), ...recForm }]);
    setSaved(true); setTimeout(() => setSaved(false), 2000);
    setRecForm(p => ({ ...p, qty: "", notes: "" }));
  };

  const deleteEntry = (id) => {
    setConfirm({ msg: "هتمسح السجل ده؟", fn: () => deepUpdate((gasStore.received || []).filter(r => r.id !== id)) });
  };

  const saveEdit = () => {
    if (!editRec) return;
    deepUpdate((gasStore.received || []).map(r => r.id === editRec.id ? editRec : r));
    setEditRec(null);
  };

  const rows = [...(gasStore.received || [])].sort((a, b) => a.date > b.date ? 1 : -1);

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";
  const panel = { background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, boxShadow: "0 14px 28px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };

  return (
    <div style={{ padding: "14px 14px 0", background: "#12311D", color: "#fff", minHeight: "100vh" }}>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editRec && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل السجل</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={editRec.date} onChange={e => setEditRec(p => ({ ...p, date: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">الكمية (لتر)</label><input className="inp" type="number" value={editRec.qty} onChange={e => setEditRec(p => ({ ...p, qty: e.target.value }))} /></div>
              <div className="fg"><label className="lbl">ملاحظات</label><input className="inp" value={editRec.notes || ""} onChange={e => setEditRec(p => ({ ...p, notes: e.target.value }))} /></div>
            </div>
            <div style={{ display: "flex", gap: 8 }}><button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditRec(null)}>إلغاء</button><button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button></div>
          </div>
        </div>
      )}

      {showReport && (
        <SimpleReport
          title="تقرير خزان الجاز"
          badge={`الموقع: ${site.name}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">ملخص الخزان</div>
              <div className="a4stats">
                <div className="a4box"><div className="v">{totalIn.toFixed(0)} لتر</div><div className="l">إجمالي الرصيد الحالي</div></div>
              </div>
              <div className="a4sechead">سجل وارد الجاز</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>الكمية (لتر)</th><th>ملاحظات</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}><td>{r.date}</td><td>+{r.qty}</td><td>{r.notes || "-"}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          }
        />
      )}

      <div style={{ ...panel, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div onClick={() => setShowReport(true)} style={{ padding: "8px 12px", borderRadius: 14, background: "linear-gradient(180deg,#f2f2f2,#bdbdbd)", color: "#222", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 #fff", flexShrink: 0 }}>🖨️ تقرير</div>
          <div style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 900, minWidth: 0 }}>خزان جاز {site.name} <img src={ph("g-title.png")} alt="" style={{ width: 20, height: 24, verticalAlign: "middle" }} /></div>
          <div onClick={onBack} style={{ padding: "8px 14px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>رجوع ←</div>
        </div>
        <div style={{ fontSize: 10.5, color: "#C7DECF", textAlign: "center", marginTop: 8 }}>خزان جاز على مستوى الموقع — بالـ لتر — رصيد تراكمي (وارد فقط)</div>
      </div>

      {saved && <div className="alert alert-ok">✅ تم</div>}

      {(() => {
        const sortedRows = rows.slice().sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
        const lastDate = sortedRows[0]?.date;
        const months = [];
        sortedRows.forEach(r => {
          const m = (r.date || "").slice(0, 7);
          let g = months[months.length - 1];
          if (!g || g.m !== m) { g = { m, total: 0, rows: [] }; months.push(g); }
          g.rows.push(r); g.total += num(r.qty);
        });
        const tile = { display: "flex", alignItems: "center", gap: 8, justifyContent: "center", background: "linear-gradient(180deg,#1C4A2B,#12391F)", border: "1.5px solid rgba(120,230,157,.35)", borderRadius: 18, padding: "10px 6px", boxShadow: "0 6px 12px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
        return (
          <>
            <div style={{ ...panel, padding: 0, marginBottom: 12, overflow: "hidden", position: "relative" }}>
              <img src={ph("g-nozzle.jpg")} alt="" style={{ position: "absolute", top: 0, left: 0, width: "40%", height: 150, objectFit: "cover", WebkitMaskImage: "linear-gradient(90deg,#000 55%,transparent)", maskImage: "linear-gradient(90deg,#000 55%,transparent)" }} />
              <div style={{ position: "relative", padding: "14px 14px 0", textAlign: "right" }}>
                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>إجمالي الجاز الواصل</div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, justifyContent: "flex-start", height: 96 }}>
                  <span style={{ fontSize: 40, fontWeight: 900, color: GOLD, textShadow: "0 3px 10px rgba(190,255,190,.45)" }}>{totalIn.toLocaleString()}</span>
                  <span style={{ fontSize: 16, fontWeight: 800 }}>لتر</span>
                </div>
              </div>
              <div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, padding: "0 10px 12px" }}>
                <div style={tile}><img src={ph("g-gauge.png")} alt="" style={{ width: 36, height: 28, objectFit: "contain" }} /><div style={{ textAlign: "center" }}><div style={{ fontSize: 15, fontWeight: 900 }}>{sortedRows[0] ? `${num(sortedRows[0].qty).toLocaleString()} لتر` : "-"}</div><div style={{ fontSize: 11, color: "#C7DECF" }}>كمية آخر شحنة</div></div></div>
                <div style={tile}><img src={ph("g-cal.png")} alt="" style={{ width: 30, height: 32, objectFit: "contain" }} /><div style={{ textAlign: "center" }}><div style={{ fontSize: 14, fontWeight: 900 }}>{lastDate || "-"}</div><div style={{ fontSize: 11, color: "#C7DECF" }}>تاريخ آخر شحنة</div></div></div>
              </div>
            </div>

            {canEdit && (
              <button onClick={() => setOpenForm(v => !v)} style={{ width: "100%", background: "linear-gradient(180deg,#1F6E39,#104F25)", color: "#4dff6a", border: "1.5px solid #4a86d8", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 900, fontSize: 15, cursor: "pointer", marginBottom: 12, boxShadow: openForm ? "inset 0 4px 10px rgba(0,0,0,.5)" : "0 8px 16px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}>{openForm ? "✖ إغلاق" : "⊕ إضافة وارد جاز"}</button>
            )}

            {canEdit && openForm && (
        <div className="card">
          <div className="card-t">📥 إضافة وارد جاز</div>
          <div className="g3">
            <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={recForm.date} onChange={e => setRecForm(p => ({ ...p, date: e.target.value }))} /></div>
            <div className="fg"><label className="lbl">الكمية (لتر)</label><input className="inp" type="number" value={recForm.qty} onChange={e => setRecForm(p => ({ ...p, qty: e.target.value }))} /></div>
            <div className="fg"><label className="lbl">ملاحظات</label><input className="inp" value={recForm.notes} onChange={e => setRecForm(p => ({ ...p, notes: e.target.value }))} /></div>
          </div>
          <button className="btn btn-s btn-sm" style={{ marginTop: 10 }} onClick={addRec}>+ إضافة</button>
        </div>
            )}

            {sortedRows.length > 0 && (
              <>
                <div style={{ ...panel, padding: "12px 14px", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}><div style={{ fontSize: 17, fontWeight: 900 }}>سجل وارد الجاز</div></div>
                  <img src={ph("g-calh.png")} alt="" style={{ width: 28, height: 30 }} />
                </div>
                <div style={{ ...panel, padding: 12, marginBottom: 14 }}>
                  {months.map((g, gi) => (
                    <div key={g.m} style={{ marginTop: gi ? 14 : 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 14, fontWeight: 900, padding: "2px 2px 8px", borderBottom: `1.5px solid ${GOLD2}`, marginBottom: 10 }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}><img src={ph("g-flame.png")} alt="" style={{ width: 18, height: 22 }} />{g.total.toLocaleString()} لتر</span>
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>{g.m}<img src={ph("g-calh.png")} alt="" style={{ width: 20, height: 22 }} /></span>
                      </div>
                      {g.rows.map(r => (
                        <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 8px", marginBottom: 8, background: "linear-gradient(160deg,#184527,#0F2C18)", border: "1.5px solid rgba(190,255,190,.4)", borderRadius: 16, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
                          <img src={ph("g-fire.png")} alt="" style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0 }} />
                          <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                            <div style={{ fontSize: 14, fontWeight: 800 }}>{r.date}</div>
                            {r.notes && <div style={{ fontSize: 11, color: "#C7DECF", wordBreak: "break-word" }}>{r.notes}</div>}
                          </div>
                          <div style={{ textAlign: "center", flexShrink: 0, minWidth: 54 }}>
                            <div style={{ fontSize: 15, fontWeight: 900, color: "#33e05a" }}>{num(r.qty).toLocaleString()}+</div>
                            <div style={{ fontSize: 11, color: "#C7DECF" }}>لتر</div>
                          </div>
                          {canEdit && (
                            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                              <img src={ph("g-edit.png")} alt="تعديل" onClick={() => setEditRec({ ...r })} style={{ width: 34, height: 34, borderRadius: 9, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />
                              {isAdmin && <img src={ph("g-del.png")} alt="حذف" onClick={() => deleteEntry(r.id)} style={{ width: 34, height: 34, borderRadius: 9, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div style={{ margin: "0 -14px", height: 90, overflow: "hidden", position: "relative" }}>
                  <img src={ph("g-banner.jpg")} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,#12311D 0%,transparent 35%)" }} />
                </div>
              </>
            )}
          </>
        );
      })()}
    </div>
  );
}

// ========== INJECTIONS / حقن وتقطير (SITE-LEVEL, PULLS FROM MED STORE) ==========
// ملاحظة: السجل يدعم أكثر من دواء في نفس عملية الحقن/التقطير عن طريق مصفوفة meds: [{name, qty}]
// وبيفضل يقرأ السجلات القديمة (name/qty مباشرة) عشان التوافق مع البيانات السابقة
const getMeds = (r) => {
  if (r.meds && r.meds.length) return r.meds;
  if (r.name) return [{ name: r.name, qty: r.qty }];
  return [];
};
const emptyMed = () => ({ name: "", qty: "", notes: "" });

function InjectionsPage({ siteId, data, onUpdate, isAdmin, currentUser, onBack }) {
  const canEdit = !!onUpdate;
  const site = SITES.find(s => s.id === siteId);
  const allInjections = data?.sites?.[siteId]?.injections || [];
  const [openForm, setOpenForm] = useState(false);
  const [cat, setCat] = useState("antibiotic"); // antibiotic = حقن مضاد حيوي | vaccine = تحصينات
  const VACCINE_TYPES = ["في الماء", "قطرة عين", "رش", "حقن"];
  const injections = allInjections.filter(r => (r.category || "antibiotic") === cat);
  const [form, setForm] = useState({ date: new Date().toISOString().split("T")[0], type: "حقن", meds: [emptyMed()] });
  const [editRec, setEditRec] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [search, setSearch] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const switchCat = (newCat) => {
    setCat(newCat);
    setForm({ date: form.date, type: newCat === "antibiotic" ? "حقن" : VACCINE_TYPES[0], meds: [emptyMed()] });
  };

  const setFormMed = (i, key, val) => setForm(p => ({ ...p, meds: p.meds.map((m, idx) => idx === i ? { ...m, [key]: val } : m) }));
  const addFormMedRow = () => setForm(p => ({ ...p, meds: [...p.meds, emptyMed()] }));
  const removeFormMedRow = (i) => setForm(p => ({ ...p, meds: p.meds.filter((_, idx) => idx !== i) }));

  const setEditMed = (i, key, val) => setEditRec(p => ({ ...p, meds: getMeds(p).map((m, idx) => idx === i ? { ...m, [key]: val } : m) }));
  const addEditMedRow = () => setEditRec(p => ({ ...p, meds: [...getMeds(p), emptyMed()] }));
  const removeEditMedRow = (i) => setEditRec(p => ({ ...p, meds: getMeds(p).filter((_, idx) => idx !== i) }));

  const addRec = () => {
    const meds = form.meds.filter(m => m.name && m.name.trim());
    if (!meds.length || !canEdit) return;
    const d = JSON.parse(JSON.stringify(data));
    const inj = d.sites[siteId].injections || [];
    inj.push({ id: genId(), date: form.date, type: cat === "antibiotic" ? "حقن" : form.type, category: cat, meds });
    d.sites[siteId].injections = inj;
    onUpdate(d);
    setSaved(true); setTimeout(() => setSaved(false), 2500);
    setForm({ date: form.date, type: form.type, meds: [emptyMed()] });
  };

  const deleteRec = (id) => {
    setConfirm({ msg: "هتمسح السجل ده؟", fn: () => {
      const d = JSON.parse(JSON.stringify(data));
      d.sites[siteId].injections = (d.sites[siteId].injections || []).filter(r => r.id !== id);
      onUpdate(d);
    }});
  };

  const saveEdit = () => {
    if (!editRec || !canEdit) return;
    const cleanMeds = getMeds(editRec).filter(m => m.name && m.name.trim());
    const rec = { id: editRec.id, date: editRec.date, type: editRec.category === "antibiotic" ? "حقن" : editRec.type, category: editRec.category || cat, meds: cleanMeds };
    const d = JSON.parse(JSON.stringify(data));
    d.sites[siteId].injections = (d.sites[siteId].injections || []).map(r => r.id === rec.id ? rec : r);
    onUpdate(d);
    setEditRec(null);
  };

  const rows = [...injections]
    .filter(r => !search || getMeds(r).some(m => (m.name || "").toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => a.date > b.date ? 1 : -1);
  const totalByName = {};
  injections.forEach(r => { getMeds(r).forEach(m => { if (!m.name) return; totalByName[m.name] = (totalByName[m.name] || 0) + num(m.qty); }); });

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";
  const panel = { background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, boxShadow: "0 14px 28px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };
  const listRows = rows.slice().reverse();
  const shownRows = search || showAll ? listRows : listRows.slice(0, 5);

  return (
    <div style={{ padding: "14px 14px 20px", background: "#12311D", color: "#fff", minHeight: "100vh" }}>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {editRec && (
        <div className="modal-bg">
          <div className="modal">
            <div className="modal-t">✏️ تعديل سجل {editRec.type}</div>
            <div className="g2" style={{ marginBottom: 12 }}>
              <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={editRec.date} onChange={e => setEditRec(p => ({ ...p, date: e.target.value }))} /></div>
              <div className="fg">
                <label className="lbl">النوع</label>
                {(editRec.category || cat) === "antibiotic" ? (
                  <input className="inp" value="حقن" disabled style={{ opacity: .7 }} />
                ) : (
                  <select className="inp" value={editRec.type} onChange={e => setEditRec(p => ({ ...p, type: e.target.value }))}>
                    {VACCINE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                )}
              </div>
            </div>
            <div className="fg" style={{ marginBottom: 8 }}>
              <label className="lbl">الأدوية</label>
              {getMeds(editRec).map((m, i) => (
                <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input className="inp" style={{ flex: "2 1 140px" }} placeholder="اسم الدواء" value={m.name} onChange={e => setEditMed(i, "name", e.target.value)} />
                  <input className="inp" style={{ flex: "1 1 80px" }} type="number" placeholder="الكمية" value={m.qty} onChange={e => setEditMed(i, "qty", e.target.value)} />
                  <input className="inp" style={{ flex: "2 1 140px" }} placeholder="ملاحظة على الصنف (اختياري)" value={m.notes || ""} onChange={e => setEditMed(i, "notes", e.target.value)} />
                  {getMeds(editRec).length > 1 && <button className="btn btn-d btn-xs" onClick={() => removeEditMedRow(i)}>🗑️</button>}
                </div>
              ))}
              <button className="btn btn-n btn-sm" onClick={addEditMedRow}>+ إضافة دواء</button>
            </div>
            <div style={{ display: "flex", gap: 8 }}><button className="btn btn-n" style={{ flex: 1 }} onClick={() => setEditRec(null)}>إلغاء</button><button className="btn btn-p" style={{ flex: 1 }} onClick={saveEdit}>💾 حفظ</button></div>
          </div>
        </div>
      )}

      {showReport && (
        <SimpleReport
          title={`تقرير ${cat === "antibiotic" ? "حقن مضاد حيوي" : "تحصينات"}`}
          badge={`الموقع: ${site.name}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">إجمالي الاستخدام لكل دواء</div>
              <table className="a4tbl">
                <thead><tr><th>الدواء</th><th>إجمالي الكمية المستخدمة</th></tr></thead>
                <tbody>{Object.entries(totalByName).map(([name, qty], i) => (<tr key={i}><td><strong>{name}</strong></td><td>{qty}</td></tr>))}</tbody>
              </table>
              <div className="a4sechead">سجل الحقن والتقطير</div>
              <table className="a4tbl">
                <thead><tr><th>التاريخ</th><th>النوع</th><th>الأدوية والكميات</th><th>ملاحظات</th></tr></thead>
                <tbody>{rows.map((r, i) => (<tr key={i}><td>{r.date}</td><td>{r.type}</td><td>{getMeds(r).map(m => `${m.name}${m.qty ? " (" + m.qty + ")" : ""}`).join("، ")}</td><td>{getMeds(r).map(m => m.notes).filter(Boolean).join("، ") || "-"}</td></tr>))}</tbody>
              </table>
            </>
          }
        />
      )}

      <div style={{ ...panel, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <img src={ph("i-syr.png")} alt="" style={{ width: 52, height: 52, objectFit: "contain", flexShrink: 0 }} />
          <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 900 }}>حقن وتقطير {site.name}</div>
            <div style={{ fontSize: 11, color: "#C7DECF", marginTop: 3 }}>سجل مستحقات الحقن والتقطير بالفرخ</div>
          </div>
          <div onClick={onBack} style={{ padding: "8px 14px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>رجوع ←</div>
        </div>
      </div>

      <div style={{ display: "flex", background: "linear-gradient(180deg,#13361F,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 22, padding: 4, marginBottom: 12, boxShadow: "inset 0 4px 10px rgba(0,0,0,.6)" }}>
        {[["antibiotic", "💊 حقن مضاد حيوي"], ["vaccine", "💉 تحصينات"]].map(([k, l]) => (
          <button key={k} onClick={() => switchCat(k)} style={{ flex: 1, border: "none", borderRadius: 18, padding: "9px 0", fontFamily: "Cairo", fontWeight: 800, fontSize: 13, cursor: "pointer", background: cat === k ? `linear-gradient(180deg,#FFF27A,${GOLD2})` : "transparent", color: cat === k ? "#2a1b05" : "#9FC2AB", boxShadow: cat === k ? "0 4px 8px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.55)" : "none" }}>{l}</button>
        ))}
      </div>

      {saved && <div className="alert alert-ok">✅ تم الحفظ</div>}

      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#13361F,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 26, padding: "4px 6px 4px 16px", marginBottom: 12, boxShadow: "inset 0 4px 10px rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.1)" }}>
        <input style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "#fff", fontFamily: "Cairo", fontSize: 14, padding: "11px 4px", minWidth: 0 }} placeholder="ابحث عن دواء..." value={search} onChange={e => setSearch(e.target.value)} />
        <span style={{ fontSize: 18, padding: "0 8px" }}>🔍</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: canEdit && rows.length > 0 ? "1fr 1fr" : "1fr", gap: 8, marginBottom: 12 }}>
        {canEdit && <button onClick={() => setOpenForm(v => !v)} style={{ background: `linear-gradient(180deg, #FFF27A, ${GOLD2})`, color: "#2a1b05", border: "none", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 900, fontSize: 14, cursor: "pointer", boxShadow: openForm ? "inset 0 4px 10px rgba(0,0,0,.45)" : "0 8px 16px rgba(217,149,26,.45), inset 0 2px 0 rgba(255,255,255,.6), inset 0 -4px 8px rgba(130,70,0,.45)" }}>{openForm ? "✖ إغلاق" : "➕ تسجيل جديد"}</button>}
        {rows.length > 0 && <button onClick={() => setShowReport(true)} style={{ background: "linear-gradient(180deg,#1F6E39,#104F25)", color: "#fff", border: "1.5px solid #4a86d8", borderRadius: 20, padding: "13px 4px", fontFamily: "Cairo", fontWeight: 800, fontSize: 14, cursor: "pointer", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.3)" }}>🖨️ طباعة تقرير</button>}
      </div>

      <div style={{ margin: "0 -14px 14px", position: "relative", height: 150, overflow: "hidden" }}>
        <img src={ph("i-hero.jpg")} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, #12311D 0%, transparent 22%, transparent 78%, #12311D 100%)" }} />
      </div>

      {canEdit && openForm && (
        <div className="card">
          <div className="card-t">➕ تسجيل جديد</div>
          <div className="g2" style={{ marginBottom: 10 }}>
            <div className="fg"><label className="lbl">التاريخ</label><input className="inp" type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} /></div>
            <div className="fg">
              <label className="lbl">النوع</label>
              {cat === "antibiotic" ? (
                <input className="inp" value="حقن" disabled style={{ opacity: .7 }} />
              ) : (
                <select className="inp" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                  {VACCINE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="fg" style={{ marginBottom: 10 }}>
            <label className="lbl">الأدوية (تقدر تضيف أكتر من دواء في نفس العملية)</label>
            {form.meds.map((m, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input className="inp" style={{ flex: "2 1 140px" }} placeholder="اسم الدواء" value={m.name} onChange={e => setFormMed(i, "name", e.target.value)} />
                <input className="inp" style={{ flex: "1 1 80px" }} type="number" placeholder="الكمية" value={m.qty} onChange={e => setFormMed(i, "qty", e.target.value)} />
                <input className="inp" style={{ flex: "2 1 140px" }} placeholder="ملاحظة على الصنف (اختياري)" value={m.notes || ""} onChange={e => setFormMed(i, "notes", e.target.value)} />
                {form.meds.length > 1 && <button className="btn btn-d btn-xs" onClick={() => removeFormMedRow(i)}>🗑️</button>}
              </div>
            ))}
            <button className="btn btn-n btn-sm" onClick={addFormMedRow}>+ إضافة دواء</button>
          </div>
          <button className="btn btn-s btn-sm" style={{ marginTop: 10 }} onClick={addRec}>+ تسجيل</button>
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ ...panel, padding: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ padding: "6px 14px", borderRadius: 20, background: `linear-gradient(180deg, #FFC94D, ${GOLD2})`, color: "#2a1b05", fontWeight: 900, fontSize: 13, boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.5)" }}>{rows.length} سجل</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><div style={{ fontSize: 17, fontWeight: 900 }}>سجل الحقن والتقطير</div><img src={ph("i-cal.png")} alt="" style={{ width: 30, height: 32, borderRadius: 6 }} /></div>
          </div>
          <div style={{ background: "linear-gradient(180deg,#163C23,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.1)", borderRadius: 18, overflow: "hidden", boxShadow: "inset 0 4px 10px rgba(0,0,0,.45)" }}>
            {shownRows.map((r, idx) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 10px", borderTop: idx ? "1px solid rgba(255,255,255,.08)" : "none" }}>
                {canEdit && (
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {isAdmin && <img src={ph("i-del.png")} alt="حذف" onClick={() => deleteRec(r.id)} style={{ width: 34, height: 34, borderRadius: 9, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />}
                    <img src={ph("i-edit.png")} alt="تعديل" onClick={() => setEditRec({ ...r })} style={{ width: 34, height: 34, borderRadius: 9, cursor: "pointer", boxShadow: "0 3px 6px rgba(0,0,0,.5)" }} />
                  </div>
                )}
                <div style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: 800, whiteSpace: "nowrap" }}>{r.date}</div>
                <span style={{ fontSize: 12, fontWeight: 800, padding: "4px 12px", borderRadius: 16, background: "linear-gradient(160deg,#1f4a86,#0b2146)", border: "1px solid #4a86d8", color: "#cfe3ff", flexShrink: 0 }}>{r.type}</span>
                <div style={{ flex: "0 1 42%", minWidth: 0 }}>
                  {getMeds(r).map((m, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 800, lineHeight: 1.4 }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#33e05a", boxShadow: "0 0 6px #33e05a", flexShrink: 0 }} />
                      <span style={{ minWidth: 0, wordBreak: "break-word" }}>{m.name}{(m.qty || m.notes) && <span style={{ display: "block", fontSize: 11, color: "#C7DECF", fontWeight: 600 }}>({[m.qty, m.notes].filter(Boolean).join(" / ")})</span>}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!search && listRows.length > 5 && (
              <div onClick={() => setShowAll(v => !v)} style={{ textAlign: "center", padding: 10, fontSize: 12.5, fontWeight: 800, color: GOLD, cursor: "pointer", borderTop: "1px solid rgba(255,255,255,.08)" }}>{showAll ? "عرض أقل" : `عرض الكل (${listRows.length - 5} صنف إضافي)`}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ========== SITE PAGE ==========
// ========== SITE REPORTS PAGE (live stats page, not print) ==========
function SiteReportsPage({ siteId, data, onBack, currentUser }) {
  const site = SITES.find(s => s.id === siteId);
  const siteData = data?.sites?.[siteId] || { sessions: {}, feedStore: { received: [], dispatched: [] } };
  const [showReport, setShowReport] = useState(false);

  const barnStats = site.barns.map(barn => {
    const session = siteData?.sessions?.[barn];
    if (!session) return { barn, hasSession: false };
    const totalMort = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
    const totalFeed = (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).feed, 0);
    const remaining = num(session.birdCount) - totalMort;
    const lastW = (session.weeklyWeights || []).slice(-1)[0];
    return { barn, hasSession: true, age: session.startDate ? calcAge(session.startDate) : 0, birds: remaining, birdsStart: num(session.birdCount), feed: totalFeed, mortality: totalMort, lastWeight: lastW?.avgWeight ? num(lastW.avgWeight) : null };
  });

  const siteAge = barnStats.reduce((m, b) => (b.hasSession && typeof b.age === "number" && b.age > m ? b.age : m), 0);
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const totalBirdsStart = barnStats.reduce((s, b) => s + (b.birdsStart || 0), 0);
  const totalBirdsNow = barnStats.reduce((s, b) => s + (b.birds || 0), 0);
  const totalMortAll = barnStats.reduce((s, b) => s + (b.mortality || 0), 0);
  const mortRateAll = totalBirdsStart ? ((totalMortAll / totalBirdsStart) * 100).toFixed(2) : "0.00";
  const totalFeedConsumed = barnStats.reduce((s, b) => s + (b.feed || 0), 0);
  const siteFeedPerBird = feedPerBirdG(totalFeedConsumed, totalBirdsNow);
  const totalFeedIn = (siteData.feedStore?.received || []).reduce((s, r) => s + num(r.qty), 0);
  const totalGasIn = (siteData.gasStore?.received || []).reduce((s, r) => s + num(r.qty), 0);

  let totalMeatKg = 0, birdsWithWeight = 0;
  barnStats.forEach(b => {
    if (b.hasSession && b.lastWeight) {
      totalMeatKg += (b.lastWeight / 1000) * b.birds;
      birdsWithWeight += b.birds;
    }
  });
  const siteAvgWeight = birdsWithWeight ? (totalMeatKg * 1000 / birdsWithWeight).toFixed(0) : "-";
  const siteFCR = totalMeatKg > 0 ? (totalFeedConsumed / totalMeatKg).toFixed(2) : "-";

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";
  const panel = { background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, boxShadow: "0 14px 28px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" };

  return (
    <div style={{ padding: "14px 14px 0", background: "#12311D", color: "#fff", minHeight: "100vh" }}>
      {showReport && (
        <SimpleReport
          title={`تقارير ${site.name}`}
          badge={`الموقع: ${site.name}`}
          currentUser={currentUser}
          onClose={() => setShowReport(false)}
          sections={
            <>
              <div className="a4sechead">مؤشرات الموقع</div>
              <table className="a4tbl">
                <thead><tr><th>المؤشر</th><th>القيمة</th></tr></thead>
                <tbody>
                  <tr><td>عمر الموقع</td><td>{siteAge} يوم</td></tr>
                  <tr><td>التاريخ</td><td>{todayStr}</td></tr>
                  <tr><td>عدد الطيور في البداية</td><td>{totalBirdsStart.toLocaleString()}</td></tr>
                  <tr><td>عدد الطيور الحالية</td><td>{totalBirdsNow.toLocaleString()}</td></tr>
                  <tr><td>إجمالي النافق</td><td>{totalMortAll.toLocaleString()}</td></tr>
                  <tr><td>نسبة النافق</td><td>{mortRateAll}%</td></tr>
                  <tr><td>معامل التحويل للموقع ككل</td><td>{siteFCR}</td></tr>
                  <tr><td>متوسط وزن الموقع ككل</td><td>{siteAvgWeight}{siteAvgWeight !== "-" ? " جم" : ""}</td></tr>
                  <tr><td>إجمالي العلف الواصل</td><td>{totalFeedIn.toFixed(0)} كجم</td></tr>
                  <tr><td>إجمالي العلف المستهلك</td><td>{totalFeedConsumed.toFixed(0)} كجم</td></tr>
                  <tr><td>متوسط استهلاك الطائر حتى اليوم</td><td>{fmtG(siteFeedPerBird)}</td></tr>
                  <tr><td>إجمالي الجاز الواصل</td><td>{totalGasIn.toFixed(0)} لتر</td></tr>
                  {siteData.breed && <tr><td>السلالة</td><td>{siteData.breed}</td></tr>}
                  {siteData.receiveWeight && <tr><td>وزن الاستلام</td><td>{siteData.receiveWeight} جم</td></tr>}
                </tbody>
              </table>
              <div className="a4sechead">تفاصيل العنابر</div>
              <table className="a4tbl">
                <thead><tr><th>العنبر</th><th>الحالة</th><th>العمر</th><th>طيور البداية</th><th>الحالية</th><th>النافق</th><th>نسبة النافق</th><th>العلف المستهلك</th><th>جم / طائر</th><th>آخر وزن</th></tr></thead>
                <tbody>
                  {barnStats.map((b, i) => (
                    <tr key={i}>
                      <td>{b.barn}</td>
                      <td>{b.hasSession ? "نشط" : "فارغ"}</td>
                      <td>{b.hasSession ? `${b.age} يوم` : "-"}</td>
                      <td>{b.hasSession ? b.birdsStart.toLocaleString() : "-"}</td>
                      <td>{b.hasSession ? b.birds.toLocaleString() : "-"}</td>
                      <td>{b.hasSession ? b.mortality : "-"}</td>
                      <td>{b.hasSession && b.birdsStart ? `${((b.mortality / b.birdsStart) * 100).toFixed(2)}%` : "-"}</td>
                      <td>{b.hasSession ? `${b.feed.toFixed(0)} كجم` : "-"}</td>
                      <td>{b.hasSession ? fmtG(feedPerBirdG(b.feed, b.birds)) : "-"}</td>
                      <td>{b.lastWeight ? `${b.lastWeight} جم` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          }
        />
      )}
      <div style={{ ...panel, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div onClick={() => setShowReport(true)} style={{ padding: "8px 12px", borderRadius: 14, background: "linear-gradient(180deg,#f2f2f2,#bdbdbd)", color: "#222", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5), inset 0 2px 0 #fff", flexShrink: 0 }}>🖨️ طباعة</div>
          <div style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 900, minWidth: 0 }}>تقارير {site.name} <img src={ph("r-chart.png")} alt="" style={{ width: 22, height: 26, verticalAlign: "middle" }} /></div>
          <div onClick={onBack} style={{ padding: "8px 14px", borderRadius: 14, border: "1.5px solid #33c24d", background: "linear-gradient(180deg,#154d27,#0a2a14)", color: "#a8f0b4", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 5px 10px rgba(0,0,0,.5)", flexShrink: 0 }}>رجوع ←</div>
        </div>
      </div>
      {(() => {
        const livePct = totalBirdsStart > 0 ? Math.max(0, Math.min(100, (totalBirdsNow / totalBirdsStart) * 100)) : 0;
        const circ = 2 * Math.PI * 46;
        const expectedW = breedExpectedWeight(siteData.breed, siteAge, siteData.receiveWeight);
        const active = barnStats.filter(x => x.hasSession);
        const maxMort = Math.max(0.0001, ...active.map(x => (x.birdsStart ? (x.mortality / x.birdsStart) * 100 : 0)));
        const maxW = Math.max(1, ...active.map(x => num(x.lastWeight)));
        const tile = (img, val, label) => (
          <div style={{ background: "linear-gradient(160deg,#1C4A2B,#12331D)", border: `1.5px solid ${LINE}`, borderRadius: 18, padding: "10px 10px", display: "flex", gap: 8, alignItems: "center", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
            <img src={ph(img)} alt="" style={{ width: 46, height: 46, objectFit: "contain", flex: "0 0 auto", borderRadius: 12 }} />
            <div style={{ minWidth: 0, flex: 1, textAlign: "right" }}><div style={{ fontSize: 16, fontWeight: 900 }}>{val}</div><div style={{ fontSize: 11, color: "#C7DECF", lineHeight: 1.4 }}>{label}</div></div>
          </div>
        );
        const pill = { display: "flex", alignItems: "center", gap: 5, background: "linear-gradient(180deg,#1C4A2B,#12331D)", border: "1px solid rgba(255,255,255,.2)", borderRadius: 18, padding: "4px 10px", fontSize: 12, fontWeight: 700 };
        return (
          <>
            <div style={{ background: "linear-gradient(160deg,#0f3d1f,#06210f)", border: "1.5px solid #8ad43a", borderRadius: 22, padding: 14, marginBottom: 12, boxShadow: "0 12px 24px rgba(0,0,0,.55), 0 0 14px rgba(138,212,58,.25), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#E5F2E9" }}><img src={ph("r-cal.png")} alt="" style={{ width: 24, height: 26 }} />{todayStr}</div>
                <div style={{ fontSize: 16, fontWeight: 900 }}>{site.name}</div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10, justifyContent: "flex-end" }}>
                <span style={pill}><img src={ph("r-chick.png")} alt="" style={{ width: 20, height: 20 }} />عمر {siteAge} يوم</span>
                {siteData.breed && <span style={pill}><img src={ph("r-dna.png")} alt="" style={{ width: 20, height: 20 }} />{siteData.breed}</span>}
                {siteData.receiveWeight && <span style={pill}><img src={ph("r-scale.png")} alt="" style={{ width: 20, height: 20 }} />استلام {siteData.receiveWeight} جم</span>}
              </div>
            </div>

            <div style={{ ...panel, padding: "14px 10px", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
              <div style={{ textAlign: "center", flex: 1 }}><div style={{ fontSize: 22, fontWeight: 900 }}>{totalBirdsStart.toLocaleString()}</div><div style={{ fontSize: 12, color: "#C7DECF", display: "flex", alignItems: "center", gap: 4, justifyContent: "center" }}>البداية <img src={ph("r-chick2.png")} alt="" style={{ width: 20, height: 20 }} /></div></div>
              <svg width="126" height="126" viewBox="0 0 112 112" role="img" aria-label={`الطيور الحية ${livePct.toFixed(1)}%`} style={{ flex: "0 0 auto" }}>
                <circle cx="56" cy="56" r="52" fill="#12311D" stroke="rgba(255,255,255,.08)" />
                <circle cx="56" cy="56" r="46" fill="none" stroke="#FFE53B" strokeWidth="9" opacity=".9" />
                <circle cx="56" cy="56" r="46" fill="none" stroke="#33c24d" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(livePct / 100) * circ} ${circ}`} transform="rotate(-90 56 56)" />
                <text x="56" y="54" textAnchor="middle" fontSize="18" fontWeight="900" fill="#fff">{totalBirdsNow.toLocaleString()}</text>
                <text x="56" y="71" textAnchor="middle" fontSize="10" fill="#C7DECF">الحالية</text>
              </svg>
              <div style={{ textAlign: "center", flex: 1 }}><div style={{ fontSize: 22, fontWeight: 900, color: "#ff4d42" }}>{totalMortAll.toLocaleString()}</div><div style={{ fontSize: 11.5, color: "#C7DECF", display: "flex", alignItems: "center", gap: 4, justifyContent: "center" }}><img src={ph("r-skull.png")} alt="" style={{ width: 18, height: 20 }} />النافق ({mortRateAll}%)</div></div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
              {tile("r-t-scale.png", `${siteAvgWeight}${siteAvgWeight !== "-" ? " جم" : ""}`, expectedW ? `متوسط الوزن • المتوقع ${Math.round(expectedW)}` : "متوسط الوزن")}
              {tile("r-t-trend.png", siteFCR, "معامل التحويل")}
              {tile("r-t-wheat.png", `${totalFeedConsumed.toFixed(0)} كجم`, "علف مستهلك")}
              {tile("r-t-hen.png", fmtG(siteFeedPerBird), "متوسط استهلاك الطائر في اليوم")}
              {tile("r-t-box.png", `${totalFeedIn.toFixed(0)} كجم`, "علف واصل")}
              {tile("r-t-fire.png", `${totalGasIn.toFixed(0)} لتر`, "جاز واصل")}
            </div>

            {active.length > 1 && (
              <div style={{ ...panel, padding: 14, marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <span style={{ fontSize: 13, color: "#C7DECF" }}>نسبة النافق</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 16, fontWeight: 900 }}>مقارنة العنابر <img src={ph("r-bars.png")} alt="" style={{ width: 22, height: 26 }} /></span>
                </div>
                {active.map(x => { const v = x.birdsStart ? (x.mortality / x.birdsStart) * 100 : 0; return (
                  <div key={x.barn} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, direction: "rtl" }}>
                    <span style={{ width: 56, fontSize: 13, fontWeight: 800 }}>{x.barn}</span>
                    <div style={{ flex: 1, height: 10, background: "linear-gradient(180deg,#3A5E46,#567C63)", borderRadius: 6, boxShadow: "inset 0 2px 4px rgba(0,0,0,.5)", overflow: "hidden" }}><div style={{ width: `${(v / maxMort) * 100}%`, height: "100%", background: "linear-gradient(180deg,#ff6b5e,#c01f14)", borderRadius: 6, marginRight: 0 }} /></div>
                    <span style={{ width: 50, fontSize: 13, fontWeight: 800, textAlign: "left", direction: "ltr" }}>{v.toFixed(1)}%</span>
                  </div>); })}
                <div style={{ fontSize: 12, color: "#C7DECF", margin: "12px 0 6px", textAlign: "center" }}>متوسط الوزن (جم)</div>
                {active.map(x => (
                  <div key={x.barn} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, direction: "rtl" }}>
                    <span style={{ width: 56, fontSize: 13, fontWeight: 800 }}>{x.barn}</span>
                    <div style={{ flex: 1, height: 10, background: "linear-gradient(180deg,#3A5E46,#567C63)", borderRadius: 6, boxShadow: "inset 0 2px 4px rgba(0,0,0,.5)", overflow: "hidden" }}><div style={{ width: `${(num(x.lastWeight) / maxW) * 100}%`, height: "100%", background: "linear-gradient(180deg,#5fe06f,#1e9a37)", borderRadius: 6 }} /></div>
                    <span style={{ width: 50, fontSize: 13, fontWeight: 800, textAlign: "left", direction: "ltr" }}>{x.lastWeight ? Math.round(x.lastWeight) : "-"}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        );
      })()}

      <div style={{ ...panel, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 10 }}>🐔 تفاصيل العنابر</div>
        <div style={{ overflowX: "auto", background: "linear-gradient(180deg,#163C23,#1C4A2B)", borderRadius: 16, boxShadow: "inset 0 4px 10px rgba(0,0,0,.45)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, whiteSpace: "nowrap" }}>
            <thead><tr style={{ background: "linear-gradient(180deg,#8a5a10,#5c3b08)" }}>{["العنبر", "الحالة", "العمر", "طيور البداية", "الحالية", "النافق", "نسبة النافق", "العلف المستهلك", "جم / طائر", "آخر وزن"].map(t => <th key={t} style={{ padding: "8px 8px", fontWeight: 800 }}>{t}</th>)}</tr></thead>
            <tbody>
              {barnStats.map((b, i) => (
                <tr key={i} style={{ borderTop: "1px solid rgba(255,255,255,.08)", textAlign: "center" }}>
                  <td style={{ padding: "8px", fontWeight: 800 }}>{b.barn}</td>
                  <td style={{ padding: "8px", color: b.hasSession ? "#33e05a" : "#9FC2AB" }}>{b.hasSession ? "نشط" : "فارغ"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? `${b.age} يوم` : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? b.birdsStart.toLocaleString() : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? b.birds.toLocaleString() : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? b.mortality : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession && b.birdsStart ? `${((b.mortality / b.birdsStart) * 100).toFixed(2)}%` : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? `${b.feed.toFixed(0)} كجم` : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.hasSession ? fmtG(feedPerBirdG(b.feed, b.birds)) : "-"}</td>
                  <td style={{ padding: "8px" }}>{b.lastWeight ? `${b.lastWeight} جم` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ margin: "0 -14px", height: 86, overflow: "hidden", position: "relative" }}>
        <img src={ph("r-banner.jpg")} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,#12311D 0%,transparent 35%)" }} />
      </div>
    </div>
  );
}

// ========== SMALL UI HELPERS ==========
function SectionDivider({ children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 10px", color: C.accentL, fontWeight: 800, fontSize: 11 }}>
      <div style={{ flex: 1, height: 1, background: C.border }} />
      <span>◇ {children} ◇</span>
      <div style={{ flex: 1, height: 1, background: C.border }} />
    </div>
  );
}

function StoreIconCard({ icon, label, color, onClick }) {
  return (
    <div onClick={onClick} style={{ background: `rgba(${hexToRgb(color)},.10)`, border: `1px solid rgba(${hexToRgb(color)},.35)`, borderRadius: 12, padding: "13px 8px", textAlign: "center", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, transition: "transform .15s" }}>
      <div style={{ fontSize: 20 }}>{icon}</div>
      <div style={{ fontWeight: 800, fontSize: 11, color: C.text }}>{label}</div>
    </div>
  );
}

function SitePage({ siteId, data, onSelectBarn, onDeleteSite, onArchiveSite, onUpdateSiteInfo, onBack, onOpenStore, onOpenMedStore, onOpenGasStore, onOpenInjections, onOpenArchive, currentUser }) {
  const site = SITES.find(s => s.id === siteId);
  const siteData = data?.sites?.[siteId] || { sessions: {} };
  const [confirm, setConfirm] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const [showReportsPage, setShowReportsPage] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const activeBarns = site.barns.filter(b => siteData?.sessions?.[b]);
  const totalBirdsNow = activeBarns.reduce((sum, b) => {
    const ses = siteData.sessions[b];
    const tm = (ses.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0);
    return sum + (num(ses.birdCount) - tm);
  }, 0);
  const totalBirdsStart = activeBarns.reduce((sum, b) => sum + num(siteData.sessions[b].birdCount), 0);
  const siteAlerts = getFarmAlerts(data).filter(a => a.siteId === siteId && userCanSeeBarn(currentUser, a.siteId, a.barn));

  if (showReportsPage) return <div><SiteReportsPage siteId={siteId} data={data} onBack={() => setShowReportsPage(false)} currentUser={currentUser} /></div>;
  const GOLD = "#FFE53B", GOLD2 = "#E6B800", LINE = "rgba(190,255,190,.45)";

  return (
    <div style={{ padding: "14px 14px 0", color: "#fff", background: "#12311D", minHeight: "100vh" }}>
      {confirm && <Confirm msg={confirm.msg} onOk={() => { confirm.fn(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {showReport && <SiteReport siteId={siteId} data={data} currentUser={currentUser} onClose={() => setShowReport(false)} />}

      <div style={{ position: "relative", display: "flex", alignItems: "stretch", minHeight: 150, borderRadius: 30, overflow: "hidden", border: `1.5px solid ${LINE}`, background: "linear-gradient(135deg,#1D432A,#0F2B18)", boxShadow: "0 14px 30px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.12)", marginBottom: 14 }}>
        <div style={{ width: "50%", backgroundImage: "url(/farm-photos/s-hero.jpg)", backgroundSize: "cover", backgroundPosition: "center", clipPath: "polygon(0 0, 100% 0, 78% 100%, 0 100%)" }} />
        <div style={{ position: "absolute", left: 0, bottom: 0, width: "55%", height: 8, background: `linear-gradient(90deg, transparent, ${GOLD})`, transform: "skewX(-30deg)" }} />
        <div style={{ flex: 1, padding: "14px 14px 14px 10px", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, textAlign: "right" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 21, fontWeight: 900, textShadow: "0 3px 8px rgba(0,0,0,.7)" }}>{site.name}</div>
            <div style={{ fontSize: 12, color: "#C7DECF", fontWeight: 600, marginTop: 4 }}>{siteData.breed ? siteData.breed : "السلالة غير محددة"}{siteData.receiveWeight ? ` - استلام ${siteData.receiveWeight} جم` : ""}</div>
          </div>
          <img src={ph("s-barnicon.png")} alt="" style={{ width: 52, height: 52, borderRadius: 12, flexShrink: 0, filter: "drop-shadow(0 4px 6px rgba(0,0,0,.6))" }} />
        </div>
        <div onClick={onBack} style={{ position: "absolute", top: 10, left: 10, width: 36, height: 36, borderRadius: "50%", background: "rgba(0,0,0,.55)", border: `1.5px solid ${LINE}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, cursor: "pointer" }}>→</div>
        {(onArchiveSite || onDeleteSite) && (
          <div onClick={() => setShowManage(v => !v)} style={{ position: "absolute", top: 10, right: 10, width: 36, height: 36, borderRadius: "50%", background: "rgba(0,0,0,.55)", border: `1.5px solid ${LINE}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 900, cursor: "pointer", color: GOLD }}>⋯</div>
        )}
      </div>

      {showManage && (onArchiveSite || onDeleteSite) && (
        <div style={{ background: "#1A3F26", border: `1px solid ${LINE}`, borderRadius: 16, padding: 10, marginBottom: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => { setShowManage(false); setShowReport(true); }} style={{ flex: "1 1 120px", background: C.accent, color: "#fff", border: "none", borderRadius: 11, padding: "9px 8px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 800, fontSize: 11 }}>🖨️ طباعة تقرير سريع</button>
          {onArchiveSite && activeBarns.length > 0 && <button onClick={() => { setShowManage(false); setConfirm({ msg: `هيتم أرشفة كل العنابر النشطة في "${site.name}" (${activeBarns.length} عنبر) دفعة واحدة، مع أرشفة مخزن العلف ومخزن الدواء وخزان الجاز وسجل الحقن والتقطير وتقرير الموقع خلال فترة كل دورة. الدورات هتتقفل ومتقدرش تسجل عليها تاني. متابعة؟`, fn: () => onArchiveSite(siteId) }); }} style={{ flex: "1 1 120px", background: C.purple, color: "#fff", border: "none", borderRadius: 11, padding: "9px 8px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 800, fontSize: 11 }}>📦 أرشفة الموقع بالكامل</button>}
          {onDeleteSite && <button onClick={() => { setShowManage(false); setConfirm({ msg: `هتمسح كل دورات "${site.name}" ومخزن العلف ومخزن الدواء وخزان الجاز وسجل الحقن والتقطير نهائي!`, fn: () => onDeleteSite(siteId) }); }} style={{ flex: "1 1 120px", background: "rgba(180,55,43,.1)", color: C.red, border: `1px solid ${C.red}`, borderRadius: 11, padding: "9px 8px", cursor: "pointer", fontFamily: "Cairo", fontWeight: 800, fontSize: 11 }}>🗑️ حذف الكل</button>}
        </div>
      )}

      {siteAlerts.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          {siteAlerts.map((a, i) => (
            <div key={i} onClick={() => onSelectBarn(siteId, a.barn)} style={{ display: "flex", alignItems: "center", gap: 6, background: a.type === "mortality" ? "rgba(200,60,60,.1)" : "rgba(220,150,30,.12)", border: `1px solid ${a.type === "mortality" ? "rgba(200,60,60,.35)" : "rgba(220,150,30,.4)"}`, borderRadius: 12, padding: "8px 10px", marginBottom: 5, fontSize: 11, cursor: "pointer" }}>
              <span style={{ fontSize: 13 }}>{a.type === "mortality" ? "🚨" : "⚠️"}</span>
              <span style={{ flex: 1 }}><strong>{a.barn}:</strong> {a.message}</span>
              <span style={{ fontSize: 12, color: C.muted }}>‹</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, marginBottom: 14 }}>
        {[
          { ico: ph("s-scale.png"), l: "إجمالي طيور الموقع الحالي", v: totalBirdsNow },
          { ico: ph("s-coins.png"), l: "إجمالي الطيور عند البدء", v: totalBirdsStart },
        ].map((t, i) => (
          <div key={i} style={{ position: "relative", overflow: "hidden", display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(145deg,#1E482C,#12311D)", border: `1.5px solid ${LINE}`, borderRadius: 22, padding: "12px 10px", boxShadow: "0 10px 22px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.14)" }}>
            <div style={{ position: "absolute", left: -10, bottom: -12, width: "70%", height: 24, background: `linear-gradient(90deg, ${GOLD2}, transparent)`, transform: "skewX(-25deg)", opacity: .85 }} />
            <img src={t.ico} alt="" style={{ width: 46, height: 46, borderRadius: "50%", flexShrink: 0, position: "relative" }} />
            <div style={{ position: "relative", minWidth: 0 }}>
              <div style={{ fontSize: 9.5, color: "#C7DECF", fontWeight: 700, lineHeight: 1.3 }}>{t.l}</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#F7E3B0", textShadow: "0 3px 6px rgba(0,0,0,.6)" }}>{t.v.toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 6, marginBottom: 16 }}>
        {[
          { ico: "s-feed", l: "العلف", fn: () => onOpenStore(siteId) },
          { ico: "s-med", l: "الدواء", fn: () => onOpenMedStore(siteId) },
          { ico: "s-gas", l: "الجاز", fn: () => onOpenGasStore(siteId) },
          { ico: "s-inj", l: "الحقن", fn: () => onOpenInjections(siteId) },
          { ico: "s-rep", l: "التقارير", fn: () => setShowReportsPage(true) },
          { ico: "s-arc", l: "الأرشيف", fn: () => onOpenArchive(siteId) },
        ].map(q => (
          <div key={q.l} onClick={q.fn} style={{ textAlign: "center", cursor: "pointer", background: "linear-gradient(160deg,#1E482C,#12311D)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 18, padding: "8px 2px 6px", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.14)" }}>
            <img src={ph(`${q.ico}.png`)} alt="" style={{ width: 34, height: 34, objectFit: "contain", display: "block", margin: "0 auto 2px", filter: "drop-shadow(0 4px 5px rgba(0,0,0,.6))" }} />
            <div style={{ fontSize: 10, fontWeight: 800 }}>{q.l}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, margin: "4px 0 12px", background: `linear-gradient(270deg, rgba(190,255,190,.35), transparent)`, borderRadius: 20, padding: "6px 12px" }}>
        <div style={{ fontSize: 17, fontWeight: 900 }}>اختر العنبر</div>
        <img src={ph("s-pick.png")} alt="" style={{ width: 32, height: 32, borderRadius: 8 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
        {site.barns.map(barn => {
          const session = siteData?.sessions?.[barn];
          const hasSession = !!session;
          const totalMort = hasSession ? (session.dailyRecords || []).reduce((s, r) => s + calcDayStats(r).mortality, 0) : 0;
          const age = hasSession ? calcAge(session.startDate) : 0;
          const startBirds = hasSession ? num(session.birdCount) : 0;
          const remaining = hasSession ? startBirds - totalMort : 0;
          const mortPct = startBirds ? ((totalMort / startBirds) * 100).toFixed(1) : "0";
          if (!hasSession) {
            return (
              <div key={barn} onClick={() => onSelectBarn(siteId, barn)} style={{ gridColumn: "span 3", background: "linear-gradient(145deg,#1D432A,#12311D)", border: `1.5px dashed ${LINE}`, borderRadius: 18, padding: "12px", cursor: "pointer", textAlign: "center", color: "#C7DECF", fontSize: 13, fontWeight: 800 }}>
                + {barn} فاضي، ابدأ دورة
              </div>
            );
          }
          const pct = Math.min(age / 35, 1);
          const circ = 2 * Math.PI * 38;
          return (
            <div key={barn} onClick={() => onSelectBarn(siteId, barn)}
              style={{ position: "relative", overflow: "hidden", background: "linear-gradient(160deg,#1E482C,#102C1A)", border: `1.5px solid ${LINE}`, borderRadius: 24, padding: "10px 6px 8px", cursor: "pointer", textAlign: "center", boxShadow: "0 12px 24px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.16)" }}>
              <div style={{ position: "absolute", top: 0, right: 0, width: 46, height: 36, background: `linear-gradient(225deg, ${GOLD2}, transparent)`, borderRadius: "0 24px 0 0", opacity: .8 }} />
              <div style={{ position: "relative", fontSize: 16, fontWeight: 900 }}>{barn.replace("عنبر", "عنبر")}</div>
              <svg width="84" height="84" viewBox="0 0 96 96" style={{ margin: "4px auto 0", display: "block", filter: "drop-shadow(0 6px 8px rgba(0,0,0,.6))" }}>
                <defs><linearGradient id={`rg-${barn}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFC94D" /><stop offset="1" stopColor="#E0761A" /></linearGradient></defs>
                <circle cx="48" cy="48" r="38" fill="rgba(0,0,0,.35)" stroke="rgba(255,255,255,.1)" strokeWidth="11" />
                <circle cx="48" cy="48" r="38" fill="none" stroke={`url(#rg-${barn})`} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${circ * pct} ${circ}`} transform="rotate(-90 48 48)" />
                <text x="48" y="59" textAnchor="middle" fontSize="34" fontWeight="900" fill="#fff">{age}</text>
              </svg>
              <div style={{ fontSize: 13, fontWeight: 800, marginTop: -2 }}>يوم</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginTop: 8 }}>
                <div style={{ background: "linear-gradient(160deg,#165029,#124824)", border: "1px solid rgba(80,255,138,.3)", borderRadius: 10, padding: "4px 2px" }}><div style={{ fontSize: 13, fontWeight: 900 }}>{remaining.toLocaleString()}</div><div style={{ fontSize: 9, color: "#9FC2AB" }}>طائر</div></div>
                <div style={{ background: "linear-gradient(160deg,#4a1b1b,#2a0e0e)", border: "1px solid rgba(255,90,90,.35)", borderRadius: 10, padding: "4px 2px" }}><div style={{ fontSize: 13, fontWeight: 900, color: "#ff6b63" }}>{mortPct}%</div><div style={{ fontSize: 9, color: "#9FC2AB" }}>نافق</div></div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 18, marginLeft: -14, marginRight: -14, height: 170, backgroundImage: "url(/farm-photos/s-banner.jpg)", backgroundSize: "cover", backgroundPosition: "center 40%", WebkitMaskImage: "linear-gradient(180deg, transparent, #000 35%)", maskImage: "linear-gradient(180deg, transparent, #000 35%)" }} />
    </div>
  );
}

// ========== HOME PAGE ==========
// ألوان ثابتة لكل موقع حسب ترتيبه — مشتقة من نفس هوية "مخزن الحبوب" عشان أي موقع جديد ينسجم لونياً مع الباقي
const SITE_PALETTE = [
  { accent: C.accent, g1: "#F3E2B4", g2: "#D9AC5C", icon: "🌾" },
  { accent: C.green, g1: "#D9EAD9", g2: "#9CC79E", icon: "🌿" },
  { accent: C.red, g1: "#F1DAD3", g2: "#D69C8D", icon: "🐔" },
  { accent: C.blue, g1: "#D6E6E6", g2: "#94C0C1", icon: "💧" },
  { accent: C.purple, g1: "#E6DAE7", g2: "#B98CBC", icon: "🏠" },
  { accent: C.orange, g1: "#F1DFC4", g2: "#DFA968", icon: "🔥" },
];
const siteTheme = (siteId) => {
  const idx = SITES.findIndex(s => s.id === siteId);
  return SITE_PALETTE[(idx >= 0 ? idx : 0) % SITE_PALETTE.length];
};
// صور حقيقية لكل موقع (اختيارية) — لو الموقع مش موجود هنا، بيرجع للتصميم بالتدرج اللوني
const SITE_PHOTOS = {
  qatour: ph("site-qatour.jpg"),
  sayari: ph("site-sayari.jpg"),
  elwad: ph("site-elwad.jpg"),
  taha: ph("site-taha.jpg"),
};

function HomePage({ data, onSelectSite, onSelectBarn, allowedSites, onOpenSettings, currentUser }) {
  const alerts = getFarmAlerts(data).filter(a => userCanSeeBarn(currentUser, a.siteId, a.barn));
  const [search, setSearch] = useState("");
  const [sortAlpha, setSortAlpha] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [openBarnPicker, setOpenBarnPicker] = useState(null);
  const [showAlertsList, setShowAlertsList] = useState(false);

  const totalActiveBarns = allowedSites.reduce((sum, site) => {
    const sd = data?.sites?.[site.id];
    return sum + site.barns.filter(b => sd?.sessions?.[b]).length;
  }, 0);

  let sites = allowedSites.filter(site => !search || site.name.toLowerCase().includes(search.toLowerCase()));
  if (activeOnly) sites = sites.filter(site => site.barns.some(b => data?.sites?.[site.id]?.sessions?.[b]));
  if (sortAlpha) sites = [...sites].sort((a, b) => a.name.localeCompare(b.name, "ar"));

  const GOLD = "#FFE53B", GOLD2 = "#E6B800", INK = "#12311D", PANEL = "#1A3F26", LINE = "rgba(190,255,190,.45)";
  const farmPhoto = (id) => id === "qatour" ? ph("card-chicks.jpg") : id === "sayari" ? ph("card-barn.jpg") : SITE_PHOTOS[id];
  const statCards = [
    { icon: ph("icon-bell.png"), n: alerts.length, l: "تنبيهات", g: "linear-gradient(160deg,#105C29,#0F4E24)", bd: "#2DFF73", click: alerts.length ? () => setShowAlertsList(v => !v) : null },
    { icon: ph("icon-barn.png"), n: totalActiveBarns, l: "أعداد شغالة", g: "linear-gradient(160deg,#5a3a08,#2a1b05)", bd: GOLD },
    { icon: ph("icon-leaf.png"), n: allowedSites.length, l: "إجمالي المزارع", g: "linear-gradient(160deg,#124a22,#07220f)", bd: "#33c24d" },
  ];
  return (
    <div style={{ margin: 0, background: INK, minHeight: "100vh", color: "#fff" }}>
      <div style={{ position: "relative" }}>
        <img src={ph("dark-hero.jpg")} alt="" style={{ width: "100%", display: "block", maxHeight: 250, objectFit: "cover" }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 36, background: `linear-gradient(180deg, transparent, ${INK})` }} />
      </div>

      <div style={{ padding: "0 14px 0", marginTop: -14, position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: `linear-gradient(160deg, #1E482C, #102C1A)`, border: `1.5px solid ${LINE}`, borderRadius: 26, padding: "8px 12px 8px 14px", boxShadow: "0 14px 28px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
          <img src={ph("dark-illus.png")} alt="" style={{ width: 112, height: 70, objectFit: "cover", borderRadius: 18, flexShrink: 0, filter: "drop-shadow(0 6px 8px rgba(0,0,0,.6))" }} />
          <div style={{ width: 2, alignSelf: "stretch", margin: "4px 0", background: `linear-gradient(180deg, transparent, ${GOLD}, transparent)` }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 900 }}>لوحة التحكم</div>
            <div style={{ fontSize: 11, color: "#9FC2AB", fontWeight: 600, marginTop: 2 }}>اختر موقعنا للبدء</div>
          </div>
          <div style={{ width: 44, height: 44, borderRadius: "50%", background: `linear-gradient(135deg, ${GOLD}, ${GOLD2})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 900, color: "#fff", flexShrink: 0, boxShadow: "0 6px 14px rgba(217,149,26,.6), inset 0 2px 0 rgba(255,255,255,.5), inset 0 -3px 6px rgba(120,60,0,.5)" }}>‹</div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, margin: "14px 0" }}>
          {statCards.map((t, i) => (
            <div key={i} onClick={t.click || undefined} style={{ background: t.g, border: `1.5px solid ${t.bd}`, borderRadius: 22, padding: "10px 4px 12px", textAlign: "center", cursor: t.click ? "pointer" : "default", position: "relative", overflow: "hidden", boxShadow: `0 12px 22px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)` }}>
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 7, background: `linear-gradient(90deg, transparent, ${t.bd}, transparent)` }} />
              <img src={t.icon} alt="" style={{ width: 44, height: 44, borderRadius: "50%", display: "block", margin: "0 auto 2px", filter: "drop-shadow(0 5px 6px rgba(0,0,0,.6))" }} />
              <div style={{ fontSize: 27, fontWeight: 900, lineHeight: 1.1, textShadow: "0 3px 6px rgba(0,0,0,.6)" }}>{t.n}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#D6E6DB" }}>{t.l}</div>
            </div>
          ))}
        </div>

        {showAlertsList && alerts.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            {alerts.map((a, i) => (
              <div key={i} onClick={() => onSelectBarn(a.siteId, a.barn)} style={{ display: "flex", alignItems: "center", gap: 6, background: a.type === "mortality" ? "rgba(200,60,60,.18)" : "rgba(220,150,30,.18)", border: `1px solid ${a.type === "mortality" ? "rgba(255,110,110,.5)" : "rgba(190,255,190,.5)"}`, borderRadius: 12, padding: "8px 10px", marginBottom: 5, fontSize: 11, cursor: "pointer" }}>
                <span style={{ fontSize: 13 }}>{a.type === "mortality" ? "🚨" : "⚠️"}</span>
                <span style={{ flex: 1 }}><strong>{a.siteName} — {a.barn}:</strong> {a.message}</span>
                <span style={{ fontSize: 12, color: "#9FC2AB" }}>‹</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(180deg,#13361F,#1C4A2B)", border: "1.5px solid rgba(255,255,255,.14)", borderRadius: 26, padding: "4px 6px 4px 16px", marginBottom: 10, boxShadow: "inset 0 4px 10px rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.1)" }}>
          <input style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "#fff", fontFamily: "Cairo", fontSize: 14, padding: "10px 4px", minWidth: 0 }} placeholder="ابحث عن مزرعة..." value={search} onChange={e => setSearch(e.target.value)} />
          <span style={{ fontSize: 18, padding: "0 8px" }}>🔍</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 14 }}>
          <div onClick={() => setActiveOnly(v => !v)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "11px 8px", borderRadius: 22, border: `1.5px solid ${LINE}`, background: activeOnly ? `linear-gradient(160deg, rgba(190,255,190,.35), rgba(120,70,0,.3))` : "linear-gradient(160deg,#1E482C,#13361F)", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)", fontSize: 12, fontWeight: 800, cursor: "pointer" }}><span style={{ color: GOLD }}>▾</span>{activeOnly ? "النشطة فقط" : "جميع المزارع"}</div>
          <div onClick={() => setSortAlpha(v => !v)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "11px 8px", borderRadius: 22, border: `1.5px solid ${LINE}`, background: sortAlpha ? `linear-gradient(160deg, rgba(190,255,190,.35), rgba(120,70,0,.3))` : "linear-gradient(160deg,#1E482C,#13361F)", boxShadow: "0 8px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)", fontSize: 12, fontWeight: 800, cursor: "pointer" }}><span style={{ color: GOLD }}>⏷</span>الترتيب {sortAlpha ? "(أبجدي)" : "(افتراضي)"}</div>
        </div>

        {sites.length === 0 ? (
          <div style={{ textAlign: "center", color: "#9FC2AB", padding: 30 }}>لا توجد مزارع مطابقة</div>
        ) : sites.map(site => {
          const sd = data?.sites?.[site.id];
          const active = site.barns.filter(b => sd?.sessions?.[b]).length;
          const isPickerOpen = openBarnPicker === site.id;
          return (
            <div key={site.id} style={{ background: `linear-gradient(160deg, #1E482C, #102C1A)`, border: `1.5px solid ${LINE}`, borderRadius: 26, overflow: "hidden", marginBottom: 14, boxShadow: "0 16px 30px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -3px 8px rgba(0,0,0,.35)" }}>
              <div style={{ display: "flex", flexDirection: "row-reverse", alignItems: "stretch" }}>
                <div style={{ width: "36%", minHeight: 130, flexShrink: 0, backgroundImage: `url(${farmPhoto(site.id)})`, backgroundSize: "cover", backgroundPosition: "center", clipPath: "polygon(0 0, 100% 0, 82% 100%, 0 100%)", borderLeft: `3px solid ${GOLD}`, boxShadow: "inset -10px 0 18px rgba(0,0,0,.45)" }} />
                <div style={{ flex: 1, minWidth: 0, padding: "12px 14px 12px 6px", display: "flex", flexDirection: "column", gap: 7, alignItems: "flex-start" }}>
                  <div style={{ fontSize: 19, fontWeight: 900, textShadow: "0 3px 6px rgba(0,0,0,.7)" }}>{site.name}</div>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 12px", borderRadius: 16, background: "linear-gradient(160deg, rgba(51,194,77,.35), rgba(10,70,25,.5))", border: "1px solid #33c24d", color: "#a8f0b4", boxShadow: "inset 0 1px 0 rgba(255,255,255,.25), 0 3px 8px rgba(0,0,0,.4)" }}>{active > 0 ? "● دورة نشطة" : "✔ لا توجد دورة نشطة"}</span>
                  <div onClick={() => setOpenBarnPicker(isPickerOpen ? null : site.id)} style={{ fontSize: 12, color: "#C7DECF", fontWeight: 600, cursor: "pointer" }}>🏚️ {site.barns.length} عنابر | {active} دورات شغالة <span style={{ color: GOLD, fontSize: 10 }}>{isPickerOpen ? "▲" : "▼"}</span></div>
                </div>
              </div>
              {isPickerOpen && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "0 12px 10px" }}>
                  {site.barns.map(b => (
                    <span key={b} onClick={() => { setOpenBarnPicker(null); onSelectBarn(site.id, b); }} style={{ padding: "6px 12px", borderRadius: 14, fontSize: 12, fontWeight: 800, cursor: "pointer", background: sd?.sessions?.[b] ? "rgba(51,194,77,.2)" : "rgba(255,255,255,.08)", border: `1px solid ${sd?.sessions?.[b] ? "#33c24d" : "rgba(255,255,255,.2)"}`, color: sd?.sessions?.[b] ? "#8be39a" : "#C7DECF" }}>{b}</span>
                  ))}
                </div>
              )}
              <div style={{ padding: "0 12px 12px" }}>
                <button onClick={() => onSelectSite(site.id)} style={{ width: "100%", padding: "11px 10px", borderRadius: 18, border: "none", background: `linear-gradient(180deg, #FFF27A, ${GOLD2})`, color: "#2a1b05", fontFamily: "'Cairo',sans-serif", fontSize: 15, fontWeight: 900, cursor: "pointer", boxShadow: "0 8px 16px rgba(217,149,26,.5), inset 0 2px 0 rgba(255,255,255,.6), inset 0 -4px 8px rgba(130,70,0,.5)" }}>دخول المزرعة ⇥</button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 18px 22px", background: "linear-gradient(180deg, #12311D, #092612)", borderTop: `1px solid ${LINE}`, borderRadius: "26px 26px 0 0", marginTop: 14 }}>
        <img src={ph("ft-leaf.png")} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} />
        <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, transparent, ${GOLD})` }} />
        <div style={{ fontSize: 13, fontWeight: 700, color: "#E5F2E9" }}>معاً .. نحو إنتاج أفضل</div>
        <div style={{ flex: 1, height: 1, background: `linear-gradient(270deg, transparent, ${GOLD})` }} />
        <img src={ph("ft-tractor.png")} alt="" style={{ width: 38, height: 34, objectFit: "contain" }} />
      </div>
    </div>
  );
}

// ========== AI ASSISTANT ==========
// بيلخص بيانات المزرعة كلها في نص مختصر يتبعت للمساعد الذكي كسياق
const buildFarmSummary = (data) => {
  const lines = [];
  SITES.forEach(site => {
    const siteData = data?.sites?.[site.id];
    if (!siteData) return;
    site.barns.forEach(barn => {
      const session = siteData.sessions?.[barn];
      if (!session || !session.active) return;
      const age = calcAge(session.startDate);
      let mort = 0, feed = 0;
      (session.dailyRecords || []).forEach(r => {
        mort += num(r.night?.mortality) + num(r.day?.mortality);
        feed += num(r.night?.feed) + num(r.day?.feed);
      });
      const birds = num(session.birdCount);
      const survivors = Math.max(birds - mort, 0);
      const mortRate = birds ? ((mort / birds) * 100).toFixed(1) : "0";
      const lastWeight = (session.weeklyWeights || []).slice(-1)[0];
      const fcr = lastWeight?.avgWeight ? calcFCR(feed, lastWeight.avgWeight, survivors) : "-";
      lines.push(`${site.name} / ${barn}: عمر ${age} يوم، عدد الطيور ${birds || "-"}، النافق ${mort} (${mortRate}%)، إجمالي العلف ${feed.toFixed(0)} كجم، آخر متوسط وزن ${lastWeight?.avgWeight || "-"} جم، FCR تقريبي ${fcr}`);
    });
    const fs = siteData.feedStore || { received: [], dispatched: [], returned: [] };
    const balance = (fs.received || []).reduce((s, r) => s + num(r.qty), 0) - (fs.dispatched || []).reduce((s, r) => s + num(r.qty), 0) - (fs.returned || []).reduce((s, r) => s + num(r.qty), 0);
    if (fs.received?.length || fs.dispatched?.length) lines.push(`رصيد مخزن العلف في ${site.name}: ${balance.toFixed(0)} كجم`);
  });
  return lines.length ? lines.join("\n") : "مفيش دفعات نشطة دلوقتي في أي موقع.";
};

function AiChatPage({ data, onBack }) {
  const [messages, setMessages] = useState([
    { role: "assistant", content: "أهلاً 👋 أنا المساعد الذكي بتاع مزارع أبوشريف. اسألني عن أي رقم في المزرعة، أو اطلب مني تحليل الأداء." },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    const newMessages = [...messages, { role: "user", content: text }];
    setMessages(newMessages);
    setInput("");
    setSending(true);
    try {
      const r = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: newMessages.slice(0, -1).slice(-8),
          context: buildFarmSummary(data),
        }),
      });
      const j = await r.json();
      setMessages(m => [...m, { role: "assistant", content: j.reply || "معرفتش أجاوب دلوقتي، جرب تاني." }]);
    } catch {
      setMessages(m => [...m, { role: "assistant", content: "⚠️ في مشكلة في الاتصال، جرب تاني." }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 140px)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <button className="btn btn-back btn-sm" onClick={onBack}>← رجوع</button>
        <div className="pg-title" style={{ margin: 0 }}>🤖 المساعد الذكي</div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, padding: "4px 2px" }}>
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-start" : "flex-end",
            maxWidth: "85%",
            background: m.role === "user" ? C.cardAlt : C.accent + "22",
            border: `1px solid ${C.border}`,
            borderRadius: 12,
            padding: "8px 12px",
            fontSize: 13,
            whiteSpace: "pre-wrap",
            lineHeight: 1.6,
          }}>{m.content}</div>
        ))}
        {sending && <div style={{ alignSelf: "flex-end", fontSize: 12, color: C.muted }}>بيكتب...</div>}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <input
          className="inp"
          style={{ flex: 1 }}
          placeholder="اسأل عن أي حاجة في المزرعة..."
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") send(); }}
          disabled={sending}
        />
        <button className="btn btn-p" onClick={send} disabled={sending || !input.trim()}>إرسال</button>
      </div>
    </div>
  );
}

// ========== MAIN APP ==========
export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [data, setData] = useState(makeEmpty);
  const [loading, setLoading] = useState(true);
  const [selectedSite, setSelectedSite] = useState(null);
  const [selectedBarn, setSelectedBarn] = useState(null);
  const [showArchive, setShowArchive] = useState(false);
  const [showStore, setShowStore] = useState(false);
  const [showMedStore, setShowMedStore] = useState(false);
  const [showGasStore, setShowGasStore] = useState(false);
  const [showInjections, setShowInjections] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAiChat, setShowAiChat] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");
  const [notifStatus, setNotifStatus] = useState("default");
  const skipSaveRef = useRef(false);
  const savingRef = useRef(false);
  const [connOk, setConnOk] = useState(null); // null=لسه بيتأكد, true=متصل, false=مقطوع

  // فحص دوري للاتصال بـ Supabase (كل 20 ثانية) + متابعة حالة النت في الجهاز
  useEffect(() => {
    const ping = async () => {
      if (!navigator.onLine) { setConnOk(false); return; }
      try {
        await fetch(`${SUPA_URL}/rest/v1/farm_data?select=id&limit=1`, { headers: SUPA_HDR, cache: "no-store" });
        // أي رد من السيرفر (حتى لو كود خطأ) معناه إن الاتصال بقاعدة البيانات شغال؛ الفشل الحقيقي بيظهر في catch (تعطل الشبكة تمامًا)
        setConnOk(true);
      } catch { setConnOk(false); }
    };
    ping();
    const iv = setInterval(ping, 20000);
    window.addEventListener("online", ping);
    window.addEventListener("offline", () => setConnOk(false));
    return () => { clearInterval(iv); window.removeEventListener("online", ping); };
  }, []);

  useEffect(() => {
    loadSaved().then(d => { if (d) setData(d); setLoading(false); }).catch(() => setLoading(false));
    registerSW();
    setNotifStatus(getNotifStatus());
    try {
      const saved = sessionStorage.getItem("current_user");
      if (saved) {
        const u = JSON.parse(saved);
        setCurrentUser(u);
        fetch(`${SUPA_URL}/rest/v1/users?id=eq.${u.id}&select=*`, { headers: SUPA_HDR })
          .then(r => r.json()).then(rows => { if (rows?.[0]) { setCurrentUser(rows[0]); try { sessionStorage.setItem("current_user", JSON.stringify(rows[0])); } catch {} } }).catch(() => {});
        if (getNotifStatus() === "granted") enablePush(u.id).then(r => setNotifStatus(r.ok ? "granted" : getNotifStatus()));
      }
    } catch {}
  }, []);

  // مزامنة فورية: كل 4 ثواني بنسأل السيرفر لو جهاز تاني عدّل، ولو فيه تعديل بنحدّث الشاشة من غير ما المستخدم يعمل حاجة
  useEffect(() => {
    if (!currentUser || loading) return;
    let busy = false;
    const poll = async () => {
      if (busy || savingRef.current || document.hidden || !navigator.onLine) return;
      busy = true;
      try {
        const remote = await fetchIfRemoteChanged();
        if (remote && !savingRef.current) {
          try { localStorage.setItem("poultry_data", JSON.stringify(remote)); } catch {}
          skipSaveRef.current = true; // التحديث جاي من السيرفر، مفيش داعي نحفظه تاني
          setData(mergeData(remote));
        }
      } finally { busy = false; }
    };
    const iv = setInterval(poll, 4000);
    const onVis = () => { if (!document.hidden) poll(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", poll);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", poll); };
  }, [currentUser, loading]);

  useEffect(() => {
    if (skipSaveRef.current) { skipSaveRef.current = false; return; }
    if (!currentUser || loading) return;
    setSyncStatus("saving");
    savingRef.current = true;
    saveData(data).finally(() => { savingRef.current = false; }).then(() => { setSyncStatus("saved"); setConnOk(true); setTimeout(() => setSyncStatus(""), 3000); }).catch(() => { setSyncStatus("error"); setConnOk(false); });
  }, [data]);

  const handleLogin = async (user) => {
    try {
      const res = await fetch(`${SUPA_URL}/rest/v1/users?id=eq.${user.id}&select=*`, { headers: SUPA_HDR });
      const rows = await res.json();
      const u = rows?.[0] || user;
      setCurrentUser(u);
      try { sessionStorage.setItem("current_user", JSON.stringify(u)); } catch {}
      enablePush(u.id).then(r => setNotifStatus(r.ok ? "granted" : getNotifStatus()));
    } catch { setCurrentUser(user); try { sessionStorage.setItem("current_user", JSON.stringify(user)); } catch {} }
  };

  const handleLogout = () => { setCurrentUser(null); try { sessionStorage.removeItem("current_user"); } catch {} };
  const updateData = (d) => {
    const merged = mergeData(d);
    const change = describeChange(data, merged);
    if (change) {
      const who = currentUser?.username ? `${currentUser.username} — ` : "";
      notifyAll(change.title, `${who}${change.body}`, currentUser?.id);
    }
    setData(merged);
  };

  const allowedSites = currentUser?.role === "admin" || !(currentUser?.allowed_sites?.length) ? SITES : SITES.filter(s => currentUser.allowed_sites.includes(s.id));
  const canEdit = currentUser?.role === "admin" || currentUser?.can_edit;
  const isAdmin = currentUser?.role === "admin";

  const goHome = () => { setSelectedSite(null); setSelectedBarn(null); setShowArchive(false); setShowStore(false); setShowMedStore(false); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); setSidebarOpen(false); };
  const selectSite = (id) => { setSelectedSite(id); setSelectedBarn(null); setShowArchive(false); setShowStore(false); setShowMedStore(false); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); setExpanded(e => ({ ...e, [id]: true })); setSidebarOpen(false); };
  const selectBarn = (siteId, barn) => { setSelectedSite(siteId); setSelectedBarn(barn); setShowArchive(false); setShowStore(false); setShowMedStore(false); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); setExpanded(e => ({ ...e, [siteId]: true })); setSidebarOpen(false); };
  const openStore = (siteId) => { setSelectedSite(siteId); setSelectedBarn(null); setShowArchive(false); setShowStore(true); setShowMedStore(false); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); };
  const openMedStore = (siteId) => { setSelectedSite(siteId); setSelectedBarn(null); setShowArchive(false); setShowStore(false); setShowMedStore(true); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); };
  const openGasStore = (siteId) => { setSelectedSite(siteId); setSelectedBarn(null); setShowArchive(false); setShowStore(false); setShowMedStore(false); setShowGasStore(true); setShowInjections(false); setShowSettings(false); setShowAiChat(false); };
  const openInjections = (siteId) => { setSelectedSite(siteId); setSelectedBarn(null); setShowArchive(false); setShowStore(false); setShowMedStore(false); setShowGasStore(false); setShowInjections(true); setShowSettings(false); setShowAiChat(false); };
  const openArchive = (siteId) => { setSelectedSite(siteId); setSelectedBarn(null); setShowArchive(true); setShowStore(false); setShowMedStore(false); setShowGasStore(false); setShowInjections(false); setShowSettings(false); setShowAiChat(false); };

  const updateSiteInfo = (siteId, info) => {
    const d = JSON.parse(JSON.stringify(data));
    if (!d.sites[siteId]) return;
    d.sites[siteId].breed = info.breed || "";
    d.sites[siteId].receiveWeight = info.receiveWeight || "";
    updateData(d);
  };

  const archiveSite = (siteId) => {
    const d = JSON.parse(JSON.stringify(data));
    const site = SITES.find(s => s.id === siteId);
    d.sites[siteId].archive = d.sites[siteId].archive || [];
    const fs = d.sites[siteId].feedStore || { received: [], dispatched: [], returned: [] };
    const gs = d.sites[siteId].gasStore || { received: [] };
    const ms = d.sites[siteId].medStore || { received: [], returned: [] };
    const inj = d.sites[siteId].injections || [];
    const endD = new Date();
    const endDateStr = endD.toISOString().split("T")[0];

    // بالترتيب: عنبر 1 ثم عنبر 2... إلخ
    site.barns.forEach(barn => {
      const session = d.sites[siteId].sessions[barn];
      if (!session) return;
      const startD = session.startDate ? new Date(session.startDate) : null;
      const inPeriod = (dateStr) => !!dateStr && (!startD || (new Date(dateStr) >= startD && new Date(dateStr) <= endD));
      const feedDispatchedForBarn = (fs.dispatched || []).filter(r => r.barn === barn);
      const feedStoreSnapshot = {
        received: (fs.received || []).filter(r => inPeriod(r.date)),
        dispatched: (fs.dispatched || []).filter(r => inPeriod(r.date)),
        returned: (fs.returned || []).filter(r => inPeriod(r.date)),
      };
      const medStoreSnapshot = {
        received: (ms.received || []).filter(r => inPeriod(r.date)),
        returned: (ms.returned || []).filter(r => inPeriod(r.date)),
      };
      const gasSnapshot = (gs.received || []).filter(r => inPeriod(r.date));
      const injectionsSnapshot = inj.filter(r => inPeriod(r.date));
      const medSnapshot = (session.dailyRecords || []).flatMap(r => (r.medicines || []).map(m => ({ ...m, date: r.date })));

      d.sites[siteId].archive.push({
        ...session,
        endDate: endDateStr,
        archivedAt: new Date().toISOString(),
              breed: d.sites[siteId]?.breed || "",
              receiveWeight: d.sites[siteId]?.receiveWeight || "",
        feedSnapshot: feedDispatchedForBarn,
        feedStoreSnapshot,
        medStoreSnapshot,
        gasSnapshot,
        medSnapshot,
        injectionsSnapshot,
      });
      d.sites[siteId].sessions[barn] = null;
    });
    updateData(d);
  };

  const deleteSite = (siteId) => {
    const d = JSON.parse(JSON.stringify(data));
    SITES.find(s => s.id === siteId)?.barns.forEach(b => { if (d.sites[siteId]) d.sites[siteId].sessions[b] = null; });
    if (d.sites[siteId]) {
      d.sites[siteId].feedStore = { received: [], dispatched: [], returned: [] };
      d.sites[siteId].medStore = { received: [], returned: [] };
      d.sites[siteId].gasStore = { received: [] };
      d.sites[siteId].injections = [];
    }
    setData(d);
  };

  const renderContent = () => {
    try {
      if (showAiChat) return <AiChatPage data={data} onBack={() => setShowAiChat(false)} />;
      if (showSettings) return <SettingsPage currentUser={currentUser} data={data} onUpdate={updateData} onDataRestore={d => setData(mergeData(d))} notifStatus={notifStatus} onEnableNotif={async () => { const r = await enablePush(currentUser.id); setNotifStatus(r.ok ? "granted" : getNotifStatus()); return r; }} onDisableNotif={async () => { await disablePush(); setNotifStatus(getNotifStatus()); }} />;
      if (showArchive && selectedSite) return <ArchivePage data={data} onUpdate={updateData} siteId={selectedSite} onBack={() => { setShowArchive(false); }} currentUser={currentUser} isAdmin={isAdmin} />;
      if (showStore && selectedSite) return <SiteStorePage siteId={selectedSite} data={data} onUpdate={canEdit ? updateData : null} isAdmin={isAdmin} currentUser={currentUser} onBack={() => setShowStore(false)} />;
      if (showMedStore && selectedSite) return <MedStorePage siteId={selectedSite} data={data} onUpdate={canEdit ? updateData : null} isAdmin={isAdmin} currentUser={currentUser} onBack={() => setShowMedStore(false)} />;
      if (showGasStore && selectedSite) return <GasStorePage siteId={selectedSite} data={data} onUpdate={canEdit ? updateData : null} isAdmin={isAdmin} currentUser={currentUser} onBack={() => setShowGasStore(false)} />;
      if (showInjections && selectedSite) return <InjectionsPage siteId={selectedSite} data={data} onUpdate={canEdit ? updateData : null} isAdmin={isAdmin} currentUser={currentUser} onBack={() => setShowInjections(false)} />;
      if (selectedSite && selectedBarn) return <BarnPage siteId={selectedSite} barnName={selectedBarn} data={data} onUpdate={updateData} canEdit={canEdit} isAdmin={isAdmin} currentUser={currentUser} onBack={() => setSelectedBarn(null)} />;
      if (selectedSite && !selectedBarn) return <SitePage siteId={selectedSite} data={data} onSelectBarn={selectBarn} onDeleteSite={isAdmin ? deleteSite : null} onArchiveSite={isAdmin ? archiveSite : null} onUpdateSiteInfo={isAdmin ? updateSiteInfo : null} onBack={goHome} onOpenStore={openStore} onOpenMedStore={openMedStore} onOpenGasStore={openGasStore} onOpenInjections={openInjections} onOpenArchive={openArchive} currentUser={currentUser} />;
      return <HomePage data={data} onSelectSite={selectSite} onSelectBarn={selectBarn} allowedSites={allowedSites} onOpenSettings={() => { setShowSettings(true); setShowAiChat(false); setShowArchive(false); setSelectedBarn(null); setShowStore(false); }} currentUser={currentUser} />;
    } catch (e) {
      return <div className="empty"><div className="ico">⚠️</div><p>حدث خطأ</p><button className="btn btn-p" style={{ marginTop: 12 }} onClick={goHome}>🏠 الرئيسية</button></div>;
    }
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 14 }}>
      <style>{css}</style>
      <img src="/logo-round.png" alt="logo" style={{ width: 150, height: 150, objectFit: "contain" }} onError={e => { e.target.style.display='none'; }} />
      <div style={{ fontSize: 23, fontWeight: 800, color: C.accent, letterSpacing: 2 }}>مزارع أبوشريف</div>
      <div style={{ fontSize: 12, color: C.muted }}>جاري التحميل...</div>
    </div>
  );

  if (!currentUser) return <Login onLogin={handleLogin} />;

  const isHome = true;
  const isPadded = showAiChat || showSettings || showArchive;
  return (
    <div className={`app ${isHome ? "home-dark" : ""} ${isPadded ? "padded" : ""}`}>
      <style>{css}</style>
      {sidebarOpen && <div onClick={() => setSidebarOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 200 }} />}

      <div className="topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button className="menu-btn" onClick={() => setSidebarOpen(o => !o)}>☰</button>
          <div className="logo">
            <img src="/logo-round.png" alt="logo" style={{ width: 42, height: 42, objectFit: "contain", borderRadius: "50%" }} onError={e => { e.target.style.display='none'; }} />
            <div><div>مزارع أبوشريف</div><div className="logo-sub">MAZARIE ABO SHERIF</div></div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {syncStatus === "saving" && <span style={{ fontSize: 10, color: C.accent, background: `rgba(${hexToRgb(C.accent)},.1)`, padding: "3px 8px", borderRadius: 12, fontWeight: 700 }}>⏳ جاري الحفظ</span>}
          {syncStatus === "saved" && <span style={{ fontSize: 10, color: C.green, background: `rgba(${hexToRgb(C.green)},.1)`, padding: "3px 8px", borderRadius: 12, fontWeight: 700 }}>✅ محفوظ</span>}
          {syncStatus === "error" && <span style={{ fontSize: 10, color: C.red, background: `rgba(${hexToRgb(C.red)},.1)`, padding: "3px 8px", borderRadius: 12, fontWeight: 700 }}>❌ خطأ في الحفظ</span>}
          <span
            title={connOk === false ? "مفصول عن قاعدة البيانات" : connOk ? "متصل بقاعدة البيانات" : "جاري التحقق من الاتصال..."}
            style={{
              width: 10, height: 10, borderRadius: "50%", flexShrink: 0,
              background: connOk === false ? C.red : connOk ? C.green : C.muted,
              boxShadow: connOk === false ? `0 0 6px ${C.red}` : connOk ? `0 0 6px ${C.green}` : "none",
              transition: "background .3s",
            }}
          />
          <button className="btn btn-n btn-sm" onClick={goHome}>🏠</button>
        </div>
      </div>

      <div className="main">
        <div className={`sidebar ${sidebarOpen ? "open" : ""}`}>
          <div className="sec-lbl">المواقع والعنابر</div>
          {allowedSites.map(site => (
            <div key={site.id}>
              <button className={`site-btn ${selectedSite === site.id && !selectedBarn && !showStore ? "active" : ""}`} onClick={() => selectSite(site.id)}>
                <span>🏭</span><span style={{ flex: 1 }}>{site.name}</span>
                <span
                  onClick={e => { e.stopPropagation(); setExpanded(ex => ({ ...ex, [site.id]: !ex[site.id] })); }}
                  style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, padding: "2px 6px", borderRadius: 10, background: `rgba(${hexToRgb(C.accent)},.12)` }}
                >
                  {!expanded[site.id] && <span>{site.barns.length} عنابر</span>}
                  <span>{expanded[site.id] ? "▲" : "▼"}</span>
                </span>
              </button>
              {expanded[site.id] && (
                <>
                  {site.barns.map(barn => (
                    <button key={barn} className={`barn-btn ${selectedSite === site.id && selectedBarn === barn ? "active" : ""}`} onClick={() => selectBarn(site.id, barn)}>
                      <span className={`dot ${data?.sites?.[site.id]?.sessions?.[barn] ? "on" : ""}`} />{barn}
                    </button>
                  ))}
                </>
              )}
            </div>
          ))}
          <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 6 }}>
            <div className="sec-lbl">👤 {currentUser?.username} — {currentUser?.role === "admin" ? "مدير" : currentUser?.can_edit ? "محرر" : "مشاهد"}</div>
            <button className={`barn-btn ${showAiChat ? "active" : ""}`} onClick={() => { setShowAiChat(true); setShowSettings(false); setShowArchive(false); setSelectedBarn(null); setShowStore(false); setSidebarOpen(false); }}>
              <span className="dot" style={{ background: C.accent }} />🤖 المساعد الذكي
            </button>
            <button className={`barn-btn ${showSettings ? "active" : ""}`} onClick={() => { setShowSettings(true); setShowAiChat(false); setShowArchive(false); setSelectedBarn(null); setShowStore(false); setSidebarOpen(false); }}>
              <span className="dot" style={{ background: C.purple }} />⚙️ الإعدادات
            </button>
            <button className="barn-btn" onClick={handleLogout}>
              <span className="dot" style={{ background: C.red }} />🔒 تسجيل الخروج
            </button>
          </div>
        </div>
        <div className="content">{renderContent()}</div>
      </div>
    </div>
  );
}
