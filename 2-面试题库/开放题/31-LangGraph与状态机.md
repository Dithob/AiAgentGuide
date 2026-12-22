# 开放题 · 31 LangGraph与状态机

> **回知识点**：[31-LangGraph与状态机](../../1-知识库/31-LangGraph与状态机.md)
> **本文件题号**：O-69, O-70　|　**2 题**　|　**最高级别**：L4
> **掌握度**：⬜ 认得　⬜ 能讲　⬜ 能讲+追问　（讲完把 ⬜ 换成 ✅）
> **用法**：不看参考答案，出声讲一遍；卡壳 → 回上面的知识点条目。
> **来源批次**：由 ch13 ~ ch28 派生（2026-12-22，32 题）

---

### O-69｜LangGraph 的五个核心概念是什么？它怎么实现 ReAct 循环？Checkpoint 支持什么、不支持什么？

- **级别**：L3　**来源**：ch18 八股 Q2/Q5 + 单选错题（手法 A+B+D）　**条目**：31

**参考回答**

> 五个核心概念：**State**（全局共享状态，TypedDict 定义，所有节点可读写）、**Node**（执行单元：函数接收 State 返回更新后的 State）、**Edge**（固定跳转）、**Conditional Edge**（根据 State 动态路由，类似 if-else）、**Checkpoint**（每个节点执行后自动保存 State 快照）。
> **ReAct 循环**：`agent` 节点调 LLM → 条件边 `should_continue` 检查最后一条消息有没有 `tool_calls` → 有就走 `tools` 节点再回 `agent`，没有就路由到 END。ReAct 的 Thought-Action-Observation 就是图里的环。
> 工程细节：messages 列表用 `Annotated[list, operator.add]` 表示**追加而非覆盖**；`MemorySaver()` 按 `thread_id` 存每步状态。
> **Checkpoint 支持**：时间旅行、人工干预、错误恢复；**不支持**：自动生成工具代码（工具要人工定义）。

**追问链**

1. → 不写 `Annotated[..., operator.add]` 会怎样？（默认覆盖——新消息替换掉旧列表）
2. → Checkpoint 和"人工干预"怎么配合？（`interrupt_before/after` 暂停在某节点等审核，再恢复）
3. → 为什么 tools 节点和 agent 节点能形成环？（图结构**允许环**——这是它区别于 DAG 链的关键）
4. → 如果 LLM 一直要调工具怎么办？（加最大步数/递归限制——Harness 层的稳定性保障，见条目 19/23）

**雷区**

- ❌ 说 Checkpoint 不支持错误恢复（**你的错题**：它支持时间旅行/人工干预/错误恢复，不支持的是自动生成工具代码）
- ❌ 说 LangGraph 只能 DAG
- ❌ 忘了追加语义（operator.add）——这是 ReAct 消息不丢的关键

---

### O-70｜LangGraph 和 LangChain Agent 怎么选？子图有什么用？HITL 三种模式怎么落地？

- **级别**：L4　**来源**：ch18 八股 Q10 + §18.4/18.5 + 对比表（手法 A+C+D）　**条目**：31

**参考回答**

> **选型一句话**：能在 10 分钟用 LangChain Agent 跑通的简单场景就用它；**但凡需要「控制力」就上 LangGraph**。
> LangChain Agent 适合：快速原型、简单单步/少步、不需要 HITL 与持久化、团队已用 LangChain 生态。
> LangGraph 适合：精细控制每一步、需要人工干预、需要并行、需要状态持久化与错误恢复、生产环境要可调试可观测、复杂工作流（子图、多 Agent）。
> **对比四框架**：LangGraph 原生有向图（环/并行）+ TypedDict State + Checkpoint + 原生 HITL；LangChain Agent 链式串行无状态；AutoGen 对话图（消息传递）；CrewAI 任务图（角色分工、HITL 支持有限）。
> **子图**三个好处：逻辑分层（主图管高层流程）、复用（同一子图可用于不同主图）、独立测试。
> **HITL 三模式**：审批（执行前等人批准）、纠正（暂停后人工修改 State 再继续）、对话（Agent 不确定时主动问人）。

**追问链**

1. → 为什么说"控制力"是选型的分水岭？（精细流程/人机协同/并行/持久化/可观测——LangChain Agent 都不擅长）
2. → 纠正模式和审批模式的区别？（审批只决定"过不过"，纠正允许人**改 State**）
3. → 子图能独立部署吗？（能单独编译、调试——主图不用关心子图内部）
4. → 并行节点写同一个 key 怎么办？（显式 reducer——默认 last-write-wins 会丢更新）

**雷区**

- ❌ 说"新项目一律上 LangGraph"（简单场景用 LangChain Agent / 更轻量的方案）
- ❌ 把 HITL 只答成"审批"（还有纠正、对话两种）
- ❌ 把子图说成"语法糖"（三层收益：分层、复用、独立测试）
