import { makeZip } from '@gp/core';

// Saving library files on this device (Lars, 2026-11-04): one as itself, several as one zip, as Safari on a phone
// takes one download well and asks again for each of many.

export interface DownloadFile {
  name: string;
  data: Uint8Array;
  type: string;
}

/** Hands `blob` to the browser to save as `name`. */
export function saveBlob(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/**
 * A name as an entry of a zip: an item's name is anyone's text, so a path separator becomes `_`, as does each leading
 * dot (no `..`, no hidden file), control characters are dropped, and a name with nothing left is `_`.
 */
function entryName(name: string): string {
  const printable = [...name].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join('');
  return printable.replace(/[/\\]/g, '_').replace(/^\.+/, (dots) => '_'.repeat(dots.length)) || '_';
}

/** The names in a zip, safe and then made unique: a second "Bild.jpg" is "Bild (2).jpg". */
export function zipEntryNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map(entryName).map((name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n === 1) return name;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
  });
}

/** One file saved as itself; several as `zipName`.zip. */
export function saveFiles(files: DownloadFile[], zipName: string) {
  if (files.length === 1) return saveBlob(files[0]!.name, new Blob([files[0]!.data as BlobPart], { type: files[0]!.type }));
  const names = zipEntryNames(files.map((f) => f.name));
  if (files.length) saveBlob(`${zipName}.zip`, new Blob([makeZip(files.map((f, i) => ({ name: names[i]!, data: f.data }))) as BlobPart], { type: 'application/zip' }));
}

/** A name whose extension says what the bytes are: a picture is kept as JPEG or WebP, whatever it was imported as. */
export function nameFor(fileName: string, type: string): string {
  const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : null;
  if (!ext) return fileName;
  const dot = fileName.lastIndexOf('.');
  return `${dot > 0 ? fileName.slice(0, dot) : fileName}.${ext}`;
}
