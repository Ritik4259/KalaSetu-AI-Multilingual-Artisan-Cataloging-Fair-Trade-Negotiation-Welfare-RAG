import React, { useEffect, useState } from "react";
import { StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { apiRequest, stopSpeaking, useIsSpeaking } from "./src/api";
import LanguageDropdown from "./src/components/LanguageDropdown";
import { EN_UI, INTERFACE_LANGUAGES, STATIC_TRANSLATIONS } from "./src/i18n";
import AuthScreen from "./src/screens/AuthScreen";
import BuyerMarketplace from "./src/screens/BuyerMarketplace";
import SellerStudio from "./src/screens/SellerStudio";

const TOKEN_KEY = "kalasetu_access_token";
const UI_LANG_KEY = "kalasetu_ui_lang";

export default function App() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [uiLangCode, setUiLangCode] = useState("en");
  const [dynamicUiCache, setDynamicUiCache] = useState({});
  const [errorBanner, setErrorBanner] = useState("");
  const [successBanner, setSuccessBanner] = useState("");
  const isSpeaking = useIsSpeaking();

  useEffect(() => {
    (async () => {
      const savedLang = await SecureStore.getItemAsync(UI_LANG_KEY);
      if (savedLang) setUiLangCode(savedLang);

      const savedToken = await SecureStore.getItemAsync(TOKEN_KEY);
      if (!savedToken) {
        setCheckingAuth(false);
        return;
      }
      try {
        const profile = await apiRequest("/auth/me", {}, savedToken);
        setToken(savedToken);
        setUser(profile);
      } catch {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, []);

  useEffect(() => {
    SecureStore.setItemAsync(UI_LANG_KEY, uiLangCode);
    if (STATIC_TRANSLATIONS[uiLangCode] || dynamicUiCache[uiLangCode] || !token) return;
    const langObj = INTERFACE_LANGUAGES.find((l) => l.code === uiLangCode);
    if (!langObj) return;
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
        if (res.translated_fields) {
          setDynamicUiCache((p) => ({ ...p, [uiLangCode]: { ...EN_UI, ...res.translated_fields } }));
        }
      } catch {
        // Fallback to EN_UI silently
      }
    })();
  }, [uiLangCode, token, dynamicUiCache]);

  const activeLangMeta = INTERFACE_LANGUAGES.find((l) => l.code === uiLangCode) || INTERFACE_LANGUAGES[0];
  const t = STATIC_TRANSLATIONS[uiLangCode] || dynamicUiCache[uiLangCode] || EN_UI;

  const handleAuthSuccess = async (accessToken, userProfile) => {
    await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
    setToken(accessToken);
    setUser(userProfile);
    setErrorBanner("");
    setSuccessBanner("");
  };

  const handleLogout = async () => {
    stopSpeaking();
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken("");
    setUser(null);
    setErrorBanner("");
    setSuccessBanner("");
  };

  if (checkingAuth) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center} edges={["top", "bottom"]}>
          <Text style={styles.loadingText}>{t.restoringSession}</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!user) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
          <StatusBar barStyle="dark-content" />
          <AuthScreen
            onAuthSuccess={handleAuthSuccess}
            t={t}
            uiLangCode={uiLangCode}
            onChangeUiLang={setUiLangCode}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.root, { backgroundColor: "#1C1917" }]} edges={["top"]}>
        <SafeAreaView style={styles.root} edges={["bottom"]}>
          <StatusBar barStyle="light-content" backgroundColor="#1C1917" />
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>
            KalaSetu <Text style={{ color: "#FBBF24" }}>कलासेतु</Text>
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {user.role === "seller" ? t.brandSubtitleSeller : t.brandSubtitleBuyer} • @{user.username}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <LanguageDropdown
            languages={INTERFACE_LANGUAGES}
            value={uiLangCode}
            onChange={setUiLangCode}
            variant="dark"
          />
          <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>{t.signOut}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {isSpeaking && (
        <TouchableOpacity onPress={stopSpeaking} style={styles.audioBar}>
          <Text style={styles.audioBarText}>🔊 Speech audio playing — Tap here to Stop</Text>
          <View style={styles.stopPill}>
            <Text style={styles.stopPillText}>⏹ Stop</Text>
          </View>
        </TouchableOpacity>
      )}

      {errorBanner ? (
        <View style={styles.errBanner}>
          <Text style={styles.errText}>{errorBanner}</Text>
          <TouchableOpacity onPress={() => setErrorBanner("")}>
            <Text style={styles.errClose}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {successBanner ? (
        <View style={styles.okBanner}>
          <Text style={styles.okText}>{successBanner}</Text>
          <TouchableOpacity onPress={() => setSuccessBanner("")}>
            <Text style={styles.okClose}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {user.role === "seller" ? (
        <SellerStudio
          token={token}
          user={user}
          t={t}
          defaultTargetLanguage={activeLangMeta.name}
          notifyError={(m) => {
            setSuccessBanner("");
            setErrorBanner(m);
          }}
          notifySuccess={(m) => {
            setErrorBanner("");
            setSuccessBanner(m);
          }}
        />
      ) : (
        <BuyerMarketplace
          token={token}
          user={user}
          t={t}
          defaultTargetLanguage={activeLangMeta.name}
          notifyError={(m) => {
            setSuccessBanner("");
            setErrorBanner(m);
          }}
          notifySuccess={(m) => {
            setErrorBanner("");
            setSuccessBanner(m);
          }}
        />
      )}
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FAF7F2" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#FAF7F2" },
  loadingText: { fontSize: 14, color: "#78716C" },
  header: {
    backgroundColor: "#1C1917",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: "#FFFFFF" },
  headerSub: { fontSize: 11, color: "#A8A29E" },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  logoutBtn: { backgroundColor: "#292524", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: "#44403C" },
  logoutText: { color: "#E7E5E4", fontSize: 11, fontWeight: "700" },
  audioBar: {
    backgroundColor: "#FEF2F2",
    borderBottomWidth: 1,
    borderColor: "#FECACA",
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  audioBarText: { color: "#991B1B", fontSize: 12, fontWeight: "700" },
  stopPill: { backgroundColor: "#DC2626", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  stopPillText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  errBanner: { backgroundColor: "#FEF2F2", padding: 10, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderColor: "#FECACA" },
  errText: { color: "#991B1B", fontSize: 12, flex: 1 },
  errClose: { color: "#DC2626", fontWeight: "800", paddingLeft: 8 },
  okBanner: { backgroundColor: "#ECFDF5", padding: 10, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderColor: "#A7F3D0" },
  okText: { color: "#065F46", fontSize: 12, flex: 1 },
  okClose: { color: "#047857", fontWeight: "800", paddingLeft: 8 },
});
