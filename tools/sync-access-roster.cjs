const fs = require('node:fs/promises');
const path = require('node:path');
const newPrivateKey = require('./new-private-key.cjs');
const ring = require('../v6-preview/js/keyring.js');

const ownerId = '9aa6736ba73220008809304de105234f933cffb5703fb9ebf1059614dd7cfd1c';
const columns = ['序号','Key ID','使用人备注','权限类型','私钥明文','状态'];
const root = path.resolve(__dirname,'..');
const configPath = path.join(root,'v6-preview/bank/keyring.json');
const rosterPath = path.join(root,'ACCESS_ROSTER.md');

function readCsv(contents) {
  const input = contents.replace(/^\uFEFF/,'');
  const rows = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|$)/y;
  let row = [];
  while (field.lastIndex < input.length) {
    const match = field.exec(input);
    if (!match || !match[0]) throw Error('CSV 格式无效。');
    row.push((match[1]?.replaceAll('""','"') ?? match[2]).trim());
    if (match[3] !== ',') { if (row.some(Boolean)) rows.push(row); row = []; }
  }
  if (row.length) { row.push(''); rows.push(row); }
  if (JSON.stringify(rows.shift()) !== JSON.stringify(columns)) throw Error('CSV 表头与台账格式不符。');
  if (rows.some(row => row.length !== columns.length)) throw Error('每行须包含六列。');
  return rows.map(([number,id,note,permission,key,state]) => ({number,id,note,permission,key,state}));
}
function writeCsv(rows) {
  return '\uFEFF' + [columns,...rows.map(r => [r.number,r.id,r.note,r.permission,r.key,r.state])]
    .map(row => row.map(value => '"' + value.replaceAll('"','""') + '"').join(',')).join('\r\n') + '\r\n';
}
async function replaceFile(file, content, mode) {
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary,content,{mode,flag:'wx'});
    await fs.rename(temporary,file);
  } finally { await fs.rm(temporary,{force:true}); }
}
function escapeNote(note) {
  return note.replace(/[&<>|\\`*_[\]]/g,char => '&#' + char.charCodeAt(0) + ';');
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1) throw Error('用法：node tools/sync-access-roster.cjs [私有台账路径]');
  const ledgerPath = args[0] ? path.resolve(args[0]) : path.join(root,'.private/nclex-key-ledger.csv');
  const ledger = await fs.realpath(ledgerPath);
  const privateDir = path.join(await fs.realpath(root),'.private') + path.sep;
  if (ledger.startsWith(await fs.realpath(root) + path.sep) && !ledger.startsWith(privateDir)) {
    throw Error('台账必须放在仓库外或仓库根目录的 .private/ 中。');
  }
  const original = await fs.readFile(ledger,'utf8');
  const rows = readCsv(original);
  const owner = rows[0];
  if (owner?.number !== '1' || owner.id !== ownerId || owner.permission !== '永久' || owner.state !== '有效'
    || await ring.identify(owner.key) !== ownerId) throw Error('第一行必须保留本人原有的永久有效私钥。');
  const numbers = new Set(), ids = new Set();
  for (const [index,row] of rows.entries()) {
    const line = index + 2;
    if (!/^[1-9]\d*$/.test(row.number) || numbers.has(row.number) ||
        !['永久','阶段'].includes(row.permission) || !['有效','已废除'].includes(row.state) ||
        !row.note || row.note.length > 80 || /^[=+@-]/.test(row.note) || /[\r\n\x00-\x1f]|[A-Za-z0-9_\-]{32,}/.test(row.note)) {
      throw Error('请检查第 ' + line + ' 行的序号、公开备注、权限或状态。');
    }
    numbers.add(row.number);
    if (!row.id && !row.key && row.state === '有效') continue;
    if (!/^[a-f0-9]{64}$/.test(row.id) || ids.has(row.id) ||
        (row.state === '有效' && !row.key) || (row.key && await ring.identify(row.key) !== row.id)) {
      throw Error('第 ' + line + ' 行的 Key ID 或私钥不匹配。新增时请留空这两列。');
    }
    ids.add(row.id);
  }
  let rosterBefore = '';
  try { rosterBefore = await fs.readFile(rosterPath,'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const match of rosterBefore.matchAll(/^\| `([a-f0-9]{64})` \| .* \| (有效|已废除) \|$/gm)) {
    const row = rows.find(item => item.id === match[1]);
    if (!row) throw Error('请保留已登记的行。废除授权请改状态。');
    if (match[2] === '已废除' && row.state === '有效') throw Error('已废除的 Key ID 不能重新启用。请新增一行。');
  }
  const originalConfig = await fs.readFile(configPath,'utf8');
  const config = JSON.parse(originalConfig);
  const existing = new Map(config.recipients.map(slot => [slot.id,slot]));
  if ([...existing.keys()].some(id => !ids.has(id))) throw Error('台账缺少当前授权行，已停止同步。');
  const {dek} = await ring.unwrap(config,owner.key);
  let added = 0, revoked = 0;
  try {
    for (const row of rows) {
      if (row.state === '已废除') { if (existing.delete(row.id)) revoked++; continue; }
      if (existing.has(row.id)) continue;
      if (!row.id) row.key = await newPrivateKey(ids);
      const slot = await ring.wrap(row.key,config.bundleId,dek);
      row.id = slot.id;
      ids.add(slot.id);
      existing.set(slot.id,slot);
      added++;
    }
  } finally { dek.fill(0); }
  config.recipients = [...existing.values()];
  const publicRoster = '# 授权状态名录\n\n| Key ID | 备注 | 当前状态 |\n| --- | --- | --- |\n' +
    rows.map(row => '| `' + row.id + '` | ' + escapeNote(row.note) + ' | ' + row.state + ' |').join('\n') + '\n';
  const configText = JSON.stringify(config,null,2) + '\n';
  if (rows.some(row => row.key && (publicRoster.includes(row.key) || configText.includes(row.key)))) {
    throw Error('公开输出包含私钥，已停止同步。');
  }
  const csv = writeCsv(rows);
  // Save generated private keys before updating either public file so a retry can reuse them.
  if (csv !== original) await replaceFile(ledger,csv,0o600);
  if (configText !== originalConfig) await replaceFile(configPath,configText,0o644);
  if (publicRoster !== rosterBefore) await replaceFile(rosterPath,publicRoster,0o644);
  console.log('授权同步完成，新增 ' + added + ' 条，废除 ' + revoked + ' 条。');
}
main().catch(error => {
  console.error(error.code ? '台账或仓库文件操作失败（' + error.code + '）。' : error.message);
  process.exitCode = 1;
});
