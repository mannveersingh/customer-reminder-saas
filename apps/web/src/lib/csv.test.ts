import { describe, expect, it } from "vitest";
import { csvCell, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quotes, commas, line breaks and Excel's BOM", () => {
    const text = '\uFEFFname,phone,address\r\n"Sharma, Ramesh",9876543210,"Lane 2\nKothrud"\r\n\r\n"Said ""hi""",9000000001,\r\n';
    expect(parseCsv(text)).toEqual([
      ["name", "phone", "address"],
      ["Sharma, Ramesh", "9876543210", "Lane 2\nKothrud"],
      ['Said "hi"', "9000000001", ""],
    ]);
  });

  it("reads a last line without a line break", () => {
    expect(parseCsv("a,b\nc,d")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
});

describe("export", () => {
  it("quotes cells that need it", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe("");
  });

  it("stops spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+91 test")).toBe("'+91 test");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@sum")).toBe("'@sum");
  });

  it("round-trips through the reader", () => {
    const rows = [
      ["name", "address"],
      ["शर्मा, जी", 'Line 1\n"Near temple"'],
    ];
    expect(toCsv(rows).startsWith("\uFEFF")).toBe(true);
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});
