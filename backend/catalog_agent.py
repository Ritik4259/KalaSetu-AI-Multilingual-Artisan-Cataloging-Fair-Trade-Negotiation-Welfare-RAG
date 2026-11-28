import io
import json
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import ValidationError
from google.genai import errors as genai_errors
from google.genai import types
from config import vertex_client
from errors import MediaValidationError, UpstreamVertexError
from schemas import ArtisanProduct, QuickCatalogExtraction, TranslateMessageResponse

INDIAN_CRAFT_VOCABULARY = [
    "Phulkari", "Madhubani", "Banarasi", "Channapatna", "Bidriware",
    "Pashmina", "Terracotta", "Kalamkari", "Zardozi", "Chikankari",
    "ONDC", "GI tag", "PM Vishwakarma", "rupaye", "hazaar", "dupatta",
]

LANGUAGE_SPEECH_MAP = {
    "hindi": "hi-IN",
    "hi": "hi-IN",
    "hi-in": "hi-IN",
    "hinglish": "hi-IN",
    "punjabi": "pa-IN",
    "pa": "pa-IN",
    "pa-in": "pa-IN",
    "bengali": "bn-IN",
    "bn": "bn-IN",
    "bn-in": "bn-IN",
    "tamil": "ta-IN",
    "ta": "ta-IN",
    "ta-in": "ta-IN",
    "marathi": "mr-IN",
    "mr": "mr-IN",
    "mr-in": "mr-IN",
    "gujarati": "gu-IN",
    "gu": "gu-IN",
    "gu-in": "gu-IN",
    "telugu": "te-IN",
    "te": "te-IN",
    "te-in": "te-IN",
    "kannada": "kn-IN",
    "kn": "kn-IN",
    "kn-in": "kn-IN",
    "malayalam": "ml-IN",
    "ml": "ml-IN",
    "ml-in": "ml-IN",
    "urdu": "ur-IN",
    "ur": "ur-IN",
    "odia": "or-IN",
    "oriya": "or-IN",
    "english": "en-IN",
    "en": "en-IN",
    "en-in": "en-IN",
}


def resolve_speech_lang(target_language: str) -> str:
    """Map a language name or BCP-47 tag to a speech-synthesis locale."""
    cleaned = (target_language or "").strip().lower()
    if cleaned in LANGUAGE_SPEECH_MAP:
        return LANGUAGE_SPEECH_MAP[cleaned]
    for key, code in LANGUAGE_SPEECH_MAP.items():
        if key in cleaned:
            return code
    return "en-IN"

QUICK_CATALOG_SYSTEM_PROMPT = """
You are KalaSetu AI, a cataloging assistant empowering Indian artisans.
You will receive:
1. A photograph of a handcrafted item.
2. A speech transcript from the artisan's voice note and/or a text note.

STRICT VALIDATION RULES (DO NOT GUESS REQUIRED FIELDS):
You must check whether the seller's voice note / text note EXPLICITLY provides each of these 4 required details:
1. Product Name (`has_explicit_name`): True ONLY if the seller explicitly named what the item is (e.g., "Phulkari dupatta", "Brass lamp", "Madhubani painting").
2. Product Price (`has_explicit_price`): True ONLY if the seller explicitly stated a numeric price (e.g., "₹1500", "1200 rupaye"). Never invent a price.
3. Quality (`has_explicit_quality`): True ONLY if the seller explicitly described craftsmanship quality, material purity, or finish grade (e.g., "pure silk thread", "hand-carved Grade A teakwood", "fine zari weave").
4. Strengths / Plus Points (`has_explicit_strengths`): True ONLY if the seller explicitly mentioned at least one selling advantage / plus point (e.g., "colorfast natural dyes", "lightweight", "rust-proof", "washable", "long-lasting").

If a required item was NOT explicitly stated in the seller's voice or text note, set its `has_explicit_*` boolean to false and leave that field null/empty.
When `has_explicit_price` is true and only one price is stated (e.g., ₹1200), set retail_price_inr to 1200, min_walkaway_price_inr to 85% (₹1020), and wholesale_price_inr to 80% (₹960) for 5+ units unless specified otherwise.
Write a dignified `craft_heritage_story` highlighting artisanal mastery and cultural origin.
Set `detected_language` to the BCP-47 tag (`hi-IN`, `pa-IN`, `bn-IN`, `ta-IN`, or `en-IN`) matching the seller's input, and write `artisan_confirmation_script` in that exact language.
"""

