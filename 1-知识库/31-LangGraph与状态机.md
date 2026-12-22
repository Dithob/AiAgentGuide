# 31 · LangGraph 与状态机

> **来源**：ch18　|　**整理**：2026-12-22　|　**最后核对**：2026-12-22
> **标签**：#LangGraph #状态机 #Checkpoint #HITL #子图　|　**关联**：30（多 Agent 架构）、19（ReAct）、32（框架对比）
> **定位**：把 Agent 循环画成**有向图 + 全局状态**——本篇讲 LangGraph 的五个核心概念、ReAct 循环怎么变成图、Checkpoint 的三项能力、子图与人机协同三模式，以及和 LangChain Agent / AutoGen / CrewAI 的对比。

## ⚡ TL;DR（先看这三行，下面正文是参考资料）

- **一句话**：LangGraph = **State（全局状态）+ Node（执行函数）+ Edge（边）+ Conditional Edge（动态路由）+ Checkpoint（自动快照）**——用图结构表达 ReAct 循环，换来可控、可观测、可恢复。
- **三要点**：①ReAct 循环在图里就是 `agent → 条件边 → tools → agent → … → END`，`should_continue` 检查最后一条消息有没有 `tool_calls`；②`Annotated[list, operator.add]` 让 messages **追加而非覆盖**；③**Checkpoint** 支持时间旅行 / 人工干预 / 错误恢复，**不支持自动生成工具代码**。
- **追问**：为什么用 LangGraph 而不是 LangChain Agent？子图解决什么问题？HITL 三种模式怎么落地？（→ [O-69, O-70](../2-面试题库/开放题/31-LangGraph与状态机.md)）

---

## 🎯 30 秒结论

1. **五个核心概念**：**State**（全局共享状态，TypedDict 定义，节点可读写）、**Node**（执行单元：接收 State → 返回更新后的 State）、**Edge**（固定跳转）、**Conditional Edge**（根据 State 动态路由，类似 if-else）、**Checkpoint**（每步自动保存 State 快照）。
2. **Checkpoint 三大能力**：时间旅行（回到任意检查点）、人工干预（暂停等人审核后继续）、错误恢复（从失败点重试）——**不支持"自动生成工具代码"**。
3. **ReAct 图循环**：`agent → should_continue（看最后一条消息有无 tool_calls）→ tools → agent → … → END`；`MemorySaver()` 按 `thread_id` 存每步状态。
4. **对比四框架**：LangGraph 原生有向图（允许环/并行）+ 全局 State + 原生 HITL + 持久化；LangChain Agent 只能链式串行；AutoGen 对话图（消息传递）；CrewAI 任务图（角色分工）。
5. **子图**：把一组节点封装成独立子图作为主图的一个节点——逻辑分层、可复用、可独立测试。
6. **HITL 三种模式**：**审批**（执行前等人批准）、**纠正**（暂停后人工修改 State 再继续）、**对话**（Agent 不确定时主动问人）。
7. **选型一句话**：10 分钟能跑通的简单场景用 LangChain Agent；**但凡需要"控制力"（精细流程/人机协同/并行/状态持久化/可观测）就上 LangGraph**。

---

## 📌 你的原文记录

> 来源：`0-记录区/ch18-LangGraph 与状态机.md`。**保真收录，不改写。**

**① 五个核心概念（原文）**

> **1. State（状态）**：全局状态对象，所有节点共享。用 TypedDict 定义，包含消息历史、中间结果等。每个节点可以读写 State。
> **2. Node（节点）**：图中的执行单元。每个节点是一个函数，接收 State，返回更新后的 State。节点 = 一步操作。
> **3. Edge（边）**：节点之间的连接。普通边 = 固定跳转；条件边 = 根据 State 动态决定下一个节点。
> **4. Conditional Edge（条件边）**：根据当前 State 动态路由。类似 if-else。
> **5. Checkpoint（检查点）**：每个节点执行后自动保存 State 快照。支持时间旅行、人工干预、错误恢复。

**② LangGraph 如何实现 ReAct 循环（原文，八股 Q5）**

> ① agent 节点（调用 LLM 推理）② tools 节点（执行工具）③ 条件边 `should_continue`：检查最后一条消息有无 `tool_calls` ④ `agent → (条件) → tools → agent → …` 形成循环 ⑤ 当 LLM 不再要求调用工具时，条件边路由到 END，循环结束。
> ReAct 的 Thought-Action-Observation 循环在 LangGraph 中体现为图中的环（cycle）。

