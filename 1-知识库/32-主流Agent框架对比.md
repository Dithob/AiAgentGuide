# 32 · 主流 Agent 框架对比

> **来源**：ch19　|　**整理**：2026-12-22　|　**最后核对**：2026-12-22
> **标签**：#框架选型 #AutoGen #CrewAI #GoogleADK #SpringAI #OpenAIAgentsSDK　|　**关联**：30（多 Agent 架构）、31（LangGraph）、33（Dify/Coze）
> **定位**：横向对比 8 个主流框架（LangGraph / AutoGen / CrewAI / Google ADK / Spring AI / OpenAI Agents SDK / Dify / Coze），并给出**选型决策树**——各自的核心抽象与选型场景。

## ⚡ TL;DR（先看这三行，下面正文是参考资料）

- **一句话**：选框架看的不是"谁最强"，而是**语言栈 + 部署环境 + 需要什么抽象**（图 / 对话 / 角色 / 编排 / 安全护栏）。
- **三要点**：①**AutoGen** 对话式（AssistantAgent / UserProxyAgent / GroupChatManager / ConversableAgent）；**CrewAI** 角色制（Agent / Task / Crew + 三种记忆 + 两种回调）；②**Google ADK** 五大组件（Agent / Skill / Session&State / Runner / Artifact）+ 上下文三层（Session / State / Instruction）；**Spring AI** 三层（Augmented LLM / Graph Runtime / Agent Framework）；**OpenAI Agents SDK** 三概念（Agent / Handoff / Guardrails）；③**选型决策树**：企业 Java → Spring AI；Google Cloud → ADK；安全护栏优先 → OpenAI SDK；复杂状态机 → LangGraph；角色团队 → CrewAI；探索/代码生成 → AutoGen；非技术/快验 → Dify/Coze。
- **追问**：AutoGen 和 CrewAI 的核心抽象有什么不同？从 AutoGen/CrewAI 迁移到 LangGraph 要做什么？OpenAI SDK 的 Guardrails 与 Handoff 怎么设计？（→ [O-71, O-72](../2-面试题库/开放题/32-主流Agent框架对比.md)）

---

## 🎯 30 秒结论

1. **8 框架一览**：LangGraph（图 · 状态机）、AutoGen（对话式多 Agent）、CrewAI（角色制团队）、Google ADK（编排式 · A2A）、Spring AI（Java · 三层）、OpenAI Agents SDK（Handoff + Guardrails）、Dify（开源 LLMOps）、Coze（零代码 Bot 工厂）。
2. **AutoGen 四个核心角色**：`AssistantAgent`（专家）、`UserProxyAgent`（执行者/人类代理）、`GroupChatManager`（主持人：管顺序/轮次/终止）、`ConversableAgent`（可对话基类）。
3. **CrewAI 三模块**：Agent（Role / Goal / Backstory / Tools）、Task（Description / Expected Output / Assigned to / Context）、Crew（Agents / Tasks / Process=sequential|hierarchical / Verbose）。**记忆三种**：Short-term / Long-term / Entity；**回调两种**：step_callback / task_callback。
4. **Google ADK 五组件**：Agent（可嵌套 sub_agents）、Skill、Session & State、Runner、Artifact；**上下文三层**：Session（对话层·短期）/ State（状态层·长期）/ Instruction（指令层·身份锚定）。
5. **Spring AI 三层架构**：Augmented LLM（LLM + 工具 + 记忆）→ Graph Runtime（StateGraph / Node / Edge / Checkpoint）→ Agent Framework（ReactAgent / MultiAgent / A2A）。
6. **OpenAI Agents SDK 三概念**：Agent（instructions / tools / handoffs）、Handoff（含 handoff_filters / on_handoff）、Guardrails（input/output_guardrail，拦截后可拒绝/修改/记录）。
7. **迁移到 LangGraph 四步**：Agent → Node 函数；Process → Edge（顺序→线性边，层级→条件边）；Tools → ToolNode + bind_tools；State → TypedDict + Checkpoint——**角色信息不要丢、任务依赖要显式设计**。

---

## 📌 你的原文记录

> 来源：`0-记录区/ch19-主流 Agent 框架对比.md`。**保真收录，不改写。**

**① 八框架对比表（原文）**

