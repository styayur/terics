import { ICS_MAX_UNFOLDED_LINE, type IcsParameter, type IcsProperty } from "./types";

export class IcsError extends Error {
  constructor(message: string, readonly lineNumber?: number) {
    super(lineNumber ? `第 ${lineNumber} 行：${message}` : message);
    this.name = "IcsError";
  }
}

const TEXT_ESCAPES: Record<string, string> = {
  "\\": "\\\\",
  ";": "\\;",
  ",": "\\,",
  "\n": "\\n",
};

export function escapeTextValue(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[\\;,\n]/g, (char) => TEXT_ESCAPES[char] ?? char);
}

export function unescapeTextValue(value: string): string {
  let output = "";
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    if (char !== "\\") {
      output += char;
      continue;
    }
    const next = value[index + 1];
    if (next === undefined) {
      output += "\\";
      break;
    }
    index += 1;
    if (next === "n" || next === "N") output += "\n";
    else if (next === "\\" || next === ";" || next === ",") output += next;
    else output += next;
  }
  return output;
}

export function unfoldContentLines(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, "");
  const physical = clean.split(/\r\n|\n|\r/);
  const logical: string[] = [];
  for (const line of physical) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && logical.length > 0) {
      const merged = logical[logical.length - 1]! + line.slice(1);
      if (merged.length > ICS_MAX_UNFOLDED_LINE) throw new IcsError("单个属性行过长，已拒绝解析");
      logical[logical.length - 1] = merged;
    } else {
      logical.push(line);
    }
  }
  while (logical.length > 0 && logical[logical.length - 1] === "") logical.pop();
  return logical;
}

function splitOutsideQuotes(value: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (char === separator && !quoted) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

function indexOfOutsideQuotes(value: string, needle: string): number {
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    if (char === '"') quoted = !quoted;
    else if (char === needle && !quoted) return index;
  }
  return -1;
}

function parseParamValue(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\^'/g, '"').replace(/\^n/gi, "\n").replace(/\^\^/g, "^");
  }
  return value;
}

export function parseContentLine(line: string, lineNumber?: number): IcsProperty {
  const colon = indexOfOutsideQuotes(line, ":");
  if (colon <= 0) throw new IcsError("属性行缺少名称或值分隔符", lineNumber);
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  if (value.includes("\u0000")) throw new IcsError("属性值包含非法控制字符", lineNumber);
  const segments = splitOutsideQuotes(head, ";");
  const nameToken = segments.shift()?.trim() ?? "";
  if (!nameToken) throw new IcsError("属性名称为空", lineNumber);
  const dot = nameToken.indexOf(".");
  const group = dot > 0 ? nameToken.slice(0, dot) : undefined;
  const name = (dot > 0 ? nameToken.slice(dot + 1) : nameToken).toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(name)) throw new IcsError(`属性名称无效：${name}`, lineNumber);
  const params: IcsParameter[] = [];
  for (const segment of segments) {
    const equals = indexOfOutsideQuotes(segment, "=");
    if (equals <= 0) throw new IcsError(`参数格式无效：${segment}`, lineNumber);
    const paramName = segment.slice(0, equals).trim().toUpperCase();
    const values = splitOutsideQuotes(segment.slice(equals + 1), ",").map(parseParamValue);
    params.push({ name: paramName, values });
  }
  return { name, group, params, value, raw: line };
}

export function quoteParamValue(value: string): string {
  return /[:;,"\n]/.test(value) || value !== value.trim() || value === "" ? `"${value.replace(/"/g, "")}"` : value;
}

export function buildContentLine(name: string, value: string, params: IcsParameter[] = [], group?: string): string {
  const head = `${group ? `${group}.` : ""}${name.toUpperCase()}`;
  const paramText = params
    .filter((param) => param.values.length > 0)
    .map((param) => `${param.name.toUpperCase()}=${param.values.map(quoteParamValue).join(",")}`)
    .join(";");
  return `${head}${paramText ? `;${paramText}` : ""}:${value}`;
}

export function foldContentLine(line: string): string {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    const limit = chunks.length === 0 ? 75 : 74;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(current);
      current = "";
      currentBytes = 0;
    }
    current += char;
    currentBytes += charBytes;
  }
  chunks.push(current);
  return chunks.join("\r\n ");
}

export function formatTextValue(value: string): string {
  return escapeTextValue(value);
}
