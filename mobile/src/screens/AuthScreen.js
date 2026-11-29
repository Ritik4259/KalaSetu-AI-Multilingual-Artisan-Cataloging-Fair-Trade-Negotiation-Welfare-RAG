import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { apiRequest } from "../api";
import LanguageDropdown from "../components/LanguageDropdown";
import { INTERFACE_LANGUAGES } from "../i18n";

export default function AuthScreen({ onAuthSuccess, t, uiLangCode, onChangeUiLang }) {
  const [mode, setMode] = useState("login"); // login | register
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState("seller");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    setError("");
    const trimmed = username.trim();
    if (trimmed.length < 2) {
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
      const body = mode === "login" ? { username: trimmed, password } : { username: trimmed, password, role };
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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <View style={styles.badgePill}>
            <Text style={styles.badgeText} numberOfLines={1}>
              {t.authHeroBadge}
            </Text>
          </View>
          <LanguageDropdown
            languages={INTERFACE_LANGUAGES.slice(0, 5)}
            value={uiLangCode}
            onChange={onChangeUiLang}
            variant="light"
          />
        </View>

        <View style={styles.hero}>
          <Text style={styles.brand}>
            KalaSetu <Text style={styles.brandAccent}>कलासेतु</Text>
          </Text>
          <Text style={styles.subtitle}>{t.authHeroDesc}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.modeSwitch}>
            <TouchableOpacity
              onPress={() => {
                setMode("login");
                setError("");
              }}
              style={[styles.modeBtn, mode === "login" && styles.modeBtnActive]}
            >
              <Text style={[styles.modeText, mode === "login" && styles.modeTextActive]}>{t.signIn}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setMode("register");
                setError("");
              }}
              style={[styles.modeBtn, mode === "register" && styles.modeBtnActive]}
            >
              <Text style={[styles.modeText, mode === "register" && styles.modeTextActive]}>{t.createAccount}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.cardTitle}>{mode === "login" ? t.welcomeBack : t.createYourAccount}</Text>
          <Text style={styles.cardSub}>{mode === "login" ? t.loginSub : t.registerSub}</Text>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>{t.username}</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="e.g., rani_phulkari"
            placeholderTextColor="#78716C"
            value={username}
            onChangeText={setUsername}
          />

          <Text style={styles.label}>{t.password}</Text>
          <View style={styles.passwordWrap}>
            <TextInput
              style={styles.passwordInput}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Minimum 4 characters"
              placeholderTextColor="#78716C"
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={styles.eyeBtn}>
              <Text style={styles.eyeBtnText}>{showPassword ? "Hide" : "Show"}</Text>
            </TouchableOpacity>
          </View>

          {mode === "register" && (
            <View style={styles.roleSection}>
              <Text style={styles.label}>{t.registerAs}</Text>
              <View style={styles.roleRow}>
                <TouchableOpacity
                  onPress={() => setRole("seller")}
                  style={[styles.roleCard, role === "seller" && styles.roleSellerActive]}
                >
                  <Text style={styles.roleTitle}>{t.roleSellerOption}</Text>
                  <Text style={styles.roleHint}>{t.roleSellerHint}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setRole("buyer")}
                  style={[styles.roleCard, role === "buyer" && styles.roleBuyerActive]}
                >
                  <Text style={styles.roleTitle}>{t.roleBuyerOption}</Text>
                  <Text style={styles.roleHint}>{t.roleBuyerHint}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <TouchableOpacity
            onPress={handleSubmit}
            disabled={loading}
            style={[styles.submitBtn, loading && { opacity: 0.6 }]}
          >
            <Text style={styles.submitText}>
              {loading ? "..." : mode === "login" ? t.signInBtn : role === "seller" ? t.createSellerBtn : t.createBuyerBtn}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: "#FAF7F2", padding: 18, justifyContent: "center", gap: 14 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  badgePill: {
    flex: 1,
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { fontSize: 10, fontWeight: "700", color: "#92400E" },
  hero: { gap: 4 },
  brand: { fontSize: 30, fontWeight: "800", color: "#1C1917" },
  brandAccent: { color: "#92400E" },
  subtitle: { fontSize: 13, color: "#57534E", lineHeight: 19 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E7E5E4",
    gap: 10,
  },
  modeSwitch: { flexDirection: "row", backgroundColor: "#F5F5F4", borderRadius: 12, padding: 4 },
  modeBtn: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 10 },
  modeBtnActive: { backgroundColor: "#FFFFFF" },
  modeText: { fontSize: 13, fontWeight: "600", color: "#78716C" },
  modeTextActive: { color: "#92400E", fontWeight: "700" },
  cardTitle: { fontSize: 20, fontWeight: "800", color: "#1C1917", marginTop: 2 },
  cardSub: { fontSize: 12, color: "#78716C", marginBottom: 2 },
  errorBox: { backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FECACA", borderRadius: 10, padding: 10 },
  errorText: { color: "#991B1B", fontSize: 12 },
  label: { fontSize: 12, fontWeight: "700", color: "#44403C", marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: "#D6D3D1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1C1917",
    backgroundColor: "#FFFFFF",
  },
  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D6D3D1",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    paddingRight: 6,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1C1917",
  },
  eyeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#F5F5F4",
  },
  eyeBtnText: { fontSize: 12, fontWeight: "700", color: "#44403C" },
  roleSection: { gap: 6 },
  roleRow: { flexDirection: "row", gap: 10 },
  roleCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E7E5E4",
    borderRadius: 12,
    padding: 12,
    backgroundColor: "#FFFFFF",
  },
  roleSellerActive: { borderColor: "#B45309", backgroundColor: "#FFFBEB" },
  roleBuyerActive: { borderColor: "#047857", backgroundColor: "#ECFDF5" },
  roleTitle: { fontSize: 13, fontWeight: "700", color: "#1C1917" },
  roleHint: { fontSize: 11, color: "#78716C", marginTop: 2 },
  submitBtn: {
    backgroundColor: "#92400E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 6,
  },
  submitText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
