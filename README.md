# 回桌

[打开回桌](https://dandanyifu-spec.github.io/huidesk/) · [MIT 许可证](./LICENSE)

回桌是一个中文番茄钟。想直接开始时，点「开始学习」设置时长和轮数。还没准备好时，点「拉我回桌」，从起身活动和两道题开始。

## 使用

- 活动持续 15 秒，可以随时结束。喝水回来或坐到桌前后，可以选择四分钟冥想。
- 每轮默认 35 分钟，共 3 轮。达到目标后可以继续学习，点击「结束本轮」结算。
- 离开标签页或窗口会暂停计时，回到页面后手动继续。多标签打开时，另一页需要明确接管才能写入。
- 右上角的「专注音乐」提供细雨、海浪、溪流、氛围音乐和白噪音，默认静音。可用立体声耳机低音量试听 16 Hz 双耳节拍。暂停和离开页面时停止播放。
- 系统开启减弱动态效果时，光带和光团改为静态显示。

## 数据和离线使用

学习记录存放在当前浏览器的 IndexedDB 中。应用没有账号系统，也不会把记录上传到服务器。更换浏览器、设备或网站地址后不会自动同步。清除网站数据会删除相应记录。

在线版按需加载声音。需要离线使用时，可从源码构建一个内嵌界面和全部声音的 HTML 文件。请保留固定的文件路径。

## 从源码运行

使用 Node.js 24，在仓库根目录执行以下命令。构建和规则测试无需安装第三方软件包。

```sh
node --test tests/model.test.mjs
node build.mjs
node serve.mjs
```

打开 [本机预览](http://127.0.0.1:4178/) 或直接用浏览器打开生成的 `dist/回桌.html`。按 Ctrl+C 停止本地服务。

在线版入口是仓库根目录的 `index.html`。使用 GitHub Pages 时选择 `main` 分支的根目录，保留 `.nojekyll` 和 `sounds/`。如需修改功能，请编辑源文件后重新构建离线版。

## 验证

浏览器测试使用隔离的 Playwright 浏览器配置。安装 Playwright 并提供 Chromium，或设置 `DESK_PLAYWRIGHT` 和 `DESK_EDGE` 分别指向 Playwright 模块与 Edge 可执行文件。先运行构建，再执行以下命令。

```sh
node tests/desktop.mjs test-results
node tests/recovery.mjs test-results focus
node tests/recovery.mjs test-results demo
node tests/recovery.mjs test-results med
node tests/recovery.mjs test-results minute
node tests/recovery.mjs test-results risk
```

这些测试覆盖界面切换、音频输出、冥想、计时、多标签接管和保存失败恢复。

## 许可

项目按 [MIT 许可证](./LICENSE) 开源。光带、流体圆球和冥想音源沿用 Desk 原型。仓库内的环境声和氛围音乐由 Sound 生成并处理为循环音轨。白噪音和双耳节拍由浏览器本地合成。
