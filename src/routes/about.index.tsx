import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { HomeRibbon } from "@/components/blog/story-ribbon";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { sendAboutQuestionFn } from "@/lib/about/question.functions";
import { infoPageHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/about/")({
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

const VALUE_INTRO =
  "Trenio помогает тренерам представлять свою работу, клиентам — находить подходящего специалиста, а клубам — показывать не только адрес и услуги, но и людей, которые там занимаются.";

const AUDIENCES = [
  {
    id: "trainers",
    label: "Для тренеров",
    steps: [
      {
        icon: "person",
        title: "Ваше имя не теряется за местом работы.",
        text: "Опыт, специализации, подход и условия занятий собраны на вашей странице, а не сведены к нескольким строкам в общем списке услуг клуба.",
      },
      {
        icon: "page",
        title: "Не нужно собирать профиль с нуля.",
        text: "Мы можем подготовить черновик по вашему открытому Instagram. Вы проверяете информацию, дополняете её и публикуете страницу только тогда, когда она готова.",
      },
      {
        icon: "pin",
        title: "Клиенту проще понять ваше предложение.",
        text: "Город, направления, формат, стоимость и адреса занятий находятся в одном месте — не нужно искать их по публикациям и уточнять каждую деталь в переписке.",
      },
      {
        icon: "quote",
        title: "Репутация остаётся с вами.",
        text: "Отзывы складываются вокруг вашего имени, а не конкретного зала. При смене места работы профессиональную историю не приходится начинать заново.",
      },
      {
        icon: "chat",
        title: "Клиенты выходят на связь напрямую.",
        text: "Вы сами обсуждаете цели, расписание, стоимость и оплату. Trenio не берёт процент с тренировок и не требует продолжать общение через платформу.",
      },
      {
        icon: "pen",
        title: "Вы управляете своей страницей.",
        text: "Можете дополнять и изменять информацию, а при необходимости скрыть профиль из каталога через личный кабинет.",
      },
    ],
    action: { to: "/join/trainer", label: "Стать тренером" },
  },
  {
    id: "clients",
    label: "Для клиентов",
    steps: [
      {
        icon: "search",
        title: "Один поиск вместо информации из разных источников.",
        text: "Выбирайте город, направление, формат занятий и стоимость, не собирая сведения по сайтам клубов, соцсетям и рекомендациям знакомых.",
      },
      {
        icon: "card",
        title: "Можно познакомиться с тренером до первого сообщения.",
        text: "На странице видны его опыт, подход, условия занятий и отзывы учеников. Вы обращаетесь не к безымянной услуге, а к конкретному человеку.",
      },
      {
        icon: "bookmark",
        title: "Проще сравнить варианты.",
        text: "Понравившиеся профили можно сохранить в избранное и вернуться к ним позже из личного кабинета.",
      },
      {
        icon: "home",
        title: "Понятно, где проходят занятия.",
        text: "На странице клуба указаны адрес, направления и контакты. От неё можно перейти к тренерам, которые работают в этом месте.",
      },
      {
        icon: "mail",
        title: "Можно связаться напрямую.",
        text: "Напишите тренеру или клубу удобным способом и обсудите расписание, условия и оплату без посредников.",
      },
      {
        icon: "quote",
        title: "Больше опоры для осознанного выбора.",
        text: "Опыт, документы и отзывы помогают лучше понять специалиста. При этом мы не выдаём размещение в каталоге за независимое подтверждение квалификации — окончательный выбор остаётся за вами.",
      },
    ],
    action: { to: "/", label: "Найти тренера" },
  },
  {
    id: "clubs",
    label: "Для клубов",
    steps: [
      {
        icon: "pin",
        title: "Клуб можно найти по городу и направлению.",
        text: "Человек видит ваше название, адрес, виды занятий и контакты в тот момент, когда ищет подходящее место для тренировок.",
      },
      {
        icon: "users",
        title: "Страница клуба знакомит не только с помещением.",
        text: "На ней представлены тренеры, которые там работают. Клиент может увидеть их опыт и специализации, а не выбирать занятие вслепую.",
      },
      {
        icon: "person",
        title: "Тренеры остаются видимыми профессионалами.",
        text: "Страница клуба рассказывает о месте, а профиль специалиста — о человеке. Эти страницы связаны, но не растворяются друг в друге.",
      },
      {
        icon: "phone",
        title: "Клиент может сразу выйти на связь.",
        text: "Позвонить, написать в Telegram или перейти на сайт клуба — без промежуточных заявок и ожидания ответа платформы.",
      },
      {
        icon: "list",
        title: "Условия остаются в ваших руках.",
        text: "Расписание, стоимость, оплату и правила посещения вы обсуждаете с клиентом напрямую.",
      },
      {
        icon: "direct",
        title: "Без процента с занятий.",
        text: "Trenio помогает людям находить клуб и тренеров, но не встаёт между сторонами при оплате.",
      },
    ],
    action: { to: "/join/club", label: "Подать заявку клуба" },
  },
] as const;

type AudienceId = (typeof AUDIENCES)[number]["id"];
type ValueIconName = (typeof AUDIENCES)[number]["steps"][number]["icon"];

function ValueIcon({ name }: { name: ValueIconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === "person" ? (
        <>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M5.5 19.2c.9-3.1 3.3-4.6 6.5-4.6s5.6 1.5 6.5 4.6" />
        </>
      ) : null}
      {name === "page" ? (
        <>
          <path d="M7 3.5h7l4 4V20.5H7z" />
          <path d="M14 3.5V8h4" />
        </>
      ) : null}
      {name === "pin" ? (
        <>
          <path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" />
          <circle cx="12" cy="9" r="2.4" />
        </>
      ) : null}
      {name === "quote" ? (
        <>
          <path d="M5 6h14v9H8l-3 3V6z" />
          <path d="M8 10h8M8 13h5" />
        </>
      ) : null}
      {name === "chat" ? <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" /> : null}
      {name === "pen" ? (
        <>
          <path d="M4 20h4L18 10l-4-4L4 16v4z" />
          <path d="M13 7l4 4" />
        </>
      ) : null}
      {name === "list" ? (
        <>
          <path d="M9 7h10M9 12h10M9 17h10" />
          <circle cx="5" cy="7" r="1" />
          <circle cx="5" cy="12" r="1" />
          <circle cx="5" cy="17" r="1" />
        </>
      ) : null}
      {name === "search" ? (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4 4" />
        </>
      ) : null}
      {name === "card" ? (
        <>
          <path d="M4 6.5h16v11H4z" />
          <circle cx="9" cy="11" r="1.6" />
          <path d="M7.2 15c.4-1.3 1.2-1.9 1.8-1.9s1.4.6 1.8 1.9" />
          <path d="M13.5 10.5h4M13.5 13.5h3" />
        </>
      ) : null}
      {name === "home" ? (
        <>
          <path d="M4 20V9l8-5 8 5v11" />
          <path d="M10 20v-6h4v6" />
        </>
      ) : null}
      {name === "mail" ? (
        <>
          <path d="M4 7h16v10H4z" />
          <path d="M4 7l8 6 8-6" />
        </>
      ) : null}
      {name === "bookmark" ? <path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /> : null}
      {name === "users" ? (
        <>
          <circle cx="9" cy="8" r="2.6" />
          <circle cx="16" cy="9" r="2.2" />
          <path d="M4.5 18.5c.6-2.6 2.4-4 4.5-4s3.9 1.4 4.5 4" />
          <path d="M13 14.8c1.1-.4 2.2-.5 3-.1 1.5.5 2.4 1.6 2.9 3.5" />
        </>
      ) : null}
      {name === "phone" ? (
        <path d="M7 3.5h3.2l1.4 3.4-2 1.2a11 11 0 0 0 5.3 5.3l1.2-2 3.4 1.4V16a2 2 0 0 1-2.2 2A15 15 0 0 1 5 7.7 2 2 0 0 1 7 3.5z" />
      ) : null}
      {name === "direct" ? (
        <>
          <circle cx="12" cy="12" r="7.5" />
          <path d="M15 9l-6 6" />
        </>
      ) : null}
    </svg>
  );
}

function ValueBlock() {
  const [audience, setAudience] = useState<AudienceId>("trainers");
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = AUDIENCES.find((item) => item.id === audience) ?? AUDIENCES[0];

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const key = event.key;
    if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "ArrowDown" && key !== "ArrowUp" && key !== "Home" && key !== "End") {
      return;
    }
    event.preventDefault();
    let next = index;
    if (key === "ArrowRight" || key === "ArrowDown") next = (index + 1) % AUDIENCES.length;
    if (key === "ArrowLeft" || key === "ArrowUp") next = (index - 1 + AUDIENCES.length) % AUDIENCES.length;
    if (key === "Home") next = 0;
    if (key === "End") next = AUDIENCES.length - 1;
    setAudience(AUDIENCES[next].id);
    tabs.current[next]?.focus();
  }

  return (
    <section className="about-value" aria-labelledby="about-value-title">
      <div className="layout-container">
        <div className="section-head section-head--stacked">
          <h2 className="section-title section-title--logo" id="about-value-title">
            <span>Чем полезен</span>
            <span className="about-value__brand">
              <img
                className="about-value__mark"
                src="/brand/trenio-mark-circle.svg"
                width={1000}
                height={1000}
                alt=""
              />
              <img
                className="section-title__logo"
                src="/brand/trenio-wordmark-ink.svg"
                width={396}
                height={113}
                alt="Trenio"
              />
            </span>
          </h2>
          <p className="section-sub about-value__intro">{VALUE_INTRO}</p>
        </div>
        <div className="about-value__tabs" role="tablist" aria-labelledby="about-value-title">
          {AUDIENCES.map((item, index) => {
            const selected = item.id === current.id;
            return (
              <button
                key={item.id}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`about-value-tab-${item.id}`}
                className="about-value__tab"
                aria-selected={selected}
                aria-controls="about-value-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setAudience(item.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <div
          key={current.id}
          id="about-value-panel"
          className="about-value__panel"
          role="tabpanel"
          aria-labelledby={`about-value-tab-${current.id}`}
        >
          <div className="about-value__steps">
            {current.steps.map((step, index) => (
              <article key={step.title} className="about-value__card">
                <span className="about-value__num" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="about-value__icon">
                  <ValueIcon name={step.icon} />
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <p className="about-value__action">
            <Link className="about-btn about-btn--primary" to={current.action.to}>
              {current.action.label}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

function ManifestLogo() {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const logo = ref.current;
    const section = logo?.parentElement;
    if (!logo || !section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const box = section.getBoundingClientRect();
      const view = window.innerHeight || 1;
      const passed = view - box.top;
      const progress = Math.min(1, Math.max(0, passed / (box.height + view)));
      logo.style.transform = `translate(-50%, -50%) scale(${(1 + progress * 0.04).toFixed(4)})`;
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return <img ref={ref} className="about-manifest__logo" src="/brand/trenio-by-dark.svg" alt="" width={594} height={139} />;
}

function scrollToWelcome() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("about-manifest")?.scrollIntoView({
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

function QuestionBlock() {
  const send = useServerFn(sendAboutQuestionFn);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [company, setCompany] = useState("");
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const nextName = name.trim();
    const nextEmail = email.trim();
    const nextMessage = message.trim();
    if (!nextName) {
      setError("Напишите, как к вам обращаться.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setError("Укажите почту, чтобы мы могли ответить.");
      return;
    }
    if ([...nextMessage].length < 5) {
      setError("Напишите вопрос хотя бы в несколько слов.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await send({
        data: { name: nextName, email: nextEmail, message: nextMessage, company },
      });
      await navigate({ to: "/about/thanks" });
    } catch (caught) {
      const text = caught instanceof Error ? caught.message.trim() : "";
      setError(text && !text.startsWith("[") && !text.startsWith("{") ? text : "Не удалось отправить сообщение. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="about-ask" aria-labelledby="about-ask-title">
      <span className="about-ask__logo" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--sun" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--dots" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--wash" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--coin" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--spark" aria-hidden="true" />
      <div className="layout-container about-ask__grid">
        <div className="about-ask__copy">
          <h2 id="about-ask-title">Если остались вопросы</h2>
          <p>
            Напишите, если после рассказа что-то осталось неясным. Ответим на почту, которую укажете.
          </p>
          <p>Занятие, расписание и оплату по-прежнему обсуждают напрямую с тренером или клубом.</p>
        </div>
        <form className="about-ask__form" onSubmit={(event) => void submit(event)} noValidate>
            <label className="about-ask__trap">
              Компания
              <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
            </label>
            <label className="about-ask__field">
              <span>Имя</span>
              <input
                className="about-ask__control"
                name="name"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label className="about-ask__field">
              <span>Почта</span>
              <input
                className="about-ask__control"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                maxLength={120}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="about-ask__field">
              <span>Вопрос</span>
              <textarea
                className="about-ask__control"
                name="message"
                rows={5}
                maxLength={2000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                required
              />
            </label>
            {error ? (
              <p className="about-ask__error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className="about-ask__submit" disabled={pending}>
              {pending ? "Отправка…" : "Отправить"}
            </button>
          </form>
      </div>
    </section>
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

        <section className="about-manifest" id="about-manifest">
          <ManifestLogo />
          <div className="layout-container">
            <p>
              Мы создали Trenio, чтобы тренеров было проще найти, а их опыт и репутацию — проще увидеть.
              Тренеры показывают свою работу, клубы — свою команду, а клиенты выбирают, с кем и где
              заниматься.
            </p>
          </div>
        </section>

        <WelcomeSwitch />

        <ValueBlock />

        <QuestionBlock />
      </main>
      <SiteFooter />
    </div>
  );
}

const CSS = `
.about-page { min-height: 100vh; display: flex; flex-direction: column; background: var(--white); color: var(--text); }
.about-manifest {
  position: relative;
  overflow: hidden;
  background: #f2f3f5;
  padding-block: clamp(72px, 11vw, 132px);
  scroll-margin-top: var(--header-h, 96px);
}
.about-manifest__logo {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 142vw;
  max-width: none;
  height: auto;
  transform: translate(-50%, -50%);
  filter: brightness(0) saturate(100%) invert(36%) sepia(74%) saturate(1645%) hue-rotate(326deg) brightness(98%) contrast(97%);
  opacity: 0.22;
  pointer-events: none;
  user-select: none;
}
.about-manifest .layout-container { position: relative; z-index: 1; }
.about-manifest p {
  margin: 0;
  text-align: center;
  color: var(--dark);
  font-family: var(--blog-serif);
  font-size: clamp(34px, 4.8vw, 64px);
  font-weight: var(--fw-body);
  line-height: 1.18;
  letter-spacing: -0.02em;
}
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
.about-value {
  padding-block: clamp(28px, 5vw, 64px) clamp(8px, 2vw, 20px);
  scroll-margin-top: var(--header-h, 96px);
}
.about-value .section-head { align-items: center; width: 100%; margin-bottom: 0; text-align: center; }
.about-value .section-title {
  justify-content: center;
  width: 100%;
  text-align: center;
}
.about-value__brand { display: inline-flex; align-items: center; gap: 0.28em; }
.about-value__mark { height: 1.4em; width: auto; flex: none; }
.about-value .section-title__logo { height: 0.825em; transform: translateY(-0.033em); }
.about-value__tabs {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}
.about-value__tab {
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  font: inherit;
  font-size: 16px;
  font-weight: var(--fw-title);
}
.about-value__tab[aria-selected="true"] {
  background: var(--primary);
  color: #fff;
}
.about-value__tab:hover:not([aria-selected="true"]) { color: var(--primary); }
.about-value__tab:focus-visible {
  outline: 3px solid rgba(var(--primary-rgb), 0.45);
  outline-offset: 3px;
}
.about-value__panel { margin-top: 14px; animation: about-value-in 0.35s ease; }
.about-value__intro {
  margin: 14px auto 0;
  max-width: 760px;
  color: var(--muted);
  font-size: 16px;
  font-weight: var(--fw-body);
  line-height: 1.55;
  text-align: center;
}
.about-value__steps {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--layout-gap);
  margin-top: 22px;
}
.about-value__card {
  position: relative;
  padding: 26px 22px 24px;
  overflow: hidden;
  border: 1px solid rgba(var(--dark-rgb), 0.06);
  border-radius: var(--card-radius);
  background: var(--white);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.about-value__card:hover { transform: translateY(-3px); box-shadow: 0 18px 40px rgba(var(--dark-rgb), 0.08); }
.about-value__num {
  position: absolute;
  top: 14px;
  right: 18px;
  font-size: 56px;
  line-height: 1;
  font-weight: var(--fw-heading);
  letter-spacing: -0.06em;
  color: var(--light-bg);
}
.about-value__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  margin: 0 0 16px;
  border-radius: var(--radius-tile);
  background: rgba(var(--primary-rgb), 0.1);
  color: var(--primary);
}
.about-value__icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-value__card h3 {
  position: relative;
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: var(--fw-title);
  letter-spacing: -0.025em;
  color: var(--dark);
  text-align: left;
}
.about-value__card p {
  position: relative;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
.about-value__action { display: flex; justify-content: center; margin: 22px 0 0; }
@keyframes about-value-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
.about-btn {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 48px; padding: 10px 22px; border-radius: 999px;
  font-size: 16px; font-weight: var(--fw-title); text-decoration: none;
  transition: background-color 0.35s ease, color 0.35s ease, transform 0.35s ease, box-shadow 0.35s ease, border-color 0.35s ease;
}
.about-btn--primary { background: var(--primary); color: #fff; box-shadow: 0 12px 26px rgba(var(--primary-rgb), 0.28); }
.about-btn--primary:hover { background: var(--primary-dark); transform: translateY(-2px); }
.about-btn:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
@media (max-width: 720px) {
  .about-welcome .about-slide { min-height: clamp(420px, 118vw, 520px); padding: 28px 22px 24px; }
  .about-slide__body p { font-size: 16px; }
}
@media (max-width: 767px) {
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
@media (min-width: 640px) {
  .about-value__steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1024px) {
  .about-value__steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.about-ask {
  position: relative;
  overflow: hidden;
  padding-top: clamp(96px, 14vw, 176px);
  padding-bottom: clamp(96px, 12vw, 148px);
  scroll-margin-top: var(--header-h, 96px);
  background: linear-gradient(145deg, #ff6a4a 0%, #f04b50 46%, #9b1d3a 100%);
  color: #fff;
}
.about-ask__logo {
  position: absolute;
  z-index: 0;
  right: -8%;
  bottom: -34%;
  width: min(52vw, 560px);
  aspect-ratio: 1;
  background: url("/brand/trenio-symbol-white.svg") center / contain no-repeat;
  opacity: 0.18;
  transform: rotate(-12deg);
  pointer-events: none;
}
.about-ask__spot {
  position: absolute;
  z-index: 0;
  border-radius: 50%;
  pointer-events: none;
}
.about-ask__spot--sun {
  width: 72px;
  height: 72px;
  top: 18px;
  right: 14%;
  background: #ffd166;
}
.about-ask__spot--dots {
  width: 16px;
  height: 16px;
  top: 28px;
  left: 38%;
  background: #ffd166;
  box-shadow:
    12px 34px 0 8px rgba(255, 209, 102, 0.95),
    -4px 76px 0 2px rgba(255, 255, 255, 0.55);
}
.about-ask__spot--wash {
  width: min(46vw, 440px);
  height: min(46vw, 440px);
  left: -10%;
  bottom: -46%;
  background: rgba(255, 255, 255, 0.14);
}
.about-ask__spot--coin {
  width: 44px;
  height: 44px;
  top: 22px;
  left: 8%;
  background: #ffd166;
}
.about-ask__spot--spark {
  width: 14px;
  height: 14px;
  right: 6%;
  bottom: 36px;
  background: #ffd166;
  box-shadow:
    -28px 6px 0 3px rgba(255, 255, 255, 0.5),
    -6px 36px 0 7px #ffe08a,
    -42px 38px 0 -1px rgba(255, 255, 255, 0.38),
    10px 30px 0 -2px rgba(255, 209, 102, 0.85);
}
.about-ask__grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--layout-gap);
  align-items: start;
}
.about-ask__copy h2 {
  margin: 0 0 14px;
  font-size: var(--fs-section);
  letter-spacing: var(--tracking-heading);
  font-weight: var(--fw-heading);
  color: #fff;
}
.about-ask__copy p {
  margin: 0 0 14px;
  font-size: 17px;
  line-height: 1.6;
  font-weight: var(--fw-body);
  color: rgba(255, 255, 255, 0.9);
}
.about-ask__copy p:last-child { margin-bottom: 0; }
.about-ask__form {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
.about-ask__field { display: grid; gap: 6px; }
.about-ask__field span {
  font-size: 14px;
  font-weight: var(--fw-title);
  color: #fff;
}
.about-ask__control {
  width: 100%;
  min-height: 48px;
  padding: 12px 14px;
  border: 0;
  border-radius: 14px;
  background: #fff;
  color: var(--dark);
  font: inherit;
  font-size: 16px;
  line-height: 1.4;
}
textarea.about-ask__control { min-height: 140px; resize: vertical; }
.about-ask__control:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 2px;
}
.about-ask__error { margin: 0; color: #ffe08a; font-size: 14px; line-height: 1.4; }
.about-ask__submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 48px;
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: #fff;
  color: var(--dark);
  cursor: pointer;
  font: inherit;
  font-size: 16px;
  font-weight: var(--fw-title);
}
.about-ask__submit:hover { color: var(--primary-dark); }
.about-ask__submit:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.about-ask__submit:disabled { opacity: 0.72; cursor: default; }
.about-ask__trap {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.about-ask__trap input { width: 1px; height: 1px; border: 0; padding: 0; }
@media (min-width: 640px) {
  .about-ask__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1024px) {
  .about-ask__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .about-ask__form,
  .about-ask__done { grid-column: 2 / -1; }
}
@media (prefers-reduced-motion: reduce) {
  .about-hero__media video { display: none; }
  .about-scroll { animation: none; }
  .about-value__panel { animation: none; }
  .about-value__card:hover { transform: none; }
  .about-btn:hover { transform: none; }
}
`;
