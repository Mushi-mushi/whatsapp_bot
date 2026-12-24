import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeneralCard } from "./GeneralCard";
import { config } from "@/test/fixtures";
import { FieldValidationProvider } from "./fields";

afterEach(cleanup);

describe("retention controls", () => {
  it("edits the siesta allowance and rejects non-positive or fractional counts", () => {
    const change = vi.fn();
    render(<FieldValidationProvider><GeneralCard config={config} onChange={change} /></FieldValidationProvider>);
    const field = screen.getByRole("spinbutton", { name: "Maximum bot.siesta calls" });
    expect((field as HTMLInputElement).value).toBe("1");
    fireEvent.change(field, { target: { value: "3" } });
    expect(change).toHaveBeenLastCalledWith({ siestaMaxCalls: 3 });
    change.mockClear();
    for (const value of ["0", "1.5", ""]) {
      fireEvent.change(field, { target: { value } });
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(change).not.toHaveBeenCalled();
    }
  });

  it("shows saved policy and publishes edits through the global configuration workflow", () => {
    const change = vi.fn();
    render(<FieldValidationProvider><GeneralCard config={config} onChange={change} /></FieldValidationProvider>);
    expect((screen.getByRole("spinbutton", { name: "Analytics retention (days)" }) as HTMLInputElement).value).toBe("90");
    expect((screen.getByRole("spinbutton", { name: "Delivery retention (days)" }) as HTMLInputElement).value).toBe("30");
    expect((screen.getByRole("spinbutton", { name: "AI memory retention (days)" }) as HTMLInputElement).value).toBe("90");
    fireEvent.click(screen.getByRole("switch", { name: "Automatic cleanup" }));
    expect(change).toHaveBeenLastCalledWith({ retentionEnabled: false });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Analytics retention (days)" }), { target: { value: "180" } });
    expect(change).toHaveBeenLastCalledWith({ analyticsRetentionDays: 180 });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Delivery retention (days)" }), { target: { value: "60" } });
    expect(change).toHaveBeenLastCalledWith({ deliveryRetentionDays: 60 });
    fireEvent.change(screen.getByRole("spinbutton", { name: "AI memory retention (days)" }), { target: { value: "180" } });
    expect(change).toHaveBeenLastCalledWith({ memoryRetentionDays: 180 });
    expect(screen.getByText(/Age since queued/)).toBeTruthy();
  });

  it.each(["", "0", "1.5", "3651"])("keeps invalid retention draft %s without publishing a fallback", (value) => {
    const change = vi.fn();
    render(<FieldValidationProvider><GeneralCard config={config} onChange={change} /></FieldValidationProvider>);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Analytics retention (days)" }), { target: { value } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(change).not.toHaveBeenCalled();
  });
});
