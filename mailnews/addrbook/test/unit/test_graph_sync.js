/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Tests the synchronization of address books with contact folders of Graph.
 */

let graphServer, incomingServer, directory;

/**
 * Creates a card in the way the address book UI does.
 *
 * @param {string} vCard
 * @returns {AddrBookCard}
 */
function newCard(vCard) {
  return VCardUtils.vCardToAbCard(
    `BEGIN:VCARD\r\nVERSION:4.0\r\n${vCard}\r\nEND:VCARD\r\n`
  );
}

function changeCard(card, name, value) {
  card.vCardProperties.clearValues(name);
  card.vCardProperties.addValue(name, value);
  directory.modifyCard(card);
}

function takeWrites() {
  const writes = graphServer.contactRequests.filter(r => r.method != "GET");
  graphServer.contactRequests.length = 0;
  return writes;
}

add_setup(async function () {
  graphServer = new GraphServer();
  graphServer.start();
  graphServer.addContactFolder("default=", "Contacts");
  graphServer.addContactFolder("sub", "Customers", "default=");
  graphServer.addContactFolder("subsub", "Old", "sub");
  for (let i = 1; i <= 30; i++) {
    graphServer.setContact(`c${i}`, {
      parentFolderId: "default=",
      displayName: `Contact ${i}`,
      emailAddresses: [{ address: `contact${i}@example.com` }],
      manager: "Boss",
      personalNotes: null,
    });
  }
  graphServer.setContact("other", {
    parentFolderId: "sub",
    displayName: "Other Folder",
  });
  incomingServer = createGraphAccount(graphServer, "user");

  registerCleanupFunction(() => graphServer.stop());
});

add_task(async function test_detectAddressBooks() {
  for (const wellKnown of [true, false]) {
    graphServer.supportsWellKnownContactFolder = wellKnown;
    const books = await GraphDirectory.detectAddressBooks(incomingServer);
    Assert.deepEqual(
      books.map(book => book.name),
      ["Contacts (user)", "Customers (user)", "Customers/Old (user)"]
    );
    Assert.ok(books.every(book => !book.existing));
  }
});

add_task(async function test_initialSync() {
  graphServer.maxSyncItems = 12;
  directory = await createGraphDirectory(incomingServer);
  graphServer.maxSyncItems = Infinity;

  Assert.equal(directory.dirType, Ci.nsIAbManager.GRAPH_DIRECTORY_TYPE);
  Assert.equal(directory.childCardCount, 30);
  Assert.equal(
    findCard(directory, "Contact 7").primaryEmail,
    "contact7@example.com"
  );
  Assert.equal(
    MailServices.ab.cardForEmailAddress("contact30@example.com")?.displayName,
    "Contact 30"
  );
  Assert.deepEqual(takeWrites(), [], "nothing should be sent");

  const books = await GraphDirectory.detectAddressBooks(incomingServer);
  Assert.deepEqual(
    books.map(book => book.existing),
    [true, false, false]
  );
});

add_task(async function test_changesFromServer() {
  const { UID } = findCard(directory, "Contact 1");
  graphServer.setContact("c1", { displayName: "Renamed" });
  graphServer.deleteContact("c2");
  graphServer.setContact("new", {
    parentFolderId: "default=",
    displayName: "New",
  });
  await directory.syncWithServer();

  Assert.equal(directory.getCard(UID).displayName, "Renamed");
  Assert.ok(!findCard(directory, "Contact 2"));
  Assert.ok(findCard(directory, "New"));
  Assert.equal(directory.childCardCount, 30);
  Assert.deepEqual(takeWrites(), []);
});

add_task(async function test_createCard() {
  const card = directory.addCard(
    newCard("FN:Created\r\nEMAIL:created@example.com\r\nTEL;TYPE=cell:123")
  );
  // Must neither create the contact twice nor add a second card.
  await directory.syncWithServer();
  await directory.syncWithServer();

  const [request, ...others] = takeWrites();
  Assert.equal(others.length, 0);
  Assert.equal(request.method, "POST");
  Assert.deepEqual(request.body, {
    displayName: "Created",
    emailAddresses: [{ address: "created@example.com", name: "Created" }],
    mobilePhone: "123",
  });
  Assert.equal(directory.childCardCount, 31);
  const stored = directory.getCard(card.UID);
  Assert.equal(stored.displayName, "Created");
  Assert.ok(graphServer.getContact(stored.getProperty("_graphId", "")));
  Assert.equal(stored.getProperty("_graphPending", ""), "");
});

