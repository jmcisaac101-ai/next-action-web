// What the browser offers in place of Android's device features: speech, voice picker, files, sharing, calendar files.
// Includes Voice.kt v1.6.0 improvements: natural voice picking, speed, pitch, speakable text cleaning, and adjustable Ask pause.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!Recognition;
export const canSpeak = "speechSynthesis" in window;

const VOICE_KEY = "nextaction.voice.v1";

function readVoicePrefs() {
  try { return JSON.parse(localStorage.getItem(VOICE_KEY) || "{}"); } catch { return {}; }
}
function writeVoicePrefs(p) {
  try { localStorage.setItem(VOICE_KEY, JSON.stringify(p)); } catch {}
}

export const VoicePrefs = {
  voice: () => readVoicePrefs().voice ?? null,
  rate: () => Number(readVoicePrefs().rate ?? 1.0) || 1.0,
  pitch: () => Number(readVoicePrefs().pitch ?? 1.0) || 1.0,
  pause: () => Number(readVoicePrefs().pause ?? 4.5) || 4.5,
  setVoice: (v) => writeVoicePrefs({ ...readVoicePrefs(), voice: v }),
  setRate: (v) => writeVoicePrefs({ ...readVoicePrefs(), rate: Number(v) }),
  setPitch: (v) => writeVoicePrefs({ ...readVoicePrefs(), pitch: Number(v) }),
  setPause: (v) => writeVoicePrefs({ ...readVoicePrefs(), pause: Number(v) }),
  reset: () => { const p = readVoicePrefs(); writeVoicePrefs({ pause: p.pause ?? 4.5 }); },
};

const COUNTRY_NAMES = {
  US: "American", GB: "British", AU: "Australian", IN: "Indian", CA: "Canadian",
  IE: "Irish", NZ: "New Zealand", ZA: "South African", NG: "Nigerian",
};

function voiceCountry(lang) {
  const parts = String(lang || "").split(/[-_]/);
  const code = (parts[1] || "").toUpperCase();
  return COUNTRY_NAMES[code] || code || "Voice";
}

