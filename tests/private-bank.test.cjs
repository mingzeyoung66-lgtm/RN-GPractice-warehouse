const test = require('node:test');
const assert = require('node:assert/strict');
const { encrypt, decrypt, validate, arrange } = require('../js/private-bank.js');
const sample = {
  id: 'simulation-1', format:'Traditional', type:'Multiple choice', stem:'Choose letter B.',
  records:[['Clinical record','Synthetic interface test.']], why:'B is the requested letter.',
  whyZh:'本题要求选择字母 B。', parts:[{label:'Letter',options:['A','B'],keys:[1],n:1}], rule:'zeroOne'
};

test('separate random AES-256 keys and 96-bit IVs, interoperable envelope and bit-for-bit round trip',async () => {
  const one=await encrypt([sample]),two=await encrypt([sample]);
  assert.equal(one.envelope.schema,'nclex-private-v1');
  assert.equal(Buffer.from(one.key,'base64').length,32);
  assert.equal(Buffer.from(one.envelope.iv,'base64').length,12);
  assert.notEqual(one.key,two.key); assert.notEqual(one.envelope.iv,two.envelope.iv);
  assert.deepEqual(await decrypt(one.envelope,one.key),[sample]);
  assert.ok(!JSON.stringify(one.envelope).includes(sample.stem));
  assert.ok(!JSON.stringify(one.envelope).includes(one.key));
  const c=require('node:crypto'), bytes=Buffer.from(one.envelope.ciphertext,'base64');
  const dec=c.createDecipheriv('aes-256-gcm',Buffer.from(one.key,'base64'),Buffer.from(one.envelope.iv,'base64'));
  dec.setAuthTag(bytes.subarray(-16));
  const plain=Buffer.concat([dec.update(bytes.subarray(0,-16)),dec.final()]);
  assert.deepEqual(JSON.parse(plain.toString()),[sample]);
});

test('wrong key, truncated key and tampering cannot unlock a bank',async () => {
  const {envelope,key}=await encrypt([sample]), wrong=await encrypt([sample]);
  await assert.rejects(decrypt(envelope,wrong.key));
  await assert.rejects(decrypt(envelope,'QQ=='));
  const cipher=Buffer.from(envelope.ciphertext,'base64'); cipher[0]^=64;
  await assert.rejects(decrypt({...envelope,ciphertext:cipher.toString('base64')},key));
});

test('rejects incomplete questions, duplicate identifiers and malformed structured controls',() => {
  for (const value of [[], [sample,sample],[{...sample,why:''}],
    [{...sample,parts:[{label:'L',options:['a','b'],n:1,keys:[9]}]}],
    [{...sample,case:'Group',step:1}],[{...sample,type:'Bow-tie'}]]) {
    assert.throws(()=>validate(value));
  }
});
test('adjacent case stages remain ordered even if imported out of sequence',() => {
  const stages=[6,2,5,4,1,3].map(step=>({...sample,id:'case-'+step,case:'Synthetic case',step}));
  const bank=[stages[0],sample,...stages.slice(1)];
  assert.deepEqual(arrange(validate(bank)).map(q=>q.id),['case-1','case-2','case-3','case-4','case-5','case-6',sample.id]);
});
