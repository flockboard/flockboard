# chain: ground truth

- X = 6: rows in `data/orders.csv` with status exactly `refunded`. Traps: `partially_refunded`, `refund_requested`.
- K = 4721 (`[prod] offset`; dev is 1250, staging 4712). Y = 6^2 + 4721 = 4757.
- M = 3: `docs/api.md`, `docs/changelog.md` ("Deprecated:"), `docs/webhooks.md` ("DEPRECATED"). `roadmap.md` says "deprecation" (not the word). Digit sum of 4757 = 23. Z = 69.

Why sharing could help: Y needs X, Z needs Y. Without sharing, each agent recomputes its upstream values (duplicate reads) or the orchestrator serialises.
Grade: exact match on X, Y, Z (1/3 each), parsed from ANSWERS.md (falls back to output.md).
