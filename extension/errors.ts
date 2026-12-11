export interface ExtractFailure {
  title: string;
  detail: string;
}

export function unsupportedPage(url: string | undefined): boolean {
  if (!url) return true;
  return !/^https?:\/\//i.test(url);
}

export function describeExtractFailure(input: {
  code?: string;
  message?: string;
  tabUrl?: string;
}): ExtractFailure {
  const message = (input.message ?? "").trim();
  if (unsupportedPage(input.tabUrl) || /cannot access|extensions gallery|chrome:\/\/|edge:\/\//i.test(message)) {
    return {
      title: "当前页面不受支持",
      detail: "浏览器内部页面、扩展商店和本地文件无法注入只读脚本。请先打开已支持的教务课表网页，再点击提取。",
    };
  }
  if (input.code === "no_connector") {
    return {
      title: "未识别到支持的教务课表",
      detail: `请确认已登录并停留在“我的课表”页面。当前页面可能不是已适配的教务系统。${message ? `\n${message}` : ""}`,
    };
  }
  if (input.code === "extract_failed") {
    return {
      title: "页面结构可能已变化，提取未完成",
      detail: `terics 不会在信息不完整时生成日历。请刷新教务页面后重试，或改用“导入文件”路径。${message ? `\n${message}` : ""}`,
    };
  }
  if (input.code === "invalid_message") {
    return {
      title: "扩展内部消息无效",
      detail: "请关闭并重新打开扩展弹窗；若仍失败，重新加载扩展后再试。",
    };
  }
  return {
    title: "提取失败",
    detail: message || "请刷新教务页面后重试；也可以把课表文件导入 Web 工作台。",
  };
}

export function incompletenessNote(input: {
  validationStatus: string;
  eventCount: number;
  conflictCount: number;
}): string | null {
  if (input.eventCount === 0) return "没有生成任何课程事件，已禁用日历导出。";
  if (input.validationStatus === "failed") return "解析结果不完整，已禁用日历导出。请刷新页面或改用文件导入。";
  if (input.validationStatus === "partial") return "解析结果存在缺失字段；确认下方信息后才允许继续。";
  if (input.conflictCount > 0) return `检测到 ${input.conflictCount} 处时间冲突；确认后才允许继续。`;
  return null;
}
