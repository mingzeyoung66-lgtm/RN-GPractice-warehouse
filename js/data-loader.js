/* Data-loading layer — the ONLY place that knows where the bank comes from.
   The UI (app.js) never fetches files itself; it calls loadBankFile() here.
   To swap to a backend later, replace this file only: keep the same
   return shape { version, bank, slots } and the same loadBankFile() name.
   No external requests: only local files under bank/. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.NCLEXDataLoader = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function validateBankFile(data, allowNoSlots) {
    if (!data || typeof data !== 'object') throw new Error('Bank file is not an object.');
    if (typeof data.version !== 'number') throw new Error('Bank file has no version.');
    if (!data.bank || typeof data.bank.iv !== 'string' || typeof data.bank.ciphertext !== 'string') {
      throw new Error('Bank file has no encrypted bank payload.');
    }
    if (!Array.isArray(data.slots) || (!allowNoSlots && data.slots.length === 0)) {
      throw new Error('Bank file has no user slots.');
    }
    data.slots.forEach(function (s, i) {
      if (typeof s.salt !== 'string' || typeof s.iv !== 'string' || typeof s.ciphertext !== 'string') {
        throw new Error('Slot ' + i + ' is malformed.');
      }
    });
    return data;
  }

  // Browser: fetch manifest.json with no-store, then fetch the bank file
  // named there. This avoids a stale cached bank after an UPDATE/REVOKE.
  async function loadBankFile(fetchFn, allowNoSlots) {
    var fetchImpl = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) throw new Error('fetch is not available in this environment.');
    var manifestRes = await fetchImpl('bank/manifest.json', { cache: 'no-store' });
    if (!manifestRes.ok) throw new Error('Could not load bank/manifest.json (HTTP ' + manifestRes.status + ').');
    var manifest = await manifestRes.json();
    if (!manifest.bank || typeof manifest.bank !== 'string') {
      throw new Error('manifest.json does not name a bank file.');
    }
    // Only allow a plain filename inside bank/ — never a path or URL.
    if (!/^[A-Za-z0-9._-]+\.json$/.test(manifest.bank)) {
      throw new Error('manifest.json names an unsafe bank file.');
    }
    var bankRes = await fetchImpl('bank/' + manifest.bank, { cache: 'no-store' });
    if (!bankRes.ok) throw new Error('Could not load bank/' + manifest.bank + ' (HTTP ' + bankRes.status + ').');
    return validateBankFile(await bankRes.json(), allowNoSlots);
  }

  return { loadBankFile: loadBankFile, validateBankFile: validateBankFile };
});
