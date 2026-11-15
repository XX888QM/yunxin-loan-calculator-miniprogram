# Trademark notice / 商标声明

The PolyForm Noncommercial License 1.0.0 in [LICENSE](LICENSE) applies to the source code only, and only for noncommercial purposes. It does not grant any
right to use the "Yunxin" / "云鑫" name, the logo, or the brand images in
`assets/` (`logo.png`, `share-cover.png`). These trademark and brand rights are
reserved by Shaanxi Yunxin Industrial Co., Ltd. Modified or redistributed versions
must use their own name and logo, and must not suggest that they are the official
Mini Program or are endorsed by the company. Commercial use of the source code
requires a separate written license; open an issue in this repository to ask.

[LICENSE](LICENSE) 中的 PolyForm Noncommercial License 1.0.0 仅适用于源代码，且只限非商业用途；不包括“云鑫”名称、logo 及 `assets/` 目录下的品牌图片
（`logo.png`、`share-cover.png`），相关商标及品牌权利由陕西云鑫实业有限公司保留。
修改版或再分发版本请换用自己的名称和 logo，不得让人误以为是官方小程序或与本公司有关联。
源代码如需商用，须另行取得书面授权，可在本仓库提 Issue 联系。

换名称时要改的位置：`app.json` 和 `pages/index/index.json` 的 `navigationBarTitleText`、`pages/index/index.js` 的分享标题、`utils/pdf.js` 的两处 PDF 抬头，
以及 `assets/logo.png`、`assets/share-cover.png` 两张图；`tests/page.test.js`、`tests/pdf.test.js` 里锁定名称的断言要一起改。
