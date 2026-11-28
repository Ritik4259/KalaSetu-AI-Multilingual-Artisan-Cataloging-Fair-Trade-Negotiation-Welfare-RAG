import React, { useState } from "react";
import { apiRequest } from "../api";
import { INTERFACE_LANGUAGES } from "../i18n";

export default function AuthScreen({ onAuthSuccess, t, uiLangCode, onChangeUiLang }) {
  const [mode, setMode] = useState("login"); // login | register
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("seller");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedUser = username.trim();
    if (trimmedUser.length < 2) {
      setError("Username must be at least 2 characters.");
      return;
    }
    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const body =
        mode === "login"
          ? { username: trimmedUser, password }
          : { username: trimmedUser, password, role };

      const data = await apiRequest(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      onAuthSuccess(data.access_token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col justify-center px-4 py-8">
      <div className="w-full max-w-5xl mx-auto flex justify-end mb-4">
        <select
          aria-label="Interface Language"
          value={uiLangCode}
          onChange={(e) => onChangeUiLang(e.target.value)}
          className="bg-white border border-stone-300 text-stone-800 text-xs px-3 py-1.5 rounded-lg shadow-sm"
        >
          {INTERFACE_LANGUAGES.slice(0, 5).map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>
      </div>

      <div className="w-full max-w-5xl mx-auto grid md:grid-cols-12 gap-8 items-center">
        {/* Left Brand & Value Proposition */}
        <div className="md:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold">
            <span>{t.authHeroBadge}</span>
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-4xl md:text-5xl font-bold text-stone-900 leading-tight">
              KalaSetu <span className="text-amber-800">कलासेतु</span>
            </h1>
            <p className="text-stone-600 text-base md:text-lg max-w-xl leading-relaxed">{t.authHeroDesc}</p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-1">{t.authForSellersTitle}</p>
              <p className="text-sm text-stone-700 leading-snug">{t.authForSellersDesc}</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-1">{t.authForBuyersTitle}</p>
              <p className="text-sm text-stone-700 leading-snug">{t.authForBuyersDesc}</p>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="md:col-span-5 bg-white rounded-3xl border border-stone-200 shadow-xl p-6 md:p-8 space-y-5">
          <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl text-sm font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`py-2 rounded-lg transition ${
                mode === "login" ? "bg-white text-amber-900 shadow-sm" : "text-stone-500 hover:text-stone-800"
              }`}
            >
              {t.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`py-2 rounded-lg transition ${
                mode === "register" ? "bg-white text-amber-900 shadow-sm" : "text-stone-500 hover:text-stone-800"
              }`}
            >
              {t.createAccount}
            </button>
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold text-stone-900">
              {mode === "login" ? t.welcomeBack : t.createYourAccount}
            </h2>
            <p className="text-xs text-stone-500 mt-1">{mode === "login" ? t.loginSub : t.registerSub}</p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.username}</label>
              <input
                type="text"
                required
                placeholder="e.g., rani_phulkari"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.password}</label>
              <input
                type="password"
                required
                placeholder="Minimum 4 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            {mode === "register" && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.registerAs}</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole("seller")}
                    className={`p-3 rounded-xl border text-left transition ${
                      role === "seller"
                        ? "border-amber-700 bg-amber-50 ring-2 ring-amber-600/20"
                        : "border-stone-200 hover:border-stone-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-stone-900">{t.roleSellerOption}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5">{t.roleSellerHint}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole("buyer")}
                    className={`p-3 rounded-xl border text-left transition ${
                      role === "buyer"
                        ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600/20"
                        : "border-stone-200 hover:border-stone-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-stone-900">{t.roleBuyerOption}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5">{t.roleBuyerHint}</p>
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white font-bold py-3 rounded-xl text-sm shadow-sm transition"
            >
              {loading
                ? "..."
                : mode === "login"
                ? t.signInBtn
                : role === "seller"
                ? t.createSellerBtn
                : t.createBuyerBtn}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
