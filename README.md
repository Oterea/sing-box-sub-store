# sing-box-sub-store

**Sing-box Config Templates & Sub-Store Scripts**

sing-box 配置模板与 [Sub-Store](https://github.com/sub-store-org/Sub-Store) 订阅转换脚本。支持多机场订阅聚合、节点重命名、自动生成策略组、Smart 智能选路和 DNS 分流。提供适用于 OpenWrt、Momo、Linux、iOS 和 macOS 的配置模板，支持 TUN 透明代理和 Linux 路由器上的 eBPF 接管。

Sing-box configuration templates and Sub-Store scripts for OpenWrt, Momo, Linux, iOS and macOS. Combine subscriptions from multiple providers, rename nodes, generate proxy groups automatically, and configure Smart routing and DNS rules. Templates support transparent proxying with TUN and, on Linux routers, eBPF.

![策略组面板预览 Zashboard](https://github.com/user-attachments/assets/2978b342-4677-4089-8e2a-217bc8d8c6d1)

## 目录

- [解决的问题](#解决的问题)
- [免责声明与使用限制](#免责声明与使用限制)
- [工作流程](#工作流程)
- [核心与功能兼容性](#核心与功能兼容性)
- [快速使用](#快速使用)
- [生成的策略组](#生成的策略组)
- [模板选择](#模板选择)
- [脚本](#脚本)
- [TUN 地址规划](#tun-地址规划)
- [FAQ](#faq)
- [相关文档](#相关文档)

## 解决的问题

- 统一不同机场的节点名称和地区名称；
- 自动生成 sing-box 节点和策略组；
- 支持单机场和多机场组合订阅；
- 支持 YouTube、Google、Apple、AI、GitHub、Telegram 独立业务分流；
- 支持按机场、地区自动选择节点，也可直接手动选择具体节点；
- 支持通过自定义特殊标记生成地区级策略组；
- 提供 universal、Linux、Momo 等运行环境模板；
- 可选接入 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 面板进行节点检测和选择。

## 免责声明与使用限制

本仓库及其全部内容仅用于技术研究、学习交流和视频演示。

未经仓库维护者书面许可，禁止以任何形式复制、转载、镜像、改编、发布或分享本仓库内容至中国大陆境内的任何平台，包括但不限于：

- 网站、论坛和博客；
- 社交媒体和视频平台；
- 网盘、群组和其他公开或半公开渠道。

任何个人或组织使用、传播或改编本仓库内容时，必须遵守适用的法律法规及相关服务条款。因未经许可的复制、传播、改编、商业使用或其他行为产生的法律责任、平台处罚或损失，由实施相关行为的个人或组织依法独立承担。

本仓库不提供任何服务承诺，也不保证相关配置适用于所有网络环境。使用者应自行评估风险并对自己的使用行为负责。仓库维护者保留追究未经授权传播、改编和商业使用行为责任的权利。

## 工作流程

```text
机场订阅
  ↓
rename.js：统一节点名称
  ↓
Sub-Store：生成处理后的订阅
  ↓
sing-box.js：生成策略组并填充模板
  ↓
最终 sing-box 配置
```

`rename.js` 负责节点名称，`sing-box.js` 负责读取订阅、生成机场和地区策略组，并填充模板中的主代理组和业务策略组。两个脚本不直接调用，通过订阅名称关联。地区识别不再依赖固定的节点名称格式或末尾编号。

模板负责定义业务策略组、路由规则和规则集，脚本负责动态生成策略组成员。

## 核心与功能兼容性

选择模板前，请确认设备实际运行的 sing-box 核心支持所需功能。

| 模板或功能 | 运行要求 |
| --- | --- |
| 常规 TUN 模板 | 支持对应模板配置的 sing-box 1.15 核心，系统允许创建 TUN 接口 |
| URLTest 自动选路 | 核心支持 `urltest` 出站 |
| Smart 智能选路（`autotype=smart`） | 核心支持 `smart` 出站，可使用 [MiChongs/sing-box](https://github.com/MiChongs/sing-box) |
| `ebpf-tmpl.json` | 从 [MiChongs Releases](https://github.com/MiChongs/sing-box/releases) 选择带 `-ebpf` 的 Linux 构建，运行 `sing-box version` 确认 Tags 包含 `with_ebpf` |
| 双 `socket_assign`（eBPF 模板默认启用） | Linux 内核支持两侧的 eBPF、TC、网络命名空间和 veth，进程具备相应权限 |

eBPF 入站仍为实验性功能。启用前请查看 [选包、能力预检和 R2S 实测环境](templates/sing-box-1.15/README.md#ebpf)及 [MiChongs eBPF 文档](https://michongs.github.io/sing-box/zh-Hans/docs/configuration/inbound/ebpf/)。

## 快速使用

### 1. 在 Sub-Store 中添加订阅

在订阅的节点操作中按顺序添加：

1. 添加下面的脚本操作：

   ```text
   https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/rename.js
   ```

2. 添加 Sub-Store 自带的旗帜操作，或在脚本 URL 后添加 `#flag`。

不传 `name` 时，脚本会自动使用当前 Sub-Store 订阅名称作为机场前缀。需要自定义机场前缀时，在脚本 URL 后添加参数，例如：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/rename.js#name=naixi
```

不要把 `rename.js` 同时挂到组合订阅上。组合订阅只负责组合已经处理过的子订阅。

### 2. 创建配置文件

在 Sub-Store 的“文件”中选择“本地”内容，然后复制下面任意一个模板地址：

| 使用场景                   | 模板地址                                                     |
| -------------------------- | ------------------------------------------------------------ |
| iPhone、macOS 等官方客户端 | `https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/templates/sing-box-1.15/universal-tmpl.json` |
| Linux 独立运行             | `https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/templates/sing-box-1.15/linux-tmpl.json` |
| Momo 仅核心模式            | `https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/templates/sing-box-1.15/momo-core-tmpl.json` |
| Linux eBPF 双 socket_assign | `https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/templates/sing-box-1.15/ebpf-tmpl.json` |
| Momo 普通模式              | `https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/templates/sing-box-1.15/momo-tmpl.json` |

然后给这个文件添加脚本操作：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的订阅名称
```

组合订阅使用：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的组合订阅名称&type=col
```

脚本参数：

| 参数                      | 是否必需       | 作用                                                         |
| ------------------------- | -------------- | ------------------------------------------------------------ |
| `name=xxx`                | 是             | Sub-Store 中的订阅名称                                       |
| `type=col`                | 组合订阅时需要 | 按组合订阅生成多机场策略组                                   |
| `autointerval=30s`        | 可选           | 设置 AUTO 和地区组的测速间隔，不传则使用内核默认值           |
| `auto=region\|node`       | 默认 `node`    | `<机场> AUTO` 使用地区组或真实节点作为成员                   |
| `autotype=urltest\|smart` | 默认 `urltest` | 设置 AUTO 和地区组的自动选择类型，使用 `smart` 需要内核支持  |
| `smart=on`                | 可选           | 生成 `<机场> SMART` 节点选择组，默认不生成                   |
| `strip-ech=on`            | 可选           | 删除节点中的 `tls.ech`，默认保留                             |
| `mark=RES+IPLC`           | 可选           | 指定需要生成独立地区策略组的特殊标记，使用 `+` 分隔，默认不生成特殊标记组 |

使用支持 `smart` 出站类型的 sing-box 内核时，可以通过以下参数将 AUTO 和地区组的类型由 `urltest` 改为 `smart`：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的订阅名称&autotype=smart
```

使用 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 时，将脚本参数改为：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的订阅名称&smart=on
```

`autotype=smart` 和 `smart=on` 是两个独立的参数，前者使用内核的 smart 出站类型，后者生成供外部程序控制的 selector 策略组。

如果节点带 ECH，且当前 DNS 规则不允许获取 HTTPS/SVCB 记录，可使用：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的订阅名称&strip-ech=on
```

如果需要将重命名后节点名称中的 `RES`、`IPLC` 等特殊标记单独成组，可使用：

```text
https://raw.githubusercontent.com/Oterea/sing-box-sub-store/main/scripts/sing-box.js#name=你的订阅名称&mark=RES+IPLC
```

## 生成的策略组

### 主代理组和业务策略组

模板默认声明以下策略组：

| 策略组     | 作用                                                         | 默认选择   |
| ---------- | ------------------------------------------------------------ | ---------- |
| `proxy`    | 主代理选择组                                                 | 第一个成员 |
| `YouTube`  | YouTube 业务分流                                             | `proxy`    |
| `Google`   | Google 业务分流，包括命中 Google 规则集的 Gemini、Antigravity 等服务 | `proxy`    |
| `Apple`    | Apple 业务分流，国内服务优先直连 | `proxy`    |
| `AI`       | 未被前置业务规则匹配的 AI 服务                               | `proxy`    |
| `GitHub`   | GitHub 业务分流                                              | `proxy`    |
| `Telegram` | Telegram 域名及 IP 分流                                      | `proxy`    |

以上默认选择适用于没有已保存选择记录的情况。

`proxy` 包含所有机场 AUTO、SMART、地区策略组及真实节点。

各业务策略组包含 `proxy`、`direct`、所有机场 AUTO、SMART、地区策略组及真实节点，可以独立选择代理出口，也可以跟随主代理组。

AI 策略组不限制节点所属地区，用户可以自行选择任意节点。

### 机场和地区策略组

脚本根据订阅内容动态生成：

- `<机场> AUTO`：机场内自动选择组，默认直接使用该机场的所有真实节点，传入 `auto=region` 后使用地区组和无法识别地区的真实节点；
- `<机场> SMART`：仅在传入 `smart=on` 时生成，包含该机场的所有真实节点，供 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 使用；
- 地区组：按机场和地区生成的自动选择组，包含对应地区的全部真实节点，包括特殊标记节点；
- 特殊地区组：仅在传入 `mark` 且存在对应节点时生成，包含同一机场、同一地区、具有对应标记的真实节点。

机场归属由 Sub-Store 的订阅关系确定，地区通过国旗、中文名称、英文全称及地区缩写识别。地区和特殊标记分别识别，存在无法消除的歧义时保留真实节点，不强行生成地区组。

地区组名称统一采用“订阅名称 + 国旗 + 英文全称”，特殊地区组在其后追加标记。同一机场内，地区按首次出现顺序排列，基础地区组在前，特殊地区组按 `mark` 参数顺序紧随其后。不生成机场级特殊标记聚合组。真实节点名称、编号和原始顺序保持不变。

AUTO 和地区组默认使用 `urltest` 类型，也可以通过 `autotype=smart` 改为 `smart` 类型。

不再单独生成 MANUAL 策略组，真实节点直接平铺到主代理组和各业务策略组中。

各业务组共享已有的机场和地区策略组，不会为每个业务重复创建自动选择组。

### 策略组成员

| 成员                 | proxy | 业务策略组 |
| -------------------- | ----- | ---------- |
| `proxy`              | —     | ✓          |
| `direct`             | —     | ✓          |
| 各机场 AUTO          | ✓     | ✓          |
| 各机场 SMART（可选） | ✓     | ✓          |
| 各地区组             | ✓     | ✓          |
| 所有真实节点         | ✓     | ✓          |

以两个机场为例（传入 `mark=RES`，且 B 机场存在美国 RES 节点）：

```text
proxy
├── A AUTO
├── B AUTO
├── A SMART（可选）
├── B SMART（可选）
├── A 🇭🇰 Hong Kong
├── A 🇸🇬 Singapore
├── B 🇯🇵 Japan
├── B 🇺🇸 United States
├── B 🇺🇸 United States RES
└── 所有真实节点

YouTube / Google / Apple / AI / GitHub / Telegram
├── proxy
├── direct
├── A AUTO
├── B AUTO
├── A SMART（可选）
├── B SMART（可选）
├── 各地区组
└── 所有真实节点
```

没有成员的策略组会自动加入 `COMPATIBLE` 直连出站，避免 sing-box 因空策略组无法启动。订阅为空时应注意这一行为可能使流量直接连接。

### 业务分流规则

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

规则集之间可能存在重叠，因此匹配顺序非常重要。

YouTube 排在 Google 前面，避免 YouTube 域名被 Google 规则提前匹配。

规则模式下，`geosite/apple@cn` 与 `geosite/cn` 共用阿里和腾讯 DNS 竞速。路由先将 `geosite/apple@cn` 直连，再把其余命中 `geosite/apple` 的流量交给 `Apple` 策略组。

Google 排在 AI 前面，使同时命中 Google 和 AI 规则集的 Gemini、Antigravity 等服务优先使用 Google 策略组。

国内域名、国内 IP 和私有网络在规则模式下按照模板中的相应规则直连，其他未匹配流量默认使用 `proxy`。

### 自定义业务策略组

主代理组和业务策略组由 JSON 模板定义，`sing-box.js` 不再硬编码具体的业务组名称。

模板中成员为空数组的 selector 会由脚本自动填充。例如：

```json
{
    "tag": "Netflix",
    "type": "selector",
    "outbounds": []
}
```

新增业务分流时，只需要修改模板中的：

- `outbounds`：声明业务策略组；
- `route.rules`：添加业务分流规则；
- `route.rule_set`：引入需要使用的规则集。

不需要修改 `sing-box.js`。

模板中已包含成员的 selector 不会被重新填充成员。

`interrupt_exist_connections` 默认由脚本设置为 `true`，如果模板显式指定该属性，则保留模板中的设置。

## 模板选择

### 客户端模板

- [`universal-tmpl.json`](templates/sing-box-1.15/universal-tmpl.json) 适用于 iPhone、macOS 等客户端，使用 TUN 和系统 HTTP 代理，提供本机 `mixed-in:7890`。

### 路由器及 Linux 模板

- [`linux-tmpl.json`](templates/sing-box-1.15/linux-tmpl.json) 适用于 Linux 独立运行 sing-box，使用 TUN、`auto_route`、`auto_redirect` 和 `bypass`。
- [`momo-core-tmpl.json`](templates/sing-box-1.15/momo-core-tmpl.json) 适用于 Momo 仅核心模式，由 sing-box 管理 TUN 和自动重定向。
- [`ebpf-tmpl.json`](templates/sing-box-1.15/ebpf-tmpl.json) 适用于支持双 `socket_assign` 的 Linux 路由器，通过 MiChongs eBPF 接管本机和 LAN 流量，默认 LAN 接口为 `br-lan`。

### 兼容模板

- [`momo-tmpl.json`](templates/sing-box-1.15/momo-tmpl.json) 适用于 Momo 普通代理模式，由 Momo 管理透明代理接管。

### 学习及参考

- [`annotated.jsonc`](templates/sing-box-1.15/annotated.jsonc) 是 Universal 模板的中文注释版，仅供阅读。
- [DNS、TUN 和 mixed-in 分流流程](templates/sing-box-1.15/docs/dns-routing-flow.md)
- [出站域名解析流程](templates/sing-box-1.15/docs/outbound-domain-resolver-flow.md)

旧版本模板保留在 [`1.11`](templates/sing-box-1.11/)、[`1.12`](templates/sing-box-1.12/)、[`1.13`](templates/sing-box-1.13/)、[`1.14`](templates/sing-box-1.14/) 目录中。1.14 的 [`momo-old-tmpl.json`](templates/sing-box-1.14/momo-old-tmpl.json) 已停止维护。

当前版本的 `sing-box.js` 与新版 1.15 模板配套使用。旧模板未同步新的策略组定义，不应直接搭配新版脚本使用。

模板中的空 selector 只是占位定义，需要经过 `sing-box.js` 填充后才能作为完整配置使用。

1.15 模板的详细说明见：[templates/sing-box-1.15/README.md](templates/sing-box-1.15/README.md)。

## 脚本

| 文件                                 | 作用                                   |
| ------------------------------------ | -------------------------------------- |
| [rename.js](scripts/rename.js)       | 统一节点名称和地区名称                 |
| [sing-box.js](scripts/sing-box.js)   | 生成节点、策略组和最终配置             |
| [push-info.js](scripts/push-info.js) | 查询机场流量并推送到 Bark              |
| [node_info.js](scripts/node_info.js) | 旧的流量信息节点方案，不建议新配置使用 |

详细说明见：[scripts/README.md](scripts/README.md)。


## TUN 地址规划

本项目统一规划 TUN 虚拟网卡使用的 IPv4 地址，所有维护中的模板原则上遵循同一套地址分配规则。

TUN 地址仅用于 sing-box 创建的虚拟网络接口，不是 LAN 网关、WAN 地址或代理出口地址。

### 地址选择原则

1. 优先使用 RFC1918 标准私有 IPv4 地址。
2. 尽量避开 Docker 默认地址池、常见家庭局域网、VPN 和虚拟机网络。
3. 使用 `/30` 子网，减少地址占用。
4. 不将某个地址段未出现在 Docker 默认地址池中视为绝对不会冲突。
5. 更换地址前，应检查宿主机现有路由、网络接口和容器网络。

### 推荐地址

项目默认使用：

`172.16.255.1/30`

如果遇到实际网络冲突，可以按以下顺序选择备用地址：

| 优先级 | TUN 地址          | 所属网段        | 说明                                                         |
| ------ | ----------------- | --------------- | ------------------------------------------------------------ |
| 默认   | `172.16.255.1/30` | `172.16.0.0/16` | 不在 Docker 官方默认地址池中                                 |
| 备用 1 | `172.16.250.1/30` | `172.16.0.0/16` | 不在 Docker 官方默认地址池中                                 |
| 备用 2 | `172.31.255.1/30` | `172.31.0.0/16` | 位于 Docker 默认地址池末端，通常小规模部署不容易用到，但存在分配冲突的可能 |

以上备用地址不是完全独立的地址规划。如果存在覆盖整个 `172.16.0.0/12` 的 VPN 或企业网络路由，三个地址都可能受到影响。

### 地址范围说明

RFC 1918 规定的私有 IPv4 地址范围：

| 地址范围                        | CIDR             |
| ------------------------------- | ---------------- |
| `10.0.0.0 - 10.255.255.255`     | `10.0.0.0/8`     |
| `172.16.0.0 - 172.31.255.255`   | `172.16.0.0/12`  |
| `192.168.0.0 - 192.168.255.255` | `192.168.0.0/16` |

本项目优先选择 `172.16.0.0/16` 中的地址，以避开 Docker 官方默认地址池。

### Docker 默认地址池

Docker 默认自动分配的地址池包括：

| 地址池           | 包含的 /16 网段   |
| ---------------- | ----------------- |
| `172.17.0.0/16`  | 172.17            |
| `172.18.0.0/16`  | 172.18            |
| `172.19.0.0/16`  | 172.19            |
| `172.20.0.0/14`  | 172.20 - 172.23   |
| `172.24.0.0/14`  | 172.24 - 172.27   |
| `172.28.0.0/14`  | 172.28 - 172.31   |
| `192.168.0.0/16` | 按 `/20` 分配子网 |

Docker 会从可用地址池中分配网络，并尝试避开已有路由，但不能保证某个未使用的子网永远不会被分配。

如果使用 `172.31.255.1/30`，应特别注意 Docker 后续创建网络时可能发生的地址重叠。

### /30 子网说明

以默认地址 `172.16.255.1/30` 为例：

| 项目           | 地址              |
| -------------- | ----------------- |
| 网络地址       | `172.16.255.0`    |
| TUN 地址       | `172.16.255.1`    |
| 另一个可用地址 | `172.16.255.2`    |
| 广播地址       | `172.16.255.3`    |
| 子网掩码       | `255.255.255.252` |

### 冲突检查

Linux 环境下，可以通过以下命令检查现有网络：

查看 IPv4 路由：

```bash
ip -4 route show table all
```

查看策略路由：

```bash
ip rule show
```

查看网络接口地址：

```bash
ip -4 addr show
```

检查 Docker 网络：

```bash
docker network ls

docker network inspect $(docker network ls -q) \
  --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}'
```

正式使用前，应确认选定的 `/30` 子网没有与现有网络重叠。

如果同一主机同时运行多个 TUN 实例，应为不同实例分配不同的子网，避免接口地址和路由冲突。

### 维护约定

- 新增模板默认使用 `172.16.255.1/30`。
- 只有在确认存在网络冲突时才使用备用地址。
- 所有模板的 TUN 地址变更应同步更新本文档。
- 不同运行环境可以使用不同的 `interface_name`，但地址规划遵循统一原则。

参考资料：

- [RFC 1918 - Address Allocation for Private Internets](https://datatracker.ietf.org/doc/html/rfc1918)
- [Docker - Networking](https://docs.docker.com/engine/network/)
- [sing-box - TUN Configuration](https://sing-box.sagernet.org/configuration/inbound/tun/)


## FAQ

### 不传 `name` 会怎样？

`rename.js` 会自动使用当前 Sub-Store 订阅名称作为机场前缀。只有需要自定义前缀时，才添加 `name=xxx`。

### `type=col` 什么时候使用？

只有组合多个已经处理过的机场订阅时使用。单机场订阅不要添加 `type=col`。

### `auto=region` 和 `auto=node` 有什么区别？

`auto=node` 是默认值，机场 AUTO 直接包含该机场的所有真实节点。

`auto=region` 让机场 AUTO 使用地区组和无法识别地区的真实节点。

这个参数只影响机场 AUTO 的成员结构，不影响主代理组和业务组的成员，也不影响地区组的生成。

### `autotype=smart` 和 `smart=on` 有什么区别？

`autotype=smart` 将机场 AUTO 和地区组的出站类型从 `urltest` 改为 `smart`，需要实际使用的 sing-box 内核支持 `smart` 出站类型。

`smart=on` 会生成 `<机场> SMART` 节点选择组，类型为 `selector`，供 [sing-box-smart](https://github.com/Oterea/sing-box-smart) 监测和切换。

两个参数相互独立，可以分别使用，也可以同时使用。

### 如何使用 `mark` 特殊标记分组？

先通过 `rename.js` 的 `blkey` 参数保留或替换特殊关键词，例如 `blkey=AI高级解锁>RES`，再在 `sing-box.js` 中传入 `mark=RES`。多个标记使用 `+` 分隔。

基础地区组包含该地区全部节点，特殊地区组仅包含对应标记的节点。不传 `mark` 时只生成基础地区组。脚本不内置特殊标记，也不会验证标记所代表的实际 IP 属性。

### 如何使用独立业务分流？

各业务组默认跟随 `proxy`。

如果希望不同业务使用不同的代理出口，可以直接在面板中切换对应的业务策略组。

例如：

- YouTube 使用新加坡地区组；
- Google 使用香港住宅节点；
- AI 使用美国节点；
- GitHub 使用某个机场 AUTO；
- Telegram 跟随 `proxy`。

如果多个业务组选择同一个 AUTO、SMART 或地区组，它们会共享该组的节点选择结果。如果希望分别固定不同节点，可以在各自的业务组中直接选择具体节点。

### 为什么没有 MANUAL 策略组了？

主代理组和各业务组已经直接包含所有真实节点，不再需要通过单独的 MANUAL 策略组进行手动选择。

原来的 `manual` 参数已取消。

### `strip-ech=on` 什么时候使用？

当节点包含 ECH，但当前 DNS 规则无法取得 HTTPS/SVCB 记录，导致节点连接异常时使用。它会删除节点中的 `tls.ech`，默认保留。

### 应该选择哪个 1.15 模板？

- `universal-tmpl.json`：iPhone、macOS 等 sing-box 客户端。
- `linux-tmpl.json`：Linux 独立运行 sing-box。
- `momo-core-tmpl.json`：Momo 仅核心模式，由 sing-box 负责 TUN 和自动重定向。
- `ebpf-tmpl.json` 用于支持双 `socket_assign` 的 Linux 路由器。本机和 LAN 的 `bypass_rule_set` 均只包含 `geoip/cn`，详见 [eBPF 说明](templates/sing-box-1.15/README.md#ebpf)。
- `momo-tmpl.json`：Momo 普通代理模式。

### 模板是否使用 FakeIP？

不使用。模板使用真实 IP，并按 DNS、域名和 IP 规则进行分流。

### TUN 的 `stack` 是什么？

模板没有显式设置 TUN `stack`，使用 sing-box 默认值。

### Momo 仅核心模式为什么需要额外内核包？

该模式的 `bypass` 依赖 Linux NFQUEUE 预匹配。OpenWrt/ImmortalWrt 需要安装与当前内核匹配的：

```text
kmod-nfnetlink-queue
kmod-nft-queue
```

如果日志出现 `pre-match disabled`，说明 bypass 预匹配未启用，但普通代理仍可能正常工作。

### 生成配置后如何检查？

先生成完整配置，再执行：

```sh
sing-box check -c config.json
```

## 相关文档

- [1.15 模板说明](templates/sing-box-1.15/README.md)
- [DNS、TUN、mixed-in 分流流程](templates/sing-box-1.15/docs/dns-routing-flow.md)
- [sing-box TUN 文档](https://sing-box.sagernet.org/configuration/inbound/tun/)
- [sing-box bypass 文档](https://sing-box.sagernet.org/configuration/route/rule_action/#bypass)
- [Momo](https://github.com/nikkinikki-org/OpenWrt-momo)
