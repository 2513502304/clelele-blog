# Hpoi 本人收藏购买信息

## 当前结论与入口

用站点管理员 GitHub 账号登录后，在 `/hpoi` 找到藏品，点「我的入手记录」即可在卡片下查看这件藏品的购买日期、金额、渠道、方式和备注。封面仍链接到 Hpoi 官方详情。管理员打开收藏页时，浏览器预读一次私有索引。命中的卡片可直接展开，切换页面或隐藏标签页会释放这些数据。缺失的购买记录在展开时按该手办 ID 补取，核验本人身份和收藏记录后单独合入私有索引。失败可重试或前往后台检查 Hpoi 同步登录态。关注、想买不展示购买字段。

公开卡片的「藏品资料」与评分共用同一次详情读取，按来源提供的字段展示厂商、系列、作品、角色、比例、尺寸及材质。

管理页按入手月份和原币统计已填金额与未填价数量。点击月份、已知金额或未填价数量，可在原页查看对应记录并导出当前明细。无日期的入手记录单列。币种筛选适用于月度小计和明细，「仅看未填金额」与 CSV 导出作用于明细。只有单条补取的初始索引会标注为部分记录，完整同步成功后自动替换。

面板提供真实的 [Hpoi 官网登录](https://www.hpoi.net/user/login) 入口，可在官网完成其扫码登录。该登录只服务于 Hpoi 本站，与博客同步配置分别展示；博客不会嵌入或转发官网二维码，也不接收扫码确认后的浏览器 Cookie 充当第三方授权。目前没有接入官方委托授权，须等待正式集成资料。未建立博客同步连接时，仍可读取已有私有快照。

这是本人在收藏表单里填写的购买资料，不是商城订单或完整历史交易流水。当前已验证的表单提供状态、购买时间、渠道、金额、币种、购买方式、标签和备注。金额保留十进制字符串，空金额显示「未填写」，不会当作零，也不合计不同币种。记录按收藏记录 ID 保存与展示，相同商品的不同记录不合并；若 Hpoi 的当前表单只暴露一次记录，本实现不会推测或补造未返回的历史入手记录。

## 经过验证的 ID 与读取路径

三个数字属于不同命名空间，不能互换：

| 字段 | 来源 | 用途 |
| --- | --- | --- |
| `figureId` | 本人收藏列表真实链接 `/hobby/{figureId}` | 公开商品页面 |
| `itemId` | 该商品页的 `/album/new?itemType=hobby&itemId=…`、`/modal/hobby/republic?itemId=…` 与 `fn.init(fn, itemId, figureId)` | 读取已有收藏表单 |
| `collectionId` | 返回表单的 hidden `id` | 本人的收藏记录身份 |

同步顺序为本人收藏列表、真实商品详情、`POST /collect/hobby/get/{itemId}`。最后一个 POST 只读取现有编辑表单；代码从不调用修改端点 `/collect/hobby/add`。`itemId` 必须与表单 hidden `itemId` 一致，商品页若给出多个内部 ID 来源也必须一致。没有任何枚举或猜测 ID 的路径，单条补取只接收公开手办 ID，后台固定来源与账户。

每次手动启动或继续任务，首先读取 `/user/home`，只信任 `ul.hpoi-navpersonal` 已登录个人菜单里的精确 `/user/{uid}` 链接，以及「我的收藏」链接中的相同 UID。它们必须同时等于站点已配置的 Hpoi UID；其他用户的公开资料链接不能证明登录身份。首屏收藏页与商品详情也检查该菜单。Cookie 不跟随重定向，仅发送到固定的 Hpoi HTTPS 源站。

## 私有配置

复用已有 GitHub owner 登录和 HF S3 客户端，不引入新的服务或依赖。购买对象必须使用独立私有 bucket，不能复用公开 Gallery bucket。运行时需要：

- `HPOI_PURCHASES_COOKIE`：经过授权的本人 Hpoi 会话，仅通过服务器 Secret/私有环境注入。不要放入仓库、业务对象、浏览器存储或公共环境变量。
- 现有 `HF_S3_ACCESS_KEY_ID`、`HF_S3_SECRET_ACCESS_KEY`（兼容既有 AWS 命名回退）、`HF_S3_ENDPOINT`，可选 `HF_S3_REGION`。
- `HPOI_PURCHASES_BUCKET`：明确绑定独立的私有 bucket，没有 `HF_S3_BUCKET` 或默认值回退；代码拒绝默认公开 bucket `raw-datasets` 和与 `HF_S3_BUCKET` 相同的 bucket。
- 已为部署绑定独立 `hpoi-purchases-private`，通过官方元数据确认 `private:true` 且匿名读取返回 401。现有 Gallery 默认 bucket 已查明为公开，绝不能存放明文购买资料。若更换绑定，须先核验新 bucket 的私有属性及 IAM 范围；独立名称本身不会替代实际 ACL 核验。

对象固定存放在独立私有 bucket 的隔离前缀 `hpoi-private-purchases`，再以源账户的 SHA-256 命名；不使用 Gallery 公开 bucket 或数据前缀，也不返回对象地址或签名 URL。现有 Gallery 单图/批量签名接口只允许图片键，Hpoi 图片代理也只接受 hash 图片键，均无法读取这里的 JSON 或通过路径穿越跨入此前缀。购买 API 所有响应均为 `private, no-store`，不进入 CDN 缓存；管理员页面另设 `noindex`。

`cloudflare/container-worker.mjs` 允许将上述 bucket 名，以及可选的服务器会话 Secret 传入容器；`wrangler.container.jsonc` 只配置非密 bucket 名。管理员可从「更新服务器登录态」前往 Cloudflare，为生产 Worker 更新同名 Secret。容器启动后保留当时的环境，更改 binding 后需让新配置在容器下次启动时生效，参见 [Cloudflare Containers 官方说明](https://developers.cloudflare.com/containers/examples/env-vars-and-secrets/)。

「检查同步连接」会实际访问 Hpoi 并验证个人菜单。详情页补取失败时会带着条目 ID 进入管理页。「重试这件藏品」会从官网重新读取这件的购买记录，按收藏 ID 条件写入，再独立读取私有索引核对字段。没有会话时仍可读取已保存快照。没有确认私有存储时面板显示配置提示。会话过期、登录了其他账号、出现验证码、HTTP 错误、表单缺字段或 ID 不符时会停止，保留上一份完整快照，不把坏响应写成空结果。代码和测试不包含真实 Cookie、个人内部 ID 或购买字段样本；本功能不会自动设置生产 Secret。

## 有界任务与恢复

没有发现可复用的官方购买资料 batch API。现有 HTML 列表分页有明确页数，沿用其 GET 首屏与 POST 分页参数，每次 API 调用最多推进三步，所有 Hpoi 读取共享 20 秒期限，单次读取另限 10 秒与 2 MB。列表限制 100 页、10,000 个商品，私有检查点限制 8 MB，超限会暂停而不截断发布。

每页发现和每条成功读取均保存 durable 检查点。上一次完整快照与进行中记录分开保存，只有所有页和所有记录完成后才原子替换。HF ETag 条件写入保护并发更新，60 秒租约阻止多个窗口重复领取；写入确认丢失时先读回 revision。关闭面板会停止浏览器后续请求，服务器已开始的一小段仍可完成检查点；稍后点击「继续同步」会接着任务处理。失败不会自动后台重试，也不自动刷新 Hpoi。

若源列表在长时间同步中改变，本次结果仍是逐页读取的快照，不具备上游事务一致性；需要重新完成一次刷新以反映后续变动。若进行中的条目被移出收藏，或希望重新发现列表，可点击「重新开始同步」；它只重建匹配的未运行任务，保留上一次完整快照，并拒绝覆盖其他窗口正在推进的任务。分页元数据缺失、非空页数却返回空条目时拒绝发布。

## 公开资料核查

[RSSHub 的 Hpoi 用户动态实现](https://github.com/DIYgod/RSSHub/blob/6fab80821964d661f0f05f5bf45bf535152f841b/lib/routes/hpoi/user.ts)只从公开收藏列表提取名称、图片和展示文本，没有购买表单、完整分页或 batch 导出。[Hpoi 隐私政策](https://www.hpoi.net/privacy)第九条列明本人可查阅收藏、订单和账单记录，并可联系平台获取无法查阅的内容，但未承诺 CSV/Excel 导出或公开 API。这些资料不能用来证明未测试的购买字段或历史记录完整性。

## 验证

- `node --import tsx --test src/lib/hpoi/*.test.ts`：公开功能回归，以及购买解析、精度、身份校验、真实入口发现、缓存隔离、CAS、写入读回、并发租约和断点恢复。
- `node node_modules/@playwright/test/cli.js test --config playwright.hpoi-purchases.config.ts`：仅本地合成登录，校验 owner gate、跨源拦截、访客零新增购买请求、缓存命中、单条补取、失败保留快照、未填写金额、无浏览器持久化和窄屏布局。
- `node node_modules/astro/astro.js check`、`DEPLOY_TARGET=cloudflare-container node node_modules/astro/astro.js build`，以及改动路径的 Biome 检查。

本地浏览器测试使用合成数据并拦截购买请求，不访问真实 Hpoi 会话。已由授权会话持有者使用实际 source 对指定本人样本完成个人菜单校验、列表发现、内部 ID 与独立收藏 ID 读取，核对状态、购买时间、渠道、金额币种和入手形式与原界面一致，金额精度核对通过。部署后的会话状态以管理页「检查同步连接」的实时结果为准。