| 框架 | 语言 | 多 Agent | 状态管理 | 工具集成 | 安全机制 | 跨框架通信 | 学习曲线 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LangGraph** | Python | ✅ 图结构 | ✅ 持久化 | LangChain 生态 | ⚠️ 需自建 | ❌ | 中 | 复杂工作流、状态机 |
| **AutoGen** | Python | ✅ 对话式 | ⚠️ 有限 | 自定义 | ⚠️ 需自建 | ❌ | 中 | 多 Agent 对话、代码生成 |
| **CrewAI** | Python | ✅ 角色制 | ⚠️ 有限 | 丰富 | ⚠️ 需自建 | ❌ | 低 | 快速原型、角色协作 |
| **Google ADK** | Python | ✅ 编排式 | ✅ 内置 | Google 生态 | ⚠️ LLM 自约束 | ✅ A2A 协议 | 中 | Google Cloud 集成 |
| **Spring AI** | Java | ⚠️ 有限 | ✅ Spring 生态 | Spring Bean | ✅ Spring Security | ✅ A2A（Alibaba） | 低（Java 开发者） | 企业级 Java 项目 |
| **OpenAI SDK** | Python | ✅ Handoff | ⚠️ context | Function Calling | ✅ Guardrails | ❌ | 低 | 安全优先、客服转接 |
| **Dify** | 低代码 | ✅ 可视化 | ✅ 内置 | API + 插件 | ✅ 内置 | ❌ | 极低 | 非技术人员、快速验证 |
| **Coze** | 低代码 | ✅ 可视化 | ✅ 内置 | 插件市场 | ✅ 内置 | ❌ | 极低 | 消费级 Bot、社交集成 |

**② OpenAI Agents SDK 三概念（原文）**

> **Agent**：`Agent(name, instructions, tools, handoffs)`——instructions 角色指令、tools Function Calling 工具列表、handoffs 交接目标 Agent 列表。
> **Handoff**：Agent A 把对话交接给 Agent B，B 接手后继续对话，用户感知不到切换；`handoff_filters` 过滤交接时传递的消息，`on_handoff` 交接触发时的回调。
> **Guardrails**：安全护栏——`input_guardrail` 拦截用户输入（防注入、过滤敏感词），`output_guardrail` 拦截 Agent 输出（防泄密、确保合规）；拦截后可拒绝、修改、记录。

**③ Google ADK 上下文三层（原文）**

> **Session（对话层）**：管理当前对话的所有消息，**短期记忆**，对话内可见。
> **State（状态层）**：存储跨对话的持久状态，**长期记忆**，跨对话可见。
> **Instruction（指令层）**：Agent 的角色定义和行为规则，**身份锚定**，永远可见。

**④ 迁移到 LangGraph 的关键步骤（原文，八股 Q8）**

> ① Agent → Node 函数 ② Process → Edge（顺序→线性边，层级→条件边）③ Tools → ToolNode + bind_tools ④ State → TypedDict + Checkpoint。注意角色信息不要丢失，任务依赖要显式设计。

---

## 一、各框架核心抽象速查

| 框架 | 核心抽象 | 记忆/状态 | 一句话定位 |
| :--- | :--- | :--- | :--- |
| **LangGraph** | State / Node / Edge / Conditional Edge / Checkpoint | TypedDict State + Checkpoint 持久化 | 复杂工作流与状态机 |
| **AutoGen** | AssistantAgent / UserProxyAgent / GroupChatManager / ConversableAgent | 对话上下文即状态 | 对话式多 Agent 协作 |
| **CrewAI** | Agent（Role/Goal/Backstory/Tools）/ Task / Crew（Process） | 三种记忆：Short-term / Long-term / Entity；两种回调：step / task | 角色驱动的 Agent 团队 |
| **Google ADK** | Agent / Skill / Session & State / Runner / Artifact | 上下文三层：Session（短）/ State（长）/ Instruction（身份） | 编排式 · Google Cloud 生态 |
| **Spring AI** | Augmented LLM → Graph Runtime → Agent Framework | Spring 生态状态管理 | 企业级 Java |
| **OpenAI Agents SDK** | Agent / Handoff / Guardrails | context | 安全优先、客服转接 |
| **Dify** | 四大应用类型：Chatbot / Text Generator / Agent / Workflow | 内置 | 可视化 LLMOps |
| **Coze** | Bot + 插件 + 工作流 | 内置 | 零代码消费级 Bot |

### Spring AI 三层架构（原文）

| 层 | 职责 | 核心组件 |
| :--- | :--- | :--- |
| Augmented LLM | LLM + 工具 + 记忆的增强层 | ChatClient, ToolCallback, Memory |
| Graph Runtime | 工作流编排引擎 | StateGraph, Node, Edge, Checkpoint |
| Agent Framework | 高级 Agent 模式 | ReactAgent, MultiAgent, A2A |

### ADK 五大核心组件

| 组件 | 作用 |
| :--- | :--- |
| **Agent** | 封装 LLM + instruction + tools + sub_agents，可嵌套形成层级 |
| **Skill** | 把工具 + Prompt + 流程封装成可复用能力包 |
| **Session & State** | Session 跟踪对话上下文，State 存持久状态 |
| **Runner** | 管理执行生命周期：事件流、异步 I/O、错误处理 |
| **Artifact** | 产物系统：文件、图片、代码等结构化产物，支持版本管理 |

