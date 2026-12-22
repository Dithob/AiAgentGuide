# 第14章 MCP：工具的标准化接口

> **来源**：<https://ai-agent-guide.xiaofuge.cn/> → 第 14 章
> **记录日期**：2026-10-27　|　**重要度**：★★★　|　**掌握度**：

---

## 📌 记号约定（记录区专用）

| 记号         | 含义                               | 整理阶段我会怎么处理                              |
| :----------- | :--------------------------------- | :------------------------------------------------ |
| `==……==`     | **加强学习标记**——这个知识点要加深 | 知识库加「🔆 强化延伸」+ 派生测验题                |
| `~~A~~ B`    | 我选了 A（错），正确答案是 B       | 记进面试题库错题表 → 写「错题根治」→ 进测验错题池 |
| 原文摘录     | 我认为重要的原文，**原样贴**       | 保真收录进知识库「📌 你的原文记录」，不改写        |
| `> 疑问：……` | 我自己想到的问题                   | 知识库「❓ 你的疑问解答」正面回答 + 配自测题       |

> 记的时候别管格式好不好看。**记号是给整理阶段看的**，不是给别人看的。

---

## 🗺️ 一句话地图

> 2~3 句话说清本章主线：解决什么问题、和上一章什么关系、学完能回答什么。
> 目的是两个月后翻回来 5 秒想起整章。



---

## 📖 正文记录

> 直接从教程**原样摘录**你认为重要的表格、代码、段落。别改写、别总结——改写留给整理阶段。
> 判断标准：面试官问到这个，我答不上来会不会很难看？会 → 摘。



## 14.3 MCP 的通信机制

MCP 基于 **JSON-RPC 2.0** 协议，支持三种传输方式：

**stdio（标准输入输出）**

MCP Server 作为子进程运行，通过标准输入输出通信。

**适合**：本地工具、同机部署
**优点**：简单、零网络开销
**缺点**：不能跨机器

**SSE（Server-Sent Events）— 即将废弃**

通过 HTTP + SSE 双向通信。Client 发 POST，Server 通过 SSE 控道推送响应。

**适合**：远程工具（旧方案）
**优点**：跨机器
**缺点**：需维持长连接、断线不可恢复
⚠ 已被 Streamable HTTP 替代

**Streamable HTTP✨ 推荐**

2025-03-26 新增。以普通 HTTP 为基础，可选升级 SSE 流式响应。

**适合**：远程工具、云服务、Serverless
**优点**：无需长连接、断线可恢复、兼容基础设施
**缺点**：无（取代 SSE 的所有优势）



```
// ===== Client → Server: 调用工具 =====
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "search_web",
    "arguments": {
      "query": "LangGraph tutorial"
    }
  }
}

// ===== Server → Client: 返回结果 =====
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "找到 10 条相关结果..."
      }
    ]
  }
}

// ===== Server → Client: 推送通知 =====
{
  "jsonrpc": "2.0",
  "method": "notifications/progress",
  "params": {
    "progress": 50,
    "message": "已搜索 50%"
  }
}
```

### Streamable HTTP：为什么 SSE 被取代？

2025 年 3 月 26 日，MCP 协议引入了 **Streamable HTTP** 传输方式，替代原有的 HTTP+SSE。这不是一个全新的协议——它是 SSE 的**渐进式升级**，在保留流式响应优势的同时，解决了 SSE 的三个硬伤：

❌ SSE 的三个硬伤

**① 断线不可恢复**：SSE 连接中断后，无法从断点继续，只能重建连接，之前的上下文丢失。

**② 服务端必须维持长连接**：服务器必须一直保持稳定的 SSE 长连接，否则通信就中断。这对 Serverless 和弹性扩缩容场景是灾难。

**③ 服务器只能通过 SSE 通道发送**：服务端无法在已有请求之外主动推送消息，通信是"单向被动响应"。

