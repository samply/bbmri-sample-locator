import type { DirectoryContact } from "$lib/directoryBiobankNames";
import { json, type RequestHandler } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";

const DIRECTORY_GRAPHQL_ENDPOINT =
  env.DIRECTORY_GRAPHQL_ENDPOINT?.trim() ||
  "https://directory.bbmri-eric.eu/ERIC/graphql";
const MAX_COLLECTION_IDS = 200;
const MAX_ID_LENGTH = 256;
const DIRECTORY_TIMEOUT_MS = 10_000;

type DirectoryCollection = {
  id?: string;
  biobank?: {
    contact?: DirectoryContact | null;
    name?: string;
    country?: {
      name?: string;
    };
  };
};

type DirectoryGraphqlResponse = {
  data?: {
    Collections?: DirectoryCollection[];
  };
  errors?: { message?: string }[];
};

const query = `
  query DirectoryBiobankNames($ids: [String]) {
    Collections(filter: { id: { equals: $ids } }, limit: ${MAX_COLLECTION_IDS}) {
      id
      biobank {
        name
        contact {
          address
          zip
          city
          country { name }
          email
        }
        country {
          name
        }
      }
    }
  }
`;

export const POST: RequestHandler = async ({ request }) => {
  const requestBody = (await request.json().catch(() => ({}))) as {
    collectionIds?: unknown;
  };
  const ids = new Set<string>();
  if (Array.isArray(requestBody?.collectionIds)) {
    for (const id of requestBody.collectionIds) {
      if (typeof id !== "string" || id.length > MAX_ID_LENGTH || !id.trim()) {
        continue;
      }
      if (ids.has(id)) {
        continue;
      }
      if (ids.size === MAX_COLLECTION_IDS) {
        console.warn(
          `Directory lookup limited to the first ${MAX_COLLECTION_IDS} distinct collection IDs.`,
        );
        break;
      }
      ids.add(id);
    }
  }
  const collectionIds = [...ids];

  if (!collectionIds.length) {
    return json({ names: [] });
  }

  const signal = AbortSignal.timeout(DIRECTORY_TIMEOUT_MS);
  let payload: DirectoryGraphqlResponse;
  try {
    const response = await fetch(DIRECTORY_GRAPHQL_ENDPOINT, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { ids: collectionIds } }),
    });
    if (!response.ok) {
      throw new Error(`Directory returned HTTP ${response.status}`);
    }
    payload = await response.json();
    if (payload.errors?.length) {
      throw new Error(payload.errors.map((error) => error.message).join(". "));
    }
    if (!Array.isArray(payload.data?.Collections)) {
      throw new Error("Missing Directory collections");
    }
  } catch (error) {
    console.error("BBMRI Directory lookup failed.", error);
    return json(
      {
        message:
          "Failed to fetch biobank information from the BBMRI Directory.",
      },
      { status: signal.aborted ? 504 : 502 },
    );
  }

  return json({
    names:
      payload.data?.Collections?.flatMap((collection) =>
        collection.id && collection.biobank?.name
          ? [
              {
                collectionId: collection.id,
                biobankName: collection.biobank.name,
                contact: collection.biobank.contact,
                countryIso: collection.biobank.country?.name,
              },
            ]
          : [],
      ) ?? [],
  });
};
