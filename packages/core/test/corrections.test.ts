// The places where Bibles number otherwise than SIL's tables say (versification/corrections.ts), each with the verses it was
// found by. They are short extracts of Bibles in the public domain: the Swedish of 1917, the World English Bible, Luther
// 1912, the Russian Synodal, Kulish (Ukrainian, 1871) and the Douay-Rheims. The verses around them are made up.
import { describe, expect, it } from 'vitest';
import type { BibleBookText } from '@gp/core';
import { guestSlides, passageOf } from '../src/bible-match.ts';
import { SameVerses } from '../src/versification/same-verses.ts';
import { madeBooks, textOf, things } from './made-bible.ts';

/** A book of made-up verses, `last` of them in each chapter, with the real ones of `real` (`13:12`) in their places. */
function book(lang: string, code: string, last: Record<number, number>, real: Record<string, string> = {}): BibleBookText[] {
  const books = madeBooks(lang, { [code]: Object.fromEntries(Object.entries(last).map(([c, n]) => [c, things(`${code}${c}`, n)])) });
  for (const verse of books[0]!.verses) verse[2] = real[`${verse[0]}:${verse[1]}`] ?? verse[2];
  return books;
}
/** What a verse is in the other Bible, `13:12`; null where the guest reads the original. */
function ask(from: BibleBookText[], to: BibleBookText[], place: string) {
  const [c, v] = place.split(':').map(Number) as [number, number];
  return new SameVerses(textOf(from), textOf(to)).of({ b: from[0]!.code, c, v })?.map((r) => `${r.c}:${r.v}`) ?? null;
}

const SWEDISH_2CO = {
  '13:12': 'Hälsen varandra med en helig kyss. Alla de heliga hälsa eder.',
  '13:13': 'Herrens, Jesu Kristi, nåd och Guds kärlek och den helige Andes delaktighet vare med eder alla.',
};
const ENGLISH_2CO = {
  '13:12': 'Greet one another with a holy kiss.',
  '13:13': 'All the saints greet you.',
  '13:14': 'The grace of the Lord Jesus Christ, God’s love, and the fellowship of the Holy Spirit be with you all. Amen.',
};

describe('the end of 2 Corinthians, where the greeting is one verse or two', () => {
  const sv = book('sv', '2CO', { 12: 21, 13: 13 }, SWEDISH_2CO);
  const en = book('en', '2CO', { 12: 21, 13: 14 }, ENGLISH_2CO);

  it('has the blessing for the blessing, and the greeting for the greeting, both ways', () => {
    expect(['13:11', '13:12', '13:13'].map((p) => ask(sv, en, p))).toEqual([['13:11'], ['13:12', '13:13'], ['13:14']]);
    expect(['13:11', '13:12', '13:13', '13:14'].map((p) => ask(en, sv, p))).toEqual([['13:11'], ['13:12'], ['13:12'], ['13:13']]);
  });

  it.each([
    ['English', sv, en, [12, 13], [12, 13, 14]],
    ['Swedish', en, sv, [12, 13, 14], [12, 13]],
  ])('is whole, each verse once, on a slide of several for who reads %s', (_what, from, to, shown, expected) => {
    const verses = shown.map((n) => ({ n, t: from[0]!.verses.find(([c, v]) => c === 13 && v === n)![2] }));
    const passage = passageOf({ translation: 'X', slides: [verses] })!;

    const [slide] = guestSlides(passage, textOf(from), shown.map((v) => ({ b: '2CO', c: 13, v })), { text: textOf(to), lang: 'xx', abbreviation: 'X' });

    expect(slide!.verses!.map((v) => v.n)).toEqual(expected);
  });

  it('has the blessing for the blessing where the file keeps an empty verse 14 after it', () => {
    const es = book('es', '2CO', { 12: 21, 13: 14 }, { ...SWEDISH_2CO, '13:14': '' });

    expect(['13:12', '13:13'].map((p) => ask(sv, es, p))).toEqual([['13:12'], ['13:13']]);
  });
});

