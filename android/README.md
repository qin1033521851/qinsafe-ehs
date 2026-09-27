# Android APK

该目录将覃安EHS（QinSafe EHS）网页界面封装为自包含 Android WebView 应用。法规种子数据随 APK 打包，检索、详情和企业适用性可离线使用；打开官方来源需要联网。

## 构建要求

- JDK 17
- Android SDK Platform 35
- Android SDK Build Tools 35.0.0
- Gradle 8.9 / Android Gradle Plugin 8.7.3

首次构建运行项目根目录的 `scripts/bootstrap-android.ps1`，它会把构建工具安装到项目内的 `.tooling` 目录，并生成可直接安装的调试签名 APK。

调试 APK 仅用于内部审核和侧载安装，不用于应用商店发布。正式发布前需创建并安全备份独立的发布签名密钥。
