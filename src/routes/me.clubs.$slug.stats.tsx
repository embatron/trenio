import { createFileRoute, getRouteApi, notFound, useNavigate } from "@tanstack/react-router";

import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import { getOwnClubFn } from "@/lib/clubs/functions";
import { getClubPulseFn } from "@/lib/clubs/pulse";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/clubs/$slug/stats")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    const pulse = await getClubPulseFn({ data: { slug: club.slug } });
    return { club, pulse };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.club.name ?? "Клуб"} · статистика · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: ClubStatsPage,
});

function ClubStatsPage() {
  const { club, pulse } = Route.useLoaderData();
  const { clubs } = meRoute.useLoaderData();
  const navigate = useNavigate();
  return (
    <section className="cabinet-card club-stats">
      <div className="club-stats__head">
        <div className="club-stats__who">
          <h2>Статистика</h2>
          <p className="cabinet-note">{club.name}</p>
        </div>
        {clubs.length > 1 ? (
          <label className="club-stats__switch">
            <span>Клуб</span>
            <select
              value={club.slug}
              onChange={(event) => {
                void navigate({ to: "/me/clubs/$slug/stats", params: { slug: event.target.value } });
              }}
            >
              {clubs.map((row) => (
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
        clubContacts
      />
    </section>
  );
}
