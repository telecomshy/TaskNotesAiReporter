/**
 * 「模型配置」Tab 的纯投影测试（#100 / #120）：
 * 供应商行的名称 / 状态 / 计数 / 可删除，以及当前模型下拉的分组、孤儿三态、stale 后缀。
 * 纯函数（无 DOM、无 obsidian）：直接构造 ModelProvider 与 ProviderStateRead，断言全量形状
 * （deepEqual，多余字段即失败）。
 *
 * 运行：node --import tsx --import ./test/fakes/obsidian-shim.mjs --test test/modelTabModel.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelProvider } from "../src/types";
import {
	activeModelCardModel,
	providerRowModel,
	type ProviderRowModel,
} from "../src/settings/modelTabModel";
import { activeModelInfo } from "../src/settings/providerSettings";
import { BUNDLES, createTranslator } from "../src/i18n";

const t = createTranslator(BUNDLES.zh);

/** 预设供应商速造（已配置：有密钥名）。 */
function preset(overrides: Partial<ModelProvider> = {}): ModelProvider {
	return {
		id: "p1",
		name: "Kimi（月之暗面）",
		type: "preset",
		baseUrl: "https://api.moonshot.cn/v1",
		models: ["kimi-latest", "moonshot-v1-8k", "moonshot-v1-32k"],
		authType: "bearer",
		apiKeySecretId: "sk",
		modelCatalog: ["kimi-latest", "moonshot-v1-8k", "moonshot-v1-32k"],
		...overrides,
	};
}

/** 自定义供应商速造（已配置：地址 + 非空模型行）。 */
function custom(overrides: Partial<ModelProvider> = {}): ModelProvider {
	return {
		id: "c1",
		name: "自定义供应商",
		type: "custom",
		baseUrl: "https://api.example.com/v1",
		models: [],
		authType: "bearer",
		apiKeySecretId: "sk",
		customModels: [
			{ id: "mc1", modelId: "gpt-x", contextLength: 204800, maxTokens: 65535 },
			{ id: "mc2", modelId: "gpt-y" },
		],
		modelCatalog: ["gpt-x", "gpt-y"],
		...overrides,
	};
}

// ===== 供应商行投影 =====

interface RowCase {
	name: string;
	provider: ModelProvider;
	expected: ProviderRowModel;
}

const rowCases: RowCase[] = [
	{
		name: "preset：已配置 + 计数 3",
		provider: preset(),
		expected: {
			name: "Kimi（月之暗面）",
			configured: true,
			deletable: false,
			count: 3,
		},
	},
	{
		name: "preset：未配置仍带计数（状态行如实显示模型数）",
		provider: preset({ apiKeySecretId: "" }),
		expected: {
			name: "Kimi（月之暗面）",
			configured: false,
			deletable: false,
			count: 3,
		},
	},
	{
		name: "preset：count 0（未拉取）",
		provider: preset({ models: [], modelCatalog: [] }),
		expected: {
			name: "Kimi（月之暗面）",
			configured: true,
			deletable: false,
			count: 0,
		},
	},
	{
		name: "custom：已配置 + 计数 2 + 可删除",
		provider: custom(),
		expected: {
			name: "自定义供应商",
			configured: true,
			deletable: true,
			count: 2,
		},
	},
	{
		name: "custom：空白草稿行不入计数",
		provider: custom({
			customModels: [{ id: "mc0", modelId: "" }, { id: "mc1", modelId: "gpt-x" }],
			modelCatalog: ["gpt-x"],
		}),
		expected: {
			name: "自定义供应商",
			configured: true,
			deletable: true,
			count: 1,
		},
	},
	{
		name: "custom：地址为空 → 未配置，但计数照常",
		provider: custom({ baseUrl: "" }),
		expected: {
			name: "自定义供应商",
			configured: false,
			deletable: true,
			count: 2,
		},
	},
];

for (const c of rowCases) {
	test(`providerRowModel：${c.name}`, () => {
		assert.deepEqual(providerRowModel(c.provider, t), c.expected);
	});
}

