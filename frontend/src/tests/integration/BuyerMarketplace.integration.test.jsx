import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BuyerMarketplace from "../../components/BuyerMarketplace";
import { speakText } from "../../api";
import { EN_UI } from "../../i18n";

const MARKET_PRODUCTS = [
  {
    id: "c1",
    title: "Handcrafted Brass Peacock Lamp",
    craft_form: "Moradabad Brassware",
    cluster_origin: "Moradabad",
    ondc_category: "Home & Decor",
    material: "Solid Brass",
    dimensions_or_size: "18cm",
    quality_grade: "Heirloom Cast",
    strengths: ["Antiqued finish", "Heavy base"],
    craft_heritage_story: "Forged in Moradabad brass workshops.",
    retail_price_inr: 1200,
    wholesale_price_inr: 950,
    min_bulk_qty: 5,
    seller_username: "brass_master",
  },
  {
    id: "c2",
    title: "Patiala Silk Phulkari Dupatta",
    craft_form: "Phulkari",
    cluster_origin: "Patiala",
    ondc_category: "Fashion",
    material: "Silk floss & cotton",
    dimensions_or_size: "2.25m",
    quality_grade: "Pure Pat Embroidery",
    strengths: ["Colorfast dyes", "Hand-stitched"],
    craft_heritage_story: "Woven and embroidered in Patiala.",
    retail_price_inr: 2500,
    wholesale_price_inr: 2000,
    min_bulk_qty: 5,
    seller_username: "rani_artisan",
  },
  {
    id: "c3",
    title: "Terracotta Clay Planter",
    craft_form: "Pottery",
    cluster_origin: "Bankura",
    ondc_category: "Home & Decor",
    material: "Natural clay",
    dimensions_or_size: "20cm",
    quality_grade: "Kiln baked",
    strengths: ["Breathable roots"],
    craft_heritage_story: "Wheel-thrown by Bankura potters.",
    retail_price_inr: 450,
    wholesale_price_inr: 350,
    min_bulk_qty: 5,
    seller_username: "bankura_clay",
  },
];

