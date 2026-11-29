/**
 * 「选择任务」会话：筛选结果与报告集合的唯一真源。
 *
 * 读侧唯一入口 `frame()`——一帧一问：每次现算返回整帧（左栏行与标记、计数、
 * 空态原因、右栏报告集合、筛选摘要），筛选摘要含**本次口径集**（#118）。
 * 状态经具名转移推进（#118 新增 `toggleDateField` / `resetDateFields`）；无操作转移返回同一引用，
 * 调用方以此跳过重绘。
 * 筛选（切 Tab / 改区间 / 改查询 / 改日期口径）只改变左栏呈现，绝不修改报告集合。
 * 加入、加入全部可见、移除、清空是仅有的集合转移。
 * 无 DOM、无 obsidian，可在 Node 单元测试。决策见 ADR-0023 / ADR-0037。
 *
 * 日期口径是**双层取值**（#118 / ADR-0037）：`defaultDateFields` 是打开时注入的
 * 设置默认集、生命周期内恒定，`dateFields` 是本次覆盖；`resetDateFields` 只复位后者。
 * 口径集为空 = 不按日期筛、列出全部（仍排除 archived）——核心 `filterTasksByDateRange`
 * 保持「命中任一」的纯语义，不引入「空集=全过」的隐式契约。
 * 按时间页区间恒有值：会话不再接受「清除」，`no-range` 空态因此**不可达**（分支保留但标注）。
 */

import {
	filterTasksByDateRange,
	filterTasksByTitleQuery,
	parseTitleQuery,
	type TitleQuery,
} from "../core/filter";
import { filterTasksByStatusClasses, type StatusFilterClass } from "../core/status";
import type { DateField, DateRange, StatusDefinition, TaskInfo } from "../types";

export type SelectionTab = "time" | "title";

/** 左栏为空的原因：未选区间（#118 起不可达，保留分支供读）/ 无命中；全部已加入不算空态。 */
export type LeftEmptyReason = "no-range" | "no-match" | null;

/** 当前筛选区间的来源：快捷周期 / 自定义日历。按时间页区间恒有值，没有「无来源」。 */
export type RangeSource = "preset" | "custom";

/**
 * 改变筛选区间的一次动作；来源随之确定，调用方无需再单独记录。
 * #118 起删除 `clear`：区间恒有值，选「自定义」只是把来源切到日历并保留当前区间。
 */
export type RangePick =
	| { kind: "preset"; range: DateRange }
	| { kind: "custom"; range: DateRange }
	| { kind: "open-custom" };

/** 左栏一行的标记：可加入（可点）/ 已加入（留在原位，惰性带标记）。 */
export type RowState = "addable" | "joined";

/** 一帧一问的完整答案：画什么、数多少、空不空、右栏是什么、筛选区回显什么。 */
export interface SelectionFrame {
	/** 左栏：筛选结果（含已加入行），任务快照顺序。 */
	left: {
		rows: Array<{ task: TaskInfo; state: RowState }>;
		/** 空态原因；null ⟺ 有筛选结果（全部已加入不算空态）。 */
		empty: LeftEmptyReason;
	};
	counts: {
		/** 筛选结果条数 = left.rows.length */
		matching: number;
		/** 可加入条数 = rows 中 state === "addable" 的条数 */
		addable: number;
		/** 已加入条数 = right.rows.length */
		joined: number;
		/**
		 * 「状态筛选」（ADR-0021）：选中任一档后被藏起的「未知」任务数——
		 * 「另有 N 条状态未知的任务未显示」提示条的数据；全不选恒 0。
		 */
		unknownHidden: number;
	};
	/** 右栏：报告集合，按加入顺序。不受当前筛选影响。 */
	right: { rows: TaskInfo[] };
	filter: {
		tab: SelectionTab;
		/** 标题查询原文（搜索框回显、清空按钮显隐）。 */
		query: string;
		/** 标题查询解析（关键字 / 标签 / 上下文）。 */
		parsedQuery: TitleQuery;
		/** 筛选区间：任务列表与区间文字共用的真源。 */
		range: DateRange | null;
		/** 区间来源：preset → 周期下拉回显预设；custom → 下拉回显「自定义」。 */
		rangeSource: RangeSource;
		/** 日历初值：仅 custom 来源回填；周期预设从不预选日历。 */
		calendarSeed: DateRange | null;
		/**
		 * 状态筛选的选中档（状态归类的四档投影，ADR-0021 / ADR-0027）：chips 的按下态回显。
		 * 多选、档间 OR；全不选＝不过滤。
		 */
		statusClasses: readonly StatusFilterClass[];
		/**
		 * 本次日期口径集（#118）：时间页口径胶囊的按下态回显。
		 * 空集 = 不按日期筛、列出全部任务；复位目标不在帧内，见视图持有的设置默认集。
		 */
		dateFields: readonly DateField[];
	};
}

// ===== 不透明句柄 =====

declare const sessionState: unique symbol;

