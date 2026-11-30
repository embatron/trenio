import { useState } from "react";

import type { BlogGalleryLayout, BlogImage } from "@/lib/blog/document";

function StepIcon({ direction }: { direction: "prev" | "next" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={direction === "prev" ? "M15 5 8 12l7 7" : "m9 5 7 7-7 7"} />
    </svg>
  );
}

function BlogSlider({ images }: { images: BlogImage[] }) {
  const [index, setIndex] = useState(0);
  const current = images[index] ?? images[0];
  if (!current) return null;
  const step = (delta: number) => {
    setIndex((value) => (value + delta + images.length) % images.length);
  };
  return (
    <div className="blog-slider">
      <img src={current.src} alt={current.alt} />
      <button type="button" aria-label="Предыдущее фото" onClick={() => step(-1)}>
        <StepIcon direction="prev" />
      </button>
      <button type="button" aria-label="Следующее фото" onClick={() => step(1)}>
        <StepIcon direction="next" />
      </button>
    </div>
  );
}

export function BlogFigures({
  layout,
  images,
}: {
  layout: BlogGalleryLayout;
  images: BlogImage[];
}) {
  if (images.length === 0) return null;
  if (images.length === 1) {
    return (
      <figure className="blog-figure">
        <img src={images[0].src} alt={images[0].alt} />
      </figure>
    );
  }
  if (layout === "slider") return <BlogSlider images={images} />;
  return (
    <div className="blog-gallery" data-count={String(images.length)}>
      {images.map((image, index) => (
        <figure key={`${image.src}-${index}`} className="blog-gallery__cell">
          <img src={image.src} alt={image.alt} />
        </figure>
      ))}
    </div>
  );
}
