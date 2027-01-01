import { Section } from "@/components/Layout";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { withLinks } from "./withLinks";
import { SitePage } from "@/components/site/SiteChrome";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

type Props = { route: Route; content: PageContent; config: SiteConfig };

type PolicyItem = { title: string; body?: string };

/** One policy section's item list (a section's "what the site handles" rows). */
function PolicyItems({ items }: { items?: PolicyItem[] }) {
  if (!items?.length) return null;
  return (
    <ul className="ss-policy-list">
      {items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <p>{withLinks(item.body ?? "")}</p>
        </li>
      ))}
    </ul>
  );
}

/** A policy page reads in one column: the h1 and its one-line statement, the
 * date the page declares it was last revised, then its sections in the order
 * the owner keeps them, and its structured data when the page carries any. */
function Reading({ content, config }: { content: PageContent; config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const declared = content.schema?.dateModified;
  const updated = typeof declared === "string" ? declared : null;
  return (
    <SitePage config={config}>
      <Section level={1} title={content.h1} lead={content.heroText}>
        {updated ? <p className="ss-note">{formatMessage(t.legalUpdated, { date: updated })}</p> : null}
      </Section>
      {content.sections.map((section) => (
        <Section key={section.id} id={section.id} title={section.title}>
          {section.body ? <p>{withLinks(section.body)}</p> : null}
          <PolicyItems items={section.items as PolicyItem[] | undefined} />
        </Section>
      ))}
    </SitePage>
  );
}

export function PrivacyPage(props: Props) {
  return <Reading content={props.content} config={props.config} />;
}

export function TermsPage(props: Props) {
  return <Reading content={props.content} config={props.config} />;
}

export function CookiesPage(props: Props) {
  return <Reading content={props.content} config={props.config} />;
}

export function RefundPage(props: Props) {
  return <Reading content={props.content} config={props.config} />;
}
