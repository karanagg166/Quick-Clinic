import { describe, expect, it } from "vitest";
import { doctorDisplayName, formatRupees, humanizeEnum } from "@/lib/utils";

describe("display helpers", () => {
  it("turns stored enum values into readable words", () => {
    expect(humanizeEnum("GENERAL_PHYSICIAN")).toBe("General physician");
    expect(humanizeEnum("LAB_REPORT")).toBe("Lab report");
    expect(humanizeEnum(undefined)).toBe("");
    expect(humanizeEnum("  ")).toBe("");
  });

  it("prefixes doctor names once", () => {
    expect(doctorDisplayName("Kavya Mehta")).toBe("Dr. Kavya Mehta");
    expect(doctorDisplayName("Dr. Kavya Mehta")).toBe("Dr. Kavya Mehta");
    expect(doctorDisplayName("")).toBe("Doctor");
  });

  it("formats rupees with Indian grouping and no decimals", () => {
    expect(formatRupees(42600)).toBe("₹42,600");
    expect(formatRupees(1234567.8)).toBe("₹12,34,568");
    expect(formatRupees(undefined)).toBe("₹0");
  });
});