HTTP+SSE（旧）断线不可恢复→ 可恢复必须长连接→ 无状态可选只能/Sse发送→灵活推送Streamable HTTP（新）

Streamable HTTP 的核心设计理念：

- **以普通 HTTP 为基础**：客户端用 POST/GET 发请求，和调用普通 REST API 一样
- **可选升级为 SSE 流**：当需要流式响应时（如进度通知、长耗时工具），服务器**可选**地将响应升级为 SSE 流——但不强制
- **统一端点**：不再需要单独的 `/sse` 端点，一切通过 `/mcp`（或 `/message`) 端点处理
- **会话 ID 可选**：服务器可以选择分配 `Mcp-Session-Id` 来维护状态，也可以完全无状态运行

| 维度            | stdio        | SSE（旧）                | Streamable HTTP（新 ✨）                   |
| :-------------- | :----------- | :----------------------- | :---------------------------------------- |
| 连接模型        | 子进程长连接 | HTTP+SSE 双通道长连接    | **普通 HTTP + 可选 SSE 流**               |
| 端点            | stdin/stdout | /sse + /message 两个端点 | **单一 /mcp 端点**                        |
| 断线恢复        | N/A（本地）  | ❌ 不支持                 | **✅ 通过 Session-Id 恢复**                |
| 服务端状态      | 有状态       | 必须有状态（长连接）     | **可选：无状态 or 有状态**                |
| Serverless 友好 | ❌            | ❌（长连接不适合）        | **✅ 无状态模式天然适配**                  |
| 中间件兼容      | ❌            | 部分                     | **✅ 纯 HTTP，CDN/WAF/API Gateway 全兼容** |
| 向后兼容        | N/A          | —                        | **✅ 是 SSE 的渐进升级**                   |

### Streamable HTTP 的三种运行模式

Streamable HTTP 不是"要么流式要么非流式"的二元选择，它支持**三种运行模式**，覆盖从最简单到最复杂的所有场景：

**① 无状态**

不分配 Session-Id。每个请求独立处理。

**适合**：简单工具服务（如查天气）
**运行**：Client POST → Server 直接返回 JSON 结果
**部署**：完美适配 Serverless / 容器弹性扩缩

**② 无状态 + 流式**

不分配 Session-Id，但响应升级为 SSE 流。

**适合**：需要进度反馈的工具
**运行**：Client POST → Server 返回 SSE 流 → 发送进度通知 → 发送最终结果 → 关闭流
**部署**：仍然适配 Serverless

**③ 有状态**

分配 Session-Id，维护会话上下文。

**适合**：需要多轮交互的复杂工具
**运行**：Client POST → Server 返回 Session-Id → 后续请求携带该 Id
**部署**：通过 Redis 等中间件实现会话路由，支持水平扩展



## 14.8 MCP 协议深度解析

理解 MCP 不能只停留在 API 使用层面，还需要深入协议底层。本节从 JSON-RPC 2.0 报文格式、能力协商流程、协议栈分层架构三个维度，带你彻底理解 MCP 的通信本质。

### JSON-RPC 2.0 报文结构

MCP 选择 JSON-RPC 2.0 作为底层协议，因为它轻量、无状态、支持双向通信。每条消息都是一个 JSON 对象，包含 `jsonrpc` 版本号、`id`（请求标识）、`method`（方法名）和 `params`（参数）。服务端可以通过 `notifications/*` 方法主动推送通知，不需要客户端轮询。

### 能力协商（Capabilities Negotiation）

能力协商是 MCP 握手的核心环节。Client 和 Server 在 `initialize` 阶段各自声明自己支持的能力集合，双方取交集后确定可用功能。这意味着 Client 可以声明支持 `roots`（文件系统根目录）和 `sampling`（让 Server 请求 LLM 推理），Server 可以声明支持 `tools`、`resources`、`prompts` 中的一项或多项。协商完成后，双方只使用对方支持的能力，避免调用不存在的功能导致错误。

