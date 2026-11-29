import { useEffect, useState } from "react";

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

let _isSpeaking = false;
let _activeUtterance = null;
const _speechListeners = new Set();

function _setSpeaking(val) {
  if (_isSpeaking === val) return;
  _isSpeaking = val;
  _speechListeners.forEach((cb) => cb(val));
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  _activeUtterance = null;
  _setSpeaking(false);
}

export function speakText(text, overrideLang) {
  const cleaned = stripMarkdown(text);
  if (!cleaned || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.lang = overrideLang || inferSpeechLang(cleaned);
  utterance.onend = () => {
    if (_activeUtterance === utterance) {
      _activeUtterance = null;
      _setSpeaking(false);
    }
  };
  utterance.onerror = () => {
    if (_activeUtterance === utterance) {
      _activeUtterance = null;
      _setSpeaking(false);
    }
  };
  _activeUtterance = utterance;
  _setSpeaking(true);
  window.speechSynthesis.speak(utterance);
}

export function useIsSpeaking() {
  const [speaking, setSpeaking] = useState(_isSpeaking);
  useEffect(() => {
    _speechListeners.add(setSpeaking);
    setSpeaking(_isSpeaking);
    return () => {
      _speechListeners.delete(setSpeaking);
    };
  }, []);

  useEffect(() => {
    if (!speaking || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const timer = setInterval(() => {
      if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
        _activeUtterance = null;
        _setSpeaking(false);
      }
    }, 400);
    return () => clearInterval(timer);
  }, [speaking]);

  return speaking;
}

export const CRAFT_CATEGORIES = [
  "Fashion",
  "Home & Decor",
  "Art & Collectibles",
  "Jewelry & Accessories",
];

export const SORT_OPTIONS = [
  { value: "relevance", key: "sortRelevance", fallback: "Relevance" },
  { value: "price_asc", key: "sortPriceLowHigh", fallback: "Price: Low to High" },
  { value: "price_desc", key: "sortPriceHighLow", fallback: "Price: High to Low" },
];

export function extractCategories(items = []) {
  const seen = new Map();
  for (const item of items) {
    const raw = (item?.ondc_category || "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, { value: raw, count: 1 });
    } else {
      seen.get(key).count += 1;
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.value.localeCompare(b.value));
}

export function filterAndSortProducts(items = [], category = "ALL", sortBy = "relevance") {
  const normalizedCategory = (category || "ALL").trim().toLowerCase();
  const filtered =
    normalizedCategory === "all"
      ? [...items]
      : items.filter((p) => (p?.ondc_category || "").trim().toLowerCase() === normalizedCategory);

  if (sortBy === "price_asc") {
    filtered.sort((a, b) => Number(a?.retail_price_inr || 0) - Number(b?.retail_price_inr || 0));
  } else if (sortBy === "price_desc") {
    filtered.sort((a, b) => Number(b?.retail_price_inr || 0) - Number(a?.retail_price_inr || 0));
  }
  return filtered;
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
