/**
 * 报告模板占位符码表与光标插入（#120）。
 *
 * 码表是模板编辑弹窗「可用占位符」面板的单一真源：分组标题与短标签只放文案键，
 * 代码本身语言无关。模板语义（`{{range}}` 等）仍归生成期（core/prompt），本模块不做解释。
 * 纯函数，无 obsidian、无 DOM。
 */

import type { TranslationKey } from "../i18n";

/** 一个可插入的占位符：代码 + 短标签文案键。 */
export interface TemplatePlaceholder {
	code: string;
	labelKey: TranslationKey;
}

/** 占位符分组：分组标题 + 组内占位符。 */
export interface TemplatePlaceholderGroup {
	titleKey: TranslationKey;
	items: readonly TemplatePlaceholder[];
}

/** 全部占位符（15 个，按「任务列表 / 数量 / 时间与范围」三组）。 */
export const TEMPLATE_PLACEHOLDER_GROUPS: readonly TemplatePlaceholderGroup[] = [
	{
		titleKey: "template.placeholderGroupTasks",
		items: [
			{ code: "{{tasks}}", labelKey: "template.placeholderTasks" },
			{ code: "{{completedTasks}}", labelKey: "template.placeholderCompletedTasks" },
			{ code: "{{inProgressTasks}}", labelKey: "template.placeholderInProgressTasks" },
			{ code: "{{openTasks}}", labelKey: "template.placeholderOpenTasks" },
			{ code: "{{cancelledTasks}}", labelKey: "template.placeholderCancelledTasks" },
		],
	},
	{
		titleKey: "template.placeholderGroupCounts",
		items: [
			{ code: "{{count}}", labelKey: "template.placeholderCount" },
			{ code: "{{completedCount}}", labelKey: "template.placeholderCompletedCount" },
			{ code: "{{inProgressCount}}", labelKey: "template.placeholderInProgressCount" },
			{ code: "{{openCount}}", labelKey: "template.placeholderOpenCount" },
			{ code: "{{cancelledCount}}", labelKey: "template.placeholderCancelledCount" },
		],
	},
	{
		titleKey: "template.placeholderGroupTime",
		items: [
			{ code: "{{totalTrackedTime}}", labelKey: "template.placeholderTotalTrackedTime" },
			{ code: "{{range}}", labelKey: "template.placeholderRange" },
			{ code: "{{range.start}}", labelKey: "template.placeholderRangeStart" },
			{ code: "{{range.end}}", labelKey: "template.placeholderRangeEnd" },
			{ code: "{{today}}", labelKey: "template.placeholderToday" },
		],
	},
];

/** 占位符总数（面板标题「可用占位符（N）」）。 */
export const TEMPLATE_PLACEHOLDER_COUNT = TEMPLATE_PLACEHOLDER_GROUPS.reduce(
	(sum, group) => sum + group.items.length,
	0
);

/** 插入结果：新文本 + 插入后的光标位置。 */
export interface InsertAtCursorResult {
	text: string;
	cursor: number;
}

/**
 * 在文本的光标 / 选区处插入一段占位符代码。
 * 选区被替换；位置越界时钳到合法范围；空文本等价于末尾插入。
 */
export function insertAtCursor(
	text: string,
	selectionStart: number,
	selectionEnd: number,
	code: string
): InsertAtCursorResult {
	const length = text.length;
	const start = Math.min(Math.max(selectionStart, 0), length);
	const end = Math.min(Math.max(selectionEnd, start), length);
	return {
		text: text.slice(0, start) + code + text.slice(end),
		cursor: start + code.length,
	};
}
