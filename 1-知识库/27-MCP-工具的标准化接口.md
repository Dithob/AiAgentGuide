# 27 · MCP：工具的标准化接口

> **来源**：ch14 §14.3~14.11　|　**整理**：2026-12-22　|　**最后核对**：2026-12-22
> **标签**：#MCP #JSON-RPC #StreamableHTTP #Gateway #OAuth　|　**关联**：26（Function Calling）、12（权限与可逆性分级）、37（Agent 安全）
> **定位**：[26](26-FunctionCalling与工具设计.md) 讲"怎么调工具"，本篇讲"**工具怎么跨框架、跨进程标准化地暴露出来**"——从通信机制、协议栈、Gateway 到权限安全。

## ⚡ TL;DR（先看这三行，下面正文是参考资料）

- **一句话**：MCP 是 **Agent 与工具/数据之间的标准协议**（JSON-RPC 2.0，独立 Server 进程），把「工具与框架」从耦合变成解耦——**写一次，到处用**。
- **三要点**：①传输从 **stdio（本地）/ SSE（旧，已废弃）→ Streamable HTTP**（普通 HTTP + 可选 SSE 流，可选 Session 状态，Serverless 友好）；②三大能力 **Tools（动词·做事）/ Resources（名词·读数据）/ Prompts（模板·标准提示）**；③**MCP Gateway** 统一入口，三种路由：按工具类型 / 按服务优先级 / 按负载均衡。
- **追问**：MCP 和 Function Calling 到底什么关系？Streamable HTTP 为什么取代 SSE？Gateway 与安全三原则怎么答？（→ [O-61, O-62](../2-面试题库/开放题/27-MCP-工具的标准化接口.md)）

---

## 🎯 30 秒结论

1. **MCP vs Function Calling**：FC 是**LLM 厂商定义**的函数调用格式，工具与框架耦合；MCP 是**跨框架标准协议**，工具作为独立 Server 运行、通过 JSON-RPC 通信。**MCP 不替代 FC，而是标准化工具暴露方式**——Agent 内部仍可用 FC，工具来源可以是任意 MCP Server。
2. **三种传输**：**stdio**（子进程、本地、简单零网络开销）、**SSE**（旧远程方案，长连接、断线不可恢复，⚠️ 已被 Streamable HTTP 替代）、**Streamable HTTP**（2025-03-26 新增：普通 HTTP + 可选升级 SSE 流、单一 `/mcp` 端点、Session-Id 可选、兼容 CDN/WAF/API Gateway）。
3. **Streamable HTTP 三种运行模式**：① 无状态（Serverless 友好）② 无状态 + 流式（进度反馈）③ 有状态（Session-Id + Redis 路由，多轮复杂工具）。
4. **三大能力**：Tools = 动词（执行操作）、Resources = 名词（只读数据，URI 标识）、Prompts = 模板（预定义提示，参数化）。
5. **协议栈四层**：应用层（Agent/LLM）→ 能力层（Tools/Resources/Prompts）→ 协议层（JSON-RPC 2.0）→ 传输层（stdio/SSE/Streamable HTTP）；**每层可独立替换**。
6. **MCP Gateway**：统一接入（连接数 N→1）、智能路由、安全管控；三种路由策略见下表。
7. **安全**：四类权限边界 + OAuth 2.0 + **三原则**（最小权限 / 默认拒绝 / 可审计）；敏感操作要二次确认（不可逆 + Prompt Injection 风险）。

---

## 📌 你的原文记录

> 来源：`0-记录区/ch14-MCP：工具的标准化接口.md`。**保真收录，不改写。**

**① 三种传输方式（原文）**

