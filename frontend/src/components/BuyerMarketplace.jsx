import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  apiRequest,
  extractCategories,
  filterAndSortProducts,
  SORT_OPTIONS,
  stopSpeaking,
  stripMarkdown,
  TRANSLATE_TARGETS,
  useIsSpeaking,
} from "../api";
import LanguageActionBar from "./LanguageActionBar";

export default function BuyerMarketplace({
  token,
  user,
  t,
  defaultTargetLanguage = "Hindi",
  speakText,
  notifyError,
  notifySuccess,
}) {
  const [buyerTab, setBuyerTab] = useState("explore"); // explore | orders
  const isSpeaking = useIsSpeaking();
  const [products, setProducts] = useState([]);
  const [activeProduct, setActiveProduct] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Search, filter & sort states
  const [searchQuery, setSearchQuery] = useState("");
  const [searchImage, setSearchImage] = useState(null);
  const [searchImagePreview, setSearchImagePreview] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState("");
  const [lastSearchedPhotoUrl, setLastSearchedPhotoUrl] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("relevance");
  const searchFileInputRef = useRef(null);

  // Buyer Translation & Listen states
  const [detailLang, setDetailLang] = useState(defaultTargetLanguage);
  const [detailTranslation, setDetailTranslation] = useState(null);
  const [detailBusy, setDetailBusy] = useState(null);

  const [chatLang, setChatLang] = useState(defaultTargetLanguage);
  const [chatCustomMode, setChatCustomMode] = useState(false);
  const [chatCustomLang, setChatCustomLang] = useState("");
  const [msgTranslations, setMsgTranslations] = useState({});
  const [msgBusy, setMsgBusy] = useState({});

  const [orderLangs, setOrderLangs] = useState({});
  const [orderTranslations, setOrderTranslations] = useState({});
  const [orderBusy, setOrderBusy] = useState({});

  // Negotiation & Direct Buy states
  const [directQty, setDirectQty] = useState(1);
  const [buyingNow, setBuyingNow] = useState(false);
  const [sessionId, setSessionId] = useState(() => "sess_" + Math.random().toString(36).slice(2, 8));
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [dealState, setDealState] = useState({ status: "active", price: null, qty: 1 });
  const [sessionCheckedOut, setSessionCheckedOut] = useState(false);

  useEffect(() => {
    setDetailLang(defaultTargetLanguage);
    setChatLang(defaultTargetLanguage);
    setChatCustomMode(false);
  }, [defaultTargetLanguage]);

  const selectProduct = (prod) => {
    setActiveProduct(prod);
    setDetailTranslation(null);
    setMsgTranslations({});
    setDirectQty(1);
    setSessionId("sess_" + Math.random().toString(36).slice(2, 8));
    setDealState({ status: "active", price: null, qty: 1 });
    setSessionCheckedOut(false);
    setMessages([
      {
        role: "agent",
        text: `Namaste! I represent the artisan for "${prod.title}" (${prod.cluster_origin}). Listed at ₹${prod.retail_price_inr}. Ask about craftsmanship or make an offer in any language!`,
      },
    ]);
  };

  const loadProducts = async () => {
    try {
      const data = await apiRequest("/products", {}, token);
      const list = Array.isArray(data) ? data : [];
      setProducts(list);
      if (list.length > 0 && !activeProduct) {
        selectProduct(list[0]);
      } else if (list.length === 0) {
        setActiveProduct(null);
      }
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

  const translateText = async (text, targetLanguage) => {
    return apiRequest(
      "/translate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target_language: targetLanguage }),
      },
      token
    );
  };

  const translateFields = async (fields, targetLanguage) => {
    return apiRequest(
      "/translate/fields",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields, target_language: targetLanguage }),
      },
      token
    );
  };

  const handlePickSearchImage = (file) => {
    if (!file) return;
    setSearchImage(file);
    setSearchImagePreview(URL.createObjectURL(file));
  };

  const handleClearSearchImage = () => {
    setSearchImage(null);
    setSearchImagePreview(null);
    if (searchFileInputRef.current) searchFileInputRef.current.value = "";
  };

  const handleVisualSearch = async () => {
    notifyError("");
    setSearchLoading(true);
    const formData = new FormData();
    const cleanedQuery = searchQuery.trim();
    if (cleanedQuery) formData.append("query_text", cleanedQuery);
    if (searchImage) formData.append("image", searchImage);

    try {
      const matched = await apiRequest("/products/visual-search", { method: "POST", body: formData }, token);
      const list = Array.isArray(matched) ? matched : [];
      setHasSearched(Boolean(cleanedQuery || searchImage));
      setLastSearchedQuery(cleanedQuery);
      setLastSearchedPhotoUrl(searchImagePreview);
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
    handleClearSearchImage();
    setHasSearched(false);
    setLastSearchedQuery("");
    setLastSearchedPhotoUrl(null);
    setCategoryFilter("ALL");
    setSortBy("relevance");
    await loadProducts();
  };

  const handleTranslateProductDetails = async (targetLang) => {
    if (!activeProduct) return;
    setDetailBusy("translating");
    notifyError("");
    try {
      const res = await translateFields(
        {
          title: activeProduct.title,
          quality_grade: activeProduct.quality_grade || "Handcrafted Verified",
          strengths: activeProduct.strengths || activeProduct.bullet_highlights || [],
          craft_heritage_story: activeProduct.craft_heritage_story || "",
        },
        targetLang
      );
      setDetailTranslation({ ...res, lang: targetLang });
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setDetailBusy(null);
    }
  };

  const handleListenProductDetails = async (targetLang) => {
    if (!activeProduct) return;
    const summary = `${activeProduct.title}. Price ₹${activeProduct.retail_price_inr}. Quality: ${
      activeProduct.quality_grade || "Verified Handcrafted"
    }. ${activeProduct.craft_heritage_story || ""}`;

    if (detailTranslation?.lang === targetLang && detailTranslation.translated_fields?.craft_heritage_story) {
      const tf = detailTranslation.translated_fields;
      speakText(`${tf.title}. ${tf.quality_grade}. ${tf.craft_heritage_story}`, detailTranslation.speech_lang);
      return;
    }
    setDetailBusy("listening");
    notifyError("");
    try {
      const res = await translateText(summary, targetLang);
      speakText(stripMarkdown(res.translated_text), res.speech_lang);
    } catch (err) {
      notifyError("Listen error: " + err.message);
    } finally {
      setDetailBusy(null);
    }
  };

  const activeChatTargetLang = chatCustomMode ? chatCustomLang.trim() || "Hindi" : chatLang;

  const handleTranslateMessage = async (idx, text) => {
    setMsgBusy((prev) => ({ ...prev, [idx]: "translating" }));
    notifyError("");
    try {
      const res = await translateText(text, activeChatTargetLang);
      setMsgTranslations((prev) => ({ ...prev, [idx]: { ...res, lang: activeChatTargetLang } }));
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setMsgBusy((prev) => ({ ...prev, [idx]: null }));
    }
  };

  const handleListenMessage = async (idx, text) => {
    const existing = msgTranslations[idx];
    if (existing?.lang === activeChatTargetLang) {
      speakText(stripMarkdown(existing.translated_text), existing.speech_lang);
      return;
    }
    setMsgBusy((prev) => ({ ...prev, [idx]: "listening" }));
    notifyError("");
    try {
      const res = await translateText(text, activeChatTargetLang);
      setMsgTranslations((prev) => ({ ...prev, [idx]: { ...res, lang: activeChatTargetLang } }));
      speakText(stripMarkdown(res.translated_text), res.speech_lang);
    } catch (err) {
      notifyError("Listen error: " + err.message);
    } finally {
      setMsgBusy((prev) => ({ ...prev, [idx]: null }));
    }
  };

  const handleSendOffer = async () => {
    if (!chatInput.trim() || !activeProduct || chatLoading) return;
    const userMsg = chatInput.trim();
    notifyError("");
    setMessages((prev) => [...prev, { role: "buyer", text: userMsg }]);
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
            buyer_message: userMsg,
          }),
        },
        token
      );
      setMessages((prev) => [...prev, { role: "agent", text: data.reply }]);
      setDealState({
        status: data.status,
        price: data.agreed_unit_price,
        qty: data.quantity,
      });
    } catch (err) {
      notifyError("Negotiation error: " + err.message);
    } finally {
      setChatLoading(false);
    }
  };

  const handlePlaceOrder = async (useNegotiatedSession = false) => {
    if (!activeProduct || buyingNow) return;
    setBuyingNow(true);
    notifyError("");

    const payload = useNegotiatedSession
      ? {
          product_id: activeProduct.id,
          quantity: dealState.qty || 1,
          negotiation_session_id: sessionId,
        }
      : {
          product_id: activeProduct.id,
          quantity: Math.max(1, Number(directQty) || 1),
        };

    try {
      const order = await apiRequest(
        "/orders",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        token
      );
      setOrders((prev) => [order, ...prev]);
      if (useNegotiatedSession) setSessionCheckedOut(true);
      notifySuccess(`Order ${order.order_id} confirmed for ₹${order.total_price_inr}!`);
      setBuyerTab("orders");
    } catch (err) {
      notifyError("Checkout failed: " + err.message);
    } finally {
      setBuyingNow(false);
    }
  };

  const handleTranslateOrder = async (ord, targetLang) => {
    const item = ord.item_details || {};
    setOrderBusy((prev) => ({ ...prev, [ord.order_id]: "translating" }));
    notifyError("");
    try {
      const res = await translateFields(
        {
          title: item.title || "",
          quality_grade: item.quality_grade || "",
          strengths: item.strengths || [],
          craft_heritage_story: item.craft_heritage_story || "",
        },
        targetLang
      );
      setOrderTranslations((prev) => ({ ...prev, [ord.order_id]: { ...res, lang: targetLang } }));
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setOrderBusy((prev) => ({ ...prev, [ord.order_id]: null }));
    }
  };

  const handleListenOrder = async (ord, targetLang) => {
    const item = ord.item_details || {};
    const existing = orderTranslations[ord.order_id];
    if (existing?.lang === targetLang && existing.translated_fields?.title) {
      const tf = existing.translated_fields;
      speakText(`${tf.title}. ${tf.quality_grade}. ${tf.craft_heritage_story}`, existing.speech_lang);
      return;
    }
    setOrderBusy((prev) => ({ ...prev, [ord.order_id]: "listening" }));
    notifyError("");
    try {
      const summary = `Order ${ord.order_id}: ${item.title}. Paid ₹${ord.total_price_inr} for ${ord.quantity} unit(s). Quality: ${item.quality_grade}. ${item.craft_heritage_story}`;
      const res = await translateText(summary, targetLang);
      speakText(stripMarkdown(res.translated_text), res.speech_lang);
    } catch (err) {
      notifyError("Listen error: " + err.message);
    } finally {
      setOrderBusy((prev) => ({ ...prev, [ord.order_id]: null }));
    }
  };

  const activeUnitPriceDirect = activeProduct
    ? directQty >= (activeProduct.min_bulk_qty || 5)
      ? activeProduct.wholesale_price_inr
      : activeProduct.retail_price_inr
    : 0;

  const displayDetails = detailTranslation?.translated_fields;

  return (
    <div className="space-y-6">
      {/* Buyer Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-stone-200 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setBuyerTab("explore")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              buyerTab === "explore" ? "bg-emerald-800 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {t.tabExplore} ({products.length})
          </button>
          <button
            onClick={() => {
              setBuyerTab("orders");
              loadOrders();
            }}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              buyerTab === "orders" ? "bg-emerald-800 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {t.tabOrders} ({orders.length})
          </button>
        </div>
        <span className="text-xs text-stone-500 px-2">
          {t.roleBuyerBadge}: <strong className="text-stone-800">@{user.username}</strong> ({user.user_id})
        </span>
      </div>

      {/* TAB 1: EXPLORE & BARGAIN */}
      {buyerTab === "explore" && (
        <div className="space-y-5">
          {/* Discovery Search Bar + Uploaded Photo Preview */}
          <div className="bg-white rounded-2xl border border-stone-200 p-3.5 shadow-sm space-y-3">
            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="text"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleVisualSearch()}
                className="flex-1 min-w-[200px] border border-stone-300 rounded-xl px-3.5 py-2 text-sm"
              />
              <label className="bg-stone-100 hover:bg-stone-200 border border-stone-300 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer">
                📷 {searchImage ? t.changeSearchPhoto : t.uploadSearchPhoto}
                <input
                  ref={searchFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePickSearchImage(e.target.files[0])}
                />
              </label>
              <button
                onClick={handleVisualSearch}
                disabled={searchLoading}
                className="bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-xs font-bold"
              >
                {searchLoading ? t.searchingBtn : t.findCraftsBtn}
              </button>
              {(searchQuery || searchImage || hasSearched) && (
                <button onClick={handleResetSearch} className="text-xs text-stone-600 hover:text-stone-900 underline px-2">
                  {t.showAllBtn}
                </button>
              )}
            </div>

            {products.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("ALL")}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      categoryFilter === "ALL"
                        ? "bg-emerald-800 text-white border-emerald-800"
                        : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                    }`}
                  >
                    {t.allCategories} ({products.length})
                  </button>
                  {categories.map((cat) => {
                    const active = categoryFilter.toLowerCase() === cat.value.toLowerCase();
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => setCategoryFilter(cat.value)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                          active
                            ? "bg-emerald-800 text-white border-emerald-800"
                            : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                        }`}
                      >
                        {cat.value} ({cat.count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-stone-500 font-semibold">{t.sortByLabel}:</span>
                  <select
                    aria-label={t.sortByLabel}
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="border border-stone-300 bg-white rounded-lg px-2.5 py-1.5 font-semibold text-stone-800"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {t[opt.key] || opt.fallback}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {searchImagePreview && (
              <div className="flex items-center gap-3 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                <img
                  src={searchImagePreview}
                  alt="Uploaded search reference"
                  className="w-16 h-16 rounded-lg object-cover border border-stone-300 shrink-0"
                />
                <div className="flex-1 min-w-0 text-xs">
                  <p className="font-bold text-stone-800">{t.uploadedSearchPhotoTitle}</p>
                  <p className="text-stone-500 truncate">{searchImage?.name || "Reference craft photo"}</p>
                </div>
                <button
                  type="button"
                  onClick={handleClearSearchImage}
                  className="text-xs font-semibold text-red-700 hover:underline px-2 py-1"
                >
                  {t.removeBtn}
                </button>
              </div>
            )}
          </div>

          {products.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
              {hasSearched ? (
                <>
                  {lastSearchedPhotoUrl && (
                    <img
                      src={lastSearchedPhotoUrl}
                      alt="Searched reference"
                      className="w-24 h-24 rounded-xl object-cover border border-stone-200 mx-auto"
                    />
                  )}
                  <h3 className="font-display text-lg font-bold text-stone-900">{t.noMatchFoundTitle}</h3>
                  <p className="text-sm text-stone-600">
                    {t.noMatchFoundTitle}
                    {lastSearchedQuery ? `: "${lastSearchedQuery}"` : ""}
                  </p>
                  <button
                    onClick={handleResetSearch}
                    className="bg-emerald-800 text-white px-5 py-2 rounded-xl text-xs font-bold"
                  >
                    {t.showAllCraftsBtn}
                  </button>
                </>
              ) : (
                <p className="text-sm text-stone-500">{t.noCraftsInMarketplace}</p>
              )}
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
              <p className="text-sm text-stone-600 font-medium">{t.noMatchingFilter}</p>
              <button
                type="button"
                onClick={() => setCategoryFilter("ALL")}
                className="bg-emerald-800 text-white px-5 py-2 rounded-xl text-xs font-bold"
              >
                {t.clearFilterBtn}
              </button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Left Catalog List */}
              <div className="lg:col-span-5 space-y-3">
                {visibleProducts.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => selectProduct(p)}
                    className={`w-full text-left bg-white rounded-2xl border p-3.5 shadow-sm flex gap-3.5 transition ${
                      activeProduct?.id === p.id
                        ? "border-emerald-700 ring-2 ring-emerald-700/15"
                        : "border-stone-200 hover:border-stone-300"
                    }`}
                  >
                    {p.image_data_url && (
                      <img
                        src={p.image_data_url}
                        alt={p.title}
                        className="w-20 h-20 rounded-xl object-cover border border-stone-200 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <h3 className="font-display font-bold text-stone-900 text-sm line-clamp-1">{p.title}</h3>
                        <span className="font-bold text-amber-900 text-sm shrink-0">₹{p.retail_price_inr}</span>
                      </div>
                      <p className="text-xs text-stone-500">
                        {p.craft_form} • {p.cluster_origin}
                      </p>
                      <p className="text-[11px] text-emerald-800 font-medium line-clamp-1">
                        {t.qualityGradeLabel}: {p.quality_grade || "Handcrafted Verified"}
                      </p>
                      <p className="text-[11px] text-stone-400">
                        {t.bulkLabel} {p.min_bulk_qty}+ @ ₹{p.wholesale_price_inr}
                        {p.seller_username ? ` • @${p.seller_username}` : ""}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              {/* Right Selected Product Details & Negotiation Chat */}
              {activeProduct && (
                <div className="lg:col-span-7 space-y-5">
                  <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                      <div className="flex gap-3.5 items-center">
                        {activeProduct.image_data_url && (
                          <img
                            src={activeProduct.image_data_url}
                            alt={displayDetails?.title || activeProduct.title}
                            className="w-20 h-20 rounded-xl object-cover border"
                          />
                        )}
                        <div>
                          <h2 className="font-display text-xl font-bold text-stone-900">
                            {displayDetails?.title || activeProduct.title}
                          </h2>
                          {activeProduct.local_title && (
                            <p className="text-xs text-stone-500">{activeProduct.local_title}</p>
                          )}
                          <p className="text-xs text-stone-600 mt-0.5">
                            {activeProduct.craft_form} • {activeProduct.cluster_origin} • {activeProduct.ondc_category}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="inline-block bg-amber-100 text-amber-900 px-3 py-1 rounded-full font-bold text-sm">
                          ₹{activeProduct.retail_price_inr}
                        </span>
                        {activeProduct.gi_tag_eligible && (
                          <p className="text-[11px] text-emerald-700 font-semibold mt-1">✓ GI-Tag</p>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-stone-700 leading-relaxed">
                      {displayDetails?.craft_heritage_story || activeProduct.craft_heritage_story}
                    </p>

                    <div className="grid sm:grid-cols-2 gap-2.5 text-xs bg-stone-50 p-3 rounded-xl border border-stone-200">
                      <div>
                        <span className="text-stone-400 block">{t.qualityGradeLabel}</span>
                        <strong className="text-stone-800">
                          {displayDetails?.quality_grade || activeProduct.quality_grade || "Handcrafted Verified"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">{t.materialDimensionsLabel}</span>
                        <strong className="text-stone-800">
                          {activeProduct.material} ({activeProduct.dimensions_or_size})
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(displayDetails?.strengths || activeProduct.strengths || activeProduct.bullet_highlights || []).map(
                        (st, idx) => (
                          <span
                            key={idx}
                            className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-2.5 py-0.5 rounded-full text-xs font-medium"
                          >
                            + {st}
                          </span>
                        )
                      )}
                    </div>

                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                      <LanguageActionBar
                        compact
                        targetLanguage={detailLang}
                        onChangeTargetLanguage={setDetailLang}
                        onTranslate={handleTranslateProductDetails}
                        onListen={handleListenProductDetails}
                        translating={detailBusy === "translating"}
                        listening={detailBusy === "listening"}
                        hasTranslation={Boolean(displayDetails)}
                        onResetOriginal={() => setDetailTranslation(null)}
                      />
                    </div>

                    <div className="border-t border-stone-200 pt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-stone-700">{t.qtyLabel}</span>
                        <input
                          type="number"
                          min="1"
                          value={directQty}
                          onChange={(e) => setDirectQty(Math.max(1, Number(e.target.value) || 1))}
                          className="w-16 border border-stone-300 rounded-lg px-2 py-1 text-center font-semibold"
                        />
                        <span className="text-stone-500">
                          {t.totalLabel} <strong className="text-stone-900">₹{activeUnitPriceDirect * directQty}</strong>
                          {directQty >= (activeProduct.min_bulk_qty || 5) && ` (${t.bulkLabel})`}
                        </span>
                      </div>
                      <button
                        onClick={() => handlePlaceOrder(false)}
                        disabled={buyingNow}
                        className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm"
                      >
                        {buyingNow ? "..." : t.buyNowBtn}
                      </button>
                    </div>
                  </div>

                  {/* Negotiation Chat Card */}
                  <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden flex flex-col">
                    <div className="bg-stone-900 text-white px-4 py-2.5 flex flex-wrap justify-between items-center gap-2 text-xs">
                      <span className="font-bold">{t.negotiationHeader}</span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={chatCustomMode ? "__custom__" : chatLang}
                          onChange={(e) => {
                            if (e.target.value === "__custom__") {
                              setChatCustomMode(true);
                              if (!chatCustomLang) setChatCustomLang("Spanish");
                            } else {
                              setChatCustomMode(false);
                              setChatLang(e.target.value);
                            }
                          }}
                          className="bg-stone-800 text-stone-100 border border-stone-700 rounded px-2 py-0.5 text-[11px]"
                        >
                          {TRANSLATE_TARGETS.map((tgt) => (
                            <option key={tgt.value} value={tgt.value}>
                              {tgt.value}
                            </option>
                          ))}
                          <option value="__custom__">Other...</option>
                        </select>
                        {chatCustomMode && (
                          <input
                            type="text"
                            placeholder="Language..."
                            value={chatCustomLang}
                            onChange={(e) => setChatCustomLang(e.target.value)}
                            className="bg-stone-800 text-stone-100 border border-stone-700 rounded px-2 py-0.5 text-[11px] w-20"
                          />
                        )}
                      </div>
                    </div>

                    {dealState.status === "accepted" && (
                      <div className="bg-emerald-50 border-b border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-emerald-900">
                          🎉 {dealState.qty} × ₹{dealState.price} = ₹{dealState.price * dealState.qty}
                        </span>
                        <button
                          onClick={() => handlePlaceOrder(true)}
                          disabled={buyingNow || sessionCheckedOut}
                          className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-3.5 py-1.5 rounded-lg font-bold"
                        >
                          {sessionCheckedOut ? t.purchasedBtn : buyingNow ? "..." : t.completePurchaseBtn}
                        </button>
                      </div>
                    )}

                    {dealState.status === "escalated" && (
                      <div className="bg-blue-50 border-b border-blue-200 text-blue-900 p-2.5 text-center text-xs font-bold">
                        🤝 Forwarded to master artisan for approval
                      </div>
                    )}

                    <div className="p-4 space-y-2.5 max-h-80 overflow-y-auto bg-[#FAF7F2]">
                      {messages.map((m, idx) => {
                        const trMsg = msgTranslations[idx];
                        const busy = msgBusy[idx];
                        return (
                          <div
                            key={idx}
                            className={`max-w-[85%] p-3 rounded-2xl text-sm space-y-1.5 ${
                              m.role === "buyer"
                                ? "ml-auto bg-amber-800 text-white"
                                : "mr-auto bg-white border border-stone-200 text-stone-800 shadow-sm"
                            }`}
                          >
                            <p>{stripMarkdown(trMsg?.translated_text || m.text)}</p>
                            {m.role === "agent" && (
                              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-100 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => handleTranslateMessage(idx, m.text)}
                                  disabled={busy === "translating"}
                                  className="text-amber-800 hover:underline font-semibold"
                                >
                                  {busy === "translating" ? "..." : `🌐 ${activeChatTargetLang}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleListenMessage(idx, m.text)}
                                  disabled={busy === "listening"}
                                  className="text-stone-600 hover:underline font-semibold"
                                >
                                  {busy === "listening" ? "🔊..." : "🔊 Listen"}
                                </button>
                                {isSpeaking && (
                                  <button
                                    type="button"
                                    onClick={stopSpeaking}
                                    className="text-red-600 hover:underline font-semibold"
                                  >
                                    ⏹ Stop
                                  </button>
                                )}
                                {trMsg && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMsgTranslations((prev) => {
                                        const next = { ...prev };
                                        delete next[idx];
                                        return next;
                                      })
                                    }
                                    className="text-stone-400 hover:text-stone-700 underline"
                                  >
                                    Original
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {chatLoading && (
                        <div className="mr-auto bg-white border border-stone-200 text-stone-500 px-3 py-2 rounded-2xl text-xs italic animate-pulse">
                          ...
                        </div>
                      )}
                    </div>

                    <div className="p-3 border-t border-stone-200 bg-white flex gap-2">
                      <input
                        type="text"
                        placeholder={t.chatPlaceholder}
                        value={chatInput}
                        disabled={chatLoading}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSendOffer()}
                        className="flex-1 border border-stone-300 rounded-full px-4 py-2 text-sm disabled:bg-stone-100"
                      />
                      <button
                        onClick={handleSendOffer}
                        disabled={chatLoading}
                        className="bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white px-5 py-2 rounded-full text-sm font-bold"
                      >
                        {chatLoading ? "..." : t.sendBtn}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY ORDERS */}
      {buyerTab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-900">{t.purchaseHistoryTitle}</h2>
              <p className="text-xs text-stone-500">{t.purchaseHistorySub}</p>
            </div>
            <button
              onClick={loadOrders}
              disabled={loadingOrders}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-stone-300 bg-white"
            >
              {loadingOrders ? "..." : t.refreshOrdersBtn}
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
              <p className="text-stone-600 text-sm">{t.noOrdersYet}</p>
              <button
                onClick={() => setBuyerTab("explore")}
                className="bg-emerald-800 text-white px-5 py-2.5 rounded-xl text-sm font-bold"
              >
                {t.exploreCraftsBtn}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((ord) => {
                const item = ord.item_details || {};
                const tr = orderTranslations[ord.order_id]?.translated_fields;
                const displayTitle = tr?.title || item.title;
                const displayQuality = tr?.quality_grade || item.quality_grade;
                const displayStory = tr?.craft_heritage_story || item.craft_heritage_story;
                const displayStrengths = tr?.strengths || item.strengths || [];
                const ordLang = orderLangs[ord.order_id] || defaultTargetLanguage;
                const ordBusy = orderBusy[ord.order_id];
                const savedPerUnit = Math.max(
                  0,
                  (item.listed_retail_price_inr || ord.unit_price_inr) - ord.unit_price_inr
                );

                return (
                  <div key={ord.order_id} className="bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900">{ord.order_id}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-semibold ${
                            ord.purchase_type === "negotiated"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {ord.purchase_type}
                        </span>
                      </div>
                      <span className="text-stone-500">{new Date(ord.created_at).toLocaleString()}</span>
                    </div>

                    <div className="grid md:grid-cols-12 gap-4 items-start">
                      <div className="md:col-span-8 flex gap-4">
                        {item.image_data_url && (
                          <img
                            src={item.image_data_url}
                            alt={displayTitle}
                            className="w-24 h-24 rounded-xl object-cover border border-stone-200 shrink-0"
                          />
                        )}
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <h3 className="font-display font-bold text-stone-900 text-lg leading-snug">{displayTitle}</h3>
                          {item.local_title && <p className="text-xs text-stone-500">{item.local_title}</p>}
                          <p className="text-xs text-stone-600">
                            <strong>{t.craftLabel}:</strong> {item.craft_form} • <strong>{t.originLabel}:</strong>{" "}
                            {item.cluster_origin} • <strong>{t.categoryLabel}:</strong> {item.ondc_category}
                          </p>
                          <p className="text-xs text-stone-600">
                            <strong>{t.materialLabel}:</strong> {item.material} • <strong>{t.dimensionsLabel}:</strong>{" "}
                            {item.dimensions_or_size}
                          </p>
                          <p className="text-xs text-emerald-800">
                            <strong>{t.qualityGradeLabel}:</strong> {displayQuality}
                          </p>
                          <p className="text-xs text-stone-500">
                            <strong>{t.sellerLabel}:</strong> @{item.seller_username || "KalaSetu Artisan"}
                            {item.gi_tag_eligible ? " • ✓ GI-Tag" : ""}
                          </p>
                          <p className="text-xs text-stone-600 pt-1">{displayStory}</p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {displayStrengths.map((st, idx) => (
                              <span
                                key={idx}
                                className="bg-stone-100 text-stone-700 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                              >
                                + {st}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-4 bg-stone-50 rounded-xl border border-stone-200 p-3.5 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-stone-500">{t.unitPricePaid}</span>
                          <strong>₹{ord.unit_price_inr}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-500">{t.listedRetailPrice}</span>
                          <span>₹{item.listed_retail_price_inr}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-stone-500">{t.quantityLabel}</span>
                          <strong>{ord.quantity}</strong>
                        </div>
                        {savedPerUnit > 0 && (
                          <div className="flex justify-between text-emerald-700 font-semibold">
                            <span>{t.savingsLabel}</span>
                            <span>₹{(savedPerUnit * ord.quantity).toFixed(0)}</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-stone-900">
                          <span>{t.totalPaidLabel}</span>
                          <span>₹{ord.total_price_inr}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                      <LanguageActionBar
                        compact
                        targetLanguage={ordLang}
                        onChangeTargetLanguage={(lang) => setOrderLangs((prev) => ({ ...prev, [ord.order_id]: lang }))}
                        onTranslate={(lang) => handleTranslateOrder(ord, lang)}
                        onListen={(lang) => handleListenOrder(ord, lang)}
                        translating={ordBusy === "translating"}
                        listening={ordBusy === "listening"}
                        hasTranslation={Boolean(tr)}
                        onResetOriginal={() =>
                          setOrderTranslations((prev) => {
                            const next = { ...prev };
                            delete next[ord.order_id];
                            return next;
                          })
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
