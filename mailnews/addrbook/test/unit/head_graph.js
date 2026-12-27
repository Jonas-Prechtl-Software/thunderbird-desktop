/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from head.js */

var { GraphDirectory } = ChromeUtils.importESModule(
  "resource:///modules/GraphDirectory.sys.mjs"
);
var { GraphServer } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/GraphServer.sys.mjs"
);
var { localAccountUtils } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/LocalAccountUtils.sys.mjs"
);
var { AddrBookCard } = ChromeUtils.importESModule(
  "resource:///modules/AddrBookCard.sys.mjs"
);
var { VCardUtils } = ChromeUtils.importESModule(
  "resource:///modules/VCardUtils.sys.mjs"
);

/**
 * Creates a Graph account for a mailbox.
 *
 * @param {GraphServer} graphServer
 * @param {string} username - The mailbox.
 * @param {string} [hostname] - Only used to find the OAuth2 provider.
 * @returns {nsIMsgIncomingServer}
 */
function createGraphAccount(graphServer, username, hostname) {
  const server = localAccountUtils.create_incoming_server(
    "graph",
    graphServer.port,
    username,
    "password",
    hostname
  );
  server.setStringValue("ews_url", `http://127.0.0.1:${graphServer.port}/`);
  return server;
}

/**
 * Creates an address book for the default contacts folder, and waits for the
 * first synchronization.
 *
 * @param {nsIMsgIncomingServer} server
 * @returns {GraphDirectory}
 */
async function createGraphDirectory(server) {
  const [folder] = await GraphDirectory.detectAddressBooks(server);
  const directory = folder.create();
  await directory.syncWithServer();
  return directory;
}

/**
 * Gets a card by its display name.
 *
 * @param {nsIAbDirectory} directory
 * @param {string} name
 * @returns {nsIAbCard|undefined}
 */
function findCard(directory, name) {
  return directory.childCards.find(card => card.displayName == name);
}
