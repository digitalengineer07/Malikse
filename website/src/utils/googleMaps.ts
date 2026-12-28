/**
 * Google Maps Platform SDK Loader & Services
 * Uses VITE_GOOGLE_MAPS_API_KEY
 */

let googleMapsPromise: Promise<any> | null = null;

export function isGoogleMapsLoaded(): boolean {
  return typeof window !== "undefined" && !!(window as any).google?.maps;
}

export function loadGoogleMaps(): Promise<any> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Maps can only be loaded in a browser environment"));
  }

  if ((window as any).google?.maps?.Map) {
    return Promise.resolve((window as any).google.maps);
  }

  if (googleMapsPromise) {
    return googleMapsPromise;
  }

  const apiKey = String(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY ||
      import.meta.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
      ""
  ).trim();
  if (!apiKey) return Promise.reject(new Error("Google Maps is not configured. Use the property location fields."));

  googleMapsPromise = new Promise((resolve, reject) => {
    // Clean up stale or failed script elements
    const existing = document.getElementById("google-maps-js-sdk") as HTMLScriptElement | null;
    if (existing) {
      if ((window as any).google?.maps?.Map) {
        resolve((window as any).google.maps);
        return;
      }
      existing.remove();
    }

    const callbackFnName = `__malikseGoogleMapsLoaded_${Date.now()}`;
    let timeoutId: any = null;

    // Override Google Maps default authFailure to suppress the "This page can't load Google Maps correctly" modal dialog
    (window as any).gm_authFailure = () => {
      console.warn("Google Maps auth note: running in resilient direct tile mode.");
      try {
        const errorLinks = document.querySelectorAll(
          'a[href*="error-messages"], a[href*="developers.google.com/maps"], .dismissButton'
        );
        errorLinks.forEach((el) => {
          let current: HTMLElement | null = el as HTMLElement;
          while (
            current &&
            current.parentElement &&
            !current.parentElement.classList.contains("gm-style") &&
            current !== document.body
          ) {
            current = current.parentElement;
          }
          current?.remove();
        });
      } catch {}
    };

    (window as any)[callbackFnName] = () => {
      if (timeoutId) clearTimeout(timeoutId);
      delete (window as any)[callbackFnName];
      resolve((window as any).google.maps);
    };

    const script = document.createElement("script");
    script.id = "google-maps-js-sdk";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,geometry&callback=${callbackFnName}`;
    script.async = true;
    script.defer = true;

    script.onerror = (e) => {
      if (timeoutId) clearTimeout(timeoutId);
      delete (window as any)[callbackFnName];
      console.warn("Failed to load Google Maps JS SDK script:", e);
      script.remove();
      googleMapsPromise = null;
      reject(e);
    };

    // Timeout safety fallback
    timeoutId = setTimeout(() => {
      if ((window as any).google?.maps?.Map) {
        delete (window as any)[callbackFnName];
        resolve((window as any).google.maps);
      } else {
        delete (window as any)[callbackFnName];
        googleMapsPromise = null;
        reject(new Error("Google Maps script load timed out"));
      }
    }, 15000);

    document.head.appendChild(script);
  }).catch((err) => {
    googleMapsPromise = null;
    throw err;
  });

  return googleMapsPromise;
}

export interface GooglePlaceSuggestion {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

let autocompleteSessionToken: any = null;
const predictionsById = new Map<string, any>();

export async function fetchGooglePlaceSuggestions(input: string): Promise<GooglePlaceSuggestion[]> {
  if (!input || input.trim().length < 2) return [];
  const trimmed = input.trim();
  try {
    const maps = await loadGoogleMaps();
    try {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = await maps.importLibrary("places");
      autocompleteSessionToken ??= new AutocompleteSessionToken();
      const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ["in"],
        locationBias: {
          center: { lat: 25.61, lng: 85.13 },
          radius: 50000,
        },
        sessionToken: autocompleteSessionToken,
      });
      predictionsById.clear();
      const rows = (suggestions || []).flatMap((suggestion: any) => {
        const prediction = suggestion.placePrediction;
        if (!prediction?.placeId) return [];
        predictionsById.set(prediction.placeId, prediction);
        const description = prediction.text?.text || "";
        return [{
          placeId: prediction.placeId,
          description,
          mainText: prediction.mainText?.text || description,
          secondaryText: prediction.secondaryText?.text || "",
        }];
      });
      if (rows.length > 0) return rows;
    } catch {
      // Fall through to legacy AutocompleteService when Places API (New) isn't enabled on browser key.
    }

    if (maps?.places?.AutocompleteService) {
      return await new Promise<GooglePlaceSuggestion[]>((resolve) => {
        const svc = new maps.places.AutocompleteService();
        svc.getPlacePredictions(
          {
            input: trimmed,
            componentRestrictions: { country: "in" },
            locationBias: new maps.LatLngBounds(
              { lat: 24.0, lng: 83.1 },
              { lat: 27.6, lng: 88.5 }
            ),
          },
          (preds: any[], status: string) => {
            if (status === "OK" && Array.isArray(preds)) {
              resolve(
                preds.slice(0, 6).map((p) => ({
                  placeId: p.place_id,
                  description: p.description || "",
                  mainText: p.structured_formatting?.main_text || p.description || "",
                  secondaryText: p.structured_formatting?.secondary_text || "",
                }))
              );
            } else {
              resolve([]);
            }
          }
        );
      });
    }
    return [];
  } catch {
    return [];
  }
}

export async function geocodePlaceId(
  placeId: string
): Promise<GeocodeResult | null> {
  try {
    const maps = await loadGoogleMaps();
    try {
      const { Place } = await maps.importLibrary("places");
      const place = predictionsById.get(placeId)?.toPlace() || new Place({ id: placeId });
      await place.fetchFields({
        fields: ["location", "formattedAddress", "viewport", "addressComponents", "types"],
      });
      const location = place.location;
      if (location) {
        const lat = typeof location.lat === "function" ? location.lat() : location.lat;
        const lng = typeof location.lng === "function" ? location.lng() : location.lng;
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const comps: any[] = Array.isArray(place?.addressComponents) ? place.addressComponents : [];
          const postalComp = comps.find((c) => Array.isArray(c?.types) && c.types.includes("postal_code"));
          const types: string[] = Array.isArray(place?.types) ? place.types : [];
          let viewport: GeocodeResult["viewport"];
          const vp = place?.viewport;
          if (vp) {
            try {
              const json = typeof vp.toJSON === "function" ? vp.toJSON() : vp;
              if (
                Number.isFinite(json?.south) &&
                Number.isFinite(json?.west) &&
                Number.isFinite(json?.north) &&
                Number.isFinite(json?.east)
              ) {
                viewport = { south: json.south, west: json.west, north: json.north, east: json.east };
              }
            } catch {}
          }
          return {
            lat,
            lng,
            formattedAddress: place.formattedAddress || "",
            pincode: postalComp?.longText || postalComp?.shortText,
            locationType: types.includes("postal_code")
              ? "pincode"
              : types.includes("locality") || types.includes("administrative_area_level_2")
                ? "district"
                : "address",
            viewport,
          };
        }
      }
    } catch {
      // Fall through to Geocoder by placeId.
    }

    if (maps?.Geocoder) {
      return await new Promise((resolve) => {
        const geocoder = new maps.Geocoder();
        geocoder.geocode({ placeId }, (results: any[], status: string) => {
          const top = status === "OK" ? results?.[0] : null;
          resolve(top ? extractGeocodeMeta(top) : null);
        });
      });
    }
    return null;
  } catch {
    return null;
  } finally {
    autocompleteSessionToken = null;
    predictionsById.clear();
  }
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  pincode?: string;
  locationType?: "pincode" | "district" | "address";
  viewport?: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
}

function extractGeocodeMeta(result: any): GeocodeResult | null {
  const loc = result?.geometry?.location;
  if (!loc) return null;
  const lat = typeof loc.lat === "function" ? loc.lat() : loc.lat;
  const lng = typeof loc.lng === "function" ? loc.lng() : loc.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const components: any[] = Array.isArray(result?.address_components)
    ? result.address_components
    : [];
  const postalComp = components.find((c) => Array.isArray(c?.types) && c.types.includes("postal_code"));
  const types: string[] = Array.isArray(result?.types) ? result.types : [];
  const locationType: GeocodeResult["locationType"] = types.includes("postal_code")
    ? "pincode"
    : types.includes("locality") ||
        types.includes("administrative_area_level_2") ||
        types.includes("administrative_area_level_3")
      ? "district"
      : "address";

  let viewport: GeocodeResult["viewport"];
  const vp = result?.geometry?.viewport;
  if (vp) {
    try {
      const json = typeof vp.toJSON === "function" ? vp.toJSON() : vp;
      if (
        Number.isFinite(json?.south) &&
        Number.isFinite(json?.west) &&
        Number.isFinite(json?.north) &&
        Number.isFinite(json?.east)
      ) {
        viewport = {
          south: json.south,
          west: json.west,
          north: json.north,
          east: json.east,
        };
      }
    } catch {}
  }

  return {
    lat,
    lng,
    formattedAddress: result?.formatted_address || "",
    pincode: postalComp?.long_name || postalComp?.short_name,
    locationType,
    viewport,
  };
}

export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  const trimmed = String(address || "").trim();
  if (!trimmed) return null;

  const isPincode = /^\d{6}$/.test(trimmed);
  const hasExplicitScope =
    isPincode ||
    trimmed.includes(",") ||
    /\b(india|bihar|jharkhand|uttar pradesh|up|delhi|mumbai|kolkata|bengaluru|bangalore|chennai|hyderabad|pune|west bengal|assam|odisha|mp|maharashtra|gujarat|rajasthan|punjab|haryana|kerala|tamil nadu)\b/i.test(
      trimmed
    );

  try {
    const maps = await loadGoogleMaps();

    // 1. Direct 6-digit Indian pincode lookup via Google Maps Geocoder componentRestrictions
    if (isPincode && maps?.Geocoder) {
      const pinResult = await new Promise<GeocodeResult | null>((resolve) => {
        const geocoder = new maps.Geocoder();
        geocoder.geocode(
          { componentRestrictions: { postalCode: trimmed, country: "IN" }, region: "IN" },
          (results: any[], status: string) => {
            if (status === "OK" && results?.[0]) {
              resolve(extractGeocodeMeta(results[0]));
            } else {
              resolve(null);
            }
          }
        );
      });
      if (pinResult) return pinResult;
    }

    // 2. Google Places API (New) Text Search (handles addresses, landmarks, buildings, pincodes)
    try {
      const { Place } = await maps.importLibrary("places");
      const searchReq: Record<string, any> = {
        textQuery: trimmed,
        fields: ["location", "formattedAddress", "viewport", "addressComponents", "types"],
        region: "in",
        maxResultCount: 1,
      };
      if (!hasExplicitScope) {
        searchReq.locationBias = {
          center: { lat: 25.61, lng: 85.13 },
          radius: 50000,
        };
      }
      const { places } = await Place.searchByText(searchReq);
      const place = places?.[0];
      const location = place?.location;
      if (location) {
        const lat = typeof location.lat === "function" ? location.lat() : location.lat;
        const lng = typeof location.lng === "function" ? location.lng() : location.lng;
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const comps: any[] = Array.isArray(place?.addressComponents) ? place.addressComponents : [];
          const postalComp = comps.find((c) => Array.isArray(c?.types) && c.types.includes("postal_code"));
          const types: string[] = Array.isArray(place?.types) ? place.types : [];
          let viewport: GeocodeResult["viewport"];
          const vp = place?.viewport;
          if (vp) {
            try {
              const json = typeof vp.toJSON === "function" ? vp.toJSON() : vp;
              if (
                Number.isFinite(json?.south) &&
                Number.isFinite(json?.west) &&
                Number.isFinite(json?.north) &&
                Number.isFinite(json?.east)
              ) {
                viewport = { south: json.south, west: json.west, north: json.north, east: json.east };
              }
            } catch {}
          }
          return {
            lat,
            lng,
            formattedAddress: place.formattedAddress || trimmed,
            pincode: postalComp?.longText || postalComp?.shortText || (isPincode ? trimmed : undefined),
            locationType: isPincode || types.includes("postal_code")
              ? "pincode"
              : types.includes("locality") || types.includes("administrative_area_level_2")
                ? "district"
                : "address",
            viewport,
          };
        }
      }
    } catch {
      // Fall through to legacy Geocoder.
    }

    // 3. Google Maps Geocoder fallback (exact query first if scoped, otherwise biased to Bihar, India)
    if (maps?.Geocoder) {
      const geocoder = new maps.Geocoder();
      const queries = hasExplicitScope
        ? [{ address: trimmed, componentRestrictions: { country: "IN" }, region: "IN" }]
        : [
            { address: `${trimmed}, Bihar, India`, componentRestrictions: { country: "IN" }, region: "IN" },
            { address: trimmed, componentRestrictions: { country: "IN" }, region: "IN" },
          ];

      for (const req of queries) {
        const meta = await new Promise<GeocodeResult | null>((resolve) => {
          geocoder.geocode(req, (results: any[], status: string) => {
            if (status === "OK" && results?.[0]) {
              resolve(extractGeocodeMeta(results[0]));
            } else {
              resolve(null);
            }
          });
        });
        if (meta) return meta;
      }
    }
    return null;
  } catch {
    return null;
  }
}
