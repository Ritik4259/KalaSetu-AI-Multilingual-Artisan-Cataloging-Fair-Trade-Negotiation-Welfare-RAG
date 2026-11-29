import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Speech from "expo-speech";
import SellerStudio from "../../src/screens/SellerStudio";
import { EN_UI } from "../../src/i18n";

const SELLER_ITEMS = [
  {
    id: "sp1",
    title: "Brass Lamp Set",
    craft_form: "Brassware",
    cluster_origin: "Moradabad",
    ondc_category: "Home & Decor",
    quality_grade: "Solid Brass Cast",
    strengths: ["Heavy finish"],
    craft_heritage_story: "Traditional brass work.",
    retail_price_inr: 1100,
    min_walkaway_price_inr: 900,
    wholesale_price_inr: 800,
    min_bulk_qty: 5,
    artisan_confirmation_script: "Brass Lamp listed.",
    detected_language: "en-IN",
  },
  {
    id: "sp2",
    title: "Silk Phulkari Shawl",
    craft_form: "Phulkari",
    cluster_origin: "Patiala",
    ondc_category: "Fashion",
    quality_grade: "Pure Pat Silk",
    strengths: ["Natural dye"],
    craft_heritage_story: "Heritage needlework.",
    retail_price_inr: 2800,
    min_walkaway_price_inr: 2400,
    wholesale_price_inr: 2100,
    min_bulk_qty: 5,
    artisan_confirmation_script: "Shawl listed.",
    detected_language: "pa-IN",
  },
];

