// Names shown on the leaderboard. A session id works like a password, so it must never be sent
// to other visitors. People without a nickname get a made-up name worked out from it instead.
const crypto = require('crypto');

const ADJECTIVES = ['Giggling', 'Chuckling', 'Snorting', 'Cackling', 'Grinning', 'Smirking', 'Wheezing', 'Howling',
  'Tickled', 'Jolly', 'Silly', 'Goofy', 'Cheeky', 'Wacky', 'Merry', 'Witty', 'Dizzy', 'Bouncy', 'Zany', 'Breezy',
  'Sneaky', 'Sleepy', 'Fancy', 'Peppy'];
const ANIMALS = ['Otter', 'Penguin', 'Llama', 'Walrus', 'Panda', 'Badger', 'Moose', 'Goose', 'Hedgehog', 'Koala',
  'Platypus', 'Raccoon', 'Sloth', 'Toucan', 'Yak', 'Alpaca', 'Beaver', 'Camel', 'Duck', 'Ferret', 'Gecko', 'Hamster',
  'Lobster', 'Puffin'];

function madeUpName(sessionId) {
  const h = crypto.createHash('sha256').update('name:' + sessionId).digest();
  return `${ADJECTIVES[h[0] % ADJECTIVES.length]} ${ANIMALS[h[1] % ANIMALS.length]} ${10 + h.readUInt16BE(2) % 90}`;
}

// Matched anywhere in the name, with spaces and common number swaps undone
const BLOCKED_ANYWHERE = ['nigger', 'nigga', 'faggot', 'wetback', 'towelhead', 'jigaboo', 'hitler', 'fuck', 'cunt',
  'hahacom', 'hahaadmin', 'hahateam'];
// Matched as whole words only, because they also appear inside harmless ones
const BLOCKED_WORDS = ['kike', 'spic', 'chink', 'gook', 'tranny', 'fag', 'nazi', 'rapist', 'shit', 'bitch', 'whore',
  'slut', 'admin', 'administrator', 'moderator', 'official'];

// Returns { name } or { error }
function checkNickname(value) {
  const name = String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if ([...name].length < 2 || [...name].length > 20) return { error: 'Use 2 to 20 characters' };
  if (!/^[\p{L}\p{M}\p{N} _'-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return { error: 'Use only letters, numbers and spaces' };
  const swaps = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
  const plain = name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[013457]/g, d => swaps[d]);
  const joined = plain.replace(/[^\p{L}\p{N}]/gu, '');
  const words = plain.split(/[^\p{L}\p{N}]+/u).concat(joined);
  if (BLOCKED_ANYWHERE.some(w => joined.includes(w)) || words.some(w => BLOCKED_WORDS.includes(w))) {
    return { error: 'Please pick a different nickname' };
  }
  return { name };
}

module.exports = { madeUpName, checkNickname };
