---
title: With Effect
description: "Use Facteur from Effect: depend on the Mailer service, provide layerConfig at your entry point, and handle MailerError by its tag."
section: Guides
order: 4
---

Depend on the `Mailer` service and provide `layerConfig` at your entry point.

```ts
import { Effect } from "effect";
import { layerConfig, Mailer } from "@matfire/facteur";

const sendWelcome = Effect.fn("sendWelcome")(function* (to: string) {
  const mailer = yield* Mailer;
  return yield* mailer.send({
    from: "Acme <hello@acme.com>",
    to,
    subject: "Welcome!",
    html: "<p>Thanks for signing up.</p>",
  });
});

sendWelcome("someone@example.com").pipe(Effect.provide(layerConfig), Effect.runPromise);
```

`send` fails with a `MailerError`, which carries `provider`, `kind`, `message` and the original `cause`. `kind` says why it failed:

| `kind`              | Meaning                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidEmail`      | The email doesn't match the `Email` schema (e.g. no `html` or `text`). No provider would accept it.                               |
| `Unsupported`       | This provider can't send this email as asked, e.g. Bento with several recipients.                                                 |
| `Rejected`          | The provider refused it: a bad API key, an unverified sender, an invalid recipient. Retrying won't help until something is fixed. |
| `Unavailable`       | The provider couldn't be reached, timed out, rate limited the request or had a server error. Retrying later may work.             |
| `MissingDependency` | The driver's SDK isn't installed. Raised when the mailer is built, not when sending.                                              |

Handle it by its tag:

```ts
mailer
  .send(email)
  .pipe(Effect.catchTag("MailerError", (e) => Effect.logError(`[${e.provider}] ${e.message}`)));
```
