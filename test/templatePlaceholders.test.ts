/**
 * 模板占位符码表与光标插入（#120）：
 * 15 个代码、三组、双语标签键齐备；insertAtCursor 覆盖插入 / 选区替换 / 空文本 / 越界钳制。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
	TEMPLATE_PLACEHOLDER_COUNT,
	TEMPLATE_PLACEHOLDER_GROUPS,
	insertAtCursor,
} from "../src/core/templatePlaceholders";
import { BUNDLES } from "../src/i18n";

const CODES = [
	"{{tasks}}",
	"{{completedTasks}}",
	"{{inProgressTasks}}",
	"{{openTasks}}",
	"{{cancelledTasks}}",
	"{{count}}",
	"{{completedCount}}",
	"{{inProgressCount}}",
	"{{openCount}}",
	"{{cancelledCount}}",
	"{{totalTrackedTime}}",
	"{{range}}",
	"{{range.start}}",
	"{{range.end}}",
	"{{today}}",
];

/** 按点号路径取字符串叶子。 */
function resolve(bundle: unknown, key: string): string | undefined {
	let current: unknown = bundle;
	for (const part of key.split(".")) {
		if (typeof current !== "object" || current === null) return undefined;
		current = (current as Record<string, unknown>)[part];
	}
	return typeof current === "string" ? current : undefined;
}

test("码表恰好 15 个占位符，且代码集合固定", () => {
	const codes = TEMPLATE_PLACEHOLDER_GROUPS.flatMap((group) =>
		group.items.map((item) => item.code)
	);
	assert.equal(TEMPLATE_PLACEHOLDER_COUNT, 15);
	assert.deepEqual(codes, CODES);
	assert.equal(new Set(codes).size, codes.length, "代码不重复");
});

test("码表的分组标题与短标签在中英两本词典里都存在", () => {
	for (const group of TEMPLATE_PLACEHOLDER_GROUPS) {
		for (const lang of ["en", "zh"] as const) {
			assert.ok(resolve(BUNDLES[lang], group.titleKey), `${lang} 缺 ${group.titleKey}`);
			for (const item of group.items) {
				assert.ok(resolve(BUNDLES[lang], item.labelKey), `${lang} 缺 ${item.labelKey}`);
			}
		}
	}
});

test("insertAtCursor：光标处插入并返回新光标位置", () => {
	assert.deepEqual(insertAtCursor("abcd", 2, 2, "{{tasks}}"), {
		text: "ab{{tasks}}cd",
		cursor: 2 + "{{tasks}}".length,
	});
});

test("insertAtCursor：替换选区", () => {
	assert.deepEqual(insertAtCursor("aoldb", 1, 4, "{{range}}"), {
		text: "a{{range}}b",
		cursor: 1 + "{{range}}".length,
	});
});

test("insertAtCursor：空文本等价末尾插入", () => {
	assert.deepEqual(insertAtCursor("", 0, 0, "{{today}}"), {
		text: "{{today}}",
		cursor: "{{today}}".length,
	});
});

test("insertAtCursor：越界位置钳到合法范围，反向选区按 start 收口", () => {
	assert.deepEqual(insertAtCursor("ab", 99, 99, "{{count}}"), {
		text: "ab{{count}}",
		cursor: 2 + "{{count}}".length,
	});
	assert.deepEqual(insertAtCursor("ab", 2, 0, "X"), { text: "abX", cursor: 3 });
	assert.deepEqual(insertAtCursor("ab", -5, 1, "X"), { text: "Xb", cursor: 1 });
});
