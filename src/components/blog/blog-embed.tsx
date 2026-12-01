import { useEffect, useState } from "react";

import { OutboundLink } from "@/components/blog/outbound-link";
import { tiktokEmbedSrc, youtubeEmbedSrc, youtubeVideoId } from "@/lib/blog/document";

function loadEmbed(src: string, id: string) {
  document.getElementById(id)?.remove();
  return new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.id = id;
    script.async = true;
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.body.appendChild(script);
  });
}

export function BlogEmbed({
  type,
  url,
}: {
  type: "instagram" | "threads" | "youtube" | "tiktok";
  url: string;
}) {
  useEffect(() => {
    if (type === "instagram") {
      void loadEmbed("https://www.instagram.com/embed.js", "trenio-ig-embed").then(() => {
        const runtime = window as Window & { instgrm?: { Embeds?: { process?: () => void } } };
        runtime.instgrm?.Embeds?.process?.();
      });
    }
    if (type === "threads")
      void loadEmbed("https://www.threads.net/embed.js", "trenio-threads-embed");
  }, [type, url]);

  if (type === "youtube") return <BlogYoutube key={url} url={url} />;
  if (type === "tiktok") {
    const src = tiktokEmbedSrc(url);
    if (!src) return null;
    return (
      <figure className="blog-tiktok">
        <iframe
          src={src}
          title="TikTok"
          allow="fullscreen; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
        />
      </figure>
    );
  }
  if (type === "instagram") {
    return (
      <figure className="blog-embed blog-social">
        <blockquote
          className="instagram-media"
          data-instgrm-permalink={url}
          data-instgrm-version="14"
        >
          <OutboundLink href={url}>Смотреть в Instagram</OutboundLink>
        </blockquote>
      </figure>
    );
  }
  return (
    <figure className="blog-embed blog-social">
      <blockquote
        className="text-post-media"
        data-text-post-permalink={url}
        data-text-post-version="0"
      />
    </figure>
  );
}

function youtubeCovers(id: string) {
  return [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ];
}

function BlogYoutube({ url }: { url: string }) {
  const id = youtubeVideoId(url);
  const src = youtubeEmbedSrc(url);
  const covers = id ? youtubeCovers(id) : [];
  const [playing, setPlaying] = useState(false);
  const [cover, setCover] = useState(0);
  if (!src || !id) return null;
  if (playing) {
    return (
      <figure className="blog-youtube">
        <iframe
          src={`${src}?autoplay=1`}
          title="YouTube"
          contentEditable={false}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </figure>
    );
  }
  return (
    <figure className="blog-youtube">
      <button type="button" className="blog-youtube__open" aria-label="Смотреть ролик" onClick={() => setPlaying(true)}>
        <img
          src={covers[cover]}
          alt=""
          onError={() => setCover((index) => Math.min(index + 1, covers.length - 1))}
          onLoad={(event) => {
            if (event.currentTarget.naturalWidth < 200) {
              setCover((index) => Math.min(index + 1, covers.length - 1));
            }
          }}
        />
        <span className="blog-youtube__mark" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M8 5.5v13l11-6.5z" />
          </svg>
        </span>
      </button>
    </figure>
  );
}
