/**
 * 供应商显示顺序（#120 后续）：内置预设在前、自定义在后；OpenAI、Anthropic 置顶。
 * 纯函数 + normalizeSettings 载入归一化（内存顺序，不强制落盘）。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { orderedProviders, orderProvidersInPlace } from "../src/settings/providerOrder";
import { normalizeSettings } from "../src/settings/logic";
import { PRESET_PROVIDERS, type ModelProvider } from "../src/types";

function preset(id: string): ModelProvider {
	return {
		id,
		name: id,
		type: "preset",
		baseUrl: `https://${id}.example/v1`,
		apiKeySecretId: "",
		models: [],
		authType: "bearer",
	};
}

function custom(id: string): ModelProvider {
	return {
		id,
		name: id,
		type: "custom",
		baseUrl: "https://custom.example/v1",
		apiKeySecretId: "",
		models: [],
		authType: "bearer",
	};
}

function ids(providers: readonly ModelProvider[]): string[] {
	return providers.map((provider) => provider.id);
}

test("orderedProviders：OpenAI → Anthropic → 其它预设（原顺序）→ 自定义（原顺序）", () => {
	const providers = [
		custom("c1"),
		preset("deepseek"),
		preset("openai"),
		custom("c2"),
		preset("kimi"),
		preset("anthropic"),
	];
	assert.deepEqual(ids(orderedProviders(providers)), [
		"openai",
		"anthropic",
		"deepseek",
		"kimi",
		"c1",
		"c2",
	]);
});

test("orderedProviders：幂等，且不改变对象引用", () => {
	const providers = [custom("c1"), preset("deepseek"), preset("openai"), preset("anthropic")];
	const first = orderedProviders(providers);
	const second = orderedProviders(first);
	assert.deepEqual(ids(second), ids(first));
	for (const provider of providers) assert.ok(second.includes(provider), "保持对象引用");
});

test("orderProvidersInPlace：就地排序", () => {
	const providers = [custom("c1"), preset("deepseek"), preset("openai")];
	orderProvidersInPlace(providers);
	assert.deepEqual(ids(providers), ["openai", "deepseek", "c1"]);
});

test("normalizeSettings：默认预设置顶，自定义追加在后并保持创建顺序", () => {
	const raw = {
		providers: [
			custom("custom_b"),
			preset("deepseek"),
			custom("custom_a"),
			preset("kimi"),
		],
	};
	const settings = normalizeSettings(raw).settings;
	assert.deepEqual(ids(settings.providers), [
		"openai",
		"anthropic",
		"deepseek",
		"kimi",
		"qwen",
		"minimax",
		"custom_b",
		"custom_a",
	]);
});

test("normalizeSettings：旧数据缺失的预设在补齐后也排到自定义之前", () => {
	const raw = {
		providers: [custom("old_custom"), preset("deepseek")],
	};
	const settings = normalizeSettings(raw).settings;
	assert.deepEqual(ids(settings.providers), [
		"openai",
		"anthropic",
		"deepseek",
		"qwen",
		"kimi",
		"minimax",
		"old_custom",
	]);
	assert.equal(settings.providers.length, PRESET_PROVIDERS.length + 1);
});

test("normalizeSettings：排序幂等（二次载入顺序不变）", () => {
	const once = normalizeSettings({
		providers: [custom("c"), preset("deepseek")],
	}).settings;
	const twice = normalizeSettings(once).settings;
	assert.deepEqual(ids(twice.providers), ids(once.providers));
});
