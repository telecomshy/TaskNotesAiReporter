# 规格：设置页最小方案——TaskNotes 风格三 tab + 原生 Setting 行

> **状态：已定形，待实现。** 权威出处：GitHub issue [#120](https://github.com/telecomshy/TaskNotesAiReporter/issues/120)（`ready-for-agent`）。本文件是仓库内可被 `/code-review` 直接发现的副本。
>
> 出处：2026-11-29 ~ 11-30 多轮逼问 + 原型裁决（`src/settings/prototype-settings-minimal.html`）。**取代** 声明式多级页面 A 方案；#54 继续 deferred。

## Problem Statement

设置页是插件唯一的配置入口，但当前 UI 是「原生 Setting 行 + 自绘供应商卡片/认证按钮/思考开关/模板行」的混合体：

- **模型 tab** 的供应商卡、认证按钮组、思考开关、模型行都是自绘 DOM + 自定义 CSS；和 Obsidian / TaskNotes 的设置页风格不一致，视觉上更重。
- **模板 tab** 的模板行也是自绘的；删除没有确认。
- **常规 tab** 已经是原生 `Setting` 行，这部分不需要重做。
- 之前评估过声明式设置 API（A 方案：多级 `type: 'page'` + 全局搜索可见），但层级太多、视觉不达预期；本次先做**最小方案**：保留三个 tab 和 `display()`，把模型 / 模板的自定义部分收成原生 `Setting` 行 + 原生 `Modal`。

目标：在不迁移声明式 API、不提升 `minAppVersion`、不追求全局设置搜索的前提下，把设置页做得像 TaskNotes 一样简洁一致。

## Solution

保留 `display()` 三 tab 骨架，重做为 TaskNotes 风格的扁平设置页：

- 顶部三个中性胶囊 tab：**模型 / 模板 / 常规**；每个 tab 有页面标题 + 一句说明。
- 内容全部使用原生 `Setting` 行与原生 `Modal`；行间用横线分隔，**相关配置共用一个块、块内不画线、块结束后一条线**。
- 模型：当前模型 + 思考作为一组（无内部横线）；供应商一行一个，右侧编辑；新增供应商走草稿弹窗，保存才落库；删除在行上，图标 + 确认。
- 模板：一行一个，右侧编辑 / 删除；删除图标 + 确认；右上角 `+ 新建模板`；编辑仍是原生弹窗。
- 模板编辑弹窗：名称标签 + 全宽输入框；内容标签下是高亮文字链接「可用占位符（15）」，展开后按分组显示 chip，点击插入光标处。
- 手动添加模型始终可用（预设和自定义），解决「获取模型列表」失败时没有兜底的问题。
- 不迁声明式 API（`getSettingDefinitions` 不使用），`minAppVersion` 保持 `1.12.2`，全局设置搜索可见性继续由 #54 跟踪。

## User Stories

1. 作为用户，我想看到「模型 / 模板 / 常规」三个清晰的 tab 和页面说明，以便知道自己在哪一块。
2. 作为用户，我想当前模型和思考挨在一起、中间没有横线，以便理解思考作用于当前模型。
3. 作为用户，我想供应商一行一个、右侧编辑，而不是大卡片，以便设置页像 Obsidian / TaskNotes 一样好扫。
4. 作为用户，我想供应商在弹窗里配连接与模型，以便主页面保持简单。
5. 作为用户，我想新增供应商只在点「保存」后才出现，取消不留下空供应商。
6. 作为用户，我想供应商名称不允许重复，以便分清不同供应商。
7. 作为用户，我想「获取模型列表」失败时仍能手动添加模型 ID，预设和自定义都有这个兜底。
8. 作为用户，我想预设模型由挑选框管理、自定义模型可编辑参数，且当前模型不能被删除。
9. 作为用户，我想模板行有编辑 / 删除，删除前有确认，以免误删。
10. 作为用户，我想在模板编辑器里看到全部占位符而不挤占编辑区，并能点一下插入。
11. 作为用户，我想开关 / 下拉 / 按钮都是 Obsidian 原生控件，明暗主题都正常。
12. 作为用户，我想常规设置的行为和现在一致，不想因为换皮丢配置。
13. 作为维护者，我想这次只是视觉/交互重构，不引入声明式 API 和最低版本变化，以便降低回归面。

## Implementation Decisions

1. **架构**：保留 `display()` 和现有三 tab 外壳；不实现 `getSettingDefinitions()`；`minAppVersion` 保持 `1.12.2`；发布版本 **0.12.0**（按 `docs/agents/releasing.md` 同步 `package.json` / `manifest.json` / `versions.json`）。声明式迁移继续由 #54 deferred。旧的 A 方案（`prototype-settings-redesign.html`）不再采用。

2. **三 tab 外壳**：tab 文案 **模型 / 模板 / 常规**；tab 条继续是自定义 DOM（TaskNotes 也是自定义），但改成中性胶囊：默认透明、`var(--text-muted)`；hover/active 用 `var(--background-modifier-hover)` + `var(--text-normal)`，不用 accent 填充。每个 tab 顶部有页面标题与说明：
   - 模型：`模型配置` / `选择生成报告使用的模型，配置供应商与思考。`
   - 模板：`报告模板` / `管理可复用的报告生成指令。`
   - 常规：`常规配置` / `报告输出、日期口径与界面语言。`
   - 右上角「文档 ↗」链接指向 README 的 `#setup` 章节；文案随界面语言（`文档` / `Docs`）。

3. **视觉系统**：新增作用域 CSS（仅设置页 `.tah-settings`），把 1.15 的 `setting-item` 卡片压成 TaskNotes 的扁平行：透明背景、无圆角、上下 padding、底部一条 `var(--background-modifier-border)`。分组靠**标题 + 横线 + 留白**，不用浅色底框。相关配置用一个 `.tah-related-pair` 包装：块内 `.setting-item` 不画底线，块本身画一条底线。当前模型/思考、认证方式/API 密钥都使用这个模式。明暗主题都使用 Obsidian 变量。

4. **模型 tab**：
   - 当前模型 + 思考为一个 related pair；当前模型行垂直居中，标签「当前模型」+ 右侧下拉框；思考行标签「思考」+ 原生 toggle + 能力徽标 + 测试/重测文字链接；说明「作用于当前模型。关闭可明显加快生成。」。
   - 当前模型下拉继续使用带 `<optgroup>` 的原生 `<select>`（作为 `Setting` 行的控件），因为 `DropdownComponent` 不支持分组；选项按供应商分组，失效模型标注。
   - 供应商 section 标题「供应商」+ 右侧 `+ 添加供应商` 按钮；每个供应商一行：名称、状态（已配置/未配置 · N 个模型）、右侧「编辑」按钮；自定义供应商额外一个垃圾桶图标。预设供应商没有删除图标。
   - 新增供应商：点「添加供应商」打开「新建供应商」草稿弹窗；默认名 `自定义供应商 N`（N 取未占用的最小序号）；点「保存」才调用 `addProvider` 并写入字段，取消/关闭不添加。
   - 供应商名称：trim 后大小写不敏感唯一。新增/改名命中已有名称时 Toast 提示并回退；载入时对已有重名做幂等归一化（按出现顺序追加 ` (2)`、` (3)`，不因归一化强制落盘），保证进入 UI 时名称唯一。

5. **供应商弹窗**：
   - 原生 `Modal`，单模态内两个视图：`provider`（连接 + 模型）与 `model`（模型表单），模型表单带返回箭头回到 `provider`；删除供应商是独立的确认 `Modal`，由供应商行垃圾桶触发。
   - 连接 section：
     - 自定义：供应商名称、接口方言（原生下拉）、API 地址（原生文本）、认证方式 + API 密钥 related pair（中间无横线，块后一条线；认证为「无认证」时只显示认证方式；密钥用 `SecretComponent`，沿用现有掩码/管理密钥行为）。
     - 预设：API 地址只读展示、API 密钥；不显示名称/方言/认证选择。
   - 模型 section：标题右侧固定「获取模型列表」按钮 + `+ 添加模型` 按钮；两者属于同一块。拉取失败时「添加模型」始终可用，`model.fetchFailedNoModelList` 文案改为指向该按钮。
   - 模型行：预设模型只读 + 测试（启用集仍由挑选框管理）；自定义模型测试 / 编辑 / 删除；当前模型受保护。模型表单：预设只填模型 ID；自定义填模型 ID / 上下文 / 最大输出。预设行的手动添加只追加模型 ID，不引入预设模型重命名/删除语义。
   - 供应商删除：行上垃圾桶图标 → 确认弹窗（会删模型与密钥引用）→ 删除并回退当前模型；弹窗内不再放删除。
   - 新增供应商草稿里的模型编辑只改本地草稿，最终保存时一并提交。

6. **手动添加模型（领域）**：新增 `ProviderSettings.addManualModel(providerId, modelId, params?)` 命令：
   - 预设：去重后追加到 `models`，并追加到 `modelCatalog`（避免下一次读取被标成「已失效」）；不创建 `customModels` 行；不自动改当前模型。
   - 自定义：新增一个 `customModels` 行，写入模型 ID 与可选参数；同一供应商下模型 ID 去重。
   - 该命令发布 `selectable` 通知；沿用现有「获取模型列表 → 挑选框」流程和「当前模型保护」。
   - 预设模型的重命名/删除不在本次范围；启用的预设模型仍在挑选框里取消。

7. **模板 tab**：
   - 页面标题右侧 `+ 新建模板`；一行一个模板：名称、预览、右侧「编辑」+ 垃圾桶图标；删除图标 → 确认弹窗；编辑仍用原生 `Modal`。
   - 模板编辑弹窗：`模板名称` 标签 + 全宽输入框（不加说明）；`模板内容` 标签；标签下方是高亮文字链接 `可用占位符（N）`（普通 accent 文本，不用胶囊/底框）；默认收起，展开后在标签与 textarea 之间显示按组排列的 chip；点击 chip 插入到 textarea 光标处。
   - 占位符全集（15 个，按组）：任务列表 `{{tasks}}` / `{{completedTasks}}` / `{{inProgressTasks}}` / `{{openTasks}}` / `{{cancelledTasks}}`；数量 `{{count}}` / `{{completedCount}}` / `{{inProgressCount}}` / `{{openCount}}` / `{{cancelledCount}}`；时间与范围 `{{totalTrackedTime}}` / `{{range}}` / `{{range.start}}` / `{{range.end}}` / `{{today}}`。分组标题与短标签进 i18n；代码本身语言无关。面板底部保留「无法识别的占位符会原样保留」提示。
   - 占位符插入用纯函数 `insertAtCursor(text, selectionStart, selectionEnd, code)`，单测覆盖。

8. **常规 tab**：保持现有设置项与行为（报告文件夹、报告语言、日期口径、默认区间、周一开头、界面语言），只加页面标题和 section 标题、换成扁平行样式；保留真正需要解释的说明，删掉重复说明。

9. **删除统一**：新增共享 `ConfirmModal`（标题、正文、取消、危险确认按钮）；模板行和供应商行的垃圾桶都打开它；确认后才调用删除命令。供应商删除后按现有 `removeProvider` 回退当前模型；模板删除后回到列表。

10. **CSS/模块清理**：删除仅服务于旧卡片的样式与代码：`.tah-provider-card/header/body/field`、`.tah-auth-*`、`.tah-thinking-switch`、`.tah-model-card*` 中不再使用的部分；删除 `providerCard.ts` 的卡壳/标签列（或至少移除调用），保留 `modelTabModel` / `thinkingCardModel` 的纯投影、`secretControl`、`fetchModels`、`openModelPicker`、`connectionTest`、`runAndAnnounceThinkingTest`。新增 tab 条、页面头、`.tah-related-pair`、占位符面板样式。删除前用全文搜索确认没有其它视图引用。

11. **i18n**：新增 tab 文案、页面标题/说明、section 标题、添加/编辑/删除/保存/取消、手动模型、名称重复、占位符分组与短标签、删除确认、文档链接等双语键；移除/替换旧的 `template.modalContentHint`（长段占位符说明不再内联）。中文用「模型 / 模板 / 常规」，英文用 Model / Templates / General。

12. **测试缝**：
    - 纯域：`addManualModel`（预设/自定义、去重、catalog、当前模型不变）、供应商名称唯一化（载入归一化 + `nextCustomProviderName`）、占位符插入纯函数、占位符码表完整性/双语标签。
    - 视图：沿用现有 FakeEl harness（ADR-0036），只断言视图自己决定的事（tab 切换、行文案/按钮、删除确认出现、占位符面板展开/插入后 textarea 值、禁用态）；不重复域测试。原生 `Setting` 行的外观靠手工验收。
    - 手工验收清单：见下。

## Testing Decisions

- **主接缝：`ProviderSettings` / `providerModels` 纯命令层**。新增 `addManualModel`、名称唯一化；断言不变量（当前模型不变、启用集去重、catalog 同步、删除保护）。先例：`test/providerSettings.test.ts`、`test/providerModels.test.ts`。
- **次接缝：模板占位符纯函数与码表**。`insertAtCursor` 覆盖插入/选区替换/空文本；码表覆盖 15 个 code，中英文标签键都存在。先例：`test/i18nKeys.test.ts`、`test/prompt.test.ts`。
- **视图接缝：FakeEl harness**。模型 tab 的当前模型/思考行、供应商行按钮、供应商弹窗的连接/模型行、模板行与删除确认、占位符展开与插入。只断言视图接线；不复制域断言。
- **手工验收**（无视觉测试，ADR-0036）：
  1. 三个 tab 切换、页面标题/说明、浅色/深色、窄窗；
  2. 当前模型下拉切换后思考行能力/徽标同步；强制/无思考时 toggle 禁用；
  3. 供应商编辑弹窗：名称重复被拦截；认证 + 密钥无内部分隔线；获取模型列表失败仍可手动添加；
  4. 预设手动添加模型后出现在当前模型下拉/挑选框，不被标失效；
  5. 新增供应商取消不落库、保存才出现；删除行图标 + 确认后回退当前模型；
  6. 模板新增/编辑/删除确认；占位符面板展开、全部 15 个可用、点击插入光标处；
  7. 常规设置所有既有项保存与服务失败提示不变；
  8. `npm test` / `npm run lint` / `npm run typecheck` 全绿。

## Out of Scope

- 声明式设置 API（`getSettingDefinitions`）、全局设置搜索可见性 → #54 继续 deferred。
- `minAppVersion` 提升（保持 1.12.2）与声明式 `type: 'page'` 多级页面（A 方案废弃）。
- 获取模型列表 / 挑选框的交互重做（保留现有 Modal 与流程，只改失败兜底文案）。
- 思考能力的领域行为（三态、测试、习得）不变。
- 模板占位符的语义（`{{range}}` 等）不变；只改展示与插入。
- 供应商 API 方言/认证的领域行为不变；只改连接行的布局。
- 预设模型的重命名/行内删除（仍由挑选框管理启用集）。
- 主题/字号等外观系统重做；只做设置页作用域 CSS。

## Further Notes

- 原型：`src/settings/prototype-settings-minimal.html`（最小方案，TaskNotes 风格；已按 2026-11-29 ~ 11-30 的反馈收敛）。旧 A 原型 `src/settings/prototype-settings-redesign.html` 不采用，判定后随 throwaway 分支留存。
- 形态裁决：三 tab + 页面头；当前模型/思考 related pair；供应商行 + 编辑弹窗；模板页右上角新建；占位符文字链接 + 分组面板；删除图标 + 确认。
- 关键取舍：放弃声明式 API/全局搜索，换取更小改动与更接近 TaskNotes 的原生外观；#54 记录后续迁移路径。
- 2026-11-30 用户确认「就按照当前方案实施」。
