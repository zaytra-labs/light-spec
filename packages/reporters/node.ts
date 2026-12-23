import type { TestResult } from "../core/contracts.js";
import { row, save } from "./shared.js";

type Event = {
  type: string;
  data: {
    file?: string;
    name: string;
    nesting: number;
    details?: { type?: string };
    skip?: boolean | string;
    todo?: boolean | string;
  };
};
export default async function* nodeReporter(events: AsyncIterable<Event>): AsyncGenerator<string> {
  const tests: TestResult[] = [],
    names = new Map<string, string[]>();
  let complete = true;
  for await (const { type, data } of events) {
    if (!data.file) continue;
    const stack = names.get(data.file) ?? [];
    if (type === "test:start") {
      stack.length = data.nesting;
      stack.push(data.name);
      names.set(data.file, stack);
    } else if (type === "test:pass" || type === "test:fail") {
      if (data.details?.type === "suite") {
        if (type === "test:fail") complete = false;
        continue;
      }
      if (type === "test:fail" && data.nesting === 0 && data.file.endsWith(data.name)) {
        complete = false;
        continue;
      }
      const status =
        data.skip || data.todo ? "skipped" : type === "test:pass" ? "passed" : "failed";
      tests.push(row(data.file, [...stack.slice(0, data.nesting), data.name].join(" "), status));
    }
  }
  save("node", tests, complete);
  yield "";
}
