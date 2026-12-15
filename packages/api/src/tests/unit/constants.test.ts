import { describe, test, expect } from "bun:test";
import {
  INVITE_EXPIRY_DAYS,
  LATE_CANCEL_THRESHOLD_MS,
  calculateCancellationFee,
  GROUP_SERIES_DISCLAIMER,
} from "../../shared/constants";

describe("Shared Constants", () => {
  test("INVITE_EXPIRY_DAYS is 7", () => {
    expect(INVITE_EXPIRY_DAYS).toBe(7);
  });

  test("late cancellation cutoff is 24 hours", () => {
    expect(LATE_CANCEL_THRESHOLD_MS).toBe(24 * 60 * 60 * 1000);
  });

  test("cancellation fee is 20% rounded to the nearest Mark", () => {
    expect(calculateCancellationFee(42)).toBe(8);
    expect(calculateCancellationFee(20)).toBe(4);
    expect(calculateCancellationFee(22)).toBe(4);
    expect(calculateCancellationFee(5)).toBe(1);
    expect(calculateCancellationFee(2)).toBe(0);
    expect(calculateCancellationFee(0)).toBe(0);
    expect(calculateCancellationFee(Number.NaN)).toBe(0);
  });

  test("P3: GROUP_SERIES_DISCLAIMER carries the full-series commitment meaning", () => {
    // PRD-required meaning: full-series commitment / cannot opt out / missed
    // sessions cancelled less than 24 hours before start are non-refundable / confirm availability for all dates.
    expect(GROUP_SERIES_DISCLAIMER).toMatch(/cannot opt out/i);
    expect(GROUP_SERIES_DISCLAIMER).toMatch(/non-refundable/i);
    expect(GROUP_SERIES_DISCLAIMER).toMatch(/available for all/i);
    expect(GROUP_SERIES_DISCLAIMER).toMatch(/full-series commitment/i);
  });
});
