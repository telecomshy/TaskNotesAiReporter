/**
 * 「模型配置」Tab 的纯投影（#100 / #120）：
 * 领域规则——供应商行的名称 / 状态 / 计数、当前模型下拉的分组与孤儿判定——
 * 收进纯函数；modelTab.ts 只剩渲染接线（provider 对象留在视图侧，供模态框 /
 * 命令 / 模型测试请求使用）。
 *
 * 纯函数，无 DOM、无 obsidian。初始帧 `activeModelInfo()` 只调一次（renderModelTab 顶部），
 * 结果传投影；selectable 变更后的目标化重绘在独立帧重读顶卡。
 */

import type { ModelProvider } from "../types";
import { PRESET_NAME_KEYS, type Translator } from "../i18n";
import { enabledModels, isModelStale } from "./providerModels";
import { isConfigured, isSelectable, type ActiveModelInfo, type ProviderStateRead } from "./providerSettings";

// ===== 供应商行投影 =====

/** 供应商行：名称 / 已配置 / 可删除 / 模型计数（#120：一行一个，右侧编辑）。 */
export interface ProviderRowModel {
	name: string;
	configured: boolean;
	/** 删除仅自定义供应商有（预设没有垃圾桶图标）。 */
	deletable: boolean;
	/** 启用模型数（状态行「已配置 · N 个模型」）。 */
	count: number;
}

/** 单张供应商行的投影：展示名按界面语言本地化，计数直接取启用集。 */
export function providerRowModel(provider: ModelProvider, t: Translator): ProviderRowModel {
	return {
		name: displayName(provider, t),
		configured: isConfigured(provider),
		deletable: provider.type === "custom",
		count: enabledModels(provider).length,
	};
}

/** 供应商显示名：登记过双语的预设按界面语言呈现，其余（含自定义）沿用持久化 `name`。 */
function displayName(provider: ModelProvider, t: Translator): string {
	if (provider.type !== "preset") return provider.name;
	const key = PRESET_NAME_KEYS[provider.id];
	return key ? t(key) : provider.name;
}

// ===== 当前模型卡投影 =====

/** 「选择模型」下拉的一个选项；`label` 已含「已失效」后缀（文案在 view-model 组装，视图只画 DOM）。 */
export interface ActiveModelOption {
	/** `providerId::model`。 */
	value: string;
	label: string;
	stale: boolean;
}

/** 下拉按 selectable 供应商分组的一组选项。 */
export interface ActiveModelOptionGroup {
	providerId: string;
	providerName: string;
	models: ActiveModelOption[];
}

/** 「选择模型」卡的投影。 */
export interface ActiveModelCardModel {
	/** 按 selectable 供应商分组；空＝无可选来源（视图显示 noModels）。 */
	options: ActiveModelOptionGroup[];
	/** 当前 `providerId::model`；无当前模型为空串（下拉留空）。 */
	selected: string;
	/** 当前模型不在 options（供应商已不可选等）：视图据此补占位 option（裁决 7）。 */
	orphan: boolean;
	/** 本帧唯一一次读面的原样携带（思考控件组合留给 thinkingCardModel）。 */
	info: ActiveModelInfo;
}

/** 「选择模型」卡的投影：分组选项 ＋ 当前值 ＋ 孤儿判定。 */
export function activeModelCardModel(
	state: ProviderStateRead,
	info: ActiveModelInfo,
	t: Translator
): ActiveModelCardModel {
	const options = state.providers.filter(isSelectable).map((provider) => ({
		providerId: provider.id,
		providerName: provider.name,
		models: enabledModels(provider).map((model) => ({
			value: `${provider.id}::${model}`,
			label: isModelStale(provider, model) ? `${model} · ${t("model.staleBadge")}` : model,
			stale: isModelStale(provider, model),
		})),
	}));
	const selected = info.model === "" ? "" : `${info.providerId}::${info.model}`;
	const inOptions = options.some((group) => group.models.some((o) => o.value === selected));
	return {
		options,
		selected,
		// 孤儿＝有当前模型但不在选项里；无当前模型不算孤儿（下拉留空即可）
		orphan: info.model !== "" && !inOptions,
		info,
	};
}
