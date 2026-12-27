/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Tests adding the contacts of a Microsoft 365 shared mailbox in the account
 * hub, when the existing sign-in of the delegate doesn't include contacts.
 */

const { GraphServer } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/GraphServer.sys.mjs"
);
const { OAuth2 } = ChromeUtils.importESModule(
  "resource:///modules/OAuth2.sys.mjs"
);
const { OAuth2TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/OAuth2TestUtils.sys.mjs"
);
const { MailUtils } = ChromeUtils.importESModule(
  "resource:///modules/MailUtils.sys.mjs"
);

const SHARED_MAILBOX = "shared@example.com";
const DELEGATE = "delegate@example.com";

const tabmail = document.getElementById("tabmail");
let account, graphServer;
let completeSignIn = false;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({ set: [["mail.graph.enabled", true]] });

  graphServer = new GraphServer();
  graphServer.start();
  graphServer.addContactFolder("folder", "Contacts");
  graphServer.addContactFolder("sub", "Customers", "folder");
  graphServer.setContact("c1", {
    parentFolderId: "folder",
    displayName: "Shared Contact",
    emailAddresses: [{ address: "contact@example.com" }],
  });

  const oAuth2Server = await OAuth2TestUtils.startServer({
    username: DELEGATE,
    accessToken: "mail_token",
    refreshToken: "refresh_token",
  });
  oAuth2Server.grantedScope = "test_mail";

  // Emulate what the user does in the sign-in window.
  const { requestAuthorization } = OAuth2.prototype;
  OAuth2.prototype.requestAuthorization = function () {
    if (!completeSignIn) {
      this._reject('{ "error": "cancelled" }');
      return;
    }
    oAuth2Server.grantedScope = this.scope;
    oAuth2Server.accessToken = "contacts_token";
    this.refreshToken = "refresh_token";
    this.requestAccessToken("refresh_token", true);
  };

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

  account = MailServices.accounts.createAccount();
  account.incomingServer = MailServices.accounts.createIncomingServer(
    SHARED_MAILBOX,
    "test.test",
    "graph"
  );
  account.incomingServer.authMethod = Ci.nsMsgAuthMethod.OAuth2;
  account.incomingServer.setStringValue("oauth2.username", DELEGATE);
  account.incomingServer.setStringValue(
    "ews_url",
    `http://127.0.0.1:${graphServer.port}/`
  );
  const identity = MailServices.accounts.createIdentity();
  identity.fullName = "Shared Mailbox";
  identity.email = SHARED_MAILBOX;
  account.addIdentity(identity);

  registerCleanupFunction(async () => {
    tabmail.closeOtherTabs(0);
    OAuth2.prototype.requestAuthorization = requestAuthorization;
    MailServices.accounts.removeAccount(account, false);
    OAuth2TestUtils.stopServer();
    graphServer.stop();
    await Services.logins.removeAllLoginsAsync();
  });
});

add_task(async function test_addSharedMailboxContacts() {
  const dialog = await subtest_open_account_hub_dialog("ADDRESS_BOOK");
  const optionSelect = dialog.querySelector("address-book-option-select");
  const syncButton = await TestUtils.waitForCondition(() => {
    const button = optionSelect.querySelector("#syncExistingAccounts");
    return button && !button.disabled && button;
  }, "waiting for the accounts to be found");
  Assert.equal(
    optionSelect.l10n.getAttributes(
      optionSelect.querySelector("#syncExistingAccountsData")
    ).id,
    "account-hub-address-book-sign-in-required"
  );
  // The view could still be scrolled from the last time it was open.
  syncButton.scrollIntoView({ block: "nearest", behavior: "instant" });
  await TestUtils.waitForTick();
  EventUtils.synthesizeMouseAtCenter(syncButton, {});

  const accountSelect = dialog.querySelector("address-book-account-select");
  const getAccountButton = () =>
    accountSelect.querySelector(`button[value="${SHARED_MAILBOX}"]`);
  await TestUtils.waitForCondition(
    () => BrowserTestUtils.isVisible(accountSelect) && getAccountButton(),
    "waiting for the account"
  );
  Assert.equal(
    accountSelect.l10n.getAttributes(
      getAccountButton().querySelector(".account-address-book-count")
    ).id,
    "account-hub-address-book-account-sign-in"
  );
  Assert.ok(!getAccountButton().disabled);

  info("Cancel signing in.");
  const header = accountSelect.shadowRoot.querySelector("account-hub-header");
  EventUtils.synthesizeMouseAtCenter(getAccountButton(), {});
  await TestUtils.waitForCondition(
    () =>
      header.shadowRoot
        .querySelector("#emailFormNotification")
        ?.classList.contains("error"),
    "waiting for the error"
  );
  Assert.ok(BrowserTestUtils.isVisible(accountSelect));
  Assert.equal(graphServer.contactRequests.length, 0);

  info("Complete signing in.");
  completeSignIn = true;
  EventUtils.synthesizeMouseAtCenter(getAccountButton(), {});
  const syncStep = dialog.querySelector("address-book-sync");
  await TestUtils.waitForCondition(
    () =>
      BrowserTestUtils.isVisible(syncStep) &&
      syncStep.querySelectorAll(".address-book-input").length,
    "waiting for the address books"
  );
  Assert.deepEqual(
    Array.from(
      syncStep.querySelectorAll(".sync-option"),
      label => label.querySelector("input + span").textContent
    ),
    [`Contacts (${SHARED_MAILBOX})`, `Customers (${SHARED_MAILBOX})`]
  );

  EventUtils.synthesizeMouseAtCenter(
    syncStep.querySelectorAll(".address-book-input")[1],
    {}
  );
  const syncedPromise = TestUtils.topicObserved("addrbook-directory-synced");
  const readyPromise = BrowserTestUtils.waitForEvent(
    tabmail,
    "about-addressbook-ready",
    true
  );
  const closePromise = BrowserTestUtils.waitForEvent(dialog, "close");
  EventUtils.synthesizeMouseAtCenter(
    dialog.querySelector("#addressBookFooter #forward"),
    {}
  );
  const [directory] = await syncedPromise;
  await closePromise;
  await readyPromise;

  Assert.equal(directory.dirType, Ci.nsIAbManager.GRAPH_DIRECTORY_TYPE);
  Assert.equal(directory.dirName, `Contacts (${SHARED_MAILBOX})`);
  Assert.equal(directory.childCards[0].displayName, "Shared Contact");
  Assert.equal(graphServer.lastRequestedUserId, SHARED_MAILBOX);
});

