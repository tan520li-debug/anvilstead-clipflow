# anvilstead ClipFlow

网页工作台。产品在 [https://anvilstead.com](https://anvilstead.com)。[https://studio.anvilstead.com](https://studio.anvilstead.com) 打开的是同一套工作台。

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
