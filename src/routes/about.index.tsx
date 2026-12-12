import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";

import { ContactQuestion } from "@/components/contact-question";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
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

const GOALS = [
  {
    id: "place",
    tone: "coral",
    title: "Собрать тренеров и клубы Беларуси в одном месте",
    text: "Мы хотим представить на одной платформе тренеров и клубы из разных городов, с разными направлениями и форматами. Чтобы спортивную среду страны можно было увидеть целиком, а не собирать её по разрозненным страницам.",
  },
  {
    id: "search",
    tone: "paper",
    title: "Сделать поиск занятия простым для каждого",
    text: "Мы хотим, чтобы человек мог найти тренера или клуб по городу, направлению, формату и стоимости, понять условия и сделать первый шаг к занятиям без лишних барьеров.",
  },
  {
    id: "trust",
    tone: "coral",
    title: "Придать опыту и репутации значение",
    text: "Мы хотим, чтобы за выбором стояли реальный опыт, подход и отзывы. Чтобы тренеры и клубы укрепляли доверие своей работой, а клиенты принимали более осознанное решение.",
  },
  {
    id: "community",
    tone: "paper",
    title: "Объединить спортивное сообщество",
    text: "Мы хотим, чтобы тренеры, клубы и люди, которые занимаются спортом, лучше видели друг друга. Чтобы спорт становился более заметной частью жизни страны, а движение вперёд было общим делом.",
  },
] as const;

function subscribeGoalWide(onChange: () => void) {
  const query = window.matchMedia("(min-width: 768px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function goalWideNow() {
  return window.matchMedia("(min-width: 768px)").matches;
}

function goalStep() {
  return goalWideNow() ? 2 : 1;
}

function goalPageCount(step = goalStep()) {
  return Math.ceil(GOALS.length / step);
}

function GoalsDecor() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (reduce.matches) {
        scene.style.removeProperty("--goals-shift");
        return;
      }
      const box = scene.getBoundingClientRect();
      const view = window.innerHeight || 1;
      const shift = box.top + box.height / 2 - view / 2;
      scene.style.setProperty("--goals-shift", shift.toFixed(1));
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reduce.removeEventListener("change", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="about-goals__scene" aria-hidden="true">
      <img className="about-goals__mark about-goals__mark--symbol" src="/brand/trenio-symbol-white.svg" alt="" width={64} height={64} style={manifestSpeed(-0.22)} />
      <img className="about-goals__mark about-goals__mark--symbol-b" src="/brand/trenio-symbol-white.svg" alt="" width={44} height={44} style={manifestSpeed(0.3)} />
      <img className="about-goals__mark about-goals__mark--word" src="/brand/trenio-wordmark-white.svg" alt="" width={120} height={34} style={manifestSpeed(0.16)} />
      <img className="about-goals__mark about-goals__mark--word-b" src="/brand/trenio-wordmark-white.svg" alt="" width={96} height={28} style={manifestSpeed(-0.28)} />
      <img className="about-goals__mark about-goals__mark--badge" src="/brand/trenio-mark-circle-white.svg" alt="" width={52} height={52} style={manifestSpeed(0.32)} />
      <img className="about-goals__mark about-goals__mark--badge-b" src="/brand/trenio-mark-circle-white.svg" alt="" width={36} height={36} style={manifestSpeed(-0.36)} />
      <span className="about-goals__icon about-goals__icon--search" style={manifestSpeed(-0.4)}>
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--search-b" style={manifestSpeed(0.24)}>
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--pin" style={manifestSpeed(0.46)}>
        <svg viewBox="0 0 24 24"><path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.4" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--pin-b" style={manifestSpeed(-0.18)}>
        <svg viewBox="0 0 24 24"><path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.4" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--person" style={manifestSpeed(0.26)}>
        <svg viewBox="0 0 24 24"><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--person-b" style={manifestSpeed(-0.34)}>
        <svg viewBox="0 0 24 24"><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--eye" style={manifestSpeed(-0.16)}>
        <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
      </span>
      <span className="about-goals__icon about-goals__icon--eye-b" style={manifestSpeed(0.38)}>
        <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
      </span>
    </div>
  );
}

