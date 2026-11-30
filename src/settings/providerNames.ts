/**
 * 供应商显示名的唯一化规则（#120）：trim 后大小写不敏感唯一。
 *
 * 纯函数，无 obsidian、无 DOM。改名 / 新增命中已有名称时视图提示并回退；
 * 载入侧对存量重名做幂等归一化（按出现顺序追加 ` (2)`、` (3)`），不因归一化强制落盘。
 */

import type { ModelProvider } from "../types";

/** 新自定义供应商的默认名称：作为持久化数据，保持语言无关。 */
export const DEFAULT_CUSTOM_PROVIDER_NAME = "自定义供应商";

/** 名称比较键：去空白、大小写不敏感。 */
export function providerNameKey(name: string): string {
	return name.trim().toLowerCase();
}

/** 名称是否已被其它供应商占用（`exceptId` 用于改名时排除自己）。 */
export function isProviderNameTaken(
	providers: readonly ModelProvider[],
	name: string,
	exceptId?: string
): boolean {
	const key = providerNameKey(name);
	if (key === "") return false;
	return providers.some(
		(provider) => provider.id !== exceptId && providerNameKey(provider.name) === key
	);
}

/** 下一个未占用的默认自定义供应商名称：`自定义供应商 N`，N 取最小正序号。 */
export function nextCustomProviderName(providers: readonly ModelProvider[]): string {
	const used = new Set(providers.map((provider) => providerNameKey(provider.name)));
	let index = 1;
	while (used.has(providerNameKey(`${DEFAULT_CUSTOM_PROVIDER_NAME} ${index}`))) index += 1;
	return `${DEFAULT_CUSTOM_PROVIDER_NAME} ${index}`;
}

/**
 * 把一组供应商的名称归一为唯一（就地改写）。只处理空名与重名：
 * 按出现顺序保留第一个，后续重名追加 ` (2)`、` (3)`；名字原本唯一且非空时原样保留
 * （载入不改写既有数据）。幂等：第二次调用不再改变任何名称。
 */
export function uniquifyProviderNames(providers: ModelProvider[]): void {
	const used = new Set<string>();
	for (const provider of providers) {
		const base = provider.name.trim() || DEFAULT_CUSTOM_PROVIDER_NAME;
		let name = provider.name.trim() === "" ? base : provider.name;
		if (used.has(providerNameKey(name))) {
			let suffix = 2;
			do {
				name = `${base} (${suffix})`;
				suffix += 1;
			} while (used.has(providerNameKey(name)));
		}
		used.add(providerNameKey(name));
		provider.name = name;
	}
}
