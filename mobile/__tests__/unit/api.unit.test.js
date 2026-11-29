import { act, renderHook } from "@testing-library/react-native";
import * as Speech from "expo-speech";
import { ImageManipulator } from "expo-image-manipulator";
import {
  apiRequest,
  extractCategories,
  filterAndSortProducts,
  imageAssetToFormFile,
  inferSpeechLang,
  normalizePickedImage,
  parseErrorMessage,
  speakText,
  stopSpeaking,
  stripMarkdown,
  uriToFormFile,
  useIsSpeaking,
} from "../../src/api";

describe("mobile api utilities (unit)", () => {
  it("inferSpeechLang and stripMarkdown handle Indian scripts and markdown syntax", () => {
    expect(inferSpeechLang("ਸਤ ਸ੍ਰੀ ਅਕਾਲ")).toBe("pa-IN");
    expect(inferSpeechLang("नमस्ते")).toBe("hi-IN");
    expect(inferSpeechLang("নমস্কার")).toBe("bn-IN");
    expect(inferSpeechLang("வணக்கம்")).toBe("ta-IN");
    expect(inferSpeechLang("Blue Pottery")).toBe("en-IN");

    expect(stripMarkdown("### **Heading**\n* `item` __one__")).toBe("Heading\n• item one");
  });

  it("extractCategories and filterAndSortProducts filter by category and sort by relevance/price", () => {
    const items = [
      { id: "1", ondc_category: "Home & Decor", retail_price_inr: 900 },
      { id: "2", ondc_category: "Fashion", retail_price_inr: 2500 },
      { id: "3", ondc_category: "home & decor", retail_price_inr: 450 },
    ];

    expect(extractCategories(items)).toEqual([
      { value: "Fashion", count: 1 },
      { value: "Home & Decor", count: 2 },
    ]);

    expect(filterAndSortProducts(items, "ALL", "relevance").map((i) => i.id)).toEqual(["1", "2", "3"]);
    expect(filterAndSortProducts(items, "Fashion", "relevance").map((i) => i.id)).toEqual(["2"]);
    expect(filterAndSortProducts(items, "ALL", "price_asc").map((i) => i.id)).toEqual(["3", "1", "2"]);
    expect(filterAndSortProducts(items, "ALL", "price_desc").map((i) => i.id)).toEqual(["2", "1", "3"]);
  });

  it("speakText, stopSpeaking, and useIsSpeaking coordinate expo-speech state cleanly", async () => {
    const { result, unmount } = await renderHook(() => useIsSpeaking());
    expect(result.current).toBe(false);

    await act(async () => {
      await speakText("**Brass Diya** crafted by hand", "hi-IN");
    });
    expect(Speech.speak).toHaveBeenCalledWith(
      "Brass Diya crafted by hand",
      expect.objectContaining({ language: "hi-IN" })
    );
    expect(result.current).toBe(true);

    await act(async () => {
      stopSpeaking();
    });
    expect(Speech.stop).toHaveBeenCalled();
    expect(result.current).toBe(false);

    await act(async () => {
      await speakText("Handloom Silk", "en-IN");
    });
    expect(result.current).toBe(true);
    await act(async () => {
      Speech.__triggerDone();
    });
    expect(result.current).toBe(false);
    await unmount();
  });

  it("normalizePickedImage downscales >1280px images to JPEG and falls back safely on errors", async () => {
    const largeHeic = { uri: "content://gallery/photo.heic", width: 3000, height: 2000, mimeType: "image/heic" };
    const normalized = await normalizePickedImage(largeHeic);
    expect(normalized).toMatchObject({
      uri: "file:///cache/normalized.jpg",
      mimeType: "image/jpeg",
      fileName: "craft.jpg",
    });

    ImageManipulator.manipulate.mockImplementationOnce(() => {
      throw new Error("Decoder error");
    });
    const fallback = await normalizePickedImage({ uri: "file:///raw.png", mimeType: "image/png" });
    expect(fallback.uri).toBe("file:///raw.png");
  });

  it("uriToFormFile and imageAssetToFormFile pass Expo convertFormDataAsync cleanly", async () => {
    const { convertFormDataAsync } = require("expo/build/winter/fetch/convertFormData");
    const pdfPart = uriToFormFile("file:///docs/grant.pdf", "grant.pdf", "application/pdf");
    expect(pdfPart.name).toBe("grant.pdf");
    expect(pdfPart.type).toBe("application/pdf");
    const pdfBytes = await pdfPart.bytes();
    expect(pdfBytes).toBeInstanceOf(Uint8Array);

    const imgPart = imageAssetToFormFile({ uri: "file:///cache/normalized.jpg", mimeType: "image/jpeg" }, "search.jpg");
    expect(imgPart.name).toBe("search.jpg");
    expect(imgPart.type).toBe("image/jpeg");
    expect(await imgPart.bytes()).toBeInstanceOf(Uint8Array);

    const formData = new FormData();
    formData.append("image", imgPart);
    formData.append("file", pdfPart);
    const { body, boundary } = await convertFormDataAsync(formData);
    expect(body).toBeInstanceOf(Uint8Array);
    expect(boundary).toMatch(/ExpoFetchFormBoundary/);
  });

  it("parseErrorMessage & apiRequest handle JSON detail, array validation, auth headers, and errors", async () => {
    expect(
      await parseErrorMessage({ status: 400, text: async () => JSON.stringify({ detail: "Bad creds" }) })
    ).toBe("Bad creds");
    expect(
      await parseErrorMessage({
        status: 422,
        text: async () => JSON.stringify({ detail: [{ msg: "Invalid price" }] }),
      })
    ).toBe("Invalid price");

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true }),
    });
    const res = await apiRequest("/products", {}, "tok_mob");
    expect(res).toEqual({ ok: true });
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer tok_mob");

    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ detail: "Validation failed" }),
    });
    await expect(apiRequest("/products", {}, "tok_mob")).rejects.toMatchObject({
      message: "Validation failed",
      status: 422,
    });
  });
});
