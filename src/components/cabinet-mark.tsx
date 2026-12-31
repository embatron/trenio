import { FAVORITE_BOOKMARK } from "@/components/favorite-mark";
import { MESSAGE_ENVELOPE } from "@/components/messages/direct-mark";

const ICONS = {
  overview: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  stats: "M4 19V5M4 19h16M8 15l3.5-4 3 2.5L19 8",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  trainers: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  reviews: "M5 6h14v9H8l-3 3V6z",
  accounts: "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01",
  profile: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  verified: "M20 6 9 17l-5-5",
  favorites: FAVORITE_BOOKMARK,
  likes: "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
  bookings: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  finance: "M4 5h16v14H4zM4 9h16M8 13h5",
  messages: MESSAGE_ENVELOPE,
  contacts: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM9 8h6M9 12h6M9 16h4",
  site: "M6 3h8l5 5v13H6zM14 3v5h5M8 13h8M8 17h5",
  edit: "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z",
  blog: "M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8 13h8M8 17h5",
  join: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M16 11h6",
  club: "M4 21h16M6 21V8l6-4 6 4v13M10 21v-5h4v5",
  place: "M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z",
} as const;

export type CabinetIcon = keyof typeof ICONS;

/** The same line mark used by cabinet sidebars and the phone site menu. */
export function CabinetMark({ icon, className }: { icon: CabinetIcon; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[icon]} />
      {icon === "place" ? <circle cx="12" cy="9" r="2.4" /> : null}
    </svg>
  );
}
