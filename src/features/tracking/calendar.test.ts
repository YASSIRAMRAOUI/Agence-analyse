import { describe, expect, it } from "vitest";
import { countWorkingDays, DEFAULT_WEEKLY_OFF, isWorkingDay, monthProgress, type CalendarConfig } from "./calendar";

const calendar = (holidays: string[] = [], weeklyOff = DEFAULT_WEEKLY_OFF): CalendarConfig => ({
  weeklyOff,
  holidays: new Set(holidays),
});

describe("working days", () => {
  it("works Monday to Saturday by default", () => {
    expect(isWorkingDay("2026-10-03", calendar())).toBe(true); // Saturday
    expect(isWorkingDay("2026-10-04", calendar())).toBe(false); // Sunday
    expect(isWorkingDay("2026-10-05", calendar())).toBe(true);
  });

  it("counts both ends and nothing for an inverted range", () => {
    expect(countWorkingDays("2026-10-01", "2026-10-31", calendar())).toBe(27);
    expect(countWorkingDays("2026-10-05", "2026-10-05", calendar())).toBe(1);
    expect(countWorkingDays("2026-10-06", "2026-10-05", calendar())).toBe(0);
  });

  it("removes holidays and other weekly days off", () => {
    expect(countWorkingDays("2026-10-01", "2026-10-31", calendar(["2026-10-08", "2026-10-04"]))).toBe(26);
    expect(countWorkingDays("2026-10-01", "2026-10-31", calendar([], [0, 6]))).toBe(22);
  });
});

describe("monthProgress", () => {
  it("matches the Excel sheet: data up to the 9th of October 2026", () => {
    // Excel on the 10th: 27 working days, 8 worked (today excluded), 19 remaining, T.E 8/27.
    expect(monthProgress("2026-10-15", "2026-10-09", calendar())).toEqual({
      start: "2026-10-01",
      end: "2026-10-31",
      asOf: "2026-10-09",
      total: 27,
      worked: 8,
      remaining: 19,
      ratio: 8 / 27,
    });
  });

  it("does not count a Sunday with sales as worked", () => {
    expect(monthProgress("2026-10-01", "2026-10-04", calendar()).worked).toBe(3);
  });

  it("has nothing worked before the first data of the month", () => {
    for (const asOf of [null, "2026-09-30"]) {
      expect(monthProgress("2026-10-01", asOf, calendar())).toMatchObject({ asOf: null, worked: 0, remaining: 27, ratio: 0 });
    }
  });

  it("stops at the end of the month", () => {
    expect(monthProgress("2026-10-01", "2026-11-12", calendar())).toMatchObject({ asOf: "2026-10-31", worked: 27, remaining: 0, ratio: 1 });
  });
});
