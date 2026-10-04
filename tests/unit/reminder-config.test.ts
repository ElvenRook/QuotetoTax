import { describe, expect, it } from "vitest";
import {
  parseReminderConfig,
  DEFAULT_REMINDER_CONFIG,
  channelSendsEmail,
  channelSendsSms,
} from "@/lib/reminder-config";

describe("parseReminderConfig", () => {
  it("returns defaults for null/undefined/empty input", () => {
    expect(parseReminderConfig(null)).toEqual(DEFAULT_REMINDER_CONFIG);
    expect(parseReminderConfig(undefined)).toEqual(DEFAULT_REMINDER_CONFIG);
    expect(parseReminderConfig("")).toEqual(DEFAULT_REMINDER_CONFIG);
  });

  it("returns defaults for unparseable JSON", () => {
    expect(parseReminderConfig("{not json")).toEqual(DEFAULT_REMINDER_CONFIG);
    expect(parseReminderConfig('"a string"')).toEqual(DEFAULT_REMINDER_CONFIG);
    expect(parseReminderConfig("42")).toEqual(DEFAULT_REMINDER_CONFIG);
  });

  it("keeps the pre-existing invoice interval/max shape", () => {
    const cfg = parseReminderConfig(JSON.stringify({ intervalDays: [5, 10, 20], maxReminders: 5 }));
    expect(cfg.intervalDays).toEqual([5, 10, 20]);
    expect(cfg.maxReminders).toBe(5);
    expect(cfg.channel).toBe("email");
    expect(cfg.quoteIntervalDays).toEqual([3, 7, 14]);
    expect(cfg.appointmentSms).toBe(false);
  });

  it("parses the channel and falls back on unknown values", () => {
    expect(parseReminderConfig(JSON.stringify({ channel: "sms" })).channel).toBe("sms");
    expect(parseReminderConfig(JSON.stringify({ channel: "both" })).channel).toBe("both");
    expect(parseReminderConfig(JSON.stringify({ channel: "carrier-pigeon" })).channel).toBe("email");
    expect(parseReminderConfig(JSON.stringify({ channel: 7 })).channel).toBe("email");
  });

  it("parses quote follow-up intervals, dropping non-positive/NaN entries", () => {
    const cfg = parseReminderConfig(
      JSON.stringify({ quoteIntervalDays: [2, 0, -1, NaN, "x", 9] }),
    );
    expect(cfg.quoteIntervalDays).toEqual([2, 9]);
    expect(parseReminderConfig(JSON.stringify({ quoteIntervalDays: [] })).quoteIntervalDays).toEqual([3, 7, 14]);
    expect(parseReminderConfig(JSON.stringify({ quoteIntervalDays: "soon" })).quoteIntervalDays).toEqual([3, 7, 14]);
  });

  it("treats appointmentSms as opt-in (only literal true enables it)", () => {
    expect(parseReminderConfig(JSON.stringify({ appointmentSms: true })).appointmentSms).toBe(true);
    expect(parseReminderConfig(JSON.stringify({ appointmentSms: "true" })).appointmentSms).toBe(false);
    expect(parseReminderConfig(JSON.stringify({})).appointmentSms).toBe(false);
  });

  it("caps maxReminders at 10 and rejects non-positive values", () => {
    expect(parseReminderConfig(JSON.stringify({ maxReminders: 99 })).maxReminders).toBe(10);
    expect(parseReminderConfig(JSON.stringify({ maxReminders: 0 })).maxReminders).toBe(3);
    expect(parseReminderConfig(JSON.stringify({ maxReminders: -5 })).maxReminders).toBe(3);
    expect(parseReminderConfig(JSON.stringify({ maxReminders: "many" })).maxReminders).toBe(3);
  });

  it("ignores unknown legacy fields", () => {
    const cfg = parseReminderConfig(JSON.stringify({ somethingLegacy: true, intervalDays: [4] }));
    expect(cfg).toEqual({
      ...DEFAULT_REMINDER_CONFIG,
      intervalDays: [4],
    });
  });
});

describe("channel helpers", () => {
  it("email channel sends email only", () => {
    expect(channelSendsEmail("email")).toBe(true);
    expect(channelSendsSms("email")).toBe(false);
  });

  it("sms channel sends SMS only", () => {
    expect(channelSendsEmail("sms")).toBe(false);
    expect(channelSendsSms("sms")).toBe(true);
  });

  it("both channel sends on each", () => {
    expect(channelSendsEmail("both")).toBe(true);
    expect(channelSendsSms("both")).toBe(true);
  });
});
