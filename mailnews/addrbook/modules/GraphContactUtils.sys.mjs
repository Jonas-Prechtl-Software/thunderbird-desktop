/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  VCardPropertyEntry,
  VCardUtils,
} from "resource:///modules/VCardUtils.sys.mjs";

/**
 * Conversion between Graph contacts and vCards.
 *
 * Both sides are compared through a "plain" value for each Graph property: a
 * string, an array of strings, or an array of address parts. An empty string
 * or array means that the property is not set.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/contact
 */

/** The most email addresses Exchange stores for a contact. */
const MAX_EMAIL_ADDRESSES = 3;
/** The most home or business phone numbers Exchange stores for a contact. */
const MAX_PHONES = 2;
/** The year Exchange stores for a birthday without a year. */
const NO_YEAR = 1604;

const ADDRESS_PARTS = [
  "street",
  "city",
  "state",
  "postalCode",
  "countryOrRegion",
];

/**
 * @param {vCardValue} value - A string, or an array of (arrays of) strings.
 * @param {string} separator
 * @returns {string}
 */
function flatten(value, separator) {
  return [value ?? ""].flat(Infinity).filter(Boolean).join(separator);
}

/**
 * @param {?string} value
 * @returns {string} The value with Unix line endings, or an empty string.
 */
function plainText(value) {
  return (value ?? "").replace(/\r\n?/g, "\n");
}

/**
 * @param {VCardPropertyEntry} entry
 * @returns {string[]} The lower-case types of the entry.
 */
function entryTypes(entry) {
  return [entry.params.type ?? []].flat().map(type => type.toLowerCase());
}

/**
 * @param {string} name - The name of a vCard property with a text value.
 * @returns {object}
 */
function textField(name) {
  return {
    read: vCard => plainText(flatten(vCard.getFirstValue(name), ", ")),
    write(vCard, value) {
      const entry = vCard.getFirstEntry(name);
      if (!value) {
        vCard.clearValues(name);
      } else if (entry) {
        entry.value = value;
      } else {
        vCard.addEntry(new VCardPropertyEntry(name, {}, "text", value));
      }
    },
    fromGraph: plainText,
    toGraph: value => value || null,
  };
}

/**
 * @param {integer} index - The position of the component in the vCard `n`
 *   property.
 * @returns {object}
 */
function nameField(index) {
  return {
    read: vCard => {
      const value = vCard.getFirstValue("n");
      return Array.isArray(value) ? flatten(value[index], " ") : "";
    },
    write(vCard, value) {
      let entry = vCard.getFirstEntry("n");
      if (!Array.isArray(entry?.value)) {
        vCard.clearValues("n");
        entry = new VCardPropertyEntry("n", {}, "text", []);
        vCard.addEntry(entry);
      }
      entry.value = Array.from({ length: 5 }, (_, i) =>
        i == index ? value : (entry.value[i] ?? "")
      );
    },
    fromGraph: plainText,
    toGraph: value => value || null,
  };
}

/**
 * @param {boolean} isCompany - True for the company, which is the first
 *   component of the vCard `org` property. False for the department, which is
 *   everything after it.
 * @returns {object}
 */
function organizationField(isCompany) {
  const split = vCard => {
    const [company, ...department] = [vCard.getFirstValue("org") ?? ""].flat();
    return [company, flatten(department, ", ")];
  };
  return {
    read: vCard => split(vCard)[isCompany ? 0 : 1],
    write(vCard, value) {
      const parts = split(vCard);
      parts[isCompany ? 0 : 1] = value;
      vCard.clearValues("org");
      if (parts.some(Boolean)) {
        vCard.addEntry(
          new VCardPropertyEntry(
            "org",
            {},
            "text",
            parts[1] ? parts : [parts[0]]
          )
        );
      }
    },
    fromGraph: plainText,
    toGraph: value => value || null,
  };
}

/**
 * Replaces the vCard entries that represent a list on the server. Entries
 * whose value is still in the list keep their parameters.
 *
 * @param {VCardProperties} vCard
 * @param {VCardPropertyEntry[]} oldEntries - The entries to replace.
 * @param {string[]} values - The new values.
 * @param {function(VCardPropertyEntry):string} getValue
 * @param {function(string):VCardPropertyEntry} createEntry
 * @returns {VCardPropertyEntry[]} The entries now in the vCard.
 */
function replaceEntries(vCard, oldEntries, values, getValue, createEntry) {
  const newEntries = values.map(
    value => oldEntries.find(e => getValue(e) == value) ?? createEntry(value)
  );
  for (const entry of oldEntries) {
    vCard.removeEntry(entry);
  }
  for (const entry of newEntries) {
    vCard.addEntry(entry);
  }
  return newEntries;
}