describe("BuyerMarketplace Filter, Sort, Search, Bargain & Checkout (integration)", () => {
  const buyer = { user_id: "BYR-1", username: "buyer_one", role: "buyer" };

  function mockBuyerApi() {
    let ordersState = [];
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
      const path = String(url);
      const method = (init.method || "GET").toUpperCase();

      if (path.endsWith("/products") && method === "GET") {
        return { ok: true, json: async () => MARKET_PRODUCTS };
      }
      if (path.endsWith("/orders") && method === "GET") {
        return { ok: true, json: async () => ordersState };
      }
      if (path.endsWith("/products/visual-search") && method === "POST") {
        const fd = init.body;
        const q = String(fd.get("query_text") || "");
        if (q === "nomatch") return { ok: true, json: async () => [] };
        return { ok: true, json: async () => [MARKET_PRODUCTS[1], MARKET_PRODUCTS[0]] };
      }
      if (path.endsWith("/negotiate") && method === "POST") {
        return {
          ok: true,
          json: async () => ({
            reply: "Deal agreed at ₹1100 per unit!",
            detected_language: "English",
            status: "accepted",
            agreed_unit_price: 1100,
            quantity: 2,
            round_count: 1,
          }),
        };
      }
      if (path.endsWith("/orders") && method === "POST") {
        const created = {
          order_id: "ORD-9001",
          product_id: "c1",
          unit_price_inr: 1100,
          quantity: 2,
          total_price_inr: 2200,
          purchase_type: "negotiated",
          item_details: MARKET_PRODUCTS[0],
        };
        ordersState = [created];
        return { ok: true, json: async () => created };
      }
      if (path.endsWith("/translate")) {
        const b = JSON.parse(init.body);
        return { ok: true, json: async () => ({ translated_text: `[${b.target_language}] ${b.text}`, speech_lang: "hi-IN" }) };
      }
      return { ok: true, json: async () => ({}) };
    });
  }

  it("filters by category, sorts by Price Low->High, High->Low, and Relevance, and handles visual search + No match found", async () => {
    mockBuyerApi();
    render(
      <BuyerMarketplace
        token="tok_b"
        user={buyer}
        t={EN_UI}
        defaultTargetLanguage="Hindi"
        speakText={vi.fn()}
        notifyError={vi.fn()}
        notifySuccess={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText("Handcrafted Brass Peacock Lamp").length).toBeGreaterThan(0);
    });

    // Sort Low to High orders catalog list cheapest -> most expensive
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "price_asc" } });
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Terracotta Clay Planter",
      "Handcrafted Brass Peacock Lamp",
      "Patiala Silk Phulkari Dupatta",
    ]);

    // Sort High to Low orders catalog list most expensive -> cheapest
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "price_desc" } });
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Patiala Silk Phulkari Dupatta",
      "Handcrafted Brass Peacock Lamp",
      "Terracotta Clay Planter",
    ]);

    // Sort Relevance restores initial order
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "relevance" } });
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Handcrafted Brass Peacock Lamp",
      "Patiala Silk Phulkari Dupatta",
      "Terracotta Clay Planter",
    ]);

    // Filter by Fashion hides non-Fashion items and selects Patiala Phulkari Dupatta
    fireEvent.click(screen.getByRole("button", { name: "Fashion (1)" }));
    expect(screen.queryByText("Terracotta Clay Planter")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Patiala Silk Phulkari Dupatta");
    });

    // Reset filter via All Categories
    fireEvent.click(screen.getByRole("button", { name: "All Categories (3)" }));
    expect(screen.getByText("Terracotta Clay Planter")).toBeInTheDocument();

    // Visual/text search returning empty triggers No match found & Show All Crafts recovery
    fireEvent.change(screen.getByPlaceholderText(EN_UI.searchPlaceholder), { target: { value: "nomatch" } });
    fireEvent.click(screen.getByRole("button", { name: EN_UI.findCraftsBtn }));

    await waitFor(() => {
      expect(screen.getByText(EN_UI.noMatchFoundTitle)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: EN_UI.showAllCraftsBtn }));
    await waitFor(() => {
      expect(screen.getByText("Terracotta Clay Planter")).toBeInTheDocument();
    });
  });

  it("negotiates a deal, plays/stops chat audio, completes checkout, and displays order in My Orders", async () => {
    const speakSpy = vi.fn((txt, lang) => speakText(txt, lang));
    mockBuyerApi();

    render(
      <BuyerMarketplace
        token="tok_b"
        user={buyer}
        t={EN_UI}
        defaultTargetLanguage="Hindi"
        speakText={speakSpy}
        notifyError={vi.fn()}
        notifySuccess={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(EN_UI.chatPlaceholder)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText(EN_UI.chatPlaceholder), {
      target: { value: "Can you do ₹1100 each for 2 units?" },
    });
    fireEvent.click(screen.getByRole("button", { name: EN_UI.sendBtn }));

    await waitFor(() => {
      expect(screen.getByText("Deal agreed at ₹1100 per unit!")).toBeInTheDocument();
    });

    // Trigger speech on agent chat bubble and verify Stop control halts it
    const listenButtons = screen.getAllByRole("button", { name: "🔊 Listen" });
    await act(async () => {
      fireEvent.click(listenButtons[listenButtons.length - 1]);
    });
    expect(speakSpy).toHaveBeenCalled();

    const stopBtn = screen.getAllByRole("button", { name: "⏹ Stop" })[0];
    fireEvent.click(stopBtn);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();

    // Checkout negotiated deal
    fireEvent.click(screen.getByRole("button", { name: EN_UI.completePurchaseBtn }));
    await waitFor(() => {
      expect(screen.getByText("ORD-9001")).toBeInTheDocument();
      expect(screen.getByText(/₹2200/)).toBeInTheDocument();
    });
  });
});
