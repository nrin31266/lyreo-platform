import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInstance } from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { adminI18nResources } from "@lyreo/i18n";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { CommunityLessons, LessonProcessingLimits } from "./CommunityLessons";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: vi.fn(),
}));

let client: QueryClient;

async function renderWithProviders(ui: React.ReactNode) {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    resources: adminI18nResources,
    lng: "en",
    ns: ["admin"],
  });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <TooltipProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </TooltipProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

afterEach(() => {
  cleanup();
  client.clear();
});

describe("CommunityLessons", () => {
  it("shows loading skeleton, empty state, and accessible search, filter pills, and sort control", async () => {
    let resolveRows!: (value: unknown[]) => void;
    vi.mocked(api).mockImplementation(
      () => new Promise((resolve) => (resolveRows = resolve)),
    );
    await renderWithProviders(<CommunityLessons />);
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "YouTube link, video ID, or title" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Needs review" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Public" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Sort by" })).toBeVisible();

    resolveRows([]);
    expect(await screen.findByText("No submissions")).toBeVisible();
  });

  it("renders table rows with level, channel, segment range, reports, and review actions", async () => {
    vi.mocked(api).mockResolvedValue([
      {
        id: "clip-1",
        videoId: "abc12345678",
        title: "Everyday English",
        channelTitle: "BBC Learning English",
        cefr: "B1",
        owners: 4,
        state: "PENDING",
        reports: "2, 5",
        startMs: 0,
        endMs: 60000,
        durationMs: 120000,
        latestJobId: "job-99",
      },
    ]);
    await renderWithProviders(<CommunityLessons />);

    expect(await screen.findByText("Everyday English")).toBeVisible();
    expect(screen.getAllByText("B1")[0]).toBeVisible();
    expect(screen.getByRole("link", { name: "Inspect job" })).toHaveAttribute(
      "href",
      "/jobs?job=job-99",
    );
    expect(screen.getByText("Awaiting review")).toBeVisible();
    expect(screen.getByText("Reported sentences 2, 5")).toBeVisible();
    expect(screen.getByText("00:00.000 – 01:00.000")).toBeVisible();
    expect(screen.getAllByText("4 learners")[0]).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons/clip-1/review?reject=true",
        { method: "POST" },
      ),
    );
  });

  it("passes filter pills and sort selections as backend query params", async () => {
    vi.mocked(api).mockResolvedValue([]);
    await renderWithProviders(<CommunityLessons />);

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons?page=0&video=&filter=ALL&sort=PRIORITY",
        expect.anything(),
      ),
    );

    await userEvent.click(screen.getByRole("button", { name: "Needs review" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons?page=0&video=&filter=NEEDS_REVIEW&sort=PRIORITY",
        expect.anything(),
      ),
    );

    await userEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
    await userEvent.click(screen.getByRole("option", { name: "Most learners" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons?page=0&video=&filter=NEEDS_REVIEW&sort=OWNERS",
        expect.anything(),
      ),
    );

    await userEvent.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons?page=0&video=&filter=ALL&sort=PRIORITY",
        expect.anything(),
      ),
    );
  });

  it("confirms and publishes a pending submission directly without leaving the table", async () => {
    vi.mocked(api).mockImplementation(async (url, init) => {
      if (init?.method === "POST") return { id: "published-copy-1" };
      return [
        {
          id: "clip-1",
          videoId: "abc12345678",
          title: "Everyday English",
          owners: 2,
          state: "PENDING",
          startMs: 0,
          endMs: 60000,
          durationMs: 120000,
        },
      ];
    });
    await renderWithProviders(<CommunityLessons />);

    await userEvent.click(await screen.findByRole("button", { name: "Review" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Approve and publish lesson?")).toBeVisible();
    expect(within(dialog).getByText(/Everyday English/)).toBeVisible();

    await userEvent.click(within(dialog).getByRole("button", { name: "Approve & publish" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons/clip-1/review?publish=true",
        { method: "POST" },
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("LessonProcessingLimits", () => {
  it("stays collapsed without fetching until opened, then edits and saves limits", async () => {
    vi.mocked(api).mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") return JSON.parse(String(init.body));
      return {
        free: 2,
        plus: 6,
        queue: 50,
        hourlyMinutes: 30,
        dailyMinutes: 120,
        reservePercent: 15,
        maxWaitHours: 24,
        groq: true,
        local: true,
        captions: true,
      };
    });

    await renderWithProviders(<LessonProcessingLimits />);
    expect(api).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "YouTube lesson processing" }));
    const queueInput = await screen.findByLabelText("Queue capacity");
    expect(queueInput).toHaveValue(50);
    expect(screen.queryByLabelText("Free creations per day")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Plus creations per day")).not.toBeInTheDocument();

    const groqSwitch = screen.getByRole("switch", { name: "Groq Full" });
    expect(groqSwitch).toBeChecked();
    const captionsSwitch = screen.getByRole("switch", { name: "Manual English captions" });
    expect(captionsSwitch).toBeChecked();

    fireEvent.change(queueInput, { target: { value: "60" } });
    fireEvent.click(groqSwitch);
    fireEvent.click(captionsSwitch);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/api/v1/admin/community-lessons/limits",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining('"queue":60'),
        }),
      ),
    );
    const putCall = vi.mocked(api).mock.calls.find(([, init]) => init?.method === "PUT");
    const savedPayload = JSON.parse(String(putCall?.[1]?.body));
    expect(savedPayload).toMatchObject({ free: 2, plus: 6, queue: 60, captions: false, groq: false });
    expect(await screen.findByText("Changes saved")).toBeVisible();
  });
});