const phoneValue = entry =>
  flatten(entry.value, " ").replace(/^tel:/i, "").trim();

/**
 * @param {string} type - "work", "home" or "cell".
 * @returns {object}
 */
function phoneField(type) {
  // Graph has no property for fax and pager numbers. These stay local.
  const typeOf = entry => {
    const types = entryTypes(entry);
    return ["fax", "pager", "cell", "home"].find(t => types.includes(t));
  };
  const max = type == "cell" ? 1 : MAX_PHONES;
  const entries = vCard =>
    vCard
      .getAllEntriesSorted("tel")
      .filter(e => (typeOf(e) ?? "work") == type && phoneValue(e))
      .slice(0, max);
  return {
    read: vCard => entries(vCard).map(phoneValue),
    write(vCard, values) {
      replaceEntries(
        vCard,
        entries(vCard),
        values,
        phoneValue,
        value => new VCardPropertyEntry("tel", { type }, "text", value)
      );
    },
    // `mobilePhone` is a string, the others are arrays.
    fromGraph: value => [value ?? []].flat().filter(Boolean),
    toGraph: values => (type == "cell" ? (values[0] ?? null) : values),
  };
}

const emailField = {
  _entries: vCard =>
    vCard
      .getAllEntriesSorted("email")
      .filter(e => e.value)
      .slice(0, MAX_EMAIL_ADDRESSES),
  read: vCard => emailField._entries(vCard).map(e => e.value),
  write(vCard, values) {
    const entries = replaceEntries(
      vCard,
      emailField._entries(vCard),
      values,
      e => e.value,
      value => new VCardPropertyEntry("email", {}, "text", value)
    );
    // The position in the list is the order of preference on the server.
    for (const [i, entry] of entries.entries()) {
      entry.params.pref = String(i + 1);
    }
  },
  fromGraph: value => (value ?? []).map(e => e.address).filter(Boolean),
  toGraph: (values, vCard) =>
    values.map(address => ({
      address,
      name: flatten(vCard.getFirstValue("fn"), " ") || address,
    })),
};

/**
 * @param {string} type - "work", "home" or "other".
 * @returns {object}
 */
function addressField(type) {
  const typeOf = entry => {
    const types = entryTypes(entry);
    return ["home", "other"].find(t => types.includes(t)) ?? "work";
  };
  const getEntry = vCard =>
    vCard.getAllEntriesSorted("adr").find(e => typeOf(e) == type);
  return {
    read(vCard) {
      const value = getEntry(vCard)?.value;
      if (!Array.isArray(value)) {
        return [];
      }
      const [poBox, extended, street, ...rest] = value;
      const parts = [
        flatten([poBox, street, extended], "\n"),
        ...rest.map(part => flatten(part, ", ")),
      ];
      return parts.some(Boolean)
        ? ADDRESS_PARTS.map((_, i) => parts[i] ?? "")
        : [];
    },
    write(vCard, value) {
      let entry = getEntry(vCard);
      if (!value.length) {
        if (entry) {
          vCard.removeEntry(entry);
        }
        return;
      }
      if (!entry) {
        entry = new VCardPropertyEntry("adr", { type }, "text", []);
        vCard.addEntry(entry);
      }
      const [street, ...rest] = value;
      entry.value = [
        "",
        "",
        street.includes("\n") ? street.split("\n") : street,
        ...rest,
      ];
    },
    fromGraph(value) {
      const parts = ADDRESS_PARTS.map(part => plainText(value?.[part]));
      return parts.some(Boolean) ? parts : [];
    },
    // Graph needs all of the parts, or it doesn't clear the others.
    toGraph: value =>
      Object.fromEntries(
        ADDRESS_PARTS.map((part, i) => [part, value[i] ?? ""])
      ),
  };
}

const birthdayField = {
  read(vCard) {
    const entry = vCard.getFirstEntry("bday");
    if (!entry?.value) {
      return "";
    }
    try {
      const { year, month, day } = VCardUtils.parseDate(
        flatten(entry.value, ""),
        entry.params
      );
      if (!month || !day) {
        return "";
      }
      return [
        String(year ?? NO_YEAR).padStart(4, "0"),
        String(month).padStart(2, "0"),
        String(day).padStart(2, "0"),
      ].join("-");
    } catch {
      return "";
    }
  },
  write(vCard, value) {
    vCard.clearValues("bday");
    if (value) {
      vCard.addEntry(new VCardPropertyEntry("bday", {}, "date", value));
    }
  },
  fromGraph(value) {
    const time = Date.parse(value ?? "");
    if (isNaN(time)) {
      return "";
    }
    // Graph writes birthdays as 11:59 UTC, but some clients store midnight in
    // the time zone of the user, which can be on the previous day in UTC.
    // Adding half a day gives the right date for both.
    return new Date(time + (12 * 60 - 1) * 60000).toISOString().slice(0, 10);
  },
  toGraph: value => (value ? `${value}T11:59:00Z` : null),
};

