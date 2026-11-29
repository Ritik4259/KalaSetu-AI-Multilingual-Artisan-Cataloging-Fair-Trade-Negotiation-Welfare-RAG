import React, { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export default function LanguageDropdown({
  languages,
  value,
  onChange,
  variant = "light", // light | dark
  title = "Select Interface Language",
}) {
  const [open, setOpen] = useState(false);
  const selected = languages.find((l) => l.code === value) || languages[0];
  const isDark = variant === "dark";

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        style={[styles.trigger, isDark ? styles.triggerDark : styles.triggerLight]}
        accessibilityLabel="Interface Language Selector"
      >
        <Text style={[styles.triggerText, isDark ? styles.triggerTextDark : styles.triggerTextLight]} numberOfLines={1}>
          🌐 {selected?.label || "English"} ▾
        </Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setOpen(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.menuCard}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>{title}</Text>
              <TouchableOpacity onPress={() => setOpen(false)}>
                <Text style={styles.menuClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.menuList}>
              {languages.map((lang) => {
                const active = lang.code === value;
                return (
                  <TouchableOpacity
                    key={lang.code}
                    onPress={() => {
                      onChange(lang.code);
                      setOpen(false);
                    }}
                    style={[styles.optionRow, active && styles.optionRowActive]}
                  >
                    <Text style={[styles.optionText, active && styles.optionTextActive]}>{lang.label}</Text>
                    {active ? <Text style={styles.check}>✓</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    maxWidth: 185,
  },
  triggerLight: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D6D3D1",
  },
  triggerDark: {
    backgroundColor: "#292524",
    borderColor: "#44403C",
  },
  triggerText: { fontSize: 12, fontWeight: "700" },
  triggerTextLight: { color: "#1C1917" },
  triggerTextDark: { color: "#F5F5F4" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 24,
  },
  menuCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    maxHeight: "75%",
    borderWidth: 1,
    borderColor: "#E7E5E4",
    gap: 10,
  },
  menuHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  menuTitle: { fontSize: 15, fontWeight: "800", color: "#1C1917" },
  menuClose: { fontSize: 16, fontWeight: "800", color: "#78716C", paddingHorizontal: 4 },
  menuList: { maxHeight: 360 },
  optionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  optionRowActive: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#F59E0B" },
  optionText: { fontSize: 14, fontWeight: "600", color: "#292524" },
  optionTextActive: { color: "#92400E", fontWeight: "800" },
  check: { fontSize: 14, fontWeight: "800", color: "#92400E" },
});
