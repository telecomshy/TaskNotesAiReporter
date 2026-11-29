import { test } from "node:test";
import assert from "node:assert/strict";
import {
	addAllAddable,
	addTask,
	chooseRange,
	clearJoined,
	createSelectionSession,
	frame,
	removeTask,
	resetDateFields,
	setQuery,
	switchTab,
	toggleDateField,
	toggleStatusClass,
	type SelectionFrame,
	type SelectionSession,
} from "../src/ui/selectionSession";
import { makeTask } from "./fakes/task";
import { createTaskRepository } from "../src/tasks/repository";
import type { DateField, DateRange, StatusDefinition, TaskInfo } from "../src/types";

const dateFields: DateField[] = ["due"];

const a = makeTask({ id: "a", title: "Alpha", due: "2024-03-05", tags: ["work"] });
const b = makeTask({ id: "b", title: "Beta", due: "2024-03-10", tags: ["home"], contexts: ["home"] });
const c = makeTask({ id: "c", title: "Gamma", due: "2024-04-01", tags: ["work/proj"] });
const tasks = [a, b, c];

const march: DateRange = { start: "2024-03-01", end: "2024-03-31" };
const april: DateRange = { start: "2024-04-01", end: "2024-04-30" };
const may: DateRange = { start: "2024-05-01", end: "2024-05-31" };

/** 状态目录（#75）：a/b/c 均为 open → 待办；状态筛选用例另有专属任务集。 */
const statusCatalog: StatusDefinition[] = [
	{ value: "open", statusClass: "todo" },
	{ value: "in-progress", statusClass: "in-progress" },
	{ value: "done", statusClass: "completed" },
];

/** 打开「选择任务」：注入任务、默认口径集、默认区间与状态目录（#118 后区间恒有值）。 */
function newSession(
	over: {
		tasks?: TaskInfo[];
		dateFields?: readonly DateField[];
		range?: DateRange;
		statuses?: readonly StatusDefinition[];
	} = {}
): SelectionSession {
	return createSelectionSession({
		tasks: over.tasks ?? tasks,
		dateFields: over.dateFields ?? dateFields,
		range: over.range ?? march,
		statuses: over.statuses ?? statusCatalog,
	});
}

/** 快捷周期按钮的效果：区间来自预设。 */
function preset(session: SelectionSession, range: DateRange): SelectionSession {
	return chooseRange(session, { kind: "preset", range });
}

function custom(session: SelectionSession, range: DateRange): SelectionSession {
	return chooseRange(session, { kind: "custom", range });
}

function rowIds(f: SelectionFrame): string[] {
	return f.left.rows.map((row) => row.task.id);
}

function addableIds(f: SelectionFrame): string[] {
	return f.left.rows.filter((row) => row.state === "addable").map((row) => row.task.id);
}

function joinedIds(f: SelectionFrame): string[] {
	return f.right.rows.map((task) => task.id);
}

/** 帧内一致性：行 ↔ 计数 ↔ 空态互洽。 */
function assertFrameConsistent(f: SelectionFrame): void {
	assert.equal(f.counts.matching, f.left.rows.length);
	assert.equal(f.counts.addable, f.left.rows.filter((row) => row.state === "addable").length);
	assert.equal(f.counts.joined, f.right.rows.length);
	// 全不选 = 不过滤：没有任务被状态筛选藏起
	if (f.filter.statusClasses.length === 0) assert.equal(f.counts.unknownHidden, 0);
	assert.equal(f.left.empty === null, f.left.rows.length > 0);
}

test("初值：帧呈现时间页、注入的默认区间与口径、空报告集合", () => {
	const f = frame(newSession());
	assert.equal(f.filter.tab, "time");
	assert.deepEqual(f.filter.range, march);
	assert.equal(f.filter.rangeSource, "preset");
	assert.equal(f.filter.calendarSeed, null);
	assert.equal(f.filter.query, "");
	assert.deepEqual(f.filter.parsedQuery, { keywords: [], tags: [], contexts: [] });
	assert.deepEqual(f.filter.dateFields, ["due"]);
	assert.deepEqual(rowIds(f), ["a", "b"]);
	assert.equal(f.left.empty, null);
	assert.deepEqual(f.counts, { matching: 2, addable: 2, joined: 0, unknownHidden: 0 });
	assert.deepEqual(f.right.rows, []);
	assertFrameConsistent(f);
});