add_task(async function test_addressBookTab() {
  const abWindow = tabmail.currentTabInfo.browser.contentWindow;
  const abDocument = abWindow.document;
  const directory = MailServices.ab.directories.find(
    book => book.dirType == Ci.nsIAbManager.GRAPH_DIRECTORY_TYPE
  );
  const booksList = abDocument.getElementById("books");
  const row = booksList.getRowForUID(directory.UID);
  const menu = abDocument.getElementById("bookContext");

  const openMenu = async () => {
    const shownPromise = BrowserTestUtils.waitForEvent(menu, "popupshown");
    EventUtils.synthesizeMouseAtCenter(
      row.querySelector(".bookRow-container"),
      { type: "contextmenu" },
      abWindow
    );
    await shownPromise;
  };

  info("Synchronize from the menu.");
  graphServer.setContact("c2", {
    parentFolderId: "folder",
    displayName: "Second Contact",
  });
  await openMenu();
  Assert.ok(
    BrowserTestUtils.isHidden(abDocument.getElementById("bookContextDelete"))
  );
  Assert.ok(
    BrowserTestUtils.isVisible(abDocument.getElementById("bookContextRemove"))
  );
  const syncedPromise = TestUtils.topicObserved("addrbook-directory-synced");
  menu.activateItem(abDocument.getElementById("bookContextSynchronize"));
  await syncedPromise;
  Assert.equal(directory.childCardCount, 2);

  info("Change the properties.");
  await openMenu();
  menu.activateItem(abDocument.getElementById("bookContextProperties"));
  const dialogWindow = await TestUtils.waitForCondition(() => {
    const frame = abWindow.SubDialog._topDialog?._frame;
    return (
      frame?.contentWindow.location.href.endsWith(
        "abCardDAVProperties.xhtml"
      ) &&
      frame.contentDocument.querySelector("#carddav-refreshInterval")?.value &&
      frame.contentWindow
    );
  }, "waiting for the properties dialog");
  const dialogDocument = dialogWindow.document;
  Assert.ok(
    BrowserTestUtils.isHidden(dialogDocument.getElementById("carddav-url")),
    "there is no URL to show"
  );
  dialogDocument.getElementById("carddav-refreshInterval").value = 5;
  dialogDocument.querySelector("dialog").getButton("accept").click();
  await TestUtils.waitForCondition(
    () => directory.getIntValue("graph.syncinterval", -1) == 5,
    "waiting for the interval to be saved"
  );
});

add_task(async function test_removeWithAccount() {
  const directory = MailServices.ab.directories.find(
    book => book.dirType == Ci.nsIAbManager.GRAPH_DIRECTORY_TYPE
  );
  const { addressBooks } = await MailUtils.findRelatedItems(account);
  Assert.deepEqual(
    Array.from(addressBooks, book => book.UID),
    [directory.UID]
  );

  const deletedPromise = TestUtils.topicObserved("addrbook-directory-deleted");
  MailServices.ab.deleteAddressBook(directory.URI);
  await deletedPromise;
});
