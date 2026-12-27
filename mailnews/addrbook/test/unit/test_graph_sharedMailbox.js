/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Tests that the contacts of a shared mailbox are requested from the shared
 * mailbox with the sign-in of the delegate, and that the delegate is asked to
 * sign in again if the stored sign-in is for mail only.
 */

const { OAuth2 } = ChromeUtils.importESModule(
  "resource:///modules/OAuth2.sys.mjs"
);
const { OAuth2TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/OAuth2TestUtils.sys.mjs"
);

const { OAuth2Module } = ChromeUtils.importESModule(
  "resource:///modules/OAuth2Module.sys.mjs"
);

const SHARED_MAILBOX = "shared@example.com";
const DELEGATE = "delegate@example.com";

add_task(async function test_sharedMailbox() {
  const graphServer = new GraphServer();
  graphServer.start();
  graphServer.addContactFolder("shared-folder", "Contacts");
  graphServer.setContact("s1", {
    parentFolderId: "shared-folder",
    displayName: "Shared Contact",
  });

  const oAuth2Server = await OAuth2TestUtils.startServer({
    username: DELEGATE,
    accessToken: "mail_token",
    refreshToken: "refresh_token",
  });
  oAuth2Server.grantedScope = "test_mail";

  // The sign-in window can't be shown here. Emulate what the user does in it.
  const signIns = [];
  let completeSignIn = false;
  const { requestAuthorization } = OAuth2.prototype;
  OAuth2.prototype.requestAuthorization = function () {
    signIns.push(this.scope);
    if (!completeSignIn) {
      this._reject('{ "error": "cancelled" }');
      return;
    }
    oAuth2Server.grantedScope = this.scope;
    oAuth2Server.accessToken = "contacts_token";
    this.refreshToken = "refresh_token";
    this.requestAccessToken("refresh_token", true);
  };
  registerCleanupFunction(async () => {
    OAuth2.prototype.requestAuthorization = requestAuthorization;
    OAuth2TestUtils.stopServer();
    graphServer.stop();
    await Services.logins.removeAllLoginsAsync();
  });

  const login = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(
    Ci.nsILoginInfo
  );
  login.init(
    "oauth://test.test",
    null,
    "test_mail",
    DELEGATE,
    "refresh_token",
    "",
    ""
  );
  await Services.logins.addLoginAsync(login);

  const server = createGraphAccount(graphServer, SHARED_MAILBOX, "test.test");
  server.authMethod = Ci.nsMsgAuthMethod.OAuth2;
  server.setStringValue("oauth2.username", DELEGATE);

  Assert.strictEqual(
    await GraphDirectory.detectAddressBooks(server),
    null,
    "should report that a sign-in is needed"
  );
  Assert.equal(signIns.length, 0, "should not ask unless allowed to");

  await Assert.rejects(
    GraphDirectory.detectAddressBooks(server, true),
    /Signing in failed/
  );
  Assert.equal(signIns.length, 1);
  Assert.equal(graphServer.contactRequests.length, 0);

  // Another user of the account can have its own token for mail only, and be
  // refreshing it while the user signs in.
  OAuth2Module._forgetObjects();
  const mailModule = new OAuth2Module();
  mailModule.initFromMail(server);
  const mailOAuth = mailModule._oauth;
  const { promise: refreshed, resolve: finishRefresh } =
    Promise.withResolvers();
  mailOAuth.connect = async function () {
    await refreshed;
    this.scope = "test_mail";
    this.accessToken = "mail_token";
    this.tokenExpires = Date.now() + 3600000;
    delete this.connect;
  };
  mailModule.getAccessToken({ onSuccess() {}, onFailure() {} });
  await TestUtils.waitForTick();

  completeSignIn = true;
  do_timeout(500, finishRefresh);
  const [folder] = await GraphDirectory.detectAddressBooks(server, true);
  Assert.equal(signIns.length, 2);
  Assert.equal(folder.name, `Contacts (${SHARED_MAILBOX})`);

  Assert.equal(mailOAuth.accessToken, "contacts_token");
  // The address book uses the same object as this module.
  const directoryModule = new OAuth2Module();
  directoryModule.initFromMail(server);

  const directory = folder.create();
  await directory.syncWithServer();
  Assert.equal(graphServer.lastRequestedUserId, SHARED_MAILBOX);
  Assert.equal(graphServer.lastAuthorizationValue, "Bearer contacts_token");
  const card = findCard(directory, "Shared Contact");
  Assert.ok(card);

  card.displayName = "Changed";
  directory.modifyCard(card);
  const added = new AddrBookCard();
  added.displayName = "Added";
  directory.addCard(added);
  await directory.syncWithServer();
  Assert.equal(graphServer.lastRequestedUserId, SHARED_MAILBOX);
  Assert.deepEqual(
    graphServer
      .getContacts()
      .map(contact => contact.displayName)
      .sort(),
    ["Added", "Changed"]
  );

  directory.deleteCards(directory.childCards);
  await directory.syncWithServer();
  Assert.deepEqual(graphServer.getContacts(), []);
  Assert.equal(signIns.length, 2, "should not ask to sign in again");

  info("A stored token for mail only must not be preferred.");
  const [login2] = await Services.logins.searchLoginsAsync({
    origin: "oauth://test.test",
  });
  await Services.logins.removeAllLoginsAsync();
  await Services.logins.addLoginAsync(login);
  await Services.logins.addLoginAsync(login2);
  OAuth2Module._forgetObjects();
  const module = new OAuth2Module();
  module.initFromMail(server);
  Assert.ok(module.hasAllScopes);
  await module.setRefreshToken("new_token");
  Assert.deepEqual(
    (
      await Services.logins.searchLoginsAsync({ origin: "oauth://test.test" })
    ).map(({ httpRealm, password }) => [httpRealm, password]),
    [[login2.httpRealm, "new_token"]],
    "should remove the superseded token"
  );

  info("A token without contacts must not make the address book read-only.");
  const kept = new AddrBookCard();
  kept.displayName = "Kept";
  directory.addCard(kept);
  await directory.syncWithServer();
  const keptCard = findCard(directory, "Kept");
  await Services.logins.removeAllLoginsAsync();
  OAuth2Module._forgetObjects();
  await Services.logins.addLoginAsync(login);
  oAuth2Server.grantedScope = "test_mail";
  graphServer.contactsReadOnly = true;
  directoryModule._oauth.scope = "test_mail";
  keptCard.displayName = "Kept edit";
  directory.modifyCard(keptCard);
  await Assert.rejects(directory.syncWithServer(), /include contacts/);
  Assert.ok(!directory.readOnly);
  Assert.ok(findCard(directory, "Kept edit"));
});
