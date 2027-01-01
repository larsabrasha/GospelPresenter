// The places where Bibles number otherwise than SIL's tables say (versification/corrections.ts), each with the verses it was
// found by. They are short extracts of Bibles in the public domain: the Swedish of 1917, the World English Bible, Luther
// 1912, the Russian Synodal, Kulish (Ukrainian, 1871), the Douay-Rheims, the Vulgate, Wycliffe's, Brenton's Septuagint
// and Segond 1910, or free to use: Schlachter 1951, the néo-Crampon libre and a Latin one. The verses around them are made up.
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

  it('is verse for verse between two Bibles that both have the greeting in two', () => {
    const other = book('en2', '2CO', { 12: 21, 13: 14 }, ENGLISH_2CO);

    expect(['13:12', '13:13', '13:14'].map((p) => ask(en, other, p))).toEqual([['13:12'], ['13:13'], ['13:14']]);
  });
});

describe('the end of Acts 19, which is one verse or two', () => {
  it('is verse for verse between two Bibles that both have it in two', () => {
    const en = book('en', 'ACT', { 18: 28, 19: 41, 20: 38 }, { '19:40': 'For indeed we are in danger of being accused concerning today’s riot, there being no cause.', '19:41': 'When he had thus spoken, he dismissed the assembly.' });
    const de = book('de', 'ACT', { 18: 28, 19: 41, 20: 38 }, { '19:40': 'Denn wir stehen in der Gefahr, daß wir um diese heutige Empörung verklagt möchten werden.', '19:41': 'Und da er solches gesagt, ließ er die Gemeinde gehen.' });

    expect(['19:39', '19:40', '19:41'].map((p) => ask(en, de, p))).toEqual([['19:39'], ['19:40'], ['19:41']]);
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
  ])('is the original: %s', (_what, code, last, swedish, theirs, beside) => {
    const [sv, xx] = [book('sv', code, last, swedish), book('xx', code, last, theirs)];
    const places = Object.keys(theirs);

    expect([places.map((p) => ask(sv, xx, p)), places.map((p) => ask(xx, sv, p))]).toEqual([places.map(() => null), places.map(() => null)]);
    expect(ask(sv, xx, beside)).toEqual([beside]);
  });
});

