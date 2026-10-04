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
  it("renders the stored channel and intervals", () => {
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({
          intervalDays: [5, 10],
          maxReminders: 4,
          quoteIntervalDays: [2, 6],
          channel: "sms",
          appointmentSms: true,
        })}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/delivery channel/i)).toHaveValue("sms");
    expect(screen.getByLabelText(/reminder intervals/i)).toHaveValue("5, 10");
    expect(screen.getByLabelText(/quote follow-up intervals/i)).toHaveValue("2, 6");
    expect(screen.getByLabelText(/maximum reminders/i)).toHaveValue(4);
    expect(screen.getByLabelText(/appointment reminder texts/i)).toBeChecked();
  });

  it("defaults cleanly when the stored JSON is empty", () => {
    render(<ReminderConfigSection reminderConfigJson="" onChange={vi.fn()} />);

    expect(screen.getByLabelText(/delivery channel/i)).toHaveValue("email");
    expect(screen.getByLabelText(/reminder intervals/i)).toHaveValue("7, 14, 21");
    expect(screen.getByLabelText(/quote follow-up intervals/i)).toHaveValue("3, 7, 14");
    expect(screen.getByLabelText(/appointment reminder texts/i)).not.toBeChecked();
  });

  it("emits the channel change while preserving other config fields", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({
          intervalDays: [5, 10],
          maxReminders: 4,
          quoteIntervalDays: [2, 6],
          channel: "email",
          appointmentSms: false,
        })}
        onChange={onChange}
      />,
    );

    await user.selectOptions(screen.getByLabelText(/delivery channel/i), "both");

    const emitted = lastJson(onChange);
    expect(emitted.channel).toBe("both");
    expect(emitted.intervalDays).toEqual([5, 10]);
    expect(emitted.maxReminders).toBe(4);
    expect(emitted.quoteIntervalDays).toEqual([2, 6]);
    expect(emitted.appointmentSms).toBe(false);
  });

  it("emits appointmentSms when toggled, preserving the channel", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({ channel: "sms", intervalDays: [7] })}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByLabelText(/appointment reminder texts/i));

    const emitted = lastJson(onChange);
    expect(emitted.appointmentSms).toBe(true);
    expect(emitted.channel).toBe("sms");
    expect(emitted.intervalDays).toEqual([7]);
  });

  it("persists edited quote follow-up intervals on blur, keeping defaults when invalid", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ReminderConfigSection
        reminderConfigJson={JSON.stringify({ channel: "email", intervalDays: [7] })}
        onChange={onChange}
      />,
    );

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
});
