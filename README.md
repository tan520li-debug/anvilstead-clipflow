# anvilstead ClipFlow

anvilstead ClipFlow 是短视频生成与剪辑技术的网页工作台。它把文案、图片和已有片子收成一条能剪的成片：文生视频、图生视频、视频生视频，再加上时间轴剪辑、字幕、配音、配乐和音效。面向抖音、小红书、TikTok、Instagram Reels 和 Facebook Reels。

产品在 [https://anvilstead.com](https://anvilstead.com)。[https://studio.anvilstead.com](https://studio.anvilstead.com) 打开的是同一套工作台。

## 视频生成与剪辑

- 文生视频：从口播文字生成一条带镜头和字幕的成片。
- 图生视频：用素材库里的图片做画面。
- 视频生视频：在上传的片子上重剪。
- 剪辑台：时间轴、预览、分割、转场、调色、运镜、封面。
- 声音：配音、配乐、音效和声音克隆的录音入口。合成在服务器上完成。

这个仓库是上述工作台的网页源代码。生成、配音和配图的服务器程序不在这里。

这个仓库只有浏览器里的剪辑界面：时间轴、预览、字幕、素材库、模型设置。生成、配音、声音克隆和配图在 anvilstead.com 的服务器上完成，那些代码不在这里。

## 运行

需要 Node.js 22 或更高版本。

```bash
npm install
npm run dev
```

浏览器打开 `http://127.0.0.1:5173`。页面上的生成请求会转到 `https://anvilstead.com`。模型名称和 API Key 由使用者自己填写，保存在这台浏览器里。

出品人：合肥拓路人信息科技有限公司

- QQ 群：1139276565
- Gmail：tan520li@gmail.com
- WhatsApp：15856918353

协议：[anvilstead ClipFlow 开源协议](协议.md)  
源代码许可：[MIT](LICENSE)