describe('a verse that Bibles divide in two ways, which the lengths beside it tell apart', () => {
  /** A place, with two Bibles that have it as most do, and one that does not. */
  interface Place extends Record<'usual' | 'alike' | 'other', Record<string, string>> {
    what: string;
    code: string;
    last: Record<number, number>;
    told: string[];
  }
  const places: Place[] = [
    {
      what: 'Israel’s weeping before the battle array in Kulish’s',
      code: 'JDG',
      last: { 19: 30, 20: 48, 21: 25 },
      told: ['20:22', '20:23'],
      usual: {
        '20:22': 'Folket, Israels män, tog dock åter mod till sig och ställde upp sig ännu en gång till strid på samma plats där de hade ställt upp sig första dagen.',
        '20:23': 'Israels barn gingo nämligen upp och gräto inför HERRENS ansikte ända till aftonen; och de frågade HERREN: »Skall jag ännu en gång inlåta mig i strid med min broder Benjamins barn?» Och HERREN svarade: »Dragen ut mot honom.»',
      },
      alike: {
        '20:22': 'The people, the men of Israel, encouraged themselves, and set the battle again in array in the place where they set themselves in array the first day.',
        '20:23': 'The children of Israel went up and wept before the LORD until evening; and they asked of the LORD, saying, “Shall I again draw near to battle against the children of Benjamin my brother?” The LORD said, “Go up against him.”',
      },
      other: {
        '20:22': 'І пійшли сини Ізрайлеві та й плакали перед Господом до вечора, питаючи: виступати менї знов на Беняминїїв? Відказав Господь: Виступайте проти їх!',
        '20:23': 'Набрав тодї духа народ Ізраїльський, та й стали до бою знов на тому ж місцї в порядку боєвому,',
      },
    },
    {
      what: 'the couches, where others have the drinks, in the Synodal',
      code: 'EST',
      last: { 1: 22, 2: 23 },
      told: ['1:7'],
      usual: {
        '1:7': 'Och dryckerna sattes fram i gyllene kärl, det ena icke likt det andra, och konungsligt vin fanns i myckenhet, såsom det hövdes hos en konung.',
        '1:8': 'Och när man drack, gällde den lagen att intet tvång skulle råda; ty konungen hade befallt alla sina hovmästare att de skulle rätta sig efter vars och ens önskan.',
      },
      alike: {
        '1:7': 'They gave them drinks in golden vessels of various kinds, including royal wine in abundance, according to the bounty of the king.',
        '1:8': 'In accordance with the law, the drinking was not compulsory; for so the king had instructed all the officials of his house, that they should do according to every man’s pleasure.',
      },
      other: {
        '1:7': 'Золотые и серебряные ложа были на помосте, устланном камнями зеленого цвета и мрамором, и перламутром, и камнями черного цвета.',
        '1:8': 'Напитки подаваемы были в золотых сосудах и сосудах разнообразных, ценою в тридцать тысяч талантов; и вина царского было множество, по богатству царя. Питье шло чинно, никто не принуждал, потому что царь дал такое приказание всем управляющим в доме его, чтобы делали по воле каждого.',
      },
    },
    {
      what: 'the good shepherd, who is in the next verse of Luther’s',
      code: 'JHN',
      last: { 9: 41, 10: 42, 11: 57 },
      told: ['10:11', '10:12'],
      usual: {
        '10:10': 'Tjuven kommer allenast för att stjäla och slakta och förgöra. Jag har kommit, för att de skola hava liv och hava över nog.',
        '10:11': 'Jag är den gode herden. En god herde giver sitt liv för fåren.',
        '10:12': 'Men den som är lejd och icke är herden själv, när han, den som fåren icke tillhöra, ser ulven komma, då övergiver han fåren och flyr, och ulven rövar bort dem och förskingrar dem.',
      },
      alike: {
        '10:10': 'The thief only comes to steal, kill, and destroy. I came that they may have life, and may have it abundantly.',
        '10:11': '“I am the good shepherd. The good shepherd lays down his life for the sheep.',
        '10:12': 'He who is a hired hand, and not a shepherd, who doesn’t own the sheep, sees the wolf coming, leaves the sheep, and flees. The wolf snatches the sheep and scatters them.',
      },
      other: {
        '10:10': 'Ein Dieb kommt nur, daß er stehle, würge und umbringe.',
        '10:11': 'Ich bin gekommen, daß sie das Leben und volle Genüge haben sollen.',
        '10:12': 'Ich bin der gute Hirte. Der gute Hirte läßt sein Leben für seine Schafe. Der Mietling aber, der nicht Hirte ist, des die Schafe nicht eigen sind, sieht den Wolf kommen und verläßt die Schafe und flieht; und der Wolf erhascht und zerstreut die Schafe.',
      },
    },
    {
      what: 'Jesus’ tears, which end the verse before in the Swedish of 1917',
      code: 'JHN',
      last: { 10: 42, 11: 57, 12: 50 },
      told: ['11:34', '11:35', '11:36', '11:37'],
      usual: {
        '11:34': 'und sprach: Wo habt ihr ihn hingelegt? Sie sprachen zu ihm: HERR, komm und sieh es!',
        '11:35': 'Und Jesus gingen die Augen über.',
        '11:36': 'Da sprachen die Juden: Siehe, wie hat er ihn so liebgehabt!',
        '11:37': 'Etliche aber unter ihnen sprachen: Konnte, der den Blinden die Augen aufgetan hat, nicht verschaffen, daß auch dieser nicht stürbe?',
      },
      alike: {
        '11:34': 'and said, “Where have you laid him?” They told him, “Lord, come and see.”',
        '11:35': 'Jesus wept.',
        '11:36': 'The Jews therefore said, “See how much affection he had for him!”',
        '11:37': 'Some of them said, “Couldn’t this man, who opened the eyes of him who was blind, have also kept this man from dying?”',
      },
      other: {
        '11:34': 'och frågade: »Var haven I lagt honom?» De svarade honom: »Herre, kom och se.» Och Jesus grät.',
        '11:35': 'Då sade judarna: »Se huru kär han hade honom!»',
        '11:36': 'Men somliga av dem sade:',
        '11:37': '»Kunde icke han, som öppnade den blindes ögon, ock hava så gjort att denne icke hade dött?»',
      },
    },
  ];

  it.each(places)('is shown between two Bibles that have it as most do: $what', ({ code, last, told, ...texts }) => {
    const [usual, alike] = [book('aa', code, last, texts.usual), book('bb', code, last, texts.alike)];

    expect([told.map((p) => ask(usual, alike, p)), told.map((p) => ask(alike, usual, p))]).toEqual([told.map((p) => [p]), told.map((p) => [p])]);
  });

  it.each(places)('is the original where one of the two has it otherwise: $what', ({ code, last, told, ...texts }) => {
    const [usual, other] = [book('aa', code, last, texts.usual), book('cc', code, last, texts.other)];

    expect([told.map((p) => ask(usual, other, p)), told.map((p) => ask(other, usual, p))]).toEqual([told.map(() => null), told.map(() => null)]);
  });
});

