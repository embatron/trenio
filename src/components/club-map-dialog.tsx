import { useEffect, useState, type ComponentType } from "react";

import type { TrainerMapPoint } from "@/components/trainer-address-map-view";

const CSS = `
.club-map-layer { position: fixed; inset: 0; z-index: 420; display: grid; place-items: center; overflow: auto; padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); background: rgba(var(--dark-rgb), 0.45); }
.club-map-card { position: relative; display: grid; gap: 14px; width: min(640px, 100%); padding: 16px; border-radius: var(--card-radius); background: var(--white); box-shadow: 0 18px 48px rgba(var(--dark-rgb), 0.18); }
.club-map-card h2 { margin: 0; padding-right: 40px; color: var(--dark); font-size: 18px; overflow-wrap: anywhere; }
.club-map-card__close { position: absolute; top: 8px; right: 8px; z-index: 2; width: 44px; height: 44px; min-width: 44px; padding: 0; border: 0; border-radius: 999px; background: var(--white); color: var(--dark); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.club-map-card__close svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-map-card__close:hover { color: var(--primary); }
.club-map-card__canvas { position: relative; height: 320px; overflow: hidden; border-radius: var(--radius-control); background: var(--neutral-bg); }
.club-map-card__canvas .trainer-address__map { width: 100%; height: 100%; }
.club-map-card__canvas iframe { width: 100%; height: 100%; border: 0; }
.club-map-card__wait { display: grid; place-items: center; height: 100%; margin: 0; color: var(--muted); font-size: 14px; }
.club-map-card > button:not(.club-map-card__close) { justify-self: start; min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; }
@media (max-width: 640px) {
  .club-map-card__canvas { height: min(320px, 52vh); }
}
`;

export function ClubMapDialog({
  label,
  lat,
  lng,
  onClose,
}: {
  label: string;
  lat: number | null;
  lng: number | null;
  onClose: () => void;
}) {
  const [View, setView] = useState<ComponentType<{
    points: TrainerMapPoint[];
    activeLat: number;
    activeLng: number;
    onUnavailable?: () => void;
  }> | null>(null);
  const [failed, setFailed] = useState(lat == null || lng == null);
  useEffect(() => {
    if (lat == null || lng == null) return;
    let cancelled = false;
    void import("@/components/trainer-address-map-view")
      .then((mod) => {
        if (!cancelled) setView(() => mod.TrainerAddressMapView);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);
  const query = encodeURIComponent(label);
  return (
    <div className="club-map-layer" onClick={onClose}>
      <style>{CSS}</style>
      <div
        className="club-map-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-map-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="club-map-title">{label}</h2>
        <button type="button" className="club-map-card__close" aria-label="Закрыть" autoFocus onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <div className="club-map-card__canvas">
          {lat != null && lng != null && View && !failed ? (
            <View
              points={[{ lat, lng, label }]}
              activeLat={lat}
              activeLng={lng}
              onUnavailable={() => setFailed(true)}
            />
          ) : failed ? (
            <iframe title="Яндекс Карты" src={`https://yandex.by/map-widget/v1/?text=${query}&z=16`} />
          ) : (
            <p className="club-map-card__wait">Загрузка карты</p>
          )}
        </div>
        <button type="button" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
