// The demo's content in each language (docs/demo.md): the website's pictures' (apps/desktop/e2e/website.spec.ts),
// every text free of copyright. Each song's author, and translator where there is one, died before 1955:
// B. S. Ingemann 1862, translated by Cecilia Bååth-Holmberg (1884) 1920; Lina Sandell 1903; Carl Boberg 1940; Israel
// Kolmodin 1709 with J. O. Wallin's revision of 1819 (only the first verse's four lines, which Britt G. Hallqvist's
// revision of 1979, still protected, left as they were); Henry F. Lyte 1847; John Newton 1807; Horatio G. Spafford 1888;
// Reginald Heber 1826; Mary E. Byrne 1931 and Eleanor Hull 1935. The Bible verses are Svenska 1917's and the World
// English Bible's, both in the public domain.
import type { Language } from '../i18n.ts';

interface DemoSong {
  title: string;
  authors: string;
  parts: [string, string][];
}

export interface DemoTexts {
  songs: DemoSong[];
  /** The services before and after today's: name, days from today, time. */
  services: [string, number, string][];
  today: { name: string; time: string; description: string };
  /** Who does what at today's service. */
  tasks: [string, string][];
  comment: string;
  overlay: [string, string];
  /** The reading: the translation's abbreviation, and John 1:1–5. */
  reading: { abbreviation: string; verses: string[] };
  sermon: { file: string; title: string; by: string; heading: string; points: string[]; verse: string; reference: string };
}

