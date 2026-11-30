/**
 * Local blog fixtures for the laptop trainer `test-trener`.
 * Six published articles and two drafts. Re-running replaces only these ids.
 *
 *   npx tsx --env-file=.env scripts/seed-test-trener-blog.ts
 *
 * Photos are public Pexels images, stored like a cabinet upload.
 * Instagram, Threads, and YouTube blocks use real public posts.
 * This script refuses any database that is not on localhost.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { eq, inArray } from "drizzle-orm";

import { closeDb, getDb } from "../src/db/index.ts";
import { blogPosts } from "../src/db/schema/blog.ts";
import { trainerProfiles } from "../src/db/schema/trainer-profiles.ts";
import {
  blogDekFromDocument,
  blogImagePath,
  blogSlugFromTitle,
  parseBlogEmbed,
  sanitizeBlogDocument,
  type BlogBlock,
  type BlogDocument,
  type BlogImage,
} from "../src/lib/blog/document.ts";
import { captureBlogRevision } from "../src/lib/blog/revisions.ts";
import { replacePostTags, resolveBlogTags } from "../src/lib/blog/tag-catalog.ts";
import { writeImageSet } from "../src/lib/images/store.ts";

const CACHE = "/tmp/blog-mock";

const PHOTO_IDS = [
  1552242, 1229356, 1954524, 2294361, 4164761, 3837757, 416778, 949126, 1552106, 2261477,
  3253501, 3076509, 3757376, 4753986, 3838389, 4498606, 4720236, 6456300, 6550852, 7674482,
  1552103, 841130, 2827392, 2261482, 3490348, 416809, 931321, 3768916, 2294363, 414029,
  866023, 703012, 136405, 4162449, 6456140, 6551133, 7674484, 4944973, 4397840, 4761352,
  6550861, 6456301, 7675401, 4752861, 4944308, 3837465, 1886487, 1431282,
];

type Shot = BlogImage;

type Article = {
  id: string;
  title: string;
  status: "published" | "draft";
  at: string;
  tags: string[];
  instagram: string;
  threads: string;
  youtube: string;
  alts: string[];
  blocks: (shots: { inline: Shot; gallery: Shot[]; extra: Shot[] }) => BlogBlock[];
};

const ARTICLES: Article[] = [
  {
    id: "c0ffee00-0000-4000-8000-000000000001",
    title: "Первый месяц в тренажёрном зале",
    status: "published",
    at: "2026-10-04T11:00:00+03:00",
    tags: ["Тренажёрный зал", "С нуля", "Любителям"],
    instagram: "https://www.instagram.com/p/Da2wHSPjkB-/",
    threads: "https://www.threads.net/@laura.fitwoman/post/DEUWIYQswrN",
    youtube: "https://www.youtube.com/watch?v=DTt1SXSO5Is",
    alts: [
      "Человек с гантелями в зале",
      "Тренажёры в светлом зале",
      "Подход со свободным весом",
      "Разминка перед силовой",
      "Гантельный ряд",
      "Общий вид зала",
    ],
    blocks: ({ inline, gallery, extra }) => [
      p(
        "Первый месяц в зале нужен не для рекордов, а для того, чтобы тело запомнило движения. Если выходить три раза в неделю и каждый раз уходить с запасом сил, привычка появляется раньше, чем усталость.",
      ),
      p(
        "Я веду новичков в Минске именно так. Первые четыре недели мы не гонимся за весом на штанге и не копируем чужую программу из ролика. Задача проще: прийти, сделать понятные движения и захотеть вернуться.",
      ),
      h2("Что взять с собой"),
      ul([
        "Удобная обувь с плоской подошвой, в которой пятка не болтается.",
        "Бутылка воды. Полотенце в общем зале — не роскошь, а обычная вежливость.",
        "Блокнот или заметка в телефоне: упражнение, вес и сколько повторений получилось.",
        "Наушники, если зал шумный. Музыка не заменяет технику, но помогает не смотреть по сторонам.",
      ]),
      p(
        "Форма может быть любой, в которой не жарко и ничего не натирает. Дорогой комплект на первом месяце ничего не добавляет к приседу.",
      ),
      image(inline),
      h2("Как выглядит одно занятие"),
      ol([
        "Пять–восемь минут ходьбы или лёгкого вело, чтобы перестать быть холодным.",
        "Два круга без веса: присед до комфортной глубины, отжимание от скамьи или пола, тяга гантели к поясу.",
        "Основная часть: пять упражнений на всё тело, два–три подхода, восемь–двенадцать спокойных повторений.",
        "В конце — то, что зажато именно у вас: часто это грудной отдел и сгибатели бедра, а не «обязательная» растяжка всего подряд.",
      ]),
      p(
        "Между подходами я оставляю полторы–две минуты. Новичку кажется, что пауза слишком длинная. На самом деле в эту паузу дыхание возвращается, и следующий подход не разваливается.",
      ),
      quote(
        "Хорошая тренировка в первый месяц — та, после которой вы можете подняться по лестнице и вечером не ненавидите зал.",
      ),
      galleryBlock(gallery),
      h2("Чего я прошу не делать"),
      p(
        "Не ставить личный рекорд на второй неделе. Не тренировать одну и ту же мышцу каждый день, потому что «она ещё не болит». Крепатура — не линейка прогресса. И не сравнивать свой первый месяц с человеком, который снимает зал уже третий год.",
      ),
      p(
        "Если движение колется в суставе, а не устаёт в мышце, вес уменьшаем или меняем упражнение. Терпеть острую боль «ради техники» — плохая сделка.",
      ),
      galleryBlock(extra),
      p("Ниже — обычный зальный день, который я показываю тем, кто только выбирает, с чего начать. Это не ваша программа, это чужой пример, на который можно посмотреть."),
      ig("https://www.instagram.com/p/Da2wHSPjkB-/"),
      yt("https://www.youtube.com/watch?v=DTt1SXSO5Is"),
      th("https://www.threads.net/@laura.fitwoman/post/DEUWIYQswrN"),
      p(
        "К концу месяца у вас должна появиться своя короткая запись: какие веса уже спокойные, где всё ещё теряете равновесие и в какой день недели вы реально доходите до зала. С этой записи начинается второй месяц, а не с чужого списка «лучших упражнений».",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000002",
    title: "Присед со штангой: что проверить до первого подхода",
    status: "published",
    at: "2026-10-18T16:30:00+03:00",
    tags: ["Тренажёрный зал", "Техника"],
    instagram: "https://www.instagram.com/reel/C3XRQVjoL7r/",
    threads: "https://www.threads.net/@vivianarubyy/post/DB9YZkXSX4Q",
    youtube: "https://www.youtube.com/watch?v=bEv6CCg2BC8",
    alts: [
      "Штанга на стойке",
      "Присед в зале",
      "Ноги и обувь у блинов",
      "Гриф на уровне плеч",
      "Подход в силовой раме",
      "Стойка и помост",
    ],
    blocks: ({ inline, gallery }) => [
      p(
        "Присед со штангой не обязан быть первым упражнением в жизни. Сначала стоит проверить, как вы садитесь без грифа, и только потом решать, нужен ли вам сегодня этот снаряд.",
      ),
      p(
        "В зале я смотрю не на глубину «как в ролике», а на три простые вещи: стопы не отрываются, колени едут туда же, куда смотрят носки, поясница не складывается внизу. Если без штанги это уже плывёт, гриф ничего не исправит.",
      ),
      h2("Перед тем как снимать гриф"),
      ul([
        "Стойки выставлены так, чтобы снимать штангу небольшим шагом вверх, а не вставать на носки.",
        "Страховка или ограничители стоят чуть ниже вашей нижней точки, а не «где-нибудь».",
        "Блины одинаковые слева и справа. Это звучит смешно, пока однажды не окажется иначе.",
        "Обувь стоит всей подошвой. Мягкий беговой кроссовок с высокой пеной здесь мешает.",
      ]),
      image(inline),
      h2("Как я ставлю первый подход"),
      p(
        "Пустой гриф, пять медленных повторений. Потом ещё один такой же подход, если первый был кривой. Вес добавляю только когда нижняя точка повторяется, а не когда «уже не стыдно перед соседом».",
      ),
      p(
        { text: "Высокая " },
        { text: "постановка грифа на трапеции", bold: true },
        {
          text: " большинству новичков понятнее, чем низкая на заднюю дельту. Низкая имеет смысл, когда вы уже держите корпус и знаете, зачем наклоняетесь сильнее. В первый месяц я её почти не использую.",
        },
      ),
      quote(
        "Глубина, на которой вы ещё управляете коленями и спиной, и есть ваша рабочая глубина. Чужой параллельный присед можно оставить на потом.",
      ),
      galleryBlock(gallery),
      h3("Если внизу округляется спина"),
      p(
        "Сначала уменьшите амплитуду и вес, а не «дожимайте» повторение. Часто хватает более узкой постановки стоп или наоборот чуть шире — это проверяется за два пробных приседа, а не за месяц теории. Ящик или скамья позади колена дают понятную нижнюю точку, пока движение новое.",
      ),
      p("Ролик ниже разбирает присед подробно. Смотрите его как разбор, а не как норму веса, которую надо повторить завтра."),
      yt("https://www.youtube.com/watch?v=bEv6CCg2BC8"),
      ig("https://www.instagram.com/reel/C3XRQVjoL7r/"),
      th("https://www.threads.net/@vivianarubyy/post/DB9YZkXSX4Q"),
      p(
        "Запишите сегодняшние ощущения одной строкой: где упёрлись, какой вес был спокойным, что поправить в следующий раз. Через три недели эта строка полезнее, чем скриншот чужой тренировки ног.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000003",
    title: "Три тренировки в неделю, которые влезают в жизнь",
    status: "published",
    at: "2026-11-02T09:15:00+03:00",
    tags: ["Тренажёрный зал", "Любителям"],
    instagram: "https://www.instagram.com/p/DZ9NjmzIYdZ/",
    threads: "https://www.threads.net/@farmfitmomma/post/DF2kIMjpzVY",
    youtube: "https://www.youtube.com/watch?v=pm-mYQ7a3xM",
    alts: [
      "Зал в будний вечер",
      "Короткая тренировка с гантелями",
      "Скамья и гриф",
      "Кардиодорожка на разминке",
      "Свободные веса",
      "Человек после подхода",
    ],
    blocks: ({ inline, gallery }) => [
      p(
        "Три тренировки в неделю держатся лучше, чем план на шесть дней, который рассыпается в первую рабочую среду. Для зала этого ритма хватает, если каждое занятие собрано на всё тело, а не на одну «группу по календарю».",
      ),
      p(
        "Я раскладываю неделю так: понедельник, среда, суббота. Между силовой остаётся день, когда вы ходите, спите и живёте, а не доделываете вчерашний объём. Если среда срывается, перенос на четверг всё ещё оставляет субботу.",
      ),
      h2("Один и тот же каркас"),
      ol([
        "Присед или жим ногами — то, что сегодня колени переносят спокойно.",
        "Жим лёжа или отжимание, где лопатки остаются на месте.",
        "Тяга в наклоне, тяга блока или гантель к поясу.",
        "Петли или румынская тяга на заднюю поверхность бедра.",
        "Одно упражнение на руки или плечи, без отдельного «дня рук».",
      ]),
      p(
        "Два–три подхода. Повторений столько, чтобы последние два были трудными, а движение не разъезжалось. Это обычно восемь–двенадцать. Отдых — около двух минут на больших движениях и минута на коротких.",
      ),
      image(inline),
      quote(
        "Программа, которую вы делаете одиннадцать недель из двенадцати, обгоняет идеальную схему, которую вы открываете по воскресеньям.",
      ),
      galleryBlock(gallery),
      h2("Когда неделю ломает работа"),
      p(
        "Оставляйте каркас и выкидывайте украшения. Если есть сорок минут, делайте первые три упражнения и уходите. Если зал закрывается через полчаса, лучше два честных подхода, чем пять впопыхах. Пропущенный день не «отрабатывают» двойной тренировкой на следующий вечер.",
      ),
      p(
        "Вес прибавляю, когда все подходы во всех повторениях вышли чисто две тренировки подряд. Одна удачная сессия — ещё не повод вешать блины. Одна тяжёлая — не повод всё сбрасывать.",
      ),
      yt("https://www.youtube.com/watch?v=pm-mYQ7a3xM"),
      ig("https://www.instagram.com/p/DZ9NjmzIYdZ/"),
      th("https://www.threads.net/@farmfitmomma/post/DF2kIMjpzVY"),
      p(
        "Через месяц посмотрите не на зеркало, а на записи: стали ли те же движения спокойнее и доходите ли вы до третьего дня. Если да, неделя собрана. Если нет, упрощайте список, а не ищите более сложный сплит.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000004",
    title: "Что есть до зала и после",
    status: "published",
    at: "2026-11-09T13:40:00+03:00",
    tags: ["Тренажёрный зал", "Диета"],
    instagram: "https://www.instagram.com/p/DYZadKGAvsj/",
    threads: "https://www.threads.net/@vin_sant/post/DHwDCeXv9Bq",
    youtube: "https://www.youtube.com/watch?v=hRZ5MM6gmlE",
    alts: [
      "Перекус перед тренировкой",
      "Вода и полотенце",
      "Тарелка после зала",
      "Фрукты на кухне",
      "Обычный ужин",
      "Зал после работы",
    ],
    blocks: ({ inline, gallery, extra }) => [
      p(
        "Еда вокруг тренировки решает, дойдёте ли вы до последнего подхода, а не то, попадёт ли белок в «окно» с точностью до минуты. Голодный человек в зале экономит на технике. Переевший человек просто хочет лечь.",
      ),
      p(
        "Я не раздаю меню на неделю. Я спрашиваю, что человек и так ест в этот день, и двигаю тарелку ближе к залу или чуть дальше от него. Для большинства любителей этого достаточно.",
      ),
      h2("За полтора–три часа до зала"),
      ul([
        "Привычная еда, в которой есть и что-то плотное, и что-то углеводное: рис с курицей, омлет с хлебом, творог с фруктом.",
        "Не новый для желудка продукт «для спортивного результата». Зал — плохое место проверять экзотику.",
        "Вода заранее, а не литр залпом в раздевалке.",
      ]),
      p(
        "Если между работой и залом нет этих полутора часов, съешьте меньше и проще: йогурт, банан, бутерброд. Пустой желудок на тяжёлом приседе у многих заканчивается тошнотой, а не «лучшей сушкой».",
      ),
      image(inline),
      h2("После"),
      p(
        "Обычный ужин в ближайшие пару часов закрывает вопрос. Отдельный коктейль имеет смысл, когда нормальной еды вечером не будет: дорога, поздняя смена, нет кухни. Белок в тарелке важнее названия добавки.",
      ),
      quote(
        "Если вы стабильно едите три раза в день и спите, вам не нужен особый ритуал «закрытия окна». Нужна тарелка, до которой вы доходите.",
      ),
      galleryBlock(gallery),
      p(
        { text: "Всемирная организация здравоохранения пишет про регулярное движение проще, чем лента советов: " },
        {
          text: "взрослым нужна и обычная активность, и укрепление мышц",
          href: "https://www.who.int/news-room/fact-sheets/detail/physical-activity",
        },
        {
          text: ". Это не меню и не окно в тридцать минут. Это напоминание, что зал живёт рядом с остальным днём, а не вместо него.",
        },
      ),
      galleryBlock(extra),
      yt("https://www.youtube.com/watch?v=hRZ5MM6gmlE"),
      ig("https://www.instagram.com/p/DYZadKGAvsj/"),
      th("https://www.threads.net/@vin_sant/post/DHwDCeXv9Bq"),
      p(
        "Запишите два своих реальных приёма пищи в тренировочный день. Если оба существуют и после зала вы не доедаете печеньем от голода, питание вокруг тренировки уже рабочее. Дальше можно говорить о количестве, а не о новых правилах.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000005",
    title: "Поясница на силовой: когда продолжать",
    status: "published",
    at: "2026-11-16T18:05:00+03:00",
    tags: ["Тренажёрный зал", "Здоровье", "Суставы"],
    instagram: "https://www.instagram.com/p/DZPESj0jpfp/",
    threads: "https://www.threads.net/@luciavergarab/post/DGhLa37tNSW",
    youtube: "https://www.youtube.com/watch?v=wYREQkVtvEc",
    alts: [
      "Тяга и постановка спины",
      "Наклон с прямой спиной",
      "Гантели у ног",
      "Скамья для опоры",
      "Разминка спины",
      "Силовая рама",
    ],
    blocks: ({ inline, gallery }) => [
      p(
        "Тянущее ощущение в пояснице после нового движения и острая боль в одном и том же месте — разные истории. Первую часто разбирают техникой и объёмом. Вторую не закрывают фразой «потерпи, разогреется».",
      ),
      p(
        "Я не ставлю диагнозы в зале. Если боль стреляет в ногу, немеет стопа, человек не может разогнуться или симптом появился после удара, тренировка заканчивается и нужен врач. Ниже — только про ту усталость, при которой движение ещё ваше.",
      ),
      h2("Что я меняю в тот же день"),
      ul([
        "Убираю вес, на котором спина уже не держит положение, даже если «повторения ещё были».",
        "Ставлю тягу с опорой грудью или тягу блока вместо наклона, если наклон сегодня складывает поясницу.",
        "Оставляю присед до той глубины, где спина остаётся такой же, как вверху.",
        "Не добавляю «добивку» на разгибание поясницы, чтобы «закачать больное место».",
      ]),
      image(inline),
      quote(
        "Мышца может устать. Сустав и нерв не обязаны терпеть ради того, чтобы подход выглядел полным.",
      ),
      galleryBlock(gallery),
      h2("Как вернуться на следующей неделе"),
      p(
        "Один более лёгкий день, те же движения, меньше подходов. Если к концу недели обычная жизнь спокойная — сидеть, наклоняться за сумкой, спать — можно вернуть прежний вес не прыжком, а через промежуточный. Если жизнь всё ещё болит, зал подождёт дольше, чем один пропущенный вторник.",
      ),
      p(
        "Сон и обычная ходьба в эти дни делают больше, чем дополнительная «лечебная» тренировка вечером. Я прошу людей не проверять спину становой в тот же день, когда она уже напомнила о себе.",
      ),
      yt("https://www.youtube.com/watch?v=wYREQkVtvEc"),
      ig("https://www.instagram.com/p/DZPESj0jpfp/"),
      th("https://www.threads.net/@luciavergarab/post/DGhLa37tNSW"),
      p(
        "Напишите себе, какое именно движение отозвалось и на каком повторении. «Поясница после зала» слишком широко. «Румынская тяга, третий подход, восьмое повторение» уже можно обсуждать на следующей тренировке.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000006",
    title: "Своя программа вместо чужого ролика",
    status: "published",
    at: "2026-11-24T10:20:00+03:00",
    tags: ["Тренажёрный зал", "Персональные тренировки"],
    instagram: "https://www.instagram.com/p/DQjriHVjKHG/",
    threads: "https://www.threads.net/@willvargas___/post/DIO4P9gppRy",
    youtube: "https://www.youtube.com/watch?v=vcBig73ojpE",
    alts: [
      "Запись тренировки в блокноте",
      "Жим лёжа",
      "Гантели на полу",
      "Тренажёр для тяги",
      "Подход в кадре",
      "Зал и человек у стойки",
    ],
    blocks: ({ inline, gallery, extra }) => [
      p(
        "Чужой ролик полезен как разбор одного движения и бесполезен как ваша программа на понедельник. У автора другие годы в зале, другой сон и другая штанга. У вас есть свой вчерашний подход, и программа начинается с него.",
      ),
      p(
        "Когда человек приносит мне скриншот на двенадцать упражнений, я оставляю четыре–шесть и спрашиваю, что из этого он уже делал. Остальное не выбрасывается навсегда. Оно просто не помещается в час, после которого ещё надо доехать домой.",
      ),
      h2("Из чего состоит лист"),
      ol([
        "Два упражнения на ноги, одно из них — присед или его спокойная замена.",
        "Один жим и одна тяга. Этого хватает, чтобы не жить только грудью или только спиной.",
        "Одно короткое упражнение на то, что отстаёт лично у вас, а не у автора ролика.",
        "Строка веса и повторений. Без строки через две недели вы начнёте программу заново.",
      ]),
      image(inline),
      quote(
        "Программа — это то, что можно повторить в следующую среду, а не то, что красиво выглядит в сохранённых.",
      ),
      galleryBlock(gallery),
      h3("Как смотреть ролик, чтобы он не стал заданием"),
      p(
        "Остановите кадр на постановке стоп, хвате и том, куда едет гриф. Потом сделайте пустой подход сами. Если ваше тело повторяет картинку без боли, движение можно оставить кандидатом. Если нет, ролик остаётся кино, а в лист попадает упражнение, которое у вас уже получается.",
      ),
      p(
        { text: "Вес из видео не переносится. " },
        { text: "Ваш рабочий вес", bold: true },
        {
          text: " — тот, на котором сегодняшние повторения похожи друг на друга. Первое и последнее не обязаны быть одинаково лёгкими, но они обязаны быть одним и тем же движением.",
        },
      ),
      galleryBlock(extra),
      yt("https://www.youtube.com/watch?v=vcBig73ojpE"),
      ig("https://www.instagram.com/p/DQjriHVjKHG/"),
      th("https://www.threads.net/@willvargas___/post/DIO4P9gppRy"),
      p(
        "Соберите один лист на три ближайшие тренировки и не меняйте его из-за нового ролика в четверг. Через эти три раза будет видно, что оставить. До этого любая замена — просто новый черновик.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000007",
    title: "Разминка, с которой я начинаю каждую силовую",
    status: "draft",
    at: "2026-11-26T19:10:00+03:00",
    tags: ["Тренажёрный зал", "Техника"],
    instagram: "https://www.instagram.com/p/DeJdKOsC_94/",
    threads: "https://www.threads.net/@officialmothebeast/post/DFp-2f5olk0",
    youtube: "https://www.youtube.com/watch?v=v-mQm_droHg",
    alts: [
      "Лёгкое движение перед подходом",
      "Плечи и гриф",
      "Наклон без веса",
      "Пустой гриф",
      "Разминка ног",
      "Первый лёгкий подход",
    ],
    blocks: ({ inline, gallery }) => [
      p(
        "Разминка у меня занимает восемь–двенадцать минут и почти не меняется от недели к неделе. Она не заменяет тренировку и не должна вас утомить до первого рабочего подхода.",
      ),
      p(
        "Черновик я ещё сокращаю: хочу оставить только то, что человек реально делает в раздевалке и у стойки, без списка из двадцати пунктов «для мобильности всего».",
      ),
      h2("Порядок, который я не переставляю"),
      ol([
        "Три–пять минут обычного движения: дорожка, вело или быстрый шаг по залу.",
        "Десять приседов без веса и десять наклонов с руками на бёдрах, медленно.",
        "Десять лёгких отведений лопаток и пара кругов руками, без махов до боли.",
        "Два подхода первого упражнения с весом сильно ниже рабочего: сначала гриф или самые лёгкие гантели, потом середина.",
      ]),
      image(inline),
      quote("Если после разминки уже тяжело дышать, вы потренировались слишком рано."),
      galleryBlock(gallery),
      p(
        "Пенный ролик и долгая растяжка холодных мышц в этот список не входят. Кому-то они нравятся вечером дома. Перед тяжёлым жимом я лучше потрачу эти минуты на два пробных подхода, в которых видно, как сегодня двигается плечо.",
      ),
      yt("https://www.youtube.com/watch?v=v-mQm_droHg"),
      ig("https://www.instagram.com/p/DeJdKOsC_94/"),
      th("https://www.threads.net/@officialmothebeast/post/DFp-2f5olk0"),
      p(
        "Дальше допишу отдельно разминку для дня тяги и для дня жима. Сейчас здесь общий вход, с которого можно начинать любую из трёх тренировок недели.",
      ),
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000008",
    title: "Домашний день, если в зал сегодня не попасть",
    status: "draft",
    at: "2026-11-27T12:00:00+03:00",
    tags: ["Тренажёрный зал", "С нуля"],
    instagram: "https://www.instagram.com/reel/DXRzMnkiNzL/",
    threads: "https://www.threads.net/@thepetecataldo/post/DINHyU5I7yc",
    youtube: "https://www.youtube.com/watch?v=JW8OIG6IrVQ",
    alts: [
      "Упражнение без зала",
      "Упор лёжа дома",
      "Присед на месте",
      "Коврик на полу",
      "Пауза между кругами",
      "Короткое домашнее занятие",
    ],
    blocks: ({ inline, gallery }) => [
      p(
        "Пропущенный зал не обязан становиться пустым вечером. Двадцать минут дома сохраняют неделю, если не превращать их в наказание за то, что вы не доехали.",
      ),
      p(
        "Это черновик на те дни, когда зал закрыт, ребёнок не с кем или дорога встала. Он не заменяет штангу. Он не даёт вам права на следующий день сделать двойную тренировку «чтобы догнать».",
      ),
      h2("Двадцать минут без снарядов"),
      ol([
        "Минута спокойного шага на месте и десять кругов плечами.",
        "Присед до стула: три подхода по десять, садитесь и вставайте без падения.",
        "Отжимание от пола, стола или стены — то, где корпус не провисает. Три подхода, повторений столько, сколько чистых.",
        "Ягодичный мост на полу, три подхода по двенадцать, с короткой паузой вверху.",
        "Планка на предплечьях или с колен, три раза по двадцать–сорок секунд, пока поясница не складывается.",
      ]),
      image(inline),
      galleryBlock(gallery),
      quote("Домашний день удался, если завтра вы всё ещё хотите в зал, а не отсыпаетесь от героизма."),
      p(
        "Отдых между подходами — сколько нужно, чтобы следующий был таким же аккуратным. Таймер на тридцать секунд здесь никому ничего не доказывает. Если колено или поясница сегодня против, вычёркивайте пункт, а не геройствуйте на ковре.",
      ),
      yt("https://www.youtube.com/watch?v=JW8OIG6IrVQ"),
      ig("https://www.instagram.com/reel/DXRzMnkiNzL/"),
      th("https://www.threads.net/@thepetecataldo/post/DINHyU5I7yc"),
      p(
        "Допишу ещё вариант с одной гантелью или рюкзаком, когда черновик постоит пару дней. Пока здесь только пол, стул и стена — то, что есть в любой квартире.",
      ),
    ],
  },
];

function p(...spans: Array<string | { text: string; bold?: boolean; href?: string }>): BlogBlock {
  return {
    type: "paragraph",
    spans: spans.map((span) => (typeof span === "string" ? { text: span } : span)),
  };
}

function h2(text: string): BlogBlock {
  return { type: "heading", level: 2, spans: [{ text }] };
}

function h3(text: string): BlogBlock {
  return { type: "heading", level: 3, spans: [{ text }] };
}

function quote(text: string): BlogBlock {
  return { type: "quote", spans: [{ text }] };
}

function ul(items: string[]): BlogBlock {
  return { type: "list", ordered: false, items: items.map((text) => [{ text }]) };
}

function ol(items: string[]): BlogBlock {
  return { type: "list", ordered: true, items: items.map((text) => [{ text }]) };
}

function image(shot: Shot): BlogBlock {
  return { type: "image", src: shot.src, alt: shot.alt };
}

function galleryBlock(images: Shot[]): BlogBlock {
  return { type: "gallery", images };
}

function ig(url: string): BlogBlock {
  return { type: "instagram", url };
}

function yt(url: string): BlogBlock {
  return { type: "youtube", url };
}

function th(url: string): BlogBlock {
  return { type: "threads", url };
}

function assertLocalDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(raw).hostname;
  } catch {
    throw new Error("DATABASE_URL is not a URL");
  }
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error(`Refusing to write blog fixtures on ${host}`);
  }
}

async function photoFile(index: number) {
  const id = PHOTO_IDS[index];
  if (!id) throw new Error(`No photo at ${index}`);
  const file = path.join(CACHE, `${String(index).padStart(2, "0")}.jpg`);
  try {
    const stat = await readFile(file);
    if (stat.length > 20_000) return file;
  } catch {
    /* download */
  }
  await mkdir(CACHE, { recursive: true });
  const response = await fetch(
    `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1400`,
  );
  if (!response.ok) throw new Error(`Photo ${id} returned ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(file, bytes);
  return file;
}

async function storeShot(postId: string, file: string, alt: string): Promise<Shot> {
  const name = randomBytes(6).toString("hex");
  const stored = blogImagePath(postId, name);
  await writeImageSet(
    await readFile(file),
    path.join(process.cwd(), "public", stored),
    "attention",
    "later",
  );
  return { src: stored, alt };
}

function countBlocks(document: BlogDocument) {
  const counts = { image: 0, gallery: 0, instagram: 0, threads: 0, youtube: 0, text: 0 };
  for (const block of document.blocks) {
    if (block.type === "image") counts.image += 1;
    else if (block.type === "gallery") counts.gallery += 1;
    else if (block.type === "instagram") counts.instagram += 1;
    else if (block.type === "threads") counts.threads += 1;
    else if (block.type === "youtube") counts.youtube += 1;
    else counts.text += 1;
  }
  return counts;
}

async function main() {
  assertLocalDatabase();
  process.env.TINIFY_API_KEY = "";
  process.env.TINIFY_API_KEY_FALLBACK = "";

  const db = getDb();
  const [trainer] = await db
    .select({
      id: trainerProfiles.id,
      ownerUserId: trainerProfiles.ownerUserId,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.slug, "test-trener"))
    .limit(1);
  if (!trainer?.ownerUserId) throw new Error("test-trener has no owner on this database");
  if (trainer.status !== "published") {
    throw new Error(`test-trener is ${trainer.status}, fixtures expect a published card`);
  }

  const ids = ARTICLES.map((article) => article.id);
  await db.delete(blogPosts).where(inArray(blogPosts.id, ids));
  await Promise.all(
    ids.map((id) =>
      rm(path.join(process.cwd(), "public", "media", "blog", id), { recursive: true, force: true }),
    ),
  );

  let cursor = 0;
  const taken: string[] = [];
  for (const article of ARTICLES) {
    const files = [];
    for (let n = 0; n < 6; n += 1) files.push(await photoFile(cursor + n));
    cursor += 6;
    const shots = [];
    for (let n = 0; n < files.length; n += 1) {
      shots.push(await storeShot(article.id, files[n], article.alts[n] ?? "Фото к статье"));
    }
    const [cover, inline, ...rest] = shots;
    const twoGalleries = article.id.endsWith("1") || article.id.endsWith("4") || article.id.endsWith("6");
    const gallery = twoGalleries ? rest.slice(0, 2) : rest;
    const extra = twoGalleries ? rest.slice(2) : [];
    if (!cover || !inline || gallery.length < 2) throw new Error(`Photos short for ${article.title}`);

    const raw: BlogDocument = {
      version: 1,
      blocks: article.blocks({ inline, gallery, extra }),
    };
    const document = sanitizeBlogDocument(raw, article.id);
    const before = countBlocks(raw);
    const after = countBlocks(document);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error(
        `${article.title} lost blocks: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`,
      );
    }
    for (const block of document.blocks) {
      if (block.type !== "instagram" && block.type !== "threads" && block.type !== "youtube") continue;
      const parsed = parseBlogEmbed(block.url);
      if (!parsed || parsed.type !== block.type) {
        throw new Error(`${article.title} embed rejected: ${block.type} ${block.url}`);
      }
    }

    const title = article.title;
    const dek = blogDekFromDocument(document);
    const slug = blogSlugFromTitle(title);
    if (!slug) throw new Error(`Empty slug for ${title}`);
    if (taken.includes(slug)) throw new Error(`Slug collision ${slug}`);
    taken.push(slug);
    const when = new Date(article.at);
    const tags = await resolveBlogTags(article.tags, trainer.ownerUserId, article.id);
    const sport = tags.find((tag) => tag.kind === "sport" || tag.kind === "category");
    if (sport?.slug !== "trenazherka") {
      throw new Error(`${title} primary tag is ${sport?.slug ?? "missing"}`);
    }

    await db.insert(blogPosts).values({
      id: article.id,
      trainerProfileId: trainer.id,
      authorUserId: trainer.ownerUserId,
      categorySlug: "trenazherka",
      slug,
      title,
      dek,
      coverPath: cover.src,
      body: document,
      status: article.status,
      moderationNote: "",
      publishedAt: article.status === "published" ? when : null,
      createdAt: when,
      updatedAt: when,
    });
    await replacePostTags(article.id, tags);
    if (article.status === "published") {
      await captureBlogRevision(article.id, trainer.ownerUserId, "staff");
    }
    const pathName =
      article.status === "published" ? `/blog/trenazherka/${slug}` : `/me/blog/${article.id}`;
    console.info(
      `${article.status}\t${pathName}\tblocks ${document.blocks.length}\tgalleries ${after.gallery}`,
    );
  }
  console.info("test-trener blog fixtures are in the local database.");
  await closeDb();
}

main().catch(async (error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  await closeDb().catch(() => undefined);
  process.exit(1);
});
