import { button, el } from "./dom";

let toastTimer: number | undefined;
let dialogGeneration = 0;

export function showToast(message: string, kind: "info" | "error" = "info"): void {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast${kind === "error" ? " is-error" : ""}`;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, kind === "error" ? 6_000 : 3_500);
}

let activeBackdrop: ((event: MouseEvent) => void) | undefined;

export interface DialogHandle {
  dialog: HTMLDialogElement;
  body: HTMLElement;
  close: () => void;
  setTitle: (title: string) => void;
}

export function showDialog(options: {
  title: string;
  description?: string;
  body: Node;
  footer?: Node;
  className?: string;
  onClose?: () => void;
}): DialogHandle {
  const dialog = document.getElementById("dialog-root") as HTMLDialogElement | null;
  if (!dialog) throw new Error("缺少对话框容器");
  const generation = (dialogGeneration += 1);
  if (activeBackdrop) dialog.removeEventListener("click", activeBackdrop);
  dialog.className = `app-dialog${options.className ? ` ${options.className}` : ""}`;
  dialog.replaceChildren();
  const title = el("h2", { class: "dialog-title", text: options.title, attrs: { id: "dialog-title" } });
  const head = el("header", { class: "dialog-head" }, [title]);
  if (options.description) head.append(el("p", { class: "dialog-desc", text: options.description }));
  const closeButton = el("button", { class: "icon-button dialog-close", text: "✕", attrs: { type: "button", "aria-label": "关闭" } });
  head.append(closeButton);
  const body = el("div", { class: "dialog-body" });
  body.append(options.body);
  const footer = el("footer", { class: "dialog-foot" });
  if (options.footer) footer.append(options.footer);
  dialog.append(head, body, footer);
  dialog.setAttribute("aria-labelledby", "dialog-title");
  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  const onBackdropClick = (event: MouseEvent): void => {
    if (event.target === dialog) close();
  };
  activeBackdrop = onBackdropClick;
  dialog.addEventListener("click", onBackdropClick);
  closeButton.addEventListener("click", close);
  const onClosed = (): void => {
    if (generation !== dialogGeneration) return;
    if (dialog.open) {
      dialog.addEventListener("close", onClosed, { once: true });
      return;
    }
    if (activeBackdrop === onBackdropClick) activeBackdrop = undefined;
    options.onClose?.();
    dialog.replaceChildren();
  };
  dialog.addEventListener("close", onClosed, { once: true });
  if (!dialog.open) dialog.showModal();
  return { dialog, body, close, setTitle: (value) => (title.textContent = value) };
}

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: Node;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let handle: DialogHandle;
    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(value);
    };
    const cancel = button(options.cancelLabel ?? "取消", "secondary-button", () => finish(false));
    const confirm = button(options.confirmLabel ?? "确认", options.danger ? "danger-button" : "primary-button", () => finish(true));
    const footer = el("div", { class: "dialog-actions" }, [cancel, confirm]);
    const body = el("div", { class: "confirm-body" });
    body.append(el("p", { text: options.message }));
    if (options.details) body.append(options.details);
    handle = showDialog({
      title: options.title,
      body,
      footer,
      className: "confirm-dialog",
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    confirm.focus();
  });
}

export function promptDialog(options: {
  title: string;
  label: string;
  value?: string;
  placeholder?: string;
  confirmLabel?: string;
  description?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let handle: DialogHandle;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(value);
    };
    const input = el("input", {
      class: "text-input",
      attrs: {
        type: "text",
        value: options.value ?? "",
        placeholder: options.placeholder ?? "",
        maxlength: 80,
        id: "prompt-input",
      },
    });
    const field = el("label", { class: "field" }, [el("span", { class: "field-label", text: options.label }), input]);
    const body = el("div", { class: "prompt-body" });
    if (options.description) body.append(el("p", { class: "dialog-desc", text: options.description }));
    body.append(field);
    const cancel = button("取消", "secondary-button", () => finish(null));
    const confirm = button(options.confirmLabel ?? "确定", "primary-button", () => {
      const value = input.value.trim();
      if (!value) {
        input.classList.add("invalid");
        input.focus();
        return;
      }
      finish(value);
    });
    const form = el("form", { class: "dialog-actions", attrs: { method: "dialog" } }, [cancel, confirm]);
    form.addEventListener("submit", (event) => event.preventDefault());
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        confirm.click();
      }
    });
    handle = showDialog({
      title: options.title,
      body,
      footer: form,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });
    input.focus();
    input.select();
  });
}
