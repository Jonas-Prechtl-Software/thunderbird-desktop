/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

var { MailServices } = ChromeUtils.importESModule(
  "resource:///modules/MailServices.sys.mjs"
);

var { click_menus_in_sequence } = ChromeUtils.importESModule(
  "resource://testing-common/mail/WindowHelpers.sys.mjs"
);

let threadTree,
  prefsWindow,
  prefsDocument,
  tabmail,
  folderSource,
  folderParent,
  folderChild1,
  folderChild2;

add_setup(async () => {
  // Start with the default appearance settings and restore the original
  // preference values when the tests finish.
  await SpecialPowers.pushPrefEnv({
    clear: [
      ["mail.appearance.design"],
      ["mail.appearance.appBar"],
      ["mail.appearance.accentColor"],
      ["mail.threadpane.listview"],
      ["mail.threadpane.cardsview.rowcount"],
      ["mail.threadpane.table.horizontal_scroll"],
      ["mailnews.default_view_flags"],
      ["mailnews.default_sort_type"],
      ["mailnews.default_sort_order"],
    ],
  });

  const account = MailServices.accounts.createLocalMailAccount();
  const rootFolder = account.incomingServer.rootFolder;
  rootFolder.QueryInterface(Ci.nsIMsgLocalMailFolder);
  folderSource = rootFolder.createLocalSubfolder("ViewFlagsSource");
  folderParent = rootFolder.createLocalSubfolder("ViewFlagsParent");
  folderParent.QueryInterface(Ci.nsIMsgLocalMailFolder);
  folderChild1 = folderParent.createLocalSubfolder("Child1", null);
  folderChild2 = folderParent.createLocalSubfolder("Child2", null);

  // Access the folder once to let the code store the current default settings.
  tabmail = document.getElementById("tabmail");
  tabmail.currentAbout3Pane.displayFolder(folderSource);
  threadTree = tabmail.currentAbout3Pane.threadTree;

  ({ prefsWindow, prefsDocument } = await openNewPrefsTab("paneAppearance"));

  registerCleanupFunction(() => {
    MailServices.accounts.removeAccount(account, false);
  });
});

/**
 *
 * @param {XULElement} menu - The menuitem to click.
 * @param {integer} index - The index of the menupoup children to select.
 */
async function changeMenuItem(menu, index) {
  menu.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(menu, {}, prefsWindow);
  await BrowserTestUtils.waitForPopupEvent(menu.menupopup, "shown");
  menu.menupopup.activateItem(menu.menupopup.children[index]);
  await BrowserTestUtils.waitForPopupEvent(menu.menupopup, "hidden");
}

add_task(async function test_cards_table_switch() {
  info("Check that the default options are correct");

  Assert.equal(
    prefsDocument.getElementById("appearanceViewStyle").selectedItem.value,
    Services.prefs.getIntPref("mail.threadpane.listview"),
    "The thread appearance style should match the default pref"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(
      prefsDocument.getElementById("cardsViewOptions")
    ),
    "Cards view options are visible"
  );
  Assert.ok(
    BrowserTestUtils.isHidden(prefsDocument.getElementById("tableViewOptions")),
    "Table view options are hidden"
  );

  info("Test changing from 2 to 3 rows");

  Assert.equal(
    prefsDocument.getElementById("appearanceCardRows").selectedItem.value,
    Services.prefs.getIntPref("mail.threadpane.cardsview.rowcount"),
    "The cards row style should match the default pref"
  );

  const cardStyle3Rows = prefsDocument.getElementById("cardStyle3Rows");
  cardStyle3Rows.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(cardStyle3Rows, {}, prefsWindow);

  await BrowserTestUtils.waitForMutationCondition(
    threadTree,
    {
      attributes: true,
      attributeFilter: ["class"],
    },
    () => !threadTree.classList.contains("cards-row-compact")
  );

  info("Test switching to table view");

  const switchedToTable = BrowserTestUtils.waitForAttribute(
    "rows",
    threadTree,
    "thread-row"
  );

  EventUtils.synthesizeMouseAtCenter(
    prefsDocument.getElementById("appearanceStyleTable"),
    {},
    prefsWindow
  );

  await switchedToTable;

  Assert.ok(
    BrowserTestUtils.isHidden(prefsDocument.getElementById("cardsViewOptions")),
    "Cards view options are hidden"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(
      prefsDocument.getElementById("tableViewOptions")
    ),
    "Table view options are visible"
  );

  info("Test horizontal scroll option");

  const tableHorizontalScroll = prefsDocument.getElementById(
    "tableHorizontalScroll"
  );
  Assert.equal(
    tableHorizontalScroll.checked,
    Services.prefs.getBoolPref("mail.threadpane.table.horizontal_scroll"),
    "The table horizontal scroll should match the default pref"
  );

  tableHorizontalScroll.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(tableHorizontalScroll, {}, prefsWindow);

  await TestUtils.waitForCondition(
    () => threadTree.table.isHorizontalScroll,
    "The table view should have horizontal scroll"
  );

  tableHorizontalScroll.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(tableHorizontalScroll, {}, prefsWindow);

  await TestUtils.waitForCondition(
    () => !threadTree.table.isHorizontalScroll,
    "The table view shouldn't have horizontal scroll"
  );

  info("Test switching back to cards view");

  const switchedToCards = BrowserTestUtils.waitForAttribute(
    "rows",
    threadTree,
    "thread-card"
  );

  const appearanceStyleCards = prefsDocument.getElementById(
    "appearanceStyleCards"
  );
  appearanceStyleCards.scrollIntoView({
    block: "end",
    behavior: "instant",
  });
  EventUtils.synthesizeMouseAtCenter(appearanceStyleCards, {}, prefsWindow);

  await switchedToCards;

  Assert.ok(
    BrowserTestUtils.isVisible(
      prefsDocument.getElementById("cardsViewOptions")
    ),
    "Cards view options are visible"
  );
  Assert.ok(
    BrowserTestUtils.isHidden(prefsDocument.getElementById("tableViewOptions")),
    "Table view options are hidden"
  );
});

