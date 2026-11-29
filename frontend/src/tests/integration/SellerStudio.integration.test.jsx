import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SellerStudio from "../../components/SellerStudio";
import { EN_UI } from "../../i18n";

const SAMPLE_LISTINGS = [
  {
    id: "p1",
    title: "Brass Diya Lamp",
    craft_form: "Moradabad Brassware",
    cluster_origin: "Moradabad, UP",
    ondc_category: "Home & Decor",
    material: "Solid Brass",
    dimensions_or_size: "12cm",
    quality_grade: "Hand-cast Grade A",
    strengths: ["Rust-proof polish", "Heavy solid base"],
    craft_heritage_story: "Crafted by fourth-generation brass artisans.",
    retail_price_inr: 900,
    min_walkaway_price_inr: 760,
    wholesale_price_inr: 680,
    min_bulk_qty: 5,
    artisan_confirmation_script: "Brass lamp listed.",
    detected_language: "en-IN",
    gi_tag_eligible: false,
  },
  {
    id: "p2",
    title: "Patiala Phulkari Dupatta",
    craft_form: "Phulkari",
    cluster_origin: "Patiala, Punjab",
    ondc_category: "Fashion",
    material: "Pure silk thread on khaddar",
    dimensions_or_size: "2.25m",
    quality_grade: "Pure Pat Silk Embroidery",
    strengths: ["Colorfast natural dye", "Lightweight drape"],
    craft_heritage_story: "Intricate hand embroidery from Punjab craft clusters.",
    retail_price_inr: 2400,
    min_walkaway_price_inr: 2050,
    wholesale_price_inr: 1850,
    min_bulk_qty: 5,
    artisan_confirmation_script: "Phulkari listed.",
    detected_language: "pa-IN",
    gi_tag_eligible: true,
  },
];

