import { useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from "react";

type ShimmerPhotoProps = ImgHTMLAttributes<HTMLImageElement>;

export function ShimmerPhoto({ className, alt = "", src, onLoad, onError, ...rest }: ShimmerPhotoProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const node = ref.current;
    setReady(Boolean(node && node.complete && node.naturalWidth > 0));
  }, [src]);

  const pending = ready ? className : [className, "is-photo-pending"].filter(Boolean).join(" ");
  return (
    <span className="photo-frame">
      <img
        {...rest}
        ref={ref}
        className={pending || undefined}
        alt={alt}
        src={src}
        onLoad={(event) => {
          setReady(true);
          onLoad?.(event);
        }}
        onError={(event) => {
          setReady(true);
          onError?.(event);
        }}
      />
    </span>
  );
}

export function TrainerCardSkeleton() {
  return (
    <div className="trainer-card trainer-card--skeleton" aria-hidden="true">
      <div className="trainer-card__media trenio-shimmer" />
      <div className="trainer-card__body">
        <span className="skeleton-line trenio-shimmer" />
        <span className="skeleton-line skeleton-line--short trenio-shimmer" />
        <span className="skeleton-line skeleton-line--price trenio-shimmer" />
      </div>
    </div>
  );
}

export function FavoriteCardSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="favorites-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <TrainerCardSkeleton key={index} />
      ))}
    </div>
  );
}
