# 开放题 · 32 主流Agent框架对比

> **回知识点**：[32-主流Agent框架对比](../../1-知识库/32-主流Agent框架对比.md)
> **本文件题号**：O-71, O-72　|　**2 题**　|　**最高级别**：L4
> **掌握度**：⬜ 认得　⬜ 能讲　⬜ 能讲+追问　（讲完把 ⬜ 换成 ✅）
> **用法**：不看参考答案，出声讲一遍；卡壳 → 回上面的知识点条目。
> **来源批次**：由 ch13 ~ ch28 派生（2026-12-22，32 题）

---

### O-71｜主流 Agent 框架怎么对比选型？没有"最强"的话，选型决策树是什么？

- **级别**：L4　**来源**：ch19 框架对比表 + 选型决策树（手法 A+C+D）　**条目**：32

**参考回答**

> 选框架不是看排行榜，而是先看**约束**（语言栈、云环境、安全合规），再看**抽象匹配**（图 / 对话 / 角色 / 编排 / 低代码）。
> 一张表记 8 个：**LangGraph**（图结构 + Checkpoint，复杂工作流/状态机，安全需自建）；**AutoGen**（对话式多 Agent，代码生成/探索）；**CrewAI**（角色制，快速原型/角色协作，学习曲线低）；**Google ADK**（编排式，内置状态 + A2A，Google Cloud）；**Spring AI**（Java，Spring Security + A2A，企业级 Java）；**OpenAI Agents SDK**（Handoff + **Guardrails**，安全优先/客服转接）；**Dify**（开源 LLMOps，低代码）；**Coze**（零代码 Bot 工厂）。
> **决策树**：企业级 Java → Spring AI；Google Cloud → ADK；安全护栏优先 → OpenAI Agents SDK；复杂状态机/多步工作流 → LangGraph；角色分工团队 → CrewAI；探索性任务/代码生成 → AutoGen；非技术人员快速验证 → Dify/Coze。

**追问链**

1. → 为什么说"安全机制"这一列很关键？（LangGraph/AutoGen/CrewAI 都需自建安全，Spring AI 用 Spring Security、OpenAI SDK 有 Guardrails、Dify 内置）
2. → 状态管理哪几家常被拿来比？（LangGraph 的 TypedDict + Checkpoint 最完整，ADK 内置，Spring AI 有 StateGraph，CrewAI/AutoGen 有限）
3. → 跨框架通信谁支持？（Google ADK 支持 A2A，Spring AI 支持 A2A（Alibaba），其余多不支持）
4. → 只有 Python 团队怎么选？（LangGraph / AutoGen / CrewAI / OpenAI SDK 横评：看要图、要对话、要角色还是要护栏）

**雷区**

- ❌ 一上来就说"LangGraph 最强"（没有约束的选型都是空谈）
- ❌ 把 Dify/Coze 当成"只能做玩具"
- ❌ 记混自动生成的框架归属（AutoGen=微软对话式，CrewAI=角色制，ADK=Google，Spring AI=Java）

---

### O-72｜AutoGen 和 CrewAI 的核心抽象差在哪？ADK 上下文三层是什么？从 AutoGen/CrewAI 迁移到 LangGraph 要做什么？

- **级别**：L3　**来源**：ch19 §19.2~19.6 + 八股 Q8（手法 A+B+C）　**条目**：32

**参考回答**

> **AutoGen 是对话式**：四个角色——`AssistantAgent`（专家）、`UserProxyAgent`（执行者/人类代理）、`GroupChatManager`（主持人：管顺序/轮次/终止）、`ConversableAgent`（可对话基类）。协作靠消息。
> **CrewAI 是角色制**：`Agent`（Role / Goal / Backstory / Tools）+ `Task`（Description / Expected Output / Assigned to / Context）+ `Crew`（Agents / Tasks / Process=sequential|hierarchical / Verbose）。记忆三种：Short-term / Long-term / Entity；回调两种：step_callback / task_callback。
> **Google ADK 上下文三层**：**Session**（对话层，短期记忆，对话内可见）、**State**（状态层，跨对话长期状态）、**Instruction**（指令层，角色定义与行为规则，身份锚定，永远可见）。五组件：Agent（可嵌套 sub_agents）、Skill、Session & State、Runner、Artifact。
> **迁移 LangGraph 四步**：① Agent → Node 函数；② Process → Edge（顺序→线性边，层级→条件边）；③ Tools → ToolNode + bind_tools；④ State → TypedDict + Checkpoint。**注意角色信息不要丢，任务依赖要显式设计。**

**追问链**

1. → CrewAI 的 Step Callback 和 Task Callback 分别什么时候触发？（每步执行后 / 每个任务完成后）
2. → ADK 的 Artifact 是做什么的？（产物系统：文件/图片/代码等，支持多 Agent 传递与版本）
3. → 迁移时为什么角色信息容易丢？（Agent 的 Backstory/Goal 在 LangGraph 里要显式放进 System Prompt 或 State）
4. → OpenAI Agents SDK 的 Handoff 与 Guardrails 怎么配合？（Handoff 交接任务，Guardrails 在输入/输出两端拦截——拒绝/修改/记录）

**雷区**

- ❌ 把 AutoGen 的 GroupChatManager 说成"执行工具的人"（它是主持人，管顺序/轮次/终止）
- ❌ Session 和 State 混为一谈（短期对话 vs 跨对话长期）
- ❌ 迁移只说"改 API"（要四步映射 + 角色不丢 + 依赖显式）
