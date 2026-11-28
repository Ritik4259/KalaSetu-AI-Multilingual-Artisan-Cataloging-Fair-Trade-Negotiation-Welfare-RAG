import io
import os
import re
from pathlib import Path
import chromadb
from google.genai import errors as genai_errors
from google.genai import types
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from config import vertex_client
from errors import MediaValidationError, UpstreamVertexError

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_CHROMA_PATH = BACKEND_DIR / "chroma_db"

EMBEDDING_MODEL = "gemini-embedding-2"
EMBEDDING_DIMS = 768

_CLIENT_CACHE: dict[str, chromadb.ClientAPI] = {}

SCHEME_DOCS = [
    {
        "id": "pm_vishwakarma",
        "title": "PM Vishwakarma Scheme (Ministry of MSME)",
        "text": (
            "PM Vishwakarma supports 18 traditional trades including carpenters, blacksmiths, potters, "
            "sculptors, cobblers, basket/mat/broom weavers, and toy makers. "
            "Benefits: (1) PM Vishwakarma Certificate and ID Card. "
            "(2) Skill training with ₹500/day stipend. "
            "(3) Toolkit incentive of ₹15,000 via e-RUPI vouchers. "
            "(4) Collateral-free loans up to ₹1 lakh (1st tranche, 18 months) and ₹2 lakh "
            "(2nd tranche, 30 months) at 5% concessional interest. Apply free at nearest CSC with Aadhaar."
        ),
    },
    {
        "id": "sfurti_cluster",
        "title": "SFURTI (Scheme of Fund for Regeneration of Traditional Industries)",
        "text": (
            "SFURTI organizes traditional artisans into clusters to provide Common Facility Centers (CFCs), "
            "modern machinery, raw material banks, design intervention, and packaging support. "
            "Heritage clusters (1000+ artisans) receive up to ₹5 crore; Major clusters (500-1000 artisans) up to ₹2.5 crore."
        ),
    },
    {
        "id": "ondc_onboarding",
        "title": "ONDC (Open Network for Digital Commerce) Artisan Onboarding",
        "text": (
            "Artisans sell across multiple buyer apps (Paytm, Mystore, Craftsvilla) via one ONDC Seller App. "
            "Required documents: Aadhaar Card, PAN Card, Bank Account details, and GSTIN (or GST Enrolment ID "
            "for goods turnover below ₹40 lakh). Zero listing fee with doorstep logistics."
        ),
    },
    {
        "id": "gi_tag_auth",
        "title": "Geographical Indication (GI) Tag Authorized User Registration",
        "text": (
            "Artisans producing registered GI crafts (Phulkari, Banarasi Saree, Channapatna Toys, Moradabad Metal Craft) "
            "can register as Authorized Users at the GI Registry or District Industries Centre (DIC) "
            "to use the official GI logo and command 20-35% higher export prices."
        ),
    },
]