add_task(async function test_modifyCard() {
  const card = findCard(directory, "Contact 3");
  changeCard(card, "note", "Hello");
  await directory.syncWithServer();

  Assert.deepEqual(takeWrites(), [
    { method: "PATCH", path: "/contacts/c3", body: { personalNotes: "Hello" } },
  ]);
  Assert.equal(graphServer.getContact("c3").manager, "Boss");

  // A property which isn't part of the contact, such as the popularity.
  const again = directory.getCard(card.UID);
  again.setProperty("PopularityIndex", 5);
  directory.modifyCard(again);
  await directory.syncWithServer();
  Assert.deepEqual(takeWrites(), []);
});

add_task(async function test_modifyWithOldCard() {
  // The card is changed on the server while the user has it open.
  const old = findCard(directory, "Contact 4");
  graphServer.setContact("c4", { mobilePhone: "444" });
  await directory.syncWithServer();
  const etag = directory.getCard(old.UID).getProperty("_etag", "");
  old.setProperty("_etag", "old");
  old.deleteProperty("_graphId");
  old.setProperty("PopularityIndex", 1);
  directory.modifyCard(old);
  const stored = directory.getCard(old.UID);
  Assert.equal(stored.getProperty("_etag", ""), etag);
  Assert.equal(stored.getProperty("_graphId", ""), "c4");
  await directory.syncWithServer();
  Assert.ok(takeWrites().every(request => request.method == "PATCH"));
});

add_task(async function test_deleteCard() {
  const card = findCard(directory, "Contact 5");
  directory.deleteCards([card]);
  await directory.syncWithServer();
  Assert.deepEqual(takeWrites(), [
    { method: "DELETE", path: "/contacts/c5", body: null },
  ]);
  Assert.ok(!graphServer.getContact("c5"));
  Assert.equal(directory.getStringValue("graph.idsToRemove", ""), "");
});

add_task(async function test_createAndDeleteCard() {
  const count = graphServer.getContacts().length;
  const card = directory.addCard(newCard("FN:Short-lived"));
  // Wait until the request is on its way.
  await TestUtils.waitForCondition(() =>
    graphServer.contactRequests.some(r => r.method == "POST")
  );
  directory.deleteCards([card]);
  await directory.syncWithServer();
  Assert.equal(graphServer.getContacts().length, count);
  Assert.ok(!findCard(directory, "Short-lived"));
  takeWrites();
});

add_task(async function test_copyBetweenBooks() {
  const local = MailServices.ab.directories.find(
    book => book.dirType == Ci.nsIAbManager.JS_DIRECTORY_TYPE
  );
  // Move a contact away and back again. That makes it a new contact.
  const card = findCard(directory, "Contact 6");
  const copy = local.addCard(card);
  directory.deleteCards([card]);
  directory.addCard(copy);
  await directory.syncWithServer();
  Assert.deepEqual(
    takeWrites().map(request => request.method),
    ["DELETE", "POST"]
  );
  Assert.ok(!graphServer.getContact("c6"));
  Assert.ok(findCard(directory, "Contact 6"));
});

add_task(async function test_bulkAddCards() {
  await directory.bulkAddCards([newCard("FN:Bulk 1"), newCard("FN:Bulk 2")]);
  await directory.syncWithServer();
  Assert.deepEqual(
    takeWrites().map(request => request.body.displayName),
    ["Bulk 1", "Bulk 2"]
  );
});

