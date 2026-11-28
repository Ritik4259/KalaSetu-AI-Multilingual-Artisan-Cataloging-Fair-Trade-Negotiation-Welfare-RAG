import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
import main  # noqa: E402
import scheme_rag  # noqa: E402


def _fake_embedding(text=None, file_bytes=None, mime_type=None):
    return [0.2] * 768


def _sample_product(product_id: str = "prod_patch_1") -> dict:
    return {
        "id": product_id,
        "title": "Madhubani Hand-Painted Silk Stole",
        "local_title": "मधुबनी हस्तचित्रित रेशमी स्टोल",
        "craft_form": "Madhubani",
        "cluster_origin": "Mithila, Bihar",
        "gi_tag_eligible": True,
        "ondc_category": "Fashion",
        "material": "Tussar silk with natural mineral pigments",
        "dimensions_or_size": "2.0m x 0.65m",
        "craft_heritage_story": "Hand-painted with bamboo nibs by Mithila artists depicting traditional Kohbar motifs.",
        "bullet_highlights": ["Authentic Mithila art", "Tussar silk", "Natural pigments", "GI craft"],
        "seo_tags": ["madhubani", "mithila", "silk", "stole", "handpainted", "ondc"],
        "retail_price_inr": 2000.0,
        "min_walkaway_price_inr": 1700.0,
        "wholesale_price_inr": 1500.0,
        "min_bulk_qty": 5,
        "detected_language": "hi-IN",
        "artisan_confirmation_script": "आपका मधुबनी स्टोल ₹2000 में सूचीबद्ध हो गया है।",
        "transcribed_voice_note": "Mithila silk stole 2000 rupaye.",
        "image_data_url": "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    }


def test_patch_product_prices_and_validation(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "m3.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_m3"))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding):
        with TestClient(main.app) as client:
            reg = client.post(
                "/api/auth/register",
                json={"username": "seller_m3", "password": "secret123", "role": "seller"},
            )
            headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
            prod = _sample_product("p_patch")
            prod["seller_id"] = reg.json()["user"]["user_id"]
            database.save_product(prod)

            # Valid update persists
            ok = client.patch(
                "/api/products/p_patch",
                headers=headers,
                json={
                    "retail_price_inr": 2200,
                    "min_walkaway_price_inr": 1850,
                    "wholesale_price_inr": 1650,
                },
            )
            assert ok.status_code == 200
            updated = ok.json()
            assert updated["retail_price_inr"] == 2200.0
            assert updated["min_walkaway_price_inr"] == 1850.0
            assert updated["wholesale_price_inr"] == 1650.0
            assert database.get_product("p_patch")["retail_price_inr"] == 2200.0

            # Invalid hierarchy: floor > retail -> 422
            bad_floor = client.patch(
                "/api/products/p_patch",
                headers=headers,
                json={
                    "retail_price_inr": 1800,
                    "min_walkaway_price_inr": 1900,
                    "wholesale_price_inr": 1600,
                },
            )
            assert bad_floor.status_code == 422

            # Invalid hierarchy: wholesale > floor -> 422
            bad_wholesale = client.patch(
                "/api/products/p_patch",
                headers=headers,
                json={
                    "retail_price_inr": 2200,
                    "min_walkaway_price_inr": 1700,
                    "wholesale_price_inr": 1800,
                },
            )
            assert bad_wholesale.status_code == 422

            # Missing product -> 404
            missing = client.patch(
                "/api/products/does_not_exist",
                headers=headers,
                json={
                    "retail_price_inr": 2200,
                    "min_walkaway_price_inr": 1850,
                    "wholesale_price_inr": 1650,
                },
            )
            assert missing.status_code == 404
