import type { Email } from "../src";
import { ConfigProvider, Effect, Exit, Layer } from "effect";
import { afterEach, describe, expect, test, vi } from "vitest";
import { layerConfig, Mailer } from "../src";

// The nightmail SDK calls the global fetch with a Request, so we intercept it there.
const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => respond());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

const email: Email = {
  from: "Facteur <facteur@example.com>",
  to: ["one@example.com", "two@example.com"],
  subject: "Hello",
  html: "<p>Hi there</p>",
  text: "Hi there",
  cc: "cc@example.com",
  bcc: ["bcc@example.com"],
  replyTo: "reply@example.com",
};

const sendWith = (env: Record<string, string>, message: Email = email) =>
  Effect.gen(function* () {
    const mailer = yield* Mailer;
    return yield* mailer.send(message);
  }).pipe(
    Effect.provide(
      layerConfig.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))),
    ),
    Effect.runPromiseExit,
  );

const nightmailEnv = { FACTEUR_PROVIDER: "NIGHTMAIL", FACTEUR_NIGHTMAIL_KEY: "nm_test" };

const queued = () =>
  Response.json({ id: "nm_msg_123", status: "queued", simulated: false }, { status: 202 });

describe("layerConfig with FACTEUR_PROVIDER=NIGHTMAIL", () => {
  test("sends through the nightmail SDK and returns the queued id", async () => {
    const fetch = stubFetch(queued);

    const exit = await sendWith(nightmailEnv);

    expect(exit).toStrictEqual(Exit.succeed({ id: "nm_msg_123", provider: "nightmail" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    const request = fetch.mock.calls[0]![0];
    expect(request.url).toBe("https://nightmail.dev/v1/emails/send");
    expect(request.method).toBe("POST");
    expect(request.headers.get("authorization")).toBe("Bearer nm_test");
    expect(request.headers.get("cookie")).toBeNull();
    expect(await request.json()).toStrictEqual({
      from: email.from,
      to: ["one@example.com", "two@example.com"],
      cc: ["cc@example.com"],
      bcc: ["bcc@example.com"],
      replyTo: ["reply@example.com"],
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  });

  test("sends to FACTEUR_NIGHTMAIL_BASE_URL when set", async () => {
    const fetch = stubFetch(queued);

    const exit = await sendWith({
      ...nightmailEnv,
      FACTEUR_NIGHTMAIL_BASE_URL: "https://mail.example.com",
    });

    expect(exit).toStrictEqual(Exit.succeed({ id: "nm_msg_123", provider: "nightmail" }));
    expect(fetch.mock.calls[0]![0].url).toBe("https://mail.example.com/v1/emails/send");
  });

  test("leaves out an empty body, which Nightmail rejects", async () => {
    const fetch = stubFetch(queued);

    const exit = await sendWith(nightmailEnv, { ...email, text: "" });

    expect(exit).toStrictEqual(Exit.succeed({ id: "nm_msg_123", provider: "nightmail" }));
    const body = await fetch.mock.calls[0]![0].json();
    expect(body.html).toBe(email.html);
    expect(body).not.toHaveProperty("text");
  });

  test("fails when a 2xx response is not a Nightmail receipt", async () => {
    stubFetch(
      () =>
        new Response("<html>Not Nightmail</html>", { headers: { "content-type": "text/html" } }),
    );

    const exit = await sendWith(nightmailEnv);

    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error).toMatchObject({
      error: {
        _tag: "MailerError",
        provider: "nightmail",
        message: "Nightmail did not return an email id",
      },
    });
  });

  test("surfaces Nightmail API errors as MailerError", async () => {
    const body = {
      error: {
        code: "DOMAIN_NOT_VERIFIED",
        message: "The sender domain is not verified.",
        requestId: "req_123",
        retryable: false,
      },
    };
    stubFetch(() => Response.json(body, { status: 422 }));

    const exit = await sendWith(nightmailEnv);

    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error).toMatchObject({
      error: {
        _tag: "MailerError",
        provider: "nightmail",
        kind: "Rejected",
        message: "DOMAIN_NOT_VERIFIED: The sender domain is not verified.",
        cause: body,
      },
    });
  });

  test("surfaces network failures as MailerError", async () => {
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));

    const exit = await sendWith(nightmailEnv);

    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error).toMatchObject({
      error: {
        _tag: "MailerError",
        provider: "nightmail",
        kind: "Unavailable",
        message: "Request to Nightmail failed",
      },
    });
  });

  test("rejects emails without html or text before calling Nightmail", async () => {
    const fetch = stubFetch(queued);

    const exit = await sendWith(nightmailEnv, {
      from: email.from,
      to: email.to,
      subject: email.subject,
    } as unknown as Email);

    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error).toMatchObject({ error: { _tag: "MailerError", provider: "nightmail" } });
    expect(fetch).not.toHaveBeenCalled();
  });

  test("fails on config when FACTEUR_NIGHTMAIL_KEY is missing", async () => {
    const fetch = stubFetch(queued);

    const exit = await sendWith({ FACTEUR_PROVIDER: "NIGHTMAIL" });

    expect(Exit.isFailure(exit)).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
