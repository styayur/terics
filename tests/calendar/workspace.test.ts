import { describe, expect, it } from "vitest";
import { createEmptyDocument, defaultSettings } from "../../src/calendar/document";
import { CalendarWorkspace } from "../../src/calendar/workspace";

describe("workspace atomicity and history", () => {
  it("leaves the document, projection and history untouched when a batch action throws", () => {
    const workspace = new CalendarWorkspace(createEmptyDocument(defaultSettings()));
    const before = workspace.document;
    const projectionBefore = workspace.snapshot;
    let notified = 0;
    workspace.subscribe(() => {
      notified += 1;
    });

    expect(() =>
      workspace.run("危险批量操作", (draft) => {
        draft.settings.title = "部分修改";
        draft.revision += 5;
        throw new Error("配额不足");
      }),
    ).toThrow("配额不足");

    expect(workspace.document).toBe(before);
    expect(workspace.snapshot).toBe(projectionBefore);
    expect(workspace.canUndo).toBe(false);
    expect(workspace.canRedo).toBe(false);
    expect(notified).toBe(0);
  });

  it("applies a successful batch once and restores it through undo/redo", () => {
    const workspace = new CalendarWorkspace(createEmptyDocument(defaultSettings()));
    const original = workspace.document;

    workspace.run("更新课表设置", (draft) => {
      draft.settings.title = "冲突修复";
      draft.settings.teachingWeeks = 16;
    });
    const changed = workspace.document;
    expect(changed).not.toBe(original);
    expect(changed.settings.title).toBe("冲突修复");
    expect(workspace.canUndo).toBe(true);

    expect(workspace.undo()).toBe(true);
    expect(workspace.document).toBe(original);
    expect(workspace.canRedo).toBe(true);

    expect(workspace.redo()).toBe(true);
    expect(workspace.document).toBe(changed);
    expect(workspace.canUndo).toBe(true);
  });

  it("caps undo history without corrupting the current document", () => {
    const workspace = new CalendarWorkspace(createEmptyDocument(defaultSettings()));
    for (let index = 0; index < 45; index += 1) {
      workspace.run(`编辑 ${index}`, (draft) => {
        draft.settings.teachingWeeks = index + 1;
      });
    }
    expect(workspace.document.settings.teachingWeeks).toBe(45);

    let undone = 0;
    while (workspace.undo()) undone += 1;
    expect(undone).toBe(40);
    expect(workspace.document.settings.teachingWeeks).toBe(5);
    expect(workspace.canUndo).toBe(false);
  });
});
