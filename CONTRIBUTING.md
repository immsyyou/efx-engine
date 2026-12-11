# Contributing to @immsy/efx-engine

Thanks for your interest in `@immsy/efx-engine`.

**External contributions are not accepted yet.** A contributor agreement
will be published first; until then, please open an issue instead of a
pull request.

## Scope of this repository

This repo implements the EFX engine, with one explicit constraint: **everything must remain deterministic and
air-gappable**. Any change that introduces non-determinism, network
I/O on the decision path, or a cloud dependency will be rejected.


## Quick start

```sh
git clone https://github.com/immsyyou/efx-engine.git
cd efx-engine
npm install
npm test              # unit tests + L1 self-checks
npm run build         # tsc → dist/
npm run bundle:browser-iife    # produces dist-browser/efx-engine.iife.js
```

## How to contribute

### Reporting a bug

Open a GitHub issue with:
- Engine version (`npm view @immsy/efx-engine version`)
- Node.js version (`node --version`)
- A **minimal reproduction** (ideally one `engine.process(...)`
  call that returns an unexpected result)
- Expected vs actual output

### Proposing a feature

1. Open an issue first to discuss whether the feature belongs in
   the reference engine, in a higher layer (a wrapper), or in the
   spec.
2. The bar for adding surface API is high: every new method must be
   normatively justifiable.

### Fixing a bug or improving tests

1. Pick or open an issue.
2. Branch from `main`.
3. Add a unit test that fails on `main` and passes with your fix.
4. Keep the patch minimal. Avoid unrelated refactors.
5. Run the full suite:
   ```sh
   npm test
   ```
6. Submit a PR.

### Code style

- **Strict TypeScript.** No `any` (except in type guards or
  documented escape hatches).
- **No untested code paths.** Every new module ships with a
  `<module>.test.ts`.
- **Pure functions where possible.** Side effects (I/O, clock,
  randomness) are confined to `core/{time,audit,crypto}.ts`.
- **Conventional commits.** `fix:`, `feat:`, `chore:`, `test:`,
  `refactor:`, `docs:`. Subject < 72 chars.

## What will not be accepted

- **Network calls on the decision path.** The EFX-T5 conformance
  test spies on `globalThis.fetch` and asserts zero calls over 50
  ticks. Any PR that breaks this is rejected.
- **Non-determinism.** EFX-T1 verifies that two runs over identical
  inputs + initial state produce byte-identical outputs.
- **Frameworks.** This is a zero-dependency-except-crypto library.
  No React, no Express, no AI framework.
- **CLI flags or feature flags** that change conformance behavior at
  runtime. Keep the engine opinionated; configure it through
  constructor options or compose with wrappers.
- **Heavy refactors** without an issue discussion first.

## Conformance suite

The L1 conformance test suite (`src/conformance/L1-tests.ts`) must
remain at **7 / 7 PASS** at all times on `main`. A change that
causes a regression in a self-check cannot be merged.

## Contributor agreement

When external contributions open, each contributor will sign a
contributor agreement before a pull request can be merged. It will
allow the project owner to license and transfer contributed code
together with the rest of the project.

## Reviews

Reviews are performed by the maintainer, without a guaranteed
response time. The maintainer may propose revisions or close
requests that fall outside the scope of this repo.

## Conduct

See `CODE_OF_CONDUCT.md`. We use the
[Contributor Covenant v2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).

## Contact

For anything that does not fit the issue / PR flow, email
`info@immsy.com`.