describe('the Beatitudes where Matthew 17 ends as the Vulgate’s does', () => {
  const chapters = [25, 23, 17, 25, 48, 34, 29, 34, 38, 42, 30, 50, 58, 36, 39, 28, 27, 35, 30, 34, 46, 46, 39, 51, 46, 75, 66, 20];
  const last = Object.fromEntries(chapters.map((n, i) => [i + 1, n]));
  const sv = book('sv', 'MAT', last, { '5:4': 'Saliga äro de som sörja, ty de skola bliva tröstade.', '5:5': 'Saliga äro de saktmodiga, ty de skola besitta jorden.' });

  it.each([
    ['those who mourn', { '5:4': 'Blessed are those who mourn, for they shall be comforted.', '5:5': 'Blessed are the gentle, for they shall inherit the earth.' }],
    ['the meek, in a language whose word for them is not known', { '5:4': 'Saliga äro de saktmodiga, ty de skola besitta jorden.', '5:5': 'Saliga äro de som sörja, ty de skola bliva tröstade.' }],
  ])('are the original, whichever come first: %s', (_what, real) => {
    const theirs = book('xx', 'MAT', { ...last, 17: 26 }, real);

    const answers = [[sv, theirs], [theirs, sv]].map(([from, to]) => ['5:3', '5:4', '5:5', '5:6'].map((p) => ask(from!, to!, p)));

    expect(answers).toEqual([[['5:3'], null, null, ['5:6']], [['5:3'], null, null, ['5:6']]]);
  });
});