export const DEMO_TEXTS: Record<Language, DemoTexts> = {
  sv: {
    songs: [
      {
        title: 'Härlig är jorden',
        authors: 'B. S. Ingemann, Cecilia Bååth-Holmberg',
        parts: [
          ['Verse 1', 'Härlig är jorden,\nhärlig är Guds himmel,\nskön är själarnas pilgrimsgång.\nGenom de fagra riken på jorden\ngå vi till paradis med sång.'],
          ['Verse 2', 'Tider skola komma,\ntider skola försvinna,\nsläkten följa släktens gång.\nAldrig förstummas tonen från himlen\ni själens glada pilgrimssång.'],
        ],
      },
      {
        title: 'Tryggare kan ingen vara',
        authors: 'Lina Sandell',
        parts: [
          ['Verse 1', 'Tryggare kan ingen vara\nän Guds lilla barnaskara,\nstjärnan ej på himlafästet,\nfågeln ej i kända nästet.'],
          ['Verse 2', 'Herren sina trogna vårdar\nuti Sions helga gårdar;\növer dem han sig förbarmar,\nbär dem uti fadersarmar.'],
        ],
      },
      {
        title: 'O store Gud',
        authors: 'Carl Boberg',
        parts: [
          ['Verse 1', 'O store Gud, när jag den värld beskådar\nsom du har skapat med ditt allmaktsord,\nhur där din visdom väver livets trådar\noch alla väsen mättas vid ditt bord:'],
          ['Chorus', 'Då brister själen ut i lovsångsljud:\nO store Gud! O store Gud!'],
          ['Verse 2', 'När jag hör åskans röst och stormens susning\noch blixtens klingor springa fram ur sky,\nnär regnets kalla, friska vindar susa\noch löftets båge glänser ny:'],
        ],
      },
      {
        title: 'Blott en dag',
        authors: 'Lina Sandell',
        parts: [['Verse 1', 'Blott en dag, ett ögonblick i sänder,\nvilken tröst, vad än som kommer på!\nAllt ju vilar i min Faders händer,\nskulle jag, som barn, väl ängslas då?']],
      },
      {
        title: 'Den blomstertid nu kommer',
        authors: 'Israel Kolmodin, J. O. Wallin',
        parts: [['Verse 1', 'Den blomstertid nu kommer\nmed lust och fägring stor:\ndu nalkas, ljuva sommar,\ndå gräs och gröda gror.']],
      },
    ],
    services: [
      ['Bönekväll', -3, '19:00'],
      ['Ungdomsgudstjänst', -1, '18:00'],
      ['Konsert', 12, '16:00'],
    ],
    today: { name: 'Familjegudstjänst', time: '11:00', description: 'Med dop, och kyrkkaffe efteråt' },
    tasks: [
      ['Mötesledare', 'Anna'],
      ['Predikan', 'Per Andersson'],
      ['Musik', 'Kören och Lisa'],
      ['Ljud', 'Erik'],
    ],
    comment: 'Kören sjunger med i sista refrängen',
    overlay: ['Kollekt', 'Kollekten tas upp vid utgången'],
    reading: {
      abbreviation: 'SV1917',
      verses: [
        'I begynnelsen var Ordet, och Ordet var hos Gud, och Ordet var Gud.',
        'Det var i begynnelsen hos Gud.',
        'Genom det hava alla ting blivit till, och utan det har intet blivit till, som är till.',
        'I det var liv, och livet var människornas ljus.',
        'Och ljuset lyser i mörkret, och mörkret har icke fått makt därmed.',
      ],
    },
    sermon: {
      file: 'Predikan.pdf',
      title: 'Ljuset i mörkret',
      by: 'Predikan · Per Andersson',
      heading: 'Tre saker att ta med',
      points: ['Ljuset kommer till oss', 'Mörkret får inte sista ordet', 'Vi får bära ljuset vidare'],
      verse: 'Och ljuset lyser i mörkret, och mörkret har icke fått makt därmed.',
      reference: 'Joh. 1:5',
    },
  },
  en: {
    songs: [
      {
        title: 'Abide With Me',
        authors: 'Henry F. Lyte',
        parts: [
          ['Verse 1', 'Abide with me; fast falls the eventide;\nThe darkness deepens; Lord, with me abide;\nWhen other helpers fail and comforts flee,\nHelp of the helpless, oh, abide with me.'],
          ['Verse 2', "Swift to its close ebbs out life's little day;\nEarth's joys grow dim, its glories pass away;\nChange and decay in all around I see;\nO Thou who changest not, abide with me."],
          ['Verse 3', "I need Thy presence every passing hour;\nWhat but Thy grace can foil the tempter's power?\nWho, like Thyself, my guide and stay can be?\nThrough cloud and sunshine, Lord, abide with me."],
        ],
      },
      {
        title: 'Amazing Grace',
        authors: 'John Newton',
        parts: [
          ['Verse 1', 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.'],
          ['Verse 2', "'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed."],
        ],
      },
      {
        title: 'It Is Well with My Soul',
        authors: 'Horatio G. Spafford',
        parts: [
          ['Verse 1', 'When peace, like a river, attendeth my way,\nWhen sorrows like sea billows roll;\nWhatever my lot, Thou hast taught me to say,\nIt is well, it is well with my soul.'],
          ['Chorus', 'It is well with my soul,\nIt is well, it is well with my soul.'],
          ['Verse 2', 'Though Satan should buffet, though trials should come,\nLet this blest assurance control,\nThat Christ hath regarded my helpless estate,\nAnd hath shed His own blood for my soul.'],
        ],
      },
      {
        title: 'Holy, Holy, Holy',
        authors: 'Reginald Heber',
        parts: [['Verse 1', 'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy, merciful and mighty!\nGod in three Persons, blessed Trinity!']],
      },
      {
        title: 'Be Thou My Vision',
        authors: 'Mary E. Byrne, Eleanor Hull',
        parts: [['Verse 1', 'Be Thou my vision, O Lord of my heart;\nNaught be all else to me, save that Thou art;\nThou my best thought, by day or by night,\nWaking or sleeping, Thy presence my light.']],
      },
    ],
    services: [
      ['Prayer Meeting', -3, '19:00'],
      ['Youth Service', -1, '18:00'],
      ['Concert', 12, '16:00'],
    ],
    today: { name: 'Family Service', time: '11:00', description: 'With a baptism, and coffee afterwards' },
    tasks: [
      ['Leader', 'Anne'],
      ['Sermon', 'Peter Smith'],
      ['Music', 'The choir and Lisa'],
      ['Sound', 'Eric'],
    ],
    comment: 'The choir joins in on the last chorus',
    overlay: ['Offering', 'The offering is taken at the door'],
    reading: {
      // The import's own abbreviation for eBible.org's eng-web zip (its title's initials), so the item is that Bible's.
      abbreviation: 'WEBC',
      verses: [
        'In the beginning was the Word, and the Word was with God, and the Word was God.',
        'The same was in the beginning with God.',
        'All things were made through him. Without him, nothing was made that has been made.',
        'In him was life, and the life was the light of men.',
        'The light shines in the darkness, and the darkness hasn’t overcome it.',
      ],
    },
    sermon: {
      file: 'Sermon.pdf',
      title: 'The Light in the Darkness',
      by: 'Sermon · Peter Smith',
      heading: 'Three things to take home',
      points: ['The light comes to us', 'Darkness does not have the last word', 'We carry the light on'],
      verse: 'The light shines in the darkness, and the darkness hasn’t overcome it.',
      reference: 'John 1:5',
    },
  },
};
