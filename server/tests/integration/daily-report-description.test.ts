// Description of a daily report is rich text: it is sanitized and must contain text.
//
//   bun --env-file=.env.development test tests/integration/daily-report-description.test.ts

import { describe, test, expect } from "bun:test";
import { cleanDescription } from "@/modules/daily-reports/daily-report.service";

describe("cleanDescription", () => {
  test("keeps editor formatting", () => {
    expect(cleanDescription("<p>Inspeksi <strong>visual</strong></p><ul><li>las</li></ul>")).toBe("<p>Inspeksi <strong>visual</strong></p><ul><li>las</li></ul>");
  });

  test("strips scripts and event handlers", () => {
    const out = cleanDescription('<p onclick="x()">hi</p><script>alert(1)</script>');
    expect(out).not.toContain("script");
    expect(out).not.toContain("onclick");
    expect(out).toContain("hi");
  });

  test("rejects an empty editor value with 400", () => {
    for (const empty of ["", "   ", "<p></p>", "<p>&nbsp;</p>", "<p> </p><ul><li></li></ul>"]) {
      expect(() => cleanDescription(empty)).toThrow(expect.objectContaining({ status: 400 }));
    }
  });
});
