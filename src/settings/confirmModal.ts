/**
 * 共享确认弹窗（#120）：模板行与供应商行的垃圾桶都打开它，确认后才调用删除命令。
 * 标题 / 正文 / 按钮文案由调用方翻译后传入（ADR-0005）。
 */

import { Modal, type App } from "obsidian";

/** 确认弹窗选项。 */
export interface ConfirmModalOptions {
	title: string;
	body: string;
	confirmLabel: string;
	cancelLabel: string;
	/** 用户点「危险确认按钮」后调用；弹窗随后关闭。 */
	onConfirm: () => void;
}

/** 打开一个确认弹窗。 */
export function openConfirmModal(app: App, options: ConfirmModalOptions): void {
	new ConfirmModal(app, options).open();
}

class ConfirmModal extends Modal {
	constructor(
		app: App,
		private readonly options: ConfirmModalOptions
	) {
		super(app);
	}

	onOpen(): void {
		this.contentEl.empty();
		this.contentEl.addClass("tah-modal");
		this.modalEl.addClass("tah-settings-modal");
		this.modalEl.addClass("tah-confirm-modal");
		this.setTitle(this.options.title);

		this.contentEl.createEl("p", { text: this.options.body, cls: "tah-confirm-text" });

		const actions = this.contentEl.createDiv({ cls: "tah-modal-actions" });
		const cancelBtn = actions.createEl("button", {
			text: this.options.cancelLabel,
			cls: "tah-confirm-cancel",
		});
		cancelBtn.addEventListener("click", () => this.close());

		const confirmBtn = actions.createEl("button", {
			text: this.options.confirmLabel,
			cls: "mod-warning tah-confirm-delete",
		});
		confirmBtn.addEventListener("click", () => {
			this.close();
			this.options.onConfirm();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
