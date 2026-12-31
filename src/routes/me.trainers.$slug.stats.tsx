import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";

import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import { getClubTrainerStatsFn, listClubTrainerStatsPeersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/trainers/$slug/stats")({
  loader: async ({ params }) => {
    try {
      const [data, peers] = await Promise.all([
        getClubTrainerStatsFn({ data: { slug: params.slug } }),
        listClubTrainerStatsPeersFn(),
      ]);
      return { ...data, peers };
    } catch (error) {
      if (error instanceof Response) throw error;
      throw notFound();
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.trainer.name ?? "Тренер"} · статистика · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: ClubTrainerStatsPage,
});

function ClubTrainerStatsPage() {
  const { trainer, pulse, peers } = Route.useLoaderData();
  const navigate = useNavigate();
  return (
    <section className="cabinet-card club-stats">
      <div className="club-stats__head">
        <div className="club-stats__who">
          <h2>Статистика</h2>
          <p className="cabinet-note">{trainer.name}</p>
        </div>
        {peers.length > 1 ? (
          <label className="club-stats__switch">
            <span>Тренер</span>
            <select
              value={trainer.slug}
              onChange={(event) => {
                void navigate({ to: "/me/trainers/$slug/stats", params: { slug: event.target.value } });
              }}
            >
              {peers.map((row) => (
                <option key={row.slug} value={row.slug}>{row.name}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <EntityPulse
        views={pulse}
        clicks={pulse.clicks}
        bookings={pulse.bookings}
      />
    </section>
  );
}