📊 MCP vs Function Calling vs OpenAPI 对比

| 维度         | MCP                         | Function Calling | OpenAPI             |
| :----------- | :-------------------------- | :--------------- | :------------------ |
| 设计目标     | Agent 与工具/数据连接       | LLM 调用外部函数 | REST API 描述规范   |
| 通信协议     | JSON-RPC 2.0                | LLM 厂商自定义   | HTTP/HTTPS          |
| 运行方式     | 独立 Server 进程            | 框架内嵌函数     | 独立 HTTP 服务      |
| 能力发现     | 运行时动态发现              | 编译时静态注册   | 静态文档/Swagger UI |
| 支持能力类型 | Tools + Resources + Prompts | 仅函数调用       | HTTP 端点           |
| 双向通信     | ✅ 支持（通知/采样）         | ❌ 单向调用       | ❌ 请求-响应         |
| 跨框架复用   | ✅ 写一次到处用              | ❌ 每框架重写     | ⚠️ 需手动适配        |

### MCP 协议栈分层架构

MCP 协议采用分层设计，每一层职责清晰：传输层负责字节流的收发，协议层负责 JSON-RPC 消息的序列化与路由，能力层负责 Tools/Resources/Prompts 的具体语义处理。这种分层设计使得 MCP 可以在不改变上层逻辑的前提下，灵活替换传输方式（stdio → SSE → Streamable HTTP）。

MCP 协议栈分层架构应用层 (Application Layer)Agent / LLM — 决策调用、结果处理能力层 (Capability Layer)Tools · Resources · Prompts — 三大能力的语义处理协议层 (Protocol Layer)JSON-RPC 2.0 — 消息序列化、请求路由、能力协商传输层 (Transport Layer)stdio · SSE · Streamable HTTP — 字节流收发Client双方双方Client/ServerHost共享共享两端每层可独立替换 · 传输层从 stdio 换成 Streamable HTTP 不影响上层逻辑



## 14.9 MCP Gateway 与路由

当 Agent 需要同时连接多个 MCP Server 时，直接管理每个连接会变得复杂：不同 Server 的健康状态、版本兼容、负载分布都需要逐一处理。**MCP Gateway** 正是为了解决这个问题而诞生的——它作为统一入口，代理所有 MCP Server 的连接和调度。

### 核心职责

**统一接入**

Agent 只需连接 Gateway 一个端点，Gateway 代理转发到所有后端 MCP Server。连接数从 N 降到 1。

**智能路由**

根据工具类型、服务优先级、负载情况选择最优 Server。避免单点过载，提升响应速度。

**安全管控**

集中鉴权、限流、审计日志。Agent 不直连后端 Server，安全边界统一收口到 

### 路由策略

| 策略             | 原理                                                         | 适用场景                 | 示例                                       |
| :--------------- | :----------------------------------------------------------- | :----------------------- | :----------------------------------------- |
| 按工具类型路由   | 根据工具名称/类别，将请求分发到对应专长的 Server             | 工具职责明确、分类清晰   | search_* → 搜索Server；db_* → 数据库Server |
| 按服务优先级路由 | 配置 Server 优先级列表，优先使用高优先级 Server，降级到低优先级 | 有主备关系的 Server 集群 | 优先官方Server → 降级到社区Server          |
| 按负载均衡路由   | 根据各 Server 的当前负载、响应时间动态选择最空闲的 Server    | 同质 Server 多实例部署   | 3个相同DB Server，轮询/最少连接分配        |

### 配置 MCP Gateway

