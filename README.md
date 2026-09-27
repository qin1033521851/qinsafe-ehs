# 覃安EHS（QinSafe EHS）

**覃安EHS**，英文品牌名 **QinSafe EHS**，是一个面向中国境内生产经营单位和 EHS 从业者的法规标准智能助手，用于可信检索安全生产、职业卫生、生态环境和特种设备相关法规与标准，并为后续的企业适用性判断、合规义务清单、更新预警和 MCP/API 调用建立统一底座。

## 当前可审核成果

- 可运行的中文 Web 界面，包含总览、法规标准库、企业适用性画像和工具接口页。
- 关键词、标准号、类型、状态、领域和来源混合筛选。
- 首页输入联想和同义词扩展：支持“烟花”“环保”“危化”“PPE”“八大作业”等现场说法映射到正式主题。
- 30 组安全生产主题词典，覆盖综合安全、消防、职业健康、特种设备、有限空间、粉尘防爆、特殊作业、电气、机械、施工、矿山、冶金、交通、应急、事故、环保和危废等领域。
- 数据集 v0.2 已登记 43 份官方来源文档，并保留废止标准用于误用警示。
- QinSafe EHS App v0.3.1 支持 PWA 安装，并提供自包含 Android APK：内置法规数据可离线检索，官方来源链接按需联网打开。
- 文档详情展示：效力状态、实施日期、发布机关、适用地域、替代关系、内容权限和官方来源。
- 确定性适用性评分：根据行业、危害因素、设备和主题给出匹配理由，不让模型直接猜测。
- 面向 AI/企业系统的 REST 工具端点。
- 官方来源注册表、演示文档、变更提醒和数据质量标记。
- 数据校验脚本和自动化测试。

> 当前数据是用于验证产品结构的“小规模官方来源种子集”，不是完整法规库，也不构成法律意见。受限标准不在本项目中复制全文，只保存题录、摘要、状态和官方链接。

## 快速启动

本项目只使用 Node.js 内置能力，不需要安装第三方依赖。

```powershell
cd C:\Users\10335\Desktop\workspace\project_009_ehs_regulation_assistant
npm start
```

打开：<http://127.0.0.1:4173>

如需更换端口：

```powershell
$env:EHS_PORT=4300
npm start
```

## 质量检查

```powershell
npm run check
```

### 构建 Android APK

首次构建会在项目内下载 Android 命令行工具、SDK Platform 35、Build Tools 35.0.0 和 Gradle 8.9：

```powershell
npm run bootstrap:android
```

之后重新构建只需：

```powershell
npm run build:apk
```

APK 输出到 `outputs/QinSafe-EHS-v0.3.1-debug.apk`。该包使用调试签名，适合内部审核和侧载安装；正式上架前需改用独立发布签名。

支持 Android 8.0（API 26）及以上系统。APK 已内置当前 43 份法规标准种子数据，核心检索和企业适用性判断无需联网；只有打开官方来源页面时才需要网络。

手机安装时，将 APK 发送到手机并在文件管理器中打开。Android 会要求为本次使用的文件管理器或浏览器开启“允许安装未知应用”；只应安装从本项目生成且 SHA-256 一致的文件。

该命令会先验证数据字段、来源关系、URL、状态和 ID，再运行检索与适用性测试。

## 主要接口

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/api/health` | 服务健康状态 |
| `GET` | `/api/meta` | 数据集版本、核验日期和边界说明 |
| `GET` | `/api/stats` | 文档、来源、状态和权限统计 |
| `GET` | `/api/sources` | 官方来源注册表 |
| `GET` | `/api/suggestions` | 首页关键词、俗称、主题和文档联想 |
| `GET` | `/api/documents` | 检索和筛选文档 |
| `GET` | `/api/documents/:id` | 查看单个文档详情 |
| `POST` | `/api/applicability` | 根据企业画像评估适用性 |
| `POST` | `/api/tools/search_documents` | 面向 AI 的检索工具 |
| `POST` | `/api/tools/get_document_status` | 查询标准或法规当前状态 |
| `POST` | `/api/tools/check_applicability` | 面向 AI 的适用性工具 |
| `POST` | `/api/tools/find_replacement_chain` | 查询替代关系 |

## 项目结构

```text
data/                 官方来源注册表和种子文档
docs/                 架构、数据策略、审核指南和后续路线
public/               无构建步骤的前端界面
scripts/              数据质量校验脚本
src/                   Node.js 服务和检索/适用性逻辑
tests/                 自动化测试
```

## 设计底线

1. 每条结论都必须能回到官方来源。
2. 现行、即将实施、分阶段实施、废止和待复核必须分开。
3. 标准全文能否使用与标准能否查到是两件事。
4. 受限内容只做题录和官方跳转；企业正版文件只进入私有库。
5. 版本差异由确定性程序生成，AI 只做影响摘要。
6. 高风险法律判断必须提示人工复核。

## 文档入口

- [系统架构](docs/architecture.md)
- [数据源与授权策略](docs/data_source_policy.md)
- [第一轮审核指南](docs/review_guide.md)
- [路线图](docs/roadmap.md)
