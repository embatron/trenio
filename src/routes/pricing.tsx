import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useState, type CSSProperties } from "react";

import { SiteFaq } from "@/components/site-faq";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import {
  CLUB_CARD_BASE,
  CLUB_CARD_PROMO,
  CLUB_COMPARE,
  CLUB_PRICING_FAQ,
  CLUB_PROMO_TERMS,
  clubPromoQuote,
  formatClubAmount,
  formatClubByn,
  type ClubPromoMonths,
} from "@/lib/clubs/pricing";
import { infoPageCopy, infoPageHead } from "@/lib/seo/pages";

const page = infoPageCopy("pricing");
const CHECK = "M5 12l5 5L20 7";

export const Route = createFileRoute("/pricing")({
  head: () => infoPageHead("pricing"),
  component: ClubPricingPage,
});

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={CHECK} />
    </svg>
  );
}

function Cell({ value }: { value: "yes" | "no" | string }) {
  if (value === "yes") {
    return (
      <span className="pricing-mark">
        <Check />
        <span className="pricing-sr">Есть</span>
      </span>
    );
  }
  if (value === "no") {
    return (
      <span className="pricing-mark pricing-mark--no">
        —<span className="pricing-sr">Нет</span>
      </span>
    );
  }
  return <span className="pricing-gain">{value}</span>;
}

function termShort(months: ClubPromoMonths) {
  if (months === 12) return "Год";
  if (months === 6) return "6 мес";
  if (months === 3) return "3 мес";
  return "1 мес";
}