function GoalsBlock() {
  const viewport = useRef<HTMLDivElement>(null);
  const startRef = useRef(0);
  const [start, setStart] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const wide = useSyncExternalStore(subscribeGoalWide, goalWideNow, () => true);
  const step = wide ? 2 : 1;
  const pageCount = goalPageCount(step);
  const page = Math.min(pageCount - 1, Math.floor(start / step));

  const scrollToIndex = useCallback((index: number, immediate = false) => {
    const root = viewport.current;
    if (!root) return;
    const card = root.querySelectorAll<HTMLElement>("[data-goal]")[index];
    if (!card) return;
    const reduce = immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = card.getBoundingClientRect().left - root.getBoundingClientRect().left + root.scrollLeft;
    const step = goalStep();
    startRef.current = index;
    setStart(index);
    setAtEnd(index >= GOALS.length - step);
    root.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    let timer = 0;
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const cards = [...root.querySelectorAll<HTMLElement>("[data-goal]")];
        const origin = root.getBoundingClientRect().left;
        let next = 0;
        let best = Number.POSITIVE_INFINITY;
        cards.forEach((card, index) => {
          const delta = Math.abs(card.getBoundingClientRect().left - origin);
          if (delta < best) {
            best = delta;
            next = index;
          }
        });
        const wide = window.matchMedia("(min-width: 768px)").matches;
        const snapped = wide ? next - (next % 2) : next;
        if (snapped !== next) {
          scrollToIndex(snapped, true);
          return;
        }
        startRef.current = next;
        setStart(next);
        setAtEnd(root.scrollLeft + root.clientWidth >= root.scrollWidth - 8);
      }, 80);
    };
    root.addEventListener("scroll", settle, { passive: true });
    root.addEventListener("scrollend", settle);
    window.addEventListener("resize", settle);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener("scroll", settle);
      root.removeEventListener("scrollend", settle);
      window.removeEventListener("resize", settle);
    };
  }, [scrollToIndex]);

  function goToPage(pageIndex: number) {
    const size = goalStep();
    const count = goalPageCount(size);
    const next = ((pageIndex % count) + count) % count;
    scrollToIndex(next * size);
  }

  function goBy(direction: 1 | -1) {
    const size = goalStep();
    const count = goalPageCount(size);
    const current = Math.floor(startRef.current / size);
    goToPage(current + direction);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    goBy(event.key === "ArrowRight" ? 1 : -1);
  }

  const now = String(page + 1).padStart(2, "0");
  const total = String(pageCount).padStart(2, "0");

  return (
    <section
      className="about-goals"
      id="about-welcome"
      aria-roledescription="карусель"
      aria-labelledby="about-welcome-title"
      onKeyDown={onKeyDown}
    >
      <GoalsDecor />
      <div className="layout-container">
        <h2 id="about-welcome-title" className="about-goals__title">
          Мы здесь, чтобы
        </h2>
        <div className="about-goals__viewport" ref={viewport}>
          {GOALS.map((goal, index) => (
            <article
              key={goal.id}
              className={`about-goals__card about-goals__card--${goal.tone}`}
              data-goal={goal.id}
            >
              <span className="about-goals__num" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{goal.title}</h3>
              <p>{goal.text}</p>
            </article>
          ))}
        </div>
        <div className="about-goals__bar">
          <p className="about-goals__count" aria-live="polite">
            <span className="about-goals__count-now">{now}</span>
            <span className="about-goals__count-all"> / {total}</span>
          </p>
          <div className="about-goals__dots" role="group" aria-label="Страницы">
            {Array.from({ length: pageCount }, (_, index) => (
              <button
                key={index}
                type="button"
                className="about-goals__dot"
                aria-label={`Страница ${index + 1}`}
                aria-current={index === page ? "true" : undefined}
                onClick={() => goToPage(index)}
              >
                <span />
              </button>
            ))}
          </div>
          <div className="about-goals__arrows">
            <button
              type="button"
              className={`about-goals__arrow ${atEnd ? "is-solid" : "is-line"}`}
              aria-label="Назад"
              onClick={() => goBy(-1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              className={`about-goals__arrow ${atEnd ? "is-line" : "is-solid"}`}
              aria-label="Дальше"
              onClick={() => goBy(1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

const AUDIENCES = [
  {
    id: "trainers",
    label: "Для тренеров",
    steps: [
      {
        title: "Не нужно собирать профиль с нуля",
        text: "Мы можем подготовить черновик по вашему открытому Instagram. Вы проверяете и дополняете информацию перед публикацией.",
      },
      {
        title: "Вы решаете, когда опубликовать страницу",
        text: "Проверьте черновик и внесите изменения. Страница появится в каталоге только после вашей публикации.",
      },
      {
        title: "Опыт и условия собраны в одном месте",
        text: "Специализации, подход, формат, стоимость и адреса занятий находятся на одной странице. Клиенту проще понять ваше предложение.",
      },
      {
        title: "Репутация остаётся с вами",
        text: "Отзывы и профессиональная история собираются вокруг вашего имени и сохраняются при смене места работы.",
      },
      {
        title: "Вы управляете своей страницей",
        text: "Можно дополнять и изменять информацию, а при необходимости скрыть профиль из каталога через личный кабинет.",
      },
      {
        title: "Размещение бесплатное",
        text: "Можно представить свою работу и быть в каталоге без оплаты размещения.",
      },
    ],
    action: { to: "/join/trainer", label: "Стать тренером" },
    note: "",
  },
  {
    id: "clients",
    label: "Для клиентов",
    steps: [
      {
        title: "Поиск по вашим условиям",
        text: "Выбирайте город, направление, формат занятий и стоимость. Подходящие тренеры и клубы собраны в одном каталоге.",
      },
      {
        title: "Профиль помогает понять специалиста",
        text: "Опыт, подход, условия занятий и отзывы собраны на одной странице. Так проще понять, подходит ли вам тренер.",
      },
      {
        title: "Сохраняйте подходящие варианты",
        text: "Добавляйте понравившиеся профили в избранное и возвращайтесь к ним позже из личного кабинета.",
      },
      {
        title: "Место занятий видно заранее",
        text: "На странице клуба указаны адрес, направления и контакты. Можно перейти к тренерам, которые работают в этом месте.",
      },
      {
        title: "Связывайтесь напрямую",
        text: "Напишите тренеру или клубу удобным способом и обсудите расписание, формат и стоимость занятий.",
      },
      {
        title: "Делитесь опытом занятий",
        text: "Оставьте отзыв о занятиях с тренером. Ваш опыт поможет другим людям при выборе специалиста.",
      },
    ],
    action: { to: "/categories", label: "Перейти в каталог" },
    note: "",
  },
  {
    id: "clubs",
    label: "Для клубов",
    steps: [
      {
        title: "Клуб можно найти по городу и направлению",
        text: "Пользователь может найти ваш клуб в каталоге по городу и направлению занятий.",
      },
      {
        title: "Информация о клубе на одной странице",
        text: "Название, адрес, направления, контакты и сайт собраны в одном месте. Клиенту проще понять, подходит ли ему клуб.",
      },
      {
        title: "Показывайте своих тренеров",
        text: "На странице клуба представлены работающие там тренеры. Клиент может познакомиться с их опытом и специализациями.",
      },
      {
        title: "Клиент может сразу связаться с клубом",
        text: "Позвонить, написать в Telegram или перейти на сайт клуба можно прямо со страницы.",
      },
      {
        title: "Вы обсуждаете условия напрямую",
        text: "Клуб обсуждает с клиентом расписание, стоимость, оплату и правила посещения без участия Trenio.",
      },
      {
        title: "Размещение бесплатное",
        text: "Представьте клуб, его направления и команду в каталоге без оплаты размещения.",
      },
    ],
    action: { to: "/join/club", label: "Добавить клуб" },
    note: "",
  },
] as const;

type AudienceId = (typeof AUDIENCES)[number]["id"];

function ValueDecor() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (reduce.matches) {
        scene.style.removeProperty("--value-shift");
        return;
      }
      const box = scene.getBoundingClientRect();
      const view = window.innerHeight || 1;
      const shift = box.top + box.height / 2 - view / 2;
      scene.style.setProperty("--value-shift", shift.toFixed(1));
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reduce.removeEventListener("change", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="about-value__scene" aria-hidden="true">
      <img className="about-value__mark about-value__mark--symbol" src="/brand/trenio-symbol-night.svg" alt="" width={56} height={56} style={manifestSpeed(-0.22)} />
      <img className="about-value__mark about-value__mark--symbol-b" src="/brand/trenio-symbol-night.svg" alt="" width={40} height={40} style={manifestSpeed(0.3)} />
      <img className="about-value__mark about-value__mark--word" src="/brand/trenio-wordmark-ink.svg" alt="" width={110} height={32} style={manifestSpeed(0.16)} />
      <img className="about-value__mark about-value__mark--word-b" src="/brand/trenio-wordmark-ink.svg" alt="" width={88} height={26} style={manifestSpeed(-0.28)} />
      <img className="about-value__mark about-value__mark--badge" src="/brand/trenio-mark-circle.svg" alt="" width={48} height={48} style={manifestSpeed(0.32)} />
      <img className="about-value__mark about-value__mark--badge-b" src="/brand/trenio-mark-circle.svg" alt="" width={34} height={34} style={manifestSpeed(-0.36)} />
      <span className="about-value__icon about-value__icon--search" style={manifestSpeed(-0.4)}>
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
      </span>
      <span className="about-value__icon about-value__icon--pin" style={manifestSpeed(0.46)}>
        <svg viewBox="0 0 24 24"><path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.4" /></svg>
      </span>
      <span className="about-value__icon about-value__icon--person" style={manifestSpeed(0.26)}>
        <svg viewBox="0 0 24 24"><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>
      </span>
      <span className="about-value__icon about-value__icon--eye" style={manifestSpeed(-0.16)}>
        <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
      </span>
    </div>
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
      <ValueDecor />
      <div className="layout-container">
        <div className="about-value__head">
          <h2 id="about-value-title" className="about-value__title">
            <span>Чем полезен</span>
            <img className="about-value__badge" src="/brand/trenio-mark-circle.svg" alt="" width={40} height={40} />
            <img className="about-value__word" src="/brand/trenio-wordmark-ink.svg" alt="Trenio" width={140} height={40} />
          </h2>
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
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <div className="about-value__foot">
            <Link className="about-btn about-btn--primary" to={current.action.to}>
              {current.action.label}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 6l6 6-6 6" />
              </svg>
            </Link>
            {current.note ? <p className="about-value__note">{current.note}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function manifestSpeed(value: number): CSSProperties {
  return { "--speed": String(value) } as CSSProperties;
}

function ManifestScene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (reduce.matches) {
        scene.style.removeProperty("--manifest-shift");
        return;
      }
      const box = scene.getBoundingClientRect();
      const view = window.innerHeight || 1;
      const shift = box.top + box.height / 2 - view / 2;
      scene.style.setProperty("--manifest-shift", shift.toFixed(1));
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reduce.removeEventListener("change", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="about-manifest__scene" aria-hidden="true">
      <img
        className="about-manifest__logo"
        src="/brand/trenio-by-dark.svg"
        alt=""
        width={594}
        height={139}
        style={manifestSpeed(0.08)}
      />
      <img className="about-manifest__mark about-manifest__mark--symbol" src="/brand/trenio-symbol-night.svg" alt="" width={80} height={80} style={manifestSpeed(-0.22)} />
      <img className="about-manifest__mark about-manifest__mark--symbol-b" src="/brand/trenio-symbol-white.svg" alt="" width={64} height={64} style={manifestSpeed(0.3)} />
      <img className="about-manifest__mark about-manifest__mark--symbol-c" src="/brand/trenio-symbol-night.svg" alt="" width={52} height={52} style={manifestSpeed(-0.14)} />
      <img className="about-manifest__mark about-manifest__mark--word" src="/brand/trenio-wordmark-white.svg" alt="" width={140} height={40} style={manifestSpeed(0.16)} />
      <img className="about-manifest__mark about-manifest__mark--word-b" src="/brand/trenio-wordmark-white.svg" alt="" width={110} height={32} style={manifestSpeed(-0.28)} />
      <img className="about-manifest__mark about-manifest__mark--badge" src="/brand/trenio-mark-circle-white.svg" alt="" width={72} height={72} style={manifestSpeed(0.32)} />
      <img className="about-manifest__mark about-manifest__mark--badge-b" src="/brand/trenio-mark-circle-white.svg" alt="" width={48} height={48} style={manifestSpeed(-0.36)} />
      <img className="about-manifest__mark about-manifest__mark--badge-c" src="/brand/trenio-mark-circle.svg" alt="" width={44} height={44} style={manifestSpeed(0.2)} />
      <span className="about-manifest__icon about-manifest__icon--search" style={manifestSpeed(-0.4)}>
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--search-b" style={manifestSpeed(0.24)}>
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--pin" style={manifestSpeed(0.46)}>
        <svg viewBox="0 0 24 24"><path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.4" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--pin-b" style={manifestSpeed(-0.18)}>
        <svg viewBox="0 0 24 24"><path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.4" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--person" style={manifestSpeed(0.26)}>
        <svg viewBox="0 0 24 24"><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--person-b" style={manifestSpeed(-0.34)}>
        <svg viewBox="0 0 24 24"><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--eye" style={manifestSpeed(-0.16)}>
        <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
      </span>
      <span className="about-manifest__icon about-manifest__icon--eye-b" style={manifestSpeed(0.38)}>
        <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
      </span>
    </div>
  );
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
          <ManifestScene />
          <div className="layout-container">
            <p>
              Мы создали Trenio, чтобы тренеров было проще найти, а их опыт и репутацию — проще увидеть.
              Тренеры показывают свою работу, клубы — свою команду, а клиенты выбирают, с кем и где
              заниматься.
            </p>
          </div>
        </section>

        <GoalsBlock />

        <ValueBlock />

        <ContactQuestion page="about" />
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
  background: var(--primary);
  padding-block: clamp(108px, 16vw, 188px);
  scroll-margin-top: var(--header-h, 96px);
  color: #fff;
}
.about-manifest__scene {
  position: absolute;
  inset: 0;
  pointer-events: none;
  user-select: none;
}
.about-manifest__logo,
.about-manifest__mark,
.about-manifest__icon {
  position: absolute;
  max-width: none;
  pointer-events: none;
  user-select: none;
}
.about-manifest__logo {
  left: 50%;
  top: 50%;
  width: 72vw;
  height: auto;
  transform: translate(-50%, -50%) translateY(calc(var(--manifest-shift, 0) * var(--speed, 0) * 1px));
  filter: brightness(0) invert(1);
  opacity: 0.05;
}
.about-manifest__mark,
.about-manifest__icon {
  transform: translateY(calc(var(--manifest-shift, 0) * var(--speed, 0) * 1px));
  opacity: 0.2;
}
.about-manifest__mark { height: auto; }
.about-manifest__mark--symbol { top: 4%; left: 2%; width: clamp(40px, 5vw, 72px); }
.about-manifest__mark--symbol-b { left: 5%; bottom: 16%; width: clamp(32px, 4vw, 52px); }
.about-manifest__mark--symbol-c { right: 16%; top: 20%; width: clamp(28px, 3.4vw, 44px); }
.about-manifest__mark--word { top: 5%; right: 3%; width: clamp(72px, 10vw, 128px); }
.about-manifest__mark--word-b { left: 7%; bottom: 5%; width: clamp(64px, 8vw, 104px); }
.about-manifest__mark--badge { right: 2%; bottom: 4%; width: clamp(36px, 4.4vw, 60px); }
.about-manifest__mark--badge-b { left: 30%; top: 5%; width: clamp(28px, 3.2vw, 44px); }
.about-manifest__mark--badge-c { right: 11%; bottom: 20%; width: clamp(26px, 3vw, 40px); }
.about-manifest__icon { color: #fff; }
.about-manifest__icon svg {
  display: block;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-manifest__icon--search { left: 6%; bottom: 8%; width: clamp(26px, 3.2vw, 40px); }
.about-manifest__icon--search-b { right: 7%; top: 30%; width: clamp(22px, 2.8vw, 34px); }
.about-manifest__icon--pin { left: 46%; top: 4%; width: clamp(22px, 2.8vw, 36px); }
.about-manifest__icon--pin-b { left: 14%; top: 18%; width: clamp(20px, 2.4vw, 32px); }
.about-manifest__icon--person { left: 18%; top: 7%; width: clamp(22px, 2.8vw, 36px); }
.about-manifest__icon--person-b { right: 22%; bottom: 7%; width: clamp(20px, 2.4vw, 32px); }
.about-manifest__icon--eye { right: 28%; bottom: 12%; width: clamp(22px, 2.6vw, 34px); }
.about-manifest__icon--eye-b { left: 38%; bottom: 5%; width: clamp(20px, 2.2vw, 28px); }
.about-manifest .layout-container { position: relative; z-index: 1; }
.about-manifest p {
  margin: 0;
  text-align: center;
  color: #fff;
  font-family: var(--blog-serif);
  font-size: calc(clamp(20px, 5.2vw, 26px) - 1px);
  font-weight: var(--fw-body);
  line-height: 1.28;
  letter-spacing: -0.02em;
}
@media (min-width: 768px) {
  .about-manifest p {
    font-size: calc(clamp(28px, 3.6vw, 48px) - 1px);
    line-height: 1.18;
  }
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
.about-goals {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  overflow: hidden;
  background: linear-gradient(135deg, var(--dark) 0%, #1f2937 60%, #2a1416 100%);
  color: #fff;
  padding-block: clamp(48px, 7vw, 88px);
  scroll-margin-top: var(--header-h, 96px);
}
.about-goals::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 85% 15%, rgba(var(--primary-rgb), 0.35), transparent 55%),
    radial-gradient(circle at 10% 90%, rgba(75, 240, 235, 0.18), transparent 50%);
  pointer-events: none;
}
.about-goals__scene {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  user-select: none;
}
.about-goals__mark,
.about-goals__icon {
  position: absolute;
  opacity: 0.28;
  pointer-events: none;
  user-select: none;
  transform: translateY(calc(var(--goals-shift, 0) * var(--speed, 0) * 1px));
}
.about-goals__mark { height: auto; }
.about-goals__mark--symbol { top: 6%; left: 46%; width: clamp(40px, 5vw, 68px); }
.about-goals__mark--symbol-b { right: 3%; top: 22%; width: clamp(32px, 4vw, 48px); }
.about-goals__mark--word { top: 6%; right: 3%; width: clamp(72px, 10vw, 124px); }
.about-goals__mark--word-b { left: 34%; bottom: 4%; width: clamp(64px, 8vw, 100px); }
.about-goals__mark--badge { left: 52%; bottom: 4%; width: clamp(32px, 4vw, 52px); }
.about-goals__mark--badge-b { right: 18%; top: 7%; width: clamp(26px, 3vw, 40px); }
.about-goals__icon { color: #fff; }
.about-goals__icon svg {
  display: block;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-goals__icon--search { left: 3%; top: 20%; width: clamp(26px, 3.2vw, 40px); }
.about-goals__icon--search-b { right: 3%; top: 20%; width: clamp(22px, 2.8vw, 34px); }
.about-goals__icon--pin { right: 14%; top: 5%; width: clamp(22px, 2.8vw, 36px); }
.about-goals__icon--pin-b { left: 62%; top: 7%; width: clamp(20px, 2.4vw, 32px); }
.about-goals__icon--person { left: 34%; top: 6%; width: clamp(22px, 2.8vw, 36px); }
.about-goals__icon--person-b { left: 22%; bottom: 4%; width: clamp(20px, 2.4vw, 32px); }
.about-goals__icon--eye { right: 28%; bottom: 5%; width: clamp(22px, 2.6vw, 34px); }
.about-goals__icon--eye-b { left: 8%; bottom: 4%; width: clamp(20px, 2.2vw, 28px); }
@media (max-width: 760px) {
  .about-goals__mark--word,
  .about-goals__mark--symbol,
  .about-goals__mark--symbol-b,
  .about-goals__mark--badge-b,
  .about-goals__icon--pin,
  .about-goals__icon--pin-b,
  .about-goals__icon--person,
  .about-goals__icon--search,
  .about-goals__icon--search-b {
    display: none;
  }
}
.about-goals .layout-container { position: relative; z-index: 1; }
.about-goals__title {
  margin: 0 0 clamp(22px, 3vw, 36px);
  color: #fff;
  font-size: clamp(30px, 8.8vw, 56px);
  font-weight: var(--fw-heading);
  letter-spacing: -0.04em;
  line-height: 1.05;
}
.about-goals__viewport {
  display: flex;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  scroll-behavior: smooth;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}
.about-goals__viewport::-webkit-scrollbar { display: none; }
.about-goals__card {
  display: flex;
  flex: 0 0 100%;
  flex-direction: column;
  align-items: flex-start;
  min-width: 100%;
  padding: 28px 24px 32px;
  scroll-snap-align: start;
  scroll-snap-stop: always;
  border-radius: var(--card-radius);
  text-align: left;
}
.about-goals__card--coral { background: var(--primary); color: #fff; }
.about-goals__card--paper { background: #fff; color: var(--dark); }
.about-goals__num {
  font-size: 14px;
  font-weight: var(--fw-ui);
  letter-spacing: 0.04em;
}
.about-goals__card--coral .about-goals__num { color: rgba(255, 255, 255, 0.75); }
.about-goals__card--paper .about-goals__num { color: var(--primary); }
.about-goals__card h3 {
  margin: 22px 0 0;
  font-size: clamp(26px, 3vw, 34px);
  font-weight: var(--fw-heading);
  letter-spacing: -0.03em;
  line-height: 1.12;
  text-wrap: balance;
}
.about-goals__card--coral h3 { color: #fff; }
.about-goals__card--paper h3 { color: var(--dark); }
.about-goals__card p {
  margin: 16px 0 0;
  max-width: 38em;
  font-size: 16px;
  font-weight: var(--fw-body);
  line-height: 1.55;
}
.about-goals__card--coral p { color: rgba(255, 255, 255, 0.9); }
.about-goals__card--paper p { color: var(--muted); }
.about-goals__bar {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-areas: "count arrows" "dots dots";
  align-items: center;
  gap: 0 12px;
  margin-top: clamp(18px, 2.5vw, 28px);
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}
.about-goals__count {
  grid-area: count;
  margin: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.about-goals__count-now { color: #fff; font-weight: var(--fw-title); }
.about-goals__count-all { color: rgba(255, 255, 255, 0.45); }
.about-goals__dots {
  grid-area: dots;
  display: flex;
  justify-content: center;
}
.about-goals__dot {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.about-goals__dot span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.28);
}
.about-goals__dot[aria-current="true"] span {
  width: 8px;
  height: 8px;
  background: var(--primary);
}
.about-goals__arrows { grid-area: arrows; display: flex; gap: 8px; }
.about-goals__arrow {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border-radius: 50%;
  cursor: pointer;
}
.about-goals__arrow svg {
  width: 20px;
  height: 20px;
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-goals__arrow.is-line {
  border: 1px solid rgba(255, 255, 255, 0.45);
  background: transparent;
  color: #fff;
}
.about-goals__arrow.is-solid {
  border: 1px solid #fff;
  background: #fff;
  color: var(--dark);
}
.about-goals__arrow:hover.is-line { border-color: #fff; }
.about-goals__arrow:hover.is-solid { background: #f3f4f6; }
.about-goals__arrow:focus-visible,
.about-goals__dot:focus-visible {
  outline: 3px solid rgba(255, 255, 255, 0.75);
  outline-offset: 3px;
}
.about-value {
  position: relative;
  overflow: hidden;
  background: var(--light-bg);
  padding-block: clamp(48px, 7vw, 88px);
  scroll-margin-top: var(--header-h, 96px);
}
.about-value__scene {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  user-select: none;
}
.about-value__mark,
.about-value__icon {
  position: absolute;
  opacity: 0.16;
  pointer-events: none;
  user-select: none;
  transform: translateY(calc(var(--value-shift, 0) * var(--speed, 0) * 1px));
}
.about-value__mark { height: auto; }
.about-value__mark--symbol { top: 6%; left: 3%; width: clamp(36px, 4.4vw, 60px); }
.about-value__mark--symbol-b { right: 4%; bottom: 8%; width: clamp(28px, 3.4vw, 44px); }
.about-value__mark--word { top: 7%; right: 4%; width: clamp(72px, 9vw, 120px); }
.about-value__mark--word-b { left: 5%; bottom: 6%; width: clamp(64px, 7vw, 96px); }
.about-value__mark--badge { right: 18%; top: 8%; width: clamp(28px, 3.4vw, 46px); }
.about-value__mark--badge-b { left: 22%; bottom: 5%; width: clamp(24px, 2.8vw, 36px); }
.about-value__icon { color: var(--dark); }
.about-value__icon svg {
  display: block;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-value__icon--search { left: 4%; top: 42%; width: clamp(22px, 2.6vw, 34px); }
.about-value__icon--pin { right: 5%; top: 36%; width: clamp(20px, 2.4vw, 30px); }
.about-value__icon--person { right: 2%; top: 48%; width: clamp(20px, 2.4vw, 30px); }
.about-value__icon--eye { right: 12%; bottom: 7%; width: clamp(18px, 2.2vw, 28px); }
.about-value .layout-container { position: relative; z-index: 1; }
.about-value__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 28px;
  margin-bottom: 28px;
}
.about-value__title {
  display: flex;
  align-items: center;
  gap: 0.28em;
  margin: 0;
  color: var(--dark);
  font-size: clamp(26px, 3vw, 40px);
  font-weight: var(--fw-heading);
  letter-spacing: -0.04em;
  line-height: 1;
}
.about-value__badge { display: block; width: 1.22em; height: 1.22em; flex: none; }
.about-value__word { display: block; width: auto; height: 1em; flex: none; transform: translateY(-0.11em); }
.about-value__tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
}
.about-value__tab {
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: #fff;
  color: var(--dark);
  box-shadow: 0 1px 2px rgba(var(--dark-rgb), 0.05);
  cursor: pointer;
  font: inherit;
  font-size: 15px;
  font-weight: var(--fw-title);
}
.about-value__tab[aria-selected="true"] {
  background: var(--primary);
  color: #fff;
  box-shadow: none;
}
.about-value__tab:hover:not([aria-selected="true"]) { color: var(--primary); }
.about-value__tab:focus-visible {
  outline: 3px solid rgba(var(--primary-rgb), 0.45);
  outline-offset: 3px;
}
.about-value__panel { margin-top: 18px; animation: about-value-in 0.35s ease; }
.about-value__steps {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}
.about-value__card {
  padding: 22px 22px 24px;
  border-radius: var(--card-radius);
  background: #fff;
  box-shadow: 0 10px 28px rgba(var(--dark-rgb), 0.04);
}
.about-value__num {
  display: block;
  margin-bottom: 12px;
  font-size: 13px;
  font-weight: var(--fw-ui);
  letter-spacing: 0.04em;
  color: #c5c8d0;
}
.about-value__card h3 {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: var(--fw-heading);
  letter-spacing: -0.03em;
  line-height: 1.25;
  color: var(--dark);
  text-align: left;
}
.about-value__card p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
.about-value__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-top: 22px;
}
.about-value__note {
  margin: 0;
  flex: 1 1 240px;
  color: #9aa1ab;
  font-size: 14px;
  line-height: 1.45;
}
@keyframes about-value-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
.about-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 48px; padding: 10px 22px; border-radius: 999px;
  font-size: 16px; font-weight: var(--fw-title); text-decoration: none;
  transition: background-color 0.35s ease, color 0.35s ease, transform 0.35s ease, box-shadow 0.35s ease;
}
.about-btn svg {
  width: 18px;
  height: 18px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-btn--primary { background: var(--primary); color: #fff; box-shadow: 0 12px 26px rgba(var(--primary-rgb), 0.28); }
.about-btn--primary:hover { background: var(--primary-dark); transform: translateY(-2px); }
.about-btn:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
@media (min-width: 768px) {
  .about-goals__viewport { gap: 20px; }
  .about-goals__card {
    flex-basis: calc((100% - 20px) / 2);
    min-width: calc((100% - 20px) / 2);
    min-height: 380px;
    padding: 36px 36px 40px;
  }
  .about-goals__card:nth-child(even) { scroll-snap-align: none; scroll-snap-stop: normal; }
  .about-goals__bar {
    grid-template-columns: 1fr auto 1fr;
    grid-template-areas: "count dots arrows";
    padding-top: 12px;
  }
  .about-goals__dots { justify-self: center; }
  .about-goals__arrows { justify-self: end; }
}
@media (max-width: 767px) {
  .about-hero {
    margin-top: calc(var(--header-h, 72px) * -1);
    padding-top: calc(var(--header-h, 72px) + 8px);
    padding-bottom: calc(92px + 76px + env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px)));
  }
  .about-scroll { bottom: calc(16px + 76px + env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px))); }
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
@media (prefers-reduced-motion: reduce) {
  .about-hero__media video { display: none; }
  .about-goals__viewport { scroll-behavior: auto; }
  .about-scroll { animation: none; }
  .about-value__panel { animation: none; }
  .about-value__card:hover { transform: none; }
  .about-btn:hover { transform: none; }
}
`;
