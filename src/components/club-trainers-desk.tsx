import { ClubTrainerEditor, CLUB_TRAINER_CSS } from "@/components/club-trainers";
import { ClubOwnedTrainerTable, ClubTrainerAddLink } from "@/components/club-trainer-pages";
import { clubMayWrite, type ClubWriter } from "@/lib/clubs/entity";
import type { ClubOwnedTrainer } from "@/lib/clubs/owned-trainers";
import type { ClubTableStats } from "@/lib/clubs/pulse";

/** Who stands on this club page, and the cards this club keeps. */
export function ClubTrainersDesk({
  slug,
  owned,
  writer,
  staff,
  stats,
}: {
  slug: string;
  owned: ClubOwnedTrainer[];
  writer: ClubWriter;
  staff: boolean;
  stats?: ClubTableStats[];
}) {
  const mayWrite = clubMayWrite(writer, "trainers");
  const home = staff ? "admin" : "me";
  return (
    <section className="cabinet-card">
      <style dangerouslySetInnerHTML={{ __html: CLUB_TRAINER_CSS }} />
      <h2 className="club-list__title">
        <span>Тренеры клуба</span>
        {mayWrite ? <ClubTrainerAddLink home={home} slug={slug} compact /> : null}
      </h2>
      {mayWrite ? (
        <>
          {owned.length === 0 ? (
            <p className="cabinet-empty">Пока никого нет. Добавьте первого тренера.</p>
          ) : (
            <ClubOwnedTrainerTable home={home} clubSlug={slug} rows={owned} stats={stats} />
          )}
          <ClubTrainerEditor slug={slug} staff={staff} />
        </>
      ) : null}
    </section>
  );
}