**③ 选型决策标准（原文，八股 Q10）**

> **选 LangChain Agent 的场景**：① 快速原型验证 ② 简单的单步或少步 Agent ③ 不需要人工干预和状态持久化 ④ 团队已用 LangChain 生态。
> **选 LangGraph 的场景**：① 需要精细控制每一步流程 ② 需要人工干预（审批、纠正、对话）③ 需要并行执行多个节点 ④ 需要状态持久化和错误恢复 ⑤ 生产环境需要可调试性和可观测性 ⑥ 复杂工作流（子图、多 Agent 协作）。
> **一句话标准**：能用 LangChain Agent 在 10 分钟跑通的简单场景就用它，但凡需要「控制力」就上 LangGraph。

**④ 子图与人机协同（原文）**

> **子图**：把一组相关节点封装成一个独立子图，再作为单个节点嵌入主图。三个好处：逻辑分层（主图只关心高层流程）、复用性（同一子图可在不同主图复用）、独立测试。
> **HITL 三种模式**：审批模式（执行前等人批准）、纠正模式（暂停后人工修改 State 再继续）、对话模式（Agent 遇到不确定时主动向人提问）。

---

## 一、五个概念一张图

```
          ┌───────────────────────────┐
          │  State（全局状态 · TypedDict） │  所有节点共享，可读写
          └─────────────┬─────────────┘
                        │
     ┌──────────┐   Edge   ┌──────────┐
     │  agent   │─────────▶│  tools   │
     │ (Node)   │◀─────────│ (Node)   │
     └────┬─────┘  条件边   └──────────┘
          │ should_continue：最后一条消息有 tool_calls ?
          ├── 有 → tools → 回到 agent（循环）
          └── 无 → END
   每一步执行后 → Checkpoint（State 快照，按 thread_id 存）
```

### LangGraph vs 其他框架（原文表）

| 对比维度 | LangGraph | LangChain Agent | AutoGen | CrewAI |
| :--- | :--- | :--- | :--- | :--- |
| 图结构支持 | 原生有向图，支持环和并行 | 无图结构，链式调用 | 对话图，消息传递 | 任务图，角色分工串联 |
| 状态管理 | TypedDict 全局 State + Checkpoint | 仅消息历史，无持久状态 | 对话上下文即状态 | 任务结果传递，无统一 State |
| 人在循环（HITL） | 原生支持，`interrupt_before/after` | 不支持 | 支持，`human_reply` 消息 | 有限支持，需自定义 |
| 并行执行 | 支持，多节点可并行触发 | 不支持，严格串行 | 支持，多 Agent 并行对话 | 有限支持 |
| 适用场景 | 复杂生产级 Agent、精细控制 | 快速原型、简单链式任务 | 多 Agent 对话协作、研究探索 | 角色扮演型团队协作、SOP 驱动 |

---

## 二、Checkpoint：把"状态"变成可回放的资产

| 能力 | 说明 | 工程价值 |
| :--- | :--- | :--- |
| **时间旅行** | 回到任意检查点重新执行 | 调试、重放、对比不同分支 |
| **人工干预** | 暂停在某节点，等人审批后继续 | HITL：审批 / 纠正 / 对话三模式 |
| **错误恢复** | 从失败点重试 | 长流程不用从头来 |
| ⚠️ **不支持** | 自动生成工具代码 | 工具必须由人定义 |

### 三个实现细节

1. **State 定义**：`Annotated[list, operator.add]` 表示 messages 列表用"**追加**"而非"覆盖"语义——新消息追加到列表，不替换旧消息。
2. **条件边**：`should_continue` 检查最后一条消息是否包含 `tool_calls`：有 → 路由到 tools 节点，无 → END。
3. **Checkpointer**：`MemorySaver()` 保存每步状态，通过 `thread_id` 回到任意检查点，支持人工干预。

---

## 三、子图与人机协同

### 子图的三个好处

| 好处 | 说明 |
| :--- | :--- |
| **逻辑分层** | 主图只关心高层流程，子图处理细节——可读性、可维护性提升 |
| **复用性** | 同一个子图可嵌入不同主图 |
| **独立测试** | 子图可单独编译、调试，不影响主图 |

### HITL 三种模式

