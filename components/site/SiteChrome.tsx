"use client";

import type { ReactElement, ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Brand, Footer, Header } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

type ChromeProps = {
  config: SiteConfig;
  /** Optional current path; the header reads the real one with usePathname. */
  currentPath?: string;
  skipLabel: string;
  menuLabel: string;
};

function samePage(a: string, b: string): boolean {
  const norm = (p: string) => {
    const trimmed = p.split("#")[0].replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
  };
  return norm(a) === norm(b);
}

/** The site header: skip link, brand, the config nav with aria-current.
 * The site launches free first: no sign-in control anywhere. */
export function SiteHeader({ config, currentPath, skipLabel, menuLabel }: ChromeProps) {
  const pathname = usePathname();
  const path = currentPath ?? pathname ?? "";
  const links: ReactElement[] = config.nav.map((link) => (
    <a key={link.href} href={link.href} aria-current={samePage(link.href, path) ? "page" : undefined}>
      {link.label}
    </a>
  ));
  return (
    <>
      <a className="ss-skip" href="#main">
        {skipLabel}
      </a>
      <Header
        brand={<Brand name={config.brandName} logo={config.brandLogo} href="/" />}
        links={links}
        menuLabel={menuLabel}
      />
    </>
  );
}

/** The site footer: the config groups, the owner's note, the copyright line. */
export function SiteFooter({ config, siteCredit }: { config: SiteConfig; siteCredit: string }) {
  return (
    <Footer
      smallprint={
        <>
          <span>© {config.brandName}</span>
          {" · "}
          <span className="ss-footer-note">{config.footerNote}</span>
          {" · "}
          <span>
            <a href="https://shipsite.ai" rel="noopener">
              {siteCredit}
            </a>
          </span>
        </>
      }
    >
      {(config.footerGroups ?? []).map((group) => (
        <nav key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </Footer>
  );
}

/** The whole chrome around one page: the skip link and header, the page's one
 * main landmark, the footer. Every page renders it; the page supplies its
 * content as children so each page keeps its own composition. */
export function SitePage({ config, children }: { config: SiteConfig; children: ReactNode }) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} skipLabel={t.skipToContent} menuLabel={t.menuLabel} />
      <main id="main">{children}</main>
      <SiteFooter config={config} siteCredit={t.siteCredit} />
    </>
  );
}