> **stdio（标准输入输出）**：MCP Server 作为子进程运行，通过标准输入输出通信。适合本地工具、同机部署；优点简单、零网络开销；缺点不能跨机器。
> **SSE（Server-Sent Events）— 即将废弃**：HTTP + SSE 双向通信。Client 发 POST，Server 通过 SSE 通道推送响应。适合远程工具（旧方案）；优点跨机器；缺点需维持长连接、断线不可恢复。⚠️ 已被 Streamable HTTP 替代。
> **Streamable HTTP ✨ 推荐**：2025-03-26 新增。以普通 HTTP 为基础，可选升级 SSE 流式响应。适合远程工具、云服务、Serverless；优点无需长连接、断线可恢复、兼容基础设施。

**② SSE 的三个硬伤（原文）**

> **① 断线不可恢复**：SSE 连接中断后无法从断点继续，只能重建连接，之前的上下文丢失。
> **② 服务端必须维持长连接**：对 Serverless 和弹性扩缩容场景是灾难。
> **③ 服务器只能通过 SSE 通道发送**：服务端无法在已有请求之外主动推送消息，通信是"单向被动响应"。

**③ MCP 三大能力（原文）**

> **① Tools（工具）**：可被 LLM 主动调用的函数，有输入参数和返回值。是「动词」，执行操作。
> **② Resources（资源）**：可被 LLM 读取的只读数据，通过 URI 标识。是「名词」，提供上下文。
> **③ Prompts（提示模板）**：预定义的 Prompt 模板，接受参数生成完整提示。是「模板」，标准化知识传递。
> 简单记忆：Tools 做事，Resources 读数据，Prompts 给模板。

**④ 协议栈分层（原文）**

> **应用层**：Agent / LLM — 决策调用、结果处理
> **能力层**：Tools · Resources · Prompts — 三大能力的语义处理
> **协议层**：JSON-RPC 2.0 — 消息序列化、请求路由、能力协商
> **传输层**：stdio · SSE · Streamable HTTP — 字节流收发
> 每层可独立替换 · 传输层从 stdio 换成 Streamable HTTP 不影响上层逻辑

**⑤ MCP Gateway 路由策略（原文表）**

| 策略 | 原理 | 适用场景 | 示例 |
| :--- | :--- | :--- | :--- |
| **按工具类型路由** | 根据工具名称/类别分发到对应专长的 Server | 工具职责明确、分类清晰 | `search_*` → 搜索 Server；`db_*` → 数据库 Server |
| **按服务优先级路由** | 配置 Server 优先级列表，优先高优先级，降级到低优先级 | 有主备关系的 Server 集群 | 优先官方 Server → 降级到社区 Server |
| **按负载均衡路由** | 按当前负载/响应时间动态选最空闲 Server | 同质 Server 多实例部署 | 3 个相同 DB Server，轮询/最少连接分配 |

**⑥ 安全三原则（原文）**

> **① 最小权限原则**——每个 MCP Server 只申请它必需的权限，不多给一个。
> **② 默认拒绝原则**——未经明确授权的操作默认拒绝，而非默认允许。
> **③ 可审计原则**——每一次调用都有日志，每一次异常都可追溯。

**⑦ 敏感操作为什么要二次确认（原文）**

> - 某些操作后果不可逆（删除文件、转账、发布内容），一旦执行无法撤销。
> - 恶意 Prompt 可能通过 Agent 间接调用 MCP Server 执行危险操作（Prompt Injection 风险）。
> - 二次确认机制让用户在执行前有机会审查和拒绝，是 Agent 代理执行的安全护栏。

---

## 一、MCP 的通信机制：JSON-RPC 2.0 + 三种传输

MCP 基于 **JSON-RPC 2.0**：每条消息是 JSON 对象，含 `jsonrpc`（版本）、`id`（请求标识）、`method`（方法名）、`params`（参数）；服务端可通过 `notifications/*` 主动推送，无需轮询。