FIELD_GUIDANCE = {
    "product_name": {
        "label": "Product Name",
        "hint": "State the item name and craft type (e.g., 'Handwoven Patiala Phulkari Dupatta').",
    },
    "price": {
        "label": "Product Price",
        "hint": "Mention your selling price in ₹ (e.g., '₹1500 retail, minimum ₹1250').",
    },
    "quality": {
        "label": "Product Quality",
        "hint": "Describe the material grade or finish quality (e.g., 'Pure silk floss hand-embroidery on organic khaddar').",
    },
    "strengths": {
        "label": "Strengths (Plus Points)",
        "hint": "Add 1–3 key strengths or plus points (e.g., 'Colorfast natural dyes, lightweight drape, heirloom finish').",
    },
}


def normalize_image_for_ai(
    image_bytes: bytes,
    max_edge: int = 1024,
    jpeg_quality: int = 85,
) -> tuple[bytes, str]:
    """Validate and resize an uploaded image (<=1024px longest edge, JPEG quality 85)."""
    if not image_bytes:
        raise MediaValidationError("Uploaded image file is empty.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as raw_img:
            img = ImageOps.exif_transpose(raw_img)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (255, 255, 255))
                background.paste(rgba, mask=rgba.split()[3])
                img = background
            elif img.mode != "RGB":
                img = img.convert("RGB")

            if max(img.size) > max_edge:
                img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)

            out = io.BytesIO()
            img.save(out, format="JPEG", quality=jpeg_quality, optimize=True)
            return out.getvalue(), "image/jpeg"
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise MediaValidationError(
            "Invalid or unsupported image file. Please upload a valid JPEG, PNG, or WebP craft photo."
        ) from exc


def transcribe_artisan_audio(audio_bytes: bytes, audio_mime: str) -> str:
    """Transcribes vernacular artisan voice notes using the configured speech model."""
    if not audio_bytes:
        raise MediaValidationError("Uploaded voice recording is empty. Please record again or type a note.")

    try:
        response = vertex_client.models.generate_content(
            model="gemini-3.5-transcribe",
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=audio_mime),
            ],
            config=types.GenerateContentConfig(
                audio_transcription_config=types.AudioTranscriptionConfig(
                    mode="SMART",
                    custom_vocabulary=INDIAN_CRAFT_VOCABULARY,
                ),
            ),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Voice transcription service failed (status {getattr(exc, 'code', 'unknown')}). Please try again or enter a text note."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Voice transcription request failed: {exc}") from exc

    parts = getattr(response, "parts", []) or []
    chunks = []
    for part in parts:
        audio_tx = getattr(part, "audio_transcription", None)
        if audio_tx and getattr(audio_tx, "text", None):
            chunks.append(audio_tx.text)

    transcript = " ".join(chunks).strip()
    final_transcript = transcript if transcript else (response.text or "").strip()
    if not final_transcript:
        raise MediaValidationError(
            "Could not hear clear speech in the voice note. Please speak closer to the mic or type a note."
        )
    return final_transcript


def _build_missing_guidance(missing_keys: list[str]) -> tuple[list[dict], str]:
    details = []
    lines = ["Your listing needs a few required details before it can be published:"]
    for key in missing_keys:
        info = FIELD_GUIDANCE[key]
        details.append({"field": key, "label": info["label"], "what_to_add": info["hint"]})
        lines.append(f"- {info['label']}: {info['hint']}")
    return details, "\n".join(lines)


def _evaluate_quick_extraction(extracted: QuickCatalogExtraction) -> list[str]:
    missing: list[str] = []
    if not extracted.has_explicit_name or not (extracted.title or "").strip():
        missing.append("product_name")
    if not extracted.has_explicit_price or (extracted.retail_price_inr or 0) <= 0:
        missing.append("price")
    if not extracted.has_explicit_quality or not (extracted.quality_grade or "").strip():
        missing.append("quality")
    cleaned_strengths = [s.strip() for s in (extracted.strengths or []) if s and s.strip()]
    if not extracted.has_explicit_strengths or not cleaned_strengths:
        missing.append("strengths")
    return missing


