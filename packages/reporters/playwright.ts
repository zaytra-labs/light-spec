import { contracts, parseData, unique, type TestResult } from "../core/contracts.js";
import { row, save } from "./shared.js";

interface Annotation {
  type: string;
  description?: string;
}
interface Suite {
  type: string;
  title: string;
  parent?: Suite;
}
interface Case {
  parent?: Suite;
  id: string;
  title: string;
  location: { file: string };
  tags?: string[];
  annotations: Annotation[];
}
interface Result {
  status: string;
  annotations?: Annotation[];
}
export function recordExecution(
  info: { annotations: Annotation[] },
  event: TestResult["executions"][number],
) {
  info.annotations.push({ type: "light-spec:execution", description: JSON.stringify(event) });
}
export default class PlaywrightReporter {
  private tests = new Map<string, TestResult>();
  private selected = 0;
  private errors = false;
  onBegin(_config: unknown, suite: { allTests(): Case[] }) {
    this.selected = suite.allTests().length;
  }
  onError() {
    this.errors = true;
  }
  onTestEnd(test: Case, result: Result) {
    const entry = row(test.location.file, test.title, result.status);
    const suites: string[] = [];
    for (let s = test.parent; s; s = s.parent)
      if (s.type === "describe" && s.title) suites.unshift(s.title);
    entry.suites = suites;
    const scenarios: string[] = [],
      ui: string[] = [],
      surfaces: string[] = [];
    const addIds = (text: string) =>
      scenarios.push(...(text.match(/(?<![a-z][a-z0-9-]*:)\bSC-[a-z0-9]{4}\b/g) ?? []));
    addIds(test.title);
    for (const tag of test.tags ?? []) addIds(tag);
    for (const a of result.annotations ?? test.annotations) {
      const prefix = process.env.LIGHT_SPEC_ANNOTATION_PREFIX;
      const key =
        prefix && a.type.startsWith(prefix)
          ? a.type.slice(prefix.length)
          : a.type.replace(/^light-spec:/, "");
      if (!a.description) continue;
      if (key === "execution") entry.executions.push(JSON.parse(a.description));
      if (key === "sc") addIds(a.description);
      if (key === "ui") ui.push(a.description);
      if (["surface", "operation", "workflow", "http", "schedule"].includes(key))
        surfaces.push(a.description);
    }
    this.tests.set(
      test.id,
      parseData(
        contracts.result,
        { ...entry, scenarios: unique(scenarios), ui: unique(ui), surfaces: unique(surfaces) },
        "playwright",
      ),
    );
  }
  onEnd(result: { status: string }) {
    save(
      "playwright",
      [...this.tests.values()],
      !this.errors &&
        this.tests.size === this.selected &&
        ["passed", "failed"].includes(result.status),
    );
  }
}
