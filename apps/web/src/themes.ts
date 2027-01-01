import { backgroundCss, backgroundOf, slideStyle, textStyleCss, type Css, type SlideKind, type Theme } from '@gp/core';
import blueBackdrop from './assets/backdrops/blue.jpg';
import { t, type TextKey } from './i18n.ts';

/**
 * Where this app serves each built-in theme asset: bundled, so it works offline. Blått's picture is a 1920×1080
 * screenshot by Chromium of `radial-gradient(60% 55% at 30% 18%, rgba(56, 189, 248, 0.55), transparent 70%),
 * radial-gradient(50% 45% at 78% 30%, rgba(129, 140, 248, 0.45), transparent 70%), radial-gradient(70% 60% at 55% 110%,
 * rgba(14, 116, 144, 0.6), transparent 70%), linear-gradient(160deg, #0b1f3a, #071226 60%, #050b18)`, as JPEG.
 */
const ASSETS: Record<string, string> = { 'backdrops/blue': blueBackdrop };

/** The built-in themes' names and descriptions in the page's language; the core keeps the Swedish. */
const TEXTS: Record<string, { name: TextKey; description: TextKey }> = {
  classic: { name: 'theme.classic', description: 'theme.classicDescription' },
  light: { name: 'theme.light', description: 'theme.lightDescription' },
  blue: { name: 'theme.blue', description: 'theme.blueDescription' },
  terminal: { name: 'theme.terminal', description: 'theme.terminalDescription' },
};

export function themeName(theme: Theme): string {
  const texts = TEXTS[theme.id];
  return texts ? t(texts.name) : theme.name;
}

export function themeDescription(theme: Theme): string {
  const texts = TEXTS[theme.id];
  return texts ? t(texts.description) : theme.description;
}

function assetUrl(asset: string): string | null {
  return ASSETS[asset] ?? null;
}

/** The stage's background for a slide kind. */
export function stageCss(theme: Theme, kind: SlideKind): Css {
  return backgroundCss(backgroundOf(theme, kind), assetUrl);
}

export function mainCss(theme: Theme, kind: 'song' | 'bible'): Css {
  return textStyleCss(slideStyle(theme, kind).main);
}

/** Whether a colour is nearer white than black, in any way CSS can write one: drawn, and read back. White where it cannot be. */
export function isLight(color: string): boolean {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return true;
  ctx.fillStyle = '#fff';
  ctx.fillStyle = color; // one that is no colour leaves it white
  ctx.fillRect(0, 0, 1, 1);
  const [r = 255, g = 255, b = 255] = ctx.getImageData(0, 0, 1, 1).data;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 127;
}

export function creditsCss(theme: Theme, kind: 'song' | 'bible'): Css {
  return textStyleCss(slideStyle(theme, kind).credits);
}
