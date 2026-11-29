import React, { useEffect, useState } from "react";
import { apiRequest, inferSpeechLang, speakText as speakGlobal, stopSpeaking, useIsSpeaking } from "./api";
import AuthScreen from "./components/AuthScreen";
import BuyerMarketplace from "./components/BuyerMarketplace";
import SellerStudio from "./components/SellerStudio";
import { EN_UI, INTERFACE_LANGUAGES, STATIC_TRANSLATIONS } from "./i18n";

const TOKEN_STORAGE_KEY = "kalasetu_access_token";
const UI_LANG_STORAGE_KEY = "kalasetu_ui_lang";

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY) || "");
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));
  const [uiLangCode, setUiLangCode] = useState(() => localStorage.getItem(UI_LANG_STORAGE_KEY) || "en");
  const [dynamicUiCache, setDynamicUiCache] = useState({});
  const [translatingUi, setTranslatingUi] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [successBanner, setSuccessBanner] = useState("");
  const isSpeaking = useIsSpeaking();

  useEffect(() => {
    if (!token) {
      setUser(null);
      setCheckingAuth(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const profile = await apiRequest("/auth/me", {}, token);
        if (!cancelled) {
          setUser(profile);
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken("");
          setUser(null);
        }
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    localStorage.setItem(UI_LANG_STORAGE_KEY, uiLangCode);
    if (STATIC_TRANSLATIONS[uiLangCode] || dynamicUiCache[uiLangCode] || !token) {
      return;
    }

    const langObj = INTERFACE_LANGUAGES.find((l) => l.code === uiLangCode);
    if (!langObj) return;

    let cancelled = false;
    setTranslatingUi(true);
    (async () => {
      try {
        const res = await apiRequest(
          "/translate/fields",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fields: EN_UI, target_language: langObj.name }),
          },
          token
        );
        if (!cancelled && res.translated_fields) {
          setDynamicUiCache((prev) => ({
            ...prev,
            [uiLangCode]: { ...EN_UI, ...res.translated_fields },
          }));
        }
      } catch (err) {
        if (!cancelled) setErrorBanner("Interface translation note: " + err.message);
      } finally {
        if (!cancelled) setTranslatingUi(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [uiLangCode, token, dynamicUiCache]);

  const activeLangMeta = INTERFACE_LANGUAGES.find((l) => l.code === uiLangCode) || INTERFACE_LANGUAGES[0];
  const t = STATIC_TRANSLATIONS[uiLangCode] || dynamicUiCache[uiLangCode] || EN_UI;

  const handleAuthSuccess = (accessToken, userProfile) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
    setToken(accessToken);
    setUser(userProfile);
    setErrorBanner("");
    setSuccessBanner("");
  };

  const handleLogout = () => {
    stopSpeaking();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken("");
    setUser(null);
    setErrorBanner("");
    setSuccessBanner("");
  };

  const speakText = (text, overrideLang) => {
    speakGlobal(text, overrideLang || activeLangMeta.speech || inferSpeechLang(text));
  };

  const languageDropdown = (
    <select
      aria-label="Interface Language"
      value={uiLangCode}
      onChange={(e) => setUiLangCode(e.target.value)}
      className="bg-stone-800 text-stone-100 text-xs px-2.5 py-1.5 rounded-lg border border-stone-700"
    >
      {INTERFACE_LANGUAGES.map((lang) => (
        <option key={lang.code} value={lang.code}>
          {lang.label}
        </option>
      ))}
    </select>
  );

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center text-sm text-stone-500">
        {t.restoringSession}
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthSuccess={handleAuthSuccess}
        t={t}
        uiLangCode={uiLangCode}
        onChangeUiLang={setUiLangCode}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900 flex flex-col">
      {/* Top Workspace Header */}
      <header className="bg-stone-900 text-white border-b border-stone-800 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="font-display text-xl font-bold tracking-wide">
                KalaSetu <span className="text-amber-400">कलासेतु</span>
              </h1>
              <p className="text-[11px] text-stone-400">
                {user.role === "seller" ? t.brandSubtitleSeller : t.brandSubtitleBuyer}
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                user.role === "seller" ? "bg-amber-700 text-amber-100" : "bg-emerald-700 text-emerald-100"
              }`}
            >
              {user.role === "seller" ? t.roleSellerBadge : t.roleBuyerBadge}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {translatingUi && <span className="text-[11px] text-amber-300">{t.translatingInterface}</span>}
            {isSpeaking && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-sm animate-pulse transition"
              >
                ⏹ Stop Audio
              </button>
            )}
            {languageDropdown}
            <button
              onClick={handleLogout}
              className="bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold px-3 py-1.5 rounded-lg border border-stone-700 transition"
            >
              {t.signOut}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl w-full mx-auto px-4 py-6 flex-1 space-y-4">
        {errorBanner && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-xs font-medium flex justify-between items-start gap-2">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner("")} className="font-bold text-red-600">
              ✕
            </button>
          </div>
        )}

        {successBanner && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-xl text-xs font-medium flex justify-between items-start gap-2">
            <span>{successBanner}</span>
            <button onClick={() => setSuccessBanner("")} className="font-bold text-emerald-700">
              ✕
            </button>
          </div>
        )}

        {user.role === "seller" ? (
          <SellerStudio
            token={token}
            user={user}
            t={t}
            defaultTargetLanguage={activeLangMeta.name}
            speakText={speakText}
            notifyError={(msg) => {
              setSuccessBanner("");
              setErrorBanner(msg);
            }}
            notifySuccess={(msg) => {
              setErrorBanner("");
              setSuccessBanner(msg);
            }}
          />
        ) : (
          <BuyerMarketplace
            token={token}
            user={user}
            t={t}
            defaultTargetLanguage={activeLangMeta.name}
            speakText={speakText}
            notifyError={(msg) => {
              setSuccessBanner("");
              setErrorBanner(msg);
            }}
            notifySuccess={(msg) => {
              setErrorBanner("");
              setSuccessBanner(msg);
            }}
          />
        )}
      </main>
    </div>
  );
}
