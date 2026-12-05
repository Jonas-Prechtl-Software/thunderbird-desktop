/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from ../head.js */

/**
 * Tests creating, modifying and deleting events of a Graph calendar with
 * offline support, i.e. wrapped by a cached calendar, which keeps its own copy
 * of the items written through it.
 */

const { CalDateTime } = ChromeUtils.importESModule("resource:///modules/CalDateTime.sys.mjs");
const { CalTimezoneService } = ChromeUtils.importESModule(
  "resource:///modules/CalTimezoneService.sys.mjs"
);

let graphServer;
let calendar;

add_setup(async function () {
  let incomingServer;
  [graphServer, incomingServer] = setupBasicGraphTestServer();
  calendar = createGraphCalendar(incomingServer, true);
  Assert.ok(calendar.wrappedJSObject.mUncachedCalendar, "the calendar should be cached");
});

/**
 * @param {number} hour - Hour of 9 December 2026, in UTC.
 * @returns {calIDateTime}
 */
function utcDate(hour) {
  const date = new CalDateTime();
  date.resetTo(2026, 11, 9, hour, 0, 0, CalTimezoneService.UTC);
  return date;
}

/**
 * Run a calendar write inside a batch, as the calendar observer expects.
 *
 * @param {Function} writeFn
 */
async function inBatch(writeFn) {
  calendar.startBatch();
  try {
    return await writeFn();
  } finally {
    calendar.endBatch();
  }
}

/**
 * @returns {Promise<calIItemBase[]>} The items in the calendar's cache.
 */
function cachedItems() {
  return calendar.getItemsAsArray(Ci.calICalendar.ITEM_FILTER_TYPE_ALL, 0, null, null);
}

add_task(async function testWritesThroughCache() {
  const event = new CalEvent();
  event.title = "Created";
  event.startDate = utcDate(10);
  event.endDate = utcDate(11);

  const added = await inBatch(() => calendar.addItem(event));
  Assert.ok(graphServer.getCalendarEvent(added.id), "the event should be created on the server");
  Assert.deepEqual(
    (await cachedItems()).map(item => [item.id, item.title]),
    [[added.id, "Created"]],
    "the event should be cached once, under the server's ID"
  );

  const changed = added.clone();
  changed.title = "Changed";
  await inBatch(() => calendar.modifyItem(changed, added));
  Assert.equal(
    graphServer.getCalendarEvent(added.id).subject,
    "Changed",
    "the change should be sent to the server"
  );
  Assert.deepEqual(
    (await cachedItems()).map(item => item.title),
    ["Changed"],
    "the change should be cached"
  );

  await inBatch(() => calendar.deleteItem(changed));
  Assert.equal(
    graphServer.getCalendarEvent(added.id),
    undefined,
    "the event should be deleted on the server"
  );
  Assert.deepEqual(await cachedItems(), [], "the event should be removed from the cache");
});
