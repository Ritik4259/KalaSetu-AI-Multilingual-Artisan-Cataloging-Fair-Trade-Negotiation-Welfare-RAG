export const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000/api";

export const TTS_LANGUAGES = [
  { code: "hi-IN", name: "Hindi", label: "Hindi (hi-IN)" },
  { code: "pa-IN", name: "Punjabi", label: "Punjabi (pa-IN)" },
  { code: "bn-IN", name: "Bengali", label: "Bengali (bn-IN)" },
  { code: "ta-IN", name: "Tamil", label: "Tamil (ta-IN)" },
  { code: "mr-IN", name: "Marathi", label: "Marathi (mr-IN)" },
  { code: "gu-IN", name: "Gujarati", label: "Gujarati (gu-IN)" },
  { code: "te-IN", name: "Telugu", label: "Telugu (te-IN)" },
  { code: "kn-IN", name: "Kannada", label: "Kannada (kn-IN)" },
  { code: "ml-IN", name: "Malayalam", label: "Malayalam (ml-IN)" },
  { code: "en-IN", name: "English", label: "English (en-IN)" },
];

export const TRANSLATE_TARGETS = [
  { value: "Hindi", label: "Hindi (हिन्दी)", speech: "hi-IN" },
  { value: "Hinglish", label: "Hinglish (Roman Hindi)", speech: "hi-IN" },
  { value: "Punjabi", label: "Punjabi (ਪੰਜਾਬੀ)", speech: "pa-IN" },
  { value: "Bengali", label: "Bengali (বাংলা)", speech: "bn-IN" },
  { value: "Tamil", label: "Tamil (தமிழ்)", speech: "ta-IN" },
  { value: "Marathi", label: "Marathi (मराठी)", speech: "mr-IN" },
  { value: "Gujarati", label: "Gujarati (ગુજરાતી)", speech: "gu-IN" },
  { value: "Telugu", label: "Telugu (తెలుగు)", speech: "te-IN" },
  { value: "Kannada", label: "Kannada (ಕನ್ನಡ)", speech: "kn-IN" },
  { value: "Malayalam", label: "Malayalam (മലയാളം)", speech: "ml-IN" },
  { value: "English", label: "English", speech: "en-IN" },
];

export function inferSpeechLang(text = "") {
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa-IN";
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml-IN";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
  return "en-IN";
}

export function stripMarkdown(text = "") {
  return String(text)
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*/g, "")
    .trim();
}

export async function parseErrorMessage(res) {
  const raw = await res.text();
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.detail === "string") return parsed.detail;
    if (Array.isArray(parsed.detail)) {
      return parsed.detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
    }
  } catch {
    // Plain text fallback
  }
  return raw || `Request failed (${res.status})`;
}

export async function apiRequest(path, options = {}, token = null) {
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const msg = await parseErrorMessage(res);
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res.json();
}
