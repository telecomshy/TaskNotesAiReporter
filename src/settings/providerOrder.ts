/**
 * 供应商显示顺序（#120 后续）：内置预设在前，自定义在后；OpenAI、Anthropic 置于最前。
 *
 * 纯函数，无 obsidian、无 DOM。载入时用 `orderProvidersInPlace` 把内存里的供应商数组
 * 归一到这套规范顺序（不单独强制落盘）；新增自定义供应商仍追加到末尾。
 * 设置页供应商行、当前模型下拉分组、删除当前供应商后的回退因此共用同一顺序。
 */

import type { ModelProvider } from "../types";

/** 置顶的两个内置预设（顺序即显示顺序）。 */
const FRONT_PRESET_IDS = ["openai", "anthropic"] as const;

/** 返回按规范顺序排列的新数组：置顶预设 → 其它预设（原相对顺序）→ 自定义（原相对顺序）。 */
export function orderedProviders(providers: readonly ModelProvider[]): ModelProvider[] {
	const frontIds = new Set<string>(FRONT_PRESET_IDS);
	const front = FRONT_PRESET_IDS.flatMap((id) =>
		providers.filter((provider) => provider.type === "preset" && provider.id === id)
	);
	const otherPresets = providers.filter(
		(provider) => provider.type === "preset" && !frontIds.has(provider.id)
	);
	const custom = providers.filter((provider) => provider.type === "custom");
	return [...front, ...otherPresets, ...custom];
}

/** 就地把供应商数组排成规范顺序（保持对象引用不变）。 */
export function orderProvidersInPlace(providers: ModelProvider[]): void {
	const ordered = orderedProviders(providers);
	providers.splice(0, providers.length, ...ordered);
}
