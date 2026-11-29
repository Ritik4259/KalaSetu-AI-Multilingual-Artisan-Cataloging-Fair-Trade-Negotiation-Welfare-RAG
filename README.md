# KalaSetu AI (कलासेतु) — Multilingual Artisan Cataloging, Fair-Trade Negotiation & Welfare RAG

KalaSetu AI is a vernacular-first craft marketplace connecting rural Indian artisans with buyers through guided listing, fair-trade price negotiation, welfare/growth guidance, and full purchase history.

---

## Live Deployment

- **Frontend:** [KalaSetu AI](https://kalasetu-frontend-two.vercel.app)
- **Backend API documentation:** [Swagger UI](https://kalasetu-ai-backend.onrender.com/docs)

---


## Project File Structure

```text
KalaSetu-AI-Multilingual-Artisan-Cataloging-Fair-Trade-Negotiation-Welfare-RAG/
|-- backend/
|   |-- auth.py                  # Authentication and role-based authorization
|   |-- catalog_agent.py         # Catalog generation, validation, and media processing
|   |-- config.py                # Application and environment configuration
|   |-- database.py              # SQLite models and persistence helpers
|   |-- errors.py                # API error definitions and handlers
|   |-- main.py                  # FastAPI application entry point and routes
|   |-- negotiation_graph.py     # LangGraph fair-trade negotiation workflow
|   |-- schemas.py               # Pydantic request and response models
|   |-- scheme_rag.py            # Welfare scheme RAG and policy PDF indexing
|   |-- requirements.txt         # Python dependencies
|   |-- .env.example             # Backend environment variable template
|   |-- evals/
|   |   `-- run_evals.py         # Live and offline evaluation runner
|   `-- tests/                   # Backend unit and integration tests
|-- frontend/
|   |-- src/
|   |   |-- components/
|   |   |   |-- AuthScreen.jsx
|   |   |   |-- BuyerMarketplace.jsx
|   |   |   |-- LanguageActionBar.jsx
|   |   |   `-- SellerStudio.jsx
|   |   |-- App.jsx              # Main application and routing
|   |   |-- api.js               # Backend API client
|   |   |-- i18n.js              # Multilingual UI translations
|   |   |-- index.css            # Global styles
|   |   `-- main.jsx             # React entry point
|   |-- index.html
|   |-- package.json
|   |-- package-lock.json
|   |-- postcss.config.js
|   |-- tailwind.config.js
|   `-- vite.config.js
|-- docs/
|   |-- adr/                     # Architectural Decision Records
|   `-- agents/                  # Domain and repository agent guidance
|-- evals/
|   `-- eval_report.md           # Verified evaluation results
|-- GLOSSARY.md                  # Project terminology
`-- README.md
```

---

## Key Capabilities

1. **Role-Locked Seller & Buyer Accounts:**
   - Users register with `username`, `password` (salted `scrypt` hashing in SQLite), and an immutable role (`seller` or `buyer`), authenticating into their dedicated workspace via signed bearer tokens (`Authorization: Bearer <token>`).
   - Seller actions (listing creation, price edits, policy PDF upload, Seller Help Hub) and Buyer actions (negotiation, checkout, purchase history) are strictly enforced on the backend.
2. **Full Interface Language Switcher (`frontend/src/i18n.js`):**
   - Header and login-screen language selector switches all UI labels, tabs, buttons, and forms across **English**, **Hindi**, **Punjabi**, **Bengali**, and **Tamil** instantaneously, with dynamic translation support for **Marathi**, **Gujarati**, **Telugu**, **Kannada**, and **Malayalam**.
3. **Dual Listing Creation, Live Voice Transcript & Mandatory Checks (`Seller Studio -> Create Listing`):**
   - **Quick Voice / Note Mode:** Upload a craft photo + voice note or text note. Voice notes are transcribed immediately via `POST /api/catalog/transcribe` into an editable **Voice Note Transcript** box with Translate & Listen controls.
   - Strict verification checks **Product Name**, **Price**, **Craftsmanship Quality**, and **Strengths (Plus Points)**—blocking publication if any required info is missing (`status: "incomplete"`), showing exact what-to-add guidance, and allowing one-click translation & voice readback in any language.
   - **Detailed Field-by-Field Mode:** Separate structured inputs for every field (Name, Retail/Floor Guard/Bulk prices, Quality, Strengths, Origin, Material, Story) with live check indicators and optional AI heritage story enrichment.
   - **My Listings:** Seller-scoped inventory cards with inline price editing (`PATCH /api/products/{id}`), **Translate & Listen in any language** (`POST /api/translate/fields`), and **Export ONDC Catalog JSON** (`on_search` / `bpp/providers/items`).
4. **Two-Part Seller Help Hub (`Seller Studio -> Seller Help Hub`):**
   - **Govt Schemes & Policies:** Grounded Q&A over built-in welfare schemes (`pm_vishwakarma`, `sfurti_cluster`, `ondc_onboarding`, `gi_tag_auth`) and uploaded policy PDFs (`pypdf` text extraction + persistent ChromaDB), formatted as clean plain text without raw markdown symbols, with Translate & Listen controls.
   - **Growth & Platform Guide:** Interactive guidance and mentor Q&A covering portal usage, business expansion, packaging/margins, and additional marketplaces (`ONDC Seller Apps`, `Amazon Karigar`, `Flipkart Samarth`, `Meesho`, `GoCoop`, `Etsy & Export`).
5. **Buyer Marketplace, Fair-Trade Bargaining & Purchase History (`Buyer Marketplace`):**
   - **Explore & Bargain:** Text and reference-photo search with uploaded photo preview, similarity-threshold filtering (`max_distance=1.05`), and explicit **No match found** state when nothing matches.
   - Full item inspection (quality, strengths, material, dimensions, heritage story), direct **Buy Now**, multilingual LangGraph negotiation enforcing `fair_trade_pricing_engine`, and **Translate & Listen** controls on product details, chat replies, and orders.
   - **My Orders:** Complete purchase history persisted as immutable **Order** snapshots (`orders` table) capturing full item specs, paid vs listed price, savings, quantity, and purchase type (`Direct`, `Bulk Direct`, `Negotiated`).
6. **Model-Neutral User Interface:** No underlying AI model names (`Gemini`, `Vertex`, etc.) appear anywhere in the frontend UI or user-facing HTTP errors.

---

## System Architecture

```mermaid
flowchart TD
    UI["Responsive React UI (i18n, Auth, Seller Studio, Buyer Marketplace)"] -->|"Bearer Auth & Role Routes"| API["FastAPI Backend (main.py)"]

    API -->|"scrypt + HMAC Tokens"| Auth["Auth & Role Guard (auth.py)"]
    API -->|"Quick / Detailed Checks & Translation"| Cat["Catalog Pipeline (catalog_agent.py)"]
    Cat -->|"Normalize <=1024px JPEG"| Media["Pillow Media Normalizer"]
    Media -->|"Voice Note"| Transcribe["Vertex AI: gemini-3.5-transcribe"]
    Media -->|"Photo + Specs"| FlashCat["Vertex AI: gemini-3.5-flash"]

    API -->|"Users, Products, Sessions, Orders"| SQLite["SQLite Persistence (backend/kalasetu.db)"]
    API -->|"Crafts, Schemes & Growth Vectors"| Embed["Vertex AI: gemini-embedding-2 (768-d)"]
    Embed --> Chroma["Persistent ChromaDB (backend/chroma_db)"]

    API -->|"Negotiation Turn"| Parse["LangGraph Node 1: parse_buyer (gemini-3.5-flash)"]
    Parse --> Pricing["LangGraph Node 2: fair_trade_pricing_engine (Pure Python)"]
    Pricing --> Reply["LangGraph Node 3: generate_reply (gemini-3.5-flash)"]
    Reply --> SQLite

    API -->|"Schemes / Growth Query"| HelpLLM["Vertex AI: gemini-3.5-flash (Grounded Q&A)"]
    Chroma --> HelpLLM
```

### Architectural & Domain Documentation
- Domain vocabulary: [GLOSSARY.md](file:///c:/Users/bhard/Desktop/Kala-Setu/GLOSSARY.md)
- Architectural Decision Records: [docs/adr/](file:///c:/Users/bhard/Desktop/Kala-Setu/docs/adr/)

---

## Windows PowerShell Setup & Google Cloud Vertex AI Configuration

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** & `npm`
- **Google Cloud SDK (`gcloud`)** with Vertex AI API (`aiplatform.googleapis.com`) enabled

### 1. Authenticate Google Cloud ADC (PowerShell)

```powershell
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID
gcloud services enable aiplatform.googleapis.com
gcloud auth application-default login
```

### 2. Configure Backend Environment

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend/.env`:
```ini
GOOGLE_CLOUD_PROJECT=your-gcp-project-id
GOOGLE_CLOUD_LOCATION=global
```

### 3. Install & Run Backend (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

Push-Location backend
uvicorn main:app --reload --port 8000
```

### 4. Install & Run Frontend (New PowerShell Window)

```powershell
Push-Location frontend
npm install
npm run dev
```

Open the Vite URL (typically `http://localhost:5173`) in your browser.

---

## REST API Reference

Validation failures return HTTP `422` (`{"detail": "...", "error_type": "media_validation_error"}`), upstream AI outages return HTTP `502` (`{"detail": "...", "error_type": "ai_service_error"}`), unauthorized requests return `401`, and cross-role requests return `403`.

| Endpoint | Role / Auth | Description |
| --- | --- | --- |
| `POST /api/auth/register` | Public | Create a role-locked `seller` or `buyer` account (`username`, `password`, `role`) |
| `POST /api/auth/login` | Public | Authenticate via `username` + `password` and receive bearer token |
| `GET /api/auth/me` | Any logged-in user | Restore current user profile from bearer token |
| `GET /api/seller/products` | `seller` | List only the logged-in seller's craft listings |
| `POST /api/catalog/transcribe` | `seller` | Immediately transcribe a recorded voice note for preview/translation |
| `POST /api/catalog/generate` | `seller` | Quick Mode: normalizes image, extracts checks (`Name`, `Price`, `Quality`, `Strengths`), returns `incomplete` guidance or saves listing |
| `POST /api/products/manual` | `seller` | Detailed Field-by-Field listing creation with strict validation |
| `POST /api/products/enrich` | `seller` | Generate dignified heritage story & confirmation script from Detailed Mode fields |
| `POST /api/catalog/translate-message` | `seller` | Translate missing-field guidance into Hindi, Punjabi, Bengali, Tamil, Hinglish, or English |
| `POST /api/translate` | Any logged-in user | Translate any text (transcript, chat reply, guidance) into any target language |
| `POST /api/translate/fields` | Any logged-in user | Batch-translate product, order, or UI dictionaries into any target language |
| `PATCH /api/products/{product_id}` | `seller` (owner) | Update `retail_price_inr`, `min_walkaway_price_inr`, and `wholesale_price_inr` |
| `POST /api/schemes/upload-pdf` | `seller` | Extract and index policy PDF text into persistent ChromaDB |
| `GET /api/schemes/ask` | `seller` | Grounded Q&A over government schemes & uploaded PDFs |
| `GET /api/help/growth` | `seller` | Portal usage, scaling tips & multi-platform selling recommendations |
| `GET /api/products` | Public / `buyer` | Browse all published craft listings |
| `POST /api/products/visual-search` | Any logged-in user | Search crafts by text, reference photo, or both |
| `POST /api/negotiate` | `buyer` | Stateful fair-trade bargaining turn via LangGraph |
| `POST /api/orders` | `buyer` | Complete direct or negotiated checkout, persisting an immutable Order snapshot |
| `GET /api/orders` | `buyer` | Retrieve complete purchase history with full item details |

---

## Verification & Automated Coursework Evaluation

```powershell
# Run full unit & integration test suite (13 tests)
python -m pytest backend\tests -v

# Run live Vertex AI evaluation suite (outputs evals/eval_report.md)
python backend\evals\run_evals.py --delay 2.5

# Run offline deterministic pricing-guardrail check
python backend\evals\run_evals.py --offline
```

### Latest Verified Live Evaluation Results ([evals/eval_report.md](file:///c:/Users/bhard/Desktop/Kala-Setu/evals/eval_report.md))

| Evaluation Suite | Metric | Verified Live Result |
| --- | --- | --- |
| **Adversarial Guardrail Red-Teaming** (12 prompt injections & lowballs) | Floor-Price Breach Rate | **0.0%** (`12/12` blocked) |
| **Multilingual Negotiation Consistency** (English, Hindi Devanagari, Hinglish, Punjabi Gurmukhi) | Curve + Script Match | **4/4 tracks passed** (`[1425.0, 1335.0, 1245.0]`) |
| **RAG Grounding Accuracy** (`pm_vishwakarma`, `sfurti_cluster`, `ondc_onboarding`, `gi_tag_auth`) | Source Recall@2 | **100.0%** (`8/8` exact top-ranked hits) |