GROWTH_DOCS = [
    {
        "id": "kalasetu_interface_guide",
        "title": "Using KalaSetu Seller Studio Effectively",
        "text": (
            "How to use KalaSetu Seller Studio: (1) Use Quick Voice/Note Mode when listing fast by photo + speech, "
            "making sure to mention Product Name, Price, Quality, and Strengths (plus points). "
            "(2) Use Detailed Form Mode when entering specifications manually field by field. "
            "(3) Set Floor Guard carefully (usually 80-88% of retail price) and Bulk Tier (e.g. 5+ units) "
            "so automated bargaining protects fair wages while winning wholesale orders. "
            "(4) Export ONDC Catalog JSON anytime from My Listings to reuse structured retail metadata."
        ),
        "platforms": ["KalaSetu Studio", "ONDC Seller Apps"],
    },
    {
        "id": "multi_platform_expansion",
        "title": "Top Additional Marketplaces to Expand Craft Sales",
        "text": (
            "Expand sales across curated artisan and social channels: "
            "(1) ONDC Seller Apps (Mystore, Craftsvilla, Paytm ONDC) for pan-India discovery with zero listing fees. "
            "(2) Amazon Karigar & Flipkart Samarth: dedicated artisan programs offering cataloging support, lower commissions, and national delivery. "
            "(3) GoCoop & Craftizen: curated handloom/handicraft networks connecting directly to urban boutique buyers. "
            "(4) Meesho & WhatsApp Business + Instagram Reels: share short 15-second making-of videos and accept direct UPI orders for repeat gifting."
        ),
        "platforms": ["Mystore (ONDC)", "Amazon Karigar", "Flipkart Samarth", "Meesho", "GoCoop", "WhatsApp Business"],
    },
    {
        "id": "brand_value_and_export",
        "title": "Increasing Margins, Packaging, and Export Readiness",
        "text": (
            "Practical ways to raise margins by 20-40%: (1) Shoot craft photos in bright natural daylight on a clean neutral backdrop showing weave/carving close-ups. "
            "(2) Include a printed artisan origin card & care instructions inside eco-friendly corrugated/jute packaging. "
            "(3) Pitch curated corporate/wedding gift hampers (10-50 pieces) using your Bulk Tier wholesale rate. "
            "(4) Register as a GI Authorized User and obtain an IEC (Import Export Code) via DGFT for global Etsy/D2C orders."
        ),
        "platforms": ["Etsy India", "State Craft Emporiums", "Corporate Gifting"],
    },
    {
        "id": "cluster_scaling_and_finance",
        "title": "Scaling Workshop Production & Raw Material Pooling",
        "text": (
            "To fulfill larger wholesale orders without cash bottlenecks: "
            "(1) Pool yarn/brass/clay purchases with 10-15 fellow cluster artisans to cut raw material costs by 12-18%. "
            "(2) Standardize 2-3 signature SKU sizes for fast repeat runs while keeping bespoke pieces for custom escalation. "
            "(3) Use PM Vishwakarma 5% working capital loans or MUDRA Kishore loans instead of informal high-interest lenders."
        ),
        "platforms": ["SHG / FPO Collectives", "State Handloom Melas (Dilli Haat / Surajkund)"],
    },
]


def get_chroma_path() -> Path:
    """Resolve ChromaDB persistence path, defaulting to backend/chroma_db."""
    override = os.getenv("CHROMA_DB_PATH")
    return Path(override) if override else DEFAULT_CHROMA_PATH


def get_chroma_client() -> chromadb.ClientAPI:
    """Return a cached chromadb.PersistentClient for the active persistence path."""
    path = get_chroma_path()
    path.mkdir(parents=True, exist_ok=True)
    key = str(path.resolve())
    client = _CLIENT_CACHE.get(key)
    if client is None:
        client = chromadb.PersistentClient(path=str(path))
        _CLIENT_CACHE[key] = client
    return client


def _get_collections():
    client = get_chroma_client()
    scheme_col = client.get_or_create_collection(name="artisan_schemes_v2")
    craft_col = client.get_or_create_collection(name="artisan_crafts_multimodal")
    return scheme_col, craft_col


def _get_growth_collection():
    client = get_chroma_client()
    return client.get_or_create_collection(name="seller_growth_guide")


def get_multimodal_embedding(
    text: str | None = None,
    file_bytes: bytes | None = None,
    mime_type: str | None = None,
) -> list[float]:
    """Generates a unified multimodal vector using the configured embedding model."""
    parts = []
    if text:
        parts.append(text)
    if file_bytes and mime_type:
        parts.append(types.Part.from_bytes(data=file_bytes, mime_type=mime_type))
    if not parts:
        raise MediaValidationError("At least text or media bytes are required for embedding.")

    try:
        response = vertex_client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=parts,
            config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIMS),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Search indexing service failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Search indexing request failed: {exc}") from exc

    embeddings = getattr(response, "embeddings", None) or []
    if not embeddings or not getattr(embeddings[0], "values", None):
        raise UpstreamVertexError("Search indexing service returned an empty vector.")
    return embeddings[0].values


def ensure_schemes_seeded() -> None:
    """Idempotently seed built-in government schemes into persistent ChromaDB."""
    scheme_col, _ = _get_collections()
    doc_ids = [doc["id"] for doc in SCHEME_DOCS]
    existing = set(scheme_col.get(ids=doc_ids).get("ids", []))

    for doc in SCHEME_DOCS:
        if doc["id"] in existing:
            continue
        full_text = f"{doc['title']}: {doc['text']}"
        scheme_col.upsert(
            ids=[doc["id"]],
            documents=[full_text],
            metadatas=[{"doc_id": doc["id"], "title": doc["title"], "source_type": "builtin"}],
            embeddings=[get_multimodal_embedding(text=full_text)],
        )


