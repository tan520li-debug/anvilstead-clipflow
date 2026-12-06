# anvilstead ClipFlow

短视频生成与剪辑工作台。把口播文案、图片和已有片子做成一条成片，再在时间轴上剪完。面向抖音、小红书、TikTok、Instagram Reels 和 Facebook Reels。

线上产品：[https://anvilstead.com](https://anvilstead.com)  
同一工作台：[https://studio.anvilstead.com](https://studio.anvilstead.com)

## 功能

- **文生视频**：由口播文字生成带镜头和字幕的成片。
- **图生视频**：用素材库中的图片作画面。
- **视频生视频**：对上传的片子重剪。
- **剪辑**：时间轴、预览、分割、转场、调色、运镜、封面。
- **声音**：配音、配乐、音效，以及声音克隆的录音入口。

本仓库是这个工作台的网页源代码。成片生成、配音和配图由 [anvilstead.com](https://anvilstead.com) 提供。

## 本地运行

需要 Node.js 22 或更高版本。

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173`。生成请求发往 `https://anvilstead.com`。模型名称和 API Key 填写在页面右上角，保存在本机浏览器中。

## 联系

合肥拓路人信息科技有限公司

- QQ 群：1139276565
- Gmail：tan520li@gmail.com
- WhatsApp：15856918353

## 许可

- [开源协议](协议.md)
- [MIT](LICENSE)