const homePageField = {
  _entry(vCard) {
    const entries = vCard
      .getAllEntriesSorted("url")
      .filter(e => !entryTypes(e).includes("home"));
    return entries.find(e => entryTypes(e).includes("work")) ?? entries[0];
  },
  read: vCard => flatten(homePageField._entry(vCard)?.value, ""),
  write(vCard, value) {
    const entry = homePageField._entry(vCard);
    if (entry && value) {
      entry.value = value;
    } else if (entry) {
      vCard.removeEntry(entry);
    } else if (value) {
      vCard.addEntry(
        new VCardPropertyEntry("url", { type: "work" }, "uri", value)
      );
    }
  },
  fromGraph: plainText,
  toGraph: value => value || null,
};

/**
 * The synchronized properties of a Graph contact. Properties missing here
 * (such as `manager`) are never requested or sent, so they stay as they are on
 * the server.
 */
const FIELDS = {
  displayName: textField("fn"),
  surname: nameField(0),
  givenName: nameField(1),
  middleName: nameField(2),
  title: nameField(3),
  generation: nameField(4),
  nickName: textField("nickname"),
  companyName: organizationField(true),
  department: organizationField(false),
  jobTitle: textField("title"),
  profession: textField("role"),
  emailAddresses: emailField,
  businessPhones: phoneField("work"),
  homePhones: phoneField("home"),
  mobilePhone: phoneField("cell"),
  businessAddress: addressField("work"),
  homeAddress: addressField("home"),
  otherAddress: addressField("other"),
  birthday: birthdayField,
  businessHomePage: homePageField,
  personalNotes: textField("note"),
};

const isSame = (a, b) => JSON.stringify(a) == JSON.stringify(b);

export const GraphContactUtils = {
  /** The names of the synchronized Graph properties. */
  PROPERTIES: Object.keys(FIELDS),

  /**
   * Gets the plain values of all synchronized properties.
   *
   * @param {VCardProperties} vCard
   * @returns {object}
   */
  readVCard(vCard) {
    return Object.fromEntries(
      Object.entries(FIELDS).map(([name, field]) => [name, field.read(vCard)])
    );
  },

  /**
   * Gets the changes to send to the server.
   *
   * @param {VCardProperties} vCard
   * @param {?object} base - The plain values when the contact was last
   *   synchronized, or null if the contact is not on the server yet.
   * @returns {{body: object, sent: object}} The body of the request, and the
   *   plain values the server has after it. For a new contact, these include
   *   the empty ones. Both are empty if nothing changed.
   */
  getChanges(vCard, base) {
    const body = {};
    const sent = {};
    for (const [name, field] of Object.entries(FIELDS)) {
      const value = field.read(vCard);
      if (base && isSame(value, base[name])) {
        continue;
      }
      sent[name] = value;
      if (!base && !value.length) {
        continue;
      }
      // A contact without a name can't be found in Outlook. If there is no
      // display name, leave it to the server.
      if (name != "displayName" || value) {
        body[name] = field.toGraph(value, vCard);
      }
    }
    return { body, sent };
  },

  /**
   * Updates a vCard with a contact from the server. Properties which were
   * changed locally since the last synchronization keep the local value.
   * Everything in the vCard which Graph has no property for is kept too.
   *
   * @param {VCardProperties} vCard - The vCard to update.
   * @param {?object} base - The plain values when the contact was last
   *   synchronized, or null to replace all values.
   * @param {object} contact - The Graph contact.
   * @returns {{base: object, isPending: boolean}} The new plain values to
   *   compare to, and whether there are local changes left to send.
   */
  updateVCard(vCard, base, contact) {
    const newBase = {};
    let isPending = false;
    for (const [name, field] of Object.entries(FIELDS)) {
      const local = field.read(vCard);
      if (base && !isSame(local, base[name])) {
        newBase[name] = base[name];
        isPending = true;
        continue;
      }
      if (name in contact) {
        const value = field.fromGraph(contact[name]);
        if (!isSame(local, value)) {
          field.write(vCard, value);
        }
      }
      // Not the value from the server. If it can't be represented exactly in
      // a vCard, the difference must not be taken for a local change.
      newBase[name] = field.read(vCard);
    }
    return { base: newBase, isPending };
  },
};
