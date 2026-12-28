# sing-box 1.15 模板

这些模板需要配合 [`scripts/sing-box.js`](../../scripts/sing-box.js) 使用。

模板负责基础配置、主代理组、业务策略组、DNS、路由规则及规则集的定义；脚本负责获取订阅节点、识别机场和地区归属、生成机场和地区策略组，并自动填充模板中的策略组成员。

## 目录

- [模板选择](#模板选择)
- [脚本参数](#脚本参数)
- [策略组](#策略组)
- [自定义业务分流](#自定义业务分流)
- [DNS 和路由](#dns-和路由)
- [Momo 普通模式](#momo-普通模式)
- [Linux TUN 与 Momo 仅核心模式](#linux-tun-与-momo-仅核心模式)
- [eBPF](#ebpf)
- [运行前检查](#运行前检查)

## 模板选择

### 客户端模板

- [`universal-tmpl.json`](universal-tmpl.json) 适用于 iPhone、macOS 等客户端，使用 TUN 和系统 HTTP 代理，提供本机 `mixed-in:7890`。

### 路由器及 Linux 模板

- [`linux-tun-tmpl.json`](linux-tun-tmpl.json) 适用于 Linux 独立部署和 Momo 仅核心模式，由 sing-box 管理 TUN、自动重定向和 `bypass`。
- [`linux-ebpf-tmpl.json`](linux-ebpf-tmpl.json) 适用于支持双 `socket_assign` 的 Linux 路由器，通过 MiChongs eBPF 接管本机和 LAN 流量，默认 LAN 接口为 `br-lan`。

### 兼容模板

- [`momo-tmpl.json`](momo-tmpl.json) 适用于 Momo 普通代理模式，由 Momo 管理透明代理接管。

### 学习及参考

- [`annotated.jsonc`](annotated.jsonc) 是 Universal 模板的中文注释版，仅供阅读。
- [DNS、TUN 和 mixed-in 分流流程](docs/dns-routing-flow.md)
- [出站域名解析流程](docs/outbound-domain-resolver-flow.md)

当前维护的四个运行模板采用统一的 DNS、业务分流规则、规则集和策略组定义，仅保留不同运行环境所需的网络接管及相关配置差异。

## 脚本参数

在 `sing-box.js` 中按需设置：

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `name=xxx` | 无 | Sub-Store 中的订阅名称 |
| `type=col` | 单订阅 | 处理组合订阅 |
| `autointerval=30s` | 内核默认值 | 设置机场 AUTO 和地区组的测速间隔 |
| `auto=region\|node` | `node` | 机场 AUTO 按地区组或真实节点进行自动选择 |
| `autotype=urltest\|smart` | `urltest` | 设置机场 AUTO 和地区组的自动选择类型 |
| `smart=on` | 关闭 | 生成供 sing-box-smart 使用的机场 SMART 选择组 |
| `strip-ech=on` | 关闭 | 删除节点的 `tls.ech`，默认保留 |
| `mark=RES+IPLC` | 无 | 指定需要独立生成地区策略组的特殊标记，多个标记使用 `+` 连接 |

`autotype=smart` 需要实际运行的 sing-box 内核支持 `smart` 出站类型。

`smart=on` 则用于生成供外部 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 控制的 selector 策略组。

两个参数相互独立，可以分别使用，也可以同时使用。

`mark` 用于识别节点名称中已经存在的特殊标记，并生成对应的特殊地区组。脚本不内置任何特殊标记，不传 `mark` 时只生成基础地区组。

原来的 `manual` 参数已取消，真实节点直接平铺到主代理组和各业务策略组中。

详细参数及使用示例见：[scripts/README.md](../../scripts/README.md)。

## 策略组

### 模板定义的策略组

| 策略组 | 类型 | 默认选择 | 作用 |
| --- | --- | --- | --- |
| `proxy` | selector | 第一个成员 | 主代理选择组 |
| `YouTube` | selector | proxy | YouTube 独立分流 |
| `Google` | selector | proxy | Google 独立分流 |
| `Apple` | selector | proxy | Apple 业务分流，国内服务优先直连 |
| `AI` | selector | proxy | AI 服务独立分流 |
| `GitHub` | selector | proxy | GitHub 独立分流 |
| `Telegram` | selector | proxy | Telegram 域名及 IP 独立分流 |

默认选择适用于没有已保存选择记录，且未显式指定 `default` 的情况。

### 脚本生成的策略组

| 策略组 | 类型 | 成员 |
| --- | --- | --- |
| `<机场> AUTO` | urltest / smart | 该机场的地区组或真实节点 |
| `<机场> SMART` | selector | 该机场的所有真实节点，仅在 `smart=on` 时生成 |
| 基础地区组 | urltest / smart | 对应机场和地区的全部真实节点，包括特殊标记节点 |
| 特殊地区组 | urltest / smart | 对应机场和地区中具有指定标记的真实节点，仅在配置 `mark` 且存在对应节点时生成 |

各业务策略组共享已有的机场和地区策略组，不会为每个业务重复生成自动选择组。

不再生成独立的 MANUAL 策略组。

### 地区识别与特殊标记

脚本根据 Sub-Store 中的订阅关系确定节点所属机场，使用与 `rename.js` 一致的国家和地区对照表识别节点所属地区。

地区识别支持中文名称、英文全称、英文缩写和国旗，不依赖固定的节点名称格式、机场名称位置或节点编号。

脚本根据明确的机场和地区归属建立策略组成员列表，不再通过删除节点编号提取地区名称，也不再使用地区名称的模糊包含匹配确定成员。

无法可靠识别地区的节点仍然保留为真实节点，但不强行归入地区策略组。

通过 `mark` 参数可以额外生成特殊地区组，例如：

```text
mark=RES+IPLC
```

生成的地区策略组示例：

```text
naixi 🇺🇸 United States
naixi 🇺🇸 United States RES
naixi 🇺🇸 United States IPLC
naixi 🇯🇵 Japan
naixi 🇯🇵 Japan RES
naixi 🇸🇬 Singapore
```

分组规则：

- 基础地区组包含对应机场和地区的全部节点，包括特殊标记节点；
- 特殊地区组仅包含对应机场、地区和特殊标记的节点；
- 同一个真实节点可以同时被基础地区组和特殊地区组引用；
- 即使某个地区只有特殊标记节点，也会生成基础地区组；
- 不生成没有对应节点的特殊地区组；
- 不生成跨地区的机场级特殊标记聚合组。

地区策略组名称统一使用订阅名称、国旗和地区英文全称，特殊地区组在此基础上附加对应标记。

同一地区的基础地区组排在前面，特殊地区组紧随其后，并按照 `mark` 参数中的标记顺序排列。

特殊标记仅用于节点名称识别和策略组生成，不代表脚本已经验证节点的实际网络属性。

详细识别机制及特殊标记使用说明见：[scripts/README.md](../../scripts/README.md)。

### 策略组成员

| 成员 | proxy | 业务策略组 |
| --- | --- | --- |
| `proxy` | — | ✓ |
| `direct` | — | ✓ |
| 各机场 AUTO | ✓ | ✓ |
| 各机场 SMART（可选） | ✓ | ✓ |
| 各基础地区组 | ✓ | ✓ |
| 各特殊地区组（可选） | ✓ | ✓ |
| 所有真实节点 | ✓ | ✓ |

各业务策略组默认跟随 `proxy`，也可以独立选择机场、地区、真实节点或直连。

AI 策略组不再限制节点所属地区。

地区策略组按机场和地区组织，同一地区的基础地区组与特殊地区组连续排列。

真实节点保留订阅返回的排列顺序，不额外进行机场排序。

### 模板与脚本的配合

模板中的策略组采用以下形式：

```json
{
    "tag": "Google",
    "type": "selector",
    "outbounds": []
}
```

`outbounds: []` 表示该 selector 的成员由 `sing-box.js` 自动填充。

脚本负责：

- 生成机场 AUTO、SMART 和地区策略组；
- 根据 `mark` 参数生成特殊地区策略组；
- 收集所有动态策略组及真实节点的 tag；
- 填充模板中成员为空数组的 selector；
- 默认设置 `interrupt_exist_connections: true`；
- 使用 `COMPATIBLE` 直连出站处理空策略组。

模板中已经声明非空成员列表的 selector 不会被重新填充成员。

如果模板显式设置了 `interrupt_exist_connections: false`，脚本会保留该值。

注意：`COMPATIBLE` 是直连兜底出站。订阅为空时，部分原本应该代理的流量可能直接连接。

## 自定义业务分流

主代理组及业务策略组由模板声明，脚本不再硬编码具体业务组名称。

例如，需要增加 Netflix 独立分流，只需修改模板的三个位置。

### 1. outbounds

声明新的业务策略组：

```json
{
    "tag": "Netflix",
    "type": "selector",
    "outbounds": []
}
```

### 2. route.rules

添加对应的路由规则：

```json
{
    "rule_set": "geosite/netflix",
    "action": "route",
    "outbound": "Netflix"
}
```

具体业务规则应放在可能覆盖该业务的宽泛规则之前。

### 3. route.rule_set

在现有规则集的 `tag` 数组中加入：

```json
"geosite/netflix"
```

前提是当前规则集来源提供对应的规则集。

完成以上配置后，`sing-box.js` 会自动填充 Netflix 策略组的成员，不需要修改脚本。

## DNS 和路由

模板的共同特点：

- 使用真实 IP，不使用 FakeIP；
- 使用 MetaCubeX/meta-rules-dat 提供的 SRS 规则集；
- 国内域名和国内 IP 在规则模式下直连；
- 私有网络直连；
- 国内 DNS 使用阿里和腾讯 DNS 竞速；
- 广告通过 DNS 规则拦截；
- 业务流量支持独立选择代理出口；
- 其他国外流量及未匹配流量默认使用 `proxy`。

### 业务规则匹配顺序

业务域名规则按照以下顺序匹配：

```text
YouTube
  ↓
Google
  ↓
Apple 国内服务 → direct
  ↓
Apple
  ↓
AI
  ↓
GitHub
  ↓
Telegram
```

规则集之间可能存在重叠，因此需要注意匹配顺序。

`geosite/google` 包含部分 YouTube 域名，所以 YouTube 排在 Google 前面。

规则模式下，`geosite/apple@cn` 与 `geosite/cn` 共用阿里和腾讯 DNS 竞速。路由先将 `geosite/apple@cn` 直连，再把其余命中 `geosite/apple` 的流量交给 `Apple` 策略组。

Google 排在 AI 前面，使同时命中 Google 和 AI 规则集的 Gemini、Antigravity 等服务优先使用 Google 策略组。

Telegram 的域名和 IP 规则分别匹配，共用 Telegram 策略组。

国内域名和国内 IP 规则分别匹配，均使用 `direct`，不额外创建 CN 策略组。

### 规则集来源

使用 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) 的 `sing` 分支：

```text
https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@sing/geo/{tag}.srs
```

当前维护的模板统一使用以下 11 个规则集：

| 规则集 | 用途 |
| --- | --- |
| `geosite/category-ads-all` | DNS 广告拦截 |
| `geosite/category-ai-!cn` | AI 服务分流 |
| `geosite/apple` | Apple 分流 |
| `geosite/apple@cn` | Apple 国内服务 |
| `geosite/cn` | 国内域名 |
| `geosite/geolocation-!cn` | 非中国地区域名 |
| `geosite/github` | GitHub 分流 |
| `geosite/google` | Google 分流 |
| `geosite/private` | 私有域名 |
| `geosite/telegram` | Telegram 域名 |
| `geosite/youtube` | YouTube 分流 |
| `geoip/cn` | 国内 IP |
| `geoip/telegram` | Telegram IP |

### 相关说明

DNS 规则和路由规则相互独立。

业务策略组的选择决定连接使用哪个出口，不会自动修改 DNS 的上游服务器及其 detour。

具体 DNS、路由、TUN、ECH 和性能说明见根目录 [README](../../README.md) 的 FAQ。

完整流程见：[dns-routing-flow.md](docs/dns-routing-flow.md)。

Mixed 入站、HTTP Client、detour 与域名解析的详细流程见：[outbound-domain-resolver-flow.md](docs/outbound-domain-resolver-flow.md)。

## Momo 普通模式

使用 `momo-tmpl.json` 时：

- 不开启 Momo 的“仅核心”；
- 由 Momo 负责透明代理接管；
- 保留 Momo 使用的 DNS、Redirect、TProxy 和 TUN 入站；
- DNS 劫持通过 `dns-in` 入站完成；
- TUN 不启用 `auto_route` 和 `auto_redirect`。

普通模式使用 TUN 接管 TCP 或 UDP 时，Momo 需要从运行配置中读取 `interface_name`。模板使用 `momo`，可改为其他未占用的接口名。

除 Momo 专用入站、DNS 劫持规则及没有 Mixed 入站的 resolve 规则外，其余分流逻辑与 Universal 模板保持一致。

## Linux TUN 与 Momo 仅核心模式

`linux-tun-tmpl.json` 可独立运行于 Linux。通过 Momo 启动时，请开启“仅核心”，由 sing-box 负责网络接管。

- TUN 地址：`172.16.255.1/30`；
- TUN 接口名由 sing-box 自动选择，启用多队列（`multi_queue: true`）。
- `auto_route: true`；
- `auto_redirect: true`；
- Mixed 入站：`0.0.0.0:7890`；
- 不设置 `platform.http_proxy`，不会通过该配置自动修改宿主机系统代理。

使用 `bypass` 优化符合条件的私有 IP 和国内 IP 流量，减少 sing-box 用户态转发开销。

OpenWrt / ImmortalWrt 环境下，NFQUEUE 预匹配需要与当前内核版本匹配的模块：

```text
kmod-nfnetlink-queue
kmod-nft-queue
```

如果日志出现 `pre-match disabled`，说明预匹配功能未启用。

从原 Linux 独立模板迁移时，请注意管理接口（9695～9697）监听 `0.0.0.0`。如只在本机管理，请将管理接口绑定到 `127.0.0.1`。


## eBPF

`linux-ebpf-tmpl.json` 基于 `linux-tun-tmpl.json`，用 eBPF 替换 TUN、自动重定向和对应的路由 `bypass`。**eBPF 入站及双 `socket_assign` 仍为实验性功能。** 避免同时运行其他透明代理接管。

### 选择 sing-box 核心

从 [MiChongs/sing-box Releases](https://github.com/MiChongs/sing-box/releases) 下载文件名带 `-ebpf` 的 Linux 构建。先用 `uname -m` 确认系统架构，再按系统选择安装包。下表使用 [R2S 实测版本的发布文件](https://github.com/MiChongs/sing-box/releases/tag/v1.15.0-beta.4-xiaobaf14g.3) 举例。

| 设备与系统 | 架构 | 安装包文件名后缀 |
| --- | --- | --- |
| R2S、R4S 等 OpenWrt / ImmortalWrt（musl） | `aarch64` | `linux-arm64-musl-ebpf.tar.gz` |
| N100、N5105 等 OpenWrt / ImmortalWrt（musl） | `x86_64` | `linux-amd64-ebpf.tar.gz` |
| ARM64 Debian / Ubuntu | `aarch64` | `linux-arm64-ebpf.tar.gz` |
| x86_64 Debian / Ubuntu | `x86_64` | `linux-amd64-ebpf.tar.gz` |

该版本的通用 amd64 构建默认关闭 CGO。使用 musl 的 x86_64 OpenWrt 请选通用版，避开依赖 glibc 的 `amd64-v3-glibc` 构建。详见 [发布工作流](https://github.com/MiChongs/sing-box/blob/v1.15.0-beta.4-xiaobaf14g.3/.github/workflows/xiaobaf14g-release.yml#L202-L226)。

运行 `sing-box version`，确认 `Tags` 包含 `with_ebpf`。如果设备安装了多个核心，以下检查都要使用服务实际调用的可执行文件路径。

### 检查 Linux 内核和接口

双 `socket_assign` 需要 Linux 内核支持 eBPF、TC、网络命名空间和 veth。OpenWrt 缺少 veth 时可检查与当前内核匹配的 `kmod-veth`。仅凭内核版本号无法确认这些能力。

以 root 或具备相应权限的账户运行预检。将 `eth0.10` 换成默认出口接口，将 `br-lan` 换成实际 LAN 接口，并同步调整模板的 `shared.interface`。

```sh
sing-box tools ebpf status \
    --mode all \
    --local-data-plane socket_assign \
    --shared-data-plane socket_assign \
    --local-interface eth0.10 \
    --interface br-lan
```

预检不会挂载 eBPF 程序。请核对必需项是否全部通过，并查看警告。启动后还需确认两侧实际挂载成功。详见 [MiChongs eBPF 文档](https://michongs.github.io/sing-box/zh-Hans/docs/configuration/inbound/ebpf/)。

### R2S 实测环境

以下记录仅代表已验证的组合，不能据此推断最低版本要求。

| 项目 | 实测值 |
| --- | --- |
| 设备和系统 | NanoPi R2S，ARM64，ImmortalWrt |
| Linux 内核 | `6.12.103` |
| sing-box 核心 | MiChongs `1.15.0-beta.4-xiaobaf14g.3`，含 `with_ebpf` |
| 本机和 LAN | `local` 在 `eth0.10`、`shared` 在 `br-lan` 均使用 `socket_assign` |
| 验证结果 | 两侧均通过 TCX 挂载，内核深度检查通过，已观察到实际连接 |

### 接管与绕过规则

- `local` 接管路由器本机，`shared.interface` 默认接管 `br-lan`，请按实际 LAN 接口调整。两侧均接管 TCP、UDP 和普通 53 端口 DNS，IPv6 接管沿用核心默认开启，DNS 查询策略仍为 `ipv4_only`。
- `local` 和 `shared` 的 `bypass_rule_set` 均只包含 `geoip/cn`。私网绕过由 `bypass_private_address` 单独控制。
- `geosite/cn` 和 `geosite/apple@cn` 保留在 DNS 和路由规则中。未按 IP 绕过的连接按原有路由顺序分流，避免国内域名规则抢在 AI、Google 等策略组之前生效。
- 已按 IP 绕过的流量仍会跳过 Global、业务策略组和端口拒绝规则。

## 运行前检查

模板中的空 selector 只是占位定义，必须经过 `sing-box.js` 填充后才能运行。

生成最终配置后，建议先执行：

```sh
sing-box check -c config.json
```

旧版本模板保留在 [`1.11`](../sing-box-1.11/)、[`1.12`](../sing-box-1.12/)、[`1.13`](../sing-box-1.13/)、[`1.14`](../sing-box-1.14/) 目录中。1.14 的 [`momo-old-tmpl.json`](../sing-box-1.14/momo-old-tmpl.json) 已停止维护。

旧模板如需继续使用，应搭配对应的历史版本脚本，或自行适配新版策略组定义。
