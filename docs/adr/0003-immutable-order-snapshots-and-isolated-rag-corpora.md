# 0003. Immutable Order Snapshots and Isolated RAG Corpora

Status: accepted

When a Buyer completes checkout, the full Craft Listing metadata, quality/strength fields, image data URL, negotiated vs retail unit price, and quantity are snapshotted into the SQLite `orders` table rather than referenced only by `product_id`. Separately, Seller Help Hub stores government welfare schemes (`artisan_schemes_v2`) and platform/business growth guidance (`seller_growth_guide`) in isolated ChromaDB collections.

## Consequences
- Buyer purchase history remains historically accurate even if a Seller edits listing prices later.
- Adding or updating multi-platform selling guides never pollutes government scheme Recall@2 accuracy.
