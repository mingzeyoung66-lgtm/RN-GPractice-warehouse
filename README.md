# NCLEX-RN 练习

[练习入口](https://mingzeyoung66-lgtm.github.io/RN-GPractice-warehouse/v6-preview/private-study.html)提供两个入口。

- 免费试用包含 3 道原创题。
- 授权口令练习需要管理员私下交付的加密包和授权口令。两者均在浏览器本地处理。

新版封包 `nclex-private-v2` 使用 PBKDF2-HMAC-SHA-256（600,000 次、随机 16 字节盐）派生 AES-256-GCM 密钥。每个封包使用随机 12 字节 IV 和 128 位认证标签。管理员可通过 `v6-preview/js/private-bank.js` 导出的 `encrypt(bank, passphrase)` 在本机打包。使用高熵随机口令，并通过受控渠道交付。密文、原题和口令均应保存在公开仓库之外。

浏览器解密后的内容可被授权客户端提取，密文副本允许离线尝试口令。需要独立授权、撤销访问或更严格的内容隔离时，应使用受控后端和私有存储。旧版已分发副本无法通过新版口令撤回。
