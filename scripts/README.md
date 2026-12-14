# Sub-Store 脚本

这里的脚本分为两类：处理订阅节点的脚本，以及生成或推送结果的文件脚本。

## 目录

- [推荐流程](#推荐流程)
- [`rename.js`](#renamejs)
- [`sing-box.js`](#sing-boxjs)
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
  ↓ 文件内容 + sing-box.js
最终 sing-box 配置
```

多机场组合：每个子订阅分别执行 `rename.js` 和旗帜操作，组合订阅本身不再执行改名操作。在文件脚本中使用 `sing-box.js`，并传入 `type=col`。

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

## sing-box.js

脚本地址：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js
```

在 Sub-Store 的“文件”中：

1. 创建本地配置文件；
2. 把新版 1.15 模板内容作为文件内容；
3. 添加这个脚本操作。

脚本会：

- 读取处理后的单订阅或组合订阅；
- 建立节点与机场的归属关系；
- 自动识别节点所属国家和地区；
- 根据 `mark` 参数识别节点中的特殊标记；
- 生成机场 AUTO、SMART、基础地区组和特殊地区组；
- 按机场和地区组织策略组，同一地区的基础组与特殊组连续排列；
- 自动填充模板中成员为空数组的 selector；
- 将动态生成的策略组和真实节点写入模板；
- 处理空策略组，输出完整的 sing-box 配置。

当前脚本与新版 1.15 模板配套使用。旧版模板未声明完整的主代理组和业务策略组，不兼容当前脚本。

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
| `mark=RES+IPLC` | 无 | 指定需要独立生成地区策略组的特殊标记，多个标记使用 `+` 连接 |

`autointerval` 不传时不会向生成的策略组写入 `interval`，由 sing-box 使用自己的默认值。

`auto` 只接受 `region` 或 `node`，其他值按默认的 `region` 处理。

`autotype` 默认使用 `urltest`，只有显式传入 `smart` 时才使用 `smart` 类型。使用 `smart` 类型需要实际运行的 sing-box 内核支持。

`smart` 和 `strip-ech` 都必须显式传入 `on` 才会生效。

`mark` 不传时只生成基础地区组。脚本不内置任何特殊标记，由用户自行指定需要识别和分组的标记。

原来的 `manual` 参数已取消，真实节点直接平铺到主代理组和各业务策略组中。

### 示例

单机场：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi
```

组合订阅：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=all&type=col
```

需要 AUTO 直接测速机场全部节点时：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&auto=node
```

设置自动选择组的测速间隔：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&autointerval=30s
```

使用内核的 smart 出站类型：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&autotype=smart
```

接入 sing-box-smart：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&smart=on
```

删除节点中的 ECH 配置：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&strip-ech=on
```

生成特殊标记地区组：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=naixi&mark=RES+IPLC
```

多个参数可以通过 `&` 连接，例如：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=all&type=col&autotype=smart&smart=on&mark=RES+IPLC
```

### 机场归属与地区识别

机场归属根据 Sub-Store 中的订阅关系确定，不依赖节点名称中的机场前缀。

- 单订阅：所有节点归属于当前订阅；
- 组合订阅：分别读取各子订阅，建立节点名称与所属机场之间的映射关系。

不同机场的节点名称必须能够唯一标识节点。如果不同子订阅中存在完全相同的节点名称，脚本会报错，避免节点归属错误。

地区识别使用与 `rename.js` 一致的国家和地区对照表，支持中文名称、英文全称、英文缩写和国旗，内部使用统一的地区代码标识国家和地区。

识别过程中：

- 不依赖固定的机场名称位置；
- 不强制要求节点名称包含国旗；
-