def _finalize_product_from_extraction(extracted: QuickCatalogExtraction) -> ArtisanProduct:
    retail = float(extracted.retail_price_inr or 0.0)
    floor = float(extracted.min_walkaway_price_inr or round(retail * 0.85, 0))
    floor = min(floor, retail) if floor > 0 else round(retail * 0.85, 0)
    wholesale = float(extracted.wholesale_price_inr or round(retail * 0.80, 0))
    wholesale = min(wholesale, floor) if wholesale > 0 else round(floor * 0.90, 0)

    strengths = [s.strip() for s in extracted.strengths if s and s.strip()]
    highlights = [s.strip() for s in extracted.bullet_highlights if s and s.strip()] or list(strengths)

    return ArtisanProduct(
        title=(extracted.title or "Handcrafted Artisan Item").strip(),
        local_title=(extracted.local_title or extracted.title or "हस्तशिल्प उत्पाद").strip(),
        craft_form=(extracted.craft_form or "Traditional Handcraft").strip(),
        cluster_origin=(extracted.cluster_origin or "India Craft Cluster").strip(),
        gi_tag_eligible=bool(extracted.gi_tag_eligible),
        ondc_category=(extracted.ondc_category or "Home & Decor").strip(),
        material=(extracted.material or "Authentic natural craft materials").strip(),
        dimensions_or_size=(extracted.dimensions_or_size or "Standard craft size").strip(),
        quality_grade=(extracted.quality_grade or "").strip(),
        strengths=strengths,
        craft_heritage_story=(
            extracted.craft_heritage_story
            or "Crafted by skilled Indian artisans preserving generational techniques and authentic heritage materials."
        ).strip(),
        bullet_highlights=highlights,
        seo_tags=extracted.seo_tags or ["handcrafted", "indian-craft", "artisan", "fair-trade"],
        retail_price_inr=retail,
        min_walkaway_price_inr=floor,
        wholesale_price_inr=wholesale,
        min_bulk_qty=max(1, int(extracted.min_bulk_qty or 5)),
        detected_language=extracted.detected_language,
        artisan_confirmation_script=(
            extracted.artisan_confirmation_script
            or f"आपका उत्पाद ₹{retail:.0f} में सूचीबद्ध हो गया है।"
        ).strip(),
    )


async def generate_artisan_catalog(
    image_bytes: bytes,
    image_mime: str,
    audio_bytes: bytes | None = None,
    audio_mime: str | None = None,
    text_note: str | None = None,
) -> dict:
    """Extract and strictly validate Quick Mode catalog fields; never guess missing core checks."""
    spoken_transcript = ""
    if audio_bytes is not None:
        spoken_transcript = transcribe_artisan_audio(
            audio_bytes,
            audio_mime or "audio/webm",
        )

    cleaned_note = (text_note or "").strip()
    if not spoken_transcript and not cleaned_note:
        details, guidance = _build_missing_guidance(["product_name", "price", "quality", "strengths"])
        return {
            "status": "incomplete",
            "transcribed_voice_note": "",
            "missing_fields": details,
            "guidance_message": guidance,
            "partial_data": {},
        }

    prompt_parts = [
        types.Part.from_bytes(data=image_bytes, mime_type=image_mime),
        "Inspect the craft image and evaluate the seller's input strictly against the 4 required checks (Name, Price, Quality, Strengths).",
    ]
    if spoken_transcript:
        prompt_parts.append(f"Transcribed Seller Voice Note: {spoken_transcript}")
    if cleaned_note:
        prompt_parts.append(f"Seller Text Note: {cleaned_note}")

    try:
        response = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=prompt_parts,
            config=types.GenerateContentConfig(
                system_instruction=QUICK_CATALOG_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=QuickCatalogExtraction,
                temperature=0.1,
            ),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Smart catalog service failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Catalog generation request failed: {exc}") from exc

    if not getattr(response, "text", None):
        raise UpstreamVertexError("Smart catalog service returned an empty response. Please retry.")

    try:
        extracted = QuickCatalogExtraction.model_validate_json(response.text)
    except (ValidationError, ValueError) as exc:
        raise UpstreamVertexError(f"Smart catalog service returned an unexpected format: {exc}") from exc

    missing_keys = _evaluate_quick_extraction(extracted)
    if missing_keys:
        details, guidance = _build_missing_guidance(missing_keys)
        return {
            "status": "incomplete",
            "transcribed_voice_note": spoken_transcript,
            "missing_fields": details,
            "guidance_message": guidance,
            "partial_data": extracted.model_dump(),
        }

    product = _finalize_product_from_extraction(extracted)
    return {
        "status": "complete",
        "product": product,
        "transcribed_voice_note": spoken_transcript,
    }