describe('a verse that Bibles which number alike divide or order otherwise', () => {
  it.each<[string, string, Record<number, number>, Record<string, string>, Record<string, string>, string]>([
    [
      'Aaron mourned in the one and dead in Luther’s',
      'NUM',
      { 19: 22, 20: 29, 21: 35 },
      { '20:29': 'Och när hela menigheten förnam att Aron hade givit upp andan, begräto de honom i trettio dagar, hela Israels hus.' },
      { '20:29': 'Und Aaron starb daselbst oben auf dem Berge. Mose aber und Eleasar stiegen herab vom Berge.' },
      '20:27',
    ],
    [
      'Israel’s weeping before the battle array in Kulish’s',
      'JDG',
      { 19: 30, 20: 48, 21: 25 },
      {
        '20:22': 'Folket, Israels män, tog dock åter mod till sig och ställde upp sig ännu en gång till strid på samma plats där de hade ställt upp sig första dagen.',
        '20:23': 'Israels barn gingo nämligen upp och gräto inför HERRENS ansikte ända till aftonen; och de frågade HERREN: »Skall jag ännu en gång inlåta mig i strid med min broder Benjamins barn?» Och HERREN svarade: »Dragen ut mot honom.»',
      },
      {
        '20:22': 'І пійшли сини Ізрайлеві та й плакали перед Господом до вечора, питаючи: виступати менї знов на Беняминїїв? Відказав Господь: Виступайте проти їх!',
        '20:23': 'Набрав тодї духа народ Ізраїльський, та й стали до бою знов на тому ж місцї в порядку боєвому,',
      },
      '20:21',
    ],
    [
      'the drinks in the one and the couches in the Synodal',
      'EST',
      { 1: 22, 2: 23 },
      { '1:7': 'Och dryckerna sattes fram i gyllene kärl, det ena icke likt det andra, och konungsligt vin fanns i myckenhet, såsom det hövdes hos en konung.' },
      { '1:7': 'Золотые и серебряные ложа были на помосте, устланном камнями зеленого цвета и мрамором, и перламутром, и камнями черного цвета.' },
      '1:5',
    ],
    [
      'heaven shut in the one and widows’ houses in the World English Bible',
      'MAT',
      { 22: 46, 23: 39, 24: 51 },
      { '23:13': 'Ve eder, I skriftlärde och fariséer, I skrymtare, som tillsluten himmelriket för människorna! Själva kommen I icke ditin, och dem som vilja komma dit tillstädjen I icke att komma in.', '23:14': '' },
      {
        '23:13': '“Woe to you, scribes and Pharisees, hypocrites! For you devour widows’ houses, and as a pretense you make long prayers. Therefore you will receive greater condemnation.',
        '23:14': '“But woe to you, scribes and Pharisees, hypocrites! Because you shut up the Kingdom of Heaven against men; for you don’t enter in yourselves, neither do you allow those who are entering in to enter.',
      },
      '23:12',
    ],
    [
      'the good shepherd, who is in the next verse of Luther’s',
      'JHN',
      { 9: 41, 10: 42, 11: 57 },
      { '10:11': 'Jag är den gode herden. En god herde giver sitt liv för fåren.', '10:12': 'Men den som är lejd och icke är herden själv, när han, den som fåren icke tillhöra, ser ulven komma, då övergiver han fåren och flyr, och ulven rövar bort dem och förskingrar dem.' },
      {
        '10:11': 'Ich bin gekommen, daß sie das Leben und volle Genüge haben sollen.',
        '10:12': 'Ich bin der gute Hirte. Der gute Hirte läßt sein Leben für seine Schafe. Der Mietling aber, der nicht Hirte ist, des die Schafe nicht eigen sind, sieht den Wolf kommen und verläßt die Schafe und flieht; und der Wolf erhascht und zerstreut die Schafe.',
      },
      '10:9',
    ],
    [
      'Jesus’ tears, which end the verse before in the Swedish of 1917',
      'JHN',
      { 10: 42, 11: 57, 12: 50 },
      {
        '11:34': 'och frågade: »Var haven I lagt honom?» De svarade honom: »Herre, kom och se.» Och Jesus grät.',
        '11:35': 'Då sade judarna: »Se huru kär han hade honom!»',
        '11:36': 'Men somliga av dem sade:',
        '11:37': '»Kunde icke han, som öppnade den blindes ögon, ock hava så gjort att denne icke hade dött?»',
      },
      {
        '11:34': 'und sprach: Wo habt ihr ihn hingelegt? Sie sprachen zu ihm: HERR, komm und sieh es!',
        '11:35': 'Und Jesus gingen die Augen über.',
        '11:36': 'Da sprachen die Juden: Siehe, wie hat er ihn so liebgehabt!',
        '11:37': 'Etliche aber unter ihnen sprachen: Konnte, der den Blinden die Augen aufgetan hat, nicht verschaffen, daß auch dieser nicht stürbe?',
      },
      '11:33',
    ],
  ])('is the original: %s', (_what, code, last, swedish, theirs, beside) => {
    const [sv, xx] = [book('sv', code, last, swedish), book('xx', code, last, theirs)];
    const places = Object.keys(theirs);

    expect([places.map((p) => ask(sv, xx, p)), places.map((p) => ask(xx, sv, p))]).toEqual([places.map(() => null), places.map(() => null)]);
    expect(ask(sv, xx, beside)).toEqual([beside]);
  });
});

describe('the Beatitudes in a Bible made from the Vulgate', () => {
  it('have those who mourn for those who mourn, though the meek come first there', () => {
    const chapters = [25, 23, 17, 25, 48, 34, 29, 34, 38, 42, 30, 50, 58, 36, 39, 28, 27, 35, 30, 34, 46, 46, 39, 51, 46, 75, 66, 20];
    const last = Object.fromEntries(chapters.map((n, i) => [i + 1, n]));
    const sv = book('sv', 'MAT', last, { '5:4': 'Saliga äro de som sörja, ty de skola bliva tröstade.', '5:5': 'Saliga äro de saktmodiga, ty de skola besitta jorden.' });
    // Chapter 17 has a verse less there: that is how the Vulgate's numbers are known.
    const douay = book('en', 'MAT', { ...last, 17: 26 }, { '5:4': 'Blessed are the meek: for they shall possess the land.', '5:5': 'Blessed are they that mourn: for they shall be comforted.' });

    expect(['5:3', '5:4', '5:5', '5:6'].map((p) => ask(sv, douay, p))).toEqual([['5:3'], ['5:5'], ['5:4'], ['5:6']]);
  });
});