/** 会话句柄：不透明。调用方只经转移推进、经 `frame` 读取，不读写其内部。 */
export interface SelectionSession {
	readonly [sessionState]: unknown;
}

/**
 * 内部状态。`tasks` / `defaultDateFields` / `statuses` 是打开弹窗时注入、生命周期内恒定的输入
 * （口径默认集来自设置、状态目录与报告生成同一来源，见 ADR-0021 / ADR-0037）。
 * `joined` 保持加入顺序，供右栏与生成共用。
 *
 * 不变式（内部保证，缝外不可见）：`rangeSource` 恒为 preset / custom，区间恒有值；
 * 区间只由 `chooseRange` 改变；状态筛选只由 `toggleStatusClass` 改变；
 * 日期口径只由 `toggleDateField` / `resetDateFields` 改变。
 */
interface SessionState {
	tasks: TaskInfo[];
	joined: Map<string, TaskInfo>;
	tab: SelectionTab;
	/**
	 * 区间恒有值（#118）。类型保留 `null` 只为让 `no-range` 空态分支与其文案仍有可读的
	 * 归宿；会话不再产生该状态（`clear` 动作已删除）。
	 */
	range: DateRange | null;
	rangeSource: RangeSource;
	query: string;
	/** 本次口径集（打开时取自注入的默认集，可临时改）。 */
	dateFields: readonly DateField[];
	/** 注入的默认口径集：「恢复默认口径」的目标，生命周期内不变。 */
	defaultDateFields: readonly DateField[];
	statuses: readonly StatusDefinition[];
	/** 状态筛选的选中档：多选，档间 OR；全不选＝不过滤。 */
	statusFilter: readonly StatusFilterClass[];
}

function stateOf(session: SelectionSession): SessionState {
	return session as unknown as SessionState;
}

function sessionOf(state: SessionState): SelectionSession {
	return state as unknown as SelectionSession;
}

/** 打开「选择任务」时的注入输入：任务快照、默入口径集、初始区间与状态目录。 */
export interface SelectionSessionInput {
	tasks: TaskInfo[];
	/** 本次口径初值（已值域收口）；同一组值也是「恢复默认口径」的目标。 */
	dateFields: readonly DateField[];
	/** 本次筛选区间初值（来自设置的「默认区间」；按时间页恒有值）。 */
	range: DateRange;
	statuses: readonly StatusDefinition[];
}

/**
 * 构造初始会话：时间页、on injected range、空查询、状态筛选全不选、报告集合为空。
 * `statuses` 是状态目录（与报告生成同一来源），供状态筛选按「状态归类」判定。
 */
export function createSelectionSession(input: SelectionSessionInput): SelectionSession {
	return sessionOf({
		tasks: [...input.tasks],
		joined: new Map(),
		tab: "time",
		range: input.range,
		rangeSource: "preset",
		query: "",
		dateFields: [...input.dateFields],
		defaultDateFields: [...input.dateFields],
		statuses: input.statuses,
		statusFilter: [],
	});
}

// ===== 唯一读入口 =====

/** 一帧一问：每次现算（无缓存），返回全新数组；同一状态多次投影恒等。 */
export function frame(session: SelectionSession): SelectionFrame {
	const state = stateOf(session);
	const parsed = parseTitleQuery(state.query);

	// 筛选结果：
	// - 时间页：口径集为空 = 不按日期筛、列出全部（仍排除 archived，ADR-0037）；
	//   有口径时命中任一即纳入；区间恒有值（`no-range` 分支不可达，见 SessionState 注释）。
	// - 标题页：恒筛选（空查询 = 全部非归档）。
	const matching =
		state.tab === "time"
			? state.dateFields.length === 0
				? state.tasks.filter((task) => !task.archived)
				: state.range
					? filterTasksByDateRange(state.tasks, state.range, state.dateFields)
					: []
			: filterTasksByTitleQuery(state.tasks, parsed);

	// 状态筛选在区间 / 查询之上收窄（三维叠加为 AND，ADR-0021）：档间 OR、全不选不过滤，
	// 选中任一档时「未知」被排除并计数（提示条）。
	let visible = matching;
	let unknownHidden = 0;
	if (state.statusFilter.length > 0) {
		const projection = filterTasksByStatusClasses(matching, state.statusFilter, state.statuses);
		visible = projection.matching;
		unknownHidden = projection.unknownHidden;
	}

	const rows: SelectionFrame["left"]["rows"] = visible.map((task) => ({
		task,
		state: state.joined.has(task.id) ? "joined" : "addable",
	}));
	const addable = rows.filter((row) => row.state === "addable").length;

	let empty: LeftEmptyReason = null;
	// #118 起区间恒有值：`no-range` 分支保留但不可达（删除 `clear` 转移）。
	if (state.tab === "time" && state.range === null) empty = "no-range";
	else if (visible.length === 0) empty = "no-match";

	return {
		left: { rows, empty },
		counts: {
			matching: rows.length,
			addable,
			joined: state.joined.size,
			unknownHidden,
		},
		right: { rows: Array.from(state.joined.values()) },
		filter: {
			tab: state.tab,
			query: state.query,
			parsedQuery: parsed,
			range: state.range,
			rangeSource: state.rangeSource,
			calendarSeed: state.rangeSource === "custom" ? state.range : null,
			statusClasses: state.statusFilter,
			dateFields: state.dateFields,
		},
	};
}

