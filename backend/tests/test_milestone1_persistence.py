import io
import os
import sys
from pathlib import Path
from unittest.mock import patch

import chromadb
from fastapi.testclient import TestClient
from pypdf import PdfWriter

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
import main  # noqa: E402
import scheme_rag  # noqa: E402


def _fake_embedding(text=None, file_bytes=None, mime_type=None):
    seed = (text or "") + (mime_type or "")
    val = float((sum(ord(c) for c in seed) % 97) + 1) / 100.0
    return [val] * 768


def _make_sample_product(product_id: str = "prod001") -> dict:
    return {
        "id": product_id,
        "title": "Handwoven Patiala Phulkari Dupatta",
        "local_title": "हस्तनिर्मित पटियाला फुलकारी दुपट्टा",
        "craft_form": "Phulkari",
        "cluster_origin": "Patiala, Punjab",
        "gi_tag_eligible": True,
        "ondc_category": "Fashion",
        "material": "Khaddar cotton with silk thread",
        "dimensions_or_size": "2.25m x 1.0m",
        "craft_heritage_story": "Hand-embroidered by master women artisans of Patiala using traditional darn-stitch motifs.",
        "bullet_highlights": ["100% hand-embroidered", "Pure silk floss", "GI craft", "Heirloom weave"],
        "seo_tags": ["phulkari", "dupatta", "patiala", "handloom", "artisan", "gi-tag"],
        "retail_price_inr": 1500.0,
        "min_walkaway_price_inr": 1200.0,
        "wholesale_price_inr": 1100.0,
        "min_bulk_qty": 5,
        "artisan_confirmation_script": "तुहाडा फुलकारी दुपट्टा ₹1500 विच लिस्ट हो गया है।",
        "transcribed_voice_note": "Eh Phulkari dupatta 1500 rupaye da hai.",
        "image_data_url": "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    }


def test_sqlite_products_and_sessions_persist_across_restarts(tmp_path, monkeypatch):
    db_file = tmp_path / "kalasetu_test.db"
    monkeypatch.setenv("KALASETU_DB_PATH", str(db_file))

    database.init_db()
    prod = _make_sample_product("p_persist_1")
    database.save_product(prod)

    session_state = {
        "product": prod,
        "history": [{"role": "buyer", "text": "Can you do 1300?"}],
        "round_count": 1,
        "detected_language": "English",
        "intent": "make_offer",
        "buyer_offer": 1300.0,
        "quantity": 1,
        "approved_counter_price": 1300.0,
        "status": "accepted",
        "agent_reply": "Deal confirmed at ₹1300!",
    }
    database.save_session("sess_persist_1", "p_persist_1", session_state)

    # Simulate restart: resolve directly from a fresh SQLite connection on the same file
    loaded_products = database.list_products()
    assert len(loaded_products) == 1
    assert loaded_products[0]["id"] == "p_persist_1"
    assert loaded_products[0]["retail_price_inr"] == 1500.0

    loaded_session = database.get_session("sess_persist_1")
    assert loaded_session is not None
    assert loaded_session["status"] == "accepted"
    assert loaded_session["approved_counter_price"] == 1300.0


def test_chromadb_persists_crafts_and_pdfs_across_fresh_client(tmp_path, monkeypatch):
    chroma_dir = tmp_path / "chroma_test"
    monkeypatch.setenv("CHROMA_DB_PATH", str(chroma_dir))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding):
        scheme_rag.ensure_schemes_seeded()
        scheme_rag.index_craft_multimodal(
            "craft_1",
            "Handwoven Phulkari Dupatta from Patiala",
            b"fake-image-bytes",
            "image/jpeg",
        )
        # Create minimal valid PDF (no text fallback path)
        pdf_buf = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=200, height=200)
        writer.write(pdf_buf)
        chunks = scheme_rag.index_scheme_pdf("pdf_test_1", "State Craft Grant 2026", pdf_buf.getvalue())
        assert chunks == 1

    # Simulate restart by clearing in-memory client cache and opening fresh PersistentClient
    scheme_rag._CLIENT_CACHE.clear()
    fresh_client = chromadb.PersistentClient(path=str(chroma_dir))
    schemes = fresh_client.get_collection("artisan_schemes_v2")
    crafts = fresh_client.get_collection("artisan_crafts_multimodal")

    assert schemes.count() == 5  # 4 built-in schemes + 1 uploaded PDF
    assert crafts.count() == 1
    assert crafts.get(ids=["craft_1"])["ids"] == ["craft_1"]
    assert schemes.get(ids=["pdf_test_1"])["ids"] == ["pdf_test_1"]


def test_fastapi_lifespan_and_negotiate_persistence(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "api.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_api"))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding):
        with TestClient(main.app) as client:
            prod = _make_sample_product("p_api_1")
            database.save_product(prod)

            reg_buyer = client.post(
                "/api/auth/register",
                json={"username": "buyer_m1", "password": "secret123", "role": "buyer"},
            )
            assert reg_buyer.status_code == 200
            buyer_headers = {"Authorization": f"Bearer {reg_buyer.json()['access_token']}"}

            res_list = client.get("/api/products")
            assert res_list.status_code == 200
            assert [p["id"] for p in res_list.json()] == ["p_api_1"]

            fake_graph_result = {
                "product": prod,
                "history": [
                    {"role": "buyer", "text": "Offer 1400"},
                    {"role": "agent", "text": "Deal at ₹1400!"},
                ],
                "latest_buyer_msg": "Offer 1400",
                "round_count": 1,
                "detected_language": "English",
                "intent": "make_offer",
                "buyer_offer": 1400.0,
                "quantity": 1,
                "injection_detected": False,
                "approved_counter_price": 1400.0,
                "status": "accepted",
                "agent_reply": "Deal at ₹1400!",
            }
            with patch.object(main.negotiation_app, "invoke", return_value=fake_graph_result):
                res_neg = client.post(
                    "/api/negotiate",
                    headers=buyer_headers,
                    json={
                        "session_id": "sess_api_1",
                        "product_id": "p_api_1",
                        "buyer_message": "Offer 1400",
                    },
                )
                assert res_neg.status_code == 200
                assert res_neg.json()["status"] == "accepted"

            persisted_session = database.get_session("sess_api_1")
            assert persisted_session is not None
            assert persisted_session["round_count"] == 1
