import type { LensOptions, SiteInfo } from "@samply/lens";

export type DirectoryContact = {
  address?: string | null;
  zip?: string | null;
  city?: string | null;
  country?: { name?: string | null } | null;
  email?: string | null;
};

const regions = new Intl.DisplayNames(["en"], { type: "region" });

const addressWords = (value: string) =>
  value
    .normalize()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

// Only link simple, single mailboxes without URI parameters or escapes.
const mailbox =
  /^[a-z0-9_+'-]+(?:\.[a-z0-9_+'-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export const formatContact = (contact?: DirectoryContact) => {
  if (!contact) return undefined;

  const address = contact.address?.trim();
  const words = ` ${addressWords(address ?? "")} `;
  const includesPart = (part?: string) =>
    Boolean(part && words.includes(` ${addressWords(part)} `));

  // Match whole postcodes with optional spaces, e.g. 50005 and 500 05.
  const zip = contact.zip?.trim();
  const digits = zip?.replace(/\s/g, "");
  const hasZip =
    digits && /^\d+$/.test(digits)
      ? new RegExp(` ${digits.split("").join(" ?")} `).test(words)
      : includesPart(zip);
  const city = contact.city?.trim();
  const locality = [!hasZip && zip, !includesPart(city) && city]
    .filter(Boolean)
    .join(" ");
  const country = contact.country?.name?.trim();
  const iso = toIsoCode(country);
  const countryName = iso ? regions.of(iso) : country;
  const hasCountry =
    includesPart(countryName) ||
    (iso === "CZ" && includesPart("Czech Republic"));
  const email = contact.email?.trim();
  const postalAddress = [address, locality, !hasCountry && countryName]
    .filter(Boolean)
    .join("\n");
  if (!postalAddress && !email) return undefined;

  return {
    address: postalAddress,
    email,
    mailto: email && mailbox.test(email) ? `mailto:${email}` : undefined,
    clipboardText: [postalAddress, email].filter(Boolean).join("\n"),
  };
};

export type FormattedContact = NonNullable<ReturnType<typeof formatContact>>;

type DirectoryBiobankName = {
  contact?: DirectoryContact | null;
  collectionId: string;
  biobankName: string;
  countryIso?: string;
};

type DirectoryBiobankNamesResponse = {
  names?: DirectoryBiobankName[];
};

const isSiteInfo = (siteInfo: string | SiteInfo): siteInfo is SiteInfo =>
  typeof siteInfo === "object" && siteInfo !== null;

/**
 * Normalizes a potential ISO 3166-1 alpha-2 country code (e.g. "de" -> "DE"),
 * returning `undefined` unless the value is exactly two letters.
 */
const toIsoCode = (value: string | undefined): string | undefined => {
  const code = value?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : undefined;
};

export const cloneLensOptions = (options: LensOptions): LensOptions => ({
  ...options,
  siteMappings: options.siteMappings
    ? Object.fromEntries(
        Object.entries(options.siteMappings).map(([site, siteInfo]) => [
          site,
          isSiteInfo(siteInfo) ? { ...siteInfo } : siteInfo,
        ]),
      )
    : undefined,
});

export const getConfiguredCollectionIds = (options: LensOptions): string[] => {
  const collectionIds = Object.values(options.siteMappings ?? {})
    .map((siteInfo) =>
      isSiteInfo(siteInfo) ? siteInfo.collectionId : undefined,
    )
    .filter((collectionId): collectionId is string => Boolean(collectionId));

  return [...new Set(collectionIds)];
};

export const mergeDirectoryBiobankNames = (
  options: LensOptions,
  directoryNames: DirectoryBiobankName[],
): LensOptions => {
  const biobankNameByCollectionId = new Map(
    directoryNames.map(({ collectionId, biobankName }) => [
      collectionId,
      biobankName,
    ]),
  );
  const siteMappings = Object.fromEntries(
    Object.entries(options.siteMappings ?? {}).map(([site, siteInfo]) => {
      const siteInfoObject = isSiteInfo(siteInfo)
        ? siteInfo
        : { displayName: siteInfo };
      const directoryName = siteInfoObject.collectionId
        ? biobankNameByCollectionId.get(siteInfoObject.collectionId)
        : undefined;

      return [
        site,
        {
          ...siteInfoObject,
          displayName: directoryName ?? siteInfoObject.displayName,
        },
      ];
    }),
  );

  return {
    ...options,
    siteMappings,
  };
};

export const getCountryIsoByCollectionId = (
  options: LensOptions,
  directoryNames: DirectoryBiobankName[],
): Map<string, string> => {
  const countryIsoByCollectionId = new Map(
    directoryNames
      .filter((name): name is DirectoryBiobankName & { countryIso: string } =>
        Boolean(name.countryIso),
      )
      .map(({ collectionId, countryIso }) => [collectionId, countryIso]),
  );

  const sitesWithoutDirectoryCountry: string[] = [];
  const countryIsoByConfiguredCollectionId = new Map<string, string>();

  for (const [site, siteInfo] of Object.entries(options.siteMappings ?? {})) {
    const collectionId = isSiteInfo(siteInfo)
      ? siteInfo.collectionId
      : undefined;
    if (!collectionId) continue;

    const directoryCountry = toIsoCode(
      countryIsoByCollectionId.get(collectionId),
    );
    if (directoryCountry) {
      countryIsoByConfiguredCollectionId.set(collectionId, directoryCountry);
      continue;
    }

    const derivedCountry = toIsoCode(
      /^bbmri-eric:ID:([A-Z]{2})_/.exec(collectionId)?.[1],
    );
    if (derivedCountry) {
      sitesWithoutDirectoryCountry.push(site);
      countryIsoByConfiguredCollectionId.set(collectionId, derivedCountry);
    }
  }

  if (sitesWithoutDirectoryCountry.length) {
    console.warn(
      `Country codes for site(s) ${sitesWithoutDirectoryCountry.join(
        ", ",
      )} were derived from their collection IDs because the BBMRI Directory provided no valid ISO country code.`,
    );
  }

  return countryIsoByConfiguredCollectionId;
};

export type DirectoryBiobankNames = {
  options: LensOptions;
  contactsByCollectionId: Map<string, FormattedContact>;
  countryIsoByCollectionId: Map<string, string>;
};

export const loadOptionsWithDirectoryBiobankNames = async (
  options: LensOptions,
  apiUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<DirectoryBiobankNames> => {
  const collectionIds = getConfiguredCollectionIds(options);
  if (!collectionIds.length) {
    return {
      options,
      contactsByCollectionId: new Map(),
      countryIsoByCollectionId: getCountryIsoByCollectionId(options, []),
    };
  }

  try {
    const response = await fetcher(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ collectionIds }),
    });

    if (!response.ok) {
      throw new Error(`Directory lookup failed with status ${response.status}`);
    }

    const payload = (await response.json()) as DirectoryBiobankNamesResponse;
    const directoryNames = payload.names ?? [];
    const contactsByCollectionId = new Map<string, FormattedContact>();
    for (const { collectionId, contact } of directoryNames) {
      const formatted = formatContact(contact ?? undefined);
      if (formatted) contactsByCollectionId.set(collectionId, formatted);
    }
    return {
      contactsByCollectionId,
      options: mergeDirectoryBiobankNames(options, directoryNames),
      countryIsoByCollectionId: getCountryIsoByCollectionId(
        options,
        directoryNames,
      ),
    };
  } catch (error) {
    console.warn(
      "Failed to load biobank names from the BBMRI Directory; using configured display names and collection-ID-derived country codes.",
      error,
    );
    return {
      options,
      contactsByCollectionId: new Map(),
      countryIsoByCollectionId: getCountryIsoByCollectionId(options, []),
    };
  }
};