def enrich_manual_listing(
    image_bytes: bytes,
    image_mime: str,
    title: str,
    craft_form: str,
    cluster_origin: str,
    material: str,
    quality_grade: str,
    strengths: list[str],
    retail_price_inr: float,
    detected_language: str = "hi-IN",
) -> dict:
    """Generate dignified heritage story, local title, SEO tags, and voice script for Detailed Mode."""
    prompt = f"""
    Generate marketplace storytelling metadata for this verified artisan product:
    - Title: {title}
    - Craft Form: {craft_form}
    - Origin: {cluster_origin}
    - Material: {material}
    - Quality: {quality_grade}
    - Strengths: {", ".join(strengths)}
    - Retail Price: ₹{retail_price_inr}
    - Confirmation Script Language Tag: {detected_language}

    Return JSON with: local_title, craft_heritage_story (dignified 2-3 sentences highlighting mastery),
    seo_tags (6 tags), and artisan_confirmation_script (2 warm sentences in {detected_language}).
    """
    try:
        resp = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=[types.Part.from_bytes(data=image_bytes, mime_type=image_mime), prompt],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.3,
            ),
        )
        data = json.loads(resp.text)
        return {
            "local_title": data.get("local_title", title),
            "craft_heritage_story": data.get("craft_heritage_story", ""),
            "seo_tags": data.get("seo_tags", []),
            "artisan_confirmation_script": data.get("artisan_confirmation_script", ""),
        }
    except Exception as exc:
        raise UpstreamVertexError(f"Could not enrich product story right now: {exc}") from exc


def translate_guidance_message(text: str, target_language: str) -> TranslateMessageResponse:
    """Translate any message or guidance cleanly into the user's chosen language and script."""
    cleaned_text = text.strip()
    if not cleaned_text:
        raise MediaValidationError("Message to translate cannot be empty.")

    speech_lang = resolve_speech_lang(target_language)

    prompt = f"""
    Translate the following marketplace text clearly and naturally into {target_language}.
    Keep bullet points intact using plain bullet symbols (•) and do NOT use markdown syntax such as **, ##, or backticks.
    Do not add extra preamble or mention any AI model names.

    Text:
    {cleaned_text}
    """
    try:
        resp = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.1),
        )
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Translation service failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Translation request failed: {exc}") from exc

    translated = (getattr(resp, "text", None) or "").strip()
    if not translated:
        raise UpstreamVertexError("Translation service returned an empty response.")

    return TranslateMessageResponse(translated_text=translated, speech_lang=speech_lang)


def translate_structured_fields(fields: dict, target_language: str) -> tuple[dict, str]:
    """Translate a JSON dictionary of product or order text fields into target_language."""
    if not fields:
        raise MediaValidationError("No fields provided for translation.")

    speech_lang = resolve_speech_lang(target_language)
    prompt = f"""
    Translate all string values and string-list items in the JSON object below into {target_language}.
    Preserve the exact JSON keys and structure. Use plain natural text with NO markdown symbols like ** or #.
    Keep numbers and ₹ currency symbols intact.

    Input JSON:
    {json.dumps(fields, ensure_ascii=False)}
    """
    try:
        resp = vertex_client.models.generate_content(
            model="gemini-3.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        translated = json.loads(resp.text)
        if not isinstance(translated, dict):
            raise ValueError("Expected JSON object")
        return translated, speech_lang
    except genai_errors.APIError as exc:
        raise UpstreamVertexError(
            f"Translation service failed (status {getattr(exc, 'code', 'unknown')}). Please try again."
        ) from exc
    except Exception as exc:
        raise UpstreamVertexError(f"Field translation failed: {exc}") from exc
