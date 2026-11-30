/**
 * 设置页的共享 DOM 片段（#120）：页面头、section 标题与轻量按钮。
 * 只做元素构造，不含设置领域规则；文案由调用方翻译后传入（ADR-0005）。
 */

import { setIcon } from "obsidian";

/** 页面头：标题 + 一句说明；右侧操作位由调用方填入。 */
export interface PageHeader {
	el: HTMLElement;
	actions: HTMLElement;
}

/** 创建一个 tab 的页面头。 */
export function createPageHeader(container: HTMLElement, title: string, desc: string): PageHeader {
	const el = container.createDiv({ cls: "tah-page-header" });
	const text = el.createDiv({ cls: "tah-page-header-text" });
	text.createEl("h2", { text: title, cls: "tah-page-title" });
	text.createEl("p", { text: desc, cls: "tah-page-desc" });
	const actions = el.createDiv({ cls: "tah-page-actions" });
	return { el, actions };
}

/** section 标题：标题（+ 可选说明），右侧操作位由调用方填入。 */
export interface SectionHeading {
	el: HTMLElement;
	actions: HTMLElement;
}

/** 创建一个 section 标题行。 */
export function createSectionHeading(
	container: HTMLElement,
	title: string,
	desc?: string
): SectionHeading {
	const el = container.createDiv({ cls: "tah-section-head" });
	const text = el.createDiv({ cls: "tah-section-text" });
	text.createEl("h3", { text: title, cls: "tah-section-title" });
	if (desc) text.createEl("p", { text: desc, cls: "tah-section-desc" });
	const actions = el.createDiv({ cls: "tah-section-actions" });
	return { el, actions };
}

/** 图标按钮（Obsidian 的 clickable-icon 外观）：无障碍标签与 tooltip 同文案。 */
export function createIconButton(
	parent: HTMLElement,
	icon: string,
	label: string,
	cls: string,
	onClick: () => void
): HTMLButtonElement {
	const button = parent.createEl("button", {
		cls: `clickable-icon ${cls}`,
		attr: { "aria-label": label, title: label },
	});
	setIcon(button, icon);
	button.addEventListener("click", onClick);
	return button;
}

/** 文字链接按钮（accent 文本，按下划线反馈）。 */
export function createLinkButton(
	parent: HTMLElement,
	text: string,
	cls: string,
	onClick: () => void
): HTMLButtonElement {
	const button = parent.createEl("button", { text, cls: `tah-link-btn ${cls}` });
	button.addEventListener("click", onClick);
	return button;
}
