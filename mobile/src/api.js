import { useEffect, useState } from "react";
import { File as ExpoFile } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Speech from "expo-speech";

export const API_BASE =
  process.env.EXPO_PUBLIC_API_BASE || "https://kalasetu-ai-backend.onrender.com/api";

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
  { value: "Hinglish", label: "Hinglish", speech: "hi-IN" },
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
let _speechToken = 0;
let _speechStarted = false;
const _speechListeners = new Set();

function _setSpeaking(val) {
  if (_isSpeaking === val) return;
  _isSpeaking = val;
  _speechListeners.forEach((cb) => cb(val));
}

export function stopSpeaking() {
  _speechToken += 1;
  _speechStarted = false;
  _setSpeaking(false);
  Speech.stop().catch(() => {});
}

export async function speakText(text, overrideLang) {
  const cleaned = stripMarkdown(text);
  if (!cleaned) return;
  const token = ++_speechToken;
  _speechStarted = false;
  await Speech.stop().catch(() => {});
  if (token !== _speechToken) return;
  _setSpeaking(true);
  Speech.speak(cleaned, {
    language: overrideLang || inferSpeechLang(cleaned),
    onStart: () => {
      if (token === _speechToken) _speechStarted = true;
    },
    onDone: () => {
      if (token === _speechToken) {
        _speechStarted = false;
        _setSpeaking(false);
      }
    },
    onStopped: () => {
      if (token === _speechToken) {
        _speechStarted = false;
        _setSpeaking(false);
      }
    },
    onError: () => {
      if (token === _speechToken) {
        _speechStarted = false;
        _setSpeaking(false);
      }
    },
  });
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
    if (!speaking) return;
    const timer = setInterval(async () => {
      if (!_speechStarted) return;
      try {
        const active = await Speech.isSpeakingAsync();
        if (!active && _speechStarted) {
          _speechStarted = false;
          _setSpeaking(false);
        }
      } catch {
        // Ignore transient status lookup errors
      }
    }, 650);
    return () => clearInterval(timer);
  }, [speaking]);

  return speaking;
}

export async function normalizePickedImage(asset) {
  if (!asset?.uri) return null;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (asset.width && asset.width > 1280) {
      ctx.resize({ width: 1280 });
    }
    const rendered = await ctx.renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
    ctx.release?.();
    rendered.release?.();
    return {
      ...asset,
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      mimeType: "image/jpeg",
      fileName: "craft.jpg",
    };
  } catch {
    return asset;
  }
}

export function uriToFormFile(uri, name, type) {
  return {
    name,
    type,
    bytes: async () => {
      if (typeof uri === "string" && uri.startsWith("blob:")) {
        const res = await fetch(uri);
        return new Uint8Array(await res.arrayBuffer());
      }
      const file = new ExpoFile(uri);
      return file.bytes();
    },
  };
}

export function imageAssetToFormFile(asset, fallbackName = "craft.jpg") {
  const mime = asset?.mimeType && asset.mimeType.startsWith("image/") ? asset.mimeType : "image/jpeg";
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const name = asset?.fileName || fallbackName.replace(/\.[^.]+$/, `.${ext}`);
  return uriToFormFile(asset.uri, name, mime);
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
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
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
