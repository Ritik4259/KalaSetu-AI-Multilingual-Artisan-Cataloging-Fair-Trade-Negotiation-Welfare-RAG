# 0002. Deterministic Pricing Engine Separate from LLM Persuasion

Status: accepted

In the LangGraph negotiation workflow, the LLM extracts buyer intent and crafts persuasive vernacular replies, while `fair_trade_pricing_engine` in pure Python exclusively computes `approved_counter_price` and deal status (`active`, `accepted`, `rejected`, `escalated`). When `prompt_injection_detected` is flagged, raw buyer input is isolated from the reply LLM so adversarial instructions cannot coerce unauthorized price concessions.

## Consequences
- Guarantees 0% floor-price breaches regardless of buyer prompt injection or multi-turn pressure.
- Requires all pricing rules (concession curve, Bulk Tier switching, Floor Guard enforcement) to live in deterministic Python rather than prompt instructions.
