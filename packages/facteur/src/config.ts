import type { Layer as LayerType } from "effect";
import type { Mailer, MailerError } from "./Mailer";
import { Config, Effect, Layer, Schema } from "effect";
import * as Failover from "./failover";
import { importPeer as loadDriver } from "./internal/peer";

const Provider = Schema.Literals([
  "RESEND",
  "NODEMAILER",
  "SES",
  "POSTMARK",
  "BENTO",
  "NIGHTMAIL",
  "CONSOLE",
]);
type Provider = typeof Provider.Type;

const decodeProviders = Schema.decodeUnknownEffect(
  Schema.Array(Provider).check(Schema.isMinLength(1), Schema.isUnique()),
);

/** `FACTEUR_PROVIDER`: one provider, or a comma-separated failover chain. */
const providers = Config.Array(Schema.Trim, "FACTEUR_PROVIDER").pipe(
  Config.mapEffect((names) =>
    decodeProviders(names).pipe(Effect.mapError((error) => new Config.ConfigError(error))),
  ),
);

const driverLayer = (provider: Provider) => {
  switch (provider) {
    case "RESEND":
      return loadDriver("resend", () => import("./drivers/resend"));
    case "NODEMAILER":
      return loadDriver("nodemailer", () => import("./drivers/nodemailer"));
    case "SES":
      return loadDriver("ses", () => import("./drivers/ses"));
    case "POSTMARK":
      return loadDriver("postmark", () => import("./drivers/postmark"));
    case "BENTO":
      return loadDriver("bento", () => import("./drivers/bento"));
    case "NIGHTMAIL":
      return loadDriver("nightmail", () => import("./drivers/nightmail"));
    case "CONSOLE":
      return loadDriver("console", () => import("./drivers/console"));
  }
};

/**
 * Builds the Mailer from the environment.
 *
 * - `FACTEUR_PROVIDER=RESEND` + `FACTEUR_RESEND_KEY` → Resend driver
 * - `FACTEUR_PROVIDER=NODEMAILER` + `FACTEUR_NODEMAILER_HOST` → nodemailer SMTP driver
 * - `FACTEUR_PROVIDER=SES` + `FACTEUR_SES_REGION` → Amazon SES (v2 API) driver
 * - `FACTEUR_PROVIDER=POSTMARK` + `FACTEUR_POSTMARK_TOKEN` → Postmark driver
 * - `FACTEUR_PROVIDER=BENTO` + `FACTEUR_BENTO_SITE_UUID`, `FACTEUR_BENTO_PUBLISHABLE_KEY`
 *   and `FACTEUR_BENTO_SECRET_KEY` → Bento driver
 * - `FACTEUR_PROVIDER=NIGHTMAIL` + `FACTEUR_NIGHTMAIL_KEY` (and optionally
 *   `FACTEUR_NIGHTMAIL_BASE_URL` when self-hosting) → Nightmail driver
 * - `FACTEUR_PROVIDER=CONSOLE` → prints emails to the console instead of sending them
 *
 * A comma-separated list, e.g. `FACTEUR_PROVIDER=RESEND,NODEMAILER,POSTMARK`,
 * sets up failover: each email is sent with the first provider that works (see
 * `Failover.layer`). Every listed provider needs its variables set.
 *
 * Drivers are imported on demand, so only the selected ones' peer dependencies
 * (`resend`, `nodemailer`, `@aws-sdk/client-sesv2`, `postmark`,
 * `@bentonow/bento-node-sdk` or `@nightmail/sdk`) need to be installed. The console driver needs none.
 */
export const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const [first, ...rest] = yield* providers;
    const layers: Array<LayerType.Layer<Mailer, Config.ConfigError | MailerError>> = [];
    for (const provider of [first!, ...rest]) {
      layers.push((yield* driverLayer(provider)).layerConfig);
    }
    const [primary, ...fallbacks] = layers;
    return fallbacks.length === 0 ? primary! : Failover.layer([primary!, ...fallbacks]);
  }),
);