add_task(async function test_default_preferences_flags() {
  info("Check that the menulist selected values match the preferences values.");

  Assert.equal(
    prefsDocument.getElementById("accentColor").selectedItem.value,
    Services.prefs.getStringPref("mail.appearance.accentColor"),
    "The accent color menuitem should match the default pref"
  );
  Assert.equal(
    prefsDocument.getElementById("defaultViewFlags").selectedItem.value,
    Services.prefs.getIntPref("mailnews.default_view_flags"),
    "The view flags menuitem should match the default pref"
  );
  Assert.equal(
    prefsDocument.getElementById("defaultSortType").selectedItem.value,
    Services.prefs.getIntPref("mailnews.default_sort_type"),
    "The sort type menuitem should match the default pref"
  );
  Assert.equal(
    prefsDocument.getElementById("defaultSortOrder").selectedItem.value,
    Services.prefs.getIntPref("mailnews.default_sort_order"),
    "The sort order menuitem should match the default pref"
  );
});

add_task(async function test_edit_design() {
  const menulist = prefsDocument.getElementById("appearanceDesign");
  const folderPane =
    tabmail.tabInfo[0].chromeBrowser.contentDocument.getElementById(
      "folderPane"
    );
  const background = () =>
    folderPane.documentGlobal.getComputedStyle(folderPane).backgroundColor;

  Assert.equal(
    menulist.selectedItem.value,
    "slate",
    "The design should match the default pref"
  );
  const slateBackground = background();
  Assert.equal(
    slateBackground,
    "rgb(34, 36, 39)",
    "The folder pane should be dark in the slate design"
  );

  await changeMenuItem(menulist, 3);
  Assert.equal(
    Services.prefs.getStringPref("mail.appearance.design"),
    "classic",
    "The design pref should have been updated"
  );
  await TestUtils.waitForCondition(
    () => background() != slateBackground,
    "The folder pane should change without a restart"
  );

  await changeMenuItem(menulist, 0);
  await TestUtils.waitForCondition(
    () => background() == slateBackground,
    "The folder pane should be dark again"
  );
});

add_task(async function test_navigation_column() {
  const root = document.documentElement;
  const mailTab = tabmail.tabInfo[0];
  const prefsTab = tabmail.currentTabInfo;
  Assert.ok(
    !root.hasAttribute("navigation-column"),
    "The settings tab should have no navigation column"
  );

  tabmail.switchToTab(mailTab);
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => root.hasAttribute("navigation-column")
  );
  const folderPane =
    mailTab.chromeBrowser.contentDocument.getElementById("folderPane");
  Assert.equal(
    Math.round(mailTab.chromeBrowser.getBoundingClientRect().top),
    0,
    "The folder pane should start at the top of the window"
  );
  const { paneLayout } = mailTab.chromeBrowser.contentWindow;
  paneLayout.folderPaneSplitter.isCollapsed = true;
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => !root.hasAttribute("navigation-column")
  );
  paneLayout.folderPaneSplitter.isCollapsed = false;
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => root.hasAttribute("navigation-column")
  );
  Assert.ok(BrowserTestUtils.isVisible(folderPane), "Folder pane is visible");

  tabmail.switchToTab(prefsTab);
  // Wait until the settings tab is painted, so that it receives clicks again.
  await new Promise(resolve =>
    prefsWindow.requestAnimationFrame(() =>
      prefsWindow.requestAnimationFrame(resolve)
    )
  );
});

