# Contributing to HUMANOIT Character Studio

This repository is an independent continuation of [Humanoit](https://github.com/azakhary/humanoit). Open fork-specific pull requests against the current default branch of [PopeyeP1ay/Humanoit-Character-Studio](https://github.com/PopeyeP1ay/Humanoit-Character-Studio). Follow upstream’s own instructions for upstream submissions.

## Before submitting

1. Read [AGENTS.md](AGENTS.md), [LICENSE](LICENSE), [LICENSES.md](LICENSES.md) and the [third-party index](THIRD_PARTY_NOTICES.md). Describe one change and how it can be verified.
2. Submit only work you are authorized to contribute under the applicable terms. Identify every borrowed or adapted component, original author, source URL, immutable revision, license, required notices and modifications. Keep existing credits and permission notices intact. Disclose incompatible or unclear terms before submission.
3. For images, logos, models, recordings, generated content and derivatives, document the source inputs and permission to redistribute each element. Credit alone is insufficient. Keep private consent documents and receipts out of Git.
4. Keep private projects, references, keys, logs, model weights, caches, dependency trees, backups, scene files and local build output outside the patch and release archive. Use synthetic fixtures. Preserve application behavior when optional packages are unavailable.
5. For external packages, use the reviewed Companion setup flow. Verify publisher terms, permitted acquisition method, revision, expected size and SHA-256. Test decline, missing, invalid and installed states. Never bypass approval, signer or checksum checks.

## Verification

Use the locked toolchain and a fresh checkout. Run the checks appropriate to the change.

```sh
npm ci
npm run licenses:check
npm run packages:audit -- --source-only
npm run test:public
npm run build:web
npm run packages:audit
```

Rebuild affected Companion packages and test the exact archive after extraction. Document platform, skipped cases, known failures and any local inputs needed without sharing them. Review staged paths and the final archive inventory separately. A successful audit detects known risks and does not replace a rights review.

Include a short explanation of new permissions, network traffic, data retention, dependencies, asset provenance and compatibility impacts. Follow [SECURITY.md](SECURITY.md) for sensitive findings. Avoid public disclosure of exploit details, personal data or private correspondence.
