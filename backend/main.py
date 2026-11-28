import base64
from contextlib import asynccontextmanager
import json
import os
import uuid

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_role,
    verify_password,
)
from catalog_agent import (
    enrich_manual_listing,
    generate_artisan_catalog,
    normalize_image_for_ai,
    transcribe_artisan_audio,
    translate_guidance_message,
    translate_structured_fields,
)
from database import (
    create_order,
    create_user,
    get_product,
    get_products_by_ids,
    get_session,
    get_user_by_username,
    has_order_for_session,
    init_db,
    list_orders_for_buyer,
    list_products,
    save_product,
    save_session,
    update_product_prices,
)
from errors import MediaValidationError, UpstreamVertexError
from negotiation_graph import negotiation_app
from schemas import (
    AuthResponse,
    ChatRequest,
    ChatResponse,
    LoginRequest,
    OrderCreateRequest,
    ProductPriceUpdate,
    RegisterRequest,
    TranscribeResponse,
    TranslateFieldsRequest,
    TranslateFieldsResponse,
    TranslateMessageRequest,
    TranslateMessageResponse,
    UserProfile,
)
from scheme_rag import (
    ensure_growth_guide_seeded,
    ensure_schemes_seeded,
    index_craft_multimodal,
    index_scheme_pdf,
    query_artisan_schemes,
    query_seller_growth_help,
    search_crafts_multimodal,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    ensure_schemes_seeded()
    ensure_growth_guide_seeded()
    yield


app = FastAPI(
    title="KalaSetu AI - Artisan Market Linkage API",
    lifespan=lifespan,
)

_cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(MediaValidationError)
async def media_validation_exception_handler(_request: Request, exc: MediaValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": str(exc), "error_type": "media_validation_error"},
    )


@app.exception_handler(UpstreamVertexError)
async def upstream_ai_exception_handler(_request: Request, exc: UpstreamVertexError):
    return JSONResponse(
        status_code=502,
        content={"detail": str(exc), "error_type": "ai_service_error"},
    )


# ---------------- AUTHENTICATION ROUTES ----------------


@app.post("/api/auth/register", response_model=AuthResponse)
def register_user(req: RegisterRequest):
    cleaned_username = req.username.strip()
    if len(cleaned_username) < 2:
        raise HTTPException(status_code=422, detail="Username must be at least 2 characters.")
    if len(req.password) < 4:
        raise HTTPException(status_code=422, detail="Password must be at least 4 characters.")

    try:
        user = create_user(
            username=cleaned_username,
            password_hash=hash_password(req.password),
            role=req.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    token = create_access_token(user)
    return AuthResponse(access_token=token, user=UserProfile(**user))


@app.post("/api/auth/login", response_model=AuthResponse)
def login_user(req: LoginRequest):
    user = get_user_by_username(req.username)
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    profile = {
        "user_id": user["user_id"],
        "username": user["username"],
        "role": user["role"],
        "created_at": user["created_at"],
    }
    token = create_access_token(profile)
    return AuthResponse(access_token=token, user=UserProfile(**profile))


@app.get("/api/auth/me", response_model=UserProfile)
def get_me(current_user: dict = Depends(get_current_user)):
    return UserProfile(**current_user)


# ---------------- SELLER CATALOG ROUTES ----------------


def _parse_strengths_input(raw: str) -> list[str]:
    stripped = raw.strip()
    if not stripped:
        return []
    if stripped.startswith("["):
        try:
            items = json.loads(stripped)
            if isinstance(items, list):
                return [str(i).strip() for i in items if str(i).strip()]
        except json.JSONDecodeError:
            pass
    return [part.strip() for part in stripped.replace("\n", ",").split(",") if part.strip()]


def _persist_new_product(
    product_dict: dict,
    img_bytes: bytes,
    img_mime: str,
    seller: dict,
    listing_mode: str,
) -> dict:
    product_id = str(uuid.uuid4())[:8]
    payload = dict(product_dict)
    payload["id"] = product_id
    payload["seller_id"] = seller["user_id"]
    payload["seller_username"] = seller["username"]
    payload["listing_mode"] = listing_mode
    payload["image_data_url"] = f"data:{img_mime};base64,{base64.b64encode(img_bytes).decode('utf-8')}"

    summary = (
        f"{payload['title']} - {payload['craft_form']} from {payload['cluster_origin']}. "
        f"{payload['material']}. Quality: {payload.get('quality_grade', '')}"
    )
    index_craft_multimodal(product_id, summary, img_bytes, img_mime)
    return save_product(payload)


@app.get("/api/seller/products")
def get_seller_products(seller: dict = Depends(require_role("seller"))):
    return list_products(seller_id=seller["user_id"])


@app.post("/api/catalog/transcribe", response_model=TranscribeResponse)
async def transcribe_voice_preview(
    audio: UploadFile = File(...),
    _seller: dict = Depends(require_role("seller")),
):
    """Transcribe a seller's voice note immediately so it can be reviewed or translated before publishing."""
    aud_bytes = await audio.read()
    aud_mime = audio.content_type or "audio/webm"
    transcript = transcribe_artisan_audio(aud_bytes, aud_mime)
    return TranscribeResponse(transcript=transcript, speech_lang="hi-IN")


@app.post("/api/catalog/generate")
async def create_catalog_quick(
    image: UploadFile = File(...),
    audio: UploadFile | None = File(None),
    text_note: str | None = Form(None),
    transcript_override: str | None = Form(None),
    seller: dict = Depends(require_role("seller")),
):
    """Quick single-input listing flow with strict validation on Name, Price, Quality, and Strengths."""
    raw_img_bytes = await image.read()
    img_bytes, img_mime = normalize_image_for_ai(raw_img_bytes)
    aud_bytes = await audio.read() if audio else None
    aud_mime = audio.content_type if audio else None

    combined_note_parts = []
    if transcript_override and transcript_override.strip():
        combined_note_parts.append(transcript_override.strip())
        # Avoid paying double transcription latency when caller already confirmed transcript
        aud_bytes = None
        aud_mime = None
    if text_note and text_note.strip():
        combined_note_parts.append(text_note.strip())
    combined_note = "\n".join(combined_note_parts) if combined_note_parts else None

    outcome = await generate_artisan_catalog(
        image_bytes=img_bytes,
        image_mime=img_mime,
        audio_bytes=aud_bytes,
        audio_mime=aud_mime,
        text_note=combined_note,
    )

    if outcome["status"] == "incomplete":
        if not outcome.get("transcribed_voice_note") and transcript_override:
            outcome["transcribed_voice_note"] = transcript_override.strip()
        return outcome

    product = outcome["product"]
    product_dict = product.model_dump()
    product_dict["transcribed_voice_note"] = outcome["transcribed_voice_note"] or (transcript_override or "").strip()
    saved = _persist_new_product(
        product_dict=product_dict,
        img_bytes=img_bytes,
        img_mime=img_mime,
        seller=seller,
        listing_mode="quick",
    )
    saved["status"] = "created"
    return saved


@app.post("/api/products/manual")
async def create_catalog_manual(
    image: UploadFile = File(...),
    title: str = Form(...),
    retail_price_inr: float = Form(...),
    min_walkaway_price_inr: float = Form(...),
    wholesale_price_inr: float = Form(...),
    min_bulk_qty: int = Form(5),
    quality_grade: str = Form(...),
    strengths: str = Form(...),
    craft_form: str = Form("Traditional Handcraft"),
    cluster_origin: str = Form("India Craft Cluster"),
    material: str = Form("Handcrafted natural materials"),
    dimensions_or_size: str = Form("Standard size"),
    ondc_category: str = Form("Home & Decor"),
    craft_heritage_story: str = Form(""),
    gi_tag_eligible: bool = Form(False),
    detected_language: str = Form("hi-IN"),
    local_title: str = Form(""),
    artisan_confirmation_script: str = Form(""),
    seller: dict = Depends(require_role("seller")),
):
    """Detailed field-by-field listing creation with full separate inputs."""
    cleaned_title = title.strip()
    cleaned_quality = quality_grade.strip()
    strength_list = _parse_strengths_input(strengths)

    if not cleaned_title:
        raise MediaValidationError("Product Name is required.")
    if not cleaned_quality:
        raise MediaValidationError("Product Quality description is required.")
    if not strength_list:
        raise MediaValidationError("At least one Product Strength (plus point) is required.")
    if retail_price_inr <= 0 or min_walkaway_price_inr <= 0 or wholesale_price_inr <= 0:
        raise MediaValidationError("All product prices must be positive numbers.")
    if min_walkaway_price_inr > retail_price_inr:
        raise MediaValidationError("Floor Guard (minimum price) cannot exceed Retail Price.")
    if wholesale_price_inr > min_walkaway_price_inr:
        raise MediaValidationError("Bulk wholesale price cannot exceed Floor Guard.")

    raw_img_bytes = await image.read()
    img_bytes, img_mime = normalize_image_for_ai(raw_img_bytes)

    story = craft_heritage_story.strip() or (
        f"Handcrafted {craft_form.strip()} from {cluster_origin.strip()}, made with {material.strip()} "
        f"by master artisans preserving heritage techniques."
    )
    lang = detected_language if detected_language in ("hi-IN", "pa-IN", "bn-IN", "ta-IN", "en-IN") else "hi-IN"
    confirm_script = artisan_confirmation_script.strip() or f"{cleaned_title} listed at ₹{retail_price_inr:.0f}."

    product_dict = {
        "title": cleaned_title,
        "local_title": local_title.strip() or cleaned_title,
        "craft_form": craft_form.strip() or "Traditional Handcraft",
        "cluster_origin": cluster_origin.strip() or "India Craft Cluster",
        "gi_tag_eligible": bool(gi_tag_eligible),
        "ondc_category": ondc_category.strip() or "Home & Decor",
        "material": material.strip() or "Natural craft materials",
        "dimensions_or_size": dimensions_or_size.strip() or "Standard size",
        "quality_grade": cleaned_quality,
        "strengths": strength_list,
        "craft_heritage_story": story,
        "bullet_highlights": strength_list[:4],
        "seo_tags": [
            craft_form.strip().lower(),
            cluster_origin.strip().lower(),
            ondc_category.strip().lower(),
            "handcrafted",
            "artisan",
            "fair-trade",
        ],
        "retail_price_inr": float(retail_price_inr),
        "min_walkaway_price_inr": float(min_walkaway_price_inr),
        "wholesale_price_inr": float(wholesale_price_inr),
        "min_bulk_qty": max(1, int(min_bulk_qty)),
        "detected_language": lang,
        "artisan_confirmation_script": confirm_script,
        "transcribed_voice_note": "",
    }

    saved = _persist_new_product(
        product_dict=product_dict,
        img_bytes=img_bytes,
        img_mime=img_mime,
        seller=seller,
        listing_mode="detailed",
    )
    saved["status"] = "created"
    return saved


@app.post("/api/products/enrich")
async def enrich_product_fields(
    image: UploadFile = File(...),
    title: str = Form(...),
    craft_form: str = Form("Traditional Handcraft"),
    cluster_origin: str = Form("India Craft Cluster"),
    material: str = Form("Natural craft materials"),
    quality_grade: str = Form(...),
    strengths: str = Form(...),
    retail_price_inr: float = Form(...),
    detected_language: str = Form("hi-IN"),
    _seller: dict = Depends(require_role("seller")),
):
    raw_img_bytes = await image.read()
    img_bytes, img_mime = normalize_image_for_ai(raw_img_bytes)
    strength_list = _parse_strengths_input(strengths)
    return enrich_manual_listing(
        image_bytes=img_bytes,
        image_mime=img_mime,
        title=title.strip(),
        craft_form=craft_form.strip(),
        cluster_origin=cluster_origin.strip(),
        material=material.strip(),
        quality_grade=quality_grade.strip(),
        strengths=strength_list,
        retail_price_inr=retail_price_inr,
        detected_language=detected_language,
    )


@app.post("/api/catalog/translate-message", response_model=TranslateMessageResponse)
def translate_missing_guidance(
    req: TranslateMessageRequest,
    _seller: dict = Depends(require_role("seller")),
):
    return translate_guidance_message(req.text, req.target_language)


@app.post("/api/translate", response_model=TranslateMessageResponse)
def translate_any_text(
    req: TranslateMessageRequest,
    _user: dict = Depends(get_current_user),
):
    """Translate any message, transcript, chat reply, or guidance for authenticated sellers and buyers."""
    return translate_guidance_message(req.text, req.target_language)


@app.post("/api/translate/fields", response_model=TranslateFieldsResponse)
def translate_product_fields(
    req: TranslateFieldsRequest,
    _user: dict = Depends(get_current_user),
):
    """Batch-translate product, listing, or order display fields into the user's chosen language."""
    translated, speech_lang = translate_structured_fields(req.fields, req.target_language)
    return TranslateFieldsResponse(translated_fields=translated, speech_lang=speech_lang)


@app.patch("/api/products/{product_id}")
def patch_product_prices(
    product_id: str,
    payload: ProductPriceUpdate,
    seller: dict = Depends(require_role("seller")),
):
    existing = get_product(product_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found")
    if existing.get("seller_id") and existing["seller_id"] != seller["user_id"]:
        raise HTTPException(status_code=403, detail="You can only edit prices on your own Craft Listings.")

    updated = update_product_prices(
        product_id=product_id,
        retail_price_inr=payload.retail_price_inr,
        min_walkaway_price_inr=payload.min_walkaway_price_inr,
        wholesale_price_inr=payload.wholesale_price_inr,
    )
    return updated


# ---------------- BUYER DISCOVERY, NEGOTIATION & ORDERS ----------------


@app.get("/api/products")
def get_all_products():
    return list_products()


@app.post("/api/products/visual-search")
async def visual_search(
    query_text: str | None = Form(None),
    image: UploadFile | None = File(None),
    _user: dict = Depends(get_current_user),
):
    """Search artisan catalog using text, a reference photo, or both."""
    cleaned_query = query_text.strip() if query_text else None
    if not cleaned_query and not image:
        return list_products()

    img_bytes = None
    img_mime = None
    if image:
        raw_img = await image.read()
        if raw_img:
            img_bytes, img_mime = normalize_image_for_ai(raw_img)
        elif not cleaned_query:
            raise MediaValidationError("Uploaded search image is empty.")

    matched_ids = search_crafts_multimodal(
        query_text=cleaned_query,
        query_image_bytes=img_bytes,
        query_image_mime=img_mime,
    )
    return get_products_by_ids(matched_ids)


@app.post("/api/negotiate", response_model=ChatResponse)
def negotiate_turn(
    req: ChatRequest,
    buyer: dict = Depends(require_role("buyer")),
):
    if not req.buyer_message or not req.buyer_message.strip():
        raise HTTPException(status_code=422, detail="Buyer message cannot be empty.")

    product = get_product(req.product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    session = get_session(req.session_id) or {
        "product": product,
        "history": [],
        "round_count": 0,
        "detected_language": "English",
        "intent": "ask_question",
        "buyer_offer": None,
        "quantity": 1,
        "injection_detected": False,
        "approved_counter_price": product["retail_price_inr"],
        "status": "active",
        "agent_reply": "",
    }
    if session.get("status") == "active":
        session["product"] = product
    session["latest_buyer_msg"] = req.buyer_message.strip()

    result = negotiation_app.invoke(session)
    save_session(req.session_id, req.product_id, result, buyer_id=buyer["user_id"])

    return ChatResponse(
        reply=result["agent_reply"],
        detected_language=result["detected_language"],
        status=result["status"],
        agreed_unit_price=result["approved_counter_price"],
        quantity=result["quantity"],
        round_count=result["round_count"],
    )


@app.post("/api/orders")
def place_order(
    req: OrderCreateRequest,
    buyer: dict = Depends(require_role("buyer")),
):
    """Persist an immutable Order snapshot at either negotiated or direct price."""
    product = get_product(req.product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    if req.negotiation_session_id:
        if has_order_for_session(req.negotiation_session_id):
            raise HTTPException(status_code=409, detail="This negotiated deal has already been purchased.")
        session = get_session(req.negotiation_session_id)
        if not session:
            raise HTTPException(status_code=404, detail="Negotiation session not found.")
        if session.get("product", {}).get("id") != req.product_id:
            raise HTTPException(status_code=400, detail="Negotiation session does not match this product.")
        if session.get("status") != "accepted" or not session.get("approved_counter_price"):
            raise HTTPException(status_code=409, detail="Negotiation must be accepted before checkout.")
        unit_price = float(session["approved_counter_price"])
        qty = max(1, int(session.get("quantity", 1)))
        purchase_type = "negotiated"
    else:
        qty = max(1, int(req.quantity))
        bulk_threshold = int(product.get("min_bulk_qty", 5))
        unit_price = (
            float(product["wholesale_price_inr"])
            if qty >= bulk_threshold
            else float(product["retail_price_inr"])
        )
        purchase_type = "bulk_direct" if qty >= bulk_threshold else "direct"

    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
    snapshot = {
        "id": product["id"],
        "title": product["title"],
        "local_title": product.get("local_title", product["title"]),
        "craft_form": product.get("craft_form", ""),
        "cluster_origin": product.get("cluster_origin", ""),
        "ondc_category": product.get("ondc_category", ""),
        "material": product.get("material", ""),
        "dimensions_or_size": product.get("dimensions_or_size", ""),
        "quality_grade": product.get("quality_grade", "Verified Handcrafted Quality"),
        "strengths": product.get("strengths") or product.get("bullet_highlights") or [],
        "craft_heritage_story": product.get("craft_heritage_story", ""),
        "gi_tag_eligible": bool(product.get("gi_tag_eligible", False)),
        "listed_retail_price_inr": float(product["retail_price_inr"]),
        "seller_username": product.get("seller_username") or "KalaSetu Artisan",
        "image_data_url": product.get("image_data_url", ""),
    }

    order = create_order(
        {
            "order_id": order_id,
            "buyer_id": buyer["user_id"],
            "buyer_username": buyer["username"],
            "seller_id": product.get("seller_id"),
            "seller_username": product.get("seller_username"),
            "product_id": product["id"],
            "unit_price_inr": unit_price,
            "quantity": qty,
            "total_price_inr": round(unit_price * qty, 2),
            "purchase_type": purchase_type,
            "negotiation_session_id": req.negotiation_session_id,
            "item_details": snapshot,
        }
    )
    return order


@app.get("/api/orders")
def get_buyer_orders(buyer: dict = Depends(require_role("buyer"))):
    return list_orders_for_buyer(buyer["user_id"])


# ---------------- SELLER HELP HUB (SCHEMES + GROWTH GUIDE) ----------------


@app.post("/api/schemes/upload-pdf")
async def upload_scheme_pdf(
    title: str = Form(...),
    file: UploadFile = File(...),
    _seller: dict = Depends(require_role("seller")),
):
    cleaned_title = title.strip()
    if not cleaned_title:
        raise MediaValidationError("Scheme document title cannot be empty.")

    pdf_bytes = await file.read()
    doc_id = f"pdf_{uuid.uuid4().hex[:6]}"
    chunks_indexed = index_scheme_pdf(doc_id, cleaned_title, pdf_bytes)
    return {
        "status": "indexed",
        "doc_id": doc_id,
        "title": cleaned_title,
        "chunks_indexed": chunks_indexed,
    }


@app.get("/api/schemes/ask")
def ask_scheme(q: str, _seller: dict = Depends(require_role("seller"))):
    return query_artisan_schemes(q)


@app.get("/api/help/growth")
def ask_seller_growth(q: str, _seller: dict = Depends(require_role("seller"))):
    return query_seller_growth_help(q)
