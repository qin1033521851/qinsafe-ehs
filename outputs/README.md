# 构建产物

Android 构建完成后，本目录会生成：

- `EHS-Compass-v0.3.0-debug.apk`：内部审核和直接安装使用的调试签名 APK。
- `EHS-Compass-v0.3.0-debug.apk.sha256`：文件完整性校验值。

APK 为生成文件，不提交到 Git；重新构建时运行 `npm run build:apk`。

## 手机安装

1. 将 APK 文件传到 Android 8.0 或以上手机。
2. 在手机文件管理器中点开 APK。
3. 按系统提示，仅为当前文件管理器开启“允许安装未知应用”。
4. 安装后从桌面打开 `EHS Compass`。

调试签名包可能触发 Android 或 Play Protect 的来源提醒，这是侧载内部测试包的常见提示。不要绕过系统的恶意软件警告；只安装由本项目构建且与 `.sha256` 文件一致的 APK。
