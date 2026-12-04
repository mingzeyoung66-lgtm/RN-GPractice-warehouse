const StudyKeyring = (() => {
  const text = new TextEncoder();
  const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  function encode(bytes) {
    let raw = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      raw += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(raw);
  }
  const random = size => crypto.getRandomValues(new Uint8Array(size));
  async function hash(bytes) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      byte => byte.toString(16).padStart(2,'0')).join('');
  }
  async function identify(value) {
    const key = value.trim();
    const legacy = /^(?:[A-Za-z0-9_-]{32}|[A-Za-z0-9_-]{43})$/.test(key);
    const short = /^[A-Z0-9]{8}$/.test(key) && key.replace(/[0-9]/g,'').length === 2;
    if (!legacy && !short) throw Error('私钥无效或已废除。');
    return hash(text.encode('nclex-recipient-v1:' + key));
  }
  async function derive(value, salt, context, usages) {
    const encoded = text.encode(value.trim());
    try {
      const input = await crypto.subtle.importKey('raw', encoded, 'HKDF', false, ['deriveKey']);
      return await crypto.subtle.deriveKey({name:'HKDF', hash:'SHA-256', salt, info:text.encode(context)},
        input, {name:'AES-GCM',length:256}, false, usages);
    } finally { encoded.fill(0); }
  }
  function crypt(operation, key, iv, context, payload) {
    return crypto.subtle[operation]({name:'AES-GCM',iv,additionalData:text.encode(context)},key,payload);
  }
  const pbkdf2 = 'pbkdf2-sha256-600000';
  function wrappingKey(value, salt, kdf, usages) {
    if (kdf === undefined) return derive(value,salt,'nclex-wrap-v1',usages);
    if (kdf !== pbkdf2) throw Error('授权条目使用了未知的密钥派生方式。');
    return derivePbkdf2(value,salt,usages);
  }
  async function derivePbkdf2(value,salt,usages) {
    const encoded = text.encode(value.trim());
    try {
      const input = await crypto.subtle.importKey('raw',encoded,'PBKDF2',false,['deriveKey']);
      return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
        input,{name:'AES-GCM',length:256},false,usages);
    } finally { encoded.fill(0); }
  }
  async function wrap(value, bundleId, dek, kdf) {
    const id = await identify(value), salt = random(16), iv = random(12);
    const key = await wrappingKey(value,salt,kdf,['encrypt']);
    const wrappedKey = await crypt('encrypt',key,iv,'nclex-slot-v1:' + bundleId + ':' + id,dek);
    return {id,salt:encode(salt),iv:encode(iv),wrappedKey:encode(new Uint8Array(wrappedKey)),...(kdf && {kdf})};
  }
  async function unwrap(config, value) {
    if (config.schema !== 'nclex-keyring-v1' || !/^[a-f0-9-]{36}$/.test(config.bundleId)
      || !/^[a-f0-9]{64}$/.test(config.sha256) || !Array.isArray(config.recipients)) throw Error('线上授权配置无效。');
    const id = await identify(value);
    const slot = config.recipients.find(entry => entry.id === id);
    if (!slot) throw Error('私钥无效或已废除。');
    try {
      const key = await wrappingKey(value,decode(slot.salt),slot.kdf,['decrypt']);
      const dek = new Uint8Array(await crypt('decrypt',key,decode(slot.iv),'nclex-slot-v1:' + config.bundleId + ':' + id,decode(slot.wrappedKey)));
      if (dek.length !== 32) { dek.fill(0); throw Error('Invalid DEK'); }
      return {id,dek};
    } catch { throw Error('私钥无效或已废除。'); }
  }
  async function sealBank(questions, bundleId, dek) {
    const key = await crypto.subtle.importKey('raw',dek,'AES-GCM',false,['encrypt']);
    const iv = random(12), raw = text.encode(JSON.stringify(questions));
    try {
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
      const packed = new Uint8Array(await new Response(stream).arrayBuffer());
      try {
        const ciphertext = await crypt('encrypt',key,iv,'nclex-bank-v1:' + bundleId,packed);
        return {schema:'nclex-bank-v1',bundleId,iv:encode(iv),ciphertext:encode(new Uint8Array(ciphertext))};
      } finally { packed.fill(0); }
    } finally { raw.fill(0); }
  }
  async function openBank(envelope, bundleId, dek) {
    if (envelope.schema !== 'nclex-bank-v1' || envelope.bundleId !== bundleId) throw Error('线上题库版本不匹配。');
    const key = await crypto.subtle.importKey('raw',dek,'AES-GCM',false,['decrypt']);
    const packed = new Uint8Array(await crypt('decrypt',key,decode(envelope.iv),'nclex-bank-v1:' + bundleId,decode(envelope.ciphertext)));
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
    try { return await new Response(stream).json(); }
    finally { packed.fill(0); }
  }
  return {encode,hash,identify,derive,wrap,unwrap,sealBank,openBank};
})();
if (typeof module === 'object' && module.exports) module.exports = StudyKeyring;