add_task(async function test_app_bar() {
  const root = document.documentElement;
  const mailTab = tabmail.tabInfo[0];
  const prefsTab = tabmail.currentTabInfo;
  const tabsToolbar = document.getElementById("tabs-toolbar");
  const mailButton = document.getElementById("mailButton");
  const entries = document.getElementById("appBarTabs");
  const checkbox = prefsDocument.getElementById("appearanceAppBar");
  // Clicks only reach the right element of the settings once it is painted.
  const settingsPainted = () =>
    new Promise(resolve =>
      prefsWindow.requestAnimationFrame(() =>
        prefsWindow.requestAnimationFrame(resolve)
      )
    );

  Assert.ok(!checkbox.checked, "The app bar should be disabled by default");
  Assert.ok(BrowserTestUtils.isVisible(tabsToolbar), "The tabs are visible");

  EventUtils.synthesizeMouseAtCenter(checkbox, {}, prefsWindow);
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => root.hasAttribute("app-bar")
  );
  Assert.ok(
    Services.prefs.getBoolPref("mail.appearance.appBar"),
    "The app bar pref should have been updated"
  );
  Assert.ok(BrowserTestUtils.isHidden(tabsToolbar), "The tabs are hidden");
  Assert.equal(
    entries.childElementCount,
    0,
    "The main tabs of the spaces should have no entry"
  );

  const addonsTab = window.openTab("contentTab", { url: "about:addons" });
  await BrowserTestUtils.waitForMutationCondition(
    entries,
    { childList: true, subtree: true, attributes: true },
    () => entries.querySelector(".spaces-toolbar-button.current")
  );
  Assert.equal(entries.childElementCount, 1, "The tab should have an entry");

  EventUtils.synthesizeMouseAtCenter(mailButton, {}, window);
  Assert.equal(tabmail.currentTabInfo, mailTab, "The mail tab is selected");
  await BrowserTestUtils.waitForMutationCondition(
    entries,
    { childList: true, subtree: true, attributes: true },
    () => !entries.querySelector(".spaces-toolbar-button.current")
  );

  entries.querySelector(".spaces-toolbar-button").click();
  Assert.equal(tabmail.currentTabInfo, addonsTab, "The new tab is selected");
  await BrowserTestUtils.waitForMutationCondition(
    entries,
    { childList: true, subtree: true, attributes: true },
    () => entries.querySelector(".spaces-toolbar-button.current")
  );
  entries.querySelector(".app-bar-tab-close").click();
  await BrowserTestUtils.waitForMutationCondition(
    entries,
    { childList: true },
    () => !entries.childElementCount
  );
  Assert.ok(!tabmail.tabInfo.includes(addonsTab), "The new tab is closed");

  info("The tabs should return while the spaces toolbar is hidden.");
  window.gSpacesToolbar.toggleToolbar(true);
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => !root.hasAttribute("app-bar")
  );
  Assert.ok(BrowserTestUtils.isVisible(tabsToolbar), "The tabs are visible");
  window.gSpacesToolbar.toggleToolbar(false);
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => root.hasAttribute("app-bar")
  );

  tabmail.switchToTab(prefsTab);
  await settingsPainted();

  EventUtils.synthesizeMouseAtCenter(checkbox, {}, prefsWindow);
  await BrowserTestUtils.waitForMutationCondition(
    root,
    { attributes: true },
    () => !root.hasAttribute("app-bar")
  );
  Assert.ok(BrowserTestUtils.isVisible(tabsToolbar), "The tabs are visible");
  // The settings have moved down, below the tabs.
  await settingsPainted();
});

