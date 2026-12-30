// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig, type LovableViteTanstackOptions } from "@lovable.dev/vite-tanstack-config";

import { messageLiveDev } from "./src/vite/message-live";
import { serveUploadFiles } from "./src/vite/serve-upload-files";


export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    router: {
      // Sync leaves dated copies next to real routes. The generator would
      // publish them, and one stale import takes down the whole client.
      routeFileIgnorePattern: "\\.sync-conflict-",
    },
  },
  // The VPS runs the same Nitro node server as the other sites. Without this,
  // the Lovable helper builds a Cloudflare worker.
  nitro: {
    preset: "node-server",
    serverDir: "./server",
    features: { websocket: true },
    output: {
      dir: "dist",
      serverDir: "dist/server",
      publicDir: "dist/client",
    },
    externals: {
      external: ["pdfjs-dist", "@napi-rs/canvas", "apn"],
    },
  } as Exclude<LovableViteTanstackOptions["nitro"], boolean | undefined>,
  vite: {
    ssr: {
      external: ["ip-location-api", "sharp", "tinify", "pdfjs-dist", "@napi-rs/canvas", "apn"],
    },
    plugins: [serveUploadFiles(), messageLiveDev()],
    // The client dependency scan follows server imports. Bundling the native
    // canvas addon fails the whole pre-bundle, and then every browser module
    // waits forever. These packages stay external, same as the SSR build.
    optimizeDeps: {
      exclude: [
        "@napi-rs/canvas",
        "sharp",
        "postgres",
        "drizzle-orm",
        "ip-location-api",
        "tinify",
        "web-push",
        "pdfjs-dist",
        "apn",
        "jose",
      ],
    },
    server: {
      // Apache listens on 80 and 8080. This dev server stays on 8081, and
      // trenio.local.conf proxies the public name, including the HMR socket.
      // Set VITE_DEV_ORIGIN only when that proxy is not in front.
      port: 8081,
      strictPort: true,
      allowedHosts: ["trenio.local", "localhost", "127.0.0.1"],
      // Import drafts, geo databases, and uploaded trainer photos are not
      // source. Watching them keeps tens of thousands of files in the dev
      // server and reloads the page whenever an import writes a file.
      // New photos are still served from disk by serveUploadFiles.
      watch: {
        ignored: [
          "**/data/**",
          "**/public/trainers/**",
          "**/dist/**",
          "**/mobile/**",
          "**/*.sync-conflict-*",
        ],
      },
      ...(process.env.VITE_DEV_ORIGIN
        ? { origin: process.env.VITE_DEV_ORIGIN }
        : {
            origin: "http://trenio.local",
            ws: {
              host: "trenio.local",
              protocol: "ws" as const,
              clientPort: 80,
            },
          }),
    },
  },
});
