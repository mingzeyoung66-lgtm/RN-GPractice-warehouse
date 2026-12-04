const {randomInt} = require('node:crypto');
const {identify} = require('../v6-preview/js/keyring.js');

const letters = 'ACDEFHJKMNPQRTUVWXY';
const digits = '23456789';
const pick = alphabet => alphabet[randomInt(alphabet.length)];

function draw() {
  const first = randomInt(8);
  const other = randomInt(7);
  const second = other >= first ? other + 1 : other;
  return Array.from({length:8}, (_,i) => pick(i === first || i === second ? letters : digits)).join('');
}

function hasSimpleRun(key) {
  const numbers = key.replace(/[A-Z]/g,'').split('').map(Number);
  return numbers.some((value,i) => i >= 2 && Math.abs(value-numbers[i-1]) <= 1 &&
    value-numbers[i-1] === numbers[i-1]-numbers[i-2]);
}

module.exports = async function newPrivateKey(reservedIds) {
  for (;;) {
    const key = draw();
    if (!hasSimpleRun(key) && !reservedIds.has(await identify(key))) return key;
  }
};
