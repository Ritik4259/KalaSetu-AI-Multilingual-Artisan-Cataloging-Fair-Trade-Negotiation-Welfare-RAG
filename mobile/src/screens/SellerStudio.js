import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import {
  apiRequest,
  CRAFT_CATEGORIES,
  extractCategories,
  filterAndSortProducts,
  imageAssetToFormFile,
  inferSpeechLang,
  normalizePickedImage,
  SORT_OPTIONS,
  speakText,
  stripMarkdown,
  uriToFormFile,
} from "../api";
import LanguageActionBar from "../components/LanguageActionBar";

const PLATFORM_GUIDES = [
  { name: "ONDC Seller Apps", tag: "Zero Fee", desc: "Reach Paytm, Mystore & Craftsvilla shoppers." },
  { name: "Amazon Karigar", tag: "Spotlight", desc: "Dedicated handicraft storefront & pan-India delivery." },
  { name: "Flipkart Samarth", tag: "Low Fee", desc: "Support for SHGs, weavers, and craft clusters." },
  { name: "Meesho & WhatsApp", tag: "Social", desc: "Share craft-making reels and accept direct orders." },
];

const SCHEME_SUGGESTIONS = [
  "PM Vishwakarma yojana mein toolkit aur loan kaise milta hai?",
  "How much cluster funding does SFURTI offer?",
  "What documents are needed for ONDC onboarding?",
  "How to register for a GI Tag as an Authorized User?",
];

const GROWTH_SUGGESTIONS = [
  "How should I set my Floor Guard and Bulk Tier prices on KalaSetu?",
  "Which platforms besides KalaSetu can I list my handcrafts on to boost sales?",
  "How can I increase profit margins and attract corporate bulk buyers?",
  "Mujhe apna craft business aur packaging kaise improve karni chahiye?",
];

