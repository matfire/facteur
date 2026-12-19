import type { Email } from "./Mailer";
import { Context, Effect, Layer, Result } from "effect";
import { Mailer, MailerError } from "./Mailer";

const PROVIDER = "failover";

type MailerLayer = Layer.Layer<Mailer, any, any>;

/**
 * Sends through the first provider that works. Each email goes to the first
 * provider; when it fails, the next one is tried, and so on.
 *
 * - An `InvalidEmail` error stops the chain: every provider would refuse it.
 * - Every provider is built when this layer is, so a misconfigured provider
 *   fails when the layer is built, not only once a fallback is needed.
 * - When every provider fails, the error lists each attempt (`cause` holds
 *   the individual `MailerError`s). Its `kind` is `Unavailable` if any attempt
 *   was, since retrying later may work, and otherwise the last attempt's kind.
 *
 * A provider that times out may still have sent the email, so failing over
 * can deliver it twice.
 *
 * ```ts
 * Failover.layer([Resend.layer({ apiKey }), Nodemailer.layer(smtp), Postmark.layer({ serverToken })])
 * ```
 */
export const layer = <const Providers extends readonly [MailerLayer, ...Array<MailerLayer>]>(
  providers: Providers,
): Layer.Layer<Mailer, Layer.Error<Providers[number]>, Layer.Services<Providers[number]>> =>
  Layer.effect(
    Mailer,
    Effect.gen(function* () {
      // Fork the enclosing memo map once (as `Layer.build` would per layer), so
      // a dependency shared by several providers, or with the app, is built once.
      const memoMap = Layer.CurrentMemoMap.forkOrCreate(yield* Effect.context());
      const scope = yield* Effect.scope;
      const mailers = yield* Effect.forEach(providers, (provider) =>
        Effect.map(Layer.buildWithMemoMap(provider, memoMap, scope), Context.get(Mailer)),
      );

      const send = Effect.fn("facteur/failover.send")(function* (email: Email) {
        const errors: Array<MailerError> = [];
        for (const mailer of mailers) {
          const result = yield* Effect.result(mailer.send(email));
          if (Result.isSuccess(result)) {
            yield* Effect.annotateCurrentSpan("facteur.provider", result.success.provider);
            return result.success;
          }
          const error = result.failure;
          if (error.kind === "InvalidEmail") return yield* error;
          errors.push(error);
          // The message is left out: provider replies can include recipient addresses.
          yield* Effect.logWarning(
            `facteur: sending with ${error.provider} failed (${error.kind})`,
          );
        }
        return yield* new MailerError({
          provider: PROVIDER,
          kind: errors.some((error) => error.kind === "Unavailable")
            ? "Unavailable"
            : errors.at(-1)!.kind,
          message: `Every provider failed: ${errors
            .map((error) => `${error.provider} (${error.kind}): ${error.message}`)
            .join("; ")}`,
          cause: errors,
        });
      });

      return Mailer.of({ send });
    }),
  );