test("时间筛选：命中区间任务，行标记区分可加入与已加入", () => {
	let session = newSession();
	let f = frame(session);
	assert.deepEqual(rowIds(f), ["a", "b"]);
	assert.deepEqual(addableIds(f), ["a", "b"]);
	assertFrameConsistent(f);

	session = addTask(session, a);
	f = frame(session);
	assert.deepEqual(rowIds(f), ["a", "b"]);
	assert.deepEqual(f.left.rows.map((row) => row.state), ["joined", "addable"]);
	assert.deepEqual(joinedIds(f), ["a"]);
	assertFrameConsistent(f);
});

test("标题筛选：关键字、标签、上下文", () => {
	const base = switchTab(newSession(), "title");
	assert.deepEqual(addableIds(frame(base)), ["a", "b", "c"]);
	assert.deepEqual(addableIds(frame(setQuery(base, "beta"))), ["b"]);
	assert.deepEqual(addableIds(frame(setQuery(base, "#work"))), ["a", "c"]);
	assert.deepEqual(addableIds(frame(setQuery(base, "@home"))), ["b"]);
});

test("加入：按加入顺序进入右栏，已加入行留在原位；重复加入无副作用", () => {
	let session = switchTab(newSession(), "title");
	session = addTask(session, c);
	session = addTask(session, a);
	const f = frame(session);
	assert.deepEqual(joinedIds(f), ["c", "a"]);
	assert.deepEqual(addableIds(f), ["b"]);
	assert.deepEqual(rowIds(f), ["a", "b", "c"]);
	assert.deepEqual(f.left.rows.map((row) => row.state), ["joined", "addable", "joined"]);
	assertFrameConsistent(f);

	const again = addTask(session, c);
	assert.equal(again, session);
	assert.deepEqual(joinedIds(frame(again)), ["c", "a"]);
});

test("加入全部可见：只加入当前筛选结果中的可加入任务，按筛选顺序追加", () => {
	let session = switchTab(newSession(), "title");
	session = setQuery(session, "#work");
	assert.deepEqual(addableIds(frame(session)), ["a", "c"]);

	session = addAllAddable(session);
	assert.deepEqual(joinedIds(frame(session)), ["a", "c"]);
	assert.deepEqual(addableIds(frame(session)), []);

	// 换查询后只出现新的可加入任务；全选不会重复加入已有任务
	session = setQuery(session, "");
	assert.deepEqual(addableIds(frame(session)), ["b"]);
	session = addAllAddable(session);
	assert.deepEqual(joinedIds(frame(session)), ["a", "c", "b"]);
	assertFrameConsistent(frame(session));
});

test("移除与清空：只作用于报告集合", () => {
	let session = switchTab(newSession(), "title");
	session = addTask(addTask(session, a), b);
	session = removeTask(session, a.id);
	assert.deepEqual(joinedIds(frame(session)), ["b"]);
	assert.deepEqual(addableIds(frame(session)), ["a", "c"]);

	session = clearJoined(session);
	assert.deepEqual(joinedIds(frame(session)), []);
	assert.deepEqual(addableIds(frame(session)), ["a", "b", "c"]);
	assertFrameConsistent(frame(session));
});

test("筛选转移不改变报告集合：切 Tab / 改区间 / 改查询 / 改口径", () => {
	let session = newSession();
	session = addTask(session, a);
	assert.deepEqual(joinedIds(frame(session)), ["a"]);

	session = switchTab(session, "title");
	assert.deepEqual(joinedIds(frame(session)), ["a"]);

	session = setQuery(session, "beta");
	assert.deepEqual(joinedIds(frame(session)), ["a"]);
	assert.deepEqual(addableIds(frame(session)), ["b"]);

	session = switchTab(session, "time");
	session = preset(session, april);
	assert.deepEqual(joinedIds(frame(session)), ["a"]);
	assert.deepEqual(addableIds(frame(session)), ["c"]);

	session = preset(session, may);
	assert.deepEqual(joinedIds(frame(session)), ["a"]);
	assert.deepEqual(addableIds(frame(session)), []);

	session = toggleDateField(session, "due");
	assert.deepEqual(joinedIds(frame(session)), ["a"]);
	assert.deepEqual(addableIds(frame(session)), ["b", "c"]);
});

