/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from ../head.js */

/**
 * Tests that the Graph calendar provider works with a Microsoft 365 shared
 * mailbox account, i.e. a Graph account whose `username` is the shared mailbox
 * and which signs in as another (delegate) user named by `oauth2.username`.
 *
 * Calendar discovery and event sync must address the shared mailbox, and must
 * authenticate with the delegate's OAuth token: only the delegate has a stored
 * refresh token, so the calendar can't have signed in on its own.
 *
 * The delegate's stored token was granted for mail only. Discovering calendars
 * must ask the delegate to sign in again for all scopes, and keep the mail
 * token if they don't.
 */

const { GraphProvider } = ChromeUtils.importESModule("resource:///modules/GraphProvider.sys.mjs");
const { OAuth2TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/mailnews/OAuth2TestUtils.sys.mjs"
);
const { OAuth2 } = ChromeUtils.importESModule("resource:///modules/OAuth2.sys.mjs");

const SHARED_MAILBOX = "shared@example.com";
const DELEGATE = "user";
const DELEGATE_REFRESH_TOKEN = "delegate_refresh_token";
const DELEGATE_ACCESS_TOKEN = "delegate_access_token";
const CALENDAR_ACCESS_TOKEN = "calendar_access_token";

/**
 * The scopes a mail-only sign-in grants, and those of a sign-in for all of the
 * account's scopes (see `OAuth2Providers.sys.mjs`).
 */
const MAIL_SCOPE = "test_mail";
const ALL_SCOPES = "test_mail test_addressbook test_calendar";

/**
 * The hostname the shared-mailbox account is registered under. It is only
 * used to look up the OAuth2 provider (`test.test` maps to the test issuer);
 * the requests themselves go to the URL in `ews_url`.
 */
const OAUTH_HOSTNAME = "test.test";

/** @type {GraphServer} */
let graphServer;
/** @type {OAuth2Server} */
let oAuth2Server;

/**
 * The scopes of the interactive sign-ins requested so far.
 *
 * @type {string[]}
 */
let signInRequests = [];

/**
 * Whether the user completes an interactive sign-in.
 *
 * @type {boolean}
 */
let completeSignIn = false;
/** @type {string} */
let serverUrl;

add_setup(async function () {
  // The delegate's own account: password auth against its own mailbox.
  [graphServer] = setupBasicGraphTestServer();
  serverUrl = `http://127.0.0.1:${graphServer.port}`;

  oAuth2Server = await OAuth2TestUtils.startServer({
    username: DELEGATE,
    accessToken: DELEGATE_ACCESS_TOKEN,
    refreshToken: DELEGATE_REFRESH_TOKEN,
  });
  oAuth2Server.grantedScope = MAIL_SCOPE;

  // The sign-in window can't be shown here. Instead, emulate the user either
  // closing it, or signing in and granting everything asked for, after which
  // the server hands out a token for all scopes.
  const { requestAuthorization } = OAuth2.prototype;
  OAuth2.prototype.requestAuthorization = function () {
    signInRequests.push(this.scope);
    if (!completeSignIn) {
      this._reject('{ "error": "cancelled" }');
      return;
    }
    oAuth2Server.grantedScope = this.scope;
    oAuth2Server.accessToken = CALENDAR_ACCESS_TOKEN;
    // A completed sign-in hands out a refresh token along with the access
    // token, which the refresh request emulating it doesn't.
    this.refreshToken = DELEGATE_REFRESH_TOKEN;
    this.requestAccessToken(DELEGATE_REFRESH_TOKEN, true);
  };
  registerCleanupFunction(() => {
    OAuth2.prototype.requestAuthorization = requestAuthorization;
  });

  // Only the delegate has a stored OAuth token; there is none for the shared
  // mailbox itself.
  const loginInfo = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
  loginInfo.init(
    `oauth://${OAUTH_HOSTNAME}`,
    null,
    MAIL_SCOPE,
    DELEGATE,
    DELEGATE_REFRESH_TOKEN,
    "",
    ""
  );
  await Services.logins.addLoginAsync(loginInfo);

  // The shared-mailbox account, set up the way the account hub does when an
  // existing sign-in is reused for another mailbox.
  const sharedServer = localAccountUtils.create_incoming_server(
    "graph",
    graphServer.port,
    SHARED_MAILBOX,
    "",
    OAUTH_HOSTNAME
  );
  sharedServer.QueryInterface(Ci.IExchangeIncomingServer);
  sharedServer.authMethod = Ci.nsMsgAuthMethod.OAuth2;
  sharedServer.setStringValue("oauth2.username", DELEGATE);
  sharedServer.setStringValue("ews_url", `${serverUrl}/`);
  sharedServer.getProtocolClient();

  registerCleanupFunction(async () => {
    sharedServer.shutdown();
    await TestUtils.waitForCondition(
      () => !sharedServer.protocolClientRunning,
      "waiting for the shared-mailbox Graph client to shut down"
    );
    OAuth2TestUtils.stopServer();
    await Services.logins.removeAllLoginsAsync();
  });
});

/**
 * @returns {Promise<string[]>} The scopes of the stored delegate tokens.
 */
