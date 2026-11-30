/**
 * 测试专用的 obsidian 运行时替身：经 test/fakes/obsidian-shim.mjs 的 resolve 钩子
 * 接管 `import "obsidian"`（真实包是纯类型包，运行时不可解析）。
 *
 * 实现本插件用到的出口：Notice / SecretComponent / Modal / Setting / setIcon /
 * PluginSettingTab / requestUrl。Setting 及其组件落到 FakeEl 上，供视图级测试
 * 真实驱动「原生行」的接线（ADR-0036）。
 */

import { FakeEl, type CreateOpts } from "./dom";

// ===== Notice =====

export const notices: string[] = [];

export class Notice {
	constructor(message: string) {
		notices.push(message);
	}
}

// ===== SecretComponent =====

export class SecretComponent {
	static readonly instances: SecretComponent[] = [];

	value = "";
	private changeCb: ((value: string) => void) | null = null;

	constructor(_app: unknown, _host?: unknown) {
		SecretComponent.instances.push(this);
	}

	setValue(value: string): this {
		this.value = value;
		return this;
	}

	onChange(cb: (value: string) => void): this {
		this.changeCb = cb;
		return this;
	}

	/** 测试用：模拟用户改选 / 清空密钥名。 */
	trigger(value: string): void {
		this.value = value;
		this.changeCb?.(value);
	}
}

// ===== Modal =====

export class Modal {
	static readonly opened: Modal[] = [];

	readonly modalEl = new FakeEl("div");
	readonly contentEl = new FakeEl("div");

	constructor(_app: unknown) {}

	setTitle(_title: string): this {
		return this;
	}

	open(): void {
		Modal.opened.push(this);
		(this as { onOpen?: () => void }).onOpen?.();
	}

	close(): void {
		(this as { onClose?: () => void }).onClose?.();
	}
}

// ===== 图标 =====

/** 记录图标名到属性；测试不关心 SVG 形状。 */
export function setIcon(el: unknown, icon: string): void {
	if (el instanceof FakeEl) el.setAttribute("data-icon", icon);
}

// ===== Setting 及其组件（FakeEl 版） =====

export class ButtonComponent {
	constructor(readonly buttonEl: FakeEl) {}

	setButtonText(text: string): this {
		this.buttonEl.setText(text);
		return this;
	}

	setIcon(icon: string): this {
		this.buttonEl.setAttribute("data-icon", icon);
		return this;
	}

	setTooltip(tooltip: string): this {
		this.buttonEl.setAttribute("aria-label", tooltip);
		this.buttonEl.setAttribute("title", tooltip);
		return this;
	}

	setCta(): this {
		this.buttonEl.addClass("mod-cta");
		return this;
	}

	setWarning(): this {
		this.buttonEl.addClass("mod-warning");
		return this;
	}

	setDisabled(disabled: boolean): this {
		this.buttonEl.disabled = disabled;
		return this;
	}

	onClick(cb: (event: unknown) => void): this {
		this.buttonEl.addEventListener("click", cb);
		return this;
	}
}

export class ToggleComponent {
	readonly toggleEl: FakeEl;
	private value = false;
	private changeCb: ((value: boolean) => void) | null = null;

	constructor(parent: FakeEl) {
		this.toggleEl = parent.createDiv({ cls: "checkbox-container" });
		this.toggleEl.addEventListener("click", () => {
			if (this.toggleEl.hasClass("is-disabled")) return;
			this.setValue(!this.value);
			this.changeCb?.(this.value);
		});
	}

	setValue(value: boolean): this {
		this.value = value;
		this.toggleEl.toggleClass("is-enabled", value);
		this.toggleEl.setAttribute("aria-checked", String(value));
		return this;
	}

	getValue(): boolean {
		return this.value;
	}

	setDisabled(disabled: boolean): this {
		this.toggleEl.toggleClass("is-disabled", disabled);
		this.toggleEl.disabled = disabled;
		return this;
	}

	onChange(cb: (value: boolean) => void): this {
		this.changeCb = cb;
		return this;
	}
}

export class DropdownComponent {
	readonly selectEl: FakeEl;
	private changeCb: ((value: string) => void) | null = null;

	constructor(parent: FakeEl) {
		this.selectEl = parent.createEl("select");
		this.selectEl.addEventListener("change", () => this.changeCb?.(this.selectEl.value));
	}