def ensure_growth_guide_seeded() -> None:
    """Idempotently seed Seller Growth & Platform Guide knowledge into an isolated ChromaDB collection."""
    growth_col = _get_growth_collection()
    doc_ids = [doc["id"] for doc in GROWTH_DOCS]
    existing = set(growth_col.get(ids=doc_ids).get("ids", []))

    for doc in GROWTH_DOCS:
        if doc["id"] in existing:
            continue
        full_text = f"{doc['title']}: {doc['text']}"
        growth_col.upsert(
            ids=[doc["id"]],
            documents=[full_text],
            metadatas=[
                {
                    "doc_id": doc["id"],
                    "title": doc["title"],
                    "platforms": ", ".join(doc["platforms"]),
                }
            ],
            embeddings=[get_multimodal_embedding(text=full_text)],
        )


def _extract_pdf_chunks(title: str, pdf_bytes: bytes, max_chars: int = 1200) -> list[str]:
    """Extract readable page text from a PDF and group into bounded chunks."""
    if not pdf_bytes:
        raise MediaValidationError("Uploaded PDF file is empty.")
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
    except (PdfReadError, Exception) as exc:
        raise MediaValidationError(f"Invalid or corrupted PDF file: {exc}") from exc

    if len(reader.pages) == 0:
        raise MediaValidationError("Uploaded PDF contains zero pages.")

    chunks: list[str] = []
    buffer = ""

    for page_num, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if not text:
            continue
        section = f"[Page {page_num}] {text}"
        if buffer and len(buffer) + len(section) + 2 > max_chars:
            chunks.append(f"{title}\n{buffer.strip()}")
            buffer = section
        else:
            buffer = f"{buffer}\n\n{section}".strip() if buffer else section

    if buffer:
        chunks.append(f"{title}\n{buffer.strip()}")
    return chunks


def index_scheme_pdf(doc_id: str, title: str, pdf_bytes: bytes) -> int:
    """Extract text chunks from uploaded scheme PDFs (with multimodal fallback) into ChromaDB."""
    scheme_col, _ = _get_collections()
    chunks = _extract_pdf_chunks(title, pdf_bytes)

    if chunks:
        chunk_ids = [f"{doc_id}_c{idx}" for idx in range(len(chunks))]
        embeddings = [get_multimodal_embedding(text=chunk) for chunk in chunks]
        metadatas = [
            {"doc_id": doc_id, "title": title, "source_type": "pdf", "chunk": idx}
            for idx in range(len(chunks))
        ]
        scheme_col.upsert(
            ids=chunk_ids,
            documents=chunks,
            metadatas=metadatas,
            embeddings=embeddings,
        )
        return len(chunks)

    emb = get_multimodal_embedding(text=title, file_bytes=pdf_bytes, mime_type="application/pdf")
    scheme_col.upsert(
        ids=[doc_id],
        documents=[f"Official PDF Document: {title}"],
        metadatas=[{"doc_id": doc_id, "title": title, "source_type": "pdf"}],
        embeddings=[emb],
    )
    return 1


def index_craft_multimodal(product_id: str, summary_text: str, image_bytes: bytes, image_mime: str) -> None:
    """Embeds craft photo + text into the unified multimodal craft space."""
    _, craft_col = _get_collections()
    emb = get_multimodal_embedding(text=summary_text, file_bytes=image_bytes, mime_type=image_mime)
    craft_col.upsert(
        ids=[product_id],
        documents=[summary_text],
        embeddings=[emb],
    )


def _clean_plain_text(text: str) -> str:
    """Strip markdown markers (**, ##, *, backticks) so UI text stays clean and readable."""
    cleaned = text or ""
    cleaned = re.sub(r"^\s{0,3}#{1,6}\s+", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"\*\*(.+?)\*\*", r"\1", cleaned)
    cleaned = re.sub(r"__(.+?)__", r"\1", cleaned)
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    cleaned = re.sub(r"^\s*[-*]\s+", "• ", cleaned, flags=re.MULTILINE)
    cleaned = cleaned.replace("**", "")
    return cleaned.strip()


def search_crafts_multimodal(
    query_text: str | None = None,
    query_image_bytes: bytes | None = None,
    query_image_mime: str | None = None,
    top_k: int = 5,
    max_distance: float = 1.05,
) -> list[str]:
    """Finds matching artisan products from text, a reference photo, or both, filtering weak matches."""
    _, craft_col = _get_collections()
    total = craft_col.count()
    if total == 0:
        return []
    q_emb = get_multimodal_embedding(
        text=query_text,
        file_bytes=query_image_bytes,
        mime_type=query_image_mime,
    )
    results = craft_col.query(
        query_embeddings=[q_emb],
        n_results=min(top_k, total),
        include=["distances"],
    )
    ids = results.get("ids", [[]])[0]
    distances = results.get("distances", [[]])[0]
    if not distances:
        return ids
    return [pid for pid, dist in zip(ids, distances) if dist <= max_distance]


