/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  MailServices: "resource:///modules/MailServices.sys.mjs",
  MailStringUtils: "resource:///modules/MailStringUtils.sys.mjs",
  OAuth2Module: "resource:///modules/OAuth2Module.sys.mjs",
});

const REQUEST_TIMEOUT_MS = 60000;
/** How often to repeat a request the server is too busy for. */
const MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_S = 30;
const MAX_RETRY_DELAY_S = 300;

/** The deepest level of contact folders to look for. */
const MAX_FOLDER_DEPTH = 5;

/**
 * An error response from the server, or a failure to get a response.
 */
export class GraphRequestError extends Error {
  /**
   * @param {string} message
   * @param {integer} status - The HTTP status, or 0 if there is no response.
   * @param {string} [code] - The Graph error code.
   * @param {Error} [cause]
   */
  constructor(message, status, code = "", cause = undefined) {
    super(message, { cause });
    this.name = "GraphRequestError";
    this.status = status;
    this.code = code;
  }

  /**
   * Whether the server refused this request in particular, so that others may
   * still succeed.
   *
   * @type {boolean}
   */
  get isRefusal() {
    return (
      this.status >= 400 &&
      this.status < 500 &&
      ![401, 429].includes(this.status)
    );
  }

  /**
   * Whether the server doesn't know the delta token any more.
   *
   * @type {boolean}
   */
  get isTokenExpired() {
    return (
      this.status == 410 ||
      ["resyncRequired", "syncStateNotFound"].some(
        code => code.toLowerCase() == this.code.toLowerCase()
      )
    );
  }
}

/**
 * Makes requests for the contacts of a Graph mail account. The mailbox is the
 * one of the account, which can be a shared mailbox. The sign-in is the one of
 * the account too, which is the delegate in case of a shared mailbox.
 */
export class GraphContactsClient {
  #server;
  #oAuth = null;

  /**
   * @param {nsIMsgIncomingServer} server
   */
  constructor(server) {
    this.#server = server;
    if (server.authMethod == Ci.nsMsgAuthMethod.OAuth2) {
      this.#initOAuth();
    }
  }