// ===== 具名转移 =====

/** 切换 Tab：只改呈现，不改变报告集合与筛选区间。同页签为无操作。 */
export function switchTab(session: SelectionSession, tab: SelectionTab): SelectionSession {
	const state = stateOf(session);
	if (state.tab === tab) return session;
	return sessionOf({ ...state, tab });
}

/**
 * 改变筛选区间。来源随动作确定，区间恒有值：
 * 周期设 preset；日历选日期设 custom；打开自定义只把来源切到 custom、保留当前区间
 * 作为日历初值（#118：不再有「清除区间」）。
 */
export function chooseRange(session: SelectionSession, pick: RangePick): SelectionSession {
	const state = stateOf(session);
	switch (pick.kind) {
		case "preset":
			return sessionOf({ ...state, range: pick.range, rangeSource: "preset" });
		case "custom":
			return sessionOf({ ...state, range: pick.range, rangeSource: "custom" });
		case "open-custom":
			if (state.rangeSource === "custom") return session;
			return sessionOf({ ...state, rangeSource: "custom" });
	}
}

/**
 * 切换本次日期口径的一个字段（#118 / ADR-0037）：已选则取消，未选则追加。
 * 只改左栏呈现；不改变报告集合、区间、状态筛选与标题查询。
 */
export function toggleDateField(session: SelectionSession, field: DateField): SelectionSession {
	const state = stateOf(session);
	const dateFields = state.dateFields.includes(field)
		? state.dateFields.filter((selected) => selected !== field)
		: [...state.dateFields, field];
	return sessionOf({ ...state, dateFields });
}

/**
 * 复位本次日期口径到注入的默认集（#118）：只复位口径，**不动区间**。
 * 当前集与默认集等价（按集合而非顺序）时返回同一引用。
 */
export function resetDateFields(session: SelectionSession): SelectionSession {
	const state = stateOf(session);
	if (sameDateFieldSet(state.dateFields, state.defaultDateFields)) return session;
	return sessionOf({ ...state, dateFields: [...state.defaultDateFields] });
}

/** 两个口径集是否等价：口径只关「选中哪些」，与追加顺序无关（复位判据与视图回显共用）。 */
export function sameDateFieldSet(a: readonly DateField[], b: readonly DateField[]): boolean {
	return a.length === b.length && a.every((field) => b.includes(field));
}

/** 改标题查询：只改呈现，不改变报告集合。同查询串为无操作。 */
export function setQuery(session: SelectionSession, query: string): SelectionSession {
	const state = stateOf(session);
	if (state.query === query) return session;
	return sessionOf({ ...state, query });
}

/**
 * 切换状态筛选的一个档位（#75 / ADR-0021）：已选则取消，未选则选中。
 * 唯一改状态筛选的转移：只改左栏呈现，不改变报告集合与其它筛选维度。
 */
export function toggleStatusClass(
	session: SelectionSession,
	cls: StatusFilterClass
): SelectionSession {
	const state = stateOf(session);
	const statusFilter = state.statusFilter.includes(cls)
		? state.statusFilter.filter((selected) => selected !== cls)
		: [...state.statusFilter, cls];
	return sessionOf({ ...state, statusFilter });
}

/** 加入单个任务；已在报告集合中则无操作。 */
export function addTask(session: SelectionSession, task: TaskInfo): SelectionSession {
	const state = stateOf(session);
	if (state.joined.has(task.id)) return session;
	const joined = new Map(state.joined);
	joined.set(task.id, task);
	return sessionOf({ ...state, joined });
}

/** 加入当前筛选结果中的全部可加入任务；无可加入则无操作。 */
export function addAllAddable(session: SelectionSession): SelectionSession {
	const state = stateOf(session);
	const addable = frame(session)
		.left.rows.filter((row) => row.state === "addable")
		.map((row) => row.task);
	if (addable.length === 0) return session;
	const joined = new Map(state.joined);
	for (const task of addable) joined.set(task.id, task);
	return sessionOf({ ...state, joined });
}

/** 从报告集合移除单个任务；不存在则无操作。 */
export function removeTask(session: SelectionSession, id: string): SelectionSession {
	const state = stateOf(session);
	if (!state.joined.has(id)) return session;
	const joined = new Map(state.joined);
	joined.delete(id);
	return sessionOf({ ...state, joined });
}

/** 清空报告集合；已空则无操作。 */
export function clearJoined(session: SelectionSession): SelectionSession {
	const state = stateOf(session);
	if (state.joined.size === 0) return session;
	return sessionOf({ ...state, joined: new Map() });
}
