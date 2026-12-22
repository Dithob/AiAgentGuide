# 第19章 主流 Agent 框架对比

> **来源**：<https://ai-agent-guide.xiaofuge.cn/> → 第 19 章
> **记录日期**：2026-12-17　|　**重要度**：★★★　|　**掌握度**：

---

## 📌 记号约定（记录区专用）

| 记号 | 含义 | 整理阶段我会怎么处理 |
| :--- | :--- | :--- |
| `==……==` | **加强学习标记**——这个知识点要加深 | 知识库加「🔆 强化延伸」+ 派生测验题 |
| `~~A~~ B` | 我选了 A（错），正确答案是 B | 记进面试题库错题表 → 写「错题根治」→ 进测验错题池 |
| 原文摘录 | 我认为重要的原文，**原样贴** | 保真收录进知识库「📌 你的原文记录」，不改写 |
| `> 疑问：……` | 我自己想到的问题 | 知识库「❓ 你的疑问解答」正面回答 + 配自测题 |

---

## 🗺️ 一句话地图

> 2~3 句话说清本章主线：解决什么问题、和上一章什么关系、学完能回答什么。
> 目的是两个月后翻回来 5 秒想起整章。

---


## 📖 正文记录

> 直接从教程**原样摘录**你认为重要的表格、代码、段落。别改写、别总结——改写留给整理阶段。

# 第 19 章 主流 Agent 框架对比

| 框架           | 语言   | 多 Agent  | 状态管理      | 工具集成         | 安全机制          | 跨框架通信       | 学习曲线          | 适用场景                |
| :------------- | :----- | :-------- | :------------ | :--------------- | :---------------- | :--------------- | :---------------- | :---------------------- |
| **LangGraph**  | Python | ✅ 图结构  | ✅ 持久化      | LangChain 生态   | ⚠️ 需自建          | ❌                | 中                | 复杂工作流、状态机      |
| **AutoGen**    | Python | ✅ 对话式  | ⚠️ 有限        | 自定义           | ⚠️ 需自建          | ❌                | 中                | 多 Agent 对话、代码生成 |
| **CrewAI**     | Python | ✅ 角色制  | ⚠️ 有限        | 丰富             | ⚠️ 需自建          | ❌                | 低                | 快速原型、角色协作      |
| **Google ADK** | Python | ✅ 编排式  | ✅ 内置        | Google 生态      | ⚠️ LLM 自约束      | ✅ A2A 协议       | 中                | Google Cloud 集成       |
| **Spring AI**  | Java   | ⚠️ 有限    | ✅ Spring 生态 | Spring Bean      | ✅ Spring Security | ✅ A2A（Alibaba） | 低（Java 开发者） | 企业级 Java 项目        |
| **OpenAI SDK** | Python | ✅ Handoff | ⚠️ context     | Function Calling | ✅ Guardrails      | ❌                | 低                | 安全优先、客服转接      |
| **Dify**       | 低代码 | ✅ 可视化  | ✅ 内置        | API + 插件       | ✅ 内置            | ❌                | 极低              | 非技术人员、快速验证    |
| **Coze**       | 低代码 | ✅ 可视化  | ✅ 内置        | 插件市场         | ✅ 内置            | ❌                | 极低              | 消费级 Bot、社交集成    |

### AutoGen：对话式多 Agent 框架



**AssistantAgent**

通用 AI 助手。有 System Prompt 定义角色，可调用 LLM。是团队中的"专家"。

**UserProxyAgent**

人类代理。可以执行代码、调用工具、或把消息转发给真实人类。是"执行者"。

**GroupChatManager**

群聊管理器。管理多个 Agent 的对话顺序、轮次限制和终止条件。是"主持人"。

**ConversableAgent**

可对话 Agent 的基类。支持自定义对话逻辑、工具调用和回复条件。

### CrewAI：角色驱动的 Agent 团队

| 核心模块          | 属性字段        | 示例内容                  | 含义说明              |
| :---------------- | :-------------- | :------------------------ | :-------------------- |
| **Agent（角色）** | Role            | 研究员                    | 角色定位              |
|                   | Goal            | 找到最准确的信息          | 核心目标              |
|                   | Backstory       | 10年研究经验...           | 背景设定              |
|                   | Tools           | [search, analyze]         | 可用工具列表          |
| **Task（任务）**  | Description     | 调研XX框架                | 任务具体描述          |
|                   | Expected Output | 一份报告                  | 预期输出成果          |
|                   | Assigned to     | researcher                | 指派给哪个角色        |
|                   | Context         | [前序任务]                | 依赖的上下文/前序任务 |
| **Crew（团队）**  | Agents          | [研究员, 写手, 审核员]    | 团队成员列表          |
|                   | Tasks           | [调研, 写报告, 审核]      | 团队任务列表          |
|                   | Process         | sequential / hierarchical | 执行流程（顺序/层级） |
|                   | Verbose         | true                      | 是否输出详细日志      |

CrewAI 提供了两项重要的工程特性：**记忆系统**让 Agent 能记住过去的交互，**回调机制**让外部系统可以监控 Agent 的执行过程。

| 🧠 **记忆系统**                                               | 📡 **回调机制**                                               |
| :----------------------------------------------------------- | :----------------------------------------------------------- |
| CrewAI 支持三种记忆类型：  **Short-term Memory:** 当前任务执行过程中的上下文，自动管理。  **Long-term Memory:** 跨任务/跨 Crew 的持久记忆，存储到外部数据库。  **Entity Memory:** 关于特定实体（人物、公司等）的结构化信息。   **配置方式:** Crew(memory=True) 启用记忆，自动使用 Embedding 存储和检索。 | CrewAI 支持 Step Callback 和 Task Callback：  **step_callback:** 每一步执行后触发，用于日志记录、进度追踪。  **task_callback:** 每个任务完成后触发，用于结果处理、通知推送。    **配置方式:** Agent(step_callback=log_step, task_callback=notify) |

