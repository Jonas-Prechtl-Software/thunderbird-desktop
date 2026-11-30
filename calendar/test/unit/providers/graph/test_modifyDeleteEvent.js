/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from ../head.js */

/**
 * Tests modifying and deleting events of a Graph calendar, and that failures
 * reported by the server are surfaced instead of being applied locally.
 */

const { CalDateTime } = ChromeUtils.importESModule("resource:///modules/CalDateTime.sys.mjs");
const { CalTimezoneService } = ChromeUtils.importESModule(
  "resource:///modules/CalTimezoneService.sys.mjs"
);

let graphServer;
let incomingServer;
let calendar;

add_setup(async function () {
  [graphServer, incomingServer] = setupBasicGraphTestServer();
  calendar = createGraphCalendar(incomingServer);
});

/**
 * Build a UTC date.
 *
 * @param {number} day - Day of December 2026.
 * @param {number} hour
 * @returns {calIDateTime}
 */
function utcDate(day, hour) {
  const date = new CalDateTime();
  date.resetTo(2026, 11, day, hour, 0, 0, CalTimezoneService.UTC);
  return date;
}

/**
 * Create an event on the server through the calendar.
 *
 * @param {string} title
 * @returns {Promise<calIEvent>} The added event, carrying the server's ID.
 */
async function addEvent(title) {
  const event = new CalEvent();
  event.title = title;
  event.startDate = utcDate(9, 10);
  event.endDate = utcDate(9, 11);

  calendar.startBatch();
  try {
    return await calendar.addItem(event);
  } finally {
    calendar.endBatch();
  }
}

/**
 * Modify an event through the calendar, inside a batch.
 *
 * @param {calIEvent} newItem
 * @param {calIEvent} oldItem
 * @returns {Promise<calIEvent>}
 */
async function modifyEvent(newItem, oldItem) {
  calendar.startBatch();
  try {
    return await calendar.modifyItem(newItem, oldItem);
  } finally {
    calendar.endBatch();
  }
}

add_task(async function testModifyEvent() {
  const original = await addEvent("Before");

  const changed = original.clone();
  changed.title = "After";
  changed.startDate = utcDate(10, 9);
  changed.endDate = utcDate(10, 10);

  const modified = await modifyEvent(changed, original);
  Assert.equal(modified.id, original.id, "the event ID should not change");

  const serverEvent = graphServer.getCalendarEvent(original.id);
  Assert.equal(serverEvent.subject, "After", "the server should have the new title");
  Assert.equal(
    serverEvent.startDateTime.dateTime,
    changed.startDate.toString(),
    "the server should have the new start"
  );
  Assert.equal(
    serverEvent.endDateTime.dateTime,
    changed.endDate.toString(),
    "the server should have the new end"
  );

  const local = await calendar.getItem(original.id);
  Assert.equal(local.title, "After", "the local copy should have the new title");
  Assert.equal(
    local.startDate.compare(changed.startDate),
    0,
    "the local copy should have the new start"
  );
});

add_task(async function testDeleteEvent() {
  const event = await addEvent("Doomed");
  Assert.ok(graphServer.getCalendarEvent(event.id), "the event should exist on the server");

  await calendar.deleteItem(event);

  Assert.ok(
    !graphServer.getCalendarEvent(event.id),
    "the event should have been deleted on the server"
  );
  Assert.equal(await calendar.getItem(event.id), null, "the local copy should be gone");
});

/**
 * Run a test that provokes a server error. The Graph client alerts the user
 * about failed operations, which can't open a window in xpcshell, so alerts
 * are suppressed for its duration.
 *
 * @param {Function} testFn
 */
async function withoutAlerts(testFn) {
  Services.prefs.setBoolPref("mail.suppressAlertsForTests", true);
  try {
    await testFn();
  } finally {
    Services.prefs.clearUserPref("mail.suppressAlertsForTests");
  }
}

add_task(async function testModifyMissingEventFails() {
  await withoutAlerts(async () => {
    const original = await addEvent("Vanishing");
    // Someone else deletes the event before we get to modify it.
    graphServer.deleteCalendarEvent(original.id);

    const changed = original.clone();
    changed.title = "Too late";

    await Assert.rejects(
      modifyEvent(changed, original),
      /Graph calendar operation failed/,
      "modifying an event the server doesn't know should fail"
    );

    const local = await calendar.getItem(original.id);
    Assert.equal(local.title, "Vanishing", "a failed modification should not be applied locally");
  });
});

add_task(async function testDeleteMissingEventFails() {
  await withoutAlerts(async () => {
    const event = await addEvent("Already gone");
    graphServer.deleteCalendarEvent(event.id);

    await Assert.rejects(
      calendar.deleteItem(event),
      /Graph calendar operation failed/,
      "deleting an event the server doesn't know should fail"
    );

    Assert.ok(
      await calendar.getItem(event.id),
      "a failed deletion should not remove the local copy"
    );
  });
});
