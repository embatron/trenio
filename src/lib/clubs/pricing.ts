/** List price of one month, in kopecks. 39 руб., no discount. Longer terms step down. */
export const CLUB_PROMO_MONTH_KOPECKS = 3900;

export const CLUB_PROMO_TERMS = [
  { months: 1, discountPercent: 0, label: "1 месяц" },
  { months: 3, discountPercent: 5, label: "3 месяца" },
  { months: 6, discountPercent: 10, label: "6 месяцев" },
  { months: 12, discountPercent: 20, label: "12 месяцев" },
] as const;

export type ClubPromoMonths = (typeof CLUB_PROMO_TERMS)[number]["months"];

export type ClubPromoQuote = {
  months: ClubPromoMonths;
  discountPercent: number;
  label: string;
  /** Full price with no discount. */
  list: number;
  /** What the club pays for the whole term. */
  total: number;
  /** total / months, in kopecks. */
  perMonth: number;
  save: number;
  gain: string;
};

/** Rubles for the pricing page. A whole sum has no kopecks. */
export function formatClubRub(kopecks: number) {
  const abs = Math.abs(Math.trunc(kopecks));
  const rub = Math.trunc(abs / 100);
  const kop = abs % 100;
  const grouped = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const body = kop === 0 ? `${grouped} руб.` : `${grouped},${String(kop).padStart(2, "0")} руб.`;
  return kopecks < 0 ? `−${body}` : body;
}

function gainLine(input: { discountPercent: number; list: number; total: number; save: number }) {
  if (input.discountPercent === 0) return "Без скидки";
  return `${formatClubRub(input.total)} вместо ${formatClubRub(input.list)} · −${formatClubRub(input.save)}`;
}

export function clubPromoQuote(months: ClubPromoMonths): ClubPromoQuote {
  const term = CLUB_PROMO_TERMS.find((item) => item.months === months);
  if (!term) throw new Error("unknown club promo term");
  const list = CLUB_PROMO_MONTH_KOPECKS * term.months;
  const total = Math.round((list * (100 - term.discountPercent)) / 100);
  const save = list - total;
  return {
    months: term.months,
    discountPercent: term.discountPercent,
    label: term.label,
    list,
    total,
    perMonth: Math.round(total / term.months),
    save,
    gain: gainLine({ discountPercent: term.discountPercent, list, total, save }),
  };
}

/** Short lines on the plan cards. The table below carries the detail. */
export const CLUB_CARD_BASE = [
  "Страница в каталоге, адрес и карта",
  "Абонементы и цены",
  "Фото, тренеры и отзывы",
  "Контакты, сообщения и запись",
] as const;

export const CLUB_CARD_PROMO = [
  "Всё из базового",
  "Видео и до 30 фото",
  "Акции и доска рекомендаций",
  "Тренеры клуба на общей карте",
  "Запись к тренеру приходит клубу",
  "Воронка заявок, не счётчик просмотров",
  "Форма, Telegram, сотрудники и CRM",
] as const;

/** `yes` and `no` render as a mark. A phrase is the paid plan's gain. */
export const CLUB_COMPARE: ReadonlyArray<{
  title: string;
  rows: ReadonlyArray<{ name: string; base: "yes" | "no"; promo: "yes" | "no" | string }>;
}> = [
  {
    title: "Страница",
    rows: [
      { name: "Каталог, адрес и карта", base: "yes", promo: "yes" },
      { name: "Абонементы и цены", base: "yes", promo: "yes" },
      { name: "Фото", base: "yes", promo: "Видео и до 30 снимков" },
      { name: "Отзывы", base: "yes", promo: "yes" },
      { name: "Акции на странице", base: "no", promo: "Оффер виден до звонка" },
      { name: "Доска рекомендаций", base: "no", promo: "Заявка уже с выбором" },
    ],
  },
  {
    title: "Тренеры",
    rows: [
      { name: "Список на странице клуба", base: "yes", promo: "yes" },
      { name: "Видеопрофиль", base: "no", promo: "Меньше пустых пробных" },
      { name: "Общая карта тренеров", base: "no", promo: "Находят тренера, заявка клубу" },
      { name: "Запись к выбранному тренеру", base: "no", promo: "Слот остаётся у клуба" },
    ],
  },
  {
    title: "Откуда заявка",
    rows: [
      { name: "Открыли расписание", base: "no", promo: "Дошли до времени или ушли" },
      { name: "Нажали на цены", base: "no", promo: "Сравнили абонемент или нет" },
      { name: "Начали и завершили запись", base: "no", promo: "Где заявка обрывается" },
      { name: "Направления", base: "no", promo: "Какую группу набирать" },
      { name: "Заявки по тренерам", base: "no", promo: "Кого ставить выше" },
      { name: "Филиалы", base: "no", promo: "Какая точка теряет людей" },
      { name: "Источник размещения", base: "no", promo: "Карточка, карта, тренер, акция" },
    ],
  },
  {
    title: "Команда",
    rows: [
      { name: "Контакты и переписка", base: "yes", promo: "yes" },
      { name: "Своя форма", base: "no", promo: "Филиал, возраст, время" },
      { name: "Telegram", base: "no", promo: "Заявка сразу в чат" },
      { name: "Сотрудники", base: "no", promo: "Свой вход, без пароля владельца" },
      { name: "CRM клуба", base: "no", promo: "Заявка в вашу систему" },
    ],
  },
];

export const CLUB_PRICING_FAQ = [
  {
    q: "Сколько стоит базовая страница клуба?",
    a: "Ничего. Базовый тариф — это страница, которая уже есть: каталог, фото, абонементы, тренеры, отзывы, контакты, сообщения и запись.",
  },
  {
    q: "Сколько стоит тариф «Продвижение»?",
    a: "Месяц без скидки — 39 руб. За 3 месяца скидка 5%: 111,15 руб. вместо 117 руб. За 6 месяцев — 10%: 210,60 руб. вместо 234 руб. За 12 месяцев — 20%: 374,40 руб. вместо 468 руб., это 31,20 руб. в месяц.",
  },
  {
    q: "Куда попадает запись к тренеру клуба?",
    a: "В кабинет клуба. Отдельная запись к тренеру с клубной карточки не уходит мимо клуба.",
  },
  {
    q: "Тариф — это оплата тренировки?",
    a: "Нет. Плата за продвижение страницы — 39 руб. в месяц, за год 31,20 руб. в месяц. Занятие клиент оплачивает клубу напрямую.",
  },
] as const;