| 模式 | 时机 | 做法 |
| :--- | :--- | :--- |
| **审批模式** | 执行前 | 暂停等人工批准（`interrupt_before`）再继续 |
| **纠正模式** | 暂态后 | 人工**修改 State** 再恢复执行 |
| **对话模式** | 不确定时 | Agent **主动向人提问**，拿到回答后继续 |

---

## 🔆 错题根治：Checkpoint 不支持"自动生成工具代码"

> **你的错题**：单选「LangGraph 的 Checkpoint 机制不支持以下哪个功能？」你选了 ~~D（错误恢复）~~，正确答案 **C（自动生成工具代码）**。
> 错因：把 Checkpoint 的"状态快照"想窄了——只记得它用来恢复，忘了它还支持时间旅行和人工干预；而"自动生成工具代码"不是状态管理能力，工具需要**人工定义**。

| Checkpoint 支持 | Checkpoint 不支持 |
| :--- | :--- |
| 时间旅行（回到任意检查点） | 自动生成工具代码（这是 LLM/代码生成的事，不是 Checkpoint） |
| 人工干预（暂停等审核） | — |
| 错误恢复（从失败点重试） | — |

> 记忆句：**Checkpoint 管"状态"，不管"造工具"**。

---

## ⚠️ 易错点

| 常见错误说法 | 正解 |
| :--- | :--- |
| LangGraph 只能画 DAG | 支持**环**、条件边、分支与并行 |
| State 默认每次覆盖整个 messages | `Annotated[list, operator.add]` 才是**追加**语义，不写 reducer 默认覆盖 |
| Checkpoint 只用来错误恢复 | 三能力：时间旅行 + 人工干预 + 错误恢复；**不**自动生成工具代码 |
| 并行改同 key 不会丢更新 | 默认 last-write-wins，需要显式 reducer |
| Human-in-the-Loop 只有审批一种模式 | 三种：审批 / 纠正（改 State）/ 对话（反问人） |
| 子图只是语法糖 | 三层收益：逻辑分层 / 复用 / 独立测试 |
| 所有项目都该上 LangGraph | 10 分钟能跑通的简单场景用 LangChain Agent 就够；需要"控制力"才上 LangGraph |

---

## 🎤 面试怎么答（口述模板）

> **问：LangGraph 的五个核心概念是什么？**
> "State、Node、Edge、Conditional Edge、Checkpoint。State 是 TypedDict 定义的全局共享状态，节点都能读写；Node 是执行单元，一个函数接收 State 返回更新后的 State；Edge 是固定跳转；Conditional Edge 按 State 动态路由，像 if-else；Checkpoint 每步自动保存 State 快照，支持时间旅行、人工干预和错误恢复。"

> **问：LangGraph 怎么实现 ReAct 循环？**
> "两个节点加一条条件边：agent 节点调 LLM 推理，tools 节点执行工具；条件边 `should_continue` 检查最后一条消息有没有 `tool_calls`——有就路由到 tools，再回到 agent；没有就路由到 END。这样就形成了 agent → tools → agent 的环，也就是 ReAct 的 Thought-Action-Observation 循环。messages 用 `Annotated[list, operator.add]` 做追加语义，`MemorySaver` 按 thread_id 存状态。"

> **问：项目选型时 LangGraph 和 LangChain Agent 怎么选？**
> "一句话：10 分钟能跑通的简单场景用 LangChain Agent，**但凡需要控制力就上 LangGraph**。具体来说，需要精细控制每一步、需要人工干预（审批/纠正/对话）、需要并行、需要状态持久化和错误恢复、需要可调试可观测、或者复杂工作流（子图、多 Agent）——这些都用 LangGraph。LangChain Agent 只适合快速原型、简单单步/少步、不需要 HITL 和持久化、且团队已经在用 LangChain 生态。"

---

## 🔗 关联

- **前置条目**：[19-ReAct循环与推理范式家族](19-ReAct循环与推理范式家族.md)（ReAct 循环本身）、[30-多Agent系统架构](30-多Agent系统架构.md)（图结构作为通信机制）
- **强关联**：[32-主流Agent框架对比](32-主流Agent框架对比.md)（AutoGen/CrewAI/ADK 等横向对比）、[26-FunctionCalling与工具设计](26-FunctionCalling与工具设计.md)（interrupt_before + HITL 做高危确认）
- **开放题**：`O-69`（五概念 + ReAct 图循环 + Checkpoint 三能力）、`O-70`（选型对比 + 子图 + HITL 三模式）
- **延伸章节**：第 17 章多 Agent 系统架构、第 19 章主流 Agent 框架对比
