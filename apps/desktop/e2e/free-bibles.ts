// Psalms 2 to 4 out of two Bibles in the public domain, the Swedish of 1917 and the World English Bible: the Swedish one
// counts a psalm's heading as a verse and the English does not, so the same verse has another number. Psalm 3 is the one
// to read; the two beside it are what tells how a Bible numbers (docs/bibles-and-themes.md).
import { makeZip, utf8Encode } from '@gp/core';

/** A psalm's verses, from verse 1. */
type Psalms = Record<number, string[]>;

export const SWEDISH_1917: Psalms = {
  2: [
    'Varför larma hedningarna och tänka folken fåfänglighet?',
    'Jordens konungar resa sig upp, och furstarna rådslå med varandra, mot HERREN och hans smorde:',
    '»Låt oss slita sönder deras bojor och kasta deras band ifrån oss.»',
    'Han som bor i himmelen ler, HERREN bespottar dem.',
    'Då talar han till dem i sin vrede, och i sin förgrymmelse förskräcker han dem:',
    '»Jag själv har insatt min konung på Sion, mitt heliga berg.»',
    'Jag vill förtälja om vad beslutet är; HERREN sade till mig: »Du är min son, jag har i dag fött dig.',
    'Begär av mig, så skall jag giva dig hedningarna till arvedel och jordens ändar till egendom.',
    'Du skall sönderslå dem med järnspira, såsom lerkärl skall du krossa dem.»',
    'Så kommen nu till förstånd, I konungar; låten varna eder, I domare på jorden.',
    'Tjänen HERREN med fruktan, och fröjden eder med bävan.',
    'Hyllen sonen, så att han icke vredgas och I förgåns på eder väg; ty snart kunde hans vrede upptändas. Saliga äro alla de som taga sin tillflykt till honom.',
  ],
  3: [
    'En psalm av David, när han flydde för sin son Absalom.',
    'HERRE, huru många äro icke mina ovänner! Ja, många resa sig upp mot mig.',
    'Många säga om mig: »Det finnes ingen frälsning för honom hos Gud.»',
    'Men du, HERRE, är en sköld för mig; du är min ära och den som upplyfter mitt huvud.',
    'Jag höjer min röst och ropar till HERREN, och han svarar mig från sitt heliga berg. Sela.',
    'Jag lade mig och somnade in; jag har åter vaknat upp, ty HERREN uppehåller mig.',
    'Jag fruktar icke för skaror av många tusen, som lägra sig mot mig runt omkring.',
    'Stå upp, HERRE, fräls mig, min Gud; ty du slår alla mina fiender på kinden, du krossar de ogudaktigas tänder.',
    'Hos HERREN är frälsningen; över ditt folk komme din välsignelse. Sela.',
  ],
  4: [
    'För sångmästaren, med strängaspel; en psalm av David.',
    'När jag ropar, så svara mig, du min rättfärdighets Gud, du som i trångmål skaffar mig rum; var mig nådig och hör min bön.',
    'I herrar, huru länge skall min ära vara vänd i smälek, huru länge skolen I älska fåfänglighet och fara efter lögn? Sela.',
    'Besinnen dock att HERREN har utvalt åt sig den fromme; HERREN hör, när jag ropar till honom.',
    'Vredgens, men synden icke; eftersinnen i edra hjärtan, på edra läger, och varen stilla. Sela.',
    'Offren rätta offer, och förtrösten på HERREN.',
    'Många säga: »Vem skall låta oss se det gott är?» Upplyft du över oss ditt ansiktes ljus, o HERRE.',
    'Du giver mig glädje i hjärtat, större än andras, när de få säd och vin i myckenhet.',
    'I frid vill jag lägga mig ned, och i frid skall jag somna in, ty du, HERRE, låter mig bo avskild och i trygghet.',
  ],
};