function ClubPricingPage() {
  const [months, setMonths] = useState<ClubPromoMonths>(12);
  const quote = clubPromoQuote(months);
  const termIndex = Math.max(
    0,
    CLUB_PROMO_TERMS.findIndex((term) => term.months === months),
  );

  return (
    <>
      <SiteHeader />
      <main className="pricing">
        <div className="layout-container">
          <nav className="pricing-crumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span aria-hidden="true">/</span>
            <span className="is-current" aria-current="page">
              {page.crumb}
            </span>
          </nav>

          <header className="pricing-hero">
            <h1>{page.crumb}</h1>
            <p>
              Базовая страница клуба бесплатно. Продвижение — 49 BYN в месяц, за год — 39,20 BYN в месяц: витрина,
              тренеры на общей карте и цифры, откуда пришла заявка.
            </p>
          </header>

          <div
            className="pricing-switch"
            style={{ "--i": termIndex } as CSSProperties}
            role="group"
            aria-label="Срок тарифа «Продвижение»"
          >
            <span className="pricing-switch__thumb" aria-hidden="true" />
            {CLUB_PROMO_TERMS.map((term) => (
              <button
                key={term.months}
                type="button"
                className={months === term.months ? "is-on" : undefined}
                aria-pressed={months === term.months}
                onClick={() => setMonths(term.months)}
              >
                {termShort(term.months)}
                {term.discountPercent > 0 ? <sup>−{term.discountPercent}%</sup> : null}
              </button>
            ))}
          </div>
          <section className="pricing-plans" aria-label="Тарифы">
            <article className="pricing-plan">
              <h2>Базовый</h2>
              <p className="pricing-price">
                <strong>0 BYN</strong>
                <span>навсегда</span>
              </p>
              <p className="pricing-plan__note">Страница, которая уже есть в каталоге.</p>
              <ul>
                {CLUB_CARD_BASE.map((point) => (
                  <li key={point}>
                    <Check />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="pricing-plan pricing-plan--promo">
              <p className="pricing-plan__recommend">Рекомендуем</p>
              <h2>Продвижение</h2>
              <p className="pricing-price">
                <strong key={quote.perMonth}>{formatClubByn(quote.perMonth)}</strong>
                <span>в месяц</span>
              </p>
              <p className="pricing-plan__note" key={quote.total}>
                Вся сумма:{" "}
                {quote.list !== quote.total ? (
                  <>
                    <s>{formatClubAmount(quote.list)}</s>{" "}
                  </>
                ) : null}
                {formatClubByn(quote.total)}
              </p>
              <ul>
                {CLUB_CARD_PROMO.map((point) => (
                  <li key={point}>
                    <Check />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <Link className="pricing-cta" to="/join/club">
                Подключить
              </Link>
            </article>
          </section>

          <section className="pricing-compare" aria-labelledby="pricing-compare-title">
            <h2 id="pricing-compare-title">Чем тарифы отличаются</h2>
            <div className="pricing-table-wrap">
              <table className="pricing-table">
                <thead>
                  <tr>
                    <th scope="col">Возможность</th>
                    <th scope="col">Базовый</th>
                    <th scope="col">Продвижение</th>
                  </tr>
                </thead>
                <tbody>
                  {CLUB_COMPARE.map((group) => (
                    <Fragment key={group.title}>
                      <tr className="pricing-table__group">
                        <th scope="colgroup" colSpan={3}>
                          {group.title}
                        </th>
                      </tr>
                      {group.rows.map((row) => (
                        <tr key={row.name}>
                          <th scope="row">{row.name}</th>
                          <td data-plan="Базовый">
                            <Cell value={row.base} />
                          </td>
                          <td data-plan="Продвижение">
                            <Cell value={row.promo} />
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="pricing-faq" aria-labelledby="pricing-faq-title">
            <h2 id="pricing-faq-title">Вопросы</h2>
            <SiteFaq narrow items={CLUB_PRICING_FAQ.map((item) => ({ q: item.q, a: item.a }))} />
          </section>
        </div>
      </main>
      <SiteFooter />
      <style>{PRICING_CSS}</style>
    </>
  );
}

const PRICING_CSS = `
.pricing { padding: 20px 0 72px; }
.pricing-crumbs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 28px; color: var(--muted); font-size: 14px; font-weight: var(--fw-body); }
.pricing-crumbs a { color: var(--muted); text-decoration: none; }
.pricing-crumbs a:hover { color: var(--primary); }
.pricing-hero { max-width: 640px; margin: 0 auto 28px; text-align: center; }
.pricing-hero h1 { margin: 0 0 12px; color: var(--dark); font-size: 36px; line-height: 1.12; font-weight: var(--fw-title); }
.pricing-hero p { margin: 0; color: var(--muted); font-size: 17px; line-height: 1.5; }
.pricing-switch { --i: 3; position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; width: min(100%, 520px); margin: 0 auto; padding: 4px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); }
.pricing-switch__thumb { position: absolute; z-index: 0; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 20px) / 4); border-radius: 999px; background: var(--primary); transform: translateX(calc(var(--i) * (100% + 4px))); transition: transform 0.48s cubic-bezier(0.16, 1, 0.3, 1); pointer-events: none; }
.pricing-switch button { position: relative; z-index: 1; display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-height: 44px; padding: 0 8px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); font: inherit; font-size: 14px; font-weight: var(--fw-ui); white-space: nowrap; cursor: pointer; transition: color 0.28s ease; }
.pricing-switch button sup { position: relative; top: -0.55em; margin-left: 1px; color: var(--primary-dark); font-size: 11px; line-height: 1; font-weight: var(--fw-title); transition: color 0.28s ease; }
.pricing-switch button.is-on { color: #fff; }
.pricing-switch button.is-on sup { color: #fff; }
.pricing-switch button:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
.pricing-plans { display: grid; gap: 16px; align-items: stretch; margin-top: 28px; }
.pricing-plan { position: relative; display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 28px 24px 24px; border: 1px solid var(--line); border-radius: var(--card-radius); background: var(--white); }
.pricing-plan--promo { order: -1; border-color: var(--primary); }
.pricing-plan__recommend { position: absolute; top: 22px; right: 22px; margin: 0; color: var(--primary); font-size: 13px; font-weight: var(--fw-title); }
.pricing-plan h2 { margin: 0; color: var(--dark); font-size: 20px; font-weight: var(--fw-title); }
.pricing-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin: 0; }
.pricing-price strong { color: var(--dark); font-size: 44px; line-height: 1; font-weight: var(--fw-title); letter-spacing: -0.03em; }
.pricing-plan--promo .pricing-price strong,
.pricing-plan--promo .pricing-plan__note { animation: pricing-slide 0.42s cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes pricing-slide { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.pricing-price span, .pricing-plan__note { color: var(--muted); font-size: 14px; line-height: 1.4; }
.pricing-plan__note { min-height: 2.8em; margin: 0; }
.pricing-plan__note s { margin-right: 6px; color: var(--muted); }
.pricing-plan ul { display: grid; gap: 10px; margin: 0; padding: 14px 0 0; border-top: 1px solid var(--line); list-style: none; }
.pricing-plan li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 8px; align-items: start; color: var(--text); font-size: 15px; line-height: 1.35; }
.pricing-plan svg, .pricing-mark svg { width: 18px; height: 18px; fill: none; stroke: var(--primary); stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.pricing-cta { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: auto; padding: 0 16px; border-radius: 999px; background: var(--primary); color: #fff; font-weight: var(--fw-title); text-decoration: none; }
.pricing-cta:hover { background: var(--primary-dark); color: #fff; }
.pricing-compare, .pricing-faq { margin-top: 56px; }
.pricing-compare h2, .pricing-faq h2 { margin: 0 auto 20px; max-width: 640px; color: var(--dark); font-size: 28px; line-height: 1.2; font-weight: var(--fw-title); text-align: center; }
.pricing-table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--card-radius); background: var(--white); }
.pricing-table { width: 100%; border-collapse: collapse; }
.pricing-table th, .pricing-table td { padding: 12px 16px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; font-weight: var(--fw-body); }
.pricing-table thead th { color: var(--muted); font-size: 13px; font-weight: var(--fw-ui); }
.pricing-table thead th:nth-child(n + 2), .pricing-table td { width: 28%; text-align: center; }
.pricing-table tbody th { color: var(--text); font-size: 15px; font-weight: var(--fw-body); }
.pricing-table__group th { padding-top: 18px; color: var(--dark); font-size: 13px; font-weight: var(--fw-title); text-align: left; background: var(--neutral-bg); }
.pricing-mark { display: inline-flex; align-items: center; justify-content: center; min-height: 24px; }
.pricing-mark--no { color: var(--muted); font-size: 16px; }
.pricing-gain { display: block; color: var(--text); font-size: 14px; line-height: 1.35; text-align: center; }
.pricing-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.pricing-faq .faq-grid { margin-inline: auto; }
@media (min-width: 800px) {
  .pricing-hero h1 { font-size: 48px; }
  .pricing-plans { grid-template-columns: 1fr 1fr; max-width: 880px; margin-inline: auto; }
  .pricing-plan--promo { order: 0; }
}
@media (max-width: 640px) {
  .pricing-hero h1 { font-size: 32px; }
  .pricing-plan__note { min-height: 0; }
  .pricing-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
  .pricing-table tr { display: grid; grid-template-columns: 1fr 1fr; }
  .pricing-table__group { grid-template-columns: 1fr; }
  .pricing-table tbody th[scope="row"] { grid-column: 1 / -1; padding-bottom: 0; border-bottom: 0; }
  .pricing-table td { width: auto; text-align: left; }
  .pricing-table td::before { content: attr(data-plan); display: block; margin-bottom: 4px; color: var(--muted); font-size: 12px; font-weight: var(--fw-ui); }
  .pricing-gain { text-align: left; }
}
@media (prefers-reduced-motion: reduce) {
  .pricing-cta, .pricing-switch button, .pricing-switch button sup { transition: none; }
  .pricing-switch__thumb { transition: none; }
  .pricing-plan--promo .pricing-price strong,
  .pricing-plan--promo .pricing-plan__note { animation: none; }
}
`;
