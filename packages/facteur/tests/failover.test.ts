import type { Email, MailerErrorKind } from "../src";
import { ConfigProvider, Effect, Exit, Layer } from "effect";
import { afterEach, describe, expect, test, vi } from "vitest";
import { layerConfig, Mailer, MailerError } from "../src";
import * as Failover from "../src/failover";

const email: Email = {
  from: "facteur@example.com",
  to: "someone@example.com",
  subject: "Hello",
  text: "Hi there",
};

/** A fake provider that succeeds, or fails with the given kind, and counts its calls. */
const fake = (provider: string, kind?: MailerErrorKind) => {
  const calls = { count: 0 };
  const layer = Layer.succeed(
    Mailer,
    Mailer.of({
      send: () =>
        Effect.suspend(() => {
          calls.count++;
          return kind === undefined
            ? Effect.succeed({ id: `${provider}_1`, provider })
            : Effect.fail(new MailerError({ provider, kind, message: `${provider} is down` }));
        }),
    }),
  );
  return { calls, layer };
};

const sendWith = <E>(layer: Layer.Layer<Mailer, E>, message: Email = email) =>
  Effect.gen(function* () {
    const mailer = yield* Mailer;
    return yield* mailer.send(message);
  }).pipe(Effect.provide(layer), Effect.runPromiseExit);

const failure = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;

describe("Failover.layer", () => {
  test("sends with the first provider when it works", async () => {
    const first = fake("first");
    const second = fake("second");

    const exit = await sendWith(Failover.layer([first.layer, second.layer]));

    expect(exit).toStrictEqual(Exit.succeed({ id: "first_1", provider: "first" }));
    expect(second.calls.count).toBe(0);
  });

  test("falls back past rejected and unsupported providers", async () => {
    const first = fake("first", "Rejected");
    const second = fake("second", "Unsupported");
    const third = fake("third");

    const exit = await sendWith(Failover.layer([first.layer, second.layer, third.layer]));

    expect(exit).toStrictEqual(Exit.succeed({ id: "third_1", provider: "third" }));
    expect([first.calls.count, second.calls.count, third.calls.count]).toStrictEqual([1, 1, 1]);
  });

  test("stops on an invalid email, which every provider would refuse", async () => {
    const first = fake("first", "InvalidEmail");
    const second = fake("second");

    const exit = await sendWith(Failover.layer([first.layer, second.layer]));

    expect(failure(exit)).toMatchObject({
      error: { _tag: "MailerError", provider: "first", kind: "InvalidEmail" },
    });
    expect(second.calls.count).toBe(0);
  });

  test("lists every attempt when all providers fail", async () => {
    const exit = await sendWith(
      Failover.layer([fake("first", "Unavailable").layer, fake("second", "Rejected").layer]),
    );

    const error = failure(exit);
    expect(error).toMatchObject({
      error: {
        _tag: "MailerError",
        provider: "failover",
        kind: "Unavailable",
        message:
          "Every provider failed: first (Unavailable): first is down; second (Rejected): second is down",
      },
    });
    expect((error as any).error.cause.map((cause: MailerError) => cause.provider)).toStrictEqual([
      "first",
      "second",
    ]);
  });

  test("reports the last attempt's kind when none was Unavailable", async () => {
    const exit = await sendWith(
      Failover.layer([fake("first", "Unsupported").layer, fake("second", "Rejected").layer]),
    );

    expect(failure(exit)).toMatchObject({
      error: { provider: "failover", kind: "Rejected" },
    });
  });

  test("builds every provider up front, so a broken fallback fails before any send", async () => {
    const first = fake("first");
    const broken = Layer.effect(
      Mailer,
      Effect.fail(
        new MailerError({ provider: "broken", kind: "MissingDependency", message: "missing" }),
      ),
    );

    const exit = await sendWith(Failover.layer([first.layer, broken]));

    expect(failure(exit)).toMatchObject({ error: { provider: "broken" } });
    expect(first.calls.count).toBe(0);
  });

  test("releases every provider when its scope closes", async () => {
    const released: Array<string> = [];
    const tracked = (provider: string) =>
      Layer.effect(
        Mailer,
        Effect.acquireRelease(
          Effect.succeed(Mailer.of({ send: () => Effect.succeed({ id: "1", provider }) })),
          () => Effect.sync(() => released.push(provider)),
        ),
      );

    await sendWith(Failover.layer([tracked("first"), tracked("second")]));

    expect(released.toSorted()).toStrictEqual(["first", "second"]);
  });
});

// The resend and postmark SDKs both call the global fetch.
const stubFetch = (respond: (url: string) => Response) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) =>
    respond(String(url)),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

const fromEnv = (env: Record<string, string>) =>
  layerConfig.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))));

const chainEnv = {
  FACTEUR_PROVIDER: "RESEND, POSTMARK",
  FACTEUR_RESEND_KEY: "re_test",
  FACTEUR_POSTMARK_TOKEN: "pm_test",
};

describe("layerConfig with a comma-separated FACTEUR_PROVIDER", () => {
  test.each([
    [
      "a Resend 500",
      () =>
        Response.json(
          { statusCode: 500, name: "internal_server_error", message: "Resend is down" },
          { status: 500 },
        ),
    ],
    // A gateway in front of Resend answers with its own body, without Resend's fields.
    ["a gateway 502", () => Response.json({ error: "Bad Gateway" }, { status: 502 })],
  ])("falls back to the next listed provider after %s", async (_, resendResponse) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = stubFetch((url) =>
      url.includes("resend")
        ? resendResponse()
        : Response.json({ MessageID: "pm_msg_123", ErrorCode: 0, Message: "OK" }),
    );

    const exit = await sendWith(fromEnv(chainEnv));

    expect(exit).toStrictEqual(Exit.succeed({ id: "pm_msg_123", provider: "postmark" }));
    expect(fetch.mock.calls.map(([url]) => new URL(url).host)).toStrictEqual([
      "api.resend.com",
      "api.postmarkapp.com",
    ]);
  });

  test("fails to build when a fallback's variables are missing", async () => {
    const fetch = stubFetch(() => Response.json({ id: "email_123" }));

    const exit = await sendWith(
      fromEnv({ FACTEUR_PROVIDER: "RESEND,POSTMARK", FACTEUR_RESEND_KEY: "re_test" }),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    expect(String(Exit.isFailure(exit) && exit.cause)).toMatch(/FACTEUR_POSTMARK_TOKEN/);
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each([
    ["a duplicate provider", "RESEND,RESEND"],
    ["an unknown provider", "RESEND,NOPE"],
    ["an empty entry", "RESEND,,POSTMARK"],
  ])("rejects %s", async (_, providers) => {
    const fetch = stubFetch(() => Response.json({ id: "email_123" }));

    const exit = await sendWith(fromEnv({ ...chainEnv, FACTEUR_PROVIDER: providers }));

    expect(Exit.isFailure(exit)).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