export const WORLD_ENGLISH: Psalms = {
  2: [
    'Why do the nations rage, and the peoples plot a vain thing?',
    'The kings of the earth take a stand, and the rulers take counsel together, against the LORD, and against his Anointed, saying,',
    '“Let’s break their bonds apart, and cast their cords from us.”',
    'He who sits in the heavens will laugh. The Lord will have them in derision.',
    'Then he will speak to them in his anger, and terrify them in his wrath:',
    '“Yet I have set my King on my holy hill of Zion.”',
    'I will tell of the decree: The LORD said to me, “You are my son. Today I have become your father.',
    'Ask of me, and I will give the nations for your inheritance, the uttermost parts of the earth for your possession.',
    'You shall break them with a rod of iron. You shall dash them in pieces like a potter’s vessel.”',
    'Now therefore be wise, you kings. Be instructed, you judges of the earth.',
    'Serve the LORD with fear, and rejoice with trembling.',
    'Give sincere homage to the Son, lest he be angry, and you perish on the way, for his wrath will soon be kindled. Blessed are all those who take refuge in him.',
  ],
  3: [
    'LORD, how my adversaries have increased! Many are those who rise up against me.',
    'Many there are who say of my soul, “There is no help for him in God.” Selah.',
    'But you, LORD, are a shield around me, my glory, and the one who lifts up my head.',
    'I cry to the LORD with my voice, and he answers me out of his holy hill. Selah.',
    'I laid myself down and slept. I awakened, for the LORD sustains me.',
    'I will not be afraid of tens of thousands of people who have set themselves against me on every side.',
    'Arise, LORD! Save me, my God! For you have struck all of my enemies on the cheek bone. You have broken the teeth of the wicked.',
    'Salvation belongs to the LORD. May your blessing be on your people. Selah.',
  ],
  4: [
    'Answer me when I call, God of my righteousness. Give me relief from my distress. Have mercy on me, and hear my prayer.',
    'You sons of men, how long shall my glory be turned into dishonor? Will you love vanity and seek after falsehood? Selah.',
    'But know that the LORD has set apart for himself him who is godly; The LORD will hear when I call to him.',
    'Stand in awe, and don’t sin. Search your own heart on your bed, and be still. Selah.',
    'Offer the sacrifices of righteousness. Put your trust in the LORD.',
    'Many say, “Who will show us any good?” LORD, let the light of your face shine on us.',
    'You have put gladness in my heart, more than when their grain and their new wine are increased.',
    'In peace I will both lay myself down and sleep, for you alone, LORD, make me live in safety.',
  ],
};

/** Matthew 5 in the Douay-Rheims, in the public domain too: it has the meek before those who mourn, by which it is known (BIBLE-R17). */
export const DOUAY_RHEIMS_MATTHEW: Record<number, string[]> = {
  5: [
    'And seeing the multitudes, he went up into a mountain, and when he was set down, his disciples came unto him.',
    'And opening his mouth, he taught them, saying:',
    'Blessed are the poor in spirit: for theirs is the kingdom of heaven.',
    'Blessed are the meek: for they shall possess the land.',
    'Blessed are they that mourn: for they shall be comforted.',
  ],
};

/** The psalms, or another book's chapters, as a Bible's file, a DBL zip, which says its language with three letters (`swe`). */
export function bibleZip(name: string, abbreviation: string, iso: string, psalms: Psalms, book = 'PSA'): Buffer {
  const metadata = `<?xml version="1.0" encoding="utf-8"?>
<DBLMetadata version="2.0"><identification><name>${name}</name><nameLocal>${name}</nameLocal>
<abbreviation>${abbreviation}</abbreviation><abbreviationLocal>${abbreviation}</abbreviationLocal></identification>
<language><iso>${iso}</iso></language></DBLMetadata>`;
  const chapters = Object.entries(psalms).map(
    ([c, verses]) => `<chapter number="${c}" style="c"/>\n${verses.map((t, i) => `<para style="q1"><verse number="${i + 1}" style="v"/>${t}</para>`).join('\n')}`,
  );
  const usx = `<?xml version="1.0" encoding="utf-8"?>\n<usx version="3.0">\n<book code="${book}" style="id">${name}</book>\n${chapters.join('\n')}\n</usx>\n`;
  return Buffer.from(
    makeZip([
      { name: 'release/metadata.xml', data: utf8Encode(metadata) },
      { name: `release/USX_1/${book}.usx`, data: utf8Encode(usx) },
    ]),
  );
}