export default function SellerStudio({
  token,
  user,
  t,
  defaultTargetLanguage = "Hindi",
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

  // Media & Voice
  const [imageAsset, setImageAsset] = useState(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [audioUri, setAudioUri] = useState(null);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [transcriptLang, setTranscriptLang] = useState(defaultTargetLanguage);
  const [translatedTranscript, setTranslatedTranscript] = useState(null);
  const [translatingTranscript, setTranslatingTranscript] = useState(false);

  // Quick Mode
  const [textNote, setTextNote] = useState("");
  const [quickLoading, setQuickLoading] = useState(false);
  const [incompleteResult, setIncompleteResult] = useState(null);
  const [guidanceLang, setGuidanceLang] = useState(defaultTargetLanguage);
  const [translatedGuidance, setTranslatedGuidance] = useState(null);
  const [translatingGuidance, setTranslatingGuidance] = useState(false);

  // Created Output
  const [lastCreated, setLastCreated] = useState(null);
  const [createdLang, setCreatedLang] = useState(defaultTargetLanguage);
  const [createdTr, setCreatedTr] = useState(null);
  const [translatingCreated, setTranslatingCreated] = useState(false);

  // Detailed Mode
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
  });
  const [enriching, setEnriching] = useState(false);
  const [publishingManual, setPublishingManual] = useState(false);

  // My Listings
  const [editingId, setEditingId] = useState(null);
  const [priceDraft, setPriceDraft] = useState({ retail: "", floor: "", wholesale: "" });
  const [savingPrices, setSavingPrices] = useState(false);
  const [ondcProduct, setOndcProduct] = useState(null);
  const [cardLangs, setCardLangs] = useState({});
  const [cardTr, setCardTr] = useState({});
  const [cardBusy, setCardBusy] = useState({});

  // Help Hub
  const [helpSubTab, setHelpSubTab] = useState("schemes");
  const [schemeQuery, setSchemeQuery] = useState("");
  const [schemeAnswer, setSchemeAnswer] = useState(null);
  const [schemeLoading, setSchemeLoading] = useState(false);
  const [schemeLang, setSchemeLang] = useState(defaultTargetLanguage);
  const [translatedScheme, setTranslatedScheme] = useState(null);
  const [translatingScheme, setTranslatingScheme] = useState(false);

  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState(null);

  const [growthQuery, setGrowthQuery] = useState("");
  const [growthAnswer, setGrowthAnswer] = useState(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [growthLang, setGrowthLang] = useState(defaultTargetLanguage);
  const [translatedGrowth, setTranslatedGrowth] = useState(null);
  const [translatingGrowth, setTranslatingGrowth] = useState(false);

  useEffect(() => {
    setTranscriptLang(defaultTargetLanguage);
    setGuidanceLang(defaultTargetLanguage);
    setCreatedLang(defaultTargetLanguage);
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

  const pickImage = async (fromCamera = false) => {
    notifyError("");
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      notifyError("Permission required to access camera or photos.");
      return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.85 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
    if (!res.canceled && res.assets?.[0]) {
      const normalized = await normalizePickedImage(res.assets[0]);
      setImageAsset(normalized);
    }
  };

  const transcribeUriNow = async (uri) => {
    if (!uri) return;
    setTranscribing(true);
    setTranslatedTranscript(null);
    notifyError("");
    const formData = new FormData();
    formData.append("audio", uriToFormFile(uri, "voice.m4a", "audio/mp4"));
    try {
      const data = await apiRequest("/catalog/transcribe", { method: "POST", body: formData }, token);
      setVoiceTranscript(data.transcript || "");
    } catch (err) {
      notifyError("Transcription note: " + err.message);
    } finally {
      setTranscribing(false);
    }
  };

  const toggleRecording = async () => {
    notifyError("");
    if (!isRecording) {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          notifyError("Microphone permission is required to record a voice note.");
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setIsRecording(true);
      } catch (err) {
        notifyError("Could not start recording: " + err.message);
      }
    } else {
      try {
        await audioRecorder.stop();
        await setAudioModeAsync({ allowsRecording: false });
        const uri = audioRecorder.uri || audioRecorder.getStatus()?.url;
        setIsRecording(false);
        if (uri) {
          setAudioUri(uri);
          transcribeUriNow(uri);
        }
      } catch (err) {
        setIsRecording(false);
        notifyError("Recording stop failed: " + err.message);
      }
    }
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

  const translateProductFields = (prod, targetLanguage) =>
    apiRequest(
      "/translate/fields",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_language: targetLanguage,
          fields: {
            title: prod.title,
            quality_grade: prod.quality_grade || "Handcrafted Verified",
            strengths: prod.strengths || prod.bullet_highlights || [],
            craft_heritage_story: prod.craft_heritage_story || "",
            artisan_confirmation_script: prod.artisan_confirmation_script || "",
          },
        }),
      },
      token
    );

  const handleQuickSubmit = async () => {
    if (!imageAsset) {
      notifyError("Please capture or pick a craft photo first.");
      return;
    }
    notifyError("");
    setIncompleteResult(null);
    setTranslatedGuidance(null);
    setLastCreated(null);
    setCreatedTr(null);
    setQuickLoading(true);

    const formData = new FormData();
    formData.append("image", imageAssetToFormFile(imageAsset, "craft.jpg"));
    if (voiceTranscript.trim()) {
      formData.append("transcript_override", voiceTranscript.trim());
    } else if (audioUri) {
      formData.append("audio", uriToFormFile(audioUri, "voice.m4a", "audio/mp4"));
    }
    if (textNote.trim()) formData.append("text_note", textNote.trim());

    try {
      const res = await apiRequest("/catalog/generate", { method: "POST", body: formData }, token);
      if (res.status === "incomplete") {
        setIncompleteResult(res);
        return;
      }
      setMyProducts((prev) => [res, ...prev.filter((p) => p.id !== res.id)]);
      setLastCreated(res);
      speakText(res.artisan_confirmation_script, res.detected_language || inferSpeechLang(res.artisan_confirmation_script));
      notifySuccess(`Published "${res.title}"!`);
    } catch (err) {
      notifyError("Listing error: " + err.message);
    } finally {
      setQuickLoading(false);
    }
  };

  const handleManualPublish = async () => {
    if (!imageAsset) {
      notifyError("Please capture or pick a craft photo.");
      return;
    }
    notifyError("");
    setPublishingManual(true);
    setLastCreated(null);
    setCreatedTr(null);

    const formData = new FormData();
    formData.append("image", imageAssetToFormFile(imageAsset, "craft.jpg"));
    Object.entries(detailedForm).forEach(([k, v]) => formData.append(k, String(v)));

    try {
      const saved = await apiRequest("/products/manual", { method: "POST", body: formData }, token);
      setMyProducts((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setLastCreated(saved);
      speakText(saved.artisan_confirmation_script, saved.detected_language || "hi-IN");
      notifySuccess(`Published "${saved.title}"!`);
    } catch (err) {
      notifyError("Publish failed: " + err.message);
    } finally {
      setPublishingManual(false);
    }
  };

  const handleSaveInlinePrices = async (productId) => {
    const retail = Number(priceDraft.retail);
    const floor = Number(priceDraft.floor);
    const wholesale = Number(priceDraft.wholesale);
    if (!retail || !floor || !wholesale || wholesale > floor || floor > retail) {
      notifyError("Ensure Bulk <= Floor Guard <= List Price.");
      return;
    }
    setSavingPrices(true);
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
      notifySuccess("Updated prices.");
    } catch (err) {
      notifyError(err.message);
    } finally {
      setSavingPrices(false);
    }
  };

  const handlePickPdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: "application/pdf" });
    if (!res.canceled && res.assets?.[0]) {
      setPdfDoc(res.assets[0]);
    }
  };

  const handleUploadPdf = async () => {
    if (!pdfTitle.trim() || !pdfDoc || pdfUploading) {
      notifyError("Enter a title and choose a PDF file.");
      return;
    }
    setPdfUploading(true);
    setPdfStatus(null);
    const formData = new FormData();
    formData.append("title", pdfTitle.trim());
    formData.append("file", uriToFormFile(pdfDoc.uri, pdfDoc.name || "policy.pdf", "application/pdf"));
    try {
      const data = await apiRequest("/schemes/upload-pdf", { method: "POST", body: formData }, token);
      setPdfStatus(data);
      setPdfTitle("");
      setPdfDoc(null);
    } catch (err) {
      notifyError("PDF upload error: " + err.message);
    } finally {
      setPdfUploading(false);
    }
  };

  const handleAskScheme = async (customQuery) => {
    const q = (customQuery ?? schemeQuery).trim();
    if (!q || schemeLoading) return;
    if (customQuery) setSchemeQuery(customQuery);
    notifyError("");
    setSchemeLoading(true);
    setTranslatedScheme(null);
    try {
      const res = await apiRequest(`/schemes/ask?q=${encodeURIComponent(q)}`, {}, token);
      setSchemeAnswer({ ...res, answer: stripMarkdown(res.answer) });
    } catch (err) {
      notifyError(err.message);
    } finally {
      setSchemeLoading(false);
    }
  };

  const handleAskGrowth = async (customQuery) => {
    const q = (customQuery ?? growthQuery).trim();
    if (!q || growthLoading) return;
    if (customQuery) setGrowthQuery(customQuery);
    notifyError("");
    setGrowthLoading(true);
    setTranslatedGrowth(null);
    try {
      const res = await apiRequest(`/help/growth?q=${encodeURIComponent(q)}`, {}, token);
      setGrowthAnswer({ ...res, answer: stripMarkdown(res.answer) });
    } catch (err) {
      notifyError(err.message);
    } finally {
      setGrowthLoading(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Seller Tabs */}
      <View style={styles.tabBar}>
        {[
          { key: "create", label: t.tabCreateListing },
          { key: "listings", label: `${t.tabMyListings} (${myProducts.length})` },
          { key: "help", label: t.tabHelpHub },
        ].map((item) => (
          <TouchableOpacity
            key={item.key}
            onPress={() => setSellerTab(item.key)}
            style={[styles.tabBtn, sellerTab === item.key && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, sellerTab === item.key && styles.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* CREATE LISTING */}
        {sellerTab === "create" && (
          <View style={styles.section}>
            <View style={styles.card}>
              <Text style={styles.heading}>{t.listProductHeading}</Text>
              <Text style={styles.subText}>{t.listProductChecksNote}</Text>

              <View style={styles.modeSwitch}>
                <TouchableOpacity
                  onPress={() => setListingMode("quick")}
                  style={[styles.modeBtn, listingMode === "quick" && styles.modeBtnActive]}
                >
                  <Text style={styles.modeText}>{t.quickModeBtn}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setListingMode("detailed")}
                  style={[styles.modeBtn, listingMode === "detailed" && styles.modeBtnActive]}
                >
                  <Text style={styles.modeText}>{t.detailedModeBtn}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.row}>
                <TouchableOpacity onPress={() => pickImage(true)} style={styles.photoBtn}>
                  <Text style={styles.photoBtnText}>📷 Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => pickImage(false)} style={styles.photoBtn}>
                  <Text style={styles.photoBtnText}>🖼️ Gallery</Text>
                </TouchableOpacity>
              </View>

              {imageAsset?.uri && <Image source={{ uri: imageAsset.uri }} style={styles.previewImg} />}
            </View>

            {listingMode === "quick" ? (
              <View style={styles.card}>
                <Text style={styles.subHeading}>{t.quickHeading}</Text>
                <Text style={styles.subText}>{t.quickDesc}</Text>

                <TouchableOpacity
                  onPress={toggleRecording}
                  style={[styles.recordBtn, isRecording && { backgroundColor: "#DC2626" }]}
                >
                  <Text style={styles.recordBtnText}>{isRecording ? t.stopSpeakBtn : t.speakBtn}</Text>
                </TouchableOpacity>

                {(transcribing || voiceTranscript || audioUri) && (
                  <View style={styles.transcriptBox}>
                    <Text style={styles.transcriptLabel}>
                      {transcribing ? t.transcribingLabel : t.voiceTranscriptLabel}
                    </Text>
                    <TextInput
                      style={styles.textArea}
                      multiline
                      value={voiceTranscript}
                      onChangeText={(txt) => {
                        setVoiceTranscript(txt);
                        setTranslatedTranscript(null);
                      }}
                    />
                    {voiceTranscript.trim() ? (
                      <>
                        <LanguageActionBar
                          targetLanguage={transcriptLang}
                          onChangeTargetLanguage={setTranscriptLang}
                          onTranslate={async (lang) => {
                            setTranslatingTranscript(true);
                            try {
                              setTranslatedTranscript(await translateText(voiceTranscript, lang));
                            } catch (err) {
                              notifyError(err.message);
                            } finally {
                              setTranslatingTranscript(false);
                            }
                          }}
                          onListen={async (lang) => {
                            try {
                              const res = translatedTranscript || (await translateText(voiceTranscript, lang));
                              setTranslatedTranscript(res);
                              speakText(res.translated_text, res.speech_lang);
                            } catch (err) {
                              notifyError(err.message);
                            }
                          }}
                          translating={translatingTranscript}
                          hasTranslation={Boolean(translatedTranscript)}
                          onResetOriginal={() => setTranslatedTranscript(null)}
                        />
                        {translatedTranscript && (
                          <Text style={styles.translatedBox}>{stripMarkdown(translatedTranscript.translated_text)}</Text>
                        )}
                      </>
                    ) : null}
                  </View>
                )}

                <Text style={styles.label}>{t.typedNoteLabel}</Text>
                <TextInput
                  style={styles.textArea}
                  multiline
                  placeholder="e.g., Patiala Phulkari dupatta, ₹1500, pure silk quality, colorfast natural dye..."
                  placeholderTextColor="#78716C"
                  value={textNote}
                  onChangeText={setTextNote}
                />

                <TouchableOpacity
                  onPress={handleQuickSubmit}
                  disabled={quickLoading || transcribing}
                  style={[styles.primaryBtn, (quickLoading || transcribing) && { opacity: 0.6 }]}
                >
                  <Text style={styles.primaryBtnText}>{quickLoading ? t.checkingPublishBtn : t.checkPublishBtn}</Text>
                </TouchableOpacity>

                {incompleteResult && (
                  <View style={styles.warningBox}>
                    <Text style={styles.warningTitle}>{t.incompleteHeading}</Text>
                    <Text style={styles.subText}>{t.incompleteSub}</Text>
                    {incompleteResult.missing_fields?.map((m) => (
                      <View key={m.field} style={styles.missingItem}>
                        <Text style={styles.missingLabel}>
                          {t.missingPrefix} {m.label}
                        </Text>
                        <Text style={styles.subText}>{m.what_to_add}</Text>
                      </View>
                    ))}
                    <LanguageActionBar
                      targetLanguage={guidanceLang}
                      onChangeTargetLanguage={setGuidanceLang}
                      onTranslate={async (lang) => {
                        setTranslatingGuidance(true);
                        try {
                          setTranslatedGuidance(await translateText(incompleteResult.guidance_message, lang));
                        } catch (err) {
                          notifyError(err.message);
                        } finally {
                          setTranslatingGuidance(false);
                        }
                      }}
                      onListen={async (lang) => {
                        try {
                          const res =
                            translatedGuidance || (await translateText(incompleteResult.guidance_message, lang));
                          setTranslatedGuidance(res);
                          speakText(res.translated_text, res.speech_lang);
                        } catch (err) {
                          notifyError(err.message);
                        }
                      }}
                      translating={translatingGuidance}
                      hasTranslation={Boolean(translatedGuidance)}
                      onResetOriginal={() => setTranslatedGuidance(null)}
                    />
                    {translatedGuidance && (
                      <Text style={styles.translatedBox}>{stripMarkdown(translatedGuidance.translated_text)}</Text>
                    )}
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.subHeading}>{t.detailedHeading}</Text>
                <Text style={styles.label}>{t.labelProductName}</Text>
                <TextInput
                  style={styles.input}
                  value={detailedForm.title}
                  onChangeText={(v) => setDetailedForm((f) => ({ ...f, title: v }))}
                />
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.labelRetailPrice}</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={detailedForm.retail_price_inr}
                      onChangeText={(v) => setDetailedForm((f) => ({ ...f, retail_price_inr: v }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.labelFloorPrice}</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={detailedForm.min_walkaway_price_inr}
                      onChangeText={(v) => setDetailedForm((f) => ({ ...f, min_walkaway_price_inr: v }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.labelWholesalePrice}</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={detailedForm.wholesale_price_inr}
                      onChangeText={(v) => setDetailedForm((f) => ({ ...f, wholesale_price_inr: v }))}
                    />
                  </View>
                </View>

                <Text style={styles.label}>{t.labelQuality}</Text>
                <TextInput
                  style={styles.input}
                  value={detailedForm.quality_grade}
                  onChangeText={(v) => setDetailedForm((f) => ({ ...f, quality_grade: v }))}
                />

                <Text style={styles.label}>{t.labelStrengths}</Text>
                <TextInput
                  style={styles.input}
                  value={detailedForm.strengths}
                  onChangeText={(v) => setDetailedForm((f) => ({ ...f, strengths: v }))}
                />

                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.labelCraftForm}</Text>
                    <TextInput
                      style={styles.input}
                      value={detailedForm.craft_form}
                      onChangeText={(v) => setDetailedForm((f) => ({ ...f, craft_form: v }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.labelOrigin}</Text>
                    <TextInput
                      style={styles.input}
                      value={detailedForm.cluster_origin}
                      onChangeText={(v) => setDetailedForm((f) => ({ ...f, cluster_origin: v }))}
                    />
                  </View>
                </View>

                <Text style={styles.label}>{t.labelCategory}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {CRAFT_CATEGORIES.map((cat) => {
                    const active = detailedForm.ondc_category === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setDetailedForm((f) => ({ ...f, ondc_category: cat }))}
                        style={[styles.filterChip, active && styles.filterChipActive]}
                      >
                        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{cat}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.switchRow}>
                  <Text style={styles.label}>{t.labelGiEligible}</Text>
                  <Switch
                    value={detailedForm.gi_tag_eligible}
                    onValueChange={(v) => setDetailedForm((f) => ({ ...f, gi_tag_eligible: v }))}
                  />
                </View>

                <Text style={styles.label}>{t.labelStory}</Text>
                <TextInput
                  style={styles.textArea}
                  multiline
                  value={detailedForm.craft_heritage_story}
                  onChangeText={(v) => setDetailedForm((f) => ({ ...f, craft_heritage_story: v }))}
                />

                <TouchableOpacity
                  onPress={handleManualPublish}
                  disabled={publishingManual}
                  style={[styles.primaryBtn, publishingManual && { opacity: 0.6 }]}
                >
                  <Text style={styles.primaryBtnText}>
                    {publishingManual ? t.publishingManualBtn : t.publishManualBtn}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {lastCreated && (
              <View style={[styles.card, { borderColor: "#047857", borderWidth: 2 }]}>
                <Text style={styles.badgeSuccess}>{t.listingCreatedBadge}</Text>
                <Text style={styles.heading}>
                  {createdTr?.translated_fields?.title || lastCreated.title}
                </Text>
                <Text style={styles.subText}>
                  {t.qualityGradeLabel}: {createdTr?.translated_fields?.quality_grade || lastCreated.quality_grade}
                </Text>
                <Text style={styles.bodyText}>
                  {createdTr?.translated_fields?.craft_heritage_story || lastCreated.craft_heritage_story}
                </Text>
                <LanguageActionBar
                  targetLanguage={createdLang}
                  onChangeTargetLanguage={setCreatedLang}
                  onTranslate={async (lang) => {
                    setTranslatingCreated(true);
                    try {
                      setCreatedTr({ ...(await translateProductFields(lastCreated, lang)), lang });
                    } catch (err) {
                      notifyError(err.message);
                    } finally {
                      setTranslatingCreated(false);
                    }
                  }}
                  onListen={async (lang) => {
                    try {
                      const res = createdTr?.lang === lang ? createdTr : await translateProductFields(lastCreated, lang);
                      setCreatedTr({ ...res, lang });
                      speakText(res.translated_fields?.artisan_confirmation_script || res.translated_fields?.title, res.speech_lang);
                    } catch (err) {
                      notifyError(err.message);
                    }
                  }}
                  translating={translatingCreated}
                  hasTranslation={Boolean(createdTr)}
                  onResetOriginal={() => setCreatedTr(null)}
                />
              </View>
            )}
          </View>
        )}

        {/* MY LISTINGS */}
        {sellerTab === "listings" && (
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <Text style={styles.heading}>{t.yourListingsHeading}</Text>
              <TouchableOpacity onPress={loadMyProducts} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>{loadingProducts ? "..." : t.refresh}</Text>
              </TouchableOpacity>
            </View>
            {myProducts.length > 0 && (
              <View style={styles.filterSortCard}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => setListingCategory("ALL")}
                    style={[styles.filterChip, listingCategory === "ALL" && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, listingCategory === "ALL" && styles.filterChipTextActive]}>
                      {t.allCategories} ({myProducts.length})
                    </Text>
                  </TouchableOpacity>
                  {listingCategories.map((cat) => {
                    const active = listingCategory.toLowerCase() === cat.value.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={cat.value}
                        onPress={() => setListingCategory(cat.value)}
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
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {SORT_OPTIONS.map((opt) => {
                      const active = listingSort === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() => setListingSort(opt.value)}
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
            {myProducts.length === 0 ? (
              <View style={[styles.card, { alignItems: "center", paddingVertical: 24 }]}>
                <Text style={styles.subText}>{t.noListingsYet}</Text>
                <TouchableOpacity onPress={() => setSellerTab("create")} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>{t.createFirstListing}</Text>
                </TouchableOpacity>
              </View>
            ) : visibleMyProducts.length === 0 ? (
              <View style={[styles.card, { alignItems: "center", paddingVertical: 24 }]}>
                <Text style={styles.subHeading}>{t.noMatchingFilter}</Text>
                <TouchableOpacity onPress={() => setListingCategory("ALL")} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>{t.clearFilterBtn}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              visibleMyProducts.map((prod) => {
              const tr = cardTr[prod.id]?.translated_fields;
              const lang = cardLangs[prod.id] || defaultTargetLanguage;
              return (
                <View key={prod.id} style={styles.card}>
                  <View style={styles.row}>
                    {prod.image_data_url ? (
                      <Image source={{ uri: prod.image_data_url }} style={styles.thumb} />
                    ) : null}
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.subHeading}>{tr?.title || prod.title}</Text>
                      <Text style={styles.subText}>
                        {prod.craft_form} • {prod.cluster_origin}
                      </Text>
                      <Text style={styles.qualityBadge}>{tr?.quality_grade || prod.quality_grade}</Text>
                    </View>
                  </View>
                  <Text style={styles.bodyText}>{tr?.craft_heritage_story || prod.craft_heritage_story}</Text>
                  <LanguageActionBar
                    targetLanguage={lang}
                    onChangeTargetLanguage={(l) => setCardLangs((p) => ({ ...p, [prod.id]: l }))}
                    onTranslate={async (l) => {
                      setCardBusy((p) => ({ ...p, [prod.id]: "tr" }));
                      try {
                        const res = await translateProductFields(prod, l);
                        setCardTr((p) => ({ ...p, [prod.id]: { ...res, lang: l } }));
                      } catch (err) {
                        notifyError(err.message);
                      } finally {
                        setCardBusy((p) => ({ ...p, [prod.id]: null }));
                      }
                    }}
                    onListen={async (l) => {
                      setCardBusy((p) => ({ ...p, [prod.id]: "ls" }));
                      try {
                        const res = await translateText(
                          prod.artisan_confirmation_script || `${prod.title}. Price ₹${prod.retail_price_inr}.`,
                          l
                        );
                        speakText(res.translated_text, res.speech_lang);
                      } catch (err) {
                        notifyError(err.message);
                      } finally {
                        setCardBusy((p) => ({ ...p, [prod.id]: null }));
                      }
                    }}
                    translating={cardBusy[prod.id] === "tr"}
                    listening={cardBusy[prod.id] === "ls"}
                    hasTranslation={Boolean(tr)}
                    onResetOriginal={() =>
                      setCardTr((p) => {
                        const n = { ...p };
                        delete n[prod.id];
                        return n;
                      })
                    }
                  />

                  <View style={styles.priceGrid}>
                    <View style={styles.priceBox}>
                      <Text style={styles.priceLabel}>{t.listPrice}</Text>
                      <Text style={styles.priceVal}>₹{prod.retail_price_inr}</Text>
                    </View>
                    <View style={styles.priceBox}>
                      <Text style={styles.priceLabel}>{t.floorGuard}</Text>
                      <Text style={[styles.priceVal, { color: "#B91C1C" }]}>₹{prod.min_walkaway_price_inr}</Text>
                    </View>
                    <View style={styles.priceBox}>
                      <Text style={styles.priceLabel}>{t.bulkLabel}</Text>
                      <Text style={[styles.priceVal, { color: "#047857" }]}>₹{prod.wholesale_price_inr}</Text>
                    </View>
                  </View>

                  {editingId === prod.id && (
                    <View style={styles.editBox}>
                      <View style={styles.row}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          keyboardType="numeric"
                          placeholder="List"
                          value={priceDraft.retail}
                          onChangeText={(v) => setPriceDraft((d) => ({ ...d, retail: v }))}
                        />
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          keyboardType="numeric"
                          placeholder="Floor"
                          value={priceDraft.floor}
                          onChangeText={(v) => setPriceDraft((d) => ({ ...d, floor: v }))}
                        />
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          keyboardType="numeric"
                          placeholder="Bulk"
                          value={priceDraft.wholesale}
                          onChangeText={(v) => setPriceDraft((d) => ({ ...d, wholesale: v }))}
                        />
                      </View>
                      <View style={styles.row}>
                        <TouchableOpacity
                          onPress={() => handleSaveInlinePrices(prod.id)}
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: "#047857" }]}
                        >
                          <Text style={styles.primaryBtnText}>{savingPrices ? "..." : t.savePricesBtn}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setEditingId(null)} style={styles.smallBtn}>
                          <Text style={styles.smallBtnText}>{t.cancelBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <View style={styles.row}>
                    <TouchableOpacity
                      onPress={() => {
                        setPriceDraft({
                          retail: String(prod.retail_price_inr),
                          floor: String(prod.min_walkaway_price_inr),
                          wholesale: String(prod.wholesale_price_inr),
                        });
                        setEditingId(editingId === prod.id ? null : prod.id);
                      }}
                      style={[styles.smallBtn, { flex: 1 }]}
                    >
                      <Text style={styles.smallBtnText}>{t.editPricesBtn}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setOndcProduct(prod)}
                      style={[styles.smallBtn, { flex: 1, backgroundColor: "#1C1917" }]}
                    >
                      <Text style={[styles.smallBtnText, { color: "#FFFFFF" }]}>{t.exportOndcBtn}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
            )}
          </View>
        )}

        {/* SELLER HELP HUB */}
        {sellerTab === "help" && (
          <View style={styles.section}>
            <View style={styles.modeSwitch}>
              <TouchableOpacity
                onPress={() => setHelpSubTab("schemes")}
                style={[styles.modeBtn, helpSubTab === "schemes" && styles.modeBtnActive]}
              >
                <Text style={styles.modeText}>{t.subTabSchemes}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setHelpSubTab("growth")}
                style={[styles.modeBtn, helpSubTab === "growth" && styles.modeBtnActive]}
              >
                <Text style={styles.modeText}>{t.subTabGrowth}</Text>
              </TouchableOpacity>
            </View>

            {helpSubTab === "schemes" ? (
              <View style={styles.section}>
                <View style={styles.card}>
                  <Text style={styles.heading}>{t.schemesHeading}</Text>
                  <View style={styles.suggestionList}>
                    {SCHEME_SUGGESTIONS.map((q) => (
                      <TouchableOpacity
                        key={q}
                        onPress={() => handleAskScheme(q)}
                        disabled={schemeLoading}
                        style={styles.schemeChip}
                      >
                        <Text style={styles.schemeChipText}>{q}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={styles.textArea}
                    multiline
                    placeholder="Ask about PM Vishwakarma, SFURTI, ONDC, GI Tag..."
                    placeholderTextColor="#78716C"
                    value={schemeQuery}
                    onChangeText={setSchemeQuery}
                  />
                  <TouchableOpacity
                    onPress={() => handleAskScheme()}
                    disabled={schemeLoading}
                    style={[styles.primaryBtn, { backgroundColor: "#047857" }]}
                  >
                    <Text style={styles.primaryBtnText}>{schemeLoading ? t.searchingSchemesBtn : t.askSchemesBtn}</Text>
                  </TouchableOpacity>
                  {schemeAnswer && (
                    <View style={styles.answerBox}>
                      <Text style={styles.bodyText}>
                        {stripMarkdown(translatedScheme?.translated_text || schemeAnswer.answer)}
                      </Text>
                      <LanguageActionBar
                        targetLanguage={schemeLang}
                        onChangeTargetLanguage={setSchemeLang}
                        onTranslate={async (l) => {
                          setTranslatingScheme(true);
                          try {
                            setTranslatedScheme(await translateText(schemeAnswer.answer, l));
                          } catch (err) {
                            notifyError(err.message);
                          } finally {
                            setTranslatingScheme(false);
                          }
                        }}
                        onListen={async (l) => {
                          try {
                            const res = translatedScheme || (await translateText(schemeAnswer.answer, l));
                            setTranslatedScheme(res);
                            speakText(res.translated_text, res.speech_lang);
                          } catch (err) {
                            notifyError(err.message);
                          }
                        }}
                        translating={translatingScheme}
                        hasTranslation={Boolean(translatedScheme)}
                        onResetOriginal={() => setTranslatedScheme(null)}
                      />
                    </View>
                  )}
                </View>

                <View style={styles.card}>
                  <Text style={styles.subHeading}>{t.uploadPdfHeading}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Scheme PDF Title"
                    placeholderTextColor="#78716C"
                    value={pdfTitle}
                    onChangeText={setPdfTitle}
                  />
                  <TouchableOpacity onPress={handlePickPdf} style={styles.smallBtn}>
                    <Text style={styles.smallBtnText}>{pdfDoc ? `📄 ${pdfDoc.name}` : "Choose PDF File"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleUploadPdf} disabled={pdfUploading} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnText}>{pdfUploading ? t.uploadingPdfBtn : t.uploadPdfBtn}</Text>
                  </TouchableOpacity>
                  {pdfStatus && (
                    <Text style={styles.qualityBadge}>
                      ✓ Indexed {pdfStatus.title} ({pdfStatus.chunks_indexed} chunk(s))
                    </Text>
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.section}>
                <View style={styles.card}>
                  <Text style={styles.heading}>{t.growthHeading}</Text>
                  <View style={styles.suggestionList}>
                    {GROWTH_SUGGESTIONS.map((q) => (
                      <TouchableOpacity
                        key={q}
                        onPress={() => handleAskGrowth(q)}
                        disabled={growthLoading}
                        style={styles.growthChip}
                      >
                        <Text style={styles.growthChipText}>{q}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={styles.textArea}
                    multiline
                    placeholder="Ask about KalaSetu tools, selling platforms, or packaging..."
                    placeholderTextColor="#78716C"
                    value={growthQuery}
                    onChangeText={setGrowthQuery}
                  />
                  <TouchableOpacity
                    onPress={() => handleAskGrowth()}
                    disabled={growthLoading}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>{growthLoading ? t.preparingGrowthBtn : t.askGrowthBtn}</Text>
                  </TouchableOpacity>
                  {growthAnswer && (
                    <View style={styles.answerBox}>
                      <Text style={styles.bodyText}>
                        {stripMarkdown(translatedGrowth?.translated_text || growthAnswer.answer)}
                      </Text>
                      <LanguageActionBar
                        targetLanguage={growthLang}
                        onChangeTargetLanguage={setGrowthLang}
                        onTranslate={async (l) => {
                          setTranslatingGrowth(true);
                          try {
                            setTranslatedGrowth(await translateText(growthAnswer.answer, l));
                          } catch (err) {
                            notifyError(err.message);
                          } finally {
                            setTranslatingGrowth(false);
                          }
                        }}
                        onListen={async (l) => {
                          try {
                            const res = translatedGrowth || (await translateText(growthAnswer.answer, l));
                            setTranslatedGrowth(res);
                            speakText(res.translated_text, res.speech_lang);
                          } catch (err) {
                            notifyError(err.message);
                          }
                        }}
                        translating={translatingGrowth}
                        hasTranslation={Boolean(translatedGrowth)}
                        onResetOriginal={() => setTranslatedGrowth(null)}
                      />
                    </View>
                  )}
                </View>

                {PLATFORM_GUIDES.map((p) => (
                  <View key={p.name} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subHeading}>{p.name}</Text>
                      <Text style={styles.qualityBadge}>{p.tag}</Text>
                    </View>
                    <Text style={styles.subText}>{p.desc}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* ONDC Modal */}
      <Modal visible={Boolean(ondcProduct)} animationType="slide" transparent>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.heading}>ONDC Catalog JSON</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Text style={styles.codeText}>{JSON.stringify(ondcProduct, null, 2)}</Text>
            </ScrollView>
            <View style={styles.row}>
              <TouchableOpacity
                onPress={async () => {
                  await Clipboard.setStringAsync(JSON.stringify(ondcProduct, null, 2));
                  notifySuccess("Copied ONDC JSON!");
                }}
                style={[styles.primaryBtn, { flex: 1 }]}
              >
                <Text style={styles.primaryBtnText}>{t.copyJsonBtn}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setOndcProduct(null)} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>{t.closeBtn}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: "row", padding: 10, gap: 6, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: "#E7E5E4" },
  tabBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 10, alignItems: "center" },
  tabBtnActive: { backgroundColor: "#92400E" },
  tabText: { fontSize: 11, fontWeight: "700", color: "#57534E", textAlign: "center" },
  tabTextActive: { color: "#FFFFFF" },
  scrollContent: { padding: 14, gap: 12, paddingBottom: 32 },
  section: { gap: 12 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#E7E5E4", gap: 10 },
  heading: { fontSize: 17, fontWeight: "800", color: "#1C1917" },
  subHeading: { fontSize: 15, fontWeight: "700", color: "#1C1917" },
  subText: { fontSize: 12, color: "#78716C", lineHeight: 17 },
  bodyText: { fontSize: 13, color: "#292524", lineHeight: 19 },
  modeSwitch: { flexDirection: "row", backgroundColor: "#F5F5F4", borderRadius: 10, padding: 3 },
  modeBtn: { flex: 1, paddingVertical: 7, alignItems: "center", borderRadius: 8 },
  modeBtnActive: { backgroundColor: "#FFFFFF" },
  modeText: { fontSize: 12, fontWeight: "700", color: "#44403C" },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  photoBtn: { flex: 1, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 10, padding: 10, alignItems: "center" },
  photoBtnText: { fontSize: 13, fontWeight: "700", color: "#78350F" },
  previewImg: { width: "100%", height: 180, borderRadius: 12, resizeMode: "cover" },
  thumb: { width: 72, height: 72, borderRadius: 10 },
  recordBtn: { backgroundColor: "#047857", borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  recordBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  transcriptBox: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 12, padding: 10, gap: 8 },
  transcriptLabel: { fontSize: 12, fontWeight: "700", color: "#065F46" },
  translatedBox: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 8, padding: 8, fontSize: 12, color: "#1C1917" },
  label: { fontSize: 12, fontWeight: "700", color: "#44403C" },
  input: { borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, color: "#1C1917", backgroundColor: "#FFFFFF" },
  textArea: { borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 10, padding: 10, minHeight: 68, fontSize: 13, color: "#1C1917", backgroundColor: "#FFFFFF", textAlignVertical: "top" },
  suggestionList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  schemeChip: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  schemeChipText: { fontSize: 11, fontWeight: "600", color: "#065F46" },
  growthChip: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  growthChipText: { fontSize: 11, fontWeight: "600", color: "#92400E" },
  primaryBtn: { backgroundColor: "#92400E", borderRadius: 12, paddingVertical: 12, alignItems: "center", paddingHorizontal: 12 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  smallBtn: { borderWidth: 1, borderColor: "#D6D3D1", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, alignItems: "center", backgroundColor: "#FFFFFF" },
  smallBtnText: { fontSize: 12, fontWeight: "700", color: "#1C1917" },
  warningBox: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 12, padding: 12, gap: 8 },
  warningTitle: { fontSize: 13, fontWeight: "800", color: "#78350F" },
  missingItem: { backgroundColor: "#FFFFFF", borderRadius: 8, padding: 8, borderWidth: 1, borderColor: "#FDE68A" },
  missingLabel: { fontSize: 12, fontWeight: "700", color: "#B91C1C" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badgeSuccess: { alignSelf: "flex-start", backgroundColor: "#D1FAE5", color: "#065F46", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  qualityBadge: { alignSelf: "flex-start", backgroundColor: "#ECFDF5", color: "#065F46", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  priceGrid: { flexDirection: "row", gap: 6 },
  priceBox: { flex: 1, backgroundColor: "#FAF7F2", borderRadius: 10, padding: 8, alignItems: "center", borderWidth: 1, borderColor: "#E7E5E4" },
  priceLabel: { fontSize: 10, color: "#78716C" },
  priceVal: { fontSize: 13, fontWeight: "800", color: "#1C1917" },
  editBox: { gap: 8, backgroundColor: "#FAF7F2", padding: 10, borderRadius: 10 },
  answerBox: { backgroundColor: "#FFFBEB", borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: "#FDE68A" },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16, gap: 12 },
  codeText: { fontSize: 11, fontFamily: "monospace", backgroundColor: "#1C1917", color: "#6EE7B7", padding: 10, borderRadius: 10 },
  filterSortCard: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 10, borderWidth: 1, borderColor: "#E7E5E4", gap: 8 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: "#D6D3D1", backgroundColor: "#FAF7F2" },
  filterChipActive: { backgroundColor: "#92400E", borderColor: "#92400E" },
  filterChipText: { fontSize: 11, fontWeight: "600", color: "#44403C" },
  filterChipTextActive: { color: "#FFFFFF" },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sortLabel: { fontSize: 11, fontWeight: "700", color: "#57534E" },
  sortChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: "#D6D3D1", backgroundColor: "#FFFFFF" },
  sortChipActive: { backgroundColor: "#1C1917", borderColor: "#1C1917" },
  sortChipText: { fontSize: 11, fontWeight: "600", color: "#44403C" },
  sortChipTextActive: { color: "#FFFFFF" },
});
