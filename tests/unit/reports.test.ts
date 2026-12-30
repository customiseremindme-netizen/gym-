import { describe, expect, it, vi } from "vitest";
import { rangeText } from "@/lib/admin/format";
import { mayRead, reportSort, reportTotals, sortReport, type Report } from "@/lib/admin/reports";
import { permissionsForRole } from "@/lib/auth/permissions";
import { toCsv } from "@/lib/csv";

vi.mock("server-only", () => ({}));

const report: Report = {
  columns: [
    { label: "Product", kind: "text" },
    { label: "Units", kind: "count", sum: true },
    { label: "Profit", kind: "money", sum: true },
    { label: "Customers", kind: "count" },
  ],
  rows: [
    ["Ragi 10", 5, null, 2],
    ["Ragi 2", 12, 300, 3],
    ["Almonds", 1, -50, 1],
  ],
  hrefs: ["/a", null, "/c"],
};

describe("reports", () => {
  it("sorts words, figures and empty cells, and keeps each row's link", () => {
    expect(sortReport(report, "0").rows.map((r) => r[0])).toEqual(["Almonds", "Ragi 2", "Ragi 10"]);
    expect(sortReport(report, "0-za").rows.map((r) => r[0])).toEqual(["Ragi 10", "Ragi 2", "Almonds"]);
    expect(sortReport(report, "1-desc").rows.map((r) => r[1])).toEqual([12, 5, 1]);
    expect(sortReport(report, "2").rows.map((r) => r[2])).toEqual([-50, 300, null]);
    expect(sortReport(report, "2-desc").rows.map((r) => r[2])).toEqual([300, -50, null]);
    expect(sortReport(report, "0").hrefs).toEqual(["/c", null, "/a"]);
    expect(sortReport(report, "9; DROP TABLE orders").rows).toEqual(report.rows);
    expect(reportSort(report.columns[0]!, 0)).toEqual(["0", "0-za"]);
    expect(reportSort(report.columns[1]!, 1)).toEqual(["1-desc", "1"]);
  });

  it("adds up only what can be added up", () => {
    expect(reportTotals(report).map((t) => [t.label, t.value])).toEqual([
      ["Units", 18],
      ["Profit", 250],
    ]);
    expect(reportTotals({ ...report, rows: [["Ragi", 1, null, 1]] })[1]!.value).toBeNull();
  });

  it("keeps order details from staff who may not see orders", () => {
    const marketing = permissionsForRole("marketing");
    expect(mayRead("products", marketing)).toBe(true);
    expect(mayRead("tax", marketing)).toBe(false);
    expect(mayRead("tax", permissionsForRole("owner"))).toBe(true);
  });

  it("writes days and negative amounts plainly", () => {
    expect(rangeText({ fromStr: "2026-12-02", toStr: "2026-12-31" })).toBe("2 Dec to 31 Dec 2026");
    expect(rangeText({ fromStr: "2026-12-31", toStr: "2027-01-02" })).toBe("31 Dec 2026 to 2 Jan 2027");
    expect(rangeText({ fromStr: "2026-12-31", toStr: "2026-12-31" })).toBe("31 Dec 2026");
    expect(toCsv(["A", "B"], [["-12.50", "=1+1"]])).toBe("A,B\r\n-12.50,'=1+1");
  });
});
