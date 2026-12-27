/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Turns the spaces toolbar into an app bar that replaces the tabs, if the
 * mail.appearance.appBar preference is set. Tabs that don't belong to one of
 * the buttons of the toolbar, like opened messages, get their own entry in it.
 * See designs/appBar.css.
 */

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

const lazy = {};
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "isEnabled",
  "mail.appearance.appBar",
  false,
  () => toggle()
);

const root = document.documentElement;
const spacesToolbar = document.getElementById("spacesToolbar");
const tabmail = document.getElementById("tabmail");

/** @type {HTMLElement} - Contains the entries of the open tabs. */
const container = document.createElement("div");
container.id = "appBarTabs";
container.className = "spaces-toolbar-container";

/** @type {boolean} - If an update of the entries is already scheduled. */
let isUpdatePending = false;

/**
 * Show or hide the app bar. The tabs stay visible as long as the spaces toolbar
 * is hidden, because the open tabs would be out of reach otherwise.
 */
function toggle() {
  const isShown = lazy.isEnabled && !spacesToolbar.hidden;
  root.toggleAttribute("app-bar", isShown);
  // The preference replaces the button to hide the toolbar.
  document.getElementById("collapseButton").hidden = isShown;
  // The titles of the buttons contain the shortcuts, the menu items don't.
  for (const space of window.gSpacesToolbar.spaces ?? []) {
    if (space.menuitem?.label) {
      space.button.dataset.label = space.menuitem.label;
    }
  }
  update();
}

/**
 * Find the tab that the button of a space stands for.
 *
 * @param {SpaceInfo} space
 * @returns {?object} The tabInfo of the tab, if it is open.
 */
function getMainTab(space) {
  return tabmail.tabInfo.find(
    tab => space.tabInSpace(tab) == 1 && tab.mode.name != "mailMessageTab"
  );
}

/**
 * Create the entry of an open tab.
 *
 * @param {object} tab - The tabInfo of the tab.
 * @returns {HTMLElement}
 */
function createEntry(tab) {
  const entry = document.createElement("div");
  entry.className = "app-bar-tab";

  const button = document.createElement("button");
  button.className = "spaces-toolbar-button";
  button.dataset.mode = tab.mode.name;
  button.title = tab.title;
  button.tabIndex = -1;
  button.classList.toggle("current", tab == tabmail.currentTabInfo);
  button.append(document.createElement("img"));
  button.firstChild.alt = "";
  // Don't move the focus into the toolbar, like the other buttons.
  button.addEventListener("mousedown", event => event.preventDefault());
  button.addEventListener("click", () => tabmail.switchToTab(tab));
  button.addEventListener("auxclick", event => {
    if (event.button == 1) {
      tabmail.closeTab(tab);
    }
  });
  entry.append(button);

  if (tab.canClose) {
    const closeButton = document.createElement("button");
    closeButton.className = "app-bar-tab-close";
    closeButton.tabIndex = -1;
    document.l10n.setAttributes(closeButton, "app-bar-close-tab-button");
    closeButton.append(document.createElement("img"));
    closeButton.firstChild.alt = "";
    closeButton.addEventListener("mousedown", event => event.preventDefault());
    closeButton.addEventListener("click", () => tabmail.closeTab(tab));
    entry.append(closeButton);
  }
  return entry;
}

/**
 * Update the entries of the open tabs.
 */
function update() {
  if (isUpdatePending) {
    return;
  }
  isUpdatePending = true;
  // The tab monitor gets called before the list of tabs has changed.
  setTimeout(() => {
    isUpdatePending = false;
    if (!root.hasAttribute("app-bar") || !window.gSpacesToolbar.spaces) {
      container.replaceChildren();
      spacesToolbar.removeAttribute("tab-selected");
      return;
    }
    const mainTabs = new Set(window.gSpacesToolbar.spaces.map(getMainTab));
    const tabs = tabmail.tabInfo.filter(tab => !mainTabs.has(tab));
    container.replaceChildren(...tabs.map(createEntry));
    spacesToolbar.toggleAttribute(
      "tab-selected",
      tabs.includes(tabmail.currentTabInfo)
    );
    // Keep the toolbar reachable with the keyboard if the focused entry is gone.
    if (!window.gSpacesToolbar.focusButton?.isConnected) {
      window.gSpacesToolbar.setFocusButton(
        document.getElementById("mailButton")
      );
    }
  });
}

/**
 * Return to the main tab of a space when its button is clicked, also if another
 * tab of the same space is selected. The spaces toolbar would stay there.
 *
 * @param {MouseEvent} event
 */
function onSpaceClick(event) {
  if (!root.hasAttribute("app-bar") || event.button != 0) {
    return;
  }
  const button = event.target.closest(".spaces-toolbar-button");
  const space = window.gSpacesToolbar.spaces.find(s => s.button == button);
  const tab = space && getMainTab(space);
  if (tab) {
    tabmail.switchToTab(tab);
  }
}

window.addEventListener(
  "load",
  () => {
    spacesToolbar
      .querySelector(".spaces-toolbar-top-container")
      .after(container);
    spacesToolbar.addEventListener("click", onSpaceClick, true);
    new MutationObserver(toggle).observe(spacesToolbar, {
      attributeFilter: ["hidden"],
    });
    tabmail.registerTabMonitor({
      monitorName: "appBar",
      onTabTitleChanged: update,
      onTabSwitched: update,
      onTabOpened: update,
      onTabClosing: update,
      onTabPersist() {},
      onTabRestored: update,
    });
    toggle();
  },
  { once: true }
);
window.addEventListener("spaces-toolbar-ready", toggle, { once: true });
document.l10n.ready.then(toggle);
