import { row, save } from "./shared.js";
interface Module {
  moduleId: string;
  state(): string;
  children: { allTests(): Iterable<{ fullName: string; result(): { state: string } }> };
}
export default class VitestReporter {
  onTestRunEnd(modules: Module[], errors: unknown[] = [], reason?: string) {
    const tests = modules.flatMap((m) =>
      [...m.children.allTests()].map((t) => row(m.moduleId, t.fullName, t.result().state)),
    );
    save(
      "vitest",
      tests,
      errors.length === 0 &&
        reason !== "interrupted" &&
        modules.every(
          (m) =>
            m.state() !== "failed" ||
            [...m.children.allTests()].some((t) => t.result().state === "failed"),
        ),
    );
  }
}
