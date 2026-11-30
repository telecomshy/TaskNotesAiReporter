/**
 * 供应商名称唯一化（#120）：trim 后大小写不敏感唯一；
 * 载入归一化按出现顺序追加 ` (2)`、` (3)`，幂等；新草稿名称取最小未占用序号。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelProvider } from "../src/types";
import {
	isProviderNameTaken,
	nextCustomProviderName,
	uniquifyProviderNames,
} from "../src/settings/providerNames";
import { normalizeSettings } from "../src/settings/logic";

function provider(id: string, name: string): ModelProvider {
	return {
		id,
		name,
		type: "custom",
		baseUrl: "https://x.example/v1",
		apiKeySecretId: "",
		models: [],
		authType: "bearer",
	};
}

test("isProviderNameTaken：trim + 大小写不敏感；可排除自己", () => {
	const providers = [provider("a", "Foo"), provider("b", "Bar")];
	assert.equal(isProviderNameTaken(providers, " foo "), true);
	assert.equal(isProviderNameTaken(providers, "FOO"), true);
	assert.equal(isProviderNameTaken(providers, "baz"), false);
	assert.equal(isProviderNameTaken(providers, "foo", "a"), false, "改名排除自己");
	assert.equal(isProviderNameTaken(providers, "   "), false, "空名不算占用");
});

test("uniquifyProviderNames：按出现顺序追加 (2)/(3)，幂等", () => {
	const providers = [provider("a", "Foo"), provider("b", "foo"), provider("c", "FOO")];

	uniquifyProviderNames(providers);
	assert.deepEqual(
		providers.map((p) => p.name),
		["Foo", "foo (2)", "FOO (3)"]
	);

	uniquifyProviderNames(providers);
	assert.deepEqual(
		providers.map((p) => p.name),
		["Foo", "foo (2)", "FOO (3)"],
		"第二次归一不再改变"
	);
});

test("uniquifyProviderNames：空名回退默认名；唯一名原样保留（含空白）", () => {
	const providers = [provider("a", "  "), provider("b", " 保留 "), provider("c", "自定义供应商")];

	uniquifyProviderNames(providers);
	assert.deepEqual(
		providers.map((p) => p.name),
		["自定义供应商", " 保留 ", "自定义供应商 (2)"]
	);
});

test("nextCustomProviderName：取未占用的最小序号", () => {
	const providers = [
		provider("a", "自定义供应商 1"),
		provider("b", "自定义供应商 3"),
		provider("c", "CUSTOM"),
	];
	assert.equal(nextCustomProviderName(providers), "自定义供应商 2");
	assert.equal(nextCustomProviderName([]), "自定义供应商 1");
});

test("normalizeSettings 载入时对重名做归一化（不因归一化而改写其它字段）", () => {
	const raw = {
		providers: [provider("a", "同名"), provider("b", "同名"), provider("c", "另一个")],
	};
	const settings = normalizeSettings(raw).settings;
	const byId = new Map(settings.providers.map((p) => [p.id, p.name]));
	assert.equal(byId.get("a"), "同名");
	assert.equal(byId.get("b"), "同名 (2)");
	assert.equal(byId.get("c"), "另一个");
});