```
# mcp-gateway-config.yaml
gateway:
  name: "my-agent-gateway"
  listen: "0.0.0.0:8080"     # Gateway 监听地址
  
  # 路由策略配置
  routing:
    strategy: "tool-type"     # tool-type | priority | load-balance
    
    # 按工具类型路由规则
    tool_type_rules:
      - pattern: "search_*"
        servers: ["search-server-primary", "search-server-backup"]
      - pattern: "db_*"
        servers: ["postgres-server", "mysql-server"]
      - pattern: "file_*"
        servers: ["filesystem-server"]
      - pattern: "*"
        servers: ["general-server"]  # 默认兜底
    
    # 按优先级路由（tool-type 匹配多Server时）
    priority_rules:
      search_server_primary: 1   # 最高优先级
      search_server_backup: 2    # 降级备选
      postgres_server: 1
      mysql_server: 2
    
    # 负载均衡配置（相同Server多实例时）
    load_balance:
      algorithm: "least-connections"  # round-robin | least-connections | weighted
      health_check_interval: 30       # 健康检查间隔（秒）
      retry_count: 2                  # 失败重试次数
  
  # 后端 MCP Server 列表
  servers:
    - name: "search-server-primary"
      transport: "sse"
      url: "http://search-server:3001/mcp"
      timeout: 5000
    - name: "search-server-backup"
      transport: "sse"
      url: "http://search-server-backup:3001/mcp"
      timeout: 5000
    - name: "postgres-server"
      transport: "stdio"
      command: "python"
      args: ["postgres_mcp_server.py"]
    - name: "filesystem-server"
      transport: "stdio"
      command: "npx"
      args: ["-y", "@anthropic/mcp-server-filesystem", "/home/user/docs"]
    - name: "general-server"
      transport: "sse"
      url: "http://general-server:3002/mcp"
      timeout: 10000
```



## 14.11 MCP 安全与权限管理

MCP Server 拥有强大的能力——读取文件、访问数据库、调用 API、发送邮件。这些能力如果不受管控，可能成为安全漏洞的入口。**MCP 安全与权限管理**的核心目标是：在赋予 Agent 能力的同时，划定明确的安全边界，确保每一次工具调用都在可控范围内

🔒 四类权限边界

| 权限类型                   | 含义                       | 示例                                      |
| :------------------------- | :------------------------- | :---------------------------------------- |
| 作用域限制（Scope）        | 限定工具可操作的数据范围   | 文件Server只能访问 /home/user/docs 目录   |
| 操作类型限制（Action）     | 限定工具可执行的操作类型   | 数据库Server只允许SELECT，禁止DROP/DELETE |
| 调用频率限制（Rate Limit） | 限定工具的调用频率上限     | 邮件Server每分钟最多发送5封               |
| 敏感操作标记（Sensitive）  | 标记需要二次确认的危险操作 | 删除文件、转账、发布内容需人工确认        |

### OAuth 2.0 认证集成

当 MCP Server 需要访问第三方服务（如 GitHub、Google Drive、Slack）时，OAuth 2.0 是标准的认证授权机制。MCP 协议规范在 2025 年的更新中正式加入了 OAuth 2.0 支持——Client 与 Server 之间的握手可以包含 OAuth 认证流程。

```
# OAuth 2.0 配置示例（MCP Server 端）
oauth:
  enabled: true
  provider: "github"                    # 认证提供方
  
  # GitHub OAuth 配置
  github:
    client_id: "Ov23li1234567890"
    client_secret: "${GITHUB_CLIENT_SECRET}"  # 从环境变量读取
    authorization_url: "https://github.com/login/oauth/authorize"
    token_url: "https://github.com/login/oauth/access_token"
    scopes:
      - "repo"           # 仓库读写权限
      - "read:org"       # 组织信息读取
      - "user:email"     # 用户邮箱读取
  
  # Token 生命周期管理
  token:
    refresh_enabled: true               # 支持刷新Token
    expiry: 3600                         # Token有效期（秒）
    refresh_expiry: 86400                # 刷新Token有效期
  
  # 权限映射：OAuth Scope → MCP 工具权限
  scope_mapping:
    "repo":
      - "tools/repo_read"
      - "tools/repo_write"
    "read:org":
      - "tools/org_list"
      - "tools/org_member_read"
    "user:email":
      - "tools/user_info"
```