describe("Mobile SellerStudio (integration)", () => {
  const user = { user_id: "SLR-1", username: "rani_artisan", role: "seller" };

  function installSellerFetchMock() {
    let quickCalls = 0;
    const recordedBodies = {};
    global.fetch.mockImplementation(async (url, init = {}) => {
      const path = String(url);
      const method = (init.method || "GET").toUpperCase();

      if (path.endsWith("/seller/products") && method === "GET") {
        return { ok: true, json: async () => SELLER_ITEMS };
      }
      if (path.endsWith("/catalog/transcribe") && method === "POST") {
        recordedBodies.transcribe = init.body;
        return { ok: true, json: async () => ({ transcript: "Patiala silk phulkari ₹1800 pure silk colorfast" }) };
      }
      if (path.endsWith("/catalog/generate") && method === "POST") {
        recordedBodies.generate = init.body;
        quickCalls += 1;
        if (quickCalls === 1) {
          return {
            ok: true,
            json: async () => ({
              status: "incomplete",
              missing_fields: [{ field: "strengths", label: "Strengths", what_to_add: "Add key plus points." }],
              guidance_message: "Please mention strengths.",
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            ...SELLER_ITEMS[1],
            id: "sp_quick",
            title: "Phulkari Bridal Dupatta",
            artisan_confirmation_script: "Listed Bridal Dupatta!",
            detected_language: "en-IN",
          }),
        };
      }
      if (path.endsWith("/products/manual") && method === "POST") {
        recordedBodies.manual = init.body;
        return {
          ok: true,
          json: async () => ({ ...SELLER_ITEMS[1], id: "sp_manual", title: "Kalamkari Wall Hanging" }),
        };
      }
      if (path.includes("/api/products/") && method === "PATCH") {
        return { ok: true, json: async () => ({ ...SELLER_ITEMS[0], retail_price_inr: 1350 }) };
      }
      if (path.includes("/schemes/ask")) {
        return { ok: true, json: async () => ({ answer: "ONDC requires PAN, GST/Exemption & bank account." }) };
      }
      if (path.endsWith("/schemes/upload-pdf")) {
        recordedBodies.pdf = init.body;
        return { ok: true, json: async () => ({ title: "PM Grant", chunks_indexed: 4 }) };
      }
      if (path.includes("/help/growth")) {
        return { ok: true, json: async () => ({ answer: "Set Floor Guard around 85% of retail price." }) };
      }
      if (path.endsWith("/translate")) {
        const b = JSON.parse(init.body);
        return { ok: true, json: async () => ({ translated_text: `[${b.target_language}] ${b.text}`, speech_lang: "hi-IN" }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    return recordedBodies;
  }

  it("captures camera/gallery photos, records & transcribes voice audio with Expo bytes parts, validates & publishes listings", async () => {
    const recorded = installSellerFetchMock();
    const notifySuccess = jest.fn();

    const { getByText, getByDisplayValue } = await render(
      <SellerStudio token="t1" user={user} t={EN_UI} notifyError={jest.fn()} notifySuccess={notifySuccess} />
    );

    // Camera capture normalizes image before upload
    await fireEvent.press(getByText("📷 Camera"));
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();

    // Voice record start -> stop -> transcribe uses uriToFormFile bytes()
    await fireEvent.press(getByText(EN_UI.speakBtn));
    expect(getByText(EN_UI.stopSpeakBtn)).toBeTruthy();

    await fireEvent.press(getByText(EN_UI.stopSpeakBtn));
    await waitFor(() => {
      expect(getByDisplayValue(/Patiala silk phulkari/i)).toBeTruthy();
    });
    const audioEntry = recorded.transcribe.get("audio");
    expect(typeof audioEntry.bytes).toBe("function");

    // Incomplete check shows missing fields, then second publish succeeds + speaks confirmation
    await fireEvent.press(getByText(EN_UI.checkPublishBtn));
    await waitFor(() => {
      expect(getByText("Missing: Strengths")).toBeTruthy();
    });

    await fireEvent.press(getByText(EN_UI.checkPublishBtn));
    await waitFor(() => {
      expect(getByText("Phulkari Bridal Dupatta")).toBeTruthy();
    });
    expect(typeof recorded.generate.get("image").bytes).toBe("function");
    expect(Speech.speak).toHaveBeenCalledWith("Listed Bridal Dupatta!", expect.any(Object));
    expect(notifySuccess).toHaveBeenCalledWith('Published "Phulkari Bridal Dupatta"!');

    // Detailed mode lets seller pick Category chip cleanly
    await fireEvent.press(getByText(EN_UI.detailedModeBtn));
    await fireEvent.press(getByText("Fashion"));
    expect(getByText(EN_UI.labelCategory)).toBeTruthy();
    await fireEvent.press(getByText(EN_UI.publishManualBtn));
    await waitFor(() => {
      expect(getByText("Kalamkari Wall Hanging")).toBeTruthy();
    });
    expect(recorded.manual.get("ondc_category")).toBe("Fashion");
    expect(typeof recorded.manual.get("image").bytes).toBe("function");
  });

  it("filters & sorts My Listings cleanly by category and price", async () => {
    installSellerFetchMock();
    const { getByText, queryByText } = await render(
      <SellerStudio token="t1" user={user} t={EN_UI} notifyError={jest.fn()} notifySuccess={jest.fn()} />
    );

    await waitFor(() => {
      expect(getByText(`${EN_UI.tabMyListings} (2)`)).toBeTruthy();
    });
    await fireEvent.press(getByText(`${EN_UI.tabMyListings} (2)`));

    // Category filter hides Brass Lamp Set when Fashion is active
    await fireEvent.press(getByText("Fashion (1)"));
    expect(queryByText("Brass Lamp Set")).toBeNull();
    expect(getByText("Silk Phulkari Shawl")).toBeTruthy();

    await fireEvent.press(getByText(`${EN_UI.allCategories} (2)`));
    await fireEvent.press(getByText(EN_UI.sortPriceHighLow));
    expect(getByText("Brass Lamp Set")).toBeTruthy();
  });

  it("uses predefined suggested questions on Schemes and Growth Guide plus ONDC JSON & PDF indexing", async () => {
    const recorded = installSellerFetchMock();
    const { getByText, getByPlaceholderText, getAllByText } = await render(
      <SellerStudio token="t1" user={user} t={EN_UI} notifyError={jest.fn()} notifySuccess={jest.fn()} />
    );

    // Export ONDC Catalog JSON from My Listings
    await waitFor(() => {
      expect(getByText(`${EN_UI.tabMyListings} (2)`)).toBeTruthy();
    });
    await fireEvent.press(getByText(`${EN_UI.tabMyListings} (2)`));
    await fireEvent.press(getAllByText(EN_UI.exportOndcBtn)[0]);
    expect(getByText("ONDC Catalog JSON")).toBeTruthy();
    await fireEvent.press(getByText(EN_UI.copyJsonBtn));
    expect(Clipboard.setStringAsync).toHaveBeenCalled();
    await fireEvent.press(getByText(EN_UI.closeBtn));

    // Help Hub: Schemes suggested chip
    await fireEvent.press(getByText(EN_UI.tabHelpHub));
    await fireEvent.press(getByText("What documents are needed for ONDC onboarding?"));
    await waitFor(() => {
      expect(getByText(/ONDC requires PAN, GST\/Exemption & bank account/)).toBeTruthy();
    });

    // PDF Upload via uriToFormFile (.bytes())
    await fireEvent.changeText(getByPlaceholderText("Scheme PDF Title"), "PM Grant");
    await fireEvent.press(getByText("Choose PDF File"));
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalled();
    await fireEvent.press(getByText(EN_UI.uploadPdfBtn));
    await waitFor(() => {
      expect(getByText(/Indexed PM Grant \(4 chunk\(s\)\)/)).toBeTruthy();
    });
    expect(typeof recorded.pdf.get("file").bytes).toBe("function");

    // Help Hub: Growth Guide suggested chip
    await fireEvent.press(getByText(EN_UI.subTabGrowth));
    await fireEvent.press(getByText("How should I set my Floor Guard and Bulk Tier prices on KalaSetu?"));
    await waitFor(() => {
      expect(getByText(/Set Floor Guard around 85% of retail price/)).toBeTruthy();
    });
  });
});
