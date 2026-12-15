import { createFileRoute, Link } from "@tanstack/react-router";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { seoHead } from "@/lib/seo/head";
import { siteTitle } from "@/lib/seo/site";

export const Route = createFileRoute("/about/thanks")({
  head: () =>
    seoHead({
      title: siteTitle("Спасибо"),
      description: "Вопрос отправлен. Ответим на почту, которую вы указали.",
      path: "/about/thanks",
      index: false,
    }),
  component: ThanksPage,
});

function ThanksPage() {
  return (
    <div className="thanks-page">
      <style>{CSS}</style>
      <SiteHeader />
      <main>
        <section className="layout-container thanks-page__body" aria-labelledby="thanks-title">
          <h1 id="thanks-title">Спасибо</h1>
          <p>Вопрос отправлен. Ответим на почту, которую вы указали.</p>
          <p>
            <Link to="/about">Вернуться к рассказу</Link>
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

const CSS = `
.thanks-page { min-height: 100vh; display: flex; flex-direction: column; background: var(--white); color: var(--text); }
.thanks-page main { flex: 1; }
.thanks-page__body { padding-block: clamp(72px, 12vw, 140px); }
.thanks-page h1 {
  margin: 0 0 14px;
  font-size: var(--fs-section);
  letter-spacing: var(--tracking-heading);
  font-weight: var(--fw-heading);
  color: var(--dark);
}
.thanks-page p { margin: 0 0 16px; max-width: 36rem; font-size: 17px; line-height: 1.6; }
.thanks-page a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--primary);
  font-weight: var(--fw-title);
  text-decoration: none;
}
.thanks-page a:hover { color: var(--primary-dark); }
.thanks-page a:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
`;
