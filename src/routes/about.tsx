import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { HomeRibbon } from "@/components/blog/story-ribbon";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { infoPageHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/about")({
  head: () => {
    const head = infoPageHead("about");
    return {
      ...head,
      links: [
        ...head.links,
        {
          rel: "preload",
          href: "/about/hero.webm",
          as: "video",
          type: "video/webm",
          media: "(min-width: 768px)",
        },
      ],
    };
  },
  component: AboutPage,
});

const RELATED = [
  { to: "/contacts", label: "Контакты" },
  { to: "/offer", label: "Договор оферты" },
  { to: "/privacy", label: "Политика конфиденциальности" },
] as const;

const SCENES = [
  {
    id: "seen",
    phrase: "Стали заметнее",
    lines: [
      "В спорте легко показать зал. Гораздо сложнее показать человека, который помогает двигаться вперёд.",
      "Хороший тренер часто остаётся заметным только внутри своего зала и круга знакомых.",
      "Каталог собирает имя, опыт и условия вокруг человека, а не строкой в списке услуг.",
    ],
  },
  {
    id: "social",
    phrase: "Стали социальнее",
    lines: [
      "Открытый профиль нужен, чтобы подготовить черновик. Вести блог для заметности не обязательно.",
      "Лента борется за внимание. Каталог отвечает на запрос: город, направление, формат и цена.",
      "Умение вести соцсети полезно, но оно не должно быть условием, чтобы специалиста нашли.",
    ],
  },
  {
    id: "loved",
    phrase: "Стали профессиональнее",
    lines: [
      "Отзывы и опыт складываются вокруг имени, а не только вокруг зала, где тренер работает сейчас.",
      "Клуб показывает место. Профиль раскрывает человека: подход, направления и условия занятий.",
      "Карточка не доказывает квалификацию и не заменяет разговор перед первым занятием.",
    ],
  },
  {
    id: "paid",
    phrase: "Стали богаче",
    lines: [
      "Общение и оплата идут напрямую. Процент с тренировки мы не берём.",
      "Задача каталога — помочь найти специалиста и выйти на контакт. Дальше стороны договариваются сами.",
      "Помогать людям находить друг друга не значит вставать между ними навсегда.",
    ],
  },
] as const;

function WelcomeSwitch() {
  return (
    <section className="about-welcome" id="about-welcome" aria-labelledby="about-welcome-title">
      <div className="layout-container">
        <h2 id="about-welcome-title" className="about-welcome__title">
          Мы здесь для того, чтобы <span>ВЫ</span>
        </h2>
      </div>
      <HomeRibbon label="Мы здесь для того, чтобы" count={SCENES.length}>
        {(copy) =>
          SCENES.map((scene) => (
            <li
              key={`${copy}-${scene.id}`}
              className="review-slide"
              data-review-copy={copy}
              aria-hidden={copy === "real" ? undefined : true}
            >
              <article className={`review-card about-slide about-slide--${scene.id}`}>
                <span className="about-slide__logo" aria-hidden="true" />
                <h3 className="about-slide__title">{scene.phrase}</h3>
                <div className="about-slide__body">
                  {scene.lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </article>
            </li>
          ))
        }
      </HomeRibbon>
    </section>
  );
}

function scrollToWelcome() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("about-welcome")?.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "start",
  });
}

function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let gone = false;
    const start = () => {
      if (gone || !video.paused) return;
      void video.play().catch(() => undefined);
    };
    const frame = window.requestAnimationFrame(() => {
      if (!video.currentSrc) video.load();
      start();
    });
    video.addEventListener("canplay", start);
    return () => {
      gone = true;
      window.cancelAnimationFrame(frame);
      video.removeEventListener("canplay", start);
    };
  }, []);

  return (
    <video
      ref={ref}
      autoPlay
      muted
      loop
      playsInline
      poster="/about/hero-poster.jpg"
      preload="auto"
      fetchPriority="high"
    >
      <source src="/about/hero.webm" type="video/webm" media="(min-width: 768px)" />
      <source src="/about/hero.mp4" type="video/mp4" media="(min-width: 768px)" />
    </video>
  );
}