test("providerRowModel：Anthropic 预设显示名按界面语言本地化（#105）", () => {
	// 持久化名保持语言无关；展示名走双语登记（未登记的预设不擅自改写）。
	const p = preset({
		id: "anthropic",
		name: "Anthropic (Claude)",
		baseUrl: "https://api.anthropic.com/v1",
		apiStyle: "anthropic",
		models: ["claude-sonnet-4-6"],
		modelCatalog: ["claude-sonnet-4-6"],
	});
	assert.equal(providerRowModel(p, t).name, "Anthropic（Claude）", "中文界面");
	assert.equal(
		providerRowModel(p, createTranslator(BUNDLES.en)).name,
		"Anthropic (Claude)",
		"英文界面"
	);
});

// ===== 「选择模型」卡投影：分组、孤儿三态、stale 后缀、info 原样携带 =====

test("activeModelCardModel：按 selectable 供应商分组，stale 选项带「已失效」后缀", () => {
	const a = preset({ id: "a", name: "Alpha", modelCatalog: [] });
	const b = custom({ id: "b", name: "Beta" });
	const state = { providers: [a, b], activeProviderId: "a", activeModel: "kimi-latest" };
	const info = activeModelInfo(state);
	const model = activeModelCardModel(state, info, t);

	assert.deepEqual(model.options, [
		{
			providerId: "a",
			providerName: "Alpha",
			models: [
				{ value: "a::kimi-latest", label: `kimi-latest · ${t("model.staleBadge")}`, stale: true },
				{
					value: "a::moonshot-v1-8k",
					label: `moonshot-v1-8k · ${t("model.staleBadge")}`,
					stale: true,
				},
				{
					value: "a::moonshot-v1-32k",
					label: `moonshot-v1-32k · ${t("model.staleBadge")}`,
					stale: true,
				},
			],
		},
		{
			providerId: "b",
			providerName: "Beta",
			models: [
				{ value: "b::gpt-x", label: "gpt-x", stale: false },
				{ value: "b::gpt-y", label: "gpt-y", stale: false },
			],
		},
	]);
	assert.equal(model.selected, "a::kimi-latest");
	assert.equal(model.orphan, false, "已失效模型仍在选项里（保留可选，AC6），不算孤儿");
	assert.equal(model.info, info, "info 原样携带（同一引用）");
});

test("activeModelCardModel：孤儿三态——命中 / 不在 options / 无当前模型不算", () => {
	// 命中：当前模型在选项里
	const ok = preset();
	const okState = { providers: [ok], activeProviderId: "p1", activeModel: "kimi-latest" };
	assert.equal(activeModelCardModel(okState, activeModelInfo(okState), t).orphan, false);

	// 不在 options：当前模型所在供应商已不可选（bearer 清空密钥名 → isSelectable false）
	const lost = custom({ apiKeySecretId: "" });
	const lostState = { providers: [lost], activeProviderId: "c1", activeModel: "gpt-x" };
	const lostModel = activeModelCardModel(lostState, activeModelInfo(lostState), t);
	assert.deepEqual(lostModel.options, [], "不可选供应商不进选项");
	assert.equal(lostModel.selected, "c1::gpt-x");
	assert.equal(lostModel.orphan, true);

	// 无当前模型：selected 为空串且不算孤儿（下拉留空即可）
	const emptyState = { providers: [ok], activeProviderId: "p1", activeModel: "" };
	const emptyModel = activeModelCardModel(emptyState, activeModelInfo(emptyState), t);
	assert.equal(emptyModel.selected, "");
	assert.equal(emptyModel.orphan, false);
});

test("activeModelCardModel：无 selectable 供应商 → options 空（视图显示 noModels）", () => {
	const none = preset({ apiKeySecretId: "", models: [], modelCatalog: [] });
	const state = { providers: [none], activeProviderId: "p1", activeModel: "" };
	const model = activeModelCardModel(state, activeModelInfo(state), t);
	assert.deepEqual(model.options, []);
	assert.equal(model.selected, "");
	assert.equal(model.orphan, false);
});
