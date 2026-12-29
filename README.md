# 回桌

[打开回桌](https://dandanyifu-spec.github.io/huidesk/) · [MIT 许可证](./LICENSE)

回桌是一个中文番茄钟。想直接开始时，点「开始学习」设置时长和轮数。还没准备好时，点「拉我回桌」，从起身活动和两道题开始。

## 使用

- 活动持续 15 秒，可以随时结束。喝水回来或坐到桌前后，可以选择四分钟冥想。
- 每轮默认 35 分钟，共 3 轮。达到目标后可以继续学习，点击「结束本轮」结算。
- 每轮开始时，光团会放大，操作按钮会淡出。轻触画面或按 Esc 可让光团缩回光点，显示计时操作。
- 离开标签页或窗口会暂停计时，回到页面后手动继续。多标签打开时，另一页需要明确接管才能写入。
- 右上角的「专注音乐」提供细雨、海浪、溪流、氛围音乐和白噪音，默认静音。可用立体声耳机低音量试听 16 Hz 双耳节拍。暂停和离开页面时停止播放。
- 系统开启减弱动态效果时，光带和光团改为静态显示。

## 数据和离线使用

学习记录先保存在当前浏览器的 IndexedDB 中。配置云同步后，可以用同一邮箱在电脑、手机和平板登录，查看合并后的已结算记录。启用同步前的旧记录可在原设备的「云同步」面板中手动合并。请在旧记录所在的同一浏览器配置和网页地址操作。

## 配置云同步

1. 在 Supabase 项目应用 [数据库迁移](./supabase/migrations/20261229000100_create_focus_records.sql)。迁移为每个账号建立独立的记录访问规则，同一账号内同一轮次只入库一次。
2. 启用邮箱登录。在 **Authentication → URL Configuration** 把 Site URL 设为 `https://dandanyifu-spec.github.io/huidesk/`，并把同一地址加入 Redirect URLs。打开 Supabase 默认邮件里的确认或登录按钮，页面会识别会话并自动打开云同步。免费项目使用内置邮件服务时不能修改邮件模板（首次登录通常是确认注册邮件）；内置服务只向项目团队邮箱发信，发送次数也有限，其他地址登录前需要配置 [自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)。
3. 在 [sync-config.mjs](./sync-config.mjs) 设置 `{url:'https://项目标识.supabase.co',key:'sb_publishable_…'}`。网页使用项目 URL 和可公开的 publishable key。数据库密码、Supabase secret key 与 SMTP 凭据留在服务端。
4. 在两个浏览器配置里登录同一邮箱。结算一轮后，在第二个浏览器点「云同步 → 立即同步」检查该条记录。断开第一个浏览器的网络再结算一轮，恢复网络后检查是否成功补传。用另一账号确认历史不会混在一起。

云同步入口位于首页和学习记录页的底部。记录结算、恢复联网、返回页面时会尝试同步，也可以手动刷新。导入后，本机记录会归属当时登录的账号。其他账号只能看到自己的记录和本机尚未合并的访客记录。

单文件离线版继续使用本机记录。导入指的是当前网页地址下的记录，浏览器按地址隔离 IndexedDB。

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
node tests/sync.mjs
```

这些测试覆盖界面切换、音频输出、冥想、计时、多标签接管和保存失败恢复。同步测试使用模拟云端验证旧数据迁移、离线补传、去重和双账号隔离。正式启用还需用真实 Supabase 项目核对邮箱和数据库权限。

## 许可

项目按 [MIT 许可证](./LICENSE) 开源。光带、流体圆球和冥想音源沿用 Desk 原型。仓库内的环境声和氛围音乐由 Sound 生成并处理为循环音轨。白噪音和双耳节拍由浏览器本地合成。