async function storedScopes() {
  const logins = await Services.logins.searchLoginsAsync({
    origin: `oauth://${OAUTH_HOSTNAME}`,
  });
  return logins.map(login => login.httpRealm);
}

add_task(async function test_cancelledSignInKeepsMailToken() {
  signInRequests = [];
  completeSignIn = false;
  graphServer.lastRequestedUserId = null;

  await Assert.rejects(
    GraphProvider.detectCalendars(SHARED_MAILBOX, "", serverUrl, false, {}),
    error => error instanceof cal.provider.detection.AuthFailedError,
    "detection should fail as an authentication failure"
  );

  Assert.deepEqual(
    signInRequests,
    [ALL_SCOPES],
    "the delegate should have been asked to sign in again for all scopes"
  );
  Assert.equal(
    graphServer.lastRequestedUserId,
    null,
    "no calendar request should be made with the mail-only token"
  );
  Assert.deepEqual(
    await storedScopes(),
    [MAIL_SCOPE],
    "the mail-only token should be kept when signing in is cancelled"
  );
});

add_task(async function test_detectSharedMailboxCalendars() {
  signInRequests = [];
  completeSignIn = true;
  graphServer.lastRequestedUserId = null;
  graphServer.lastAuthorizationValue = null;

  const calendars = await GraphProvider.detectCalendars(SHARED_MAILBOX, "", serverUrl, false, {});

  Assert.deepEqual(
    signInRequests,
    [ALL_SCOPES],
    "the delegate should have been asked to sign in again for all scopes"
  );
  Assert.deepEqual(
    await storedScopes(),
    [ALL_SCOPES],
    "the stored token should have been replaced by one for all scopes"
  );

  Assert.equal(
    graphServer.lastRequestedUserId,
    SHARED_MAILBOX,
    "calendar discovery should target the shared mailbox"
  );
  Assert.equal(
    graphServer.lastAuthorizationValue,
    `Bearer ${CALENDAR_ACCESS_TOKEN}`,
    "calendar discovery should use the delegate's new OAuth token"
  );

  Assert.equal(calendars.length, 1, "should discover the shared mailbox's calendar");
  const graphCalendar = calendars[0].QueryInterface(Ci.IGraphCalendar);
  Assert.equal(
    graphCalendar.username,
    SHARED_MAILBOX,
    "the calendar should remember the shared mailbox, not the delegate"
  );

  const logins = await Services.logins.searchLoginsAsync({
    origin: `oauth://${OAUTH_HOSTNAME}`,
  });
  Assert.deepEqual(
    logins.map(login => login.username),
    [DELEGATE],
    "no separate sign-in should have been stored for the shared mailbox"
  );

  signInRequests = [];
  await GraphProvider.detectCalendars(SHARED_MAILBOX, "", serverUrl, false, {});
  Assert.deepEqual(signInRequests, [], "detecting again should not ask to sign in again");
});

add_task(async function test_refreshSharedMailboxCalendar() {
  const calendar = cal.manager.createCalendar("graph", Services.io.newURI(`${serverUrl}/`));
  calendar.id = "AAMkAGI2TGuLAAA=";
  calendar.setProperty("username", SHARED_MAILBOX);
  calendar.setProperty("location", serverUrl);
  calendar.setProperty("cache.enabled", false);
  calendar.setProperty("refreshInterval", "0");

  cal.manager.registerCalendar(calendar);
  const registered = cal.manager.getCalendarById(calendar.id);
  calendarObserver._expectedCalendar = registered;

  try {
    signInRequests = [];
    graphServer.lastRequestedUserId = null;
    graphServer.lastAuthorizationValue = null;

    calendarObserver._onLoadPromise = Promise.withResolvers();
    registered.refresh();
    await calendarObserver._onLoadPromise.promise;

    Assert.equal(registered.getProperty("currentStatus"), Cr.NS_OK, "the refresh should succeed");
    Assert.equal(
      graphServer.lastRequestedUserId,
      SHARED_MAILBOX,
      "the event sync should target the shared mailbox"
    );
    Assert.equal(
      graphServer.lastAuthorizationValue,
      `Bearer ${CALENDAR_ACCESS_TOKEN}`,
      "the event sync should use the delegate's new OAuth token"
    );
    Assert.deepEqual(signInRequests, [], "syncing should not ask to sign in again");
  } finally {
    cal.manager.unregisterCalendar(registered);
  }
});

add_task(async function test_delegateOwnCalendarsUnaffected() {
  graphServer.lastRequestedUserId = null;
  graphServer.lastAuthorizationValue = null;

  const calendars = await GraphProvider.detectCalendars(DELEGATE, "password", serverUrl, false, {});

  Assert.equal(calendars.length, 1, "should discover the delegate's own calendar");
  Assert.equal(
    graphServer.lastRequestedUserId,
    DELEGATE,
    "the delegate's own account should still target its own mailbox"
  );
  // The delegate's own test account uses no authentication at all (see
  // `localAccountUtils.create_incoming_server`), so it must not have picked up
  // the OAuth token of the shared-mailbox account.
  Assert.equal(
    graphServer.lastAuthorizationValue,
    null,
    "the delegate's own account should keep using its own auth method"
  );
});
