# 安全生产社会化服务智检系统

面向安全服务机构的客户企业检查、图片分析、规则/法规匹配、人工复核和 Word/PDF 报告归档系统。

## 文档入口

- [完整项目说明书](./PROJECT_MANUAL.md)
- [接口文档](./API_DOC.md)
- [设计文档](./DESIGN_DOC.md)
- [测试记录](./TEST_RECORD.md)
- [部署与运维](./DEPLOY.md)
- [数据库结构](./database/schema.sql)

## 技术栈

- 前端：uni-app + Vue 3 + Vite，支持 H5 和微信小程序。
- 后端：Node.js + Express，默认端口 `3000`。
- 数据库：MySQL 8.0，默认库 `ai_project`。
- AI：可配置视觉大模型，当前链路为事实抽取、规则匹配、条文检索和 AI 兜底。
- 报告：Word 可编辑版 + PDF 存档版。

## 快速启动

```powershell
npm --prefix project/backend install
npm --prefix project/uni-app-frontend install
npm --prefix project/backend start
npm --prefix project/uni-app-frontend run dev:h5
```

- 后端：`http://localhost:3000`
- H5：通常为 `http://localhost:5173`

`build:h5` 是一次性构建命令，完成后退出是正常行为；本地调试请使用 `dev:h5`。

## 配置

复制 `project/backend/.env.example` 为 `project/backend/.env`，填写 MySQL、模型、JWT 和加密密钥。真实密码、API Key 和 `.env` 不得提交 Git。

## 验证

```powershell
npm --prefix project/backend run check
npm --prefix project/backend test
npm --prefix project/uni-app-frontend run build:h5
npm --prefix project/uni-app-frontend run build:mp-weixin
```

## 本地演示库

```powershell
npm --prefix project/backend run reset:demo-db
npm --prefix project/backend run reset:demo-db -- --confirm
```

不带 `--confirm` 只展示计划。确认后重建 1 个管理员、3 个检查员、6 个演示企业及固定企业分配，并保留知识库、规则和模型配置。
