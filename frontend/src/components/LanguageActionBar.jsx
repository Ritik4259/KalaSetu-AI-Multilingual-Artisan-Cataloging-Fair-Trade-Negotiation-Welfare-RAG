import React, { useState } from "react";
import { stopSpeaking, TRANSLATE_TARGETS, useIsSpeaking } from "../api";

export default function LanguageActionBar({
  targetLanguage,
  onChangeTargetLanguage,
  onTranslate,
  onListen,
  translating = false,
  listening = false,
  hasTranslation = false,
  onResetOriginal,
  compact = false,
}) {
  const isSpeaking = useIsSpeaking();
  const isPreset = TRANSLATE_TARGETS.some((t) => t.value === targetLanguage);
  const [customMode, setCustomMode] = useState(!isPreset && Boolean(targetLanguage));
  const [customText, setCustomText] = useState(!isPreset ? targetLanguage : "");

  const effectiveLanguage = customMode ? customText.trim() || "Hindi" : targetLanguage;

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? "text-[11px]" : "text-xs"}`}>
      <select
        aria-label="Select Language"
        value={customMode ? "__custom__" : targetLanguage}
        onChange={(e) => {
          if (e.target.value === "__custom__") {
            setCustomMode(true);
            if (!customText) setCustomText("Spanish");
            onChangeTargetLanguage(customText || "Spanish");
          } else {
            setCustomMode(false);
            onChangeTargetLanguage(e.target.value);
          }
        }}
        className="border border-stone-300 bg-white rounded-lg px-2 py-1 font-medium text-stone-800"
      >
        {TRANSLATE_TARGETS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        <option value="__custom__">Other language...</option>
      </select>

      {customMode && (
        <input
          type="text"
          placeholder="Type any language..."
          value={customText}
          onChange={(e) => {
            setCustomText(e.target.value);
            onChangeTargetLanguage(e.target.value);
          }}
          className="border border-stone-300 bg-white rounded-lg px-2 py-1 w-28 text-stone-800"
        />
      )}

      {onTranslate && (
        <button
          type="button"
          onClick={() => onTranslate(effectiveLanguage)}
          disabled={translating}
          className="bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white px-2.5 py-1 rounded-lg font-semibold"
        >
          {translating ? "Translating..." : "🌐 Translate"}
        </button>
      )}

      {onListen && (
        <button
          type="button"
          onClick={() => onListen(effectiveLanguage)}
          disabled={listening}
          className="bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 px-2.5 py-1 rounded-lg font-semibold"
        >
          {listening ? "🔊 Preparing..." : "🔊 Listen"}
        </button>
      )}

      {onListen && isSpeaking && (
        <button
          type="button"
          onClick={stopSpeaking}
          className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg font-semibold"
        >
          ⏹ Stop
        </button>
      )}

      {hasTranslation && onResetOriginal && (
        <button
          type="button"
          onClick={onResetOriginal}
          className="text-stone-500 hover:text-stone-800 underline px-1.5 py-1 font-medium"
        >
          Show Original
        </button>
      )}
    </div>
  );
}
