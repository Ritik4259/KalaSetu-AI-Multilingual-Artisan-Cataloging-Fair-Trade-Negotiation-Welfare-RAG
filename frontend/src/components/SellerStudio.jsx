import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  apiRequest,
  extractCategories,
  filterAndSortProducts,
  inferSpeechLang,
  SORT_OPTIONS,
  stripMarkdown,
  TTS_LANGUAGES,
} from "../api";
import LanguageActionBar from "./LanguageActionBar";

const PLATFORM_GUIDES = [
  {
    name: "ONDC Seller Apps",
    tag: "Zero Listing Fee",
    desc: "Reach Paytm, Mystore & Craftsvilla shoppers nationwide with doorstep logistics.",
  },
  {
    name: "Amazon Karigar",
    tag: "Artisan Spotlight",
    desc: "Dedicated handicraft storefront with cataloging support and pan-India shipping.",
  },
  {
    name: "Flipkart Samarth",
    tag: "Lower Commissions",
    desc: "Special onboarding for SHGs, weavers, and rural craft clusters.",
  },
  {
    name: "Meesho & WhatsApp",
    tag: "Social Commerce",
    desc: "Share short craft-making reels and repeat catalog links directly to buyers.",
  },
  {
    name: "GoCoop & Emporiums",
    tag: "Curated Handloom",
    desc: "High-trust craft collectives and state emporium exhibitions for premium buyers.",
  },
  {
    name: "Etsy & Export",
    tag: "Global Margins",
    desc: "Command 2x-3x margins globally using GI tags and export-safe eco packaging.",
  },
];

function buildOndcCatalogPayload(product) {
  if (!product) return null;
  return {
    context: {
      domain: "ONDC:RET12",
      country: "IND",
      city: "std:011",
      action: "on_search",
      core_version: "1.2.0",
    },
    message: {
      catalog: {
        "bpp/descriptor": {
          name: "KalaSetu Artisan Collective",
          short_desc: "Direct-from-artisan GI & handcrafted heritage crafts",
        },
        "bpp/providers": [
          {
            id: `artisan_${product.id}`,
            descriptor: {
              name: product.cluster_origin,
              short_desc: product.craft_form,
            },
            items: [
              {
                id: product.id,
                descriptor: {
                  name: product.title,
                  local_name: product.local_title,
                  short_desc: product.craft_heritage_story,
                  quality_grade: product.quality_grade,
                  strengths: product.strengths || product.bullet_highlights || [],
                },
                category_id: product.ondc_category,
                price: {
                  currency: "INR",
                  value: String(product.retail_price_inr),
                  maximum_value: String(product.retail_price_inr),
                },
                quantity: {
                  available: { count: 25 },
                  unitized: { measure: { unit: "unit", value: "1" } },
                },
                tags: [
                  {
                    code: "craft_provenance",
                    list: [
                      { code: "craft_form", value: product.craft_form },
                      { code: "cluster_origin", value: product.cluster_origin },
                      { code: "material", value: product.material },
                      { code: "dimensions", value: product.dimensions_or_size },
                      { code: "quality_grade", value: product.quality_grade || "" },
                      { code: "gi_tag_eligible", value: String(Boolean(product.gi_tag_eligible)) },
                    ],
                  },
                  {
                    code: "wholesale_tier",
                    list: [
                      { code: "min_bulk_qty", value: String(product.min_bulk_qty) },
                      { code: "wholesale_price_inr", value: String(product.wholesale_price_inr) },
                    ],
                  },
                ],
                seo_tags: product.seo_tags || [],
              },
            ],
          },
        ],
      },
    },
  };
}