add_task(async function test_edit_accent_color() {
  info(
    "Ensure that changing the accent color menulist updates the preference."
  );

  await changeMenuItem(prefsDocument.getElementById("accentColor"), 2);
  await new Promise(requestAnimationFrame);

  Assert.equal(
    Services.prefs.getStringPref("mail.appearance.accentColor"),
    "purple",
    "The accent color pref should have been updated"
  );

  info(
    "Ensure that the changed accent color matches with an item consuming it."
  );

  const tabLineStyle = window.getComputedStyle(
    document.querySelector(`.tab-line[selected]`)
  );
  const iconStyle = window.getComputedStyle(
    prefsDocument
      .getElementById("accentColor")
      .shadowRoot.querySelector(`[part="icon"]`)
  );
  Assert.equal(
    tabLineStyle.backgroundColor,
    iconStyle.backgroundColor,
    "The tab line background color should match the selected color"
  );

  await changeMenuItem(prefsDocument.getElementById("accentColor"), 0);
  await new Promise(requestAnimationFrame);

  Assert.equal(
    Services.prefs.getStringPref("mail.appearance.accentColor"),
    "accent-color",
    "The accent color pref should have been updated"
  );

  await changeMenuItem(prefsDocument.getElementById("accentColor"), 7);
  Assert.equal(
    Services.prefs.getStringPref("mail.appearance.accentColor"),
    "design",
    "The accent color should follow the design again"
  );
});

add_task(async function test_edit_flags_all_folders() {
  info("Ensure that changing the menulist updates the preferences correctly.");

  const defaultFlagUnthreaded = prefsDocument.getElementById(
    "defaultFlagUnthreaded"
  );
  defaultFlagUnthreaded.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(defaultFlagUnthreaded, {}, prefsWindow);

  Assert.equal(
    Services.prefs.getIntPref("mailnews.default_view_flags"),
    0,
    "The view flags pref should have been updated"
  );

  await changeMenuItem(prefsDocument.getElementById("defaultSortType"), 1);

  Assert.equal(
    Services.prefs.getIntPref("mailnews.default_sort_type"),
    19,
    "The sort type pref should have been updated"
  );

  const defaultSortOrderAscending = prefsDocument.getElementById(
    "defaultSortOrderAscending"
  );
  defaultSortOrderAscending.scrollIntoView({
    block: "end",
    behavior: "instant",
  });

  const sortOrderPrefChanged = TestUtils.waitForPrefChange(
    "mailnews.default_sort_order",
    newValue => newValue == 1
  );

  EventUtils.synthesizeMouseAtCenter(
    defaultSortOrderAscending,
    {},
    prefsWindow
  );

  await sortOrderPrefChanged;

  info("Test that a previously accessed folder didn't change its flags");

  const dbFolder = folderSource.msgDatabase.dBFolderInfo;
  Assert.equal(
    dbFolder.viewFlags,
    Ci.nsMsgViewFlagsType.kThreadedDisplay,
    "viewFlags should remain threaded"
  );
  Assert.equal(
    dbFolder.sortType,
    Ci.nsMsgViewSortType.byDate,
    "sortType should remain byDate"
  );
  Assert.equal(
    dbFolder.sortOrder,
    Ci.nsMsgViewSortOrder.descending,
    "sortOrder should remain descending"
  );
  folderSource.msgDatabase = null;

  Assert.equal(
    threadTree.table.body.getAttribute("role"),
    "treegrid",
    "The currently selected folder should be presented as Tree Grid View"
  );

  info("Apply the new flags to all existing folders");

  const applyPromise = TestUtils.topicObserved("global-view-flags-changed");

  const dialogPromise = BrowserTestUtils.promiseAlertDialog("accept");
  const applyAll = prefsDocument.getElementById("applyAll");
  applyAll.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(applyAll, {}, prefsWindow);
  await dialogPromise;
  await applyPromise;

  for (const folder of [folderSource, folderParent, folderChild1]) {
    const dbInfo = folder.msgDatabase.dBFolderInfo;
    Assert.equal(
      dbInfo.viewFlags,
      Ci.nsMsgViewFlagsType.kNone,
      `viewFlags should be unthreaded for ${folder.name}`
    );
    Assert.equal(
      dbInfo.sortType,
      Ci.nsMsgViewSortType.bySubject,
      `sortType should be bySubject for ${folder.name}`
    );
    Assert.equal(
      dbInfo.sortOrder,
      Ci.nsMsgViewSortOrder.ascending,
      `sortOrder should be ascending for ${folder.name}`
    );
    folder.msgDatabase = null;
  }

  Assert.equal(
    threadTree.table.body.getAttribute("role"),
    "listbox",
    "The currently selected folder should be presented as Listbox"
  );
});

