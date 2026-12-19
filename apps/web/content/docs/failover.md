---
title: Failover
description: "Fall back to another provider when one fails: list several in FACTEUR_PROVIDER, such as Resend then SMTP then Postmark, or pass driver layers to Failover.layer."
section: Guides
order: 6
---

List several providers in `FACTEUR_PROVIDER`, separated by commas, and set each one's variables. Each email is sent with the first provider; if it fails, the next one is tried, and so on.

```bash
FACTEUR_PROVIDER=RESEND,NODEMAILER,POSTMARK
FACTEUR_RESEND_KEY=re_...
FACTEUR_NODEMAILER_HOST=smtp.example.com
FACTEUR_POSTMARK_TOKEN=...
```

In code, pass the driver layers to `Failover.layer` in the order to try them:

```ts
import { Redacted } from "effect";
import { createMailer } from "@matfire/facteur";
import * as Failover from "@matfire/facteur/failover";
import * as Nodemailer from "@matfire/facteur/drivers/nodemailer";
import * as Postmark from "@matfire/facteur/drivers/postmark";
import * as Resend from "@matfire/facteur/drivers/resend";

const mailer = createMailer(
  Failover.layer([
    Resend.layer({ apiKey: Redacted.make(process.env.MY_RESEND_KEY!) }),
    Nodemailer.layer("smtps://user:pass@host"),
    Postmark.layer({ serverToken: Redacted.make(process.env.MY_POSTMARK_TOKEN!) }),
  ]),
);

const { id, provider } = await mailer.sendEmail(email); // provider: the one that sent it
```

How it behaves:

- **Every provider is built before the first email is sent.** A missing variable or SDK for any provider in the list fails when the mailer is built (on the first `sendEmail` with `createMailer`, or when you provide the layer with Effect), not only once a fallback is needed. Install the SDK of every provider you list.
- **Invalid emails are not retried.** An email that fails validation (`kind: "InvalidEmail"`) would fail with every provider, so it fails right away. Every other error moves on to the next provider, including `Rejected`: an unverified domain on one provider may be fine on another.
- **When every provider fails**, the `MailerError` has `provider: "failover"`, a message listing each attempt, and the individual errors in `cause`. Its `kind` is `Unavailable` if any attempt was, since retrying later may work, and otherwise the last attempt's kind.
- **Each failed attempt is logged** as a warning through Effect's logger, with the provider and `kind`. The message is left out of the log, since provider replies can include recipient addresses; it is in the returned error if every provider fails.

Things to know:

- **An email can arrive twice.** A provider that times out may still have sent the email, and the next provider then sends it again.
- **Your `from` address must be verified with every provider** in the list, or the fallbacks will reject it.
- **Each provider is tried once.** To retry before moving on, wrap a driver's `send` with Effect's `retry`, or retry the whole chain.
- Each provider can appear only once in `FACTEUR_PROVIDER`. A single provider works as before, with no failover.
