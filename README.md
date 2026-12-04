# NCLEX-RN 练习

[练习入口](https://mingzeyoung66-lgtm.github.io/RN-GPractice-warehouse/v6-preview/private-study.html)提供 3 道免费样题和专属私钥解锁。首次解锁自动拉取题库密文。每次解锁都要联网检查最新授权，解密在浏览器本机执行。题库密文、加密进度及记录保存在同一浏览器的 IndexedDB。

## 授权管理

`v6-preview/bank/NCLEX-2046.enc.json` 存放随机 256 位 DEK 经 AES-256-GCM 加密的题库。公开配置 `v6-preview/bank/keyring.json` 含题库 ID、密文 SHA-256 和各人的授权条目。每个条目包含私钥标识的 SHA-256、随机 16 字节盐、随机 12 字节 IV 和 AES-256-GCM 封装的 DEK。本人永久授权用 PBKDF2-HMAC-SHA-256（600,000 次迭代）派生封装密钥，既有其他授权沿用 HKDF-SHA-256。私钥和 DEK 均在公开仓库外处理。

私有台账保存在本机的 `.private/nclex-key-ledger.csv`，该目录及 CSV 文件均由 `.gitignore` 排除。公开的 [授权状态名录](ACCESS_ROSTER.md) 仅列出 Key ID、可公开的备注和状态。

1. 新增人员时，在私有台账新增一行，填序号、可公开的备注和权限类型，状态填「有效」。Key ID 和私钥明文两列留空。同步工具会生成独立随机的 8 位私钥（2 个大写字母与 6 个数字，位置随机），并回填由私钥派生的 Key ID。
2. 废除人员时，将原行状态改为「已废除」。保留该行，便于名录记录历史状态。「阶段」是台账分类，到期时手动修改状态。
3. 把修改后的台账私下交给管理员同步，或在可信本机用 Node.js 22+ 执行 `node tools/sync-access-roster.cjs`。可传入仓库外的台账路径作为唯一参数。同步会保护第一行的本人永久授权，并更新私有台账、`keyring.json` 与公开名录。
4. 将更新后的 `v6-preview/bank/keyring.json` 与 `ACCESS_ROSTER.md` 在同一提交中推送。按人私下交付新私钥。名录备注会公开，请只填写可公开的别名或说明。

8 位私钥的猜测空间小于旧版长私钥。公开 Key ID 可以用于离线核对猜测，盐、IV 和 AES-GCM 封装不会提高私钥本身的熵。

删除条目后，官方页面下一次联网核验会拒绝该私钥。已经解锁的会话、客户端持有的 DEK、旧授权配置和旧题库副本无法撤回。公开 Git 历史可能保留旧条目。若要防止已撤销用户利用已知 DEK 访问未来题库，必须用新 DEK 重新加密新内容并重新封装给仍获授权的用户。
