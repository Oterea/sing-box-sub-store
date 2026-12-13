
# Sub-Store 脚本

这里的脚本分为两类：处理订阅节点的脚本，以及生成或推送结果的文件脚本。

## 目录

- [推荐流程](#推荐流程)
- [`rename.js`](#renamejs)
- [`sing-box-col.js`](#sing-box-coljs)
- [`push-info.js`](#push-infojs)
- [脚本 FAQ](#脚本-faq)
- [其他脚本](#其他脚本)

## 推荐流程

单机场：

```text
Sub-Store 订阅
  ↓ 节点操作：rename.js
  ↓ 节点操作：旗帜操作（可选）
Sub-Store 已处理订阅
  ↓ 文件内容 + sing-box-col.js
最终 sing-box 配置
```

多机场组合：每个子订阅分别执行 `rename.js` 和旗帜操作，组合订阅本身不再执行改名操作。在文件脚本中使用 `sing-box-col.js`，并传入 `type=col`。

## rename.js

脚本地址：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/rename.js
```

在 Sub-Store 的“订阅 → 节点操作”中添加。它负责：

- 统一机场前缀；
- 统一地区名称；
- 统一节点编号；
- 为后续地区策略组提供稳定的节点名称。

例如：

```text
原始名称：深港专线 01
处理结果：naixi Hong Kong 01
加旗帜后：🇭🇰 naixi Hong Kong 01
```

### 常用参数

参数写在脚本 URL 的 `#` 后面，多个参数使用 `&` 连接。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `name=xxx` | 当前订阅名称 | 设置节点中的机场前缀 |
| `in=zh` / `in=flag` / `in=quan` / `in=en` | 自动识别 | 指定原节点名称使用的地区格式 |
| `out=quan` | `quan` | 输出英文全称，例如 `Hong Kong`；也可使用 `cn`、`en`、`flag` |
| `flag` | 关闭 | 由脚本在节点名称前添加国旗 |
| `fgf=xxx` | 空格 | 设置机场前缀或国旗后的分隔符 |
| `sn=xxx` | 空格 | 设置地区与编号之间的分隔符 |
| `one` | 关闭 | 只有一个节点的地区不显示末尾 `01` |
| `nf` | 关闭 | 将 `name` 前缀放到节点名称最前面 |
| `nm` | 关闭 | 保留无法识别地区的节点 |
| `clear` | 关闭 | 清理常见的套餐、流量、到期等无效名称 |
| `blkey=关键词` | 无 | 保留指定关键词；多个关键词用 `+` 连接，可用 `>` 改名 |
| `blgd` | 关闭 | 保留家宽、IPLC、IEPL 等特殊标识 |
| `bl` | 关闭 | 保留倍率等特殊标识 |
| `nx` | 关闭 | 保留普通倍率和无倍率节点 |
| `blnx` | 关闭 | 只保留高倍率节点 |
| `blpx` | 关闭 | 按保留标识排序 |
| `blockquic=on` | 不处理 | 将节点的 QUIC 相关传输参数改为阻止状态 |

通常只需要使用默认值，或添加 `name=xxx`。脚本默认会自动使用当前 Sub-Store 订阅名称作为机场前缀。

### 示例

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/rename.js#name=naixi
```

使用脚本添加国旗：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/rename.js#name=naixi&flag
```

不要把 `rename.js` 同时添加到组合订阅上，也不要在 `rename.js` 前面先执行旗帜操作，否则脚本可能无法正确识别原始地区。

## sing-box-col.js

脚本地址：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js
```

在 Sub-Store 的“文件”中：

1. 创建本地配置文件；
2. 把新版 1.14 模板内容作为文件内容；
3. 添加这个脚本操作。

脚本会：

- 读取处理后的订阅；
- 建立节点与机场的归属关系；
- 生成机场 AUTO、SMART 和地区策略组；
- 自动填充模板中成员为空数组的 selector；
- 将动态生成的策略组和真实节点写入模板；
- 处理空策略组，输出完整的 sing-box 配置。

当前脚本与新版 1.14 模板配套使用。旧版模板未声明完整的主代理组和业务策略组，不兼容当前脚本。

### 参数

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `name=xxx` | 无 | 读取指定的 Sub-Store 订阅或组合订阅 |
| `type=col` | 单订阅 | 按组合订阅生成多机场策略组 |
| `autointerval=30s` | 不写入 | 设置机场 AUTO 和地区组的测速间隔 |
| `auto=region\|node` | `region` | `<机场> AUTO` 使用地区组或直接使用真实节点 |
| `autotype=urltest\|smart` | `urltest` | 设置机场 AUTO 和地区组的自动选择类型 |
| `smart=on` | 关闭 | 生成 `<机场> SMART` 节点选择组，供 sing-box-smart 使用 |
| `strip-ech=on` | 关闭 | 删除节点中的 `tls.ech` |

`autointerval` 不传时不会向生成的策略组写入 `interval`，由 sing-box 使用自己的默认值。

`auto` 只接受 `region` 或 `node`，其他值按默认的 `region` 处理。

`autotype` 默认使用 `urltest`，只有显式传入 `smart` 时才使用 `smart` 类型。使用 `smart` 类型需要实际运行的 sing-box 内核支持。

`smart` 和 `strip-ech` 都必须显式传入 `on` 才会生效。

原来的 `manual` 参数已取消，真实节点直接平铺到主代理组和各业务策略组中。

### 示例

单机场：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi
```

组合订阅：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=all&type=col
```

需要 AUTO 直接测速机场全部节点时：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi&auto=node
```

设置自动选择组的测速间隔：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi&autointerval=30s
```

使用内核的 smart 出站类型：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi&autotype=smart
```

接入 sing-box-smart：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi&smart=on
```

删除节点中的 ECH 配置：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=naixi&strip-ech=on
```

多个参数可以通过 `&` 连接，例如：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box-col.js#name=all&type=col&autotype=smart&smart=on
```

### 策略组生成机制

主代理组和业务策略组由 JSON 模板声明，脚本负责生成机场、地区策略组以及填充成员。

新版 1.14 模板默认包含：

- `proxy`
- `YouTube`
- `Google`
- `AI`
- `GitHub`
- `Telegram`

脚本根据订阅中的节点动态生成：

| 策略组 | 类型 | 成员 |
| --- | --- | --- |
| `<机场> AUTO` | `urltest` / `smart` | 该机场的地区组或真实节点 |
| `<机场> SMART` | `selector` | 该机场的所有真实节点，仅在 `smart=on` 时生成 |
| 地区组 | `urltest` / `smart` | 对应地区的真实节点 |

`proxy` 和各业务策略组共享这些动态生成的策略组及真实节点。

| 成员 | proxy | 业务策略组 |
| --- | --- | --- |
| `proxy` | — | ✓ |
| `direct` | — | ✓ |
| 各机场 AUTO | ✓ | ✓ |
| 各机场 SMART（可选） | ✓ | ✓ |
| 各地区组 | ✓ | ✓ |
| 所有真实节点 | ✓ | ✓ |

成员按照机场 AUTO、机场 SMART、地区组、真实节点的顺序填充。真实节点保留订阅返回的排列顺序。

各业务策略组默认跟随 `proxy`，也可以独立选择其他策略组、真实节点或直连。

AI 策略组与其他业务组使用相同的成员，不限制节点所属地区。

不再生成独立的 MANUAL 策略组。需要手动选择节点时，直接在 `proxy` 或对应的业务组中选择即可。

各业务组只引用已有的自动选择组，不会重复创建 AUTO、SMART 或地区组。

### AUTO 成员结构

默认使用 `auto=region`：

```text
机场 AUTO
├── Hong Kong
│   ├── Hong Kong 01
│   └── Hong Kong 02
└── Singapore
    ├── Singapore 01
    └── Singapore 02
```

使用 `auto=node`：

```text
机场 AUTO
├── Hong Kong 01
├── Hong Kong 02
├── Singapore 01
└── Singapore 02
```

`auto` 只影响机场 AUTO 的成员结构，不影响地区组的生成，也不影响主代理组和业务组的成员。

### 内核 Smart 与 sing-box-smart

`autotype=smart` 和 `smart=on` 是两个独立的参数。

| 对比 | `autotype=smart` | `smart=on` |
| --- | --- | --- |
| 作用 | 修改 AUTO 和地区组的类型 | 额外生成机场 SMART 组 |
| 策略组类型 | `smart` | `selector` |
| 节点选择方式 | 内核自动选择 | 外部程序控制 |
| 默认启用 | 否 | 否 |
| 是否需要内核支持 smart 类型 | 是 | 否 |

使用 `autotype=smart` 时，机场 AUTO 和地区组由支持 smart 类型的内核进行自动选择，脚本同时为这些组设置 `expected_status: "204"`。

使用 `smart=on` 时，脚本会生成包含机场全部真实节点的 selector，供 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 通过 Clash API 检测和切换节点。

两个参数可以单独使用，也可以同时使用。

### 模板策略组填充机制

模板中成员为空数组的 selector 会由脚本自动填充。

例如：

```json
{
    "tag": "Google",
    "type": "selector",
    "outbounds": []
}
```

脚本根据当前订阅生成对应的成员列表，例如：

```json
{
    "tag": "Google",
    "type": "selector",
    "outbounds": [
        "proxy",
        "direct",
        "naixi AUTO",
        "🇭🇰 naixi Hong Kong",
        "🇸🇬 naixi Singapore",
        "🇭🇰 naixi Hong Kong 01",
        "🇸🇬 naixi Singapore 01"
    ],
    "interrupt_exist_connections": true
}
```

其中：

- `proxy` 直接包含共享策略组和真实节点，不引用自身；
- 其他空 selector 在共享成员之前加入 `proxy` 和 `direct`；
- 已经声明非空成员列表的 selector 不会被重新填充成员；
- `interrupt_exist_connections` 默认由脚本设置为 `true`，模板显式指定 `false` 时保留该值；
- 未指定 `default` 且没有已保存选择时，selector 默认选择第一个成员。

模板中的空数组只是占位定义，必须经过脚本处理后才能作为完整配置使用。

### 自定义业务策略组

脚本不再硬编码具体的业务策略组名称。

如果需要新增 Netflix 等业务分流，只需要在模板的 `outbounds` 中声明：

```json
{
    "tag": "Netflix",
    "type": "selector",
    "outbounds": []
}
```

然后在 `route.rules` 中添加对应的分流规则：

```json
{
    "rule_set": "geosite/netflix",
    "action": "route",
    "outbound": "Netflix"
}
```

并在 `route.rule_set` 中引入相应的规则集。

注意将具体业务规则放在可能覆盖该业务的宽泛规则之前。

脚本会自动识别并填充 Netflix 策略组，不需要修改 `sing-box-col.js`。

### 空策略组处理

如果生成后的策略组成员为空，脚本会添加 `COMPATIBLE` 直连出站作为兜底，避免 sing-box 因空策略组无法启动。

`COMPATIBLE` 只在需要时生成。

订阅没有可用节点时，代理流量可能因此直接连接。对出口 IP 有严格要求的用户需要注意这一行为。

### 两个 `name` 的区别

- `rename.js` 的 `name`：写入节点名称，作为机场前缀；不传时自动使用当前订阅名称。
- `sing-box-col.js` 的 `name`：告诉脚本从 Sub-Store 读取哪一个订阅；必须与订阅名称一致。

## push-info.js

脚本地址：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/push-info.js
```

这是文件脚本，不参与节点改名和 sing-box 配置生成。它会：

- 调用 Sub-Store 的流量接口；
- 读取机场流量、重置时间和到期时间；
- 将结果推送到 Bark。

常用参数：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/push-info.js#bark=你的BarkKey&subs=机场A,机场B&group=SubStore&title=机场流量
```

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `bark` | 无 | Bark Key 或完整推送 URL，必填 |
| `subs` | 全部订阅 | 只推送指定订阅，多个名称用逗号分隔 |
| `group` | `SubStore` | Bark 分组 |
| `title` | 机场流量 | 通知标题 |

## 脚本 FAQ

### 为什么 `rename.js` 和 `sing-box-col.js` 都有 `name`？

它们作用不同：

- `rename.js` 的 `name` 负责节点名称中的机场前缀；
- `sing-box-col.js` 的 `name` 负责从 Sub-Store 查找订阅；
- 单机场时通常把两者写成同一个名字；
- `rename.js` 不传 `name` 时会自动使用当前订阅名称。

### 为什么不能把 `rename.js` 放到组合订阅上？

组合订阅的节点已经由各子订阅处理。再次执行改名可能：

- 覆盖机场前缀；
- 破坏地区结构；
- 导致机场策略组或地区策略组生成错误。

当前脚本通过分别读取子订阅建立节点与机场的归属关系。如果组合订阅自己的节点操作修改了节点名称，导致归属无法识别，脚本会直接报错。

### 为什么先执行 rename，再执行旗帜操作？

`rename.js` 会重新生成节点名称。旗帜操作放在前面时，后续改名可能清掉国旗；放在后面才能稳定保留国旗。

### 为什么没有 MANUAL 策略组？

主代理组和各业务策略组已经直接包含所有真实节点，不再需要独立的 MANUAL 组。

原来的 `manual` 参数也已取消。

### 如何让不同业务使用不同的节点？

各业务策略组可以独立选择代理出口。

例如：

- `YouTube` 使用新加坡地区组；
- `Google` 使用香港住宅节点；
- `AI` 使用美国节点；
- `GitHub` 使用机场 AUTO；
- `Telegram` 跟随 `proxy`。

如果多个业务组引用同一个 AUTO、SMART 或地区组，则共享该组当前的节点选择结果。

如果需要完全独立地固定不同节点，可以直接在各自业务组中选择真实节点。

### 为什么 Gemini 和 Antigravity 不走 AI 策略组？

新版模板中的业务规则匹配顺序为：

```text
YouTube → Google → AI → GitHub → Telegram
```

Google 与 AI 的规则集存在重叠。因此 Google 排在 AI 前面，使同时命中 Google 和 AI 规则集的流量优先使用 Google 策略组。

YouTube 排在 Google 前面，则是为了避免 YouTube 域名被 Google 规则提前匹配。

### 为什么新增业务分流不需要修改脚本？

主代理组和业务策略组由模板定义。

只要在模板中声明成员为空数组的 selector，并添加相应路由规则和规则集，脚本就会自动填充成员。

### 没有生成 SMART 组怎么办？

检查 `sing-box-col.js` URL 是否包含 `smart=on`。该功能默认关闭，避免在不使用 sing-box-smart 时增加节点级策略组。

注意 `autotype=smart` 不会额外生成 `<机场> SMART` 策略组。

### 切换策略组时为什么会打断现有连接？

脚本默认设置：

```json
"interrupt_exist_connections": true
```

这样切换节点后，已有的受此设置影响的入站连接会被打断，重新建立的连接使用新的代理出口。

如果需要保留某个模板 selector 的已有连接，可以在模板中显式设置：

```json
"interrupt_exist_connections": false
```

脚本会保留该设置。

需要注意，该属性不影响 sing-box 内部连接的强制中断行为。

### ECH 节点连接失败怎么办？

优先确认 DNS 是否允许获取 HTTPS/SVCB 记录。只有在当前配置确实无法获得 ECH 信息时，才给 `sing-box-col.js` 添加 `strip-ech=on`。

### 旧版模板能否使用当前脚本？

当前脚本依赖新版模板声明主代理组和业务策略组。

请使用已经同步更新的 1.14 模板：

- `universal-tmpl.json`
- `linux-tmpl.json`
- `momo-tmpl.json`
- `momo-core-tmpl.json`

旧版模板需要自行适配新的策略组定义，或使用与旧模板对应的历史版本脚本。

`momo-old-tmpl.json` 不再维护。

### 生成配置后如何检查？

先在 Sub-Store 生成完整配置，再执行：

```sh
sing-box check -c config.json
```

## 其他脚本

`node_info.js` 是旧的流量信息节点方案，仅保留用于兼容或参考；新配置使用 `push-info.js`。