test("空态原因：无命中；全部已加入不算空态", () => {
	let session = newSession({ range: may });
	assert.equal(frame(session).left.empty, "no-match");

	session = preset(session, april);
	assert.equal(frame(session).left.empty, null);
	session = addAllAddable(session);
	const f = frame(session);
	assert.equal(f.left.empty, null);
	assert.deepEqual(rowIds(f), ["c"]);
	assert.deepEqual(addableIds(f), []);
	assertFrameConsistent(f);

	const title = setQuery(switchTab(newSession(), "title"), "zzz");
	assert.equal(frame(title).left.empty, "no-match");

	const titleAll = switchTab(newSession(), "title");
	assert.equal(frame(titleAll).left.empty, null);
	const joinedTitleAll = addAllAddable(titleAll);
	const f2 = frame(joinedTitleAll);
	assert.equal(f2.left.empty, null);
	assert.deepEqual(rowIds(f2), ["a", "b", "c"]);
	assert.deepEqual(f2.left.rows.map((row) => row.state), ["joined", "joined", "joined"]);
	assert.deepEqual(addableIds(f2), []);
	assertFrameConsistent(f2);
});

test("归档任务不进入筛选结果", () => {
	const archived = makeTask({ id: "z", title: "Archived", due: "2024-03-15", archived: true });
	const session = newSession({ tasks: [a, archived] });
	const f = frame(session);
	assert.deepEqual(rowIds(f), ["a"]);
	assert.deepEqual(addableIds(f), ["a"]);
});

test("标题查询解析经帧回显", () => {
	const session = setQuery(newSession(), "#work @home alpha");
	assert.deepEqual(frame(session).filter.parsedQuery, {
		keywords: ["alpha"],
		tags: ["work"],
		contexts: ["home"],
	});
	assert.equal(frame(session).filter.query, "#work @home alpha");
	assert.deepEqual(frame(setQuery(session, "   ")).filter.parsedQuery, {
		keywords: [],
		tags: [],
		contexts: [],
	});
	assert.deepEqual(frame(setQuery(session, "#")).filter.parsedQuery, {
		keywords: [],
		tags: [],
		contexts: [],
	});
});

// ===== 筛选区间与来源（经帧回显） =====

test("周期快捷：区间生效、来源为 preset，日历初值为空", () => {
	const f = frame(preset(newSession(), april));
	assert.equal(f.filter.rangeSource, "preset");
	assert.deepEqual(f.filter.range, april);
	assert.equal(f.filter.calendarSeed, null);
	assert.deepEqual(addableIds(f), ["c"]);
});

test("#118 区间恒有值：打开自定义只切来源、保留当前区间与左栏任务", () => {
	const session = chooseRange(preset(newSession(), march), { kind: "open-custom" });
	const f = frame(session);
	assert.deepEqual(f.filter.range, march);
	assert.equal(f.filter.rangeSource, "custom");
	assert.deepEqual(f.filter.calendarSeed, march);
	assert.deepEqual(rowIds(f), ["a", "b"]);
	assert.equal(f.left.empty, null);
	assertFrameConsistent(f);
});

test("回归：自定义区间重开时保留区间与左栏任务", () => {
	const session = chooseRange(custom(newSession(), march), { kind: "open-custom" });
	const f = frame(session);
	assert.deepEqual(f.filter.range, march);
	assert.equal(f.filter.rangeSource, "custom");
	assert.deepEqual(f.filter.calendarSeed, march);
	assert.deepEqual(rowIds(f), ["a", "b"]);
});

test("自定义选日期：来源为 custom、日历回填；单日区间原样保留", () => {
	const day: DateRange = { start: "2024-03-05", end: "2024-03-05" };
	const session = custom(newSession(), day);
	const f = frame(session);
	assert.equal(f.filter.rangeSource, "custom");
	assert.deepEqual(f.filter.range, day);
	assert.deepEqual(f.filter.calendarSeed, day);
	assert.deepEqual(rowIds(f), ["a"]);

	const f2 = frame(custom(session, march));
	assert.equal(f2.filter.rangeSource, "custom");
	assert.deepEqual(f2.filter.calendarSeed, march);
});

