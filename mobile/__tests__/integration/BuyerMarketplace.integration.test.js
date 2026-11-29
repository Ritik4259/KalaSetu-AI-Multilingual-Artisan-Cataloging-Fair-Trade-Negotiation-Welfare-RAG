import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import * as Speech from "expo-speech";
import BuyerMarketplace from "../../src/screens/BuyerMarketplace";
import { EN_UI } from "../../src/i18n";

const MOB_PRODUCTS = [
  {
    id: "m1",
    title: "Brass Diya Stand",
    craft_form: "Moradabad Brassware",
    cluster_origin: "Moradabad",
    ondc_category: "Home & Decor",
    quality_grade: "Solid Cast",
    craft_heritage_story: "Forged by master artisans.",
    retail_price_inr: 1200,
    wholesale_price_inr: 950,
    min_bulk_qty: 5,
  },
  {
    id: "m2",
    title: "Patiala Phulkari Stole",
    craft_form: "Phulkari",
    cluster_origin: "Patiala",
    ondc_category: "Fashion",
    quality_grade: "Pure Pat Silk",
    craft_heritage_story: "Embroidered silk floss.",
    retail_price_inr: 2600,
    wholesale_price_inr: 2100,
    min_bulk_qty: 5,
  },
  {
    id: "m3",
    title: "Bankura Horse Terracotta",
    craft_form: "Terracotta",
    cluster_origin: "Bankura",
    ondc_category: "Home & Decor",
    quality_grade: "Kiln Baked",
    craft_heritage_story: "Ancient potter tradition.",
    retail_price_inr: 500,
    wholesale_price_inr: 400,
    min_bulk_qty: 5,
  },
];

describe("Mobile BuyerMarketplace Camera, FormData, Filter/Sort, Bargain & Orders (integration)", () => {
  const buyer = { user_id: "BYR-2", username: "anita_buyer", role: "buyer" };

  function installBuyerFetchMock() {
    let orders = [];
    const captured = {};
    global.fetch.mockImplementation(async (url, init = {}) => {
      const path = String(url);
      const method = (init.method || "GET").toUpperCase();

      if (path.endsWith("/products") && method === "GET") {
        return { ok: true, json: async () => MOB_PRODUCTS };
      }
      if (path.endsWith("/orders") && method === "GET") {
        return { ok: true, json: async () => orders };
      }
      if (path.endsWith("/products/visual-search") && method === "POST") {
        captured.searchForm = init.body;
        const q = init.body.get("query_text");
        if (q === "empty") return { ok: true, json: async () => [] };
        return { ok: true, json: async () => [MOB_PRODUCTS[1], MOB_PRODUCTS[2]] };
      }
      if (path.endsWith("/negotiate") && method === "POST") {
        return {
          ok: true,
          json: async () => ({
            reply: "Confirmed ₹1100 per piece!",
            detected_language: "English",
            status: "accepted",
            agreed_unit_price: 1100,
            quantity: 2,
            round_count: 1,
          }),
        };
      }
      if (path.endsWith("/orders") && method === "POST") {
        const ord = {
          order_id: "ORD-M10",
          product_id: "m1",
          unit_price_inr: 1100,
          quantity: 2,
          total_price_inr: 2200,
          purchase_type: "negotiated",
          item_details: MOB_PRODUCTS[0],
        };
        orders = [ord];
        return { ok: true, json: async () => ord };
      }
      if (path.endsWith("/translate")) {
        const b = JSON.parse(init.body);
        return { ok: true, json: async () => ({ translated_text: `[${b.target_language}] ${b.text}`, speech_lang: "hi-IN" }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    return captured;
  }

  it("captures camera & gallery photos using ExpoFile bytes(), handles No match found, filters category & sorts by price/relevance", async () => {
    const captured = installBuyerFetchMock();
    const { getByText, getByPlaceholderText, queryByText } = await render(
      <BuyerMarketplace token="tb" user={buyer} t={EN_UI} notifyError={jest.fn()} notifySuccess={jest.fn()} />
    );

    await waitFor(() => {
      expect(getByText("Moradabad Brassware • ₹1200")).toBeTruthy();
    });

    // Camera capture button sends JPEG FormDataPart with .bytes()
    await fireEvent.press(getByText("📸 Camera"));
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    expect(getByText(EN_UI.uploadedSearchPhotoTitle)).toBeTruthy();

    await fireEvent.press(getByText(EN_UI.findCraftsBtn));
    const cameraImagePart = captured.searchForm.get("image");
    expect(typeof cameraImagePart.bytes).toBe("function");
    expect(cameraImagePart.type).toBe("image/jpeg");
    expect(await cameraImagePart.bytes()).toBeInstanceOf(Uint8Array);

    // Reset and pick from Gallery (HEIC converted to JPEG)
    await fireEvent.press(getByText(EN_UI.showAllBtn));
    await fireEvent.press(getByText("🖼️ Gallery"));
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(getByText(EN_UI.uploadedSearchPhotoTitle)).toBeTruthy();

    // Filter by Fashion hides non-Fashion crafts and selects Phulkari
    await fireEvent.press(getByText("Fashion (1)"));
    expect(queryByText("Terracotta • ₹500")).toBeNull();
    expect(getByText("Patiala Phulkari Stole")).toBeTruthy();

    // Reset filter and verify Low->High sort works
    await fireEvent.press(getByText(`${EN_UI.allCategories} (3)`));
    await fireEvent.press(getByText(EN_UI.sortPriceLowHigh));
    expect(getByText("Terracotta • ₹500")).toBeTruthy();

    // Empty search displays "No match found" & recovery
    await fireEvent.press(getByText(EN_UI.removeBtn));
    await fireEvent.changeText(getByPlaceholderText(EN_UI.searchPlaceholder), "empty");
    await fireEvent.press(getByText(EN_UI.findCraftsBtn));
    await waitFor(() => {
      expect(getByText(EN_UI.noMatchFoundTitle)).toBeTruthy();
    });
    await fireEvent.press(getByText(EN_UI.showAllCraftsBtn));
    await waitFor(() => {
      expect(getByText("Moradabad Brassware • ₹1200")).toBeTruthy();
    });
  });

  it("negotiates a price, speaks & stops chat audio, completes checkout, and shows order in My Orders", async () => {
    installBuyerFetchMock();
    const { getByText, getByPlaceholderText, getAllByText } = await render(
      <BuyerMarketplace token="tb" user={buyer} t={EN_UI} notifyError={jest.fn()} notifySuccess={jest.fn()} />
    );

    await waitFor(() => {
      expect(getByPlaceholderText(EN_UI.chatPlaceholder)).toBeTruthy();
    });

    await fireEvent.changeText(getByPlaceholderText(EN_UI.chatPlaceholder), "Will you accept ₹1100 each for 2?");
    await fireEvent.press(getByText(EN_UI.sendBtn));

    await waitFor(() => {
      expect(getByText("Confirmed ₹1100 per piece!")).toBeTruthy();
    });

    // Listen to agent reply and verify inline Stop control works
    const listenBtns = getAllByText("🔊 Listen");
    await fireEvent.press(listenBtns[listenBtns.length - 1]);
    expect(Speech.speak).toHaveBeenCalled();

    const stopBtns = getAllByText("⏹ Stop");
    await fireEvent.press(stopBtns[0]);
    expect(Speech.stop).toHaveBeenCalled();

    // Checkout negotiated order
    await fireEvent.press(getByText(EN_UI.completePurchaseBtn));
    await waitFor(() => {
      expect(getByText("ORD-M10")).toBeTruthy();
      expect(getByText(/₹2200/)).toBeTruthy();
    });
  });
});