| 维度 | stdio | SSE（旧） | Streamable HTTP（新 ✨） |
| :--- | :--- | :--- | :--- |
| 连接模型 | 子进程长连接 | HTTP+SSE 双通道长连接 | 普通 HTTP + 可选 SSE 流 |
| 端点 | stdin/stdout | `/sse` + `/message` 两个端点 | 单一 `/mcp` 端点 |
| 断线恢复 | N/A（本地） | ❌ 不支持 | ✅ 通过 Session-Id 恢复 |
| 服务端状态 | 有状态 | 必须有状态（长连接） | 可选：无状态 or 有状态 |
| Serverless 友好 | ❌ | ❌ | ✅ 无状态模式天然适配 |
| 中间件兼容 | ❌ | 部分 | ✅ 纯 HTTP，CDN/WAF/API Gateway 全兼容 |
| 向后兼容 | N/A | — | ✅ 是 SSE 的渐进升级 |

### Streamable HTTP 三种运行模式

| 模式 | 要不要 Session | 运行方式 | 适合 |
| :--- | :--- | :--- | :--- |
| **无状态** | 不分配 | Client POST → Server 直接返回 JSON | 简单工具服务（查天气）、Serverless |
| **无状态 + 流式** | 不分配 | POST → 返回 SSE 流 → 进度通知 → 最终结果 → 关流 | 需要进度反馈的工具 |
| **有状态** | 分配 Session-Id | 首次 POST 返回 Session-Id，后续请求携带该 Id | 多轮交互复杂工具（Redis 会话路由） |

---

## 二、MCP vs Function Calling vs OpenAPI

| 维度 | MCP | Function Calling | OpenAPI |
| :--- | :--- | :--- | :--- |
| 设计目标 | Agent 与工具/数据连接 | LLM 调用外部函数 | REST API 描述规范 |
| 通信协议 | JSON-RPC 2.0 | LLM 厂商自定义 | HTTP/HTTPS |
| 运行方式 | 独立 Server 进程 | 框架内嵌函数 | 独立 HTTP 服务 |
| 能力发现 | 运行时**动态发现** | 编译时静态注册 | 静态文档 / Swagger UI |
| 支持能力类型 | Tools + Resources + Prompts | 仅函数调用 | HTTP 端点 |
| 双向通信 | ✅ 支持（通知/采样） | ❌ 单向调用 | ❌ 请求-响应 |
| 跨框架复用 | ✅ 写一次到处用 | ❌ 每框架重写 | ⚠️ 需手动适配 |

### 能力协商（Capabilities Negotiation）

`initialize` 阶段双方各自声明支持的能力集合，**取交集**后确定可用功能：Client 可声明 `roots`（文件系统根目录）、`sampling`（让 Server 请求 LLM 推理）；Server 可声明 `tools`、`resources`、`prompts` 中的一项或多项。

---

## 三、MCP Gateway：多 Server 的统一入口

**解决什么问题**：Agent 同时连多个 MCP Server 时，健康状态、版本兼容、负载分布都要逐一处理。

| 核心职责 | 做法 |
| :--- | :--- |
| **统一接入** | Agent 只连 Gateway 一个端点，连接数 N→1，代理转发到后端 |
| **智能路由** | 按工具类型 / 优先级 / 负载选择最优 Server，避免单点过载 |
| **安全管控** | 集中鉴权、限流、审计日志；Agent 不直连后端，安全边界统一收口 |

---

## 四、MCP 安全与权限管理

| 权限边界 | 含义 | 示例 |
| :--- | :--- | :--- |
| **作用域限制（Scope）** | 限定可操作的数据范围 | 文件 Server 只能访问 `/home/user/docs` |
| **操作类型限制（Action）** | 限定可执行的操作类型 | 数据库 Server 只允许 SELECT，禁止 DROP/DELETE |
| **调用频率限制（Rate Limit）** | 限定调用频率上限 | 邮件 Server 每分钟最多 5 封 |
| **敏感操作标记（Sensitive）** | 标记需二次确认的危险操作 | 删除文件、转账、发布内容需人工确认 |

**OAuth 2.0 集成**：访问 GitHub / Google Drive / Slack 等第三方服务时，`initialize` 握手可包含 OAuth 认证流程；Token 生命周期（`expiry` / `refresh_expiry`），**OAuth Scope → MCP 工具权限**做映射（如 `repo` → `tools/repo_read` / `tools/repo_write`）。

