// A free word rule that decides whether a joke is 18+, for jokes nobody has looked at yet.
// It never overrules Claude's scan or a choice made on the admin page (see setAdult in db.js).
//
// It also finds jokes that have both sexual words and a child in them. Those are held back
// from the whole site until somebody has looked at them.

const any = list => new RegExp(`\\b(?:${list.join('|')})\\b`, 'gi');

// One of these is enough
const STRONG = any([
  'fuck\\w*', 'motherfuck\\w*', 'cunts?', 'cocksuck\\w*', '(?<!(?:old|rooster|the|cock) )cocks?(?! ?(?:tail|pit|a\\b|er\\b|the\\b|his\\b|her\\b|and\\b|robin|always|doodle)|-)',
  'pussy(?![ -]?(?:cat|willow))', 'pussies(?! willow)', 'penis(?:es)?', 'vagina\\w*', 'vulva', 'clit(?:oris)?', 'testicles?', 'scrotum', 'foreskin', 'genital\\w*', 'private parts',
  'blow ?-?jobs?', 'hand ?-?jobs?', 'hard-ons?', 'erections?', 'boners?', 'orgasm\\w*', 'ejaculat\\w*', 'sperm', 'semen', 'masturbat\\w*', 'jerk(?:s|ed|ing)? (?:him(?:self)? |it |me )?off', 'jack(?:s|ed|ing)? off', 'wank\\w*',
  'condoms?', 'dildos?', 'vibrators?', 'viagra', 'k-?y jelly', 'anal(?!-)', 'sixty-?nine', 'a (?:little )?69', 'gang ?bang\\w*', 'threesomes?', 'orgy', 'orgies', 'porn\\w*',
  'horny', 'boobs?', 'boobies', 'tits', 'titties', 'titty', 'nipples?', 'breasts?(?! (?:cancer|pocket|stroke|of chicken))',
  'hookers?', 'prostitut\\w*', 'whores?', 'whore ?houses?', 'brothels?', 'sluts?', 'slutty', 'strippers?', 'strip club', 'call girls?', 'rap(?:ed|ist|ists|ing)', 'incest\\w*', 'bestiality',
  'screw(?:ed|ing)? (?:her|him|my wife|your wife|his wife|my secretary)(?! (?:over|up))', 'getting laid', 'got laid', 'get laid', 'shag(?:ged|ging)', 'bang(?:ed|ing) (?:her|my wife|your wife|his wife)',
  '(?<!(?:opposite|fairer|weaker|same|stronger) )sex(?! (?:of|changes?)\\b)', 'sexual(?:ly)? (?!harassment)\\w+', 'intercourse', 'ma(?:ke|kes|de|king) (?:mad |passionate |wild |hot )*love', 'love ?making', 'foreplay', 'sodom(?:y|ize|ized)', 'virginity', 'pubic', 'crotch(?:es)?', 'go(?:es|ing)? down on (?:her|him|me|you)', 'give(?:s|n)? head', 'cumming', 'jizz', 'gonorrh?ea', 'syphilis'
]);
// "Dick" is also a name, so only without the capital
const DICK = /\bdicks?\b/g;
// Two different ones are enough
const SOFT = any([
  'sexy', 'naked', 'nude', 'nudist', 'topless', 'undress\\w*', 'strip(?:s|ped|ping)?', 'takes? off (?:all )?(?:her|his) (?:clothes|panties|pants|bra|dress|shirt)', 'took off (?:all )?(?:her|his) (?:clothes|panties|pants|bra|dress|shirt)', 'panties', 'underwear', 'bra', 'bras', 'thong', 'lingerie', 'g-string',
  'balls', 'virgins?', 'mistress', 'affair', 'in bed with', 'sle(?:ep|eps|pt|eping) with', 'aroused', 'erotic', 'lubricant', 'vaseline', 'birth control', 'the pill', 'castrat\\w*', 'circumci\\w*', 'tampons?', 'gynecolog\\w*', 'herpes', 'vasectomy', 'hump(?:ed|ing|s)?',
  'shit\\w*', 'bullshit', 'bitch\\w*', 'asshole\\w*', 'bastards?', 'piss\\w*', 'ass', 'arse', 'butt', 'lesbians?', 'gay', 'homosexual\\w*', 'suck(?:s|ed|ing)?', 'lick(?:s|ed|ing)?', 'moan(?:s|ed|ing)?', 'thrust\\w*', 'one night stand', 'peep\\w*', 'pecker', 'willy', 'weenie', 'pee-?pee', 'wee-?wee', 'cocaine', 'heroin', 'marijuana', 'a joint', 'screwed'
]);
const CHILD = any([
  'little (?:boys?|girls?|johnny|billy|jimmy|tommy|bobby|susie|suzie|sally|timmy|mary|kids?|ones?|brothers?|sisters?)', 'young (?:boys?|girls?)', 'small (?:boys?|girls?|child)', 'johnny', 'schoolgirls?', 'schoolboys?', '(?:boy|girl) scouts?', 'toddlers?', 'infants?', 'teenage\\w*', 'preteens?', 'kindergart\\w*', 'grade school\\w*', 'elementary', 'teachers?', 'her class',
  '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|1st|2nd|3rd|4th|5th|6th|7th|8th|9th)[ -]grade\\w*',
  '(?:[1-9]|1[0-7])[ -]?(?:years?|yrs?|yr)[ -]?olds?', '(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)[ -]years?[ -]olds?'
]);
// These can also be said about adults or in passing, so they only count close to the sexual word
const MAYBE_CHILD = any(['child', 'children', 'kids?', 'boys?', 'girls?', 'teens?', 'babysitters?', 'babysitting', 'bab(?:y|ies)', 'pupils?', 'classmates?', 'daughters?', 'grand(?:sons?|daughters?|child\\w*|kids?)', 'nieces?', 'nephews?', 'daddy', 'mommy', 'mom', 'dad', 'sons?(?! of a)']);
const CLOSE = 250; // letters

// Held back even without any of the words above
const ABUSE = any(['p(?:a)?edophil\\w*', '(?:child|kid) ?molest\\w*', 'molest\\w*', 'underage', 'altar boys?', 'choir ?boys?', 'michael jackson']);

const ADULT_CATEGORIES = ['Sex'];

const find = (regex, text) => [...text.matchAll(regex)].map(m => ({ word: m[0].toLowerCase(), at: m.index }));

const VERSION = 1; // raise it after changing the words: jokes only the rule has marked are marked again

function checkAdult(joke) {
  const text = [joke.title, joke.story, joke.punchline].join('\n').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
  const strong = [...find(STRONG, text), ...find(DICK, text)], soft = find(SOFT, text);
  const sexual = ADULT_CATEGORIES.includes(joke.category) || strong.length > 0 || new Set(soft.map(m => m.word)).size > 1;
  const child = () => joke.category === 'Children' || find(CHILD, text).length > 0 ||
    find(MAYBE_CHILD, text).some(c => [...strong, ...soft].some(m => Math.abs(m.at - c.at) < CLOSE));
  const held = find(ABUSE, text).length > 0 || (sexual && child());
  return { adult: sexual || held, held };
}

module.exports = { checkAdult, VERSION };
