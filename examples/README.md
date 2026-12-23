# Runnable examples

From the repository root, run `npm ci` and `npm run build`. Each example uses the local distribution. To check the static examples and bundle in temporary fixtures, run `node --test tests/examples.test.mjs`.

## Node

```sh
node dist/cli/main.js --root examples/node specs validate
node dist/cli/main.js --root examples/node test run -- node --test tests/shipping.test.mjs
node dist/cli/main.js --root examples/node test check --require-complete
node dist/cli/main.js --root examples/node specs record-results .light-spec/results --dry-run
```

## API manifest

```sh
node dist/cli/main.js --root examples/api test inventory
node dist/cli/main.js --root examples/api test check --static
node dist/cli/main.js --root examples/api test scaffold Query.price --with-query --dry-run
```

The manifest and portable catalog describe a pricing operation and a Python test. The scaffold previews a disabled Playwright scenario and GraphQL request. The Python 3.9+ adapter generates the catalog from unittest methods, docstrings and source digests without importing the module. To update the checked-in catalog after a change, run the catalog command with `> catalog.json` instead of `--check catalog.json`.

```sh
(cd examples/api && python3 -I -B ../../adapters/python/light_spec_unittest.py catalog test_*.py --check catalog.json)
node dist/cli/main.js --root examples/api test run --runner external -- python3 -I -B ../../adapters/python/light_spec_unittest.py run test_price.py
node dist/cli/main.js --root examples/api test check --require-complete
node dist/cli/main.js --root examples/api specs record-results .light-spec/results --dry-run
```

The CLI compares the identity before and after the run. The adapter records the method and outcome from unittest and includes the observed resolver call. Expect one covered scenario, one covered operation and a proposal to verify `cost`. The test exercises the resolver directly without starting an HTTP server.

## Supplier and client

```sh
node dist/cli/main.js --root examples/provider specs bundle --namespace shop --output .light-spec/shop.json
node dist/cli/main.js --root examples/consumer specs sync --dry-run
node dist/cli/main.js --root examples/consumer specs sync
node dist/cli/main.js --root examples/consumer specs compose cart
```

The consumer already has a pinned copy of the example bundle in `vendor/shop.json`. The provider command independently produces the same data. The provider keeps an internal design note out of the bundle. When re-running the provider example, choose a new output file. The CLI never overwrites an existing export.
