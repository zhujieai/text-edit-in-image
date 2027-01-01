import { Cards, Closing, Faq, HeroTool, Points, Section } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import ImageTextEditor, { type EditorLabels } from "./ImageTextEditor";
import { withLinks } from "./withLinks";
import { SitePage } from "@/components/site/SiteChrome";

type Props = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

const TROUBLE = "Troubleshooting: ";

/** A worked-example card's body: the fix, then its troubleshooting note set apart. */
function ExampleBody({ body }: { body: string }) {
  const at = body.indexOf(TROUBLE);
  if (at === -1) return <p>{body}</p>;
  return (
    <>
      <p>{body.slice(0, at).trim()}</p>
      <p className="ss-note">{body.slice(at + TROUBLE.length)}</p>
    </>
  );
}

/** The parts inside a section, chosen by the section's own id, rendered in the array's order. */
function SectionParts({ section, faq }: { section: PageSection; faq: PageContent["faq"] }) {
  if (section.id === "how-it-works") {
    return (
      <>
        {section.steps?.length ? <Points ordered items={section.steps} /> : null}
        {section.items?.length ? (
          <Cards>
            {section.items.map((item) => (
              <div key={item.title}>
                <h3>{item.title}</h3>
                <p>{withLinks(item.body)}</p>
              </div>
            ))}
          </Cards>
        ) : null}
      </>
    );
  }
  if (section.id === "worked-examples") {
    if (!section.steps?.length) return null;
    return (
      <Cards>
        {section.steps.map((step) => (
          <div key={step.title}>
            <h3>{step.title}</h3>
            <ExampleBody body={step.body} />
          </div>
        ))}
      </Cards>
    );
  }
  if (section.id === "limitations") {
    return section.items?.length ? <Points items={section.items} /> : null;
  }
  if (section.id === "faq" && faq?.length) {
    return <Faq items={faq} />;
  }
  return null;
}

/** The home page: the editor first, then the page's sections in content order, then the closing band. */
export default function HomePage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const labels: EditorLabels = {
    source: t.labelSource,
    selection: t.labelSelection,
    replacement: t.labelReplacement,
    fontsize: t.labelFontsize,
    textcolor: t.labelTextcolor,
  };
  return (
    <SitePage config={config}>
      <HeroTool id="editor" title={content.h1} intro={content.heroText}>
        <ImageTextEditor t={t} labels={labels} />
      </HeroTool>
      {content.sections.map((section) => (
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <SectionParts section={section} faq={content.faq} />
        </Section>
      ))}
      <Closing
        id="start"
        title={t.closingTitle}
        line={t.closingLine}
        action={<a className="ss-cta" href="#editor">{t.closingAction}</a>}
      />
    </SitePage>
  );
}
