import io
import json
import re
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import catalog_agent  # noqa: E402
import main  # noqa: E402
import scheme_rag  # noqa: E402


def _make_img_bytes() -> bytes:
    img = Image.new("RGB", (500, 400), (150, 90, 40))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _unit_embedding(text=None, file_bytes=None, mime_type=None):
    # Orthogonal vectors for unrelated query vs matching query
    if text and "unrelated_telescope" in text:
        return [0.0] * 384 + [1.0 / (384**0.5)] * 384
    return [1.0 / (384**0.5)] * 384 + [0.0] * 384


def test_transcribe_preview_universal_translate_markdown_strip_and_search_miss(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "m6.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_m6"))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_unit_embedding):
        with TestClient(main.app) as client:
            seller_reg = client.post(
                "/api/auth/register",
                json={"username": "seller_m6", "password": "pass1234", "role": "seller"},
            )
            buyer_reg = client.post(
                "/api/auth/register",
                json={"username": "buyer_m6", "password": "pass1234", "role": "buyer"},
            )
            s_headers = {"Authorization": f"Bearer {seller_reg.json()['access_token']}"}
            b_headers = {"Authorization": f"Bearer {buyer_reg.json()['access_token']}"}

            # 1. Immediate voice preview transcription endpoint
            with patch.object(
                catalog_agent.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(parts=[], text="Patiala silk Phulkari dupatta 1500 rupaye"),
            ):
                tx_res = client.post(
                    "/api/catalog/transcribe",
                    headers=s_headers,
                    files={"audio": ("voice.webm", b"audio-bytes", "audio/webm")},
                )
            assert tx_res.status_code == 200
            assert tx_res.json()["transcript"] == "Patiala silk Phulkari dupatta 1500 rupaye"

            # 2. Universal translation & batch field translation work for Buyer & Seller in any language
            with patch.object(
                catalog_agent.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text="पटियाला रेशम फुलकारी दुपट्टा"),
            ):
                tr_buyer = client.post(
                    "/api/translate",
                    headers=b_headers,
                    json={"text": "Patiala silk Phulkari dupatta", "target_language": "Marathi"},
                )
            assert tr_buyer.status_code == 200
            assert tr_buyer.json()["speech_lang"] == "mr-IN"

            translated_obj = {
                "title": "पटियाला फुलकारी",
                "quality_grade": "शुद्ध रेशम",
                "strengths": ["पक्का रंग", "हल्का कपड़ा"],
            }
            with patch.object(
                catalog_agent.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text=json.dumps(translated_obj, ensure_ascii=False)),
            ):
                tr_fields = client.post(
                    "/api/translate/fields",
                    headers=s_headers,
                    json={"fields": translated_obj, "target_language": "Tamil"},
                )
            assert tr_fields.status_code == 200
            assert tr_fields.json()["speech_lang"] == "ta-IN"
            assert tr_fields.json()["translated_fields"]["title"] == "पटियाला फुलकारी"

            # 3. Seller Help Hub strips markdown syntax (**, ##, *, `)
            raw_markdown = "## Benefits\n**PM Vishwakarma** offers:\n* `₹15,000` toolkit voucher\n- **5%** loan interest"
            with patch.object(
                scheme_rag.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text=raw_markdown),
            ):
                scheme_res = client.get(
                    "/api/schemes/ask",
                    headers=s_headers,
                    params={"q": "PM Vishwakarma benefits"},
                )
                growth_res = client.get(
                    "/api/help/growth",
                    headers=s_headers,
                    params={"q": "More platforms"},
                )
            for ans in (scheme_res.json()["answer"], growth_res.json()["answer"]):
                assert "**" not in ans
                assert "##" not in ans
                assert "`" not in ans
                assert "• ₹15,000 toolkit voucher" in ans

            # 4. Visual search returns [] when query distance exceeds max_distance (no match found)
            client.post(
                "/api/products/manual",
                headers=s_headers,
                files={"image": ("pot.jpg", _make_img_bytes(), "image/jpeg")},
                data={
                    "title": "Patiala Phulkari Dupatta",
                    "retail_price_inr": "1500",
                    "min_walkaway_price_inr": "1250",
                    "wholesale_price_inr": "1100",
                    "quality_grade": "Pure silk embroidery",
                    "strengths": "Colorfast natural dye",
                },
            )
            match_res = client.post(
                "/api/products/visual-search",
                headers=b_headers,
                data={"query_text": "Phulkari"},
            )
            assert len(match_res.json()) == 1

            miss_res = client.post(
                "/api/products/visual-search",
                headers=b_headers,
                data={"query_text": "unrelated_telescope"},
            )
            assert miss_res.json() == []


def test_language_action_bar_and_i18n_contain_no_model_names():
    for path in (
        REPO_ROOT / "frontend" / "src" / "components" / "LanguageActionBar.jsx",
        REPO_ROOT / "frontend" / "src" / "i18n.js",
    ):
        text = path.read_text(encoding="utf-8")
        assert re.search(r"\bgemini\b|\bvertex\b|gemini-\d|\bembedding\b", text, re.IGNORECASE) is None
