import React, { useEffect, useMemo, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  apiRequest,
  extractCategories,
  filterAndSortProducts,
  imageAssetToFormFile,
  normalizePickedImage,
  SORT_OPTIONS,
  speakText,
  stopSpeaking,
  stripMarkdown,
  useIsSpeaking,
} from "../api";
import LanguageActionBar from "../components/LanguageActionBar";

export default function BuyerMarketplace({
  token,
  user,
  t,
  defaultTargetLanguage = "Hindi",
  notifyError,
  notifySuccess,
}) {
  const [buyerTab, setBuyerTab] = useState("explore"); // explore | orders
  const isSpeaking = useIsSpeaking();
  const [products, setProducts] = useState([]);
  const [activeProduct, setActiveProduct] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Search, filter & sort
  const [searchQuery, setSearchQuery] = useState("");
  const [searchPhoto, setSearchPhoto] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("relevance");

  // Translation
  const [detailLang, setDetailLang] = useState(defaultTargetLanguage);
  const [detailTr, setDetailTr] = useState(null);
  const [detailBusy, setDetailBusy] = useState(null);
  const [msgTr, setMsgTr] = useState({});
  const [orderLangs, setOrderLangs] = useState({});
  const [orderTr, setOrderTr] = useState({});

  // Negotiation & Orders
  const [directQty, setDirectQty] = useState("1");
  const [buying, setBuying] = useState(false);
  const [sessionId, setSessionId] = useState(() => "sess_" + Math.random().toString(36).slice(2, 8));
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [dealState, setDealState] = useState({ status: "active", price: null, qty: 1 });
  const [sessionCheckedOut, setSessionCheckedOut] = useState(false);

  useEffect(() => {
    setDetailLang(defaultTargetLanguage);
  }, [defaultTargetLanguage]);

  const selectProduct = (prod) => {
    setActiveProduct(prod);
    setDetailTr(null);
    setMsgTr({});
    setDirectQty("1");
    setSessionId("sess_" + Math.random().toString(36).slice(2, 8));
    setDealState({ status: "active", price: null, qty: 1 });
    setSessionCheckedOut(false);
    setMessages([
      {
        role: "agent",
        text: `Namaste! I represent the artisan for "${prod.title}" (${prod.cluster_origin}). Listed at ₹${prod.retail_price_inr}. Ask about craftsmanship or make an offer!`,
      },
    ]);
  };

  const loadProducts = async () => {
    try {
      const data = await apiRequest("/products", {}, token);
      const list = Array.isArray(data) ? data : [];
      setProducts(list);
      if (list.length > 0 && !activeProduct) selectProduct(list[0]);
      if (list.length === 0) setActiveProduct(null);
    } catch (err) {
      notifyError(err.message);
    }
  };

  const loadOrders = async () => {
    setLoadingOrders(true);
    try {
      const data = await apiRequest("/orders", {}, token);
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      notifyError(err.message);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    loadProducts();
    loadOrders();
  }, [token]);

  const categories = useMemo(() => extractCategories(products), [products]);
  const visibleProducts = useMemo(
    () => filterAndSortProducts(products, categoryFilter, sortBy),
    [products, categoryFilter, sortBy]
  );

  useEffect(() => {
    if (visibleProducts.length === 0) {
      if (activeProduct !== null) setActiveProduct(null);
      return;
    }
    if (!activeProduct || !visibleProducts.some((p) => p.id === activeProduct.id)) {
      selectProduct(visibleProducts[0]);
    }
  }, [visibleProducts]);

  const pickSearchPhoto = async (fromCamera = false) => {
    notifyError("");
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      notifyError(
        fromCamera
          ? "Camera permission needed to take a search photo."
          : "Gallery permission needed to upload a search photo."
      );
      return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.85 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
    if (!res.canceled && res.assets?.[0]) {
      const normalized = await normalizePickedImage(res.assets[0]);
      setSearchPhoto(normalized);
    }
  };

  const handleVisualSearch = async () => {
    notifyError("");
    setSearchLoading(true);
    const formData = new FormData();
    if (searchQuery.trim()) formData.append("query_text", searchQuery.trim());
    if (searchPhoto) {
      formData.append("image", imageAssetToFormFile(searchPhoto, "search.jpg"));
    }
    try {
      const matched = await apiRequest("/products/visual-search", { method: "POST", body: formData }, token);
      const list = Array.isArray(matched) ? matched : [];
      setHasSearched(Boolean(searchQuery.trim() || searchPhoto));
      if (
        categoryFilter !== "ALL" &&
        !list.some((p) => (p.ondc_category || "").trim().toLowerCase() === categoryFilter.trim().toLowerCase())
      ) {
        setCategoryFilter("ALL");
      }
      setProducts(list);
    } catch (err) {
      notifyError("Search error: " + err.message);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleResetSearch = async () => {
    setSearchQuery("");
    setSearchPhoto(null);
    setHasSearched(false);
    setCategoryFilter("ALL");
    setSortBy("relevance");
    await loadProducts();
  };

  const translateText = (text, targetLanguage) =>
    apiRequest(
      "/translate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target_language: targetLanguage }),
      },
      token
    );

  const translateFields = (fields, targetLanguage) =>
    apiRequest(
      "/translate/fields",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields, target_language: targetLanguage }),
      },
      token
    );

  const handleSendOffer = async () => {
    if (!chatInput.trim() || !activeProduct || chatLoading) return;
    const msg = chatInput.trim();
    setMessages((p) => [...p, { role: "buyer", text: msg }]);
    setChatInput("");
    setChatLoading(true);
    try {
      const data = await apiRequest(
        "/negotiate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: sessionId,
            product_id: activeProduct.id,
            buyer_message: msg,
          }),
        },
        token
      );
      setMessages((p) => [...p, { role: "agent", text: data.reply }]);
      setDealState({ status: data.status, price: data.agreed_unit_price, qty: data.quantity });
    } catch (err) {
      notifyError("Negotiation error: " + err.message);
    } finally {
      setChatLoading(false);
    }
  };

  const handlePlaceOrder = async (useNegotiated = false) => {
    if (!activeProduct || buying) return;
    setBuying(true);
    const payload = useNegotiated
      ? { product_id: activeProduct.id, quantity: dealState.qty || 1, negotiation_session_id: sessionId }
      : { product_id: activeProduct.id, quantity: Math.max(1, Number(directQty) || 1) };
    try {
      const order = await apiRequest(
        "/orders",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
        token
      );
      setOrders((p) => [order, ...p]);
      if (useNegotiated) setSessionCheckedOut(true);
      notifySuccess(`Order ${order.order_id} confirmed for ₹${order.total_price_inr}!`);
      setBuyerTab("orders");
    } catch (err) {
      notifyError("Checkout failed: " + err.message);
    } finally {
      setBuying(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => setBuyerTab("explore")}
          style={[styles.tabBtn, buyerTab === "explore" && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, buyerTab === "explore" && styles.tabTextActive]}>
            {t.tabExplore} ({products.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            setBuyerTab("orders");
            loadOrders();
          }}
          style={[styles.tabBtn, buyerTab === "orders" && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, buyerTab === "orders" && styles.tabTextActive]}>
            {t.tabOrders} ({orders.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {buyerTab === "explore" ? (
          <View style={styles.section}>
            {/* Search Card */}
            <View style={styles.card}>
              <TextInput
                style={styles.input}
                placeholder={t.searchPlaceholder}
                placeholderTextColor="#78716C"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                <TouchableOpacity onPress={() => pickSearchPhoto(true)} style={styles.photoBtn}>
                  <Text style={styles.photoBtnText}>📸 Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => pickSearchPhoto(false)} style={styles.photoBtn}>
                  <Text style={styles.photoBtnText}>🖼️ Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleVisualSearch}
                  disabled={searchLoading}
                  style={[styles.primaryBtn, { flex: 1, minWidth: 110, backgroundColor: "#065F46" }]}
                >
                  <Text style={styles.primaryBtnText}>{searchLoading ? t.searchingBtn : t.findCraftsBtn}</Text>
                </TouchableOpacity>
                {(searchQuery || searchPhoto || hasSearched) && (
                  <TouchableOpacity onPress={handleResetSearch} style={styles.smallBtn}>
                    <Text style={styles.smallBtnText}>{t.showAllBtn}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {searchPhoto && (
                <View style={styles.photoPreviewRow}>
                  <Image source={{ uri: searchPhoto.uri }} style={styles.searchThumb} />
                  <Text style={[styles.subText, { flex: 1 }]}>{t.uploadedSearchPhotoTitle}</Text>
                  <TouchableOpacity onPress={() => setSearchPhoto(null)}>
                    <Text style={{ color: "#B91C1C", fontWeight: "700", fontSize: 12 }}>{t.removeBtn}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {products.length > 0 && (
                <View style={styles.filterSortBox}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipsRow}>
                    <TouchableOpacity
                      onPress={() => setCategoryFilter("ALL")}
                      style={[styles.filterChip, categoryFilter === "ALL" && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, categoryFilter === "ALL" && styles.filterChipTextActive]}>
                        {t.allCategories} ({products.length})
                      </Text>
                    </TouchableOpacity>
                    {categories.map((cat) => {
                      const active = categoryFilter.toLowerCase() === cat.value.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={cat.value}
                          onPress={() => setCategoryFilter(cat.value)}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                            {cat.value} ({cat.count})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.sortRow}>
                    <Text style={styles.sortLabel}>{t.sortByLabel}:</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipsRow}>
                      {SORT_OPTIONS.map((opt) => {
                        const active = sortBy === opt.value;
                        return (
                          <TouchableOpacity
                            key={opt.value}
                            onPress={() => setSortBy(opt.value)}
                            style={[styles.sortChip, active && styles.sortChipActive]}
                          >
                            <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>
                              {t[opt.key] || opt.fallback}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                </View>
              )}
            </View>

            {products.length === 0 ? (
              <View style={[styles.card, { alignItems: "center", paddingVertical: 28 }]}>
                <Text style={styles.heading}>{hasSearched ? t.noMatchFoundTitle : t.noCraftsInMarketplace}</Text>
                {hasSearched && (
                  <TouchableOpacity onPress={handleResetSearch} style={[styles.primaryBtn, { backgroundColor: "#065F46" }]}>
                    <Text style={styles.primaryBtnText}>{t.showAllCraftsBtn}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : visibleProducts.length === 0 ? (
              <View style={[styles.card, { alignItems: "center", paddingVertical: 24 }]}>
                <Text style={styles.subHeading}>{t.noMatchingFilter}</Text>
                <TouchableOpacity
                  onPress={() => setCategoryFilter("ALL")}
                  style={[styles.primaryBtn, { backgroundColor: "#065F46" }]}
                >
                  <Text style={styles.primaryBtnText}>{t.clearFilterBtn}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {visibleProducts.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => selectProduct(p)}
                      style={[styles.prodChip, activeProduct?.id === p.id && styles.prodChipActive]}
                    >
                      <Text style={[styles.prodChipText, activeProduct?.id === p.id && { color: "#FFFFFF" }]}>
                        {p.craft_form} • ₹{p.retail_price_inr}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {activeProduct && (
                  <View style={styles.section}>
                    <View style={styles.card}>
                      <View style={styles.row}>
                        {activeProduct.image_data_url ? (
                          <Image source={{ uri: activeProduct.image_data_url }} style={styles.thumb} />
                        ) : null}
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.heading}>{detailTr?.translated_fields?.title || activeProduct.title}</Text>
                          <Text style={styles.subText}>
                            {activeProduct.craft_form} • {activeProduct.cluster_origin}
                          </Text>
                          <Text style={styles.priceBadge}>₹{activeProduct.retail_price_inr}</Text>
                        </View>
                      </View>

                      <Text style={styles.qualityBadge}>
                        {t.qualityGradeLabel}: {detailTr?.translated_fields?.quality_grade || activeProduct.quality_grade}
                      </Text>
                      <Text style={styles.bodyText}>
                        {detailTr?.translated_fields?.craft_heritage_story || activeProduct.craft_heritage_story}
                      </Text>

                      <LanguageActionBar
                        targetLanguage={detailLang}
                        onChangeTargetLanguage={setDetailLang}
                        onTranslate={async (l) => {
                          setDetailBusy("tr");
                          try {
                            setDetailTr({ ...(await translateFields({
                              title: activeProduct.title,
                              quality_grade: activeProduct.quality_grade || "",
                              craft_heritage_story: activeProduct.craft_heritage_story || "",
                            }, l)), lang: l });
                          } catch (err) {
                            notifyError(err.message);
                          } finally {
                            setDetailBusy(null);
                          }
                        }}
                        onListen={async (l) => {
                          setDetailBusy("ls");
                          try {
                            const res = await translateText(
                              `${activeProduct.title}. Price ₹${activeProduct.retail_price_inr}. ${activeProduct.craft_heritage_story}`,
                              l
                            );
                            speakText(res.translated_text, res.speech_lang);
                          } catch (err) {
                            notifyError(err.message);
                          } finally {
                            setDetailBusy(null);
                          }
                        }}
                        translating={detailBusy === "tr"}
                        listening={detailBusy === "ls"}
                        hasTranslation={Boolean(detailTr)}
                        onResetOriginal={() => setDetailTr(null)}
                      />

                      <View style={styles.row}>
                        <Text style={styles.label}>{t.qtyLabel}</Text>
                        <TextInput
                          style={[styles.input, { width: 64, textAlign: "center" }]}
                          keyboardType="numeric"
                          value={directQty}
                          onChangeText={setDirectQty}
                        />
                        <TouchableOpacity
                          onPress={() => handlePlaceOrder(false)}
                          disabled={buying}
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: "#047857" }]}
                        >
                          <Text style={styles.primaryBtnText}>{buying ? "..." : t.buyNowBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Negotiation Chat */}
                    <View style={styles.card}>
                      <Text style={styles.subHeading}>{t.negotiationHeader}</Text>
                      {dealState.status === "accepted" && (
                        <View style={styles.dealBanner}>
                          <Text style={styles.dealText}>
                            🎉 {dealState.qty} × ₹{dealState.price} = ₹{dealState.price * dealState.qty}
                          </Text>
                          <TouchableOpacity
                            onPress={() => handlePlaceOrder(true)}
                            disabled={buying || sessionCheckedOut}
                            style={[styles.primaryBtn, { backgroundColor: "#047857" }]}
                          >
                            <Text style={styles.primaryBtnText}>
                              {sessionCheckedOut ? t.purchasedBtn : t.completePurchaseBtn}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      <View style={{ gap: 8 }}>
                        {messages.map((m, idx) => (
                          <View
                            key={idx}
                            style={[styles.msgBubble, m.role === "buyer" ? styles.msgBuyer : styles.msgAgent]}
                          >
                            <Text style={m.role === "buyer" ? { color: "#FFFFFF" } : { color: "#1C1917" }}>
                              {stripMarkdown(msgTr[idx]?.translated_text || m.text)}
                            </Text>
                            {m.role === "agent" && (
                              <View style={[styles.row, { marginTop: 6, flexWrap: "wrap" }]}>
                                <TouchableOpacity
                                  onPress={async () => {
                                    try {
                                      const res = await translateText(m.text, detailLang);
                                      setMsgTr((p) => ({ ...p, [idx]: res }));
                                    } catch (err) {
                                      notifyError(err.message);
                                    }
                                  }}
                                >
                                  <Text style={styles.msgAction}>🌐 {detailLang}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={async () => {
                                    try {
                                      const res = msgTr[idx] || (await translateText(m.text, detailLang));
                                      setMsgTr((p) => ({ ...p, [idx]: res }));
                                      speakText(res.translated_text, res.speech_lang);
                                    } catch (err) {
                                      notifyError(err.message);
                                    }
                                  }}
                                >
                                  <Text style={styles.msgAction}>🔊 Listen</Text>
                                </TouchableOpacity>
                                {isSpeaking && (
                                  <TouchableOpacity onPress={stopSpeaking}>
                                    <Text style={styles.msgStopAction}>⏹ Stop</Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            )}
                          </View>
                        ))}
                      </View>

                      <View style={styles.row}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder={t.chatPlaceholder}
                          placeholderTextColor="#78716C"
                          value={chatInput}
                          onChangeText={setChatInput}
                        />
                        <TouchableOpacity onPress={handleSendOffer} disabled={chatLoading} style={styles.primaryBtn}>
                          <Text style={styles.primaryBtnText}>{chatLoading ? "..." : t.sendBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>
        ) : (
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <Text style={styles.heading}>{t.purchaseHistoryTitle}</Text>
              <TouchableOpacity onPress={loadOrders} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>{loadingOrders ? "..." : t.refreshOrdersBtn}</Text>
              </TouchableOpacity>
            </View>
            {orders.length === 0 ? (
              <View style={[styles.card, { alignItems: "center", paddingVertical: 24 }]}>
                <Text style={styles.subText}>{t.noOrdersYet}</Text>
                <TouchableOpacity onPress={() => setBuyerTab("explore")} style={[styles.primaryBtn, { backgroundColor: "#065F46" }]}>
                  <Text style={styles.primaryBtnText}>{t.exploreCraftsBtn}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              orders.map((ord) => {
                const item = ord.item_details || {};
                const tr = orderTr[ord.order_id]?.translated_fields;
                const ordLang = orderLangs[ord.order_id] || defaultTargetLanguage;
                return (
                  <View key={ord.order_id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subHeading}>{ord.order_id}</Text>
                      <Text style={styles.qualityBadge}>{ord.purchase_type}</Text>
                    </View>
                    <View style={styles.row}>
                      {item.image_data_url ? <Image source={{ uri: item.image_data_url }} style={styles.thumb} /> : null}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.subHeading}>{tr?.title || item.title}</Text>
                        <Text style={styles.subText}>
                          {item.craft_form} • {item.cluster_origin}
                        </Text>
                        <Text style={styles.subText}>
                          {t.qualityGradeLabel}: {tr?.quality_grade || item.quality_grade}
                        </Text>
                        <Text style={styles.priceBadge}>
                          {t.totalPaidLabel}: ₹{ord.total_price_inr} ({ord.quantity} × ₹{ord.unit_price_inr})
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.bodyText}>{tr?.craft_heritage_story || item.craft_heritage_story}</Text>
                    <LanguageActionBar
                      targetLanguage={ordLang}
                      onChangeTargetLanguage={(l) => setOrderLangs((p) => ({ ...p, [ord.order_id]: l }))}
                      onTranslate={async (l) => {
                        try {
                          const res = await translateFields(
                            {
                              title: item.title || "",
                              quality_grade: item.quality_grade || "",
                              craft_heritage_story: item.craft_heritage_story || "",
                            },
                            l
                          );
                          setOrderTr((p) => ({ ...p, [ord.order_id]: { ...res, lang: l } }));
                        } catch (err) {
                          notifyError(err.message);
                        }
                      }}
                      onListen={async (l) => {
                        try {
                          const res = await translateText(
                            `Order ${ord.order_id}: ${item.title}. Paid ₹${ord.total_price_inr}. ${item.craft_heritage_story}`,
                            l
                          );
                          speakText(res.translated_text, res.speech_lang);
                        } catch (err) {
                          notifyError(err.message);
                        }
                      }}
                      hasTranslation={Boolean(tr)}
                      onResetOriginal={() =>
                        setOrderTr((p) => {
                          const n = { ...p };
                          delete n[ord.order_id];
                          return n;
                        })
                      }
                    />
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: "row", padding: 10, gap: 6, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: "#E7E5E4" },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center" },
  tabBtnActive: { backgroundColor: "#065F46" },
  tabText: { fontSize: 12, fontWeight: "700", color: "#57534E" },
  tabTextActive: { color: "#FFFFFF" },
  scrollContent: { padding: 14, gap: 12, paddingBottom: 32 },
  section: { gap: 12 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#E7E5E4", gap: 10 },
  heading: { fontSize: 17, fontWeight: "800", color: "#1C1917" },
  subHeading: { fontSize: 15, fontWeight: "700", color: "#1C1917" },
  subText: { fontSize: 12, color: "#78716C" },
  bodyText: { fontSize: 13, color: "#292524", lineHeight: 19 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  input: { borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, color: "#1C1917", backgroundColor: "#FFFFFF" },
  photoBtn: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#10B981", borderRadius: 10, paddingVertical: 9, paddingHorizontal: 11 },
  photoBtnText: { fontSize: 12, fontWeight: "700", color: "#065F46" },
  primaryBtn: { backgroundColor: "#92400E", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, alignItems: "center" },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  smallBtn: { borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: "#FFFFFF" },
  smallBtnText: { fontSize: 12, fontWeight: "700", color: "#1C1917" },
  photoPreviewRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FAF7F2", padding: 8, borderRadius: 10 },
  searchThumb: { width: 48, height: 48, borderRadius: 8 },
  thumb: { width: 72, height: 72, borderRadius: 10 },
  prodChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D6D3D1" },
  prodChipActive: { backgroundColor: "#065F46", borderColor: "#065F46" },
  prodChipText: { fontSize: 12, fontWeight: "700", color: "#44403C" },
  priceBadge: { fontSize: 14, fontWeight: "800", color: "#92400E" },
  qualityBadge: { alignSelf: "flex-start", backgroundColor: "#ECFDF5", color: "#065F46", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  label: { fontSize: 12, fontWeight: "700", color: "#44403C" },
  dealBanner: { backgroundColor: "#ECFDF5", padding: 10, borderRadius: 10, gap: 8 },
  dealText: { fontSize: 13, fontWeight: "800", color: "#065F46" },
  msgBubble: { maxWidth: "85%", padding: 10, borderRadius: 14 },
  msgBuyer: { alignSelf: "flex-end", backgroundColor: "#92400E" },
  msgAgent: { alignSelf: "flex-start", backgroundColor: "#FAF7F2", borderWidth: 1, borderColor: "#E7E5E4" },
  msgAction: { fontSize: 11, fontWeight: "700", color: "#92400E" },
  msgStopAction: { fontSize: 11, fontWeight: "700", color: "#DC2626" },
  filterSortBox: { borderTopWidth: 1, borderColor: "#E7E5E4", paddingTop: 10, gap: 8 },
  filterChipsRow: { gap: 6, alignItems: "center" },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D6D3D1",
    backgroundColor: "#FAF7F2",
  },
  filterChipActive: { backgroundColor: "#065F46", borderColor: "#065F46" },
  filterChipText: { fontSize: 11, fontWeight: "600", color: "#44403C" },
  filterChipTextActive: { color: "#FFFFFF" },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sortLabel: { fontSize: 11, fontWeight: "700", color: "#57534E" },
  sortChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D6D3D1",
    backgroundColor: "#FFFFFF",
  },
  sortChipActive: { backgroundColor: "#92400E", borderColor: "#92400E" },
  sortChipText: { fontSize: 11, fontWeight: "600", color: "#44403C" },
  sortChipTextActive: { color: "#FFFFFF" },
});