---

## ⚠️ 易错点

| 常见错误说法 | 正解 |
| :--- | :--- |
| MCP 替代 Function Calling | **不替代**——MCP 标准化工具暴露方式；Agent 内部仍可用 FC |
| SSE 还是远程 MCP 的推荐方案 | **SSE 已废弃**，被 Streamable HTTP 替代（普通 HTTP + 可选 SSE 流） |
| Streamable HTTP 就是"必须开 SSE 流" | 可选升级——**无状态模式完全不流式**，也能跑 |
| MCP 只有 Tools 一种能力 | 三种：**Tools / Resources / Prompts**（做事 / 读数据 / 给模板） |
| MCP Gateway 只做负载均衡 | 三职责：统一接入 + 智能路由（三种策略）+ 安全管控 |
| Gateway 路由只有轮询 | 按工具类型 / 按服务优先级 / 按负载均衡 |
| 安全靠模型自觉 | **三原则**：最小权限 / 默认拒绝 / 可审计；敏感操作二次确认 |
| 敏感操作确认只是防手滑 | 还防 **Prompt Injection** 通过 Agent 间接调用危险操作 |

---

## 🎤 面试怎么答（口述模板）

> **问：MCP 和 Function Calling 有什么区别？**
> "Function Calling 是 LLM 厂商定义的调用格式，工具和框架耦合，每个框架都要自己实现注册与执行；MCP 是跨框架的标准协议，工具作为独立 Server 运行、通过 JSON-RPC 2.0 通信，工具与框架解耦。**MCP 不是替代 FC，而是标准化工具的暴露方式**——Agent 内部仍然可以用 FC，但工具来源可以是任意 MCP Server。"

> **问：Streamable HTTP 为什么取代 SSE？**
> "SSE 有三个硬伤：断线不可恢复、服务端必须维持长连接（Serverless 场景是灾难）、服务端只能单向被动响应。Streamable HTTP 是渐进式升级：以普通 HTTP 为基础、可选升级 SSE 流；单一 `/mcp` 端点；Session-Id 可选——无状态天然适配 Serverless，有状态可恢复断线；纯 HTTP 还天然兼容 CDN/WAF/API Gateway。"

> **追问：MCP Gateway 解决什么？有哪几种路由？**
> "Agent 连多个 Server 时，健康状态、版本兼容、负载分布很难逐一管理。Gateway 统一接入（连接数从 N 降到 1）、智能路由、安全管控。路由三种：**按工具类型**（`search_*` → 搜索 Server）、**按服务优先级**（官方 Server 优先，故障降级社区 Server）、**按负载均衡**（轮询/最少连接）。"

> **追问：MCP 的安全怎么保证？**
> "四类权限边界：作用域、操作类型、调用频率、敏感操作标记；第三方服务用 OAuth 2.0，Scope 映射到具体工具权限。三原则：**最小权限、默认拒绝、可审计**。高危操作还要二次确认，因为后果不可逆，而且存在 Prompt Injection 通过 Agent 间接调用的风险。"

---

## 🔗 关联

- **前置条目**：[26-FunctionCalling与工具设计](26-FunctionCalling与工具设计.md)（FC 是"调用"，MCP 是"标准暴露"）、[07-Function-Calling](07-Function-Calling.md)
- **强关联**：[12-权限与可逆性分级](12-权限与可逆性分级.md)（作用域/操作/频率/敏感四类边界）、[37-Agent安全与防护](37-Agent安全与防护.md)（Prompt Injection 与 HITL）、[28-Skills工具的组合与复用](28-Skills工具的组合与复用.md)（MCP 之上再做组合）
- **开放题**：`O-61`（MCP vs FC + 三种传输 + Streamable HTTP）、`O-62`（Protocol Stack + Gateway + 安全）
- **延伸章节**：第 15 章 Skills、第 17 章多 Agent 系统架构、第 25 章 Agent 部署与运维
