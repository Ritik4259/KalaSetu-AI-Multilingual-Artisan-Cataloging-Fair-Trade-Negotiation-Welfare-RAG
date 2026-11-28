import io
import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import catalog_agent  # noqa: E402
import main  # noqa: E402
import scheme_rag  # noqa: E402
from schemas import ArtisanProduct  # noqa: E402


def _make_png_bytes(width: int = 2400, height: int = 1600) -> bytes:
    img = Image.new("RGBA", (width, height), (180, 90, 40, 200))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _sample_artisan_product() -> ArtisanProduct:
    return ArtisanProduct(
        title="Jaipur Block-Printed Cotton Quilt",
        local_title="जयपुर ब्लॉक-प्रिंटेड रजाई",
        craft_form="Sanganeri Block Print",
        cluster_origin="Sanganer, Jaipur",
        gi_tag_eligible=True,
        ondc_category="Home & Decor",
        material="Hand-spun cotton with natural indigo and madder dyes",
        dimensions_or_size="220cm x 150cm",
        quality_grade="Grade-A hand-carved wooden block cotton",
        strengths=["Natural plant dyes", "Breathable organic cotton", "Reversible stitch"],
        craft_heritage_story="Hand-stamped using carved teakwood blocks by fourth-generation Sanganer chhipa artisans.",
        bullet_highlights=["Hand-carved wooden blocks", "Natural plant dyes", "100% cotton", "Reversible stitch"],
        seo_tags=["sanganeri", "block-print", "jaipur", "quilt", "handcrafted", "ondc"],
        retail_price_inr=2400.0,
        min_walkaway_price_inr=2000.0,
        wholesale_price_inr=1850.0,
        min_bulk_qty=5,
        artisan_confirmation_script="आपकी सांगानेरी रजाई ₹2400 में सूचीबद्ध हो गई है।",
    )


def _fake_embedding(text=None, file_bytes=None, mime_type=None):
    return [0.1] * 768


def _register_seller(client: TestClient) -> dict:
    res = client.post(
        "/api/auth/register",
        json={"username": "seller_m2", "password": "secret123", "role": "seller"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_normalize_image_resizes_rgba_to_1024_jpeg():
    png_bytes = _make_png_bytes(2400, 1600)
    resized_bytes, mime = catalog_agent.normalize_image_for_ai(png_bytes)
    assert mime == "image/jpeg"

    with Image.open(io.BytesIO(resized_bytes)) as out:
        assert out.format == "JPEG"
        assert out.mode == "RGB"
        assert max(out.size) == 1024
        assert out.size == (1024, 683)


def test_catalog_generate_passes_resized_jpeg_to_flash_and_embedding(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "m2.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_m2"))
    scheme_rag._CLIENT_CACHE.clear()

    observed_catalog_img = {}
    observed_embed_img = {}

    async def fake_generate_catalog(image_bytes, image_mime, audio_bytes=None, audio_mime=None, text_note=None):
        observed_catalog_img["bytes"] = image_bytes
        observed_catalog_img["mime"] = image_mime
        return {"status": "complete", "product": _sample_artisan_product(), "transcribed_voice_note": ""}

    def fake_index_craft(product_id, summary_text, image_bytes, image_mime):
        observed_embed_img["bytes"] = image_bytes
        observed_embed_img["mime"] = image_mime

    with (
        patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding),
        patch.object(main, "generate_artisan_catalog", side_effect=fake_generate_catalog),
        patch.object(main, "index_craft_multimodal", side_effect=fake_index_craft),
    ):
        with TestClient(main.app) as client:
            headers = _register_seller(client)
            res = client.post(
                "/api/catalog/generate",
                headers=headers,
                files={"image": ("craft.png", _make_png_bytes(2048, 1024), "image/png")},
                data={"text_note": "Jaipur block print quilt 2400 rupees pure cotton natural dye"},
            )

    assert res.status_code == 200
    body = res.json()
    assert body["image_data_url"].startswith("data:image/jpeg;base64,")
    assert observed_catalog_img["mime"] == "image/jpeg"
    assert observed_embed_img["mime"] == "image/jpeg"
    assert observed_catalog_img["bytes"] == observed_embed_img["bytes"]
    with Image.open(io.BytesIO(observed_catalog_img["bytes"])) as resized:
        assert max(resized.size) == 1024


def test_media_validation_and_ai_errors_hide_model_names(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "m2_err.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_m2_err"))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding):
        with TestClient(main.app) as client:
            headers = _register_seller(client)

            # 1. Corrupt image -> 422 JSON
            bad_img = client.post(
                "/api/catalog/generate",
                headers=headers,
                files={"image": ("broken.jpg", b"not-an-image", "image/jpeg")},
            )
            assert bad_img.status_code == 422
            assert bad_img.json()["error_type"] == "media_validation_error"

            # 2. Empty audio recording -> 422 JSON
            empty_aud = client.post(
                "/api/catalog/generate",
                headers=headers,
                files={
                    "image": ("ok.png", _make_png_bytes(400, 300), "image/png"),
                    "audio": ("voice.webm", b"", "audio/webm"),
                },
            )
            assert empty_aud.status_code == 422
            assert "empty" in empty_aud.json()["detail"].lower()

            # 3. Corrupt PDF upload -> 422 JSON
            bad_pdf = client.post(
                "/api/schemes/upload-pdf",
                headers=headers,
                data={"title": "Test Policy"},
                files={"file": ("broken.pdf", b"not-a-pdf", "application/pdf")},
            )
            assert bad_pdf.status_code == 422
            assert bad_pdf.json()["error_type"] == "media_validation_error"

            # 4. Upstream error on transcription -> 502 JSON without Gemini/Vertex leak
            api_err = genai_errors.APIError(503, {"error": {"message": "Quota exceeded"}})
            with patch.object(catalog_agent.vertex_client.models, "generate_content", side_effect=api_err):
                vertex_fail = client.post(
                    "/api/catalog/generate",
                    headers=headers,
                    files={
                        "image": ("ok.png", _make_png_bytes(400, 300), "image/png"),
                        "audio": ("voice.webm", b"fake-audio-bytes", "audio/webm"),
                    },
                )
            assert vertex_fail.status_code == 502
            assert vertex_fail.json()["error_type"] == "ai_service_error"
            detail = vertex_fail.json()["detail"].lower()
            assert "gemini" not in detail and "vertex" not in detail

            # 5. Upstream error on scheme Q&A -> 502 JSON without Gemini/Vertex leak
            with patch.object(scheme_rag.vertex_client.models, "generate_content", side_effect=api_err):
                scheme_fail = client.get(
                    "/api/schemes/ask",
                    headers=headers,
                    params={"q": "Tell me about PM Vishwakarma"},
                )
            assert scheme_fail.status_code == 502
            assert scheme_fail.json()["error_type"] == "ai_service_error"
            s_detail = scheme_fail.json()["detail"].lower()
            assert "gemini" not in s_detail and "vertex" not in s_detail
