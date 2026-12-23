---
id: demo
type: contract
title: Shipping threshold
implementation:
  - src/shipping.mjs
---

## Requirements

### BR-ship — Free shipping

Orders of at least 50 units must ship free.

#### SC-free — Exact threshold

When an order reaches 50 units, its shipping charge is zero.