### Google ADK：编排式 Agent 开发

🏗️ ADK 的五大核心组件

**1. Agent**

核心执行单元。封装了 LLM、指令（instruction）、工具（tools）和子 Agent（sub_agents）。一个 Agent 可以嵌套子 Agent，形成层级结构。

**2. Skill**

技能工厂。将工具+Prompt+流程封装成可复用的能力包。Skill 可被任何 Agent 引用，实现能力共享。

**3. Session & State**

会话管理。Session 跟踪对话上下文，State 存储持久状态。支持跨会话记忆和状态恢复。

**4. Runner**

运行器。管理 Agent 的执行生命周期，包括事件流（Event Stream）、异步 I/O 和错误处理。

**5. Artifact**

产物系统。Agent 生成的文件、图片、代码等结构化产物。支持多 Agent 之间的产物传递和版本管理。

##### 🧠 ADK 上下文管理三层架构

**Session（对话层）**

管理当前对话的所有消息。**短期记忆**，对话内可见。

**State（状态层）**

存储跨对话的持久状态。**长期记忆**，跨对话可见。

**Instruction（指令层）**

Agent 的角色定义和行为规则。**身份锚定**，永远可见。

### Spring AI：Java 生态的 Agent 框架

📐 三层架构详解

| 层              | 职责                      | 核心组件                           |
| :-------------- | :------------------------ | :--------------------------------- |
| Augmented LLM   | LLM + 工具 + 记忆的增强层 | ChatClient, ToolCallback, Memory   |
| Graph Runtime   | 工作流编排引擎            | StateGraph, Node, Edge, Checkpoint |
| Agent Framework | 高级 Agent 模式           | ReactAgent, MultiAgent, A2A        |

### 选型决策树

```mermaid
flowchart TD
    Start(["你的场景是?"]) --> Q1{"企业级 Java 项目?"}

    Q1 -- 是 --> R1["Spring AI"]
    Q1 -- 否 --> Q2{"Google Cloud 生态?"}

    Q2 -- 是 --> R2["Google ADK"]
    Q2 -- 否 --> Q3{"安全优先：需要护栏?"}

    Q3 -- 是 --> R3["OpenAI Agents SDK"]
    Q3 -- 否 --> Q4{"复杂状态机：多步工作流?"}

    Q4 -- 是 --> R4["LangGraph"]
    Q4 -- 否 --> Q5{"角色分工明确的团队协作?"}

    Q5 -- 是 --> R5["CrewAI"]
    Q5 -- 否 --> Q6{"探索性任务：代码生成?"}

    Q6 -- 是 --> R6["AutoGen"]
    Q6 -- 否 --> Q7{"非技术人员：快速验证?"}

    Q7 -- 是 --> R7["Dify / Coze"]
    Q7 -- 否 --> R8["其他/需进一步评估"]

    %% 样式定义
    classDef startNode fill:#e1f5fe,stroke:#0288d1,stroke-width:2px,color:#000;
    classDef decision fill:#fff3e0,stroke:#f57c00,stroke-width:1.5px,color:#000;
    classDef result fill:#e8f5e9,stroke:#388e3c,stroke-width:1.5px,color:#000;

    class Start startNode;
    class Q1,Q2,Q3,Q4,Q5,Q6,Q7 decision;
    class R1,R2,R3,R4,R5,R6,R7,R8 result;
```

### OpenAI Agents SDK：安全优先的 Agent 框架

🏗️ OpenAI Agents SDK 三大核心概念

**1. Agent**

定义推理单元：`Agent(name, instructions, tools, handoffs)`。

**instructions**：角色指令（类似 system_prompt）
**tools**：Function Calling 工具列表
**handoffs**：交接目标 Agent 列表

**2. Handoff**

Agent 间的交接机制——Agent A 把对话**交接给 Agent B**，B 接手后继续对话，用户感知不到切换。

**handoff_filters**：过滤交接时传递的消息
**on_handoff**：交接触发时的回调函数

**3. Guardrails**

安全护栏——输入/输出拦截机制。

**input_guardrail**：拦截用户输入（防注入、过滤敏感词）
**output_guardrail**：拦截 Agent 输出（防泄密、确保合规）
拦截后可：拒绝、修改、记录

---

## 🔑 八股卡

> 教程自带的「📋 八股总结」「📋 补充八股题」原文，**整段贴进来**。

Q8: 从 AutoGen/CrewAI 迁移到 LangGraph 的关键步骤？

① Agent → Node 函数 ② Process → Edge（顺序→线性边，层级→条件边）③ Tools → ToolNode + bind_tools ④ State → TypedDict + Checkpoint。注意角色信息不要丢失，任务依赖要显式设计。

---

## 🧩 面试题（原题 + 我的答案）

> **只记做错的题**，对的不用抄。
> 记法：`~~X~~ Y` = 我选 X（错），正确答案是 Y。

（本章暂无错题）

---

## ❓ 疑问 / 待查

> 汇总本章没解决的疑问（正文里就地标过的，这里可再列一次，方便统一解决）。

- [ ] （本章暂无）

---

## 🔗 关联

- **前置**：
- **后续**：
