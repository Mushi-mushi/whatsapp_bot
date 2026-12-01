import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, type ActiveMute } from "@/lib/api";
import { MutesCard } from "./MutesCard";

const mute: ActiveMute = {
  chatId: "group@g.us", senderId: "34600000001@s.whatsapp.net",
  chatName: "Friends", displayName: "Alice", until: Date.now() + 60_000,
};
const clients: QueryClient[] = [];
beforeEach(() => {
  vi.spyOn(api, "getMutes").mockResolvedValue({ mutes: [mute], sampledAt: Date.now() });
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.restoreAllMocks();
});
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(<QueryClientProvider client={client}><MutesCard /></QueryClientProvider>);
}

describe("active mutes", () => {
  it("confirms a scoped cancellation and refreshes the list on success", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const cancel = vi.spyOn(api, "cancelMute").mockImplementation(async () => {
      vi.mocked(api.getMutes).mockResolvedValue({ mutes: [], sampledAt: Date.now() });
      return { ok: true, announcementQueued: true };
    });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel mute for Alice in Friends" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Fake-debt charges and forced sleep will not change"));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith({
      chatId: mute.chatId, senderId: mute.senderId, expectedUntil: mute.until,
    }));
    expect(await screen.findByText("No active mutes.")).toBeTruthy();
    expect(screen.getByText("Mute cancelled for Alice in Friends. Chat announcement queued.")).toBeTruthy();
  });

  it("does not cancel when declined and reports cancellation failures", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const cancel = vi.spyOn(api, "cancelMute").mockRejectedValue(new Error("Mute changed; refresh"));
    mount();
    const button = await screen.findByRole("button", { name: "Cancel mute for Alice in Friends" });
    fireEvent.click(button);
    expect(cancel).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toContain("Mute changed; refresh");
    expect(screen.queryByText("No active mutes.")).toBeNull();
  });

  it("disables cancellation while the request is pending", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let finish!: () => void;
    vi.spyOn(api, "cancelMute").mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve({ ok: true, announcementQueued: true });
    }));
    mount();
    const button = await screen.findByRole("button", { name: "Cancel mute for Alice in Friends" }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    expect((screen.getByRole("button", { name: "Refresh mutes" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish());
    await screen.findByText("Mute cancelled for Alice in Friends. Chat announcement queued.");
  });

  it("shows loading, empty, and retryable query errors distinctly", async () => {
    vi.mocked(api.getMutes).mockRejectedValue(new Error("Mutes unavailable"));
    mount();
    expect(screen.getByText("Loading active mutes...")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain("Mutes unavailable");
    expect(screen.queryByText("No active mutes.")).toBeNull();
    vi.mocked(api.getMutes).mockResolvedValue({ mutes: [], sampledAt: Date.now() });
    fireEvent.click(screen.getByRole("button", { name: "Retry mutes" }));
    expect(await screen.findByText("No active mutes.")).toBeTruthy();
  });
});
