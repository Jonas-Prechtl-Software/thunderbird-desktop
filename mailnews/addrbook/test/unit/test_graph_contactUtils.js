/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Tests the conversion between Graph contacts and vCards.
 */

const { GraphContactUtils } = ChromeUtils.importESModule(
  "resource:///modules/GraphContactUtils.sys.mjs"
);
const { VCardProperties } = ChromeUtils.importESModule(
  "resource:///modules/VCardUtils.sys.mjs"
);

const CONTACT = {
  displayName: "Dr. Erika Anna Mustermann",
  surname: "Mustermann",
  givenName: "Erika",
  middleName: "Anna",
  title: "Dr.",
  generation: "Jr.",
  nickName: "Eri",
  companyName: "Beispiel; Söhne, GmbH",
  department: "Vertrieb",
  jobTitle: "Leiterin",
  profession: "Ingenieurin",
  emailAddresses: [
    { address: "erika@example.com", name: "Dr. Erika Anna Mustermann" },
    { address: "privat@example.com", name: "Dr. Erika Anna Mustermann" },
  ],
  businessPhones: ["+49 1", "+49 2"],
  homePhones: ["+49 3"],
  mobilePhone: "+49 4",
  businessAddress: {
    street: "Hauptstr. 1\nHinterhaus",
    city: "Freilassing",
    state: "Bayern",
    postalCode: "83395",
    countryOrRegion: "Deutschland",
  },
  homeAddress: {
    street: "Weg 2",
    city: "Salzburg",
    state: "",
    postalCode: "5020",
    countryOrRegion: "",
  },
  otherAddress: {
    street: "",
    city: "Wien",
    state: "",
    postalCode: "",
    countryOrRegion: "",
  },
  birthday: "1980-02-29T11:59:00Z",
  businessHomePage: "https://example.com/",
  personalNotes: "Zeile 1\nZeile 2; mit, Zeichen",
};

function vCardFrom(contact) {
  const vCard = new VCardProperties("4.0");
  GraphContactUtils.updateVCard(vCard, null, contact);
  // Make sure that the values survive being stored.
  return VCardProperties.fromVCard(vCard.toVCard());
}

add_task(function test_roundTrip() {
  Assert.deepEqual(
    Object.keys(CONTACT).sort(),
    GraphContactUtils.PROPERTIES.toSorted(),
    "this test should cover all properties"
  );
  const { body } = GraphContactUtils.getChanges(vCardFrom(CONTACT), null);
  Assert.deepEqual(body, CONTACT);
});

add_task(function test_cardProperties() {
  const map = vCardFrom(CONTACT).toPropertyMap();
  Assert.equal(map.get("PrimaryEmail"), "erika@example.com");
  Assert.equal(map.get("SecondEmail"), "privat@example.com");
  Assert.equal(map.get("LastName"), "Mustermann");
  Assert.equal(map.get("Company"), "Beispiel; Söhne, GmbH");
  Assert.equal(map.get("Department"), "Vertrieb");
  Assert.equal(map.get("CellularNumber"), "+49 4");
  Assert.equal(map.get("HomeCity"), "Salzburg");
  Assert.equal(map.get("BirthDay"), "29");
});

add_task(function test_noChangesAfterUpdate() {
  // None of these can be represented exactly.
  const vCard = new VCardProperties("4.0");
  const { base, isPending } = GraphContactUtils.updateVCard(vCard, null, {
    displayName: null,
    personalNotes: "a\r\nb\r\n",
    businessPhones: ["", "1", "2", "3"],
    emailAddresses: [{ name: "No address" }],
    birthday: "nonsense",
    homeAddress: {},
  });
  Assert.ok(!isPending);
  const stored = VCardProperties.fromVCard(vCard.toVCard());
  Assert.deepEqual(GraphContactUtils.getChanges(stored, base).sent, {});
});

add_task(function test_onlyChangedProperties() {
  const vCard = vCardFrom(CONTACT);
  const base = GraphContactUtils.readVCard(vCard);
  vCard.getFirstEntry("title").value = "Chefin";
  vCard.clearValues("note");
  Assert.deepEqual(GraphContactUtils.getChanges(vCard, base).body, {
    jobTitle: "Chefin",
    personalNotes: null,
  });
});