test("其他转移不改变区间与来源：切 Tab / 改查询 / 加入 / 移除 / 清空 / 改口径", () => {
	let session = custom(newSession(), march);
	session = switchTab(session, "title");
	session = setQuery(session, "alpha");
	session = addTask(session, a);
	session = addAllAddable(session);
	session = removeTask(session, a.id);
	session = clearJoined(session);
	session = toggleDateField(session, "due");
	session = resetDateFields(session);

	const f = frame(session);
	assert.equal(f.filter.rangeSource, "custom");
	assert.deepEqual(f.filter.range, march);
	assert.deepEqual(f.filter.calendarSeed, march);
});

test("不变式：区间恒有值、来源恒为 preset / custom；日历仅 custom 回填", () => {
	const initial = newSession();
	const cases: SelectionSession[] = [
		initial,
		preset(initial, march),
		custom(initial, march),
		chooseRange(initial, { kind: "open-custom" }),
		chooseRange(preset(initial, march), { kind: "open-custom" }),
		chooseRange(custom(initial, march), { kind: "open-custom" }),
	];
	for (const session of cases) {
		const f = frame(session);
		assert.notEqual(f.filter.range, null);
		assert.ok(f.filter.rangeSource === "preset" || f.filter.rangeSource === "custom");
		assert.equal(f.filter.calendarSeed !== null, f.filter.rangeSource === "custom");
		assertFrameConsistent(f);
	}
});

test("无操作转移返回同一引用", () => {
	const initial = newSession();
	assert.equal(switchTab(initial, "time"), initial);
	assert.equal(setQuery(initial, ""), initial);
	const customOpen = chooseRange(initial, { kind: "open-custom" });
	assert.equal(chooseRange(customOpen, { kind: "open-custom" }), customOpen);
	const noMatch = preset(initial, may);
	assert.equal(addAllAddable(noMatch), noMatch);
	assert.equal(removeTask(initial, "missing"), initial);
	assert.equal(clearJoined(initial), initial);
	assert.equal(resetDateFields(initial), initial);

	const joined = addTask(initial, a);
	assert.equal(addTask(joined, a), joined);
	assert.equal(removeTask(joined, "missing"), joined);
	const emptied = removeTask(joined, a.id);
	assert.equal(clearJoined(emptied), emptied);

	const all = addAllAddable(switchTab(initial, "title"));
	assert.equal(addAllAddable(all), all);

	const customS = custom(initial, march);
	assert.equal(chooseRange(customS, { kind: "open-custom" }), customS);
});

// ===== 日期口径（#118 / ADR-0037） =====

const modifiedOnly = makeTask({ id: "m", title: "Modified only", dateModified: "2024-03-12" });
const createdOnly = makeTask({ id: "n", title: "Created only", dateCreated: "2024-03-13" });
const noDates = makeTask({ id: "x", title: "No dates" });
const archivedNoDates = makeTask({ id: "x2", title: "Archived", archived: true });

test("日期口径：打开时用默认集过滤；切换口径即时收窄 / 放开", () => {
	let session = newSession({ tasks: [modifiedOnly, createdOnly], dateFields: ["due"] });
	// 两个任务都没有 due：默认口径下一条都不命中
	assert.deepEqual(rowIds(frame(session)), []);

	session = toggleDateField(session, "dateModified");
	assert.deepEqual(frame(session).filter.dateFields, ["due", "dateModified"]);
	assert.deepEqual(rowIds(frame(session)), ["m"]);

	session = toggleDateField(session, "due");
	assert.deepEqual(frame(session).filter.dateFields, ["dateModified"]);
	assert.deepEqual(rowIds(frame(session)), ["m"]);
	assertFrameConsistent(frame(session));
});

test("口径全关：不按日期筛、列出全部非归档任务（核心过滤函数语义不变）", () => {
	const allTasks = [modifiedOnly, createdOnly, noDates, archivedNoDates];
	let session = newSession({ tasks: allTasks, dateFields: ["dateModified"] });
	assert.deepEqual(rowIds(frame(session)), ["m"]);

	session = toggleDateField(session, "dateModified");
	const f = frame(session);
	assert.deepEqual(f.filter.dateFields, []);
	assert.deepEqual(rowIds(f), ["m", "n", "x"]);
	assert.equal(f.left.empty, null);
	assert.deepEqual(addableIds(f), ["m", "n", "x"]);
	assertFrameConsistent(f);
});

