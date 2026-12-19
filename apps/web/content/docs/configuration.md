---
title: Configuration
description: "Every environment variable Facteur reads for Resend, Amazon SES, Postmark, Bento, Nightmail, SMTP and the console driver, which are required, and how missing configuration is reported."
section: Getting started
order: 2
---

Set `FACTEUR_PROVIDER` and that provider's variables. To fall back to other providers when one fails, list them in order, separated by commas (`FACTEUR_PROVIDER=RESEND,NODEMAILER`), and set each one's variables: see [Failover](/docs/failover).

## Resend

| Variable                  | Required |
| ------------------------- | -------- |
| `FACTEUR_PROVIDER=RESEND` | yes      |
| `FACTEUR_RESEND_KEY`      | yes      |

## Amazon SES

| Variable                        | Required | Notes                                                                                               |
| ------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `FACTEUR_PROVIDER=SES`          | yes      |                                                                                                     |
| `FACTEUR_SES_REGION`            | yes      |                                                                                                     |
| `FACTEUR_SES_ACCESS_KEY_ID`     | no       | Needs `FACTEUR_SES_SECRET_ACCESS_KEY` too                                                           |
| `FACTEUR_SES_SECRET_ACCESS_KEY` | no       | Without both keys, the AWS SDK default credential chain is used (AWS env vars, `~/.aws`, IAM roles) |

## Postmark

| Variable                    | Required | Notes              |
| --------------------------- | -------- | ------------------ |
| `FACTEUR_PROVIDER=POSTMARK` | yes      |                    |
| `FACTEUR_POSTMARK_TOKEN`    | yes      | A server API token |

## Bento

| Variable                        | Required |
| ------------------------------- | -------- |
| `FACTEUR_PROVIDER=BENTO`        | yes      |
| `FACTEUR_BENTO_SITE_UUID`       | yes      |
| `FACTEUR_BENTO_PUBLISHABLE_KEY` | yes      |
| `FACTEUR_BENTO_SECRET_KEY`      | yes      |

Bento's email API is narrower than the others: an email must have exactly one `to` address and an `html` body, and no `cc`, `bcc` or `replyTo`. Other emails fail with a `MailerError` before anything is sent. `text` is not sent, `from` must be an author on your Bento account, and the HTML is rendered as a Liquid template. Emails are sent as transactional, so they reach recipients who unsubscribed from marketing. Bento returns no message id, so `id` is an empty string.

## Nightmail

| Variable                     | Required | Notes                                                                          |
| ---------------------------- | -------- | ------------------------------------------------------------------------------ |
| `FACTEUR_PROVIDER=NIGHTMAIL` | yes      |                                                                                |
| `FACTEUR_NIGHTMAIL_KEY`      | yes      | A Nightmail API key (a Send-only key is enough)                                |
| `FACTEUR_NIGHTMAIL_BASE_URL` | no       | Your installation's URL when self-hosting. Defaults to `https://nightmail.dev` |

Emails are sent as transactional. `id` is the id of the queued email: Nightmail answers once the email is queued, not delivered.

## Console

| Variable                   | Required |
| -------------------------- | -------- |
| `FACTEUR_PROVIDER=CONSOLE` | yes      |

Prints each email to the console instead of sending it, for local development. It needs no SDK or credentials, and each email gets a random UUID as its `id`. It is only used when selected: an unset `FACTEUR_PROVIDER` still fails.

## SMTP (nodemailer)

| Variable                      | Required | Notes                                          |
| ----------------------------- | -------- | ---------------------------------------------- |
| `FACTEUR_PROVIDER=NODEMAILER` | yes      |                                                |
| `FACTEUR_NODEMAILER_HOST`     | yes      |                                                |
| `FACTEUR_NODEMAILER_PORT`     | no       | nodemailer defaults to 587, or 465 when secure |
| `FACTEUR_NODEMAILER_SECURE`   | no       | Defaults to `false`                            |
| `FACTEUR_NODEMAILER_USER`     | no       | Needs `FACTEUR_NODEMAILER_PASS` too            |
| `FACTEUR_NODEMAILER_PASS`     | no       |                                                |

An unknown or duplicated provider or a missing required variable fails when the mailer is built, before any email is sent.
