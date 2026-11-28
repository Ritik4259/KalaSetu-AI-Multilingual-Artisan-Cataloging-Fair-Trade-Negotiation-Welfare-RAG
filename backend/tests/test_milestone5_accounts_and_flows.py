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
import database  # noqa: E402
import main  # noqa: E402
import scheme_rag  # noqa: E402


def _make_img_bytes() -> bytes:
    img = Image.new("RGB", (600, 400), (140, 80, 30))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _fake_embedding(text=None, file_bytes=None, mime_type=None):
    seed = (text or "") + (mime_type or "")
    val = float((sum(ord(c) for c in seed) % 89) + 1) / 100.0
    return [val] * 768


def test_accounts_role_isolation_dual_listing_orders_and_help(tmp_path, monkeypatch):
    monkeypatch.setenv("KALASETU_DB_PATH", str(tmp_path / "m5.db"))
    monkeypatch.setenv("CHROMA_DB_PATH", str(tmp_path / "chroma_m5"))
    scheme_rag._CLIENT_CACHE.clear()

    with patch.object(scheme_rag, "get_multimodal_embedding", side_effect=_fake_embedding):
        with TestClient(main.app) as client:
            # 1. Register Seller A, Seller B, and Buyer A
            r_sa = client.post(
                "/api/auth/register",
                json={"username": "meera_potter", "password": "pass1234", "role": "seller"},
            )
            assert r_sa.status_code == 200
            seller_a = r_sa.json()
            assert seller_a["user"]["role"] == "seller"
            assert seller_a["user"]["user_id"].startswith("SLR-")
            sa_headers = {"Authorization": f"Bearer {seller_a['access_token']}"}

            r_sb = client.post(
                "/api/auth/register",
                json={"username": "kabir_weaver", "password": "pass1234", "role": "seller"},
            )
            assert r_sb.status_code == 200
            sb_headers = {"Authorization": f"Bearer {r_sb.json()['access_token']}"}

            r_ba = client.post(
                "/api/auth/register",
                json={"username": "ananya_buyer", "password": "pass1234", "role": "buyer"},
            )
            assert r_ba.status_code == 200
            buyer_a = r_ba.json()
            assert buyer_a["user"]["role"] == "buyer"
            assert buyer_a["user"]["user_id"].startswith("BYR-")
            ba_headers = {"Authorization": f"Bearer {buyer_a['access_token']}"}

            # Duplicate username rejected (409) & bad password rejected (401)
            dup = client.post(
                "/api/auth/register",
                json={"username": "Meera_Potter", "password": "pass1234", "role": "buyer"},
            )
            assert dup.status_code == 409
            bad_login = client.post(
                "/api/auth/login",
                json={"username": "meera_potter", "password": "wrongpassword"},
            )
            assert bad_login.status_code == 401

            # Login preserves exact registered role
            ok_login = client.post(
                "/api/auth/login",
                json={"username": "meera_potter", "password": "pass1234"},
            )
            assert ok_login.status_code == 200
            assert ok_login.json()["user"]["role"] == "seller"

            # Role enforcement: Buyer cannot access seller endpoints; Seller cannot place orders
            assert client.get("/api/seller/products", headers=ba_headers).status_code == 403
            assert client.get("/api/orders", headers=sa_headers).status_code == 403

            # 2. Quick Mode incomplete check (blocks saving when quality & strengths are missing)
            incomplete_json = json.dumps(
                {
                    "has_explicit_name": True,
                    "has_explicit_price": True,
                    "has_explicit_quality": False,
                    "has_explicit_strengths": False,
                    "title": "Terracotta Water Pot",
                    "retail_price_inr": 650,
                }
            )
            with patch.object(
                catalog_agent.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text=incomplete_json),
            ):
                res_inc = client.post(
                    "/api/catalog/generate",
                    headers=sa_headers,
                    files={"image": ("pot.jpg", _make_img_bytes(), "image/jpeg")},
                    data={"text_note": "Terracotta water pot 650 rupees"},
                )
            assert res_inc.status_code == 200
            inc_body = res_inc.json()
            assert inc_body["status"] == "incomplete"
            missing_keys = [m["field"] for m in inc_body["missing_fields"]]
            assert "quality" in missing_keys and "strengths" in missing_keys
            assert database.list_products() == []  # Did NOT save incomplete listing

            # Translate missing-info guidance into Hindi
            with patch.object(
                catalog_agent.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text="कृपया उत्पाद की गुणवत्ता और मुख्य खूबियाँ जोड़ें।"),
            ):
                tr = client.post(
                    "/api/catalog/translate-message",
                    headers=sa_headers,
                    json={"text": inc_body["guidance_message"], "target_language": "Hindi"},
                )
            assert tr.status_code == 200
            assert tr.json()["speech_lang"] == "hi-IN"
            assert "गुणवत्ता" in tr.json()["translated_text"]

            # 3. Detailed Field-by-Field listing creation (Seller A)
            manual_res = client.post(
                "/api/products/manual",
                headers=sa_headers,
                files={"image": ("pot.jpg", _make_img_bytes(), "image/jpeg")},
                data={
                    "title": "Kutch Hand-Painted Terracotta Matka",
                    "retail_price_inr": "800",
                    "min_walkaway_price_inr": "680",
                    "wholesale_price_inr": "600",
                    "min_bulk_qty": "5",
                    "quality_grade": "Kiln-fired Grade-A Bhuj clay",
                    "strengths": "Natural cooling, Zero chemical glaze, Hand-painted",
                    "craft_form": "Terracotta Pottery",
                    "cluster_origin": "Bhuj, Gujarat",
                    "material": "Natural river clay",
                    "dimensions_or_size": "32cm height",
                    "ondc_category": "Home & Decor",
                    "gi_tag_eligible": "false",
                    "detected_language": "hi-IN",
                },
            )
            assert manual_res.status_code == 200
            created_prod = manual_res.json()
            assert created_prod["seller_id"] == seller_a["user"]["user_id"]
            assert created_prod["quality_grade"] == "Kiln-fired Grade-A Bhuj clay"
            assert "Natural cooling" in created_prod["strengths"]

            # Seller isolation: Seller A sees 1 listing, Seller B sees 0, Seller B cannot PATCH Seller A's item
            assert len(client.get("/api/seller/products", headers=sa_headers).json()) == 1
            assert len(client.get("/api/seller/products", headers=sb_headers).json()) == 0
            cross_patch = client.patch(
                f"/api/products/{created_prod['id']}",
                headers=sb_headers,
                json={"retail_price_inr": 900, "min_walkaway_price_inr": 700, "wholesale_price_inr": 650},
            )
            assert cross_patch.status_code == 403

            # 4. Seller Help Hub: Growth & Platform Guide endpoint
            with patch.object(
                scheme_rag.vertex_client.models,
                "generate_content",
                return_value=SimpleNamespace(text="List on ONDC Mystore and Amazon Karigar to reach urban buyers."),
            ):
                growth = client.get(
                    "/api/help/growth",
                    headers=sa_headers,
                    params={"q": "Which platforms can I sell crafts on to increase sales?"},
                )
            assert growth.status_code == 200
            assert "Mystore" in growth.json()["answer"]
            assert len(growth.json()["suggested_platforms"]) > 0

            # 5. Buyer Order checkout & immutable snapshot history
            fake_neg = {
                "product": created_prod,
                "history": [{"role": "buyer", "text": "700?"}, {"role": "agent", "text": "Deal at ₹700!"}],
                "latest_buyer_msg": "700?",
                "round_count": 1,
                "detected_language": "English",
                "intent": "make_offer",
                "buyer_offer": 700.0,
                "quantity": 2,
                "injection_detected": False,
                "approved_counter_price": 700.0,
                "status": "accepted",
                "agent_reply": "Deal at ₹700!",
            }
            with patch.object(main.negotiation_app, "invoke", return_value=fake_neg):
                neg_res = client.post(
                    "/api/negotiate",
                    headers=ba_headers,
                    json={"session_id": "sess_buy_1", "product_id": created_prod["id"], "buyer_message": "700?"},
                )
            assert neg_res.status_code == 200

            ord_res = client.post(
                "/api/orders",
                headers=ba_headers,
                json={"product_id": created_prod["id"], "quantity": 2, "negotiation_session_id": "sess_buy_1"},
            )
            assert ord_res.status_code == 200
            order_data = ord_res.json()
            assert order_data["unit_price_inr"] == 700.0
            assert order_data["total_price_inr"] == 1400.0
            assert order_data["purchase_type"] == "negotiated"

            # Duplicate checkout on same session blocked (409)
            dup_ord = client.post(
                "/api/orders",
                headers=ba_headers,
                json={"product_id": created_prod["id"], "quantity": 2, "negotiation_session_id": "sess_buy_1"},
            )
            assert dup_ord.status_code == 409

            # Seller updates listing price afterwards -> Buyer order snapshot remains untouched
            client.patch(
                f"/api/products/{created_prod['id']}",
                headers=sa_headers,
                json={"retail_price_inr": 1200, "min_walkaway_price_inr": 950, "wholesale_price_inr": 850},
            )
            orders_list = client.get("/api/orders", headers=ba_headers).json()
            assert len(orders_list) == 1
            assert orders_list[0]["unit_price_inr"] == 700.0
            assert orders_list[0]["item_details"]["listed_retail_price_inr"] == 800.0
            assert orders_list[0]["item_details"]["quality_grade"] == "Kiln-fired Grade-A Bhuj clay"
            assert "Natural cooling" in orders_list[0]["item_details"]["strengths"]


def test_no_gemini_or_vertex_names_in_frontend():
    frontend_files = [
        REPO_ROOT / "frontend" / "index.html",
        REPO_ROOT / "frontend" / "src" / "App.jsx",
        REPO_ROOT / "frontend" / "src" / "api.js",
        REPO_ROOT / "frontend" / "src" / "components" / "AuthScreen.jsx",
        REPO_ROOT / "frontend" / "src" / "components" / "SellerStudio.jsx",
        REPO_ROOT / "frontend" / "src" / "components" / "BuyerMarketplace.jsx",
    ]
    forbidden = re.compile(r"\bgemini\b|\bvertex\b|gemini-\d|\bembedding\b", re.IGNORECASE)
    for path in frontend_files:
        text = path.read_text(encoding="utf-8")
        match = forbidden.search(text)
        assert match is None, f"Forbidden model token '{match.group(0)}' found in {path}"
