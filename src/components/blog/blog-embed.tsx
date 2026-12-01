import { useEffect } from "react";

import { OutboundLink } from "@/components/blog/outbound-link";
import { tiktokEmbedSrc, youtubeEmbedSrc } from "@/lib/blog/document";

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

  if (type === "youtube") {
    const src = youtubeEmbedSrc(url);
    if (!src) return null;
    return (
      <figure className="blog-youtube">
        <iframe
          src={src}
          title="YouTube"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
        />
      </figure>
    );
  }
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
