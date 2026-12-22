import { ClubTrainerEditor, CLUB_TRAINER_CSS } from "@/components/club-trainers";
import { ClubOwnedTrainerTable, ClubTrainerAddLink } from "@/components/club-trainer-pages";
import { clubMayWrite, type ClubWriter } from "@/lib/clubs/entity";
import type { ClubOwnedTrainer } from "@/lib/clubs/owned-trainers";
import type { ClubTrainerCard } from "@/lib/clubs/trainers";

/** Who stands on this club page, and the cards this club keeps. */
export function ClubTrainersDesk({
  slug,
  trainers,
  owned,
  writer,
  staff,
}: {
  slug: string;
  trainers: ClubTrainerCard[];
  owned: ClubOwnedTrainer[];
  writer: ClubWriter;
  staff: boolean;
}) {
  const mayWrite = clubMayWrite(writer, "trainers");
  const home = staff ? "admin" : "me";
  return (
    <section className="cabinet-card">
      <style dangerouslySetInnerHTML={{ __html: CLUB_TRAINER_CSS }} />
      <h2>Тренеры клуба</h2>
      <p className="cabinet-note">
        «Тренер от клуба» заведён этим клубом. «Самостоятельный тренер» ведёт свою карточку и только
        указан на странице. С публичной страницы клуба тренеру написать нельзя: на карточке остаётся «Записаться», и она открывает диалог с клубом.
      </p>
      {mayWrite ? (
        <>
          <ClubTrainerAddLink home={home} slug={slug} />
          {owned.length === 0 ? (
            <p className="cabinet-empty">Пока никого нет. Добавьте первого тренера.</p>
          ) : (
            <ClubOwnedTrainerTable home={home} clubSlug={slug} rows={owned} />
          )}
          <ClubTrainerEditor slug={slug} trainers={trainers} staff={staff} />
        </>
      ) : (
        <p className="cabinet-note">Тренеров ведёт владелец или менеджер клуба.</p>
      )}
    </section>
  );
}
