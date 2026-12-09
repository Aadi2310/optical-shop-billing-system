import { describe, expect, it } from "vitest";
import { normalizeMobile } from "@/lib/schemas/customers";
import { createBillSchema } from "@/lib/schemas/bill";
import { billSequenceKey, formatBillNumber } from "@/lib/bill-number";
import { formatMoney } from "@/lib/money";

describe("M3 customer and M4 bill rules", () => {
  it.each([
    ["+91 98765-43210", "9876543210"], ["91 98765 43210", "9876543210"], ["098765 43210", "9876543210"], ["98765-43210", "9876543210"],
  ])("normalizes mobile %s", (input, expected) => expect(normalizeMobile(input)).toBe(expected));

  it("uses Asia/Kolkata financial-year boundaries for bill numbers", () => {
    expect(billSequenceKey("PO", new Date("2026-03-31T18:29:00.000Z"))).toBe("PO/2025-26");
    expect(billSequenceKey("PO", new Date("2026-03-31T18:30:00.000Z"))).toBe("PO/2026-27");
    expect(formatBillNumber("PO", "2026-27", 42)).toBe("PO/2026-27/00042");
  });

  it("keeps money exact and grouped in Indian numbering", () => {
    expect(formatMoney("125000.55")).toBe("₹1,25,000.55");
  });

  it("requires a valid cylinder-axis pair and exact money strings", () => {
    const valid = {
      customer_name: "Rahul Deshmukh", mobile: "9876543210", order_date: "2026-12-08", frame_model: "", lens_type_code: "PG", lens_description: "",
      prescription: { right: { distance: { sph: "-1.25", cyl: "-0.75", axis: "90.5" }, near: { sph: "", cyl: "", axis: "" } }, left: { distance: { sph: "-1.00", cyl: "-0.50", axis: "85.25" }, near: { sph: "", cyl: "", axis: "" } } },
      items: { frame: "1,500", glass: "2200.00", others: "0", others_description: "" }, advance: { amount: "1,000", method: "UPI" },
    };
    const parsed = createBillSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items.frame).toBe("1500.00");
      expect(parsed.data.prescription?.right.distance.axis).toBe(90.5);
      expect(parsed.data.prescription?.left.distance.axis).toBe(85.25);
    }
    expect(createBillSchema.safeParse({ ...valid, prescription: { ...valid.prescription, right: { ...valid.prescription.right, distance: { ...valid.prescription.right.distance, axis: "90.123" } } } }).success).toBe(false);
    expect(createBillSchema.safeParse({ ...valid, prescription: { ...valid.prescription, right: { ...valid.prescription.right, distance: { ...valid.prescription.right.distance, axis: "180.01" } } } }).success).toBe(false);
    expect(createBillSchema.safeParse({ ...valid, prescription: { ...valid.prescription, right: { ...valid.prescription.right, distance: { ...valid.prescription.right.distance, axis: "" } } } }).success).toBe(false);
    expect(createBillSchema.safeParse({ ...valid, items: { ...valid.items, frame: "1.005" } }).success).toBe(false);
    expect(createBillSchema.safeParse({ ...valid, advance: { amount: "9999", method: "CASH" } }).success).toBe(false);
  });
});
