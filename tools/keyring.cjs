const fs = require('node:fs');
const crypto = require('node:crypto');
const ring = require('../v6-preview/js/keyring.js');
const newPrivateKey = require('./new-private-key.cjs');
const {decrypt, validate} = require('../v6-preview/js/private-bank.js');

const read = path => fs.readFileSync(path, 'utf8');
const write = (path, value) => fs.writeFileSync(path, JSON.stringify(value, null, 2) + '\n');

async function main() {
  const [command, configFile, ...args] = process.argv.slice(2);
  if (command === 'init' && args.length === 3) {
    const [oldBundle, ownerKey, bundleFile] = args, owner = read(ownerKey).trim();
    const questions = validate(await decrypt(JSON.parse(read(oldBundle)),owner));
    const bundleId = crypto.randomUUID(), dek = crypto.randomBytes(32);
    try {
      const envelope = await ring.sealBank(questions,bundleId,dek);
      const bytes = Buffer.from(JSON.stringify(envelope) + '\n');
      const recipients = [await ring.wrap(owner,bundleId,dek)];
      fs.writeFileSync(bundleFile,bytes,{flag:'wx'});
      write(configFile,{schema:'nclex-keyring-v1',bundleId,sha256:await ring.hash(bytes),recipients});
    } finally { dek.fill(0); }
    return;
  }
  const config = JSON.parse(read(configFile));
  if (command === 'remove' && args.length === 1) {
    const index = config.recipients.findIndex(slot => slot.id === args[0]);
    if (index < 0 || config.recipients.length < 2) throw Error('找不到条目，或该条目是最后一把可用私钥。');
    config.recipients.splice(index,1);
    write(configFile,config);
    return;
  }
  if ((command === 'add' && args.length === 2) || (command === 'replace' && args.length === 3)) {
    const [authorizingKey, output, replaced] = args;
    const {dek} = await ring.unwrap(config,read(authorizingKey));
    try {
      const index = replaced ? config.recipients.findIndex(slot => slot.id === replaced) : -1;
      if (replaced && index < 0) throw Error('找不到要替换的授权条目。');
      const privateKey = await newPrivateKey(new Set(config.recipients.map(entry => entry.id)));
      const slot = await ring.wrap(privateKey,config.bundleId,dek);
      fs.writeFileSync(output,privateKey + '\n',{flag:'wx',mode:0o600});
      if (replaced) config.recipients[index] = slot;
      else config.recipients.push(slot);
      write(configFile,config);
      console.log(slot.id);
    } finally { dek.fill(0); }
    return;
  }
  throw Error('用法：keyring.cjs init|add|replace|remove <授权配置> …');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
