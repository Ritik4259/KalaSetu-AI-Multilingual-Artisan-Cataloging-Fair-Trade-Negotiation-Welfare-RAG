import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  extractCategories,
  filterAndSortProducts,
  inferSpeechLang,
  parseErrorMessage,
  speakText,
  stopSpeaking,
  stripMarkdown,
  useIsSpeaking,
} from "../../api";

describe("frontend api utilities (unit)", () => {
  it("inferSpeechLang detects supported Indian scripts and defaults to en-IN", () => {
    expect(inferSpeechLang("नमस्ते कारीगर")).toBe("hi-IN");
    expect(inferSpeechLang("ਸਤ ਸ੍ਰੀ ਅਕਾਲ")).toBe("pa-IN");
    expect(inferSpeechLang("নমস্কার")).toBe("bn-IN");
    expect(inferSpeechLang("வணக்கம்")).toBe("ta-IN");
    expect(inferSpeechLang("ನಮಸ್ಕಾರ")).toBe("kn-IN");
    expect(inferSpeechLang("నమస్కారం")).toBe("te-IN");
    expect(inferSpeechLang("નમસ્તે")).toBe("gu-IN");
    expect(inferSpeechLang("നമസ്കാരം")).toBe("ml-IN");
    expect(inferSpeechLang("Handcrafted Phulkari")).toBe("en-IN");
  });

  it("stripMarkdown strips headings, bold/italic markers, code ticks, and list prefixes", () => {
    const raw = "## **Craft Title**\n- **Silk** thread with `natural dye`\n* __Heirloom__ finish";
    expect(stripMarkdown(raw)).toBe("Craft Title\n• Silk thread with natural dye\n• Heirloom finish");
  });

  it("extractCategories deduplicates case-insensitively with accurate counts and sorts alphabetically", () => {
    const items = [
      { id: "1", ondc_category: "Home & Decor" },
      { id: "2", ondc_category: "Fashion" },
      { id: "3", ondc_category: "home & decor" },
      { id: "4", ondc_category: "  " },
      { id: "5", ondc_category: "Art & Collectibles" },
    ];
    expect(extractCategories(items)).toEqual([
      { value: "Art & Collectibles", count: 1 },
      { value: "Fashion", count: 1 },
      { value: "Home & Decor", count: 2 },
    ]);
  });

  it("filterAndSortProducts filters by category and sorts by relevance, low-to-high, and high-to-low", () => {
    const items = [
      { id: "rel1", ondc_category: "Fashion", retail_price_inr: 1500 },
      { id: "rel2", ondc_category: "Home & Decor", retail_price_inr: 800 },
      { id: "rel3", ondc_category: "Fashion", retail_price_inr: 2200 },
      { id: "rel4", ondc_category: "Home & Decor", retail_price_inr: 450 },
    ];

    expect(filterAndSortProducts(items, "ALL", "relevance").map((p) => p.id)).toEqual([
      "rel1",
      "rel2",
      "rel3",
      "rel4",
    ]);
    expect(filterAndSortProducts(items, "Fashion", "relevance").map((p) => p.id)).toEqual(["rel1", "rel3"]);
    expect(filterAndSortProducts(items, "ALL", "price_asc").map((p) => p.id)).toEqual([
      "rel4",
      "rel2",
      "rel1",
      "rel3",
    ]);
    expect(filterAndSortProducts(items, "ALL", "price_desc").map((p) => p.id)).toEqual([
      "rel3",
      "rel1",
      "rel2",
      "rel4",
    ]);
    expect(filterAndSortProducts(items, "home & decor", "price_asc").map((p) => p.id)).toEqual(["rel4", "rel2"]);
  });

  it("speakText, stopSpeaking, and useIsSpeaking synchronize browser speech state", () => {
    const { result } = renderHook(() => useIsSpeaking());
    expect(result.current).toBe(false);

    act(() => {
      speakText("**Phulkari Dupatta**", "pa-IN");
    });
    expect(window.speechSynthesis.cancel).toHaveBeenCalledTimes(1);
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(window.speechSynthesis._lastUtterance.text).toBe("Phulkari Dupatta");
    expect(window.speechSynthesis._lastUtterance.lang).toBe("pa-IN");
    expect(result.current).toBe(true);

    act(() => {
      stopSpeaking();
    });
    expect(window.speechSynthesis.cancel).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(false);

    act(() => {
      speakText("Silk saree");
    });
    expect(result.current).toBe(true);
    act(() => {
      window.speechSynthesis._lastUtterance.onend();
    });
    expect(result.current).toBe(false);
  });

  it("parseErrorMessage handles string detail, FastAPI validation array, and plain text", async () => {
    expect(
      await parseErrorMessage({
        status: 400,
        text: async () => JSON.stringify({ detail: "Invalid username" }),
      })
    ).toBe("Invalid username");

    expect(
      await parseErrorMessage({
        status: 422,
        text: async () => JSON.stringify({ detail: [{ msg: "Field required" }, { msg: "Too short" }] }),
      })
    ).toBe("Field required; Too short");

    expect(
      await parseErrorMessage({
        status: 500,
        text: async () => "Internal Error",
      })
    ).toBe("Internal Error");
  });

  it("apiRequest attaches Bearer token and throws error with HTTP status on failure", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ user_id: "SLR-1" }),
    });

    const data = await apiRequest("/auth/me", {}, "tok_123");
    expect(data).toEqual({ user_id: "SLR-1" });
    const [, reqInit] = fetchSpy.mock.calls[0];
    expect(reqInit.headers.get("Authorization")).toBe("Bearer tok_123");

    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ detail: "Unauthorized" }),
    });

    await expect(apiRequest("/auth/me", {}, "bad_tok")).rejects.toMatchObject({
      message: "Unauthorized",
      status: 401,
    });
  });
});
