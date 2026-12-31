import { describe, expect, it } from "vitest";
import type { LensOptions } from "@samply/lens";
import {
  formatContact,
  loadOptionsWithDirectoryBiobankNames,
  getConfiguredCollectionIds,
  getCountryIsoByCollectionId,
  mergeDirectoryBiobankNames,
} from "./directoryBiobankNames";

describe("directory biobank names", () => {
  const options: LensOptions = {
    siteMappings: {
      aachen: {
        displayName: "Aachen",
        collectionId: "bbmri-eric:ID:DE_RWTHCBMB:collection:RWTHCBMB_BC",
      },
      test: "Configured fallback",
    },
  };

  const aachenCollectionId = "bbmri-eric:ID:DE_RWTHCBMB:collection:RWTHCBMB_BC";

  it("loads the contact with the name and flag in one request", async () => {
    const contact = {
      address: "Example Street 12",
      zip: "01234",
      city: "Dresden",
      country: { name: "DE" },
      email: "contact@example.org",
    };
    const result = await loadOptionsWithDirectoryBiobankNames(
      options,
      "/api/directory-biobank-names",
      async () =>
        Response.json({
          names: [
            {
              collectionId: aachenCollectionId,
              biobankName: "Example",
              countryIso: "DE",
              contact,
            },
          ],
        }),
    );
    expect(result.countryIsoByCollectionId.get(aachenCollectionId)).toBe("DE");
    expect(
      result.contactsByCollectionId.get(aachenCollectionId)?.clipboardText,
    ).toBe("Example Street 12\n01234 Dresden\nGermany\ncontact@example.org");
  });

  it("links single mailboxes and keeps questionable values as text", () => {
    expect(formatContact({ email: "info+bank@example.org" })?.mailto).toBe(
      "mailto:info+bank@example.org",
    );
    for (const email of [
      "a@example.org?bcc=b@example.org",
      "a@example.org,b@example.org",
      "a\nb@example.org",
      "a%0Ab@example.org",
      "invalid",
    ]) {
      expect(formatContact({ email })).toMatchObject({
        email,
        clipboardText: email,
        mailto: undefined,
      });
    }
  });

  const malformed = { collectionId: aachenCollectionId, contact: { city: 42 } };
  it.each([
    ["timeout", new Response(null, { status: 504 })],
    ["malformed contact", Response.json({ names: [malformed] })],
  ] as const)("falls back on %s", async (_, response) => {
    const result = await loadOptionsWithDirectoryBiobankNames(
      options,
      "/api",
      async () => response,
    );
    expect(result.options).toBe(options);
    expect(result.countryIsoByCollectionId.get(aachenCollectionId)).toBe("DE");
    expect(result.contactsByCollectionId.size).toBe(0);
  });

  it("preserves a full Directory address without repeating its parts", () => {
    const address = "Sokolská 581\n50005 Hradec Králové\nCzech Republic";
    expect(
      formatContact({
        address,
        zip: "500 05",
        city: "Hradec Králové",
        country: { name: "CZ" },
      })?.address,
    ).toBe(`${address}`);
  });

  it("adds only missing parts and matches whole words and postcodes", () => {
    expect(
      formatContact({
        address: "Street 1, 500 05, CZECHIA",
        zip: "50005",
        city: "Hradec Králové",
        country: { name: "CZ" },
      })?.address,
    ).toBe("Street 1, 500 05, CZECHIA\nHradec Králové");
    expect(
      formatContact({
        address: "Parisian Road 12345",
        zip: "1234",
        city: "Paris",
      })?.address,
    ).toBe("Parisian Road 12345\n1234 Paris");
  });

  it("omits missing fields and keeps email-only contacts", () => {
    expect(
      formatContact({ address: null, city: " Paris ", zip: " " })
        ?.clipboardText,
    ).toBe("Paris");
    expect(formatContact({ email: "a@example.org" })?.clipboardText).toBe(
      "a@example.org",
    );
    expect(formatContact({ email: null })).toBeUndefined();
    expect(formatContact()).toBeUndefined();
  });

  it("gets configured collection ids from structured site mappings", () => {
    expect(getConfiguredCollectionIds(options)).toEqual([
      "bbmri-eric:ID:DE_RWTHCBMB:collection:RWTHCBMB_BC",
    ]);
  });

  it("replaces configured display names with Directory biobank names", () => {
    expect(
      mergeDirectoryBiobankNames(options, [
        {
          collectionId: "bbmri-eric:ID:DE_RWTHCBMB:collection:RWTHCBMB_BC",
          biobankName:
            "Zentralisierte Biomaterialbank der RWTH Aachen University",
        },
      ]).siteMappings,
    ).toEqual({
      aachen: {
        displayName:
          "Zentralisierte Biomaterialbank der RWTH Aachen University",
        collectionId: "bbmri-eric:ID:DE_RWTHCBMB:collection:RWTHCBMB_BC",
      },
      test: {
        displayName: "Configured fallback",
      },
    });
  });

  it("returns country ISO codes keyed by collection id from the Directory", () => {
    expect(
      getCountryIsoByCollectionId(options, [
        {
          collectionId: aachenCollectionId,
          biobankName:
            "Zentralisierte Biomaterialbank der RWTH Aachen University",
          countryIso: "DE",
        },
        {
          collectionId: "unmapped-collection",
          biobankName: "Some biobank",
          countryIso: "FR",
        },
      ]),
    ).toEqual(new Map([[aachenCollectionId, "DE"]]));
  });

  it("falls back to the country derived from the collection ID when the Directory provides none", () => {
    expect(getCountryIsoByCollectionId(options, [])).toEqual(
      new Map([[aachenCollectionId, "DE"]]),
    );
  });

  it("prefers the Directory country over the collection-ID-derived country", () => {
    expect(
      getCountryIsoByCollectionId(options, [
        {
          collectionId: aachenCollectionId,
          biobankName: "Some biobank",
          countryIso: "FR",
        },
      ]),
    ).toEqual(new Map([[aachenCollectionId, "FR"]]));
  });

  it("falls back to the derived country when the Directory returns a non-ISO country name", () => {
    expect(
      getCountryIsoByCollectionId(options, [
        {
          collectionId: aachenCollectionId,
          biobankName: "Some biobank",
          countryIso: "Germany",
        },
      ]),
    ).toEqual(new Map([[aachenCollectionId, "DE"]]));
  });

  it("normalizes lowercase Directory country codes", () => {
    expect(
      getCountryIsoByCollectionId(options, [
        {
          collectionId: aachenCollectionId,
          biobankName: "Some biobank",
          countryIso: "de",
        },
      ]),
    ).toEqual(new Map([[aachenCollectionId, "DE"]]));
  });

  it("skips sites with a missing or malformed collection ID and accepts any 2-letter country", () => {
    const optionsWithInvalidIds: LensOptions = {
      siteMappings: {
        noCollectionId: { displayName: "No id" },
        nonEuropean: {
          displayName: "Non European",
          collectionId: "bbmri-eric:ID:US_Harvard:collection:XYZ",
        },
        malformed: {
          displayName: "Malformed",
          collectionId: "not-a-collection-id",
        },
      },
    };

    expect(getCountryIsoByCollectionId(optionsWithInvalidIds, [])).toEqual(
      new Map([["bbmri-eric:ID:US_Harvard:collection:XYZ", "US"]]),
    );
  });
});