function Cover({ src, alt }: { src: string; alt: string }) {
  return (
    <figure className="about-frame">
      <img src={src} alt={alt} width={864} height={1152} />
    </figure>
  );
}

function AboutPage() {
  return (
    <div className="about-page">
      <style>{CSS}</style>
      <SiteHeader tone="dark" />
      <main>
        <section className="about-hero" aria-labelledby="about-title">
          <div className="about-hero__media" aria-hidden="true">
            <img className="about-hero__poster" src="/about/hero-poster.jpg" alt="" />
            <picture>
              <source media="(max-width: 767px)" srcSet="/about/hero-night.png" />
              <img className="about-hero__still" src="/about/hero-poster.jpg" alt="" />
            </picture>
            <HeroVideo />
          </div>
          <div className="layout-container">
            <h1 id="about-title">
              <img className="about-hero__logo" src="/brand/trenio-wordmark-white.svg" alt="Trenio" />
              <span className="about-hero__lead">
                спортивные тренеры и клубы Беларуси{" "}
                <span className="about-hero__place">в одном месте</span>
              </span>
            </h1>
          </div>
          <button type="button" className="about-scroll" aria-label="Дальше" onClick={scrollToWelcome}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 6l6 6-6 6" />
            </svg>
          </button>
        </section>

        <WelcomeSwitch />

        <section className="about-chapter" aria-labelledby="about-who">
          <div className="layout-container about-split">
            <Cover src="/about/who-we-are.png" alt="Ищешь тренера в Беларуси?" />
            <div className="about-copy">
              <h2 id="about-who">Кто мы</h2>
              <p>
                Мы делаем Trenio, чтобы тренер был виден. Не строкой в списке услуг зала и не
                телефоном, который передали знакомые, а человеком: с именем, опытом, направлениями,
                условиями занятий и репутацией.
              </p>
              <p>
                Хороший тренер не всегда известный. Снаружи его видно по кускам: несколько строк на
                сайте клуба, лента в Instagram, личная рекомендация. Каталог собирает это вокруг
                имени, чтобы человека можно было найти и выбрать.
              </p>
              <p className="about-copy__links">
                <Link className="about-btn about-btn--primary" to="/join/trainer">
                  Стать тренером
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section className="about-chapter" aria-labelledby="about-work">
          <div className="layout-container about-split about-split--flip">
            <Cover src="/about/what-we-do.png" alt="Профиль уже собран" />
            <div className="about-copy">
              <h2 id="about-work">Что мы делаем</h2>
              <p>
                Открытый профиль в Instagram нужен, чтобы подготовить черновик карточки. Тренеру не
                обязательно становиться блогером: лента показывает публикации, а каталог отвечает на
                запрос. Детский тренер по плаванию в своём городе, восстановление, бокс для
                начинающих, подготовка к первому забегу.
              </p>
              <p>
                На карточке направление, опыт, город, формат, стоимость, отзывы и способ связи.
                Размещение само по себе не доказывает квалификацию и не заменяет разговор. Оно делает
                сведения понятнее, а решение оставляет ученику.
              </p>
              <p className="about-copy__links">
                <Link className="about-btn about-btn--primary" to="/join/trainer">
                  Подать заявку
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section className="about-chapter" aria-labelledby="about-next">
          <div className="layout-container about-split">
            <Cover src="/about/how-it-works.png" alt="Дальше — ты" />
            <div className="about-copy">
              <h2 id="about-next">Как это работает</h2>
              <p>
                Черновик готовим мы. Страницу публикует только тренер. Общение и оплата идут напрямую:
                процент с тренировки не берём и не стоим между человеком и специалистом.
              </p>
              <ol className="about-flow">
                <li>
                  <span>1</span>
                  <p>Оставляешь Instagram или собираешь профиль сам. Клуб подаёт свою заявку отдельно.</p>
                </li>
                <li>
                  <span>2</span>
                  <p>Смотришь черновик: имя, город, цена и способы связи. Не так — правишь.</p>
                </li>
                <li>
                  <span>3</span>
                  <p>Публикуешь, когда готов. До этого в поиске страницы нет.</p>
                </li>
                <li>
                  <span>4</span>
                  <p>Клиент находит тебя и пишет напрямую. Клуб показывает место, карточка остаётся о тебе.</p>
                </li>
              </ol>
              <p className="about-copy__links">
                <Link className="about-btn about-btn--primary" to="/join/trainer">
                  Стать тренером
                </Link>
                <Link className="about-btn about-btn--ghost" to="/join/trainer">
                  Подать заявку
                </Link>
                <Link className="about-btn about-btn--ghost" to="/join/club">
                  Подать заявку клуба
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section className="about-end">
          <div className="layout-container">
            <nav className="about-related" aria-label="Другие страницы сервиса">
              {RELATED.map((item) => (
                <Link key={item.to} to={item.to}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

const CSS = `
.about-page { min-height: 100vh; display: flex; flex-direction: column; background: var(--white); color: var(--text); }
.about-page main { flex: 1; }
.about-hero {
  position: relative;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  margin-top: calc(var(--header-h, 96px) * -1);
  padding-top: calc(var(--header-h, 96px) + 12px);
  padding-bottom: clamp(88px, 14vh, 132px);
  overflow: hidden;
  background: #111827;
  color: #fff;
}
.about-hero__media { position: absolute; inset: 0; z-index: 0; }
.about-hero__media img,
.about-hero__media video { width: 100%; height: 100%; object-fit: cover; display: block; }
.about-hero__media video { position: absolute; inset: 0; }
.about-hero__media .about-hero__still { display: none; }
.about-scroll {
  position: absolute;
  left: 50%;
  bottom: clamp(18px, 3.5vh, 36px);
  z-index: 3;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 50%;
  color: #fff;
  background: rgba(17, 24, 39, 0.28);
  text-decoration: none;
  transform: translateX(-50%);
  animation: about-scroll-blink 1.8s ease-in-out infinite;
  transition: background-color 0.35s ease, border-color 0.35s ease, color 0.35s ease;
}
.about-scroll:hover {
  background: var(--primary);
  border-color: transparent;
  animation-play-state: paused;
}
.about-scroll svg {
  width: 22px;
  height: 22px;
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
  transform: rotate(90deg);
}
.about-scroll:focus-visible { outline: 3px solid rgba(255, 255, 255, 0.7); outline-offset: 3px; }
@keyframes about-scroll-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
.about-hero::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(180deg, rgba(17, 24, 39, 0.28) 0%, rgba(17, 24, 39, 0.08) 42%, rgba(17, 24, 39, 0.62) 100%);
  pointer-events: none;
}
.about-hero .layout-container { position: relative; z-index: 2; width: 100%; }
.about-hero h1 {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  margin: 0;
  max-width: 16em;
  font-size: var(--fs-display);
  line-height: 1.2;
  letter-spacing: -0.04em;
  color: #fff;
}
.about-hero__logo {
  display: block;
  height: 2.028em;
  width: auto;
}
.about-hero__lead { display: block; max-width: 14em; }
.about-hero__place { color: var(--primary); white-space: nowrap; }
.about-welcome {
  box-sizing: border-box;
  width: 100%;
  margin-top: clamp(48px, 7vw, 96px);
  background: var(--white);
  scroll-margin-top: var(--header-h, 96px);
}
.about-welcome__title {
  margin: 0 0 4px;
  text-align: center;
  font-size: var(--fs-section);
  letter-spacing: var(--tracking-heading);
  font-weight: var(--fw-heading);
  color: var(--dark);
}
.about-welcome__title span { color: var(--primary); }
.about-welcome .reviews-bleed {
  margin-top: 0;
  background: none;
}
.about-welcome .about-slide {
  justify-content: flex-start;
  align-items: flex-start;
  gap: 18px;
  min-height: clamp(440px, 56vh, 600px);
  padding: 36px 32px 32px;
  overflow: hidden;
  text-align: left;
  color: #fff;
  border: 0;
  box-shadow: none;
  background: linear-gradient(145deg, #ff6a4a 0%, #f04b50 46%, #9b1d3a 100%);
}
.about-welcome .about-slide::before,
.about-welcome .about-slide::after {
  content: "";
  position: absolute;
  z-index: 1;
  border: 0;
  border-radius: 50%;
  pointer-events: none;
}
.about-welcome .about-slide > .about-slide__logo {
  position: absolute;
  z-index: 0;
  display: block;
  width: 78%;
  aspect-ratio: 1;
  background: url("/brand/trenio-symbol-white.svg") center / contain no-repeat;
  opacity: 0.18;
  pointer-events: none;
}
.about-welcome .about-slide--seen > .about-slide__logo {
  right: -18%;
  bottom: -22%;
  transform: rotate(-12deg);
}
.about-welcome .about-slide--social > .about-slide__logo {
  width: 64%;
  right: -8%;
  top: -16%;
  opacity: 0.16;
  transform: rotate(10deg);
}
.about-welcome .about-slide--loved > .about-slide__logo {
  width: 88%;
  left: -24%;
  bottom: -20%;
  opacity: 0.2;
  transform: rotate(8deg);
}
.about-welcome .about-slide--paid > .about-slide__logo {
  width: 72%;
  right: -16%;
  bottom: -8%;
  opacity: 0.22;
  transform: rotate(-18deg);
}
.about-welcome .about-slide--seen::before {
  width: 72px;
  height: 72px;
  top: 16px;
  right: 14px;
  background: #ffd166;
}
.about-welcome .about-slide--seen::after { content: none; }
.about-welcome .about-slide--social::before {
  width: 16px;
  height: 16px;
  top: 22px;
  right: 28px;
  background: #ffd166;
  box-shadow:
    12px 34px 0 8px rgba(255, 209, 102, 0.95),
    -4px 76px 0 2px rgba(255, 255, 255, 0.55);
}
.about-welcome .about-slide--social::after { content: none; }
.about-welcome .about-slide--loved::before {
  width: 240px;
  height: 240px;
  right: -90px;
  bottom: -110px;
  background: rgba(255, 255, 255, 0.14);
}
.about-welcome .about-slide--loved::after {
  width: 44px;
  height: 44px;
  top: 20px;
  right: 20px;
  background: #ffd166;
}
.about-welcome .about-slide--paid::before {
  width: 14px;
  height: 14px;
  top: 24px;
  right: 30px;
  background: #ffd166;
  box-shadow:
    -28px 6px 0 3px rgba(255, 255, 255, 0.5),
    -6px 36px 0 7px #ffe08a,
    -42px 38px 0 -1px rgba(255, 255, 255, 0.38),
    10px 30px 0 -2px rgba(255, 209, 102, 0.85);
}
.about-welcome .about-slide--paid::after {
  width: 180px;
  height: 180px;
  left: -70px;
  bottom: -80px;
  background: rgba(255, 255, 255, 0.1);
}
.about-welcome .about-slide > * { position: relative; z-index: 1; }
.about-slide__title {
  margin: 0;
  max-width: 11em;
  font-family: var(--blog-serif);
  font-size: calc(clamp(36px, 4.2vw, 52px) - 1px);
  font-weight: var(--fw-body);
  line-height: 1.08;
  letter-spacing: -0.03em;
  text-align: left;
  text-wrap: balance;
  color: #fff;
}
.about-slide__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 34em;
  text-align: left;
}
.about-slide__body p {
  margin: 0;
  font-size: 17px;
  line-height: 1.6;
  font-weight: var(--fw-body);
  color: rgba(255, 255, 255, 0.9);
}
.about-welcome .about-slide:hover {
  transform: none;
  border: 0;
  box-shadow: none;
}
.about-chapter {
  margin-top: clamp(28px, 5vw, 64px);
  padding-block: clamp(56px, 8vw, 104px);
  scroll-margin-top: var(--header-h, 96px);
}
.about-chapter + .about-chapter { margin-top: 0; }
.about-chapter:nth-child(odd) { background: var(--light-bg); }
.about-split {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
  gap: clamp(20px, 4vw, 56px);
  align-items: center;
}
.about-split--flip { grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.82fr); }
.about-split--flip .about-frame { order: 2; }
.about-frame {
  margin: 0;
  border-radius: 28px;
  overflow: hidden;
  background: #f6f1e8;
  box-shadow: 0 28px 64px rgba(17, 24, 39, 0.1);
}
.about-frame img {
  display: block;
  width: 100%;
  height: auto;
  transition: transform 0.7s ease;
}
.about-split:hover .about-frame img { transform: scale(1.04); }
.about-copy h2 {
  margin: 0 0 14px;
  font-size: var(--fs-section);
  letter-spacing: var(--tracking-heading);
  font-weight: var(--fw-heading);
  color: var(--dark);
  scroll-margin-top: calc(var(--header-h, 96px) + 16px);
}
.about-copy p { margin: 0 0 14px; max-width: 42rem; font-size: 17px; line-height: 1.6; }
.about-copy p:last-child { margin-bottom: 0; }
.about-copy__links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 6px; }
.about-btn {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 48px; padding: 10px 22px; border-radius: 999px;
  font-size: 16px; font-weight: var(--fw-title); text-decoration: none;
  transition: background-color 0.35s ease, color 0.35s ease, transform 0.35s ease, box-shadow 0.35s ease, border-color 0.35s ease;
}
.about-btn--primary { background: var(--primary); color: #fff; box-shadow: 0 12px 26px rgba(var(--primary-rgb), 0.28); }
.about-btn--primary:hover { background: var(--primary-dark); transform: translateY(-2px); }
.about-btn--ghost { background: var(--white); color: var(--dark); border: 1px solid var(--line); }
.about-btn--ghost:hover { color: var(--primary); border-color: var(--primary); transform: translateY(-2px); }
.about-btn:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
.about-flow { list-style: none; margin: 6px 0 18px; padding: 0; display: grid; }
.about-flow li { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 12px; }
.about-flow li span {
  display: grid; place-items: center;
  width: 36px; height: 36px; margin-top: 2px;
  border-radius: 50%;
  background: var(--light-bg); color: var(--primary-dark);
  font-size: 14px; font-weight: var(--fw-title);
}
.about-flow li p { margin: 0; padding-bottom: 16px; font-size: 16px; line-height: 1.5; }
.about-flow li:last-child p { padding-bottom: 0; }
.about-end { padding-bottom: clamp(12px, 3vw, 28px); }
.about-related {
  display: flex; flex-wrap: wrap; gap: 4px 20px;
  padding-top: 8px; border-top: 1px solid var(--line);
}
.about-related a {
  display: inline-flex; align-items: center; min-height: 44px;
  color: var(--muted); font-size: 15px; font-weight: var(--fw-title); text-decoration: none;
  transition: color 0.3s ease;
}
.about-related a:hover { color: var(--primary); }
@media (max-width: 720px) {
  .about-welcome .about-slide { min-height: clamp(420px, 118vw, 520px); padding: 28px 22px 24px; }
  .about-slide__body p { font-size: 16px; }
}
@media (max-width: 767px) {
  .about-split, .about-split--flip { grid-template-columns: 1fr; }
  .about-split--flip .about-frame { order: 0; }
  .about-hero {
    margin-top: calc(var(--header-h, 72px) * -1);
    padding-top: calc(var(--header-h, 72px) + 8px);
    padding-bottom: calc(92px + 76px + env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px)));
  }
  .about-scroll { bottom: calc(16px + 76px + env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px))); }
  .about-welcome { padding-bottom: calc(76px + env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px))); }
  .about-page .install-banner { position: relative; z-index: 40; }
  .about-hero__media .about-hero__poster,
  .about-hero__media video { display: none; }
  .about-hero__media .about-hero__still {
    display: block;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    object-fit: cover;
    object-position: center 62%;
    transform: none;
  }
  body:has(.install-banner) .about-hero {
    margin-top: calc((var(--header-h, 72px) + 70px) * -1);
    padding-top: calc(var(--header-h, 72px) + 70px + 16px);
  }
}
@media (max-width: 640px) {
  .about-copy p { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .about-hero__media video { display: none; }
  .about-scroll { animation: none; }
  .about-btn:hover,
  .about-split:hover .about-frame img { transform: none; }
}
`;
