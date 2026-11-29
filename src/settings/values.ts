/**
 * 设置的**值域规则**：「何为合法设置值」的判定集中在这里。
 *
 * 其中三项由**载入与变更共用**（#46 明列）：报告语言空回退、界面语言归一、
 * 所选模板必须存在。其余（目录去空白、日期口径合法性、生成参数有限数值）
 * 是**变更侧**规则：载入刻意不套用，以免改写用户 data.json（#44 的双例外约束）。
 *
 * 附带提供不透明 id 的铸造（`makeId`）——它不是值域规则，住在这里只为避免单独建模块。
 *
 * 纯函数，无 obsidian、无 DOM。
 */

import {
	DEFAULT_SETTINGS,
	DATE_FIELDS,
	isRangePreset,
	type DateField,
	type RangePreset,
	type ReportTemplate,
} from "../types";
import type { UiLanguageSetting } from "../i18n";

/**
 * 日期口径的合法取值：来自模型层清单（`../types` 的 `DATE_FIELDS`），与自动筛选、
 * 日期范围推导、设置页文案同源（#50 的同源目标由单一真源以更强形式达成，见 #81）。
 */
export const DATE_FIELD_VALUES: readonly DateField[] = DATE_FIELDS;

/** 界面语言的合法取值。 */
export const UI_LANGUAGE_VALUES: readonly UiLanguageSetting[] = ["auto", "zh", "en"];

export function isDateField(value: unknown): value is DateField {
	return DATE_FIELD_VALUES.includes(value as DateField);
}

/** 行内唯一标识的前缀：模板 / 自定义模型行 / 自定义供应商。 */
export type IdPrefix = "tpl" | "mc" | "custom";

/**
 * 铸造一个不透明 id（模板、自定义模型配置、自定义供应商共用）。
 * 前缀区分用途，形状对上层不解释。不是值域规则，见模块头注释。
 */
export function makeId(prefix: IdPrefix): string {
	return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 模型 ID 清单（「模型清单」与挑选集共用）：去空白、去重、剔除非字符串。
 * 清单属派生数据，非法值不入清单（#87）。
 */
export function coerceModelIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const out: string[] = [];
	for (const m of value) {
		if (typeof m !== "string") continue;
		const id = m.trim();
		if (id === "" || out.includes(id)) continue;
		out.push(id);
	}
	return out;
}

// ===== 标量 =====

/** 报告输出目录：去空白（**变更侧**规则；载入保留用户既有值，含空白）。 */
export function coerceReportFolder(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

/** 报告语言：去空白；**空或纯空白回退默认语言**（载入与变更一致）。 */
export function coerceReportLanguage(value: unknown): string {
	return typeof value === "string" ? value.trim() || DEFAULT_SETTINGS.language : DEFAULT_SETTINGS.language;
}

/** 界面语言：非法值归一为 `auto`（载入与变更一致）。 */
export function coerceUiLanguage(value: unknown): UiLanguageSetting {
	return UI_LANGUAGE_VALUES.includes(value as UiLanguageSetting)
		? (value as UiLanguageSetting)
		: "auto";
}

/**
 * 「默认区间」：非法值兜底为 `week`（#118 / ADR-0037）。
 *
 * 与 `dateFields` 的载入策略刻意不同：口径集是**列表**，空数组本身是合法语义
 * （＝不按日期筛），故载入原样保留；周期是**单选枚举**，没有"无效档"可表达，
 * 兜底到默认值才不会让界面回显撒谎（下拉总得选中某项）。
 */
export function coerceRangePreset(value: unknown): RangePreset {
	return isRangePreset(value) ? value : DEFAULT_SETTINGS.defaultRangePreset;
}

/** 周起始日：非布尔视为缺省（返回 null，由调用方决定是否回退默认）。 */
export function coerceWeekStartsOnMonday(value: unknown): boolean | null {
	return typeof value === "boolean" ? value : null;
}

/** 生成参数：非有限数值视为缺省（返回 null）。**变更侧**规则，载入不套用。 */
export function coerceFiniteNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// ===== 集合 =====

/**
 * 日期口径：保留合法项并去重（变更侧规则；载入原样保留）。
 * **空数组是合法值**（= 自动筛选关闭），不得被回退成默认——这是 #46 的用户可见修正。
 * 非数组返回 `null`，表示「数据里没有这一项」，由调用方回退默认。
 */
export function coerceDateFields(value: unknown): DateField[] | null {
	if (!Array.isArray(value)) return null;
	const out: DateField[] = [];
	for (const item of value) {
		if (isDateField(item) && !out.includes(item)) out.push(item);
	}
	return out;
}

/** 单个模板的值域：必须有字符串 name 与 content。 */
export function coerceTemplate(value: unknown): ReportTemplate | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as { id?: unknown; name?: unknown; content?: unknown };
	if (typeof raw.name !== "string" || typeof raw.content !== "string") return null;
	return {
		id: typeof raw.id === "string" ? raw.id : makeId("tpl"),
		name: raw.name,
		content: raw.content,
	};
}

/** 模板列表：逐个按值域过滤。非数组返回 `null`（数据里没有这一项）。 */
export function coerceTemplates(value: unknown): ReportTemplate[] | null {
	if (!Array.isArray(value)) return null;
	const out: ReportTemplate[] = [];
	for (const item of value) {
		const template = coerceTemplate(item);
		if (template) out.push(template);
	}
	return out;
}

/**
 * 所选模板 id：**仅当模板存在时保留**，否则回退为空串（= 不选模板，极简模式）。
 * 载入与变更一致——这是「删除模板后 selectedTemplateId 悬空」的不变式归属（见 #33 / ADR-0012）。
 */
export function coerceSelectedTemplateId(templates: ReportTemplate[], value: unknown): string {
	if (typeof value !== "string" || value === "") return "";
	return templates.some((t) => t.id === value) ? value : "";
}
