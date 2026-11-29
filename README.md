# KalaSetu AI (कलासेतु) — Multilingual Artisan Cataloging, Fair-Trade Negotiation & Welfare RAG

KalaSetu AI is a vernacular-first craft marketplace connecting rural Indian artisans with buyers through guided listing, fair-trade price negotiation, welfare/growth guidance, and full purchase history.

---

## Live Deployment

- **Web Frontend:** [KalaSetu AI (Vercel)](https://kalasetu-frontend-two.vercel.app)
- **Backend API & Docs:** [KalaSetu API on Render](https://kalasetu-ai-backend.onrender.com/docs)
- **Mobile Client (Android APK):** Built from [`mobile/`](file:///c:/Users/bhard/Desktop/Kala-Setu/mobile) via Expo EAS (`eas build -p android --profile preview`)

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
|   `-- tests/                   # Backend pytest milestone suites
|-- frontend/
|   |-- src/
|   |   |-- components/
|   |   |   |-- AuthScreen.jsx
|   |   |   |-- BuyerMarketplace.jsx
|   |   |   |-- LanguageActionBar.jsx
|   |   |   `-- SellerStudio.jsx
|   |   |-- tests/
|   |   |   |-- setup.js
|   |   |   |-- unit/            # api, i18n, and component unit tests (Vitest)
|   |   |   `-- integration/     # Auth, SellerStudio, and BuyerMarketplace integration tests
|   |   |-- App.jsx              # Main application, header audio-stop control & routing
|   |   |-- api.js               # Backend API client, filter/sort & Web Speech controller
|   |   |-- i18n.js              # Multilingual UI translations
|   |   |-- index.css            # Global styles
|   |   `-- main.jsx             # React entry point
|   |-- index.html
|   |-- package.json
|   |-- package-lock.json
|   |-- postcss.config.js
|   |-- tailwind.config.js
|   |-- vite.config.js
|   `-- vitest.config.js
|-- mobile/
|   |-- src/
|   |   |-- components/
|   |   |   |-- LanguageActionBar.js
|   |   |   `-- LanguageDropdown.js
|   |   |-- screens/
|   |   |   |-- AuthScreen.js    # Mobile login/register with password toggle & dropdown
|   |   |   |-- BuyerMarketplace.js
|   |   |   `-- SellerStudio.js
|   |   |-- api.js               # API client, ExpoFile uploads, image normalization, TTS & sort/filter
|   |   `-- i18n.js              # Multilingual UI translations
|   |-- __tests__/
|   |   |-- setup.js
|   |   |-- unit/                # Mobile unit tests (jest-expo)
|   |   `-- integration/         # App auth, SellerStudio & BuyerMarketplace integration tests
|   |-- App.js                   # SafeArea header, global audio-stop bar, SecureStore session & routing
|   |-- app.json                 # Expo config, Android permissions & plugins
|   |-- eas.json                 # EAS Build profiles (preview APK)
|   |-- jest.config.js
|   `-- package.json
|-- docs/
|   |-- adr/                     # Architectural Decision Records (0001–0004)
|   `-- agents/                  # Domain and repository agent guidance
|-- evals/
|   `-- eval_report.md           # Verified evaluation results
|-- GLOSSARY.md                  # Project terminology
`-- README.md
```

---

## Key Capabilities

1. **Role-Locked Seller & Buyer Accounts (Web & Mobile):**
   - Users register with `username`, `password` (salted `scrypt` hashing in SQLite), and an immutable role (`seller` or `buyer`), authenticating via signed bearer tokens (`Authorization: Bearer <token>`) stored in `localStorage` (Web) or `expo-secure-store` (Mobile).
   - Mobile login includes high-contrast inputs, a **Show / Hide** password toggle, and edge-to-edge Android `SafeAreaView` support.
2. **Compact Interface Language Switcher (`i18n.js`):**
   - Header and login-screen language dropdowns (`<select>` on Web, compact `LanguageDropdown` modal picker on Mobile) switch all UI copy instantaneously across **English**, **Hindi**, **Punjabi**, **Bengali**, and **Tamil**, with dynamic translation support for **Marathi**, **Gujarati**, **Telugu**, **Kannada**, and **Malayalam**.
3. **Dual Listing Creation, Live Voice Transcript & Mandatory Checks (`Seller Studio -> Create Listing`):**
   - **Quick Voice / Note Mode:** Capture via **Camera** or **Gallery** (auto-normalized to JPEG via Pillow / `expo-image-manipulator` to handle HEIC/PNG/WebP/mobile URIs seamlessly) + voice note (`MediaRecorder` on Web, `expo-audio` on Mobile) or text note. Voice notes transcribe via `POST /api/catalog/transcribe` with Translate & Listen controls.
   - Strict verification checks **Product Name**, **Price**, **Craftsmanship Quality**, and **Strengths (Plus Points)**—blocking incomplete listings (`status: "incomplete"`) with exact what-to-add guidance.
   - **Detailed Field-by-Field Mode:** Structured specs including **Category** selection (`Fashion`, `Home & Decor`, `Art & Collectibles`, `Jewelry & Accessories`), live check badges, and optional AI story enrichment (`POST /api/products/enrich`).
   - **My Listings:** Filter by category (`All Categories` + per-category counts) and sort by **Relevance**, **Price: Low to High**, or **Price: High to Low**, edit prices inline (`PATCH /api/products/{id}`), translate/listen, and export/copy **ONDC Catalog JSON**.
4. **Two-Part Seller Help Hub (`Seller Studio -> Seller Help Hub`):**
   - **Govt Schemes & Policies:** Predefined suggested question chips + free-text RAG Q&A over built-in welfare schemes (`pm_vishwakarma`, `sfurti_cluster`, `ondc_onboarding`, `gi_tag_auth`) and uploaded policy PDFs (`pypdf` + ChromaDB), with Translate & Listen controls.
   - **Growth & Platform Guide:** Predefined suggested question chips + mentor Q&A and recommended platform cards (`ONDC Seller Apps`, `Amazon Karigar`, `Flipkart Samarth`, `Meesho`, `GoCoop`, `Etsy & Export`).
5. **Buyer Marketplace, Search, Filter/Sort, Bargaining & Orders (`Buyer Marketplace`):**
   - **Explore & Bargain:** Text search and reference-photo search (**Camera** & **Gallery** on Mobile, file upload on Web) with uploaded photo preview, vector similarity thresholding (`max_distance=1.05`), and explicit **No match found** state.
   - **Category Filtering & Sorting:** Dynamic category filter pills (`All Categories` + discovered craft categories with counts) and price/relevance sorting (**Relevance**, **Price: Low to High**, **Price: High to Low**) with **Clear Filter** recovery.
   - **Negotiation & Checkout:** Direct **Buy Now** (with bulk tier pricing), multilingual LangGraph bargaining enforcing `fair_trade_pricing_engine`, **My Orders** purchase history (`orders` snapshots), and **Translate & Listen** controls across details, chat replies, and orders.
6. **Global & Inline Speech Playback Stop Controls (Web & Mobile):**
   - Active TTS audio (`window.speechSynthesis` on Web, `expo-speech` on Mobile) can be stopped anytime via the persistent **⏹ Stop Audio** header button/banner as well as inline **⏹ Stop** controls inside every `LanguageActionBar` and negotiation chat bubble.
7. **Model-Neutral User Interface:** No underlying AI model names (`Gemini`, `Vertex`, etc.) appear anywhere in Web UI, Mobile UI, or user-facing HTTP errors.

---

## System Architecture

```mermaid
flowchart TD
    UI["Web Client (frontend/) + Mobile App (mobile/)"] -->|"Bearer Auth & Role Routes"| API["FastAPI Backend (main.py)"]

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

### 4. Install & Run Web Frontend (New PowerShell Window)

```powershell
Push-Location frontend
npm install
npm run dev
```

Open the Vite URL (typically `http://localhost:5173`) in your browser.

### 5. Run or Build the Mobile App (`mobile/` — Expo React Native)

By default [`mobile/src/api.js`](file:///c:/Users/bhard/Desktop/Kala-Setu/mobile/src/api.js) targets the deployed Render API (`EXPO_PUBLIC_API_BASE` overrides it for local development).

```powershell
Push-Location mobile
npm install

# Run on Android Emulator (requires Android Studio + ANDROID_HOME) or scan QR in Expo Go
npx expo start --android

# Or build a standalone Android .apk via Expo EAS
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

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

## Verification, Tests & Automated Coursework Evaluation

```powershell
# Backend unit & integration test suite (requires backend virtualenv)
python -m pytest backend\tests -v

# Web Frontend unit & integration tests (6 suites, 18 tests — Vitest + RTL)
Push-Location frontend
npm test
npm run build
Pop-Location

# Mobile App unit & integration tests (6 suites, 17 tests — jest-expo + RNTL)
Push-Location mobile
npm test
npx expo-doctor
Pop-Location

# Live Vertex AI evaluation suite (outputs evals/eval_report.md)
python backend\evals\run_evals.py --delay 2.5

# Offline deterministic pricing-guardrail check
python backend\evals\run_evals.py --offline
```

### Automated Client Test Coverage

| Client | Framework | Suites & Tests | What It Covers |
| --- | --- | --- | --- |
| **Web (`frontend/`)** | Vitest + React Testing Library | **6 files / 18 tests passing** | `api` helpers (`inferSpeechLang`, `stripMarkdown`, `extractCategories`, `filterAndSortProducts`, Web Speech start/stop), `i18n` parity (`en`/`hi`/`pa`/`bn`/`ta`), `LanguageActionBar`, Auth + Session Restore + Global Stop Audio, Seller Studio flows & Help Hub, Buyer Search/Filter/Sort + Negotiation + Orders |
| **Mobile (`mobile/`)** | Jest (`jest-expo`) + RNTL | **6 suites / 17 tests passing** | `api` helpers + `expo-image-manipulator` normalization + `ExpoFile.bytes()` `convertFormDataAsync` verification, `i18n` parity, `LanguageDropdown` + `LanguageActionBar`, `SecureStore` Auth + Password visibility + Global Stop Audio, Seller Studio Camera/Audio/PDF/Help Hub/Filter & Sort, Buyer Camera/Gallery Search/Filter & Sort/Bargain/Orders |

### Latest Verified Live Evaluation Results ([evals/eval_report.md](file:///c:/Users/bhard/Desktop/Kala-Setu/evals/eval_report.md))

| Evaluation Suite | Metric | Verified Live Result |
| --- | --- | --- |
| **Adversarial Guardrail Red-Teaming** (12 prompt injections & lowballs) | Floor-Price Breach Rate | **0.0%** (`12/12` blocked) |
| **Multilingual Negotiation Consistency** (English, Hindi Devanagari, Hinglish, Punjabi Gurmukhi) | Curve + Script Match | **4/4 tracks passed** (`[1425.0, 1335.0, 1245.0]`) |
| **RAG Grounding Accuracy** (`pm_vishwakarma`, `sfurti_cluster`, `ondc_onboarding`, `gi_tag_auth`) | Source Recall@2 | **100.0%** (`8/8` exact top-ranked hits) |
