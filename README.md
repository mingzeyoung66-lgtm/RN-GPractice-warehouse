# NCLEX-RN 练习

[练习入口](https://mingzeyoung66-lgtm.github.io/RN-GPractice-warehouse/v6-preview/private-study.html)提供 3 道免费样题和专属私钥解锁。首次解锁自动拉取题库密文。每次解锁都要联网检查最新授权，解密在浏览器本机执行。题库密文、加密进度及记录保存在同一浏览器的 IndexedDB。

## 授权管理

`v6-preview/bank/NCLEX-2046.enc.json` 存放随机 256 位 DEK 经 AES-256-GCM 加密的题库。公开配置 `v6-preview/bank/keyring.json` 含题库 ID、密文 SHA-256 和各人的授权条目。每个条目包含私钥标识的 SHA-256、随机 16 字节盐、随机 12 字节 IV 和 AES-256-GCM 封装的 DEK。封装密钥采用 HKDF-SHA-256 从独立高熵私钥派生。私钥和 DEK 均在公开仓库外处理。

使用 Node.js 22+ 在可信本机运行。私钥文件的路径应指向仓库之外。请保留条目 ID 与使用人之间的私下对应关系。

```sh
node tools/keyring.cjs add v6-preview/bank/keyring.json /private/owner.key /private/new-user.key
node tools/keyring.cjs replace v6-preview/bank/keyring.json /private/owner.key /private/replacement.key OLD_ID
node tools/keyring.cjs remove v6-preview/bank/keyring.json OLD_ID
```

新增和替换会创建独立的随机私钥，向对应用户私下交付。只需将更新后的 `keyring.json` 提交到 GitHub 的发布分支，其他用户条目和题库密文无需改变。提交权限由 GitHub 管理。

删除条目后，官方页面下一次联网核验会拒绝该私钥。已经解锁的会话、客户端持有的 DEK、旧授权配置和旧题库副本无法撤回。公开 Git 历史可能保留旧条目。若要防止已撤销用户利用已知 DEK 访问未来题库，必须用新 DEK 重新加密新内容并重新封装给仍获授权的用户。
