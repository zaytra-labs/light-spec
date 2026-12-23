---
id: cost
type: contract
title: Quantity pricing
implementation: [schema.graphql, pricing.py]
api: [Query.price]
---

## Requirements

### BR-cost — Price reflects quantity

A price query must return the unit price multiplied by quantity.

#### SC-pair — Two units

Two units priced at five each yield a total of ten.
