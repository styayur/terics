import { createEmptyDocument, defaultSettings } from "../calendar/document";
import {
  deleteArchivedDocument,
  describeStorageError,
  listArchivedSemesters,
  loadArchivedDocument,
  renameArchivedDocument,
  saveArchivedDocument,
  setArchived,
  serializeWorkspaceFile,
  type SemesterSummary,
} from "../calendar/storage";
import { ARCHIVE_LIMIT, type CalendarDocument } from "../calendar/types";
import { confirmDialog, promptDialog, showDialog, showToast, type DialogHandle } from "./dialogs";
import { button, downloadText, el } from "./dom";

export interface ArchiveDialogContext {
  current: () => CalendarDocument;
  switchTo: (doc: CalendarDocument, label: string) => Promise<void>;
  renameCurrent: (title: string) => void;
}

function timestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function safeFileName(title: string): string {
  return (title || "terics").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").slice(0, 60);
}

export function openArchiveDialog(context: ArchiveDialogContext): void {
  let handle: DialogHandle;
  const body = el("div", { class: "archive-body" });
  const list = el("div", { class: "archive-list", attrs: { "aria-live": "polite" } });
  const status = el("p", { class: "field-hint archive-status" });

  const report = (error: unknown): void => showToast(describeStorageError(error), "error");

  const refresh = async (): Promise<void> => {
    status.textContent = "正在读取本机学期档案…";
    try {
      const { entries, invalidCount } = await listArchivedSemesters();
      const currentId = context.current().meta.workspaceId;
      status.textContent =
        invalidCount > 0
          ? `有 ${invalidCount} 个损坏的学期档案未显示；原始记录仍保留在本机。`
          : `${entries.length} / ${ARCHIVE_LIMIT} 个学期档案。档案仅保存在此浏览器，导出 JSON 可完整迁移。`;
      list.replaceChildren();
      if (entries.length === 0) {
        list.append(el("p", { class: "archive-empty", text: "还没有学期档案。先保存当前学期，或新建一个学期。" }));
        return;
      }
      for (const entry of entries) list.append(renderEntry(entry, entry.id === currentId));
    } catch (error) {
      status.textContent = "无法读取学期档案。";
      report(error);
    }
  };

  const reopen = (): void => {
    window.setTimeout(() => openArchiveDialog(context), 0);
  };

  const openEntry = (entry: SemesterSummary): void => {
    handle.close();
    void (async () => {
      try {
        const doc = await loadArchivedDocument(entry.id);
        await context.switchTo(doc, `打开学期「${entry.title}」`);
      } catch (error) {
        report(error);
        reopen();
      }
    })();
  };

  const renameEntry = (entry: SemesterSummary): void => {
    handle.close();
    void (async () => {
      try {
        const title = await promptDialog({
          title: "重命名学期",
          label: "学期名称",
          value: entry.title,
          confirmLabel: "重命名",
        });
        if (!title) return reopen();
        if (entry.id === context.current().meta.workspaceId) {
          context.renameCurrent(title);
          await saveArchivedDocument(context.current());
        } else {
          await renameArchivedDocument(entry.id, title);
        }
        showToast(`已重命名为「${title}」`);
      } catch (error) {
        report(error);
      }
      reopen();
    })();
  };

  const exportEntry = (entry: SemesterSummary): void => {
    void (async () => {
      try {
        const doc = entry.id === context.current().meta.workspaceId ? context.current() : await loadArchivedDocument(entry.id);
        downloadText(`${safeFileName(entry.title)}-workspace.json`, serializeWorkspaceFile(doc), "application/json");
        showToast("已导出完整学期备份（含原始文件）");
      } catch (error) {
        report(error);
      }
    })();
  };

  const toggleArchived = (entry: SemesterSummary): void => {
    void (async () => {
      try {
        await setArchived(entry.id, !entry.archived);
        await refresh();
      } catch (error) {
        report(error);
      }
    })();
  };

  const deleteEntry = (entry: SemesterSummary): void => {
    handle.close();
    void (async () => {
      const ok = await confirmDialog({
        title: "删除学期档案",
        message: `确定删除「${entry.title}」的档案快照吗？`,
        details: el("p", {
          class: "field-hint",
          text:
            entry.id === context.current().meta.workspaceId
              ? "只删除本机档案快照，当前打开的工作区仍保留。此操作不能撤销，请先导出备份。"
              : "此操作不能撤销，请先导出备份。",
        }),
        confirmLabel: "删除档案",
        danger: true,
      });
      if (ok) {
        try {
          await deleteArchivedDocument(entry.id);
          showToast("已删除学期档案");
        } catch (error) {
          report(error);
        }
      }
      reopen();
    })();
  };

  const renderEntry = (entry: SemesterSummary, isCurrent: boolean): HTMLElement => {
    const actions = el("div", { class: "archive-actions" });
    if (isCurrent) {
      actions.append(el("span", { class: "archive-badge", text: "当前" }));
    } else {
      actions.append(button("打开", "quiet-button", () => openEntry(entry)));
    }
    actions.append(
      button("重命名", "quiet-button", () => renameEntry(entry)),
      button(entry.archived ? "恢复" : "归档", "quiet-button", () => toggleArchived(entry)),
      button("导出", "quiet-button", () => exportEntry(entry)),
      button("删除", "danger-text-button", () => deleteEntry(entry)),
    );
    return el("article", { class: `archive-entry${entry.archived ? " is-archived" : ""}` }, [
      el("div", { class: "archive-entry-main" }, [
        el("div", { class: "archive-entry-heading" }, [
          el("h3", { text: entry.title }),
          ...(entry.archived ? [el("span", { class: "archive-badge is-muted", text: "已归档" })] : []),
        ]),
        el("p", {
          class: "archive-meta",
          text: `始于 ${entry.semesterStart} · ${entry.eventCount} 个事件 · 更新于 ${timestamp(entry.updatedAt)}`,
        }),
      ]),
      actions,
    ]);
  };

  const saveCurrent = (): void => {
    void (async () => {
      try {
        const current = context.current();
        if (current.sources.length === 0) {
          showToast("当前工作区为空，没有可保存的学期", "error");
          return;
        }
        await saveArchivedDocument(current);
        showToast("当前学期已保存到本机档案");
        await refresh();
      } catch (error) {
        report(error);
      }
    })();
  };

  const createSemester = (): void => {
    handle.close();
    void (async () => {
      const title = await promptDialog({
        title: "新建学期",
        label: "学期名称",
        value: `${new Date().getFullYear()} 学期`,
        description: "当前学期会先保存到档案，然后打开一个空白学期。",
        confirmLabel: "新建并打开",
      });
      if (!title) return reopen();
      try {
        const settings = defaultSettings();
        settings.title = title;
        await context.switchTo(createEmptyDocument(settings), `新建学期「${title}」`);
      } catch (error) {
        report(error);
        reopen();
      }
    })();
  };

  const toolbar = el("div", { class: "archive-toolbar" }, [
    button("保存当前学期", "primary-button", saveCurrent),
    button("新建学期", "secondary-button", createSemester),
  ]);
  body.append(toolbar, status, list);

  handle = showDialog({
    title: "学期档案",
    description: "在本机保存多个学期；切换前会先保存当前学期，绝不覆盖其他学期。",
    body,
    footer: el("div", { class: "dialog-actions" }, [button("关闭", "secondary-button", () => handle.close())]),
    className: "archive-dialog",
  });
  void refresh();
}
