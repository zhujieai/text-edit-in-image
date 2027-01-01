"use client";

import { useState, type FormEvent } from "react";
import { Field, Section } from "@/components/Layout";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { withLinks } from "./withLinks";
import { SitePage } from "@/components/site/SiteChrome";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

type Props = { route: Route; content: PageContent; config: SiteConfig };

type SendState = "idle" | "sending" | "sent" | "error";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Contact: the page's h1 and lead, then the working form where the eye
 * lands, with what to write about listed beside it, and the plain statement
 * of what the site cannot help with below. The status line stays attached to
 * the send button. */
export default function ContactPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const what = content.sections.find((s) => s.id === "what-to-write");
  const cannot = content.sections.find((s) => s.id === "cannot-help");

  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<SendState>("idle");
  const [problem, setProblem] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    if (!EMAIL_RE.test(email.trim())) {
      setState("error");
      setProblem(t.formErrEmail);
      return;
    }
    if (!message.trim()) {
      setState("error");
      setProblem(t.formErrMessage);
      return;
    }
    setState("sending");
    setProblem("");
    try {
      const answer = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), message: message.trim(), path: window.location.pathname }),
      });
      if (!answer.ok) throw new Error(String(answer.status));
      setState("sent");
    } catch {
      setState("error");
      setProblem(t.formErrFailed);
    }
  }

  const statusLine =
    state === "sending"
      ? t.formSending
      : state === "sent"
        ? formatMessage(t.formSent, { email: email.trim() })
        : state === "error"
          ? problem
          : t.formStatusIdle;

  return (
    <SitePage config={config}>
      <Section level={1} title={content.h1} lead={content.heroText} />

      {what ? (
        <Section
          id="what-to-write"
          title={what.title}
          aside={
            <ul className="ss-topics">
              {what.items?.map((item) => (
                <li key={item.title}>
                  <h3>{item.title}</h3>
                  <p>{withLinks(item.body ?? "")}</p>
                </li>
              ))}
            </ul>
          }
        >
          <form className="ss-contact" data-shipsite-contact onSubmit={send} noValidate>
            <Field label={t.formEmail} htmlFor="contact-email">
              <input
                id="contact-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={t.formEmailPlaceholder}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field label={t.formMessage} htmlFor="contact-message">
              <textarea
                id="contact-message"
                name="message"
                rows={6}
                placeholder={t.formMessagePlaceholder}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </Field>
            <button className="ss-primary" type="submit" disabled={state === "sending"}>
              {state === "sending" ? t.formSending : t.formSend}
            </button>
            <p
              className="ss-form-status"
              data-shipsite-status
              role="status"
              data-err={state === "error" ? "" : undefined}
            >
              {statusLine}
            </p>
          </form>
        </Section>
      ) : null}

      {cannot ? (
        <Section id="cannot-help" title={cannot.title}>
          <p>{withLinks(cannot.body)}</p>
        </Section>
      ) : null}
    </SitePage>
  );
}
