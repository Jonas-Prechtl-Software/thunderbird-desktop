/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Conversion between the recurrences of Microsoft Graph events
 * (`patternedRecurrence`) and the recurrence rules of calendar items.
 */

import { cal } from "resource:///modules/calendar/calUtils.sys.mjs";

/**
 * iCalendar day codes of the Graph `dayOfWeek` values.
 */
const DAY_CODES = {
  sunday: "SU",
  monday: "MO",
  tuesday: "TU",
  wednesday: "WE",
  thursday: "TH",
  friday: "FR",
  saturday: "SA",
};

/**
 * iCalendar positions of the Graph `weekIndex` values.
 */
const WEEK_POSITIONS = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  last: -1,
};

/**
 * Build the BYDAY (and if needed BYSETPOS) parts of a rule for a pattern that
 * repeats on given days of the week, optionally in a given week of the month.
 *
 * @param {object} pattern - A Graph `recurrencePattern`.
 * @param {boolean} relative - Whether the days are relative to a week of the
 *   month (`index`).
 * @returns {string[]}
 */
function dayParts(pattern, relative) {
  const days = (pattern.daysOfWeek ?? []).map(day => {
    const code = DAY_CODES[day];
    if (!code) {
      throw new Error(`Unsupported day of week: ${day}`);
    }
    return code;
  });
  if (!days.length) {
    throw new Error(`Recurrence pattern ${pattern.type} without days of the week`);
  }
  if (!relative) {
    return [`BYDAY=${days.join(",")}`];
  }

  const position = WEEK_POSITIONS[pattern.index ?? "first"];
  if (!position) {
    throw new Error(`Unsupported week index: ${pattern.index}`);
  }
  // A single day is written as e.g. "2TU", which the event dialog can show.
  // Several days (e.g. the first weekday of the month) need BYSETPOS.
  if (days.length == 1) {
    return [`BYDAY=${position}${days[0]}`];
  }
  return [`BYDAY=${days.join(",")}`, `BYSETPOS=${position}`];
}

/**
 * Build the frequency parts of a rule from a Graph `recurrencePattern`.
 *
 * @param {object} pattern
 * @returns {string[]}
 */
function patternParts(pattern) {
  const parts = [];
  switch (pattern.type) {
    case "daily":
      parts.push("FREQ=DAILY");
      break;
    case "weekly":
      parts.push("FREQ=WEEKLY", ...dayParts(pattern, false));
      if (DAY_CODES[pattern.firstDayOfWeek]) {
        parts.push(`WKST=${DAY_CODES[pattern.firstDayOfWeek]}`);
      }
      break;
    case "absoluteMonthly":
      parts.push("FREQ=MONTHLY", `BYMONTHDAY=${pattern.dayOfMonth}`);
      break;
    case "relativeMonthly":
      parts.push("FREQ=MONTHLY", ...dayParts(pattern, true));
      break;
    case "absoluteYearly":
      parts.push("FREQ=YEARLY", `BYMONTH=${pattern.month}`, `BYMONTHDAY=${pattern.dayOfMonth}`);
      break;
    case "relativeYearly":
      parts.push("FREQ=YEARLY", `BYMONTH=${pattern.month}`, ...dayParts(pattern, true));
      break;
    default:
      throw new Error(`Unsupported recurrence pattern: ${pattern.type}`);
  }
  if (pattern.interval > 1) {
    parts.push(`INTERVAL=${pattern.interval}`);
  }
  return parts;
}

/**
 * Get the given day at the time of day of a reference date.
 *
 * @param {string} day - A date in YYYY-MM-DD form.
 * @param {calIDateTime} reference - Provides the time of day, time zone and
 *   whether the result is date-only.
 * @returns {calIDateTime}
 * @throws {Error} If `day` is not a valid date.
 */
export function onDayOf(day, reference) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  if (!match) {
    throw new Error(`Invalid date: ${day}`);
  }
  const result = reference.clone();
  result.resetTo(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    reference.hour,
    reference.minute,
    reference.second,
    reference.timezone
  );
  result.isDate = reference.isDate;
  return result;
}

/**
 * Convert the recurrence of a Graph series master into a recurrence rule.
 *
 * @param {object} recurrence - A Graph `patternedRecurrence`.
 * @param {calIDateTime} startDate - The start of the series master.
 * @returns {calIRecurrenceRule}
 * @throws {Error} If the recurrence uses something that can't be converted.
 */
export function graphRecurrenceToRule(recurrence, startDate) {
  if (!recurrence?.pattern) {
    throw new Error("Recurrence without a pattern");
  }
  const parts = patternParts(recurrence.pattern);
  const rule = cal.createRecurrenceRule(`RRULE:${parts.join(";")}`);

  const range = recurrence.range ?? { type: "noEnd" };
  switch (range.type) {
    case "noEnd":
      break;
    case "numbered":
      if (!(range.numberOfOccurrences > 0)) {
        throw new Error(`Invalid number of occurrences: ${range.numberOfOccurrences}`);
      }
      rule.count = range.numberOfOccurrences;
      break;
    case "endDate":
      // The end date is inclusive: an occurrence starting on it still
      // happens.
      rule.untilDate = onDayOf(range.endDate, startDate);
      break;
    default:
      throw new Error(`Unsupported recurrence range: ${range.type}`);
  }
  return rule;
}
