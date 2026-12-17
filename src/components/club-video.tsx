import { useEffect, useRef, useState } from "react";

import { I18nProvider } from "@videojs/react/i18n";
import "@videojs/react/i18n/locales/ru/register";
import "@videojs/react/video/skin.css";
import { Video, VideoPlayer, VideoSkin } from "@videojs/react/video";

/** Gallery player. Video.js draws the controls. The element mounts in the browser. */
export function ClubVideo({
  src,
  title,
  active = true,
  fill = false,
}: {
  src: string;
  title: string;
  active?: boolean;
  fill?: boolean;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!active) media.current?.pause();
  }, [active, src]);
  const type = src.toLowerCase().endsWith(".webm") ? "video/webm" : "video/mp4";
  if (!ready) return <span className={fill ? "club-video club-video--fill" : "club-video"} aria-hidden="true" />;
  return (
    <div className={fill ? "club-video club-video--fill" : "club-video"}>
      <I18nProvider locale="ru">
      <VideoPlayer key={src}>
        <VideoSkin
          className="club-video__skin"
          style={{
            width: "100%",
            height: fill ? "100%" : undefined,
            aspectRatio: fill ? "auto" : "16 / 9",
            ["--media-accent-color" as string]: "var(--primary)",
            ["--media-accent-text-color" as string]: "#fff",
          }}
        >
          <Video ref={media} playsInline preload="metadata" aria-label={title} fallback={null}>
            <source src={src} type={type} />
          </Video>
        </VideoSkin>
      </VideoPlayer>
      </I18nProvider>
    </div>
  );
}