export function usableVoices() {
  if (!canSpeak) return [];
  const all = speechSynthesis.getVoices() || [];
  const myLang = (navigator.language || "en-US").split(/[-_]/)[0].toLowerCase();
  const myCountry = ((navigator.language || "en-US").split(/[-_]/)[1] || "US").toUpperCase();
  const matching = all.filter((v) => String(v.lang || "").toLowerCase().startsWith(myLang));
  const pool = matching.length ? matching : all;
  const sorted = [...pool].sort((a, b) => {
    const aCountry = (String(a.lang).split(/[-_]/)[1] || "").toUpperCase() === myCountry ? 1 : 0;
    const bCountry = (String(b.lang).split(/[-_]/)[1] || "").toUpperCase() === myCountry ? 1 : 0;
    if (aCountry !== bCountry) return bCountry - aCountry;
    const aScore = (/natural|neural|google|siri|premium|enhanced/i.test(a.name) ? 2 : 0) + (a.localService ? 1 : 0);
    const bScore = (/natural|neural|google|siri|premium|enhanced/i.test(b.name) ? 2 : 0) + (b.localService ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;
    return a.name.localeCompare(b.name);
  });
  const counts = {};
  return sorted.map((v) => {
    const group = voiceCountry(v.lang);
    counts[group] = (counts[group] || 0) + 1;
    const isMine = (String(v.lang).split(/[-_]/)[1] || "").toUpperCase() === myCountry;
    return {
      voice: v,
      id: v.voiceURI || v.name,
      label: `${group} ${counts[group]}` + (v.localService ? "" : " (online)"),
      isMine,
    };
  });
}

export function chooseVoice() {
  const list = usableVoices();
  const want = VoicePrefs.voice();
  if (want) {
    const hit = list.find((v) => v.id === want || v.voice.name === want);
    if (hit) return hit.voice;
  }
  return list[0]?.voice ?? null;
}

/** Turns an AI reply into natural spoken text: no markdown, emojis or URLs, with clean sentence breaks. */
export function speakable(text) {
  return String(text ?? "").split("\n").map((raw) => {
    let l = raw.trim();
    l = l.replace(/^#{1,6}\s*/, "");
    l = l.replace(/^([-*•]|\d+[.)])\s+/, "");
    l = l.replace(/\[([^\]]+)]\([^)]+\)/g, "$1");
    l = l.replace(/https?:\/\/\S+/g, "a link");
    l = l.replace(/[*_`~]+/g, "");
    l = l.replace(/(^|\s)@(\w)/g, "$1$2");
    l = l.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "");
    l = l.replace(/ & /g, " and ").replace(/ -> /g, " to ").replace(/ → /g, " to ");
    l = l.trim();
    if (l && /[\p{L}\p{N}]$/u.test(l)) l += ".";
    return l;
  }).join(" ").replace(/\s+/g, " ").trim();
}

let voiceListeners = [];
export function onVoicesChanged(fn) {
  voiceListeners.push(fn);
}
if (canSpeak && "onvoiceschanged" in speechSynthesis) {
  speechSynthesis.addEventListener("voiceschanged", () => voiceListeners.forEach((fn) => fn()));
}

/**
 * Keeps listening through pauses, like the Android app's Dictation: when the browser ends a session, it starts another
 * until stop() is called.
 */
export class Dictation {
  constructor({ onPhrase, onPartial, onStopped, onSpeech }) {
    this.onPhrase = onPhrase; this.onPartial = onPartial; this.onStopped = onStopped; this.onSpeech = onSpeech;
    this.active = false; this.rec = null; this.failures = 0;
  }
  start() {
    if (!Recognition) {
      this.onStopped?.("Voice input isn't available in this browser. Tap the microphone on your keyboard to dictate instead.");
      return;
    }
    this.active = true; this.failures = 0; this.begin();
  }
  begin() {
    const rec = new Recognition();
    this.rec = rec;
    rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || "en-US";
    rec.onspeechstart = () => this.onSpeech?.();
    rec.onresult = (e) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const t = r[0].transcript.trim(); if (t) this.onPhrase?.(t); }
        else partial += r[0].transcript;
      }
      this.failures = 0;
      this.onSpeech?.();
      this.onPartial?.(partial.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.active = false;
        this.onStopped?.("The microphone isn't allowed. Check your browser's microphone permission, or tap the microphone on your keyboard to dictate.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") this.failures++;
    };
    rec.onend = () => {
      this.onPartial?.("");
      if (this.active && this.failures < 3) { try { this.begin(); return; } catch {} }
      if (this.active) { this.active = false; this.onStopped?.(this.failures >= 3 ? "Listening stopped. Tap Speak to go on, or type." : null); }
    };
    try { rec.start(); } catch { this.active = false; this.onStopped?.("Couldn't start listening. Tap the microphone on your keyboard instead."); }
  }
  stop() {
    const was = this.active;
    this.active = false;
    try { this.rec?.stop(); } catch {}
    if (was) this.onStopped?.(null);
  }
}

export const speaker = {
  say(text, onDone) {
    const clean = speakable(text);
    if (!canSpeak || !clean) { onDone?.(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    const v = chooseVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = navigator.language || "en-US";
    u.rate = VoicePrefs.rate();
    u.pitch = VoicePrefs.pitch();
    u.onend = () => onDone?.();
    u.onerror = () => onDone?.();
    speechSynthesis.speak(u);
  },
  stop() { if (canSpeak) speechSynthesis.cancel(); },
};

// ---------- files ----------

export const MAX_FILE_BYTES = 24 * 1024 * 1024;

const toBase64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}

export async function readAttachment(file) {
  const name = file.name || "file";
  const mime = file.type || "";
  if (mime.startsWith("image/") || /\.(heic|heif|jpe?g|png|gif|webp)$/i.test(name)) {
    return { name, mime: "image/jpeg", base64: await shrinkImage(file) };
  }
  if (mime === "application/pdf" || /\.pdf$/i.test(name)) return { name, mime: "application/pdf", base64: toBase64(await file.arrayBuffer()) };
  if (mime.startsWith("text/") || /\.(txt|md|csv|json|html?|rtf|eml)$/i.test(name)) return { name, mime: "text/plain", text: await file.text() };
  if (/\.docx$/i.test(name)) return { name, mime: "text/plain", text: await docxText(file) };
  throw new Error(`"${name}" isn't a kind of file the AI can read. Try a PDF, a photo, a text file or a Word file.`);
}

async function docxText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer);
  for (let i = 0; i + 30 < buf.length; i++) {
    if (view.getUint32(i, true) !== 0x04034b50) continue;
    const method = view.getUint16(i + 8, true), size = view.getUint32(i + 18, true);
    const nameLen = view.getUint16(i + 26, true), extraLen = view.getUint16(i + 28, true);
    const fname = new TextDecoder().decode(buf.subarray(i + 30, i + 30 + nameLen));
    const start = i + 30 + nameLen + extraLen;
    if (fname !== "word/document.xml") { i = start + size - 1; continue; }
    let xmlBytes = buf.subarray(start, start + size);
    if (method === 8) {
      const ds = new Blob([xmlBytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      xmlBytes = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    const xml = new TextDecoder().decode(xmlBytes);
    return xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
  }
  throw new Error("That Word file couldn't be read. Save it as a PDF and try again.");
}

// ---------- sharing and saving ----------

export async function saveFile(name, text, type = "application/json") {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e.name === "AbortError") return false; }
  }
  downloadBlob(file, name);
  return true;
}

export async function saveOrShareBlob(blob, name, title, preferShare = false) {
  const file = new File([blob], name, { type: blob.type || "image/png" });
  if (preferShare && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; }
  }
  downloadBlob(blob, name);
  return "downloaded";
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export async function shareText(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError") return; } }
  await copyText(text);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function addToCalendar(title, notes, date) {
  const d = (date || "").replace(/-/g, "");
  const [y, m, dd] = (date || "").split("-").map(Number);
  const next = new Date(y, m - 1, dd + 1);
  const end = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, "0")}${String(next.getDate()).padStart(2, "0")}`;
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Next Action//EN", "BEGIN:VEVENT",
    `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@nextaction`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${esc(title)}`, notes ? `DESCRIPTION:${esc(notes)}` : null,
    "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  const a = document.createElement("a");
  a.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics);
  a.download = "event.ics";
  document.body.appendChild(a); a.click(); a.remove();
}

export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
