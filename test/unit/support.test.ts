import os from "node:os";
import { describe, expect, it } from "vitest";
import { bugReportUrl } from "../../src/cli/ui/support.js";

describe("bug report link", () => {
  it("pre-fills the issue form without secrets, URLs or the home folder", () => {
    const err = new Error(`Request to https://client-site.de/private failed with key sk-ant-api03-abcdefghijklmnopqrstuv in ${os.homedir()}/sites/x`);
    const url = new URL(bugReportUrl(err, { provider: "anthropic / claude-sonnet-5-5" }));
    expect(url.pathname).toMatch(/\/issues\/new$/);
    expect(url.searchParams.get("template")).toBe("bug_report.yml");
    const all = decodeURIComponent(url.search);
    expect(all).not.toContain("client-site.de");
    expect(all).not.toContain("sk-ant-api03");
    expect(all).not.toContain(os.homedir());
    expect(url.searchParams.get("provider")).toBe("anthropic / claude-sonnet-5-5");
    expect(url.href.length).toBeLessThan(3000);
  });
});