	addOption(value: string, display: string): this {
		const option = this.selectEl.createEl("option");
		option.value = value;
		option.text = display;
		return this;
	}

	addOptions(options: Record<string, string>): this {
		for (const [value, display] of Object.entries(options)) this.addOption(value, display);
		return this;
	}

	setValue(value: string): this {
		this.selectEl.value = value;
		return this;
	}

	getValue(): string {
		return this.selectEl.value;
	}

	onChange(cb: (value: string) => void): this {
		this.changeCb = cb;
		return this;
	}
}

export class TextComponent {
	readonly inputEl: FakeEl;
	private changeCb: ((value: string) => void) | null = null;

	constructor(parent: FakeEl) {
		this.inputEl = parent.createEl("input", { type: "text" });
		this.inputEl.addEventListener("input", () => this.changeCb?.(this.inputEl.value));
	}

	setPlaceholder(placeholder: string): this {
		this.inputEl.setAttribute("placeholder", placeholder);
		return this;
	}

	setValue(value: string): this {
		this.inputEl.value = value;
		return this;
	}

	getValue(): string {
		return this.inputEl.value;
	}

	setDisabled(disabled: boolean): this {
		this.inputEl.disabled = disabled;
		return this;
	}

	onChange(cb: (value: string) => void): this {
		this.changeCb = cb;
		return this;
	}
}

export class Setting {
	readonly settingEl: FakeEl;
	readonly infoEl: FakeEl;
	readonly nameEl: FakeEl;
	readonly descEl: FakeEl;
	readonly controlEl: FakeEl;

	constructor(containerEl?: unknown) {
		const parent = containerEl as FakeEl;
		this.settingEl = parent.createDiv({ cls: "setting-item" });
		this.infoEl = this.settingEl.createDiv({ cls: "setting-item-info" });
		this.nameEl = this.infoEl.createDiv({ cls: "setting-item-name" });
		this.descEl = this.infoEl.createDiv({ cls: "setting-item-description" });
		this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" });
	}

	setName(name: string): this {
		this.nameEl.setText(name);
		return this;
	}

	setDesc(desc: string): this {
		this.descEl.setText(desc);
		return this;
	}

	setClass(cls: string): this {
		for (const name of cls.split(/\s+/)) {
			if (name) this.settingEl.addClass(name);
		}
		return this;
	}

	setHeading(): this {
		this.settingEl.addClass("setting-item-heading");
		return this;
	}

	addButton(cb: (button: ButtonComponent) => void): this {
		cb(new ButtonComponent(this.controlEl.createEl("button")));
		return this;
	}

	addExtraButton(cb: (button: ButtonComponent) => void): this {
		cb(new ButtonComponent(this.controlEl.createEl("button")));
		return this;
	}

	addToggle(cb: (toggle: ToggleComponent) => void): this {
		cb(new ToggleComponent(this.controlEl));
		return this;
	}

	addDropdown(cb: (dropdown: DropdownComponent) => void): this {
		cb(new DropdownComponent(this.controlEl));
		return this;
	}

	addText(cb: (text: TextComponent) => void): this {
		cb(new TextComponent(this.controlEl));
		return this;
	}
}

// ===== PluginSettingTab =====

export class PluginSettingTab {
	readonly containerEl = new FakeEl("div");
	readonly app: unknown;

	constructor(app: unknown, _plugin: unknown) {
		this.app = app;
	}

	hide(): void {}
}

// ===== requestUrl =====

export interface CapturedRequest {
	url: string;
	method: string;
	headers: Record<string, string>;
	body?: string;
}

export interface CannedResponse {
	status: number;
	json?: unknown;
	text?: string;
}

export const requests: CapturedRequest[] = [];
export let respond: (req: CapturedRequest) => CannedResponse = () => ({ status: 200, json: {} });

/** 重置捕获与默认响应（每个用例开头调用）。 */
export function resetRequests(canned: CannedResponse = { status: 200, json: { data: [] } }): void {
	requests.length = 0;
	respond = () => canned;
}

export async function requestUrl(params: CapturedRequest): Promise<CannedResponse> {
	requests.push({ url: params.url, method: params.method, headers: params.headers, body: params.body });
	return respond(params);
}

// ===== 其它占位出口（宽松兜底，供意外触达的代码路径使用） =====

export class TFile {}

export class TFolder {}

export const normalizePath = (p: string): string => p;

export type App = unknown;
export type EventRef = unknown;
export type { CreateOpts };
