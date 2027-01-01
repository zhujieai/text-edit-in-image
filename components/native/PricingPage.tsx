"use client";

import { useState } from "react";
import { Faq, Section } from "@/components/Layout";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { SitePage } from "@/components/site/SiteChrome";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

type Props = { route: Route; content: PageContent; config: SiteConfig };
type PlanItem = { title: string; body: string };

/** Tier ids the backend contract and QA can find; the checkout charges with these. */
const TIERS: Record<string, string> = {
  Free: "free",
  Pro: "pro",
  "Pro yearly": "pro_yearly",
  Studio: "studio",
  "Studio yearly": "studio_yearly",
  "20 Cloud Fixes": "cloud_pack",
};

/** The approved bodies lead with their price token: typeset it as the big figure,
 * so each price is said once. Pro's first-month intro sits next to its regular $7. */
function splitPrice(body: string): { figure: string; rest: string } {
  const match = /^\$[\d.]+/.exec(body);
  if (!match) return { figure: "", rest: body };
  return { figure: match[0], rest: body.slice(match[0].length).replace(/^[\s.]+/, "") };
}

function PlanFigure({ item }: { item: PlanItem }) {
  const { figure, rest } = splitPrice(item.body);
  return (
    <>
      <p className="ss-plan-price">
        <span className="ss-plan-amount">{figure}</span>
        {item.title === "Pro" ? <s className="ss-plan-was">$7</s> : null}
      </p>
      <p className="ss-plan-terms">{rest}</p>
    </>
  );
}

/** Pricing: the billing toggle and three plan columns first, then the comparison
 * table and the billing questions. Sales are paused at launch, so the paid
 * actions ask the owner instead of starting a checkout. */
export default function PricingPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const [yearly, setYearly] = useState(false);

  const plans = content.sections.find((s) => s.id === "plans");
  const comparison = content.sections.find((s) => s.id === "comparison");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const items = plans?.items ?? [];
  const free = items.find((i) => i.title === "Free");
  const pack = items.find((i) => i.title === "20 Cloud Fixes");
  const subs = items.filter((i) =>
    yearly
      ? i.title === "Pro yearly" || i.title === "Studio yearly"
      : i.title === "Pro" || i.title === "Studio",
  );

  return (
    <SitePage config={config}>
      {plans ? (
        <Section id="plans" title={plans.title} lead={plans.body} level={1}>
          <div className="ss-billing" role="radiogroup" aria-label={t.billingLabel}>
            <label>
              <input type="radio" name="billing" checked={!yearly} onChange={() => setYearly(false)} />
              {t.periodMonth}
            </label>
            <label>
              <input type="radio" name="billing" checked={yearly} onChange={() => setYearly(true)} />
              {t.periodYear}
            </label>
          </div>
          <div className="ss-plans">
            {free ? (
              <article className="ss-plan" data-shipsite-plan-option="" data-tier={TIERS[free.title]}>
                <h2>{free.title}</h2>
                <PlanFigure item={free} />
                <a className="ss-cta-ghost" href="/#editor">
                  {t.planStart}
                </a>
              </article>
            ) : null}
            <article className="ss-plan" data-featured data-shipsite-plan-option="" data-tier="pro">
              <h2>{t.planSubTitle}</h2>
              <ul className="ss-plan-rows">
                {subs.map((item) => (
                  <li key={item.title} className="ss-plan-row" data-shipsite-plan-option="" data-tier={TIERS[item.title]}>
                    <h3>{item.title}</h3>
                    <PlanFigure item={item} />
                  </li>
                ))}
              </ul>
              <a className="ss-cta" href="/contact/">
                {t.planAsk}
              </a>
              <p className="ss-note">{t.planSelectNote}</p>
            </article>
            {pack ? (
              <article className="ss-plan" data-shipsite-plan-option="" data-tier={TIERS[pack.title]}>
                <h2>{pack.title}</h2>
                <PlanFigure item={pack} />
                <a className="ss-cta" href="/contact/">
                  {t.planAsk}
                </a>
                <p className="ss-note">{t.planSelectNote}</p>
              </article>
            ) : null}
          </div>
        </Section>
      ) : null}

      {comparison?.table ? (
        <Section id="comparison" title={comparison.title} lead={comparison.body}>
          <div className="ss-scroll">
            <table>
              <caption>{comparison.table.caption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.tableFeature}</th>
                  {comparison.table.columns.map((col) => (
                    <th key={col} scope="col">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparison.table.rows.map((row, index) => (
                  <tr key={row.recordKey ?? `row-${index}`}>
                    <th scope="row">{row.cells[0]}</th>
                    {comparison.table!.columns.map((col, cellIndex) => (
                      <td key={col}>{row.cells[cellIndex + 1] ?? "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {comparison.table.lastCheckedAt ? (
            <p className="ss-note">{formatMessage(t.tableChecked, { date: comparison.table.lastCheckedAt })}</p>
          ) : null}
        </Section>
      ) : null}

      {faqSection ? (
        <Section id="faq" title={faqSection.title} lead={faqSection.body}>
          <Faq items={content.faq ?? []} />
        </Section>
      ) : null}
    </SitePage>
  );
}