**安全三原则**：**① 最小权限原则**——每个 MCP Server 只申请它必需的权限，不多给一个。**② 默认拒绝原则**——未经明确授权的操作默认拒绝，而非默认允许。**③ 可审计原则**——每一次调用都有日志，每一次异常都可追溯。这三条原则构成了 MCP 安全的基石。









## 🔑 八股卡

> 教程自带的「📋 八股总结」「📋 补充八股题」原文，**整段贴进来**。
> **想加强的那几条，用 `==……==` 把标题包起来。**

Q4: MCP 和 Function Calling 有什么区别？

**Function Calling**：LLM 厂商定义的调用格式。每个框架要自己实现工具注册和执行。工具与框架耦合。
**MCP**：跨框架的标准协议。工具作为独立 Server 运行，通过 JSON-RPC 通信。工具与框架解耦。

**关系**：MCP 不是替代 Function Calling，而是标准化了工具的暴露方式。Agent 内部仍然可以用 Function Calling，但工具来源可以是任何 MCP Server。

Q8: MCP Server 提供哪三类能力？它们有什么区别？

**① Tools（工具）**：可被 LLM 主动调用的函数，有输入参数和返回值。如搜索、发邮件、查询数据库。是「动词」，执行操作。
**② Resources（资源）**：可被 LLM 读取的只读数据，通过 URI 标识。如文件内容、数据库记录、配置信息。是「名词」，提供上下文。
**③ Prompts（提示模板）**：预定义的 Prompt 模板，接受参数生成完整提示。如代码审查模板、SQL 优化模板。是「模板」，标准化知识传递。

简单记忆：Tools 做事，Resources 读数据，Prompts 给模板。

Q11: MCP Gateway 解决了什么问题？它的三种路由策略是什么？

**问题**：当 Agent 同时连接多个 MCP Server 时，直接管理每个连接复杂度高——健康状态、版本兼容、负载分布都要逐一处理。

**MCP Gateway**：统一入口管理所有 MCP Server。Agent 只需连接 Gateway 一个端点，Gateway 代理转发、智能路由、安全管控。

**三种路由策略**：
① **按工具类型路由**：根据工具名称/类别分发到对应专长的 Server。如 search_* → 搜索Server。
② **按服务优先级路由**：优先使用高优先级 Server，故障时降级到低优先级。如官方Server → 社区Server。
③ **按负载均衡路由**：根据各 Server 当前负载动态选择最空闲实例。如轮询、最少连接数分配。

Q13: MCP 安全管理的三原则是什么？敏感操作为什么要二次确认？

**安全三原则**：
① **最小权限原则**——每个 MCP Server 只申请必需权限，不多给一个。
② **默认拒绝原则**——未经明确授权的操作默认拒绝，而非默认允许。
③ **可审计原则**——每一次调用都有日志，每一次异常都可追溯。

**敏感操作二次确认**的原因：
\- 某些操作后果不可逆（删除文件、转账、发布内容），一旦执行无法撤销。
\- 恶意 Prompt 可能通过 Agent 间接调用 MCP Server 执行危险操作（Prompt Injection 风险）。
\- 二次确认机制让用户在执行前有机会审查和拒绝，是 Agent 代理执行的安全护栏。
\- 不同敏感级别（critical/high/medium）对应不同的通知渠道和确认要求。



---

## 🧩 面试题（原题 + 我的答案）

> **只记做错的题**，对的不用抄。
> 记法：`~~X~~ Y` = 我选 X（错），正确答案是 Y。









---

## ❓ 疑问 / 待查

> 汇总本章没解决的疑问（正文里就地标过的，这里可再列一次，方便统一解决）。

- [ ] （疑问）



---

## 🔗 关联

- **前置**：
- **后续**：