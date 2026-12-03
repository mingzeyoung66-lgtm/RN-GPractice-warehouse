/* NCLEXCrypto — shared crypto layer (browser + Node).
   Web Crypto API only. AES-256-GCM, fresh random 12-byte IV per encryption.
   PBKDF2-HMAC-SHA256, 600,000 iterations (OWASP), random 16-byte salt per slot.
   No keys, passphrases or plaintext are ever logged or stored here.
   Works as a classic browser script (window.NCLEXCrypto) and as a Node
   CommonJS module (require('./crypto.js')). */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.NCLEXCrypto = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var subtle = globalThis.crypto.subtle;
  var ITERATIONS = 600000;

  function getRandomBytes(n) {
    var arr = new Uint8Array(n);
    globalThis.crypto.getRandomValues(arr);
    return arr;
  }

  // Base64 helpers that work in browser and Node, without any dependency.
  function bytesToB64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    var s = atob(b64);
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function utf8ToBytes(str) {
    return new TextEncoder().encode(str);
  }
  function bytesToUtf8(bytes) {
    return new TextDecoder().decode(bytes);
  }

  async function generateDataKey() {
    return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }
  async function exportRawKey(key) {
    return new Uint8Array(await subtle.exportKey('raw', key));
  }
  async function importRawKey(rawBytes) {
    return subtle.importKey('raw', rawBytes, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }

  async function deriveKey(passphrase, saltBytes, iterations) {
    var base = await subtle.importKey('raw', utf8ToBytes(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: iterations || ITERATIONS, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptWithKey(key, plaintextBytes) {
    var iv = getRandomBytes(12); // fresh random IV every time, never reused
    var ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plaintextBytes);
    return { iv: bytesToB64(iv), ciphertext: bytesToB64(new Uint8Array(ct)) };
  }
  async function decryptWithKey(key, enc) {
    var pt = await subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(enc.iv) },
      key,
      b64ToBytes(enc.ciphertext)
    );
    return new Uint8Array(pt);
  }

  // Encrypt the whole question bank object with the data key.
  async function encryptBank(dataKey, bankObject) {
    return encryptWithKey(dataKey, utf8ToBytes(JSON.stringify(bankObject)));
  }
  async function decryptBank(dataKey, enc) {
    return JSON.parse(bytesToUtf8(await decryptWithKey(dataKey, enc)));
  }

  // One slot per user. The slot encrypts {name, dataKey} under a key
  // derived from that user's passphrase. The display name lives INSIDE
  // the encrypted slot, so it is not visible in the public bank file.
  async function createSlot(passphrase, displayName, dataKeyRawBytes) {
    if (!passphrase || passphrase.normalize('NFC').length < 12) {
      throw new Error('Passphrase must be at least 12 characters.');
    }
    var salt = getRandomBytes(16);
    var kek = await deriveKey(passphrase, salt, ITERATIONS);
    var payload = JSON.stringify({ name: displayName, dataKey: bytesToB64(dataKeyRawBytes) });
    var enc = await encryptWithKey(kek, utf8ToBytes(payload));
    return { salt: bytesToB64(salt), iv: enc.iv, ciphertext: enc.ciphertext, iterations: ITERATIONS };
  }

  // Try one slot; throws on wrong passphrase (AES-GCM auth failure).
  async function unlockSlot(slot, passphrase) {
    var kek = await deriveKey(passphrase, b64ToBytes(slot.salt), slot.iterations || ITERATIONS);
    var payload = JSON.parse(bytesToUtf8(await decryptWithKey(kek, slot)));
    return { name: payload.name, dataKeyRaw: b64ToBytes(payload.dataKey) };
  }

  // Try the passphrase against every slot. Returns null on failure —
  // never reveals which slot or which step failed.
  async function tryUnlock(bankFile, passphrase) {
    for (var i = 0; i < bankFile.slots.length; i++) {
      try {
        var unlocked = await unlockSlot(bankFile.slots[i], passphrase);
        var dataKey = await importRawKey(unlocked.dataKeyRaw);
        var bank = await decryptBank(dataKey, bankFile.bank);
        return { name: unlocked.name, dataKey: dataKey, dataKeyRaw: unlocked.dataKeyRaw, bank: bank };
      } catch (e) {
        // Wrong passphrase for this slot — try the next one silently.
      }
    }
    return null;
  }

  return {
    ITERATIONS: ITERATIONS,
    bytesToB64: bytesToB64,
    b64ToBytes: b64ToBytes,
    generateDataKey: generateDataKey,
    exportRawKey: exportRawKey,
    importRawKey: importRawKey,
    deriveKey: deriveKey,
    encryptWithKey: encryptWithKey,
    decryptWithKey: decryptWithKey,
    encryptBank: encryptBank,
    decryptBank: decryptBank,
    createSlot: createSlot,
    unlockSlot: unlockSlot,
    tryUnlock: tryUnlock
  };
});
