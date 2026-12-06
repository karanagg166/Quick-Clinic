import { describe, expect, it } from "vitest";
import { buildCalendarEvent, escapeIcsText, foldIcsLine, toIcsUtc } from "@/lib/calendarInvite";

describe("calendar invite", () => {
  const start = new Date("2026-12-07T04:30:00.000Z"); // 10:00 IST
  const end = new Date("2026-12-07T05:00:00.000Z");

  it("writes times in UTC so every calendar app shows the clinic time correctly", () => {
    expect(toIcsUtc(start)).toBe("20261207T043000Z");
    const ics = buildCalendarEvent({ uid: "appt_1", start, end, title: "Visit", stamp: start });
    expect(ics).toContain("DTSTART:20261207T043000Z\r\n");
    expect(ics).toContain("DTEND:20261207T050000Z\r\n");
    expect(ics).toContain("UID:appt_1@quick-clinic\r\n");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes commas, semicolons and newlines in text", () => {
    expect(escapeIcsText("Clinic Road, Delhi; Gate 2\nAsk at desk")).toBe("Clinic Road\\, Delhi\\; Gate 2\\nAsk at desk");
    const ics = buildCalendarEvent({ uid: "a", start, end, title: "Visit", location: "12, MG Road", stamp: start });
    expect(ics).toContain("LOCATION:12\\, MG Road");
  });

  it("folds long lines at 75 octets, including multi-byte text", () => {
    const folded = foldIcsLine(`DESCRIPTION:${"₹".repeat(60)}`);
    for (const line of folded.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(folded.split("\r\n").slice(1).every((l) => l.startsWith(" "))).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(`DESCRIPTION:${"₹".repeat(60)}`);
  });

  it("refuses an event that ends before it starts", () => {
    expect(() => buildCalendarEvent({ uid: "a", start: end, end: start, title: "Visit" })).toThrow();
  });
});
