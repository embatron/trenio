import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { infoPageCopy, infoPageHead } from "@/lib/seo/pages";

const page = infoPageCopy("about");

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
    label: "вы стали заметными",
    tiles: [
      {
        src: "/about/blocks/seen-1.webp",
        alt: "Тренер и ученица разговаривают в пустом зале",
        text: "В спорте легко показать зал. Гораздо сложнее показать человека, который помогает двигаться вперёд.",
        wide: true,
      },
      {
        src: "/about/blocks/seen-2.webp",
        alt: "Тренер объясняет детям упражнение",
        text: "Хороший тренер часто остаётся заметным только внутри своего зала и круга знакомых.",
      },
      {
        src: "/about/blocks/seen-3.webp",
        alt: "Тренер показывает трассу на скалодроме",
        text: "Каталог собирает имя, опыт и условия вокруг человека, а не строкой в списке услуг.",
      },
    ],
  },
  {
    id: "social",
    label: "вы стали социальными",
    tiles: [
      {
        src: "/about/blocks/social-1.webp",
        alt: "Тренер и подросток смотрят телефон на трибуне",
        text: "Открытый профиль нужен, чтобы подготовить черновик. Вести блог для заметности не обязательно.",
        wide: true,
      },
      {
        src: "/about/blocks/social-2.webp",
        alt: "Разговор после тренировки в кафе клуба",
        text: "Лента борется за внимание. Каталог отвечает на запрос: город, направление, формат и цена.",
      },
      {
        src: "/about/blocks/social-3.webp",
        alt: "Три женщины собираются в раздевалке",
        text: "Умение вести соцсети полезно, но оно не должно быть условием, чтобы специалиста нашли.",
      },
    ],
  },
  {
    id: "loved",
    label: "вы стали любимыми",
    tiles: [
      {
        src: "/about/blocks/loved-1.webp",
        alt: "Семья у стойки, за стеклом виден зал",
        text: "Отзывы и опыт складываются вокруг имени, а не только вокруг зала, где тренер работает сейчас.",
        wide: true,
      },
      {
        src: "/about/blocks/loved-2.webp",
        alt: "Разговор дома на ковре, рядом ребёнок",
        text: "Клуб показывает место. Профиль раскрывает человека: подход, направления и условия занятий.",
      },
      {
        src: "/about/blocks/loved-3.webp",
        alt: "Трое идут по аллее и разговаривают",
        text: "Карточка не доказывает квалификацию и не заменяет разговор перед первым занятием.",
      },
    ],
  },
  {
    id: "paid",
    label: "вы стали зарабатывающими",
    tiles: [
      {
        src: "/about/blocks/paid-1.webp",
        alt: "Двое идут по снегу и разговаривают",
        text: "Общение и оплата идут напрямую. Процент с тренировки мы не берём.",
        wide: true,
      },
      {
        src: "/about/blocks/paid-2.webp",
        alt: "Двое идут под дождём и разговаривают",
        text: "Задача каталога — помочь найти специалиста и выйти на контакт. Дальше стороны договариваются сами.",
      },
      {
        src: "/about/blocks/paid-3.webp",
        alt: "Трое обсуждают план на планшете",
        text: "Помогать людям находить друг друга не значит вставать между ними навсегда.",
      },
    ],
  },
] as const;

function MosaicLayer({
  scene,
  leaving,
}: {
  scene: (typeof SCENES)[number];
  leaving?: boolean;
}) {
  return (
    <div className={`about-mosaic__layer${leaving ? " is-leaving" : ""}`}>
      {scene.tiles.map((tile) => (
        <div
          key={tile.text}
          className={`about-tile${"wide" in tile && tile.wide ? " about-tile--wide" : ""}`}
        >
          <img src={tile.src} alt={tile.alt} />
          <p className="about-tile__text">{tile.text}</p>
        </div>
      ))}
    </div>
  );
}

