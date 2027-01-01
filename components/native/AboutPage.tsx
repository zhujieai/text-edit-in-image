import { Closing, Faq, Section } from "@/components/Layout";
import { withLinks } from "./withLinks";
import { SitePage } from "@/components/site/SiteChrome";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

type Props = { route: Route; content: PageContent; config: SiteConfig };

type Step = { title: string; body?: string };
type FaqItem = { question: string; answer: string };

/** About: who the tool is for, how the in-browser edit works, privacy, and
 * where to get help — ending in the tool itself. Facts come from the site's
 * own tool, privacy and pricing pages; nothing here invents a number. */
export default function AboutPage({ content, config }: Props) {
  const what = content.sections.find((s) => s.id === "what");
  const how = content.sections.find((s) => s.id === "how");
  const privacy = content.sections.find((s) => s.id === "privacy");
  const contact = content.sections.find((s) => s.id === "contact");
  const faq = (content.faq ?? []) as FaqItem[];
  const action = content.ctas[0];

  return (
    <SitePage config={config}>
      <Section level={1} title={content.h1} lead={content.heroText} />

      {what ? (
        <Section id="what" title={what.title}>
          <p>{withLinks(what.body)}</p>
          {what.items?.length ? (
            <ul className="ss-topics">
              {what.items.map((item) => (
                <li key={item.title}>
                  <h3>{item.title}</h3>
                  <p>{withLinks(item.body ?? "")}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      ) : null}

      {how ? (
        <Section id="how" title={how.title}>
          <p>{withLinks(how.body)}</p>
          {how.steps?.length ? (
            <ol className="ss-steps-list">
              {how.steps.map((step: Step) => (
                <li key={step.title}>
                  <h3>{step.title}</h3>
                  <p>{withLinks(step.body ?? "")}</p>
                </li>
              ))}
            </ol>
          ) : null}
        </Section>
      ) : null}

      {privacy ? (
        <Section id="privacy" title={privacy.title}>
          <p>{withLinks(privacy.body)}</p>
        </Section>
      ) : null}

      {faq.length ? (
        <Section id="faq" title="Questions people ask">
          <Faq items={faq.map((item) => ({ question: item.question, answer: item.answer }))} />
        </Section>
      ) : null}

      {contact ? (
        <Section id="contact" title={contact.title}>
          <p>{withLinks(contact.body)}</p>
        </Section>
      ) : null}

      {action ? (
        <Closing id="closing" title={action.label} line="The free browser edit runs on your device — open your image and fix it now." action={<a className="ss-primary" href={action.href}>{action.label}</a>} />
      ) : null}
    </SitePage>
  );
}
