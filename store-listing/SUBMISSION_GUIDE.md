# Chrome Web Store 提交流程

本指南按 2026 年 7 月 3 日可查的 Chrome 官方规则整理。

## 1. 注册开发者账号

访问 Chrome Web Store Developer Dashboard，接受开发者协议并支付一次性注册费。建议使用长期维护、经常检查的专用发布邮箱。账号创建后邮箱不能直接更换；开发者联系邮箱必须验证。

如果扩展提供购买附加功能或订阅，Google 要求开发者账号在某些情况下提供实体地址。当前 `1.0.4` 包含本地免费额度和会员方案引导页；接入真实支付前，应在开发者账号资料、商店描述、隐私说明和测试说明中补充对应披露。

## 2. 部署公开页面

将 `store-listing/site/` 部署到稳定的公开 HTTPS 网站，至少获得三个地址：

- 产品主页：`https://你的域名/`
- 隐私政策：`https://你的域名/privacy.html`
- 支持页面：`https://你的域名/support.html`

隐私政策 URL 是必填合规项，内容必须与扩展行为及后台数据披露一致。

## 3. 构建和上传

在项目根目录运行：

```sh
npm test
./scripts/build-store-package.sh
```

上传 `dist/tuzhua-image-grabber-1.0.4.zip`。ZIP 根目录中必须直接包含 `manifest.json`，不能再套一层文件夹。每次重新上传的版本号必须高于上一次。

## 4. 填写后台页面

- Store Listing：使用 `LISTING_ZH_CN.md`，上传 `assets/` 中的图标、截图和宣传图。
- Privacy：使用 `PRIVACY_FIELDS_ZH_CN.md`，逐项解释权限，声明不使用远程代码，并如实披露网站内容与当前页面 URL 的本地处理。
- Distribution：内测先选 Private 或 Unlisted；公开发布时选择 Public 和目标地区。
- Test instructions：使用 `REVIEW_NOTES_ZH_CN.md`。当前版本不需要账号、支付凭据或真实付款。

## 5. 提交策略

首次提交建议选择延迟发布。审核通过后有最长 30 天的手动发布时间窗口，可先完成最终安装验收再公开。请求 `<all_urls>` 和网络修改能力可能触发更长的人工审核，这是正常的敏感权限审查。

## 官方依据

- 注册开发者账号：https://developer.chrome.com/docs/webstore/register/
- 设置开发者账号：https://developer.chrome.com/docs/webstore/set-up-account/
- 准备扩展与 ZIP：https://developer.chrome.com/docs/webstore/prepare
- 发布流程：https://developer.chrome.com/docs/webstore/publish/
- 商店页面与图片尺寸：https://developer.chrome.com/docs/webstore/best-listing
- 隐私字段与权限说明：https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- 开发者计划政策：https://developer.chrome.com/docs/webstore/program-policies/policies
- 用户数据与最小权限：https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