  #initOAuth() {
    this.#oAuth = new lazy.OAuth2Module();
    if (!this.#oAuth.initFromMail(this.#server)) {
      throw new Error(`No OAuth2 configuration for ${this.#server.hostname}`);
    }
  }

  /**
   * @param {string} username - The mailbox.
   * @returns {?nsIMsgIncomingServer} The Graph account for the mailbox.
   */
  static findServer(username) {
    return (
      lazy.MailServices.accounts.allServers.find(
        server => server.type == "graph" && server.username == username
      ) ?? null
    );
  }

  /**
   * Whether the user has to sign in again before contacts can be accessed.
   *
   * @type {boolean}
   */
  get needsSignIn() {
    return !!this.#oAuth && !this.#oAuth.hasAllScopes;
  }

  /**
   * The URL of the mailbox, with a trailing slash.
   *
   * @type {string}
   */
  get mailboxURL() {
    const base = this.#server.getStringValue("ews_url").replace(/\/+$/, "");
    const user = encodeURIComponent(this.#server.username);
    return `${base}/v1.0/users/${user.replace("%40", "@")}/`;
  }

  /**
   * @returns {Promise<string>} The value of the Authorization header.
   */
  async #getAuthorization() {
    if (!this.#oAuth) {
      const { username, password } = this.#server;
      const bytes = lazy.MailStringUtils.stringToByteString(
        `${username}:${password}`
      );
      return `Basic ${btoa(bytes)}`;
    }
    const { promise, resolve, reject } = Promise.withResolvers();
    this.#oAuth.getAccessToken({
      onSuccess: resolve,
      onFailure: () => reject(new GraphRequestError("Signing in failed", 401)),
    });
    return `Bearer ${await promise}`;
  }

  /**
   * Asks the user to sign in again if the current sign-in doesn't include
   * access to contacts.
   */
  async signIn() {
    if (!this.needsSignIn) {
      return;
    }
    const { promise, resolve, reject } = Promise.withResolvers();
    this.#oAuth.getAccessTokenWithAllScopes({
      onSuccess: resolve,
      onFailure: () => reject(new GraphRequestError("Signing in failed", 401)),
    });
    await promise;
  }

  /**
   * @param {string} method
   * @param {string} path - A path relative to the mailbox, or a full URL given
   *   by the server.
   * @param {object} [body]
   * @returns {Promise<?object>} The parsed response, if it has a body.
   * @throws {GraphRequestError}
   */
  async request(method, path, body) {
    const url = new URL(path, this.mailboxURL);
    if (url.origin != new URL(this.mailboxURL).origin) {
      // The credentials must not go to any other server.
      throw new GraphRequestError(`Unexpected server: ${url.origin}`, 0);
    }

    let hasNewToken = false;
    for (let retries = 0; ; ) {
      const headers = {
        Authorization: await this.#getAuthorization(),
        // Immutable IDs don't change if a contact is moved to another folder.
        Prefer: 'IdType="ImmutableId", odata.maxpagesize=100',
      };
      if (body) {
        headers["Content-Type"] = "application/json";
      }

      let response, text;
      // AbortSignal.timeout() needs a window.
      const abortController = new AbortController();
      const timeout = setTimeout(
        () => abortController.abort(),
        REQUEST_TIMEOUT_MS
      );
      try {
        response = await fetch(url, {
          method,
          headers,
          body: body && JSON.stringify(body),
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: abortController.signal,
        });
        text = await response.text();
      } catch (ex) {
        throw new GraphRequestError(
          `${method} ${url.pathname} failed: ${ex.message}`,
          0,
          "",
          ex
        );
      } finally {
        clearTimeout(timeout);
      }

      if (response.ok) {
        return text ? JSON.parse(text) : null;
      }

      if (response.status == 401 && this.#oAuth && !hasNewToken) {
        hasNewToken = true;
        this.#oAuth.clearAccessToken();
        continue;
      }

      if (response.status == 403 && this.needsSignIn) {
        // This says nothing about the permissions of the user, as the token
        // doesn't include contacts. There may be a better one by now.
        this.#initOAuth();
        if (!this.needsSignIn) {
          continue;
        }
        throw new GraphRequestError(
          `${method} ${url.pathname} failed: The sign-in doesn't include contacts`,
          401
        );
      }

      if ([429, 503, 504].includes(response.status) && retries < MAX_RETRIES) {
        retries++;
        const delay =
          parseInt(response.headers.get("Retry-After"), 10) ||
          DEFAULT_RETRY_DELAY_S;
        await new Promise(resolve =>
          setTimeout(resolve, Math.min(delay, MAX_RETRY_DELAY_S) * 1000)
        );
        continue;
      }

      let error;
      try {
        error = JSON.parse(text).error;
      } catch {
        // Not every error comes from Graph itself, e.g. those of a proxy.
      }
      throw new GraphRequestError(
        `${method} ${url.pathname} failed: ${response.status} ${error?.message ?? ""}`,
        response.status,
        error?.code
      );
    }
  }

  /**
   * Requests all pages of a collection.
   *
   * @param {string} path
   * @returns {Promise<object[]>}
   */
  async #requestAll(path) {
    const items = [];
    while (path) {
      const page = await this.request("GET", path);
      items.push(...page.value);
      path = page["@odata.nextLink"];
    }
    return items;
  }

  /**
   * Finds the default contacts folder. The list of contact folders only has
   * the folders below it.
   *
   * @returns {Promise<?object>} A Graph contact folder.
   */
  async #getDefaultFolder() {
    try {
      return await this.request("GET", "contactFolders/contacts");
    } catch (ex) {
      if (!ex.isRefusal || ex.status == 403) {
        throw ex;
      }
    }
    // The well-known name is not documented for contacts. If the server
    // doesn't accept it, any contact in the folder gives its ID.
    const { value } = await this.request(
      "GET",
      "contacts?$top=1&$select=parentFolderId"
    );
    if (!value.length) {
      return null;
    }
    return this.request(
      "GET",
      `contactFolders/${encodeURIComponent(value[0].parentFolderId)}`
    );
  }

  /**
   * Finds all contact folders of the mailbox.
   *
   * @returns {Promise<{id: string, name: string}[]>} The folders, with the
   *   default one first. The name of a subfolder includes its parents.
   */
  async getFolders() {
    const folders = new Map();
    const addFolder = async (folder, parentName, depth) => {
      if (folders.has(folder.id)) {
        return;
      }
      const name = parentName
        ? `${parentName}/${folder.displayName}`
        : folder.displayName;
      folders.set(folder.id, { id: folder.id, name });
      if (depth < MAX_FOLDER_DEPTH) {
        const children = await this.#requestAll(
          `contactFolders/${encodeURIComponent(folder.id)}/childFolders`
        );
        for (const child of children) {
          await addFolder(child, name, depth + 1);
        }
      }
    };

    const defaultFolder = await this.#getDefaultFolder();
    if (defaultFolder) {
      folders.set(defaultFolder.id, {
        id: defaultFolder.id,
        name: defaultFolder.displayName,
      });
    }
    for (const folder of await this.#requestAll("contactFolders")) {
      await addFolder(folder, "", 1);
    }
    return [...folders.values()];
  }
}
