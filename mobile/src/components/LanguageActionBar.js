import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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
}) {
  const isSpeaking = useIsSpeaking();
  const [customMode, setCustomMode] = useState(false);
  const [customText, setCustomText] = useState("");
  const effectiveLang = customMode ? customText.trim() || "Hindi" : targetLanguage;

  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {TRANSLATE_TARGETS.map((opt) => {
          const active = !customMode && targetLanguage === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              onPress={() => {
                setCustomMode(false);
                onChangeTargetLanguage(opt.value);
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.value}</Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          onPress={() => setCustomMode((v) => !v)}
          style={[styles.chip, customMode && styles.chipActive]}
        >
          <Text style={[styles.chipText, customMode && styles.chipTextActive]}>Other...</Text>
        </TouchableOpacity>
      </ScrollView>

      {customMode && (
        <TextInput
          style={styles.customInput}
          placeholder="Type any language (e.g., Spanish, French)..."
          placeholderTextColor="#78716C"
          value={customText}
          onChangeText={(txt) => {
            setCustomText(txt);
            onChangeTargetLanguage(txt);
          }}
        />
      )}

      <View style={styles.actionsRow}>
        {onTranslate && (
          <TouchableOpacity
            onPress={() => onTranslate(effectiveLang)}
            disabled={translating}
            style={[styles.btnPrimary, translating && styles.btnDisabled]}
          >
            <Text style={styles.btnPrimaryText}>{translating ? "Translating..." : `🌐 Translate (${effectiveLang})`}</Text>
          </TouchableOpacity>
        )}

        {onListen && (
          <TouchableOpacity
            onPress={() => onListen(effectiveLang)}
            disabled={listening}
            style={[styles.btnSecondary, listening && styles.btnDisabled]}
          >
            <Text style={styles.btnSecondaryText}>{listening ? "🔊..." : "🔊 Listen"}</Text>
          </TouchableOpacity>
        )}

        {onListen && isSpeaking && (
          <TouchableOpacity onPress={stopSpeaking} style={styles.stopBtn}>
            <Text style={styles.stopBtnText}>⏹ Stop</Text>
          </TouchableOpacity>
        )}

        {hasTranslation && onResetOriginal && (
          <TouchableOpacity onPress={onResetOriginal} style={styles.resetBtn}>
            <Text style={styles.resetText}>Original</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  chipsRow: { gap: 6, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D6D3D1",
    backgroundColor: "#FFFFFF",
  },
  chipActive: { backgroundColor: "#92400E", borderColor: "#92400E" },
  chipText: { fontSize: 11, color: "#44403C", fontWeight: "600" },
  chipTextActive: { color: "#FFFFFF" },
  customInput: {
    borderWidth: 1,
    borderColor: "#D6D3D1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    color: "#1C1917",
    backgroundColor: "#FFFFFF",
  },
  actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  btnPrimary: {
    backgroundColor: "#92400E",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnPrimaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  btnSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D6D3D1",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnSecondaryText: { color: "#1C1917", fontSize: 12, fontWeight: "700" },
  stopBtn: {
    backgroundColor: "#DC2626",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  stopBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  btnDisabled: { opacity: 0.6 },
  resetBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  resetText: { fontSize: 12, color: "#57534E", textDecorationLine: "underline" },
});