describe("SellerStudio Flows (integration)", () => {
  const user = { user_id: "SLR-1", username: "rani_artisan", role: "seller" };

  function mockSellerApi() {
    let quickCount = 0;
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
      const path = String(url);
      const method = (init.method || "GET").toUpperCase();

      if (path.endsWith("/seller/products") && method === "GET") {
        return { ok: true, json: async () => SAMPLE_LISTINGS };
      }
      if (path.endsWith("/catalog/generate") && method === "POST") {
        quickCount += 1;
        if (quickCount === 1) {
          return {
            ok: true,
            json: async () => ({
              status: "incomplete",
              missing_fields: [{ field: "price", label: "Product Price", what_to_add: "Add ₹ selling price." }],
              guidance_message: "Please mention your selling price.",
              partial_data: { title: "Terracotta Vase", quality_grade: "Hand-thrown clay" },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            ...SAMPLE_LISTINGS[0],
            id: "p_new",
            title: "Terracotta Vase",
            artisan_confirmation_script: "Terracotta Vase listed at 750 rupees.",
            detected_language: "en-IN",
          }),
        };
      }
      if (path.endsWith("/translate")) {
        const b = JSON.parse(init.body);
        return { ok: true, json: async () => ({ translated_text: `[${b.target_language}] ${b.text}`, speech_lang: "hi-IN" }) };
      }
      if (path.endsWith("/products/enrich")) {
        return {
          ok: true,
          json: async () => ({
            craft_heritage_story: "AI-written heritage story preserving local craft lineage.",
            artisan_confirmation_script: "Aapka product safaltapoorvak darj ho gaya hai.",
          }),
        };
      }
      if (path.endsWith("/products/manual")) {
        return {
          ok: true,
          json: async () => ({ ...SAMPLE_LISTINGS[1], id: "p_manual", title: "Blue Pottery Bowl" }),
        };
      }
      if (path.includes("/api/products/") && method === "PATCH") {
        const b = JSON.parse(init.body);
        return { ok: true, json: async () => ({ ...SAMPLE_LISTINGS[0], ...b }) };
      }
      if (path.includes("/schemes/ask")) {
        return {
          ok: true,
          json: async () => ({ answer: "**PM Vishwakarma** offers ₹15,000 toolkit grant.", sources: ["pm-vishwakarma"] }),
        };
      }
      if (path.endsWith("/schemes/upload-pdf")) {
        return {
          ok: true,
          json: async () => ({ title: "UP Grant", chunks_indexed: 3, doc_id: "doc_1" }),
        };
      }
      if (path.includes("/help/growth")) {
        return {
          ok: true,
          json: async () => ({
            answer: "Use export-safe kraft packaging and list on **ONDC**.",
            suggested_platforms: ["ONDC", "Amazon Karigar"],
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
  }

  it("handles Quick Mode incomplete validation, guidance translation, publish TTS, and Detailed Mode AI enrich", async () => {
    const speakSpy = vi.fn();
    const notifySuccess = vi.fn();
    mockSellerApi();

    const { container } = render(
      <SellerStudio
        token="tok_s"
        user={user}
        t={EN_UI}
        defaultTargetLanguage="Hindi"
        speakText={speakSpy}
        notifyError={vi.fn()}
        notifySuccess={notifySuccess}
      />
    );

    const fileInput = container.querySelector('input[type="file"]');
    const imgFile = new File(["imgbytes"], "vase.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });

    fireEvent.change(
      screen.getByPlaceholderText(/Patiala pure silk Phulkari dupatta/i),
      { target: { value: "Terracotta Vase" } }
    );
    fireEvent.click(screen.getByRole("button", { name: EN_UI.checkPublishBtn }));

    await waitFor(() => {
      expect(screen.getByText("Missing: Product Price")).toBeInTheDocument();
    });

    // Quick publish succeeds on second attempt with full details
    fireEvent.change(
      screen.getByPlaceholderText(/Patiala pure silk Phulkari dupatta/i),
      { target: { value: "Terracotta Vase, ₹750, kiln-fired clay, smooth waterproof finish" } }
    );
    fireEvent.click(screen.getByRole("button", { name: EN_UI.checkPublishBtn }));

    await waitFor(() => {
      expect(screen.getByText("Terracotta Vase")).toBeInTheDocument();
    });
    expect(speakSpy).toHaveBeenCalledWith("Terracotta Vase listed at 750 rupees.", "en-IN");
    expect(notifySuccess).toHaveBeenCalledWith('Published "Terracotta Vase"!');

    // Detailed mode AI Auto-Write Story + manual publish
    fireEvent.click(screen.getByRole("button", { name: EN_UI.detailedModeBtn }));
    fireEvent.change(screen.getByPlaceholderText("e.g., Handwoven Patiala Phulkari Dupatta"), {
      target: { value: "Blue Pottery Bowl" },
    });
    fireEvent.change(screen.getByPlaceholderText("1500"), { target: { value: "1200" } });
    fireEvent.change(screen.getByPlaceholderText("1250"), { target: { value: "1000" } });
    fireEvent.change(screen.getByPlaceholderText("1100"), { target: { value: "900" } });
    fireEvent.change(screen.getByPlaceholderText(/Grade-A hand-stitched/i), { target: { value: "Hand-painted ceramic" } });
    fireEvent.change(screen.getByPlaceholderText(/Colorfast natural dyes/i), { target: { value: "Lead-free glaze" } });

    fireEvent.click(screen.getByRole("button", { name: EN_UI.autoWriteStory }));
    await waitFor(() => {
      expect(screen.getByDisplayValue(/AI-written heritage story/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: EN_UI.publishManualBtn }));
    await waitFor(() => {
      expect(screen.getByText("Blue Pottery Bowl")).toBeInTheDocument();
    });
  });

  it("filters & sorts My Listings, updates inline prices, and exports ONDC Catalog JSON", async () => {
    mockSellerApi();
    render(
      <SellerStudio
        token="tok_s"
        user={user}
        t={EN_UI}
        defaultTargetLanguage="Hindi"
        speakText={vi.fn()}
        notifyError={vi.fn()}
        notifySuccess={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(`${EN_UI.tabMyListings} (2)`)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: `${EN_UI.tabMyListings} (2)` }));

    // High-to-Low sort puts ₹2400 Patiala Phulkari Dupatta first
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "price_desc" } });
    const titlesHigh = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titlesHigh[0]).toBe("Patiala Phulkari Dupatta");
    expect(titlesHigh[1]).toBe("Brass Diya Lamp");

    // Category filter narrows to Home & Decor
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Home & Decor" } });
    expect(screen.queryByText("Patiala Phulkari Dupatta")).not.toBeInTheDocument();
    expect(screen.getByText("Brass Diya Lamp")).toBeInTheDocument();

    // Edit prices inline and export ONDC JSON
    fireEvent.click(screen.getByRole("button", { name: EN_UI.editPricesBtn }));
    fireEvent.click(screen.getByRole("button", { name: EN_UI.savePricesBtn }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: EN_UI.savePricesBtn })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: EN_UI.exportOndcBtn }));
    expect(screen.getByText("ONDC Retail Catalog JSON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: EN_UI.copyJsonBtn }));
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
  });

  it("queries Seller Help Hub predefined chips for Schemes & Growth Guide and uploads scheme PDF", async () => {
    mockSellerApi();
    const { container } = render(
      <SellerStudio
        token="tok_s"
        user={user}
        t={EN_UI}
        defaultTargetLanguage="Hindi"
        speakText={vi.fn()}
        notifyError={vi.fn()}
        notifySuccess={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: EN_UI.tabHelpHub }));
    fireEvent.click(screen.getByText("How much cluster funding does SFURTI offer?"));

    await waitFor(() => {
      expect(screen.getByText(/PM Vishwakarma offers ₹15,000 toolkit grant/)).toBeInTheDocument();
    });

    // PDF Upload
    fireEvent.change(screen.getByPlaceholderText(/UP ODOP Artisans Grant/i), { target: { value: "UP Grant" } });
    const pdfInput = container.querySelector('input[accept="application/pdf"]');
    fireEvent.change(pdfInput, {
      target: { files: [new File(["%PDF"], "grant.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: EN_UI.uploadPdfBtn }));

    await waitFor(() => {
      expect(screen.getByText(/3 chunk\(s\)/)).toBeInTheDocument();
    });

    // Switch to Growth Guide and tap suggested question
    fireEvent.click(screen.getByRole("button", { name: EN_UI.subTabGrowth }));
    fireEvent.click(screen.getByText("How can I increase profit margins and attract corporate bulk buyers?"));

    await waitFor(() => {
      expect(screen.getByText(/Use export-safe kraft packaging/)).toBeInTheDocument();
      expect(screen.getAllByText("Amazon Karigar").length).toBeGreaterThanOrEqual(2);
    });
  });
});
