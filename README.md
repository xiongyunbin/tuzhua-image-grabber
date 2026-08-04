# 图爪 Image Grabber

![图爪 Image Grabber 宣传横幅](store-listing/assets/promo-marquee-1400x560.png)

图爪是一个 Chrome Manifest V3 图片采集扩展。用户主动打开侧边栏后，它会扫描当前网页中的大图，过滤无关小图和重复变体，按页面展示顺序提供预览、筛选、批量下载、复制 URL 和 JSON 导出。

## 功能

- 提取 `img`、`picture/source`、`srcset`、懒加载属性、CSS 背景图、页面元数据和可访问 iframe 中的图片
- 保留大尺寸 GIF，过滤图标、头像、加载动画等小资源
- 合并同一图片的尺寸、格式和 CDN 变体，避免重复
- 按网页中的展示顺序排列结果
- 按最小宽高、图片类型和关键词筛选
- 批量下载、复制原图 URL、导出 JSON 清单
- 免费版每日 40 张下载额度，触顶后自动打开会员方案页
- 支持本地验签激活月付、年付和创始买断权益，无需登录
- 自定义文件名模板，并可按来源网站建立保存文件夹
- WebP / AVIF 在写入指定目录时转换为 PNG

## 界面预览

### 扫描与批量选择

![扫描网页大图并批量选择](store-listing/assets/screenshots/01-scan-and-preview.png)

### 按尺寸和类型筛选

![按尺寸和类型筛选图片](store-listing/assets/screenshots/02-filter-large-images.png)

### 文件夹与命名模板

![设置保存文件夹和文件名模板](store-listing/assets/screenshots/03-organize-and-name.png)

## 本地开发

1. 打开 `chrome://extensions`。
2. 开启“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本项目根目录。
5. 打开普通网页，点击工具栏中的“图爪 Image Grabber”。

运行测试：

```sh
npm test
```

生成 Chrome Web Store 上传包：

```sh
./scripts/build-store-package.sh
```

生成的 ZIP 位于 `dist/`。发布包只包含运行所需文件，不包含测试、私钥、竞品资料或开发文档。

## 隐私与限制

- 扩展仅在用户主动使用时扫描当前页面。
- 网页内容、图片 URL 和下载记录不会上传给开发者服务器。
- 偏好、每日下载额度计数、激活状态和目录授权只保存在本地浏览器中。
- Chrome Web Store、`chrome://` 页面和其他受保护页面不能扫描。
- 登录态、付费墙、防盗链或原站访问策略可能导致部分图片无法预览或下载。
- 用户应仅下载和使用自己有权使用的图片。

上架材料位于 `store-listing/`，隐私说明见 `PRIVACY.md` 和 `privacy.html`。

## 开源许可

本项目基于 [MIT License](LICENSE) 开源。