function WelcomeSwitch() {
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [fadeOut, setFadeOut] = useState(false);
  const scene = SCENES[index];

  useEffect(() => {
    if (leaving === null) return;
    const frame = window.requestAnimationFrame(() => setFadeOut(true));
    const timer = window.setTimeout(() => {
      setLeaving(null);
      setFadeOut(false);
    }, 900);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [leaving]);

  const choose = (next: number) => {
    if (next === index) return;
    setFadeOut(false);
    setLeaving(index);
    setIndex(next);
  };

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = (index + step + SCENES.length) % SCENES.length;
    choose(next);
    document.getElementById(`about-opt-${SCENES[next].id}`)?.focus();
  };

  return (
    <section className="about-welcome" id="about-welcome" aria-labelledby="about-welcome-title">
      <div className="about-switch">
        <div className="about-switch__copy">
          <h2 id="about-welcome-title">Мы здесь для того, чтобы</h2>
          <span className="about-switch__rule" aria-hidden="true" />
          <div className="about-switch__list" role="tablist" aria-label="Зачем мы здесь" onKeyDown={move}>
            {SCENES.map((item, itemIndex) => (
              <button
                key={item.id}
                id={`about-opt-${item.id}`}
                className={`about-switch__opt${itemIndex === index ? " is-on" : ""}`}
                type="button"
                role="tab"
                aria-selected={itemIndex === index}
                aria-controls="about-mosaic"
                tabIndex={itemIndex === index ? 0 : -1}
                onClick={() => choose(itemIndex)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="about-mosaic" id="about-mosaic" role="tabpanel" aria-labelledby={`about-opt-${scene.id}`}>
          <MosaicLayer scene={scene} />
          {leaving !== null ? <MosaicLayer scene={SCENES[leaving]} leaving={fadeOut} /> : null}
        </div>
      </div>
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
            <nav className="about-crumbs" aria-label="Хлебные крошки">
              <Link to="/">Главная</Link>
              <span aria-hidden="true">/</span>
              <span className="is-current" aria-current="page">
                {page.crumb}
              </span>
            </nav>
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
.about-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 22px; font-size: 14px; }
.about-crumbs a { color: var(--muted); text-decoration: none; }
.about-crumbs a:hover { color: var(--primary); }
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
  height: 1.56em;
  width: auto;
}
.about-hero__lead { display: block; max-width: 14em; }
.about-hero__place { color: var(--primary); white-space: nowrap; }
.about-welcome {
  container-type: inline-size;
  box-sizing: border-box;
  width: 100%;
  height: 80vh;
  height: 80dvh;
  margin-top: clamp(48px, 7vw, 96px);
  background: var(--white);
  scroll-margin-top: var(--header-h, 96px);
}
.about-switch {
  display: grid;
  width: 100%;
  height: 100%;
  grid-template-columns: minmax(260px, 36%) minmax(0, 1fr);
  gap: 0;
  align-items: stretch;
}
.about-switch__copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  padding-top: 32px;
  padding-bottom: 32px;
  padding-right: 32px;
  padding-left: max(var(--layout-gutter), calc((100cqw - var(--layout-max)) / 2 + var(--layout-gutter)));
}
.about-switch__copy h2 {
  margin: 0;
  max-width: 12em;
  font-size: clamp(28px, 3vw, 40px);
  line-height: 1.15;
  letter-spacing: -0.03em;
  font-weight: var(--fw-heading);
  color: var(--dark);
}
.about-switch__rule {
  display: block;
  width: 52px;
  height: 3px;
  margin: 18px 0 22px;
  background: var(--primary);
}
.about-switch__list { display: grid; margin-top: 8px; }
.about-switch__opt {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 6px 0 6px 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 17px;
  text-align: left;
  cursor: pointer;
  transition: color 0.3s ease, padding-left 0.3s ease;
}
.about-switch__opt:hover { color: var(--dark); }
.about-switch__opt.is-on,
.about-switch__opt.is-on:hover {
  color: var(--primary);
  padding-left: 14px;
  box-shadow: inset 3px 0 0 var(--primary);
}
.about-switch__opt:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
.about-mosaic {
  position: relative;
  min-width: 0;
  min-height: 0;
  height: 100%;
}
.about-mosaic__layer {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1.15fr 0.85fr;
  gap: 0;
  opacity: 1;
  transition: opacity 0.9s ease;
}
.about-mosaic__layer.is-leaving {
  opacity: 0;
  z-index: 2;
  pointer-events: none;
}
.about-tile {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: #fff;
  background: #111827;
}
.about-tile--wide { grid-column: 1 / -1; }
.about-tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 42%;
  display: block;
}
.about-tile__text {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0;
  padding: 42px 18px 14px;
  background: linear-gradient(transparent, rgba(17, 24, 39, 0.78));
  font-family: var(--blog-serif);
  font-size: clamp(16px, 1.35vw, 20px);
  line-height: 1.35;
  font-weight: 500;
  color: #fff;
}
.about-tile--wide .about-tile__text {
  max-width: 22em;
  padding: 56px 22px 18px;
  font-size: clamp(20px, 1.8vw, 26px);
  line-height: 1.25;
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
@media (max-width: 960px) {
  .about-welcome { height: auto; min-height: 80dvh; }
  .about-switch { height: auto; grid-template-columns: 1fr; grid-template-rows: auto auto; }
  .about-switch__copy { padding-top: 28px; padding-bottom: 16px; padding-right: var(--layout-gutter); }
  .about-switch__copy h2 { max-width: 16em; }
  .about-mosaic { height: auto; }
  .about-mosaic__layer { position: relative; height: auto; grid-template-rows: auto auto; }
  .about-mosaic__layer.is-leaving { position: absolute; inset: 0; height: 100%; }
  .about-tile { min-height: 168px; }
  .about-tile--wide { min-height: 210px; }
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
  .about-tile__text { font-size: 15px; line-height: 1.35; padding: 36px 14px 12px; }
  .about-tile--wide .about-tile__text { font-size: 18px; line-height: 1.25; }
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
  .about-mosaic__layer { transition: none; }
  .about-btn:hover,
  .about-split:hover .about-frame img { transform: none; }
}
`;