add_task(async function test_edit_flags_single_folders() {
  info("Change flags and only apply them to a single folder");

  const defaultFlagThreaded = prefsDocument.getElementById(
    "defaultFlagThreaded"
  );
  defaultFlagThreaded.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(defaultFlagThreaded, {}, prefsWindow);
  await changeMenuItem(prefsDocument.getElementById("defaultSortType"), 0);

  const defaultSortOrderDescending = prefsDocument.getElementById(
    "defaultSortOrderDescending"
  );
  defaultSortOrderDescending.scrollIntoView({
    block: "end",
    behavior: "instant",
  });
  EventUtils.synthesizeMouseAtCenter(
    defaultSortOrderDescending,
    {},
    prefsWindow
  );

  const chooseButton = prefsDocument.getElementById("applyChoose");
  const choosePopup = prefsDocument.getElementById("folderPickerMenuPopup");

  let applyPromise = TestUtils.topicObserved("global-view-flags-changed");

  chooseButton.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(chooseButton, {}, prefsWindow);
  await BrowserTestUtils.waitForPopupEvent(choosePopup, "shown");
  let dialogPromise = BrowserTestUtils.promiseAlertDialog("accept");
  await click_menus_in_sequence(choosePopup, [
    { class: "apply-view-to-folder-menu" },
    { label: "Local Folders" },
    { label: folderParent.name },
    { label: folderParent.name },
  ]);
  await dialogPromise;
  await BrowserTestUtils.waitForPopupEvent(choosePopup, "hidden");
  await applyPromise;

  const dbInfo = folderParent.msgDatabase.dBFolderInfo;
  Assert.equal(
    dbInfo.viewFlags,
    Ci.nsMsgViewFlagsType.kThreadedDisplay,
    "viewFlags should be set to threaded"
  );
  Assert.equal(
    dbInfo.sortType,
    Ci.nsMsgViewSortType.byDate,
    "sortType should be set to byDate"
  );
  Assert.equal(
    dbInfo.sortOrder,
    Ci.nsMsgViewSortOrder.descending,
    "sortOrder should be set to descending"
  );
  folderSource.msgDatabase = null;

  info("Change flags and apply them to a folder and its children");

  const defaultFlagGrouped = prefsDocument.getElementById("defaultFlagGrouped");
  defaultFlagGrouped.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(defaultFlagGrouped, {}, prefsWindow);
  await changeMenuItem(prefsDocument.getElementById("defaultSortType"), 1);

  const defaultSortOrderAscending = prefsDocument.getElementById(
    "defaultSortOrderAscending"
  );
  defaultSortOrderAscending.scrollIntoView({
    block: "end",
    behavior: "instant",
  });
  EventUtils.synthesizeMouseAtCenter(
    defaultSortOrderAscending,
    {},
    prefsWindow
  );

  applyPromise = TestUtils.topicObserved("global-view-flags-changed");

  chooseButton.scrollIntoView({ block: "end", behavior: "instant" });
  EventUtils.synthesizeMouseAtCenter(chooseButton, {}, prefsWindow);
  await BrowserTestUtils.waitForPopupEvent(choosePopup, "shown");
  dialogPromise = BrowserTestUtils.promiseAlertDialog("accept");
  await click_menus_in_sequence(choosePopup, [
    { class: "apply-view-to-folder-and-children-menu" },
    { label: "Local Folders" },
    { label: folderParent.name },
    { label: folderParent.name },
  ]);
  await dialogPromise;
  await BrowserTestUtils.waitForPopupEvent(choosePopup, "hidden");
  await applyPromise;

  for (const folder of [folderParent, folderChild1, folderChild2]) {
    const dbFolderInfo = folder.msgDatabase.dBFolderInfo;
    Assert.ok(
      dbFolderInfo.viewFlags & Ci.nsMsgViewFlagsType.kGroupBySort,
      `viewFlags should be grouped by sort for ${folder.name}`
    );
    Assert.equal(
      dbFolderInfo.sortType,
      Ci.nsMsgViewSortType.bySubject,
      `sortType should be bySubject for ${folder.name}`
    );
    Assert.equal(
      dbFolderInfo.sortOrder,
      Ci.nsMsgViewSortOrder.ascending,
      `sortOrder should be ascending for ${folder.name}`
    );
    folder.msgDatabase = null;
  }
});

add_task(async function test_layoutCheckboxes() {
  // Checkbox test wants no open prefs tab.
  await closePrefsTab();

  await testCheckboxes(
    "paneAppearance",
    "layoutGroup",
    {
      checkboxID: "drawInTitlebar",
      pref: "mail.tabs.drawInTitlebar",
    },
    {
      checkboxID: "autoHideTabbar",
      pref: "mail.tabs.autoHide",
    }
  );

  ({ prefsWindow, prefsDocument } = await openNewPrefsTab("paneAppearance"));
});