---

## 二、选型决策：没有最强，只有最合适

```
企业级 Java 项目？ ── 是 → Spring AI
        └─ 否 → Google Cloud 生态？ ── 是 → Google ADK
                    └─ 否 → 安全优先 / 需要护栏？ ── 是 → OpenAI Agents SDK
                                └─ 否 → 复杂状态机 · 多步工作流？ ── 是 → LangGraph
                                            └─ 否 → 角色分工明确的团队协作？ ── 是 → CrewAI
                                                        └─ 否 → 探索性任务 / 代码生成？ ── 是 → AutoGen
                                                                    └─ 否 → 非技术人员快速验证？ ── 是 → Dify / Coze
```

> **别把选型答成"看排行榜"**：先看**约束**（语言栈、云环境、安全合规），再看**抽象匹配**（图 / 对话 / 角色 / 编排 / 低代码）。

---

## ⚠️ 易错点

| 常见错误说法 | 正解 |
| :--- | :--- |
| AutoGen 和 CrewAI 都是"多 Agent 框架"所以差不多 | 抽象不同：**AutoGen 是对话式**（GroupChatManager 主持群聊），**CrewAI 是角色制**（Role/Goal/Backstory + Task/Crew） |
| ADK 的 Session 和 State 是一回事 | Session 是**对话层短期记忆**，State 是**跨对话长期状态**，Instruction 是身份锚定 |
| OpenAI SDK 只有 Handoff 没有安全能力 | 还有 **Guardrails**：input/output_guardrail，拦截后可拒绝/修改/记录 |
| Spring AI 只给 Java 调 LLM | 三层：Augmented LLM → Graph Runtime（StateGraph/Node/Edge/Checkpoint）→ Agent Framework（MultiAgent/A2A） |
| Dify 适合深度定制 | Dify 适合快速原型/无专职 Python/需 LLMOps；**深度定制、复杂图结构、复杂 HITL 不适合** |
| 迁移 LangGraph 只是换个 API | 要做四步映射：Agent→Node、Process→Edge、Tools→ToolNode+bind_tools、State→TypedDict+Checkpoint，且**角色信息不能丢、任务依赖要显式设计** |
| 框架自带安全机制 | LangGraph/AutoGen/CrewAI 都**⚠️ 需自建**；安全机制是 Spring AI（Spring Security）/ OpenAI SDK（Guardrails）/ Dify 内置 |

---

## 🎤 面试怎么答（口述模板）

> **问：主流 Agent 框架怎么选？**
> "我不会背排行榜，按约束和抽象选：企业级 Java 选 Spring AI（Spring Security + Spring 生态）；Google Cloud 选 ADK（A2A 协议）；安全优先、要护栏选 OpenAI Agents SDK（Guardrails）；复杂状态机、多步工作流选 LangGraph；角色分工明确的团队协作选 CrewAI；探索性任务、代码生成选 AutoGen；非技术人员快速验证选 Dify/Coze。核心是先看语言栈和云环境，再看需要的抽象——图、对话、角色还是编排。"

> **问：AutoGen 和 CrewAI 的核心区别？**
> "都是多 Agent，但抽象不同。AutoGen 是**对话式**：AssistantAgent 是专家、UserProxyAgent 是执行者/人类代理、GroupChatManager 是主持人管对话顺序/轮次/终止，Agent 通过消息协作。CrewAI 是**角色制**：Agent 用 Role/Goal/Backstory 定义身份，Task 定义任务与预期输出，Crew 把 Agent + Task 按 sequential 或 hierarchical 的 Process 组织起来，另外还有三种记忆和 step/task 回调。"

> **问：从 AutoGen/CrewAI 迁移到 LangGraph 要做什么？**
> "四步映射：Agent → Node 函数；Process → Edge（顺序的用线性边，层级的用条件边）；Tools → ToolNode + bind_tools；State → TypedDict + Checkpoint。两个坑：角色信息不要丢，任务依赖要显式设计成边/条件。"

---

## 🔗 关联

- **前置条目**：[30-多Agent系统架构](30-多Agent系统架构.md)（协作模式与通信机制）、[31-LangGraph与状态机](31-LangGraph与状态机.md)（图结构框架的代表）
- **强关联**：[33-Dify-Coze与可视化编排](33-Dify-Coze与可视化编排.md)（低代码两强）、[21-任务分类与多Agent选型](21-任务分类与多Agent选型.md)、[08-LLM选型与API范式](08-LLM选型与API范式.md)
- **开放题**：`O-71`（8 框架对比 + 选型决策树）、`O-72`（AutoGen vs CrewAI + ADK 上下文三层 + 迁移 LangGraph）
- **延伸章节**：第 20 章 Dify/Coze、第 18 章 LangGraph