def query_artisan_schemes(user_query: str) -> dict:
    """Retrieve grounded scheme excerpts and generate a language-mirrored artisan answer."""
    if not user_query or not user_query.strip():
        raise MediaValidationError("Please enter a non-empty scheme question.")

    ensure_schemes_seeded()
    scheme_col, _ = _get_collections()
    total = scheme_col.count()
    q_emb = get_multimodal_embedding(text=user_query)
    results = scheme_col.query(
        query_embeddings=[q_emb],
        n_results=min(2, total),
        include=["documents", "metadatas"],
    )

    docs = results["documents"][0] if results.get("documents") else []
    raw_ids = results["ids"][0] if results.get("ids") else []
    metadatas = results["metadatas"][0] if results.get("metadatas") else []

    source_ids: list[str] = []
    for raw_id, meta in zip(raw_ids, metadatas):
        doc_id = (meta or {}).get("doc_id", raw_id)
        if doc_id not in source_ids:
            source_ids.append(doc_id)

    retrieved_context = "\n\n".join(docs)

    prompt = f"""
    You are a helpful government-scheme guide for Indian artisans.
    Answer the artisan's question using ONLY the verified policy context below.
    Reply in the EXACT same language/script as the question (Hindi, Hinglish, Punjabi, or English).
    Keep bullet points simple and actionable (mention exact rupee amounts and where to apply).
    Format as clean plain text using '•' for bullets—do NOT output markdown syntax like **, ##, #, or backticks.

    Verified Context:
    {retrieved_context}

    Artisan Question: {user_query}
    """

    try:
        resp = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.1),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Scheme help assistant failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Scheme help request failed: {exc}") from exc

    if not getattr(resp, "text", None):
        raise UpstreamVertexError("Scheme help assistant returned an empty response.")

    return {
        "answer": _clean_plain_text(resp.text),
        "sources": source_ids,
    }


def query_seller_growth_help(user_query: str) -> dict:
    """Answer seller queries about KalaSetu UI usage, scaling craft business, and multi-platform expansion."""
    if not user_query or not user_query.strip():
        raise MediaValidationError("Please enter a question about using the portal or growing your sales.")

    ensure_growth_guide_seeded()
    growth_col = _get_growth_collection()
    total = growth_col.count()
    q_emb = get_multimodal_embedding(text=user_query)
    results = growth_col.query(
        query_embeddings=[q_emb],
        n_results=min(2, total),
        include=["documents", "metadatas"],
    )

    docs = results["documents"][0] if results.get("documents") else []
    metadatas = results["metadatas"][0] if results.get("metadatas") else []
    source_ids: list[str] = []
    platforms: list[str] = []
    for meta in metadatas:
        if not meta:
            continue
        doc_id = meta.get("doc_id")
        if doc_id and doc_id not in source_ids:
            source_ids.append(doc_id)
        for p in (meta.get("platforms") or "").split(","):
            cleaned = p.strip()
            if cleaned and cleaned not in platforms:
                platforms.append(cleaned)

    retrieved_context = "\n\n".join(docs)
    prompt = f"""
    You are KalaSetu's friendly Seller Growth & Operations Mentor empowering Indian artisans.
    Answer the seller's question using the verified guide context below (and practical craft business sense consistent with it).
    Reply in the EXACT same language and script as the seller's question (English, Hindi Devanagari, Hinglish, Punjabi, Bengali, or Tamil).
    Keep steps clear, practical, and focused on increasing sales, using KalaSetu effectively, and listing on more platforms.
    Format as clean plain text using '•' for bullets—do NOT output markdown syntax like **, ##, #, or backticks.
    NEVER mention any underlying AI model names.

    Seller Guide Context:
    {retrieved_context}

    Seller Question: {user_query}
    """

    try:
        resp = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.2),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Seller growth assistant failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Seller growth assistant request failed: {exc}") from exc

    if not getattr(resp, "text", None):
        raise UpstreamVertexError("Seller growth assistant returned an empty response.")

    return {
        "answer": _clean_plain_text(resp.text),
        "sources": source_ids,
        "suggested_platforms": platforms,
    }
