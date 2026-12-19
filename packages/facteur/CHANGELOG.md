# Changelog

## [0.2.0](https://github.com/matfire/facteur/compare/facteur-v0.1.4...facteur-v0.2.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* MailerError requires `kind` when constructed and SentEmail requires `provider`, so custom Mailer fakes returning `{ id }` must also return `provider`.

### Features

* fail over to the next email provider when one fails ([f942fe8](https://github.com/matfire/facteur/commit/f942fe83079d78d441ee71df45b3bef46b8f323a))

## [0.1.4](https://github.com/matfire/facteur/compare/facteur-v0.1.3...facteur-v0.1.4) (2026-12-07)


### Features

* add Nightmail driver ([fff46c7](https://github.com/matfire/facteur/commit/fff46c760fe3154938f9bd67fb866cdc00c830d5))

## [0.1.3](https://github.com/matfire/facteur/compare/facteur-v0.1.2...facteur-v0.1.3) (2026-11-23)


### Bug Fixes

* load optional peer SDKs lazily so bundlers don't fail on missing peers ([c30fb79](https://github.com/matfire/facteur/commit/c30fb794206a4ec43ef53f1f438cff750ce7d8ca))
* stop Vite builds failing on optional SDKs you didn't install ([a58c88f](https://github.com/matfire/facteur/commit/a58c88fd5e3fa823b0447372db67c2cc5a96d140))

## [0.1.2](https://github.com/matfire/facteur/compare/facteur-v0.1.1...facteur-v0.1.2) (2026-11-23)


### Features

* add console driver for local development ([90721f4](https://github.com/matfire/facteur/commit/90721f43c35a9d48d6fd58544c05f9f7c22aa732))

## [0.1.1](https://github.com/matfire/facteur/compare/facteur-v0.1.0...facteur-v0.1.1) (2026-11-22)


### Features

* add Postmark and Bento drivers ([face6c0](https://github.com/matfire/facteur/commit/face6c0134287d62d6eee776253b875e65f4263a))

## 0.1.0 (2026-11-22)


### Features

* initial commit ([876a1a0](https://github.com/matfire/facteur/commit/876a1a0d6df43f8bdf987e293853d5b7b964c5d2))
