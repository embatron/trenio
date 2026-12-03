from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

OUT = Path(__file__).resolve().parents[1] / "docs" / "assets" / "club-model"
OUT.mkdir(parents=True, exist_ok=True)

CORAL = "#F04B50"
CORAL_LIGHT = "#FFF1F1"
TEAL = "#138F91"
TEAL_LIGHT = "#EAF8F7"
DARK = "#17202B"
MUTED = "#667085"
BG = "#FAFBFC"
WHITE = "#FFFFFF"
AMBER = "#B7791F"
AMBER_LIGHT = "#FFF7E6"


def box(ax, xy, wh, title, lines=(), color=DARK, fill=WHITE, title_size=12, body_size=9):
    x, y = xy
    w, h = wh
    patch = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.012,rounding_size=0.018",
        linewidth=1.5, edgecolor=color, facecolor=fill,
    )
    ax.add_patch(patch)
    ax.text(x + w / 2, y + h * 0.68, title, ha="center", va="center", color=color,
            fontsize=title_size, fontweight="bold")
    if lines:
        ax.text(x + w / 2, y + h * 0.34, "\n".join(lines), ha="center", va="center",
                color=MUTED, fontsize=body_size, linespacing=1.35)
    return (x, y, w, h)


def arrow(ax, start, end, color=MUTED, text=None, rad=0.0, style="-|>"):
    p = FancyArrowPatch(start, end, arrowstyle=style, mutation_scale=13,
                        linewidth=1.35, color=color, connectionstyle=f"arc3,rad={rad}")
    ax.add_patch(p)
    if text:
        ax.text((start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + 0.018, text,
                ha="center", va="bottom", fontsize=8, color=color,
                bbox=dict(facecolor=BG, edgecolor="none", pad=1.5))


def canvas(title, subtitle):
    fig, ax = plt.subplots(figsize=(15, 9), dpi=150)
    fig.patch.set_facecolor(BG)
    ax.set_facecolor(BG)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.text(0.04, 0.95, title, fontsize=22, fontweight="bold", color=DARK, va="top")
    ax.text(0.04, 0.902, subtitle, fontsize=11, color=MUTED, va="top")
    return fig, ax


def save(fig, name):
    fig.savefig(OUT / name, bbox_inches="tight", facecolor=BG)
    plt.close(fig)


def target_model():
    fig, ax = canvas(
        "Trenio: тренер и клуб — независимые профили",
        "Общий каталоговый идентификатор · связь без владения · отдельные права и подтверждения",
    )
    box(ax, (0.37, 0.745), (0.26, 0.105), "catalog_profiles", ("id · kind · slug · status", "общие отзывы, избранное, сообщения, метрики"), DARK, "#F1F3F6")
    box(ax, (0.055, 0.48), (0.25, 0.16), "TrainerProfile", ("человек, спорт, личные контакты", "owner_user_id · claim"), CORAL, CORAL_LIGHT, 13)
    box(ax, (0.695, 0.48), (0.25, 0.16), "ClubBranch", ("конкретный адрес и локация", "контакты клуба · фото · часы"), TEAL, TEAL_LIGHT, 13)
    box(ax, (0.375, 0.48), (0.25, 0.16), "Affiliation", ("employee · contractor · resident", "pending → active → ended"), AMBER, AMBER_LIGHT, 13)
    box(ax, (0.72, 0.745), (0.22, 0.105), "Organization / Brand", ("необязательная сеть", "шаблоны и права"), TEAL, TEAL_LIGHT)
    box(ax, (0.72, 0.235), (0.22, 0.115), "Program / Offering", ("детский бокс, йога", "аудитория · цена · расписание"), TEAL, TEAL_LIGHT, 12)
    box(ax, (0.055, 0.745), (0.25, 0.105), "Account + Membership", ("один человек · много рабочих мест", "owner · manager · editor · reception"), DARK, "#F1F3F6", 12)
    box(ax, (0.375, 0.235), (0.25, 0.115), "ClaimRequest", ("claim профиля или клуба", "доказательство · решение · журнал"), DARK, WHITE, 12)
    box(ax, (0.055, 0.235), (0.25, 0.115), "ContactPoint", ("канал · владелец · видимость", "verified_at · источник"), CORAL, CORAL_LIGHT, 12)

    arrow(ax, (0.18, 0.745), (0.18, 0.645), CORAL, "владеет своей карточкой")
    arrow(ax, (0.43, 0.798), (0.37, 0.64), DARK)
    arrow(ax, (0.63, 0.798), (0.695, 0.64), DARK)
    arrow(ax, (0.82, 0.745), (0.82, 0.645), TEAL, "0…N филиалов")
    arrow(ax, (0.82, 0.48), (0.82, 0.355), TEAL, "1…N программ")
    arrow(ax, (0.305, 0.56), (0.375, 0.56), AMBER, "многие ко многим")
    arrow(ax, (0.625, 0.56), (0.695, 0.56), AMBER)
    arrow(ax, (0.50, 0.745), (0.50, 0.645), DARK)
    arrow(ax, (0.43, 0.48), (0.43, 0.355), MUTED, "кто подтвердил")
    arrow(ax, (0.18, 0.48), (0.18, 0.355), CORAL, "каналы не смешиваем")
    ax.text(0.5, 0.12,
            "Инвариант: клуб не владеет тренером. Удаление связи не удаляет ни тренера, ни клуб, ни их исторические диалоги.",
            ha="center", fontsize=12, color=DARK, fontweight="bold")
    ax.text(0.5, 0.075,
            "Секция без собственного помещения — Program внутри локации; секция со своим адресом — ClubBranch.",
            ha="center", fontsize=10, color=MUTED)
    save(fig, "target-domain-model.png")


def affiliation_flow():
    fig, ax = canvas(
        "Клуб и аффилиация: от заявки до публикации",
        "Публичность, подтверждение аккаунта и подтверждение связи — три независимых решения",
    )
    box(ax, (0.045, 0.68), (0.18, 0.14), "1. Источник", ("self-serve · ссылка клуба", "staff · сеть · тренер · пользователь"), TEAL, TEAL_LIGHT)
    box(ax, (0.285, 0.68), (0.18, 0.14), "2. Дедупликация", ("название + город + адрес", "телефон + сайт + координаты"), DARK, WHITE)
    box(ax, (0.525, 0.68), (0.18, 0.14), "3. Черновик", ("филиал + программы", "источник каждого поля"), DARK, WHITE)
    box(ax, (0.765, 0.68), (0.18, 0.14), "4. Claim", ("представитель и контакт", "owner / manager"), AMBER, AMBER_LIGHT)
    arrow(ax, (0.225, 0.75), (0.285, 0.75), TEAL)
    arrow(ax, (0.465, 0.75), (0.525, 0.75), TEAL)
    arrow(ax, (0.705, 0.75), (0.765, 0.75), AMBER)

    box(ax, (0.765, 0.43), (0.18, 0.13), "5. Публикация", ("preview · проверка", "опубликовать / скрыть"), TEAL, TEAL_LIGHT)
    arrow(ax, (0.855, 0.68), (0.855, 0.565), TEAL)

    box(ax, (0.055, 0.39), (0.20, 0.14), "Запрос связи", ("клуб нашёл тренера", "или тренер указал клуб"), AMBER, AMBER_LIGHT)
    box(ax, (0.32, 0.39), (0.20, 0.14), "pending_*", ("ждём вторую сторону", "в публичном roster не показываем"), AMBER, AMBER_LIGHT)
    box(ax, (0.585, 0.39), (0.20, 0.14), "active", ("тип · период · CTA", "обе стороны видят журнал"), TEAL, TEAL_LIGHT)
    arrow(ax, (0.255, 0.46), (0.32, 0.46), AMBER)
    arrow(ax, (0.52, 0.46), (0.585, 0.46), TEAL, "подтверждение")
    arrow(ax, (0.685, 0.53), (0.765, 0.49), TEAL, "отображение в клубе")

    box(ax, (0.32, 0.16), (0.20, 0.105), "rejected", ("причина · можно повторить", "не публично"), DARK, "#F1F3F6", 11)
    box(ax, (0.585, 0.16), (0.20, 0.105), "ended", ("дата ухода · история сохранена", "личные сообщения не передаются"), DARK, "#F1F3F6", 11)
    arrow(ax, (0.42, 0.39), (0.42, 0.27), MUTED, "отказ")
    arrow(ax, (0.685, 0.39), (0.685, 0.27), MUTED, "уход / конец работы")

    ax.text(0.5, 0.075, "CTA: лично тренеру · на ресепшен клуба · выбор пользователю",
            ha="center", fontsize=12, color=DARK, fontweight="bold")
    save(fig, "club-affiliation-flow.png")


if __name__ == "__main__":
    target_model()
    affiliation_flow()
    print(OUT)
