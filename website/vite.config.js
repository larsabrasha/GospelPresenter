import { readFileSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { resolve } from "path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { imagetools } from "vite-imagetools";

const languages = ["en", "sv"];
const defaultLang = "en";

function loadTranslations() {
  const translations = {};
  for (const lang of languages) {
    const file = resolve(__dirname, `src/i18n/${lang}.json`);
    translations[lang] = JSON.parse(readFileSync(file, "utf-8"));
  }
  return translations;
}

// The big screen's first picture is in the HTML as English's (index.html); each language gets its own: its built
// file, or in dev its source.
const screenSource = (lang) => `/src/screenshots/screen_${lang}.webp`;

function injectTranslations(html, lang, translations, screens) {
  const t = translations[lang];

  // The hero's first big-screen picture in this language
  html = html.replaceAll(screens.en, screens[lang]);

  // Set lang attribute on <html>
  html = html.replace(/<html([^>]*) lang="[^"]*"/, `<html$1 lang="${lang}"`);

  // Replace {{key}} placeholders with translations
  html = html.replace(/\{\{(\w+)\}\}/g, (match, key) => t[key] ?? match);

  // Highlight active language link
  html = html.replace(
    /(<a [^>]*data-lang="([^"]+)"[^>]*class=")/g,
    (match, before, langAttr) => {
      return langAttr === lang ? `${before}font-bold text-sky-500 ` : match;
    },
  );

  return html;
}

function i18nPlugin() {
  let translations;
  let isBuild = false;
  // Each language's big-screen picture as built (/assets/screen_sv-….webp), found in generateBundle
  const builtScreens = {};

  return {
    name: "i18n-pages",

    configResolved(config) {
      translations = loadTranslations();
      isBuild = config.command === "build";
    },

    // Dev: serve root index.html for language paths
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (/^\/sv\/?$/.test(req.url)) {
          req.url = "/index.html";
        } else if (/^(\/sv)?\/features\/?$/.test(req.url)) {
          req.url = "/features.html";
        }
        next();
      });
    },

    // Inject translations into HTML
    // During dev: replace {{key}} with the correct language
    // During build: leave {{key}} intact for closeBundle to handle
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (isBuild) return html;
        const url = ctx.originalUrl || "";
        const lang = url.startsWith("/sv") ? "sv" : defaultLang;
        return injectTranslations(html, lang, translations, { en: screenSource("en"), [lang]: screenSource(lang) });
      },
    },

    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset") continue;
        const lang = file.originalFileNames?.map((name) => name.match(/screenshots\/screen_(\w+)\.webp$/)?.[1]).find(Boolean);
        if (lang) builtScreens[lang] = `/${file.fileName}`;
      }
    },

    // Build: generate all language versions from the built template
    // Each page in each language: index.html as / and /sv/, features.html as /features/ and /sv/features/.
    closeBundle() {
      const distDir = resolve(__dirname, "dist");
      for (const [file, path] of [["index.html", ""], ["features.html", "features"]]) {
        const template = readFileSync(resolve(distDir, file), "utf-8");
        // Without it every language's front page would open on English's big screen until the script runs.
        if (file === "index.html" && !(builtScreens.en && template.includes(builtScreens.en))) {
          throw new Error("index.html does not show the big screen's English picture the build swaps per language");
        }
        for (const lang of languages) {
          const dir = resolve(distDir, lang === defaultLang ? "" : lang, path);
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, "index.html"), injectTranslations(template, lang, translations, builtScreens));
        }
      }
      rmSync(resolve(distDir, "features.html"));
    },
  };
}

export default defineConfig({
  // imagetools: the smaller copies of the app's pictures for their srcset (src/hero.js), only where a width is asked
  // for; the pictures themselves (?url) are left as `pnpm screenshots` made them, not encoded again.
  plugins: [tailwindcss(), imagetools({ include: /^[^?]+\.webp\?(.*&)?w=/ }), i18nPlugin()],
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, "index.html"), features: resolve(__dirname, "features.html") },
    },
  },
  server: {
    allowedHosts: ["docstest.gospelpresenter.com"],
  },
});