add_task(function test_clearStructuredProperties() {
  const vCard = vCardFrom(CONTACT);
  const base = GraphContactUtils.readVCard(vCard);
  for (const name of ["adr", "tel", "email", "bday", "url", "org"]) {
    vCard.clearValues(name);
  }
  const { body } = GraphContactUtils.getChanges(vCard, base);
  Assert.deepEqual(body.homeAddress, {
    street: "",
    city: "",
    state: "",
    postalCode: "",
    countryOrRegion: "",
  });
  Assert.deepEqual(body.homePhones, []);
  Assert.deepEqual(body.emailAddresses, []);
  Assert.strictEqual(body.mobilePhone, null);
  Assert.strictEqual(body.birthday, null);
  Assert.strictEqual(body.businessHomePage, null);
  Assert.strictEqual(body.companyName, null);
});

add_task(function test_mergeChangesOfBothSides() {
  const vCard = vCardFrom(CONTACT);
  const base = GraphContactUtils.readVCard(vCard);
  vCard.getFirstEntry("title").value = "Lokal";
  const result = GraphContactUtils.updateVCard(vCard, base, {
    ...CONTACT,
    jobTitle: "Server",
    nickName: "Server",
  });
  Assert.ok(result.isPending, "the local change should still be pending");
  Assert.equal(vCard.getFirstValue("title"), "Lokal");
  Assert.equal(vCard.getFirstValue("nickname"), "Server");
  Assert.deepEqual(GraphContactUtils.getChanges(vCard, result.base).body, {
    jobTitle: "Lokal",
  });
});

add_task(function test_keepLocalOnlyValues() {
  const vCard = VCardProperties.fromVCard(
    `BEGIN:VCARD
VERSION:4.0
FN:Test
EMAIL;TYPE=home;PREF=1:1@example.com
EMAIL:2@example.com
EMAIL:3@example.com
EMAIL:4@example.com
TEL;TYPE=fax:555
TEL:111
X-CUSTOM1:custom
ANNIVERSARY;VALUE=DATE:2000-01-01
END:VCARD
`.replaceAll("\n", "\r\n")
  );
  const { body, sent } = GraphContactUtils.getChanges(vCard, null);
  Assert.equal(body.emailAddresses.length, 3, "Exchange has 3 addresses");
  Assert.deepEqual(body.businessPhones, ["111"], "fax is not a business phone");

  GraphContactUtils.updateVCard(vCard, sent, {
    ...body,
    emailAddresses: [
      { address: "2@example.com" },
      { address: "1@example.com" },
    ],
  });
  Assert.deepEqual(vCard.getAllValuesSorted("email"), [
    "2@example.com",
    "1@example.com",
    "4@example.com",
  ]);
  Assert.equal(
    vCard.getAllEntries("email").find(e => e.value == "1@example.com").params
      .type,
    "home",
    "the type should be kept"
  );
  Assert.ok(vCard.getAllValues("tel").includes("555"));
  Assert.equal(vCard.getFirstValue("x-custom1"), "custom");
  Assert.ok(vCard.getFirstEntry("anniversary"));
});

add_task(function test_birthday() {
  for (const [value, expected] of [
    // Midnight in different time zones.
    ["1990-05-03T22:00:00Z", "1990-05-04"],
    ["1990-05-04T00:00:00Z", "1990-05-04"],
    ["1990-05-04T08:00:00Z", "1990-05-04"],
    // Graph.
    ["1990-05-04T11:59:00Z", "1990-05-04"],
  ]) {
    const vCard = vCardFrom({ birthday: value });
    Assert.equal(vCard.getFirstValue("bday"), expected, value);
  }

  const map = vCardFrom({ birthday: "1604-05-04T11:59:00Z" }).toPropertyMap();
  Assert.equal(map.get("BirthMonth"), "5");
  Assert.ok(!map.get("BirthYear"), "1604 should mean no year");

  const vCard = VCardProperties.fromVCard(
    "BEGIN:VCARD\r\nVERSION:4.0\r\nBDAY:--0504\r\nEND:VCARD\r\n"
  );
  Assert.equal(
    GraphContactUtils.getChanges(vCard, null).body.birthday,
    "1604-05-04T11:59:00Z"
  );
});
