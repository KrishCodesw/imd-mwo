import { describe, expect, it } from "vitest";
import type { SheetDocument } from "../src/sheet.js";
import { renderSheetHtml } from "../src/sheet-html.js";

const document: SheetDocument = {
  sheet_id: "sheet-1",
  sheet_date: "2026-10-28",
  month: "2026-10",
  location: null,
  generated_at: "2026-10-28T06:30:00.000Z",
  generated_by: "admin@mwo.local",
  rows: [
    {
      sheet_date: "2026-10-28",
      location: "MWO",
      date: "2026-10-29",
      name: "Aarti Thakur",
      designation: "Meteorologist-A",
      duty: "E",
      leave_type: null,
      remark: "",
      kind: "roster",
    },
    {
      sheet_date: "2026-10-28",
      location: "Juhu",
      date: "2026-10-29",
      name: "Amit Kumar",
      designation: "Scientific Assistant",
      duty: "EJ",
      leave_type: "Restricted Holiday",
      remark: "In place of D1",
      kind: "leave",
    },
  ],
  warnings: [{
    code: "CANCELLED_ROWS_UNAVAILABLE",
    message: "Cancelled rows need the cover and swap ledger (Issue #10), so none are shown.",
  }],
  source: {
    rules_version: "docs/rules.md working baseline 1.0",
    roster_version: null,
    roster_month: "2026-10",
  },
};

describe("renderSheetHtml", () => {
  it("renders one table per duty date", () => {
    const html = renderSheetHtml(document);
    expect(html.match(/data-duty-date="2026-10-29"/g)).toHaveLength(1);
    expect(html).toContain("Aarti Thakur");
    expect(html).toContain("Amit Kumar");
    expect(html).toContain("Restricted Holiday");
  });

  it("keeps the duty code and the remark verbatim", () => {
    const html = renderSheetHtml(document);
    expect(html).toContain('<td class="duty">EJ</td>');
    expect(html).toContain("In place of D1");
  });

  it("escapes text instead of injecting it as markup", () => {
    const html = renderSheetHtml({
      ...document,
      rows: [{ ...document.rows[0]!, name: "<script>alert(1)</script>", remark: 'a & b "c"' }],
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("a &amp; b &quot;c&quot;");
  });

  it("prints no signature block while the signing authority is unconfirmed", () => {
    const html = renderSheetHtml(document);
    expect(html).not.toContain("For Head");
    expect(html).not.toContain("Signature");
    expect(html).toContain("not confirmed (docs/admin-questions.md F2 and F3)");
  });

  it("shows the generation warnings", () => {
    const html = renderSheetHtml(document);
    expect(html).toContain("Generation notes");
    expect(html).toContain("CANCELLED_ROWS_UNAVAILABLE");
  });

  it("says so when there are no rows", () => {
    const html = renderSheetHtml({ ...document, rows: [], warnings: [] });
    expect(html).toContain("No rows were generated for this sheet.");
  });

  it("includes print styles", () => {
    expect(renderSheetHtml(document)).toContain("@media print");
  });
});
