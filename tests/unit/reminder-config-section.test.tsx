// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReminderConfigSection } from "@/components/settings/ReminderConfigSection";

beforeEach(() => {
  vi.clearAllMocks();
});

function lastJson(onChange: ReturnType<typeof vi.fn>): Record<string, unknown> {
  expect(onChange).toHaveBeenCalled();
  return JSON.parse(String(onChange.mock.calls[onChange.mock.calls.length - 1][0])) as Record<string, unknown>;
}

describe("ReminderConfigSection", () => {
  it("renders the stored intervals", () => {
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({
          intervalDays: [5, 10],
          maxReminders: 4,
          quoteIntervalDays: [2, 6],
        })}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/reminder intervals/i)).toHaveValue("5, 10");
    expect(screen.getByLabelText(/quote follow-up intervals/i)).toHaveValue("2, 6");
    expect(screen.getByLabelText(/maximum reminders/i)).toHaveValue(4);
    expect(screen.queryByLabelText(/delivery channel/i)).toBeNull();
    expect(screen.queryByLabelText(/appointment reminder texts/i)).toBeNull();
  });

  it("defaults cleanly when the stored JSON is empty", () => {
    render(<ReminderConfigSection reminderConfigJson="" onChange={vi.fn()} />);

    expect(screen.getByLabelText(/reminder intervals/i)).toHaveValue("7, 14, 21");
    expect(screen.getByLabelText(/quote follow-up intervals/i)).toHaveValue("3, 7, 14");
    expect(screen.getByLabelText(/maximum reminders/i)).toHaveValue(3);
  });

  it("emits the interval config without legacy channel/appointmentSms keys", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({
          intervalDays: [5, 10],
          maxReminders: 4,
          quoteIntervalDays: [2, 6],
          channel: "sms",
          appointmentSms: true,
        })}
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText(/reminder intervals/i);
    await user.clear(input);
    await user.type(input, "6, 12");
    await user.tab();

    const emitted = lastJson(onChange);
    expect(emitted.intervalDays).toEqual([6, 12]);
    expect(emitted.maxReminders).toBe(4);
    expect(emitted.quoteIntervalDays).toEqual([2, 6]);
    expect(emitted).not.toHaveProperty("channel");
    expect(emitted).not.toHaveProperty("appointmentSms");
  });

  it("persists edited quote follow-up intervals on blur, keeping defaults when invalid", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ReminderConfigSection reminderConfigJson={JSON.stringify({ intervalDays: [7] })} onChange={onChange} />);

    const input = screen.getByLabelText(/quote follow-up intervals/i);
    await user.clear(input);
    await user.type(input, "4, 9");
    await user.tab();

    expect(lastJson(onChange).quoteIntervalDays).toEqual([4, 9]);

    await user.clear(input);
    await user.type(input, "soon");
    await user.tab();

    expect(lastJson(onChange).quoteIntervalDays).toEqual([3, 7, 14]);
  });

  it("caps maxReminders between 1 and 10 on save", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ReminderConfigSection reminderConfigJson="" onChange={onChange} />);

    const input = screen.getByLabelText(/maximum reminders/i);
    await user.clear(input);
    await user.type(input, "99");
    await user.tab();

    expect(lastJson(onChange).maxReminders).toBe(10);
  });
});