export default function SellerStudio({
  token,
  user,
  t,
  defaultTargetLanguage = "Hindi",
  speakText,
  notifyError,
  notifySuccess,
}) {
  const [sellerTab, setSellerTab] = useState("create"); // create | listings | help
  const [listingMode, setListingMode] = useState("quick"); // quick | detailed
  const [myProducts, setMyProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [listingCategory, setListingCategory] = useState("ALL");
  const [listingSort, setListingSort] = useState("relevance");
  const listingCategories = useMemo(() => extractCategories(myProducts), [myProducts]);
  const visibleMyProducts = useMemo(
    () => filterAndSortProducts(myProducts, listingCategory, listingSort),
    [myProducts, listingCategory, listingSort]
  );

  // Shared photo state
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);

  // Quick Single-Input Mode states + Voice Transcript
  const [textNote, setTextNote] = useState("");
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [transcriptLang, setTranscriptLang] = useState(defaultTargetLanguage);
  const [translatingTranscript, setTranslatingTranscript] = useState(false);
  const [translatedTranscript, setTranslatedTranscript] = useState(null);

  const [quickLoading, setQuickLoading] = useState(false);
  const [incompleteResult, setIncompleteResult] = useState(null);
  const [translateTarget, setTranslateTarget] = useState(defaultTargetLanguage);
  const [translatingGuidance, setTranslatingGuidance] = useState(false);
  const [translatedGuidance, setTranslatedGuidance] = useState(null);

  // Newly generated listing output shown directly in Create Listing (with translate + listen)
  const [lastCreatedProduct, setLastCreatedProduct] = useState(null);
  const [createdCardLang, setCreatedCardLang] = useState(defaultTargetLanguage);
  const [createdTranslation, setCreatedTranslation] = useState(null);
  const [translatingCreated, setTranslatingCreated] = useState(false);

  const mediaRecorderRef = useRef(null);

  // Detailed Field-by-Field Mode states
  const [detailedForm, setDetailedForm] = useState({
    title: "",
    retail_price_inr: "",
    min_walkaway_price_inr: "",
    wholesale_price_inr: "",
    min_bulk_qty: "5",
    quality_grade: "",
    strengths: "",
    craft_form: "",
    cluster_origin: "",
    material: "",
    dimensions_or_size: "",
    ondc_category: "Home & Decor",
    gi_tag_eligible: false,
    detected_language: "hi-IN",
    craft_heritage_story: "",
    local_title: "",
    artisan_confirmation_script: "",
  });
  const [enriching, setEnriching] = useState(false);
  const [publishingManual, setPublishingManual] = useState(false);
  const [storyLang, setStoryLang] = useState(defaultTargetLanguage);
  const [translatedStory, setTranslatedStory] = useState(null);
  const [translatingStory, setTranslatingStory] = useState(false);

  // My Listings: inline price editor, ONDC export, per-card translate + listen
  const [editingId, setEditingId] = useState(null);
  const [priceDraft, setPriceDraft] = useState({
    retail_price_inr: "",
    min_walkaway_price_inr: "",
    wholesale_price_inr: "",
  });
  const [savingPrices, setSavingPrices] = useState(false);
  const [ondcProduct, setOndcProduct] = useState(null);
  const [ondcCopied, setOndcCopied] = useState(false);
  const [cardLangs, setCardLangs] = useState({});
  const [cardTranslations, setCardTranslations] = useState({});
  const [cardBusy, setCardBusy] = useState({});

  // Seller Help Hub states
  const [helpSubTab, setHelpSubTab] = useState("schemes"); // schemes | growth
  const [schemeQuery, setSchemeQuery] = useState("");
  const [schemeAnswer, setSchemeAnswer] = useState(null);
  const [schemeLoading, setSchemeLoading] = useState(false);
  const [schemeLang, setSchemeLang] = useState(defaultTargetLanguage);
  const [translatedScheme, setTranslatedScheme] = useState(null);
  const [translatingScheme, setTranslatingScheme] = useState(false);

  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfUploadStatus, setPdfUploadStatus] = useState(null);
  const pdfInputRef = useRef(null);

  const [growthQuery, setGrowthQuery] = useState("");
  const [growthAnswer, setGrowthAnswer] = useState(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [growthLang, setGrowthLang] = useState(defaultTargetLanguage);
  const [translatedGrowth, setTranslatedGrowth] = useState(null);
  const [translatingGrowth, setTranslatingGrowth] = useState(false);

  useEffect(() => {
    setTranscriptLang(defaultTargetLanguage);
    setTranslateTarget(defaultTargetLanguage);
    setCreatedCardLang(defaultTargetLanguage);
    setStoryLang(defaultTargetLanguage);
    setSchemeLang(defaultTargetLanguage);
    setGrowthLang(defaultTargetLanguage);
  }, [defaultTargetLanguage]);

  const loadMyProducts = async () => {
    setLoadingProducts(true);
    try {
      const data = await apiRequest("/seller/products", {}, token);
      setMyProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      notifyError(err.message);
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadMyProducts();
  }, [token]);

  const handleImagePick = (file) => {
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const transcribeBlobNow = async (blob) => {
    if (!blob) return;
    setTranscribingVoice(true);
    setTranslatedTranscript(null);
    notifyError("");
    const formData = new FormData();
    formData.append("audio", blob, "voice.webm");
    try {
      const data = await apiRequest("/catalog/transcribe", { method: "POST", body: formData }, token);
      setVoiceTranscript(data.transcript || "");
    } catch (err) {
      notifyError("Voice transcription note: " + err.message);
    } finally {
      setTranscribingVoice(false);
    }
  };

  const toggleRecording = async () => {
    notifyError("");
    if (!recording) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: "audio/webm" });
          setAudioBlob(blob);
          stream.getTracks().forEach((t) => t.stop());
          transcribeBlobNow(blob);
        };
        recorder.start();
        mediaRecorderRef.current = recorder;
        setRecording(true);
      } catch (err) {
        notifyError("Microphone access unavailable: " + err.message);
      }
    } else {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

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

  const translateProductFields = async (product, targetLanguage) => {
    return apiRequest(
      "/translate/fields",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_language: targetLanguage,
          fields: {
            title: product.title,
            quality_grade: product.quality_grade || "Handcrafted Verified",
            strengths: product.strengths || product.bullet_highlights || [],
            craft_heritage_story: product.craft_heritage_story || "",
            artisan_confirmation_script: product.artisan_confirmation_script || "",
          },
        }),
      },
      token
    );
  };

  const handleQuickSubmit = async () => {
    if (!imageFile) {
      notifyError("Please upload a craft photo first.");
      return;
    }
    notifyError("");
    setIncompleteResult(null);
    setTranslatedGuidance(null);
    setLastCreatedProduct(null);
    setCreatedTranslation(null);
    setQuickLoading(true);

    const formData = new FormData();
    formData.append("image", imageFile);
    if (voiceTranscript.trim()) {
      formData.append("transcript_override", voiceTranscript.trim());
    } else if (audioBlob) {
      formData.append("audio", audioBlob, "voice.webm");
    }
    if (textNote.trim()) formData.append("text_note", textNote.trim());

    try {
      const res = await apiRequest("/catalog/generate", { method: "POST", body: formData }, token);
      if (res.status === "incomplete") {
        setIncompleteResult(res);
        if (res.transcribed_voice_note && !voiceTranscript.trim()) {
          setVoiceTranscript(res.transcribed_voice_note);
        }
        return;
      }

      if (res.transcribed_voice_note && !voiceTranscript.trim()) {
        setVoiceTranscript(res.transcribed_voice_note);
      }
      setMyProducts((prev) => [res, ...prev.filter((p) => p.id !== res.id)]);
      setLastCreatedProduct(res);
      const lang = res.detected_language || inferSpeechLang(res.artisan_confirmation_script);
      speakText(res.artisan_confirmation_script, lang);
      notifySuccess(`Published "${res.title}"!`);
    } catch (err) {
      notifyError("Listing error: " + err.message);
    } finally {
      setQuickLoading(false);
    }
  };

  const handleTranslateTranscript = async (targetLang) => {
    if (!voiceTranscript.trim()) return;
    setTranslatingTranscript(true);
    notifyError("");
    try {
      const res = await translateText(voiceTranscript, targetLang);
      setTranslatedTranscript(res);
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setTranslatingTranscript(false);
    }
  };

  const handleListenTranscript = async (targetLang) => {
    if (!voiceTranscript.trim()) return;
    if (translatedTranscript) {
      speakText(translatedTranscript.translated_text, translatedTranscript.speech_lang);
      return;
    }
    setTranslatingTranscript(true);
    try {
      const res = await translateText(voiceTranscript, targetLang);
      setTranslatedTranscript(res);
      speakText(res.translated_text, res.speech_lang);
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setTranslatingTranscript(false);
    }
  };

  const handleTranslateGuidance = async (targetLang) => {
    if (!incompleteResult?.guidance_message) return;
    setTranslatingGuidance(true);
    notifyError("");
    try {
      const res = await translateText(incompleteResult.guidance_message, targetLang);
      setTranslatedGuidance(res);
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setTranslatingGuidance(false);
    }
  };

  const handleTranslateCreatedCard = async (targetLang) => {
    if (!lastCreatedProduct) return;
    setTranslatingCreated(true);
    notifyError("");
    try {
      const res = await translateProductFields(lastCreatedProduct, targetLang);
      setCreatedTranslation({ ...res, lang: targetLang });
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setTranslatingCreated(false);
    }
  };

  const handleListenCreatedCard = async (targetLang) => {
    if (!lastCreatedProduct) return;
    if (createdTranslation?.lang === targetLang && createdTranslation.translated_fields?.artisan_confirmation_script) {
      speakText(createdTranslation.translated_fields.artisan_confirmation_script, createdTranslation.speech_lang);
      return;
    }
    setTranslatingCreated(true);
    try {
      const res = await translateProductFields(lastCreatedProduct, targetLang);
      setCreatedTranslation({ ...res, lang: targetLang });
      const speechText =
        res.translated_fields?.artisan_confirmation_script || res.translated_fields?.craft_heritage_story;
      speakText(speechText, res.speech_lang);
    } catch (err) {
      notifyError("Listen error: " + err.message);
    } finally {
      setTranslatingCreated(false);
    }
  };

  const switchToDetailedWithPartial = () => {
    const p = incompleteResult?.partial_data || {};
    const retail = p.retail_price_inr ? String(p.retail_price_inr) : "";
    const floor = p.min_walkaway_price_inr
      ? String(p.min_walkaway_price_inr)
      : retail
      ? String(Math.round(Number(retail) * 0.85))
      : "";
    const wholesale = p.wholesale_price_inr
      ? String(p.wholesale_price_inr)
      : retail
      ? String(Math.round(Number(retail) * 0.8))
      : "";

    setDetailedForm((prev) => ({
      ...prev,
      title: p.title || prev.title,
      retail_price_inr: retail || prev.retail_price_inr,
      min_walkaway_price_inr: floor || prev.min_walkaway_price_inr,
      wholesale_price_inr: wholesale || prev.wholesale_price_inr,
      quality_grade: p.quality_grade || prev.quality_grade,
      strengths: Array.isArray(p.strengths) && p.strengths.length > 0 ? p.strengths.join(", ") : prev.strengths,
      craft_form: p.craft_form || prev.craft_form,
      cluster_origin: p.cluster_origin || prev.cluster_origin,
      material: p.material || prev.material,
      dimensions_or_size: p.dimensions_or_size || prev.dimensions_or_size,
      craft_heritage_story: p.craft_heritage_story || prev.craft_heritage_story,
    }));
    setListingMode("detailed");
  };

  const detailedChecks = {
    name: detailedForm.title.trim().length > 0,
    price:
      Number(detailedForm.retail_price_inr) > 0 &&
      Number(detailedForm.min_walkaway_price_inr) > 0 &&
      Number(detailedForm.wholesale_price_inr) > 0 &&
      Number(detailedForm.wholesale_price_inr) <= Number(detailedForm.min_walkaway_price_inr) &&
      Number(detailedForm.min_walkaway_price_inr) <= Number(detailedForm.retail_price_inr),
    quality: detailedForm.quality_grade.trim().length > 0,
    strengths:
      detailedForm.strengths
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean).length > 0,
  };

  const handleEnrichDetailed = async () => {
    if (!imageFile || !detailedChecks.name || !detailedChecks.quality || !detailedChecks.strengths) {
      notifyError("Upload a photo and fill Name, Quality, Strengths, and Retail Price before generating story.");
      return;
    }
    setEnriching(true);
    setTranslatedStory(null);
    notifyError("");
    const formData = new FormData();
    formData.append("image", imageFile);
    formData.append("title", detailedForm.title);
    formData.append("craft_form", detailedForm.craft_form || "Traditional Handcraft");
    formData.append("cluster_origin", detailedForm.cluster_origin || "India Craft Cluster");
    formData.append("material", detailedForm.material || "Natural craft materials");
    formData.append("quality_grade", detailedForm.quality_grade);
    formData.append("strengths", detailedForm.strengths);
    formData.append("retail_price_inr", String(Number(detailedForm.retail_price_inr) || 1000));
    formData.append("detected_language", detailedForm.detected_language);

    try {
      const data = await apiRequest("/products/enrich", { method: "POST", body: formData }, token);
      setDetailedForm((prev) => ({
        ...prev,
        local_title: data.local_title || prev.local_title,
        craft_heritage_story: data.craft_heritage_story || prev.craft_heritage_story,
        artisan_confirmation_script: data.artisan_confirmation_script || prev.artisan_confirmation_script,
      }));
    } catch (err) {
      notifyError(err.message);
    } finally {
      setEnriching(false);
    }
  };

  const handleManualPublish = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      notifyError("Please upload a craft photo.");
      return;
    }
    if (!detailedChecks.name || !detailedChecks.price || !detailedChecks.quality || !detailedChecks.strengths) {
      notifyError(
        "Please complete all 4 common checks: Product Name, valid Price hierarchy (Bulk <= Floor <= List), Quality, and Strengths."
      );
      return;
    }

    setPublishingManual(true);
    setLastCreatedProduct(null);
    setCreatedTranslation(null);
    notifyError("");
    const formData = new FormData();
    formData.append("image", imageFile);
    Object.entries(detailedForm).forEach(([k, v]) => {
      formData.append(k, String(v));
    });

    try {
      const saved = await apiRequest("/products/manual", { method: "POST", body: formData }, token);
      setMyProducts((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setLastCreatedProduct(saved);
      speakText(saved.artisan_confirmation_script, saved.detected_language || "hi-IN");
      notifySuccess(`Published "${saved.title}"!`);
    } catch (err) {
      notifyError("Publish failed: " + err.message);
    } finally {
      setPublishingManual(false);
    }
  };

  const handleSaveInlinePrices = async (productId) => {
    const retail = Number(priceDraft.retail_price_inr);
    const floor = Number(priceDraft.min_walkaway_price_inr);
    const wholesale = Number(priceDraft.wholesale_price_inr);
    if (!retail || !floor || !wholesale || wholesale > floor || floor > retail) {
      notifyError("Ensure Bulk <= Floor Guard <= List Price and all values are positive.");
      return;
    }
    setSavingPrices(true);
    notifyError("");
    try {
      const updated = await apiRequest(
        `/products/${productId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            retail_price_inr: retail,
            min_walkaway_price_inr: floor,
            wholesale_price_inr: wholesale,
          }),
        },
        token
      );
      setMyProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingId(null);
      notifySuccess("Updated Fair-Trade pricing tiers.");
    } catch (err) {
      notifyError(err.message);
    } finally {
      setSavingPrices(false);
    }
  };

  const handleTranslateListingCard = async (prod, targetLang) => {
    setCardBusy((prev) => ({ ...prev, [prod.id]: "translating" }));
    notifyError("");
    try {
      const res = await translateProductFields(prod, targetLang);
      setCardTranslations((prev) => ({ ...prev, [prod.id]: { ...res, lang: targetLang } }));
    } catch (err) {
      notifyError("Translation error: " + err.message);
    } finally {
      setCardBusy((prev) => ({ ...prev, [prod.id]: null }));
    }
  };

  const handleListenListingCard = async (prod, targetLang) => {
    const existing = cardTranslations[prod.id];
    if (existing?.lang === targetLang && existing.translated_fields?.artisan_confirmation_script) {
      speakText(existing.translated_fields.artisan_confirmation_script, existing.speech_lang);
      return;
    }
    setCardBusy((prev) => ({ ...prev, [prod.id]: "listening" }));
    notifyError("");
    try {
      const summaryScript =
        prod.artisan_confirmation_script ||
        `${prod.title}. Price ₹${prod.retail_price_inr}. Quality: ${prod.quality_grade}.`;
      const res = await translateText(summaryScript, targetLang);
      speakText(res.translated_text, res.speech_lang);
    } catch (err) {
      notifyError("Voice translation error: " + err.message);
    } finally {
      setCardBusy((prev) => ({ ...prev, [prod.id]: null }));
    }
  };

  const handleAskScheme = async (customQuery) => {
    const q = (customQuery ?? schemeQuery).trim();
    if (!q || schemeLoading) return;
    if (customQuery) setSchemeQuery(customQuery);
    notifyError("");
    setTranslatedScheme(null);
    setSchemeLoading(true);
    try {
      const data = await apiRequest(`/schemes/ask?q=${encodeURIComponent(q)}`, {}, token);
      setSchemeAnswer({ ...data, answer: stripMarkdown(data.answer) });
    } catch (err) {
      notifyError("Scheme Q&A error: " + err.message);
    } finally {
      setSchemeLoading(false);
    }
  };

  const handleUploadPdf = async () => {
    if (!pdfTitle.trim() || !pdfFile || pdfUploading) {
      notifyError("Enter a document title and choose a PDF file.");
      return;
    }
    notifyError("");
    setPdfUploading(true);
    setPdfUploadStatus(null);
    const formData = new FormData();
    formData.append("title", pdfTitle.trim());
    formData.append("file", pdfFile);
    try {
      const data = await apiRequest("/schemes/upload-pdf", { method: "POST", body: formData }, token);
      setPdfUploadStatus(data);
      setPdfTitle("");
      setPdfFile(null);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    } catch (err) {
      notifyError("PDF upload error: " + err.message);
    } finally {
      setPdfUploading(false);
    }
  };

  const handleAskGrowth = async (customQuery) => {
    const q = (customQuery ?? growthQuery).trim();
    if (!q || growthLoading) return;
    if (customQuery) setGrowthQuery(customQuery);
    notifyError("");
    setTranslatedGrowth(null);
    setGrowthLoading(true);
    try {
      const data = await apiRequest(`/help/growth?q=${encodeURIComponent(q)}`, {}, token);
      setGrowthAnswer({ ...data, answer: stripMarkdown(data.answer) });
    } catch (err) {
      notifyError("Growth mentor error: " + err.message);
    } finally {
      setGrowthLoading(false);
    }
  };

  const ondcPayload = ondcProduct ? buildOndcCatalogPayload(ondcProduct) : null;

  return (
    <div className="space-y-6">
      {/* Seller Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-stone-200 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSellerTab("create")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              sellerTab === "create" ? "bg-amber-800 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {t.tabCreateListing}
          </button>
          <button
            onClick={() => setSellerTab("listings")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              sellerTab === "listings" ? "bg-amber-800 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {t.tabMyListings} ({myProducts.length})
          </button>
          <button
            onClick={() => setSellerTab("help")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              sellerTab === "help" ? "bg-amber-800 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {t.tabHelpHub}
          </button>
        </div>
        <span className="text-xs text-stone-500 px-2">
          {t.loggedInAs} <strong className="text-stone-800">@{user.username}</strong> ({user.user_id})
        </span>
      </div>

      {/* TAB 1: CREATE LISTING (DUAL METHODS) */}
      {sellerTab === "create" && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left: Photo & Mode Switcher */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-stone-900">{t.listProductHeading}</h2>
                <p className="text-xs text-stone-500 mt-1">{t.listProductChecksNote}</p>
              </div>

              <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setListingMode("quick")}
                  className={`py-2 px-3 rounded-lg transition ${
                    listingMode === "quick" ? "bg-white text-amber-900 shadow-sm" : "text-stone-600"
                  }`}
                >
                  {t.quickModeBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setListingMode("detailed")}
                  className={`py-2 px-3 rounded-lg transition ${
                    listingMode === "detailed" ? "bg-white text-amber-900 shadow-sm" : "text-stone-600"
                  }`}
                >
                  {t.detailedModeBtn}
                </button>
              </div>

              <label className="block border-2 border-dashed border-amber-300 hover:border-amber-500 rounded-2xl p-5 text-center bg-amber-50/50 cursor-pointer transition">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImagePick(e.target.files[0])}
                />
                {imagePreview ? (
                  <div className="space-y-2">
                    <img src={imagePreview} alt="Craft preview" className="h-52 w-full object-cover rounded-xl shadow-sm" />
                    <p className="text-xs font-medium text-amber-800">{t.replacePhoto}</p>
                  </div>
                ) : (
                  <div className="py-6 space-y-1.5">
                    <p className="text-2xl">📸</p>
                    <p className="text-sm font-semibold text-amber-900">{t.uploadPhotoTitle}</p>
                    <p className="text-xs text-stone-500">{t.uploadPhotoHint}</p>
                  </div>
                )}
              </label>
            </div>

            {/* Right: Active Listing Method Panel */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
              {listingMode === "quick" ? (
                <>
                  <div>
                    <h3 className="font-display text-lg font-bold text-stone-900">{t.quickHeading}</h3>
                    <p className="text-xs text-stone-500 mt-0.5">{t.quickDesc}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={toggleRecording}
                      className={`flex-1 py-3.5 px-4 rounded-xl font-bold text-white shadow-sm transition ${
                        recording ? "bg-red-600 animate-pulse" : "bg-emerald-700 hover:bg-emerald-800"
                      }`}
                    >
                      {recording ? t.stopSpeakBtn : t.speakBtn}
                    </button>
                    {audioBlob && !recording && (
                      <button
                        type="button"
                        onClick={() => transcribeBlobNow(audioBlob)}
                        disabled={transcribingVoice}
                        className="bg-stone-100 hover:bg-stone-200 border border-stone-300 px-3.5 rounded-xl text-xs font-bold text-stone-800"
                      >
                        {transcribingVoice ? "..." : t.retranscribeBtn}
                      </button>
                    )}
                  </div>

                  {(transcribingVoice || voiceTranscript || audioBlob) && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-bold text-emerald-950">
                          {transcribingVoice ? t.transcribingLabel : t.voiceTranscriptLabel}
                        </span>
                        {audioBlob && (
                          <span className="text-emerald-700 font-medium">
                            {Math.max(1, Math.round(audioBlob.size / 1024))} KB
                          </span>
                        )}
                      </div>

                      <textarea
                        rows={2}
                        placeholder="Your spoken words will appear here after recording stops..."
                        value={voiceTranscript}
                        onChange={(e) => {
                          setVoiceTranscript(e.target.value);
                          setTranslatedTranscript(null);
                        }}
                        className="w-full rounded-xl border border-emerald-300 bg-white p-2.5 text-sm text-stone-800"
                      />

                      {voiceTranscript.trim() && (
                        <div className="space-y-2">
                          <LanguageActionBar
                            compact
                            targetLanguage={transcriptLang}
                            onChangeTargetLanguage={setTranscriptLang}
                            onTranslate={handleTranslateTranscript}
                            onListen={handleListenTranscript}
                            translating={translatingTranscript}
                            hasTranslation={Boolean(translatedTranscript)}
                            onResetOriginal={() => setTranslatedTranscript(null)}
                          />
                          {translatedTranscript && (
                            <div className="bg-white border border-emerald-200 rounded-xl p-2.5 text-xs text-stone-800 whitespace-pre-line">
                              {stripMarkdown(translatedTranscript.translated_text)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.typedNoteLabel}</label>
                    <textarea
                      rows={3}
                      placeholder="Example: Patiala pure silk Phulkari dupatta, ₹1500 retail, Grade-A hand embroidery, strength is colorfast natural dye and soft breathable khaddar."
                      value={textNote}
                      onChange={(e) => setTextNote(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleQuickSubmit}
                    disabled={quickLoading || transcribingVoice}
                    className="w-full bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white py-3 rounded-xl font-bold text-sm shadow-sm transition"
                  >
                    {quickLoading ? t.checkingPublishBtn : t.checkPublishBtn}
                  </button>

                  {incompleteResult && (
                    <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-amber-950 text-sm">{t.incompleteHeading}</h4>
                          <p className="text-xs text-amber-800 mt-0.5">{t.incompleteSub}</p>
                        </div>
                        <button
                          type="button"
                          onClick={switchToDetailedWithPartial}
                          className="shrink-0 bg-white border border-amber-400 text-amber-900 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-amber-100"
                        >
                          {t.switchToDetailedBtn}
                        </button>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2">
                        {incompleteResult.missing_fields?.map((m) => (
                          <div key={m.field} className="bg-white border border-amber-200 rounded-xl p-2.5 text-xs">
                            <p className="font-bold text-red-700">
                              {t.missingPrefix} {m.label}
                            </p>
                            <p className="text-stone-600 mt-0.5">{m.what_to_add}</p>
                          </div>
                        ))}
                      </div>

                      <div className="border-t border-amber-200 pt-3 space-y-2">
                        <LanguageActionBar
                          targetLanguage={translateTarget}
                          onChangeTargetLanguage={setTranslateTarget}
                          onTranslate={handleTranslateGuidance}
                          onListen={async (lang) => {
                            if (translatedGuidance) {
                              speakText(stripMarkdown(translatedGuidance.translated_text), translatedGuidance.speech_lang);
                              return;
                            }
                            setTranslatingGuidance(true);
                            try {
                              const res = await translateText(incompleteResult.guidance_message, lang);
                              setTranslatedGuidance(res);
                              speakText(stripMarkdown(res.translated_text), res.speech_lang);
                            } catch (err) {
                              notifyError(err.message);
                            } finally {
                              setTranslatingGuidance(false);
                            }
                          }}
                          translating={translatingGuidance}
                          hasTranslation={Boolean(translatedGuidance)}
                          onResetOriginal={() => setTranslatedGuidance(null)}
                        />
                        {translatedGuidance && (
                          <div className="bg-white border border-amber-200 rounded-xl p-3 text-xs text-stone-800 whitespace-pre-line leading-relaxed">
                            {stripMarkdown(translatedGuidance.translated_text)}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* METHOD 2: DETAILED FIELD-BY-FIELD MODE */
                <form onSubmit={handleManualPublish} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-bold text-stone-900">{t.detailedHeading}</h3>
                      <p className="text-xs text-stone-500">{t.detailedSub}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          detailedChecks.name ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {detailedChecks.name ? "✓" : "○"} Name
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          detailedChecks.price ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {detailedChecks.price ? "✓" : "○"} Price
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          detailedChecks.quality ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {detailedChecks.quality ? "✓" : "○"} Quality
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          detailedChecks.strengths ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {detailedChecks.strengths ? "✓" : "○"} Strengths
                      </span>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <label className="block sm:col-span-2">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelProductName}</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Handwoven Patiala Phulkari Dupatta"
                        value={detailedForm.title}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, title: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelRetailPrice}</span>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="1500"
                        value={detailedForm.retail_price_inr}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, retail_price_inr: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelFloorPrice}</span>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="1250"
                        value={detailedForm.min_walkaway_price_inr}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, min_walkaway_price_inr: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelWholesalePrice}</span>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="1100"
                        value={detailedForm.wholesale_price_inr}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, wholesale_price_inr: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelBulkQty}</span>
                      <input
                        type="number"
                        min="1"
                        value={detailedForm.min_bulk_qty}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, min_bulk_qty: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block sm:col-span-2">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelQuality}</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Grade-A hand-stitched pure pat silk floss on organic khaddar"
                        value={detailedForm.quality_grade}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, quality_grade: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block sm:col-span-2">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelStrengths}</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Colorfast natural dyes, Lightweight drape, Heirloom durability"
                        value={detailedForm.strengths}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, strengths: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelCraftForm}</span>
                      <input
                        type="text"
                        placeholder="e.g., Phulkari, Madhubani, Brassware"
                        value={detailedForm.craft_form}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, craft_form: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelOrigin}</span>
                      <input
                        type="text"
                        placeholder="e.g., Patiala, Punjab"
                        value={detailedForm.cluster_origin}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, cluster_origin: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelMaterial}</span>
                      <input
                        type="text"
                        placeholder="e.g., Pure cotton & silk thread"
                        value={detailedForm.material}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, material: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelDimensions}</span>
                      <input
                        type="text"
                        placeholder="e.g., 2.25m x 1.0m"
                        value={detailedForm.dimensions_or_size}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, dimensions_or_size: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelCategory}</span>
                      <select
                        value={detailedForm.ondc_category}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, ondc_category: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm bg-white"
                      >
                        <option value="Fashion">Fashion & Handloom</option>
                        <option value="Home & Decor">Home & Decor</option>
                        <option value="Art & Collectibles">Art & Collectibles</option>
                        <option value="Jewelry & Accessories">Jewelry & Accessories</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="font-semibold text-stone-700 block mb-1">{t.labelVoiceLang}</span>
                      <select
                        value={detailedForm.detected_language}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, detected_language: e.target.value }))}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm bg-white"
                      >
                        {TTS_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center gap-2 sm:col-span-2 pt-1">
                      <input
                        type="checkbox"
                        checked={detailedForm.gi_tag_eligible}
                        onChange={(e) => setDetailedForm((f) => ({ ...f, gi_tag_eligible: e.target.checked }))}
                        className="rounded border-stone-300"
                      />
                      <span className="font-semibold text-stone-700">{t.labelGiEligible}</span>
                    </label>

                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-stone-700">{t.labelStory}</span>
                        <button
                          type="button"
                          onClick={handleEnrichDetailed}
                          disabled={enriching}
                          className="text-amber-800 hover:underline font-bold"
                        >
                          {enriching ? "..." : t.autoWriteStory}
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Describe the artisan tradition and handwork story..."
                        value={detailedForm.craft_heritage_story}
                        onChange={(e) => {
                          setDetailedForm((f) => ({ ...f, craft_heritage_story: e.target.value }));
                          setTranslatedStory(null);
                        }}
                        className="w-full border border-stone-300 rounded-xl p-2.5 text-sm"
                      />
                      {detailedForm.craft_heritage_story.trim() && (
                        <div className="space-y-1.5 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                          <LanguageActionBar
                            compact
                            targetLanguage={storyLang}
                            onChangeTargetLanguage={setStoryLang}
                            onTranslate={async (lang) => {
                              setTranslatingStory(true);
                              try {
                                const res = await translateText(detailedForm.craft_heritage_story, lang);
                                setTranslatedStory(res);
                              } catch (err) {
                                notifyError(err.message);
                              } finally {
                                setTranslatingStory(false);
                              }
                            }}
                            onListen={async (lang) => {
                              const res = translatedStory || (await translateText(detailedForm.craft_heritage_story, lang));
                              setTranslatedStory(res);
                              speakText(res.translated_text, res.speech_lang);
                            }}
                            translating={translatingStory}
                            hasTranslation={Boolean(translatedStory)}
                            onResetOriginal={() => setTranslatedStory(null)}
                          />
                          {translatedStory && (
                            <p className="text-xs text-stone-800 bg-white p-2 rounded-lg border">
                              {stripMarkdown(translatedStory.translated_text)}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={publishingManual}
                    className="w-full bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white py-3 rounded-xl font-bold text-sm shadow-sm transition"
                  >
                    {publishingManual ? t.publishingManualBtn : t.publishManualBtn}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Generated Listing Output Preview */}
          {lastCreatedProduct && (
            <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="bg-emerald-100 text-emerald-900 text-xs font-bold px-2.5 py-1 rounded-full">
                    {t.listingCreatedBadge}
                  </span>
                  <h3 className="font-display text-lg font-bold text-stone-900 mt-1.5">
                    {createdTranslation?.translated_fields?.title || lastCreatedProduct.title}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {lastCreatedProduct.craft_form} • {lastCreatedProduct.cluster_origin} • {t.listPrice} ₹
                    {lastCreatedProduct.retail_price_inr} • {t.floorGuard} ₹{lastCreatedProduct.min_walkaway_price_inr}
                  </p>
                </div>
                <button
                  onClick={() => setSellerTab("listings")}
                  className="bg-stone-900 text-white px-4 py-2 rounded-xl text-xs font-bold"
                >
                  {t.openInMyListings}
                </button>
              </div>

              <p className="text-xs text-stone-700">
                <strong>{t.qualityGradeLabel}:</strong>{" "}
                {createdTranslation?.translated_fields?.quality_grade || lastCreatedProduct.quality_grade}
              </p>
              <p className="text-xs text-stone-600 leading-relaxed">
                {createdTranslation?.translated_fields?.craft_heritage_story || lastCreatedProduct.craft_heritage_story}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  createdTranslation?.translated_fields?.strengths ||
                  lastCreatedProduct.strengths ||
                  lastCreatedProduct.bullet_highlights ||
                  []
                ).map((st, idx) => (
                  <span key={idx} className="bg-emerald-50 text-emerald-900 px-2.5 py-0.5 rounded-full text-xs">
                    + {st}
                  </span>
                ))}
              </div>
              <p className="text-xs bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-amber-950">
                {createdTranslation?.translated_fields?.artisan_confirmation_script ||
                  lastCreatedProduct.artisan_confirmation_script}
              </p>

              <div className="pt-1 border-t border-stone-100">
                <LanguageActionBar
                  targetLanguage={createdCardLang}
                  onChangeTargetLanguage={setCreatedCardLang}
                  onTranslate={handleTranslateCreatedCard}
                  onListen={handleListenCreatedCard}
                  translating={translatingCreated}
                  hasTranslation={Boolean(createdTranslation)}
                  onResetOriginal={() => setCreatedTranslation(null)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY LISTINGS */}
      {sellerTab === "listings" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-stone-900">{t.yourListingsHeading}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {myProducts.length > 0 && (
                <>
                  <select
                    aria-label={t.categoryLabel}
                    value={listingCategory}
                    onChange={(e) => setListingCategory(e.target.value)}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-800"
                  >
                    <option value="ALL">
                      {t.allCategories} ({myProducts.length})
                    </option>
                    {listingCategories.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.value} ({cat.count})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t.sortByLabel}
                    value={listingSort}
                    onChange={(e) => setListingSort(e.target.value)}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-800"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {t[opt.key] || opt.fallback}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <button
                onClick={loadMyProducts}
                disabled={loadingProducts}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50"
              >
                {loadingProducts ? "..." : t.refresh}
              </button>
            </div>
          </div>

          {myProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
              <p className="text-stone-600 text-sm">{t.noListingsYet}</p>
              <button
                onClick={() => setSellerTab("create")}
                className="bg-amber-800 text-white px-5 py-2.5 rounded-xl text-sm font-bold"
              >
                {t.createFirstListing}
              </button>
            </div>
          ) : visibleMyProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3">
              <p className="text-stone-600 text-sm">{t.noMatchingFilter}</p>
              <button
                type="button"
                onClick={() => setListingCategory("ALL")}
                className="bg-amber-800 text-white px-4 py-2 rounded-xl text-xs font-bold"
              >
                {t.clearFilterBtn}
              </button>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {visibleMyProducts.map((prod) => {
                const tr = cardTranslations[prod.id]?.translated_fields;
                const displayTitle = tr?.title || prod.title;
                const displayQuality = tr?.quality_grade || prod.quality_grade || "Handcrafted Verified";
                const displayStory = tr?.craft_heritage_story || prod.craft_heritage_story;
                const displayStrengths = tr?.strengths || prod.strengths || prod.bullet_highlights || [];
                const selectedLang = cardLangs[prod.id] || defaultTargetLanguage;
                const busyState = cardBusy[prod.id];

                return (
                  <div
                    key={prod.id}
                    className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden flex flex-col"
                  >
                    <div className="flex gap-4 p-4">
                      {prod.image_data_url && (
                        <img
                          src={prod.image_data_url}
                          alt={displayTitle}
                          className="w-28 h-28 rounded-xl object-cover border border-stone-200 shrink-0"
                        />
                      )}
                      <div className="flex-1 min-w-0 space-y-1">
                        <h3 className="font-display font-bold text-stone-900 text-base leading-snug">{displayTitle}</h3>
                        <p className="text-xs text-stone-500">
                          {prod.craft_form} • {prod.cluster_origin} • {prod.ondc_category}
                        </p>
                        <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 inline-block">
                          <strong>{t.qualityGradeLabel}:</strong> {displayQuality}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 pb-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-2">
                        <p className="text-xs text-stone-600 leading-relaxed">{displayStory}</p>
                        <div className="flex flex-wrap gap-1.5">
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

                      <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                        <LanguageActionBar
                          compact
                          targetLanguage={selectedLang}
                          onChangeTargetLanguage={(lang) => setCardLangs((prev) => ({ ...prev, [prod.id]: lang }))}
                          onTranslate={(lang) => handleTranslateListingCard(prod, lang)}
                          onListen={(lang) => handleListenListingCard(prod, lang)}
                          translating={busyState === "translating"}
                          listening={busyState === "listening"}
                          hasTranslation={Boolean(tr)}
                          onResetOriginal={() =>
                            setCardTranslations((prev) => {
                              const next = { ...prev };
                              delete next[prod.id];
                              return next;
                            })
                          }
                        />
                      </div>

                      {editingId !== prod.id ? (
                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="bg-stone-50 p-2 rounded-xl border border-stone-200">
                            <span className="block text-stone-400">{t.listPrice}</span>
                            <strong className="text-sm text-stone-900">₹{prod.retail_price_inr}</strong>
                          </div>
                          <div className="bg-stone-50 p-2 rounded-xl border border-stone-200">
                            <span className="block text-stone-400">{t.floorGuard}</span>
                            <strong className="text-sm text-red-700">₹{prod.min_walkaway_price_inr}</strong>
                          </div>
                          <div className="bg-stone-50 p-2 rounded-xl border border-stone-200">
                            <span className="block text-stone-400">
                              {t.bulkLabel} ({prod.min_bulk_qty}+)
                            </span>
                            <strong className="text-sm text-emerald-700">₹{prod.wholesale_price_inr}</strong>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2 text-xs">
                          <div className="grid grid-cols-3 gap-2">
                            <label>
                              <span className="text-stone-500 block mb-1">{t.listPrice} ₹</span>
                              <input
                                type="number"
                                min="1"
                                value={priceDraft.retail_price_inr}
                                onChange={(e) => setPriceDraft((d) => ({ ...d, retail_price_inr: e.target.value }))}
                                className="w-full border rounded-lg px-2 py-1 bg-white"
                              />
                            </label>
                            <label>
                              <span className="text-stone-500 block mb-1">{t.floorGuard} ₹</span>
                              <input
                                type="number"
                                min="1"
                                value={priceDraft.min_walkaway_price_inr}
                                onChange={(e) =>
                                  setPriceDraft((d) => ({ ...d, min_walkaway_price_inr: e.target.value }))
                                }
                                className="w-full border rounded-lg px-2 py-1 bg-white"
                              />
                            </label>
                            <label>
                              <span className="text-stone-500 block mb-1">{t.bulkLabel} ₹</span>
                              <input
                                type="number"
                                min="1"
                                value={priceDraft.wholesale_price_inr}
                                onChange={(e) => setPriceDraft((d) => ({ ...d, wholesale_price_inr: e.target.value }))}
                                className="w-full border rounded-lg px-2 py-1 bg-white"
                              />
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSaveInlinePrices(prod.id)}
                              disabled={savingPrices}
                              className="flex-1 bg-emerald-700 text-white py-1.5 rounded-lg font-bold"
                            >
                              {savingPrices ? "..." : t.savePricesBtn}
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 border rounded-lg font-semibold bg-white"
                            >
                              {t.cancelBtn}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => {
                            setPriceDraft({
                              retail_price_inr: String(prod.retail_price_inr),
                              min_walkaway_price_inr: String(prod.min_walkaway_price_inr),
                              wholesale_price_inr: String(prod.wholesale_price_inr),
                            });
                            setEditingId(editingId === prod.id ? null : prod.id);
                          }}
                          className="flex-1 border border-amber-400 text-amber-900 py-2 rounded-xl text-xs font-semibold hover:bg-amber-50"
                        >
                          {t.editPricesBtn}
                        </button>
                        <button
                          onClick={() => {
                            setOndcCopied(false);
                            setOndcProduct(prod);
                          }}
                          className="flex-1 bg-stone-900 text-white py-2 rounded-xl text-xs font-semibold hover:bg-stone-800"
                        >
                          {t.exportOndcBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SELLER HELP HUB */}
      {sellerTab === "help" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <h2 className="font-display text-xl font-bold text-stone-900">{t.helpHubTitle}</h2>
              <p className="text-xs text-stone-500">{t.helpHubDesc}</p>
            </div>
            <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl text-xs font-bold">
              <button
                onClick={() => setHelpSubTab("schemes")}
                className={`px-4 py-2 rounded-lg transition ${
                  helpSubTab === "schemes" ? "bg-white text-emerald-900 shadow-sm" : "text-stone-600"
                }`}
              >
                {t.subTabSchemes}
              </button>
              <button
                onClick={() => setHelpSubTab("growth")}
                className={`px-4 py-2 rounded-lg transition ${
                  helpSubTab === "growth" ? "bg-white text-amber-900 shadow-sm" : "text-stone-600"
                }`}
              >
                {t.subTabGrowth}
              </button>
            </div>
          </div>

          {helpSubTab === "schemes" ? (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
                <h3 className="font-display text-lg font-bold text-emerald-950">{t.schemesHeading}</h3>
                <div className="flex flex-wrap gap-2">
                  {[
                    "PM Vishwakarma yojana mein toolkit aur loan kaise milta hai?",
                    "How much cluster funding does SFURTI offer?",
                    "What documents are needed for ONDC onboarding?",
                    "How to register for a GI Tag as an Authorized User?",
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => handleAskScheme(q)}
                      className="text-left text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 px-3 py-1.5 rounded-full font-medium"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  placeholder="Ask in Hindi, Punjabi, Hinglish, or English..."
                  value={schemeQuery}
                  onChange={(e) => setSchemeQuery(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl p-3 text-sm"
                />
                <button
                  onClick={() => handleAskScheme()}
                  disabled={schemeLoading}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white py-2.5 rounded-xl font-bold text-sm"
                >
                  {schemeLoading ? t.searchingSchemesBtn : t.askSchemesBtn}
                </button>

                {schemeAnswer && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 text-sm">
                    <p className="text-stone-800 leading-relaxed whitespace-pre-line">
                      {stripMarkdown(translatedScheme?.translated_text || schemeAnswer.answer)}
                    </p>
                    {Array.isArray(schemeAnswer.sources) && schemeAnswer.sources.length > 0 && (
                      <p className="text-xs text-amber-900 font-semibold">
                        Sources: {schemeAnswer.sources.join(", ")}
                      </p>
                    )}
                    <LanguageActionBar
                      compact
                      targetLanguage={schemeLang}
                      onChangeTargetLanguage={setSchemeLang}
                      onTranslate={async (lang) => {
                        setTranslatingScheme(true);
                        try {
                          const res = await translateText(schemeAnswer.answer, lang);
                          setTranslatedScheme(res);
                        } catch (err) {
                          notifyError(err.message);
                        } finally {
                          setTranslatingScheme(false);
                        }
                      }}
                      onListen={async (lang) => {
                        const res = translatedScheme || (await translateText(schemeAnswer.answer, lang));
                        setTranslatedScheme(res);
                        speakText(stripMarkdown(res.translated_text), res.speech_lang);
                      }}
                      translating={translatingScheme}
                      hasTranslation={Boolean(translatedScheme)}
                      onResetOriginal={() => setTranslatedScheme(null)}
                    />
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-stone-900">{t.uploadPdfHeading}</h3>
                <p className="text-xs text-stone-500">{t.uploadPdfDesc}</p>
                <input
                  type="text"
                  placeholder="Document Title (e.g., UP ODOP Artisans Grant 2026)"
                  value={pdfTitle}
                  onChange={(e) => setPdfTitle(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setPdfFile(e.target.files[0] || null)}
                  className="w-full text-xs"
                />
                <button
                  onClick={handleUploadPdf}
                  disabled={pdfUploading}
                  className="w-full bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white py-2.5 rounded-xl font-bold text-xs"
                >
                  {pdfUploading ? t.uploadingPdfBtn : t.uploadPdfBtn}
                </button>
                {pdfUploadStatus && (
                  <p className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-xl">
                    ✓ Indexed <strong>{pdfUploadStatus.title}</strong> ({pdfUploadStatus.chunks_indexed} chunk(s), ID:{" "}
                    <code>{pdfUploadStatus.doc_id}</code>)
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 shadow-sm p-5 space-y-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-amber-950">{t.growthHeading}</h3>
                  <p className="text-xs text-stone-500 mt-0.5">{t.growthDesc}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    "How should I set my Floor Guard and Bulk Tier prices on KalaSetu?",
                    "Which platforms besides KalaSetu can I list my handcrafts on to boost sales?",
                    "How can I increase profit margins and attract corporate bulk buyers?",
                    "Mujhe apna craft business aur packaging kaise improve karni chahiye?",
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => handleAskGrowth(q)}
                      className="text-left text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-3 py-1.5 rounded-full font-medium"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  placeholder="Ask about KalaSetu tools, multi-platform selling, pricing strategy, or exports..."
                  value={growthQuery}
                  onChange={(e) => setGrowthQuery(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl p-3 text-sm"
                />
                <button
                  onClick={() => handleAskGrowth()}
                  disabled={growthLoading}
                  className="w-full bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white py-2.5 rounded-xl font-bold text-sm"
                >
                  {growthLoading ? t.preparingGrowthBtn : t.askGrowthBtn}
                </button>

                {growthAnswer && (
                  <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-3 text-sm">
                    <p className="text-stone-800 leading-relaxed whitespace-pre-line">
                      {stripMarkdown(translatedGrowth?.translated_text || growthAnswer.answer)}
                    </p>
                    {Array.isArray(growthAnswer.suggested_platforms) && growthAnswer.suggested_platforms.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {growthAnswer.suggested_platforms.map((plat) => (
                          <span
                            key={plat}
                            className="bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                          >
                            {plat}
                          </span>
                        ))}
                      </div>
                    )}
                    <LanguageActionBar
                      compact
                      targetLanguage={growthLang}
                      onChangeTargetLanguage={setGrowthLang}
                      onTranslate={async (lang) => {
                        setTranslatingGrowth(true);
                        try {
                          const res = await translateText(growthAnswer.answer, lang);
                          setTranslatedGrowth(res);
                        } catch (err) {
                          notifyError(err.message);
                        } finally {
                          setTranslatingGrowth(false);
                        }
                      }}
                      onListen={async (lang) => {
                        const res = translatedGrowth || (await translateText(growthAnswer.answer, lang));
                        setTranslatedGrowth(res);
                        speakText(stripMarkdown(res.translated_text), res.speech_lang);
                      }}
                      translating={translatingGrowth}
                      hasTranslation={Boolean(translatedGrowth)}
                      onResetOriginal={() => setTranslatedGrowth(null)}
                    />
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-stone-900">{t.recommendedChannelsHeading}</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-1 gap-3">
                  {PLATFORM_GUIDES.map((p) => (
                    <div key={p.name} className="bg-white rounded-2xl border border-stone-200 p-3.5 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-sm text-stone-900">{p.name}</h4>
                        <span className="bg-amber-100 text-amber-900 text-[11px] font-bold px-2 py-0.5 rounded-full">
                          {p.tag}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 mt-1">{p.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ONDC Catalog JSON Export Modal */}
      {ondcProduct && ondcPayload && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-3 shadow-2xl">
            <div className="flex justify-between items-center">
              <h3 className="font-display font-bold text-amber-950 text-lg">ONDC Retail Catalog JSON</h3>
              <button onClick={() => setOndcProduct(null)} className="text-stone-500 font-bold text-sm">
                ✕
              </button>
            </div>
            <pre className="bg-stone-900 text-emerald-300 text-xs p-4 rounded-xl max-h-96 overflow-auto">
              {JSON.stringify(ondcPayload, null, 2)}
            </pre>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(ondcPayload, null, 2));
                    setOndcCopied(true);
                    setTimeout(() => setOndcCopied(false), 2000);
                  } catch {
                    notifyError("Clipboard copy blocked by browser.");
                  }
                }}
                className="flex-1 bg-amber-800 text-white py-2.5 rounded-xl text-xs font-bold"
              >
                {ondcCopied ? t.copiedJsonBtn : t.copyJsonBtn}
              </button>
              <button onClick={() => setOndcProduct(null)} className="px-5 py-2.5 border rounded-xl text-xs font-semibold">
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
