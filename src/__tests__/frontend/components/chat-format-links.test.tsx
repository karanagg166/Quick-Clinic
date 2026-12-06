// @vitest-environment happy-dom
import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderFormattedMessage } from "@/components/chat/formatMessage";

function renderText(text: string, role = "PATIENT") {
  return render(<p>{renderFormattedMessage(text, false, role)}</p>);
}

describe("chat message links", () => {
  it("renders same-site paths as in-app links", () => {
    renderText("[Book a slot](/patient/findDoctors)");
    expect(screen.getByRole("link", { name: "Book a slot" }).getAttribute("href")).toBe("/patient/findDoctors");
  });

  it("does not turn a backslash path into an in-app link, since browsers resolve /\\host off-site", () => {
    renderText("[Book a slot](/\\evil.example/login)");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Book a slot")).toBeTruthy();
  });
});