add_task(async function test_offline() {
  const count = directory.childCardCount;
  Services.io.offline = true;
  const added = directory.addCard(newCard("FN:Offline"));
  changeCard(findCard(directory, "Contact 8"), "note", "Offline");
  directory.deleteCards([findCard(directory, "Contact 9")]);
  await directory.syncWithServer();
  Assert.deepEqual(takeWrites(), []);

  // Restart, so that only stored changes are left.
  const { UID } = directory;
  Services.obs.notifyObservers(null, "addrbook-reload");
  await TestUtils.topicObserved("addrbook-reloaded");
  const reloaded = MailServices.ab.getDirectoryFromUID(UID);
  directory = GraphDirectory.forFile(reloaded.fileName);

  Services.io.offline = false;
  // Changed on the server in the meantime.
  graphServer.setContact("c8", { mobilePhone: "888" });
  graphServer.setContact("c9", { mobilePhone: "999" });
  await directory.syncWithServer();

  Assert.deepEqual(
    takeWrites()
      .map(request => request.method)
      .sort(),
    ["DELETE", "PATCH", "POST"]
  );
  Assert.ok(!graphServer.getContact("c9"));
  const contact = graphServer.getContact("c8");
  Assert.equal(contact.personalNotes, "Offline");
  Assert.equal(contact.mobilePhone, "888");
  const card = findCard(directory, "Contact 8");
  Assert.equal(card.vCardProperties.getFirstValue("tel"), "888");
  Assert.equal(card.vCardProperties.getFirstValue("note"), "Offline");
  Assert.ok(directory.getCard(added.UID).getProperty("_graphId", ""));
  Assert.equal(directory.childCardCount, count);
});

add_task(async function test_incompleteList() {
  const { UID } = findCard(directory, "Contact 10");
  graphServer.omitContactOnce = "c10";
  graphServer.deleteContact("c11");
  const count = directory.childCardCount;
  await directory.syncWithServer();
  Assert.equal(directory.childCardCount, count - 1);
  Assert.ok(!findCard(directory, "Contact 11"));
  Assert.equal(findCard(directory, "Contact 10")?.UID, UID);
  Assert.deepEqual(takeWrites(), []);
});

add_task(async function test_onlyRequestsChanges() {
  await directory.syncWithServer();
  takeWrites();
  await directory.syncWithServer();
  Assert.equal(graphServer.contactRequests.length, 1);

  graphServer.setContact("c10", { mobilePhone: "10" });
  await directory.syncWithServer();
  Assert.deepEqual(
    graphServer.contactRequests.slice(2).map(request => request.path),
    ["/contacts/c10"]
  );

  info("Change many contacts, and add more than fit on a page.");
  for (let i = 0; i < 250; i++) {
    graphServer.setContact(`many${i}`, {
      parentFolderId: "default=",
      displayName: `Many ${i}`,
    });
  }
  graphServer.setContact("c10", { mobilePhone: "11" });
  const count = directory.childCardCount;
  await directory.syncWithServer();
  Assert.equal(directory.childCardCount, count + 250);
  Assert.equal(
    findCard(directory, "Contact 10").vCardProperties.getFirstValue("tel"),
    "11"
  );
  for (let i = 0; i < 250; i++) {
    graphServer.deleteContact(`many${i}`);
  }
  await directory.syncWithServer();
  Assert.equal(directory.childCardCount, count);
  Assert.deepEqual(takeWrites(), []);
});

add_task(async function test_serverRefusesChanges() {
  graphServer.contactsReadOnly = true;
  changeCard(findCard(directory, "Contact 12"), "note", "Refused");
  await directory.syncWithServer();
  const card = findCard(directory, "Contact 12");
  Assert.ok(
    !card.vCardProperties.getFirstValue("note"),
    "the change should be undone"
  );
  Assert.ok(directory.readOnly);
  Assert.throws(() => directory.deleteCards([card]), /read-only/);

  // Changes from the server must still arrive.
  graphServer.setContact("c12", { personalNotes: "Server" });
  await directory.syncWithServer();
  Assert.equal(
    directory.getCard(card.UID).vCardProperties.getFirstValue("note"),
    "Server"
  );

  directory.setBoolValue("readOnly", false);
  directory.deleteCards([directory.getCard(card.UID)]);
  await directory.syncWithServer();
  Assert.ok(
    findCard(directory, "Contact 12"),
    "the deleted card should be restored"
  );
  Assert.ok(directory.readOnly);

  graphServer.contactsReadOnly = false;
  directory.setBoolValue("readOnly", false);
  takeWrites();
});

add_task(async function test_deleteDirectory() {
  directory.addCard(newCard("FN:Last"));
  await promiseDirectoryRemoved(directory.URI);
  Assert.ok(
    !MailServices.ab.directories.some(
      book => book.dirType == Ci.nsIAbManager.GRAPH_DIRECTORY_TYPE
    )
  );
  Assert.ok(graphServer.getContact("c1"), "contacts should stay on the server");
});