describe('a Bible known to divide or order verses in its own way', () => {
  const ruth = { RUT: { 1: things('Rut1', 22), 2: things('Rut2', 23), 3: things('Rut3', 18), 4: things('Rut4', 22) } };
  const sv = madeBooks('sv', ruth);
  /** Ruth, and a verse of another book beside. */
  const withVerse = (code: string, c: number, v: number, text: string): BibleBookText[] => [...madeBooks('xx', ruth), { code, verses: [[c, v - 1, 'a'], [c, v, text], [c, v + 1, 'b']] }];
  /** What Ruth 1:16 is in it, and from it. */
  const ruthIn = (books: BibleBookText[]) => [
    new SameVerses(textOf(sv), textOf(books)).of({ b: 'RUT', c: 1, v: 16 }),
    new SameVerses(textOf(books), textOf(sv)).of({ b: 'RUT', c: 1, v: 16 }),
  ];
  const found = [{ b: 'RUT', c: 1, v: 16 }];

  it.each<[string, string, number, number, string]>([
    ['the Douay-Rheims', 'MAT', 5, 4, 'Blessed are the meek: for they shall possess the land.'],
    ['its Old Testament alone', 'HOS', 6, 2, 'For he hath taken us, and he will heal us: he will strike, and he will cure us.'],
    ['the Vulgate', 'MAT', 5, 4, 'Beati mites: quoniam ipsi possidebunt terram.'],
    ['its Old Testament alone', 'HOS', 6, 2, 'quia ipse cepit, et sanabit nos; percutiet, et curabit nos.'],
    ['the néo-Crampon', 'MAT', 5, 4, 'Heureux ceux qui sont doux, car ils posséderont la terre !'],
    ['its Old Testament alone', 'HOS', 6, 2, 'car c’est lui qui a déchiré, il nous guérira ; il frappe mais il bandera nos plaies.'],
    ['Wycliffe’s', 'MAT', 5, 4, 'Blessed be mild men, for they shall wield the earth.'],
    ['Wycliffe’s in his own spelling', 'MAT', 5, 4, 'Blessid ben mylde men, for thei schulen welde the erthe.'],
    ['its Old Testament alone', 'EXO', 21, 16, 'He that cursith his fadir, ether modir, die bi deeth.'],
    ['Schlachter’s of 1951', 'GEN', 27, 6, 'Während nun Esau aufs Feld ging, ein Wildbret zu jagen, daß er es heimbrächte,'],
    ['its New Testament alone', '1JN', 5, 7, 'Und der Geist ist es, der bezeugt, weil der Geist die Wahrheit ist.'],
    ['an English Septuagint', 'EXO', 37, 1, 'And they made ten curtains for the tabernacle;'],
  ])('is the original in every verse, both for who reads it and where a slide is from it: %s', (_what, code, c, v, text) => {
    expect(ruthIn(withVerse(code, c, v, text))).toEqual([null, null]);
  });

  // The words of 5:5 in Bibles with the usual order, in the place they would have in one with the Vulgate's.
  it.each([
    ['English', 'Blessed are the meek'],
    ['English of 1599', 'Blessed are the meeke'],
    ['English', 'Blessed be mild men'],
    ['English', 'Blessed are the gentle'],
    ['Latin', 'Beati mites'],
    ['French', 'Heureux ceux qui sont doux'],
    ['French', 'Heureux les débonnaires'],
    ['German', 'Selig sind die Sanftmütigen'],
    ['older German', 'Selig sind die Sanftmüthigen'],
    ['French, its é written as two characters', 'Heureux les débonnaires'.normalize('NFD')],
    ['Spanish and Portuguese', 'Bienaventurados los mansos'],
    ['Spanish and Portuguese', 'Benditos sean los humildes'],
    ['Italian', 'Beati i mansueti'],
    ['Italian', 'Beati i miti'],
    ['Polish', 'Błogosławieni cisi'],
    ['Dutch', 'Zalig zijn de zachtmoedigen'],
  ])('is known by the meek in Matthew 5:4 in %s: %s', (_language, text) => {
    expect(ruthIn(withVerse('MAT', 5, 4, text))).toEqual([null, null]);
  });

  it('is not known by a word that only ends as one of those does, after a letter English has not', () => {
    expect(ruthIn(withVerse('MAT', 5, 4, 'Błogosławieni smutni, a nie ścisi'))).toEqual([found, found]);
  });

  it.each<[string, number, number, string]>([
    ['MAT', 5, 4, 'Blessed are those who mourn, for they shall be comforted.'],
    ['MAT', 5, 4, 'Beati, qui lugent, quia iidem consolationem accipient.'],
    ['HOS', 6, 2, 'After two days he will revive us. On the third day he will raise us up, and we will live before him.'],
    ['EXO', 37, 1, 'Bezalel made the ark of acacia wood. Its length was two and a half cubits, and its width a cubit and a half, and a cubit and a half its height.'],
    ['EXO', 21, 16, '“Anyone who kidnaps someone and sells him, or if he is found in his hand, he shall surely be put to death.'],
    ['GEN', 27, 6, 'Da sprach Rebekka zu Jakob, ihrem Sohn: Siehe, ich habe gehört deinen Vater reden mit Esau, deinem Bruder, und sagen:'],
    ['1JN', 5, 7, 'Denn drei sind, die da zeugen: der Geist und das Wasser und das Blut;'],
  ])('is not one that has the verse as others do: %s %i:%i, %s', (code, c, v, text) => {
    expect(ruthIn(withVerse(code, c, v, text))).toEqual([found, found]);
  });

  it('is not one that has those words in the next verse', () => {
    const books = withVerse('MAT', 5, 4, 'Heureux les affligés, car ils seront consolés!');
    books[1]!.verses[2]![2] = 'Heureux ceux qui sont doux, car ils hériteront la terre.';

    expect(ruthIn(books)).toEqual([found, found]);
  });
});
