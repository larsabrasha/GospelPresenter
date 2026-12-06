// The names of the files in a zip of library files (media/download.ts): an item's name is anyone's text, so it
// never leads out of the folder the zip is unpacked in.
import { describe, expect, it } from 'vitest';
import { zipEntryNames } from '../src/media/download.ts';

describe('the names in a zip of library files', () => {
  it('replaces path separators, so a name never leads into another folder', () => {
    expect(zipEntryNames(['../../etc/passwd', 'a\\b.jpg'])).toEqual(['___.._etc_passwd', 'a_b.jpg']);
  });

  it('replaces leading dots, so a name is never hidden or a parent folder', () => {
    expect(zipEntryNames(['..', '.profile'])).toEqual(['__', '_profile']);
  });

  it('drops control characters', () => {
    expect(zipEntryNames(['Bild\u0000\n\u007f.jpg'])).toEqual(['Bild.jpg']);
  });

  it('gives a name with nothing left a name', () => {
    expect(zipEntryNames(['\u0001'])).toEqual(['_']);
  });

  it('makes a name made the same as another unique', () => {
    expect(zipEntryNames(['a/b.jpg', 'a\\b.jpg', 'Bild.jpg'])).toEqual(['a_b.jpg', 'a_b (2).jpg', 'Bild.jpg']);
  });
});