test("口径为空时「加入全部」与计数跟随全量；状态筛选仍可叠加", () => {
	let session = newSession({
		tasks: [
			makeTask({ id: "todo", status: "open", due: "2024-03-05" }),
			makeTask({ id: "done", status: "done", due: "2024-03-06" }),
			makeTask({ id: "unknown", status: "mystery", due: "2024-03-07" }),
		],
		dateFields: ["due"],
	});
	// 先按区间 + 状态 AND：无状态选中时三条都可见
	session = toggleDateField(session, "due"); // 清空口径 → 列出全部
	session = toggleStatusClass(session, "todo");
	let f = frame(session);
	assert.deepEqual(rowIds(f), ["todo"]);
	assert.deepEqual(f.filter.dateFields, []);
	assert.equal(f.counts.unknownHidden, 1);

	session = addAllAddable(session);
	f = frame(session);
	assert.deepEqual(joinedIds(f), ["todo"]);
	assert.deepEqual(f.filter.dateFields, []);
	assert.equal(f.counts.addable, 0);
	assertFrameConsistent(f);
});

test("切页签保留口径；口径与标题查询互不干扰", () => {
	let session = toggleDateField(newSession(), "due");
	assert.deepEqual(frame(session).filter.dateFields, []);

	session = switchTab(session, "title");
	assert.deepEqual(frame(session).filter.dateFields, []);
	session = setQuery(session, "alpha");
	assert.deepEqual(frame(session).filter.dateFields, []);

	session = switchTab(session, "time");
	assert.deepEqual(frame(session).filter.dateFields, []);
	assert.deepEqual(rowIds(frame(session)), ["a", "b", "c"]);

	// 回到默认集：标题查询仍在，但左栏回到时间页的区间口径
	session = resetDateFields(session);
	const f = frame(session);
	assert.deepEqual(f.filter.dateFields, ["due"]);
	assert.deepEqual(f.filter.range, march);
	assert.equal(f.filter.query, "alpha");
	assert.deepEqual(rowIds(f), ["a", "b"]);
});

test("恢复默认口径：只在偏离默认时生效；只复位口径、不动区间与报告集合", () => {
	let session = toggleDateField(preset(newSession(), april), "due");
	session = toggleDateField(session, "dateModified");
	session = addTask(session, a);
	assert.deepEqual(frame(session).filter.dateFields, ["dateModified"]);
	assertFrameConsistent(frame(session));

	const before = frame(session);
	session = resetDateFields(session);
	const after = frame(session);
	assert.deepEqual(after.filter.dateFields, ["due"]);
	assert.deepEqual(after.filter.range, april);
	assert.equal(after.filter.rangeSource, "preset");
	assert.deepEqual(joinedIds(after), ["a"]);
	assert.deepEqual(joinedIds(before), ["a"]);

	// 已在默认集：无操作（同一引用）
	assert.equal(resetDateFields(session), session);
});

test("恢复默认口径按集合判等：顺序不同也算已回到默认", () => {
	let session = newSession({ dateFields: ["due", "scheduled"] });
	session = toggleDateField(session, "due");
	session = toggleDateField(session, "scheduled");
	session = toggleDateField(session, "scheduled");
	session = toggleDateField(session, "due");
	assert.deepEqual(frame(session).filter.dateFields, ["scheduled", "due"]);
	assert.equal(resetDateFields(session), session);
});

test("注入的口径集原样作为默认（含空集）；空集也允许「恢复默认」为无操作", () => {
	const session = newSession({ dateFields: [] });
	assert.deepEqual(frame(session).filter.dateFields, []);
	assert.equal(resetDateFields(session), session);
	assert.deepEqual(rowIds(frame(session)), ["a", "b", "c"]);
});

test("TaskNotes 5 归一后的任务进入标题页（兼容验收链）", async () => {
	// v5 形状：path 有、id 缺。归一后必须能在选择会话的标题页命中。
	const repo = createTaskRepository({
		listTasks: async () => [
			{
				path: "TaskNotes/Tasks/写周报.md",
				title: "写周报",
				status: "open",
				priority: "normal",
				archived: false,
			},
		],
		readNote: async () => null,
	});
	const loaded = (await repo.list()) ?? [];
	const session = switchTab(newSession({ tasks: loaded }), "title");
	assert.equal(frame(session).left.rows[0]?.task.title, "写周报");
});
