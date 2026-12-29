import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { MaterialIcons } from "@/web/icons";
import { PATNA_KATTHA_SQFT } from "../src/utils/biharArea";
import { hasParcelBoundary } from "../src/utils/parcelMap";
import { getFallbackPropertyPhotoUrl } from "../src/utils/propertyImages";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import PropertyImage from "./PropertyImage";
import PropertyLightbox from "./PropertyLightbox";
import SellerCommissionNotice from "./SellerCommissionNotice";
import VerifiedPropertyMap from "./VerifiedPropertyMap";
import "./PropertyDetailView.css";

type UnitKey = "sqft" | "sqm" | "kattha" | "decimal" | "acre";

const UNIT_DEFS: Record<UnitKey, { label: string; factor: number; decimals: number }> = {
  sqft: { label: "sq.ft", factor: 1, decimals: 0 },
  sqm: { label: "sq.m", factor: 1 / 0.09290304, decimals: 1 },
  kattha: { label: "Kattha", factor: PATNA_KATTHA_SQFT, decimals: 2 },
  decimal: { label: "Decimal", factor: 435.6, decimals: 2 },
  acre: { label: "Acre", factor: 43560, decimals: 4 },
};

const TYPE_LABELS: Record<string, string> = {
  land: "Land / Plot",
  flat: "Apartment / Flat",
  house: "Independent House",
  shop: "Commercial Shop",
  office: "Office Space",
};

const TYPE_SHORT_TAGS: Record<string, string> = {
  land: "LAND",
  flat: "FLAT",
  house: "HOUSE",
  shop: "SHOP",
  office: "OFFICE",
};

function fmtNum(value: number, decimals: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtCurrencyShort(n: number): string {
  const value = Number(n || 0);
  if (value >= 10_000_000) return `₹${(value / 10_000_000).toFixed(2)} Cr`;
  if (value >= 100_000) return `₹${(value / 100_000).toFixed(1)} Lakh`;
  return `₹${value.toLocaleString("en-IN")}`;
}

function formatDate(raw?: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function titleCase(value?: string): string {
  if (!value) return "";
  return value.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getUnitKeys(type: string): UnitKey[] {
  if (type === "land") return ["sqft", "kattha", "decimal", "acre"];
  if (type === "flat") return ["sqft", "sqm"];
  return ["sqft", "sqm", "kattha"];
}

function hasValidCoords(property: any): boolean {
  if (!property || property.locationUnlocked === false) return false;
  const lat = Number(property.location?.lat);
  const lng = Number(property.location?.lng);
  return (
    property.location?.lat !== undefined &&
    property.location?.lng !== undefined &&
    property.location?.lat !== null &&
    property.location?.lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export interface PropertyDetailViewProps {
  property: any;
  displayTitle: string;
  photos: string[];
  hasUploadedPhotos: boolean;
  selectedPhotoIndex: number;
  onSelectPhoto: (index: number) => void;
  saved: boolean;
  copied: boolean;
  actionBusy: boolean;
  actionError?: string;
  needsTerms: boolean;
  termsConfirmed: boolean;
  onToggleTerms: (checked: boolean) => void;
  onOpenTerms: () => void;
  isKycApproved: boolean;
  onBack: () => void;
  onShare: () => void;
  onToggleSave: () => boolean | void;
  onReport: () => void;
  onChat: () => void;
  onBookVisit: () => void;
  onSubmitOffer: (offerAmountRupees: number, note: string) => Promise<void>;
  showShareModal: boolean;
  onCloseShareModal: () => void;
  modalCopied: boolean;
  onShareWhatsApp: () => void;
  onShareTelegram: () => void;
  onShareEmail: () => void;
  onCopyLink: () => void;
}

export default function PropertyDetailView({
  property: p,
  displayTitle,
  photos,
  hasUploadedPhotos,
  selectedPhotoIndex,
  onSelectPhoto,
  saved,
  copied,
  actionBusy,
  actionError,
  needsTerms,
  termsConfirmed,
  onToggleTerms,
  onOpenTerms,
  isKycApproved,
  onBack,
  onShare,
  onToggleSave,
  onReport,
  onChat,
  onBookVisit,
  onSubmitOffer,
  showShareModal,
  onCloseShareModal,
  modalCopied,
  onShareWhatsApp,
  onShareTelegram,
  onShareEmail,
  onCopyLink,
}: PropertyDetailViewProps) {
  const rawType = String(p?.type || "land").toLowerCase();
  const isLand = rawType === "land";
  const isResidentialUnit = rawType === "house" || rawType === "flat";
  const unitKeys = useMemo(() => getUnitKeys(rawType), [rawType]);

  const [galleryMode, setGalleryMode] = useState<"photo" | "map">("photo");
  const [unitKey, setUnitKey] = useState<UnitKey>("sqft");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerInput, setOfferInput] = useState("");
  const [offerNote, setOfferNote] = useState("I am interested in this property.");
  const [offerLocalError, setOfferLocalError] = useState("");
  const [termsShake, setTermsShake] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveToastRef = useRef(false);
  const prevCopiedRef = useRef(copied);

  // Reset per-property UI states cleanly when navigating between listings.
  useEffect(() => {
    setGalleryMode("photo");
    setUnitKey("sqft");
    setLightboxOpen(false);
    setOfferOpen(false);
    setOfferLocalError("");
    pendingSaveToastRef.current = false;
  }, [p?._id]);

  // Ensure unitKey stays valid if type changes.
  useEffect(() => {
    if (!unitKeys.includes(unitKey)) setUnitKey(unitKeys[0]);
  }, [unitKeys, unitKey]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(""), 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!pendingSaveToastRef.current) return;
    pendingSaveToastRef.current = false;
    showToast(saved ? "Saved to your list" : "Removed from saved");
  }, [saved]);

  const handleSaveClick = () => {
    if (onToggleSave() !== false) {
      pendingSaveToastRef.current = true;
    }
  };

  useEffect(() => {
    if (prevCopiedRef.current !== copied && copied) {
      showToast("Link copied");
    }
    prevCopiedRef.current = copied;
  }, [copied]);

  // Keyboard Escape handling for offer & share modals (PropertyLightbox manages its own shortcuts).
  useEffect(() => {
    if (!offerOpen && !showShareModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOfferOpen(false);
        onCloseShareModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [offerOpen, showShareModal, onCloseShareModal]);

  const coordsAvailable = hasValidCoords(p);
  const parcelAvailable = coordsAvailable && hasParcelBoundary(p?.parcelPoints);
  const price = Number(p?.price || 0);
  const totalArea = Number(p?.totalArea || 0);
  const sellableArea = Number(p?.sellableArea || 0);
  const primaryArea = isLand ? totalArea || sellableArea : sellableArea || totalArea;
  const activeUnit = UNIT_DEFS[unitKey];
  const convertedArea = primaryArea > 0 ? primaryArea / activeUnit.factor : 0;
  const ratePerSqFt = primaryArea > 0 && price > 0 ? price / primaryArea : 0;
  const ratePerActiveUnit = ratePerSqFt > 0 ? Math.round(ratePerSqFt * activeUnit.factor) : 0;

  // Header location string
  const district = p?.location?.district || "Bihar";
  const state = p?.location?.state || "Bihar";
  const block = p?.location?.block || "";
  const mauza = p?.location?.mauza || "";
  const pincode = p?.location?.pincode || "";
  const locationEyebrow = [
    [district, state].filter(Boolean).join(", "),
    block ? `${block}${pincode ? ` (${pincode})` : ""}` : pincode ? `PIN ${pincode}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const footerLocation = [
    locationEyebrow,
    mauza ? `Mauza: ${mauza}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  // Status & listing source logic
  const listingSource = p?.listingSource === "malikse" ? "malikse" : p?.listingSource === "agent" ? "agent" : "owner";
  const isMalikSeListing = listingSource === "malikse";
  const isAgentListing = listingSource === "agent";
  const isDirectListing = isMalikSeListing || isAgentListing;
  const isVerified = p?.status === "verified" || Boolean(p?.badges?.fullyVerified);
  const isSold = p?.status === "sold";
  const bhkText =
    isResidentialUnit && Number.isInteger(p?.bedrooms) && p.bedrooms > 0
      ? `${p.bedrooms} BHK${Number.isInteger(p?.bathrooms) && p.bathrooms > 0 ? ` · ${p.bathrooms} Bath` : ""}`
      : "";

  // Area equivalent subtitle
  const areaSubtext = useMemo(() => {
    if (primaryArea <= 0) return "Area not specified";
    if (isLand) {
      if (unitKey === "sqft") {
        return `~${fmtNum(primaryArea / PATNA_KATTHA_SQFT, 2)} Kattha (${fmtNum(primaryArea / 435.6, 2)} Dec.)`;
      }
      if (unitKey === "kattha") {
        return `~${fmtNum(primaryArea, 0)} sq.ft (${fmtNum(primaryArea / 435.6, 2)} Dec.)`;
      }
      return `~${fmtNum(primaryArea, 0)} sq.ft (${fmtNum(primaryArea / PATNA_KATTHA_SQFT, 2)} Kattha)`;
    }
    if (totalArea > 0 && sellableArea > 0 && totalArea !== sellableArea) {
      return unitKey === "sqft"
        ? `Total: ${fmtNum(totalArea, 0)} sq.ft`
        : `${fmtNum(primaryArea, 0)} sq.ft`;
    }
    if (unitKey === "sqft") {
      return `~${fmtNum(primaryArea / UNIT_DEFS.sqm.factor, 1)} sq.m`;
    }
    return `~${fmtNum(primaryArea, 0)} sq.ft`;
  }, [primaryArea, isLand, unitKey, totalArea, sellableArea]);

  // Possession label & subtitle (truthful to real data)
  const possessionValue = String(p?.disclosures?.possessionStatus || "").trim() || "Ask Advisor";
  const possessionSub = /immediate|ready/i.test(possessionValue)
    ? "Ready for Registry"
    : p?.disclosures?.possessionStatus
      ? "Owner Disclosure"
      : "Confirm with Staff";

  // Third stat column adapts by property type
  const thirdMetric = useMemo(() => {
    if (isResidentialUnit && bhkText) {
      return {
        label: "Configuration",
        value: bhkText,
        sub: p?.furnishing ? titleCase(p.furnishing) : possessionValue,
      };
    }
    if (!isLand && Number(p?.roadWidth) > 0) {
      return {
        label: "Front Road",
        value: `${Number(p.roadWidth).toLocaleString("en-IN")} ft`,
        sub: possessionValue,
      };
    }
    if (!isLand && p?.furnishing) {
      return {
        label: "Furnishing",
        value: titleCase(p.furnishing),
        sub: possessionValue,
      };
    }
    return {
      label: "Possession",
      value: possessionValue,
      sub: possessionSub,
    };
  }, [isResidentialUnit, isLand, bhkText, p?.furnishing, p?.roadWidth, possessionValue, possessionSub]);

  // Dynamic Platform Review Checklist
  const reviewItems = useMemo(() => {
    const badges = p?.badges || {};
    const hasLoan = Boolean(p?.disclosures?.hasLoan);
    const hasDispute = Boolean(p?.disclosures?.hasDispute);
    const docsOk = Boolean(badges.documentsChecked || badges.fullyVerified || isVerified);
    const pinOk = coordsAvailable && (Boolean(badges.identityVerified) || isVerified);
    const visitDone = Boolean(badges.siteVisited);

    return [
      {
        tone: docsOk ? "ok" : "pending",
        text: docsOk ? "Owner Documents Screened" : "Document Screening Pending",
      },
      {
        tone: pinOk ? "ok" : "pending",
        text: pinOk ? "Location & GPS Pin Checked" : "Map Coordinates Submitted",
      },
      {
        tone: hasLoan || hasDispute ? "warn" : "ok",
        text: hasDispute
          ? "Dispute Disclosed by Owner"
          : hasLoan
            ? "Existing Loan Disclosed"
            : "Loan & Dispute Disclosures Noted",
      },
      {
        tone: "ok",
        text: visitDone ? "On-Site Visit Completed" : "Dedicated Field Advisor Assigned",
      },
    ];
  }, [p?.badges, p?.disclosures, isVerified, coordsAvailable]);

  // Dynamic Overview & Specifications tailored per property type
  const specItems = useMemo(() => {
    const list: { label: string; value: string; span2?: boolean }[] = [
      { label: "Property Type", value: TYPE_LABELS[rawType] || titleCase(rawType) },
    ];
    if (p?.referenceCode) {
      list.push({ label: "Listing Reference", value: String(p.referenceCode) });
    }
    if (sellableArea > 0) {
      list.push({
        label: isLand ? "Sellable Area" : "Carpet / Sellable Area",
        value: `${fmtNum(sellableArea, 0)} sq ft`,
      });
    }
    if (totalArea > 0 && totalArea !== sellableArea) {
      list.push({
        label: isLand ? "Total Plot Area" : "Total Built-up / Plot Area",
        value: `${fmtNum(totalArea, 0)} sq ft`,
      });
    }
    if (isResidentialUnit && Number.isInteger(p?.bedrooms) && p.bedrooms > 0) {
      list.push({ label: "Bedrooms", value: `${p.bedrooms} BHK` });
    }
    if (isResidentialUnit && Number.isInteger(p?.bathrooms) && p.bathrooms > 0) {
      list.push({ label: "Bathrooms", value: String(p.bathrooms) });
    }
    if (!isLand && p?.furnishing) {
      list.push({ label: "Furnishing", value: titleCase(p.furnishing) });
    }
    if (Number(p?.roadWidth) > 0) {
      list.push({ label: "Approach Road Width", value: `${Number(p.roadWidth).toLocaleString("en-IN")} ft` });
    }
    const loanValue = p?.disclosures?.hasLoan
      ? "Existing Loan Disclosed"
      : p?.disclosures?.loanEligible
        ? "Eligible for Loan"
        : "Inquire with Staff";
    list.push({ label: "Bank Loan", value: loanValue });
    list.push({
      label: "Litigation / Disputes",
      value: p?.disclosures?.hasDispute ? "Dispute Disclosed" : "None Reported",
    });
    list.push({
      label: "Ownership",
      value: p?.disclosures?.ownershipType || "Freehold / Direct Owner",
    });
    list.push({
      label: "Price Terms",
      value: p?.negotiable ? "Negotiable" : "Fixed Price",
    });
    if (p?.disclosures?.possessionStatus) {
      list.push({ label: "Possession Status", value: String(p.disclosures.possessionStatus) });
    }
    if (p?.boundary) {
      list.push({ label: "Boundary / Demarcation", value: String(p.boundary), span2: String(p.boundary).length > 36 });
    } else if (isLand) {
      list.push({
        label: "Boundary Wall",
        value: p?.disclosures?.boundaryWall ? "Constructed / Marked" : "Open Plot",
      });
    }
    const listedDate = formatDate(p?.firstPublishedAt || p?.createdAt);
    if (listedDate) {
      list.push({ label: "Listed On", value: listedDate });
    }
    return list;
  }, [p, rawType, isLand, isResidentialUnit, totalArea, sellableArea]);

  // Conditional land / revenue reference details (only shown when present)
  const revenueItems = useMemo(() => {
    const items: { label: string; value: string }[] = [];
    if (p?.khata) items.push({ label: "Khata Number", value: String(p.khata) });
    if (p?.khesra) items.push({ label: "Khesra (Plot) Number", value: String(p.khesra) });
    if (p?.holdingNumber) items.push({ label: "Holding Number", value: String(p.holdingNumber) });
    if (mauza) items.push({ label: "Mauza / Village", value: mauza });
    if (block) items.push({ label: "Block / Circle", value: block });
    if (p?.location?.policeStation) {
      items.push({ label: "Police Station (Thana)", value: String(p.location.policeStation) });
    }
    return items;
  }, [p?.khata, p?.khesra, p?.holdingNumber, mauza, block, p?.location?.policeStation]);

  const checkTerms = (): boolean => {
    if (!needsTerms || termsConfirmed) return true;
    setTermsShake(false);
    requestAnimationFrame(() => setTermsShake(true));
    setTimeout(() => setTermsShake(false), 400);
    showToast("Please accept the Terms & Conditions first");
    return false;
  };

  const handleChatAction = () => {
    if (!checkTerms()) return;
    onChat();
  };

  const handleVisitAction = () => {
    if (!checkTerms()) return;
    onBookVisit();
  };

  const handleOpenOffer = () => {
    if (!checkTerms()) return;
    setOfferLocalError("");
    if (!offerInput && price > 0) {
      setOfferInput(String(Math.round(price * 0.95)));
    }
    setOfferOpen(true);
  };

  const offerAmountNum = Number(String(offerInput).replace(/[^\d.]/g, ""));
  const offerValid = Number.isFinite(offerAmountNum) && offerAmountNum > 0;
  const offerDiffPct =
    offerValid && price > 0 ? Math.round(((offerAmountNum - price) / price) * 1000) / 10 : null;
  const offerRateSqFt = offerValid && primaryArea > 0 ? Math.round(offerAmountNum / primaryArea) : 0;

  const [offerBusy, setOfferBusy] = useState(false);
  const handleSubmitOfferForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerValid) {
      setOfferLocalError("Enter a valid offer amount in ₹.");
      return;
    }
    setOfferLocalError("");
    setOfferBusy(true);
    try {
      await onSubmitOffer(offerAmountNum, offerNote.trim() || "I am interested in this property.");
      setOfferOpen(false);
    } catch (err: any) {
      setOfferLocalError(err?.response?.data?.message || err?.message || "Could not send offer. Please retry.");
    } finally {
      setOfferBusy(false);
    }
  };

  const currentUrl = typeof window !== "undefined" ? window.location.href : "";
  const heroPhotoUrl = photos[selectedPhotoIndex] || photos[0] || "";
  const googleMapsUrl = coordsAvailable
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${Number(p.location.lat)},${Number(p.location.lng)}`)}`
    : "";

  return (
    <div className="pd-page">
      <div className="pd-wrap">
        {/* Top Action Strip */}
        <div className="pd-top">
          <button
            type="button"
            className="pd-btn is-outline is-sm"
            onClick={onBack}
            aria-label="Back to properties"
          >
            <MaterialIcons name="arrow-back" size={16} color="#14263e" />
            <span>Back to properties</span>
          </button>
          <span className="pd-spacer" />
          <div className="pd-top-actions">
            <button
              type="button"
              className={`pd-btn is-outline is-sm${copied ? " is-copied" : ""}`}
              onClick={onShare}
              aria-label="Share property"
            >
              <MaterialIcons
                name={copied ? "check" : "share"}
                size={16}
                color={copied ? "#0b8a3e" : "#14263e"}
              />
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
            <button
              type="button"
              className={`pd-btn is-outline is-sm${saved ? " is-saved" : ""}`}
              onClick={handleSaveClick}
              aria-label={saved ? "Remove from saved properties" : "Save property"}
              aria-pressed={saved}
            >
              <MaterialIcons
                name={saved ? "favorite" : "favorite-border"}
                size={16}
                color={saved ? "#b42318" : "#14263e"}
              />
              <span>{saved ? "Saved" : "Save"}</span>
            </button>
            <button
              type="button"
              className="pd-btn is-outline is-sm"
              onClick={onReport}
              aria-label="Report this listing"
            >
              <MaterialIcons name="flag" size={16} color="#14263e" />
              <span>Report</span>
            </button>
          </div>
        </div>

        {/* Error banner (from parent fetch/action) */}
        {!!actionError && (
          <div className="pd-msg is-error" style={{ marginBottom: 16 }} role="alert">
            {actionError}
          </div>
        )}

        {/* Main 2-Column Grid */}
        <div className="pd-grid">
          <div className="pd-main">
            {/* 1. Title & Tags Card */}
            <section className="pd-card">
              <div className="pd-loc">
                <MaterialIcons name="place" size={15} color="#9a6a00" />
                <span>{locationEyebrow || "Bihar"}</span>
              </div>
              <h1 className="pd-title">{displayTitle}</h1>
              <div className="pd-tags">
                {isSold ? (
                  <span className="pd-tag is-red">
                    <MaterialIcons name="sell" size={13} color="#b42318" />
                    Sold
                  </span>
                ) : isMalikSeListing ? (
                  <span className="pd-tag is-green">
                    <MaterialIcons name="verified" size={13} color="#0b8a3e" />
                    Verified by MalikSe Team
                  </span>
                ) : isAgentListing ? (
                  <span className="pd-tag is-blue">
                    <MaterialIcons name="badge" size={13} color="#1f5fbf" />
                    Posted by Agent
                  </span>
                ) : (
                  <span className={`pd-tag ${isVerified ? "is-green" : "is-amber"}`}>
                    <MaterialIcons
                      name={isVerified ? "verified" : "hourglass-top"}
                      size={13}
                      color={isVerified ? "#0b8a3e" : "#8a5d00"}
                    />
                    {isVerified ? "Platform-Reviewed Property" : "Under MalikSe Review"}
                  </span>
                )}
                {!isAgentListing && (
                  <span className="pd-tag is-blue">
                    <MaterialIcons name={isMalikSeListing ? "verified-user" : "person-outline"} size={13} color="#6f4b00" />
                    {isMalikSeListing ? "Posted by MalikSe" : "Owner listing"}
                  </span>
                )}
                <span className="pd-tag">{TYPE_SHORT_TAGS[rawType] || rawType.toUpperCase()}</span>
                {bhkText && <span className="pd-tag">{bhkText}</span>}
                {mauza && <span className="pd-tag">Mauza: {mauza}</span>}
                {p?.referenceCode && <span className="pd-tag">Ref: {p.referenceCode}</span>}
              </div>
            </section>

            {/* 2. Photo & Map Gallery Card */}
            <section className="pd-card">
              <div className={`pd-gal${galleryMode === "map" ? " is-map-mode" : ""}`}>
                {galleryMode === "photo" ? (
                  <>
                    {heroPhotoUrl && (
                      <>
                        <div className="pd-gal-backdrop" aria-hidden="true">
                          <PropertyImage
                            source={{ uri: heroPhotoUrl }}
                            fallbackUri={getFallbackPropertyPhotoUrl(p, selectedPhotoIndex)}
                            thumbnailWidth={360}
                            isPublic
                            style={StyleSheet.absoluteFill}
                            resizeMode="cover"
                          />
                        </div>
                        <div className="pd-gal-scrim" aria-hidden="true" />
                        <div className="pd-gal-media">
                          <PropertyImage
                            source={{ uri: heroPhotoUrl }}
                            fallbackUri={getFallbackPropertyPhotoUrl(p, selectedPhotoIndex)}
                            thumbnailWidth={1200}
                            isPublic
                            style={StyleSheet.absoluteFill}
                            resizeMode="contain"
                          />
                        </div>
                      </>
                    )}
                    {photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          className="pd-gal-nav is-prev"
                          aria-label="Previous photo"
                          onClick={() => onSelectPhoto((selectedPhotoIndex + photos.length - 1) % photos.length)}
                        >
                          <MaterialIcons name="chevron-left" size={24} color="#14263e" />
                        </button>
                        <button
                          type="button"
                          className="pd-gal-nav is-next"
                          aria-label="Next photo"
                          onClick={() => onSelectPhoto((selectedPhotoIndex + 1) % photos.length)}
                        >
                          <MaterialIcons name="chevron-right" size={24} color="#14263e" />
                        </button>
                      </>
                    )}
                    {heroPhotoUrl && (
                      <button
                        type="button"
                        className="pd-gal-expand"
                        aria-label="Expand photo fullscreen"
                        onClick={() => setLightboxOpen(true)}
                      >
                        <MaterialIcons name="fullscreen" size={20} color="#14263e" />
                      </button>
                    )}
                  </>
                ) : coordsAvailable ? (
                  <div className="pd-gal-map">
                    <VerifiedPropertyMap properties={[p]} onSelect={() => {}} showControls />
                  </div>
                ) : null}

                {/* Segmented Photos | Map Toggle */}
                <div className="pd-gal-toggle" role="tablist" aria-label="Gallery view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={galleryMode === "photo"}
                    className={galleryMode === "photo" ? "is-active" : ""}
                    onClick={() => setGalleryMode("photo")}
                  >
                    Photos
                  </button>
                  {coordsAvailable && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={galleryMode === "map"}
                      className={galleryMode === "map" ? "is-active" : ""}
                      onClick={() => setGalleryMode("map")}
                    >
                      Map
                    </button>
                  )}
                </div>

                {/* Bottom-Right Counter Pill */}
                <div className="pd-gal-counter">
                  <MaterialIcons
                    name={galleryMode === "photo" ? "photo-camera" : "place"}
                    size={14}
                    color={galleryMode === "photo" ? "#14263e" : "#b42318"}
                  />
                  <span>
                    {galleryMode === "photo"
                      ? `${selectedPhotoIndex + 1} / ${Math.max(1, photos.length)} ${photos.length === 1 ? "Photo" : "Photos"}`
                      : parcelAvailable
                        ? "Parcel map"
                        : "Location pin"}
                  </span>
                </div>
              </div>

              {/* Thumbnail Strip when multiple photos exist */}
              {galleryMode === "photo" && photos.length > 1 && (
                <div className="pd-thumbs" role="list" aria-label="Property photos">
                  {photos.map((uri, idx) => (
                    <button
                      key={`${uri}-${idx}`}
                      type="button"
                      className={`pd-thumb${idx === selectedPhotoIndex ? " is-active" : ""}`}
                      onClick={() => onSelectPhoto(idx)}
                      aria-label={`View photo ${idx + 1}`}
                      aria-current={idx === selectedPhotoIndex ? "true" : undefined}
                    >
                      <PropertyImage
                        source={{ uri }}
                        fallbackUri={getFallbackPropertyPhotoUrl(p, idx)}
                        thumbnailWidth={240}
                        isPublic
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    </button>
                  ))}
                </div>
              )}

              <p className="pd-cap">
                {galleryMode === "map"
                  ? "Pins and outlines are approximate and do not establish legal boundaries."
                  : hasUploadedPhotos
                    ? coordsAvailable
                      ? "Owner-uploaded photos shown. Switch to Map to inspect the pinned location and parcel boundary."
                      : "Owner-uploaded photos shown."
                    : coordsAvailable
                      ? "Representative image shown because no owner photo was uploaded. Switch to Map to inspect the pinned location."
                      : "Representative image shown because no owner photo was uploaded."}
              </p>
            </section>

            {/* 3. Unit Switcher & Key Metrics Card */}
            <section className="pd-card">
              <div className="pd-units-bar">
                <div className="pd-units" role="tablist" aria-label="Area display unit">
                  {unitKeys.map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={unitKey === key}
                      className={unitKey === key ? "is-active" : ""}
                      onClick={() => setUnitKey(key)}
                    >
                      {UNIT_DEFS[key].label}
                    </button>
                  ))}
                </div>
                {unitKey === "kattha" && (
                  <span className="pd-units-note">
                    Patna standard: 1,361.25 sq.ft/Kattha
                  </span>
                )}
              </div>

              <div className="pd-stats">
                <div className="pd-stat">
                  <small>{isLand ? "Total Area" : "Carpet / Sellable Area"}</small>
                  <b>
                    {primaryArea > 0
                      ? `${fmtNum(convertedArea, activeUnit.decimals)} ${activeUnit.label}`
                      : "N/A"}
                  </b>
                  <span>{areaSubtext}</span>
                </div>

                <div className="pd-stat">
                  <small>Rate</small>
                  <b>
                    {ratePerActiveUnit > 0
                      ? `₹${fmtNum(ratePerActiveUnit, 0)}/${activeUnit.label}`
                      : "On Request"}
                  </b>
                  <span>{p?.negotiable ? "Negotiable" : "Fixed Price"}</span>
                </div>

                <div className="pd-stat">
                  <small>{thirdMetric.label}</small>
                  <b>{thirdMetric.value}</b>
                  <span>{thirdMetric.sub}</span>
                </div>
              </div>
            </section>

            {/* 4. Review Summary (Owner/MalikSe) or Simple Notice (Agent listings are never verified by MalikSe) */}
            {isAgentListing ? (
              <section className="pd-card pd-rev is-agent" aria-label="Agent listing notice">
                <h3 className="pd-rev-head">
                  <MaterialIcons name="info-outline" size={18} color="#8a5d00" />
                  <span>Agent Listing · Please Verify</span>
                </h3>
                <p className="pd-rev-note">
                  This property is posted directly by an independent agent, not verified by MalikSe. MalikSe is not responsible for agent-listed properties. Please visit the site and verify all property details and original documents yourself before making any decision.
                </p>
              </section>
            ) : isMalikSeListing ? (
              <section className="pd-card pd-rev" aria-label="MalikSe Team verification notice">
                <h3 className="pd-rev-head">
                  <MaterialIcons name="verified-user" size={18} color="#0b6e32" />
                  <span>Verified by MalikSe Team</span>
                </h3>
                <p className="pd-rev-note" style={{ marginTop: 0, color: "#0b6e32", fontWeight: 500 }}>
                  This property is verified and listed directly by the MalikSe Team.
                </p>
              </section>
            ) : (
              <section className="pd-card pd-rev">
                <h3 className="pd-rev-head">
                  <MaterialIcons name="verified-user" size={18} color="#0b6e32" />
                  <span>MalikSe Platform Review Summary</span>
                </h3>
                <div className="pd-checks">
                  {reviewItems.map((item) => (
                    <div key={item.text} className="pd-check">
                      <span
                        className={`pd-check-icon${item.tone === "pending" ? " is-pending" : item.tone === "warn" ? " is-warn" : ""}`}
                      >
                        <MaterialIcons
                          name={item.tone === "warn" ? "priority-high" : item.tone === "pending" ? "schedule" : "check"}
                          size={14}
                          color={item.tone === "pending" ? "#4d6255" : "#ffffff"}
                        />
                      </span>
                      <span>{item.text}</span>
                    </div>
                  ))}
                </div>
                <p className="pd-rev-note">
                  MalikSe staff check owner KYC IDs, submitted property documents, and map coordinates (with site visits when applicable). A Verified badge means MalikSe reviewed the listing and does not guarantee legal title.
                </p>
              </section>
            )}

            {/* 5. Overview & Specifications Card */}
            <section className="pd-card">
              <h2>Overview &amp; Specifications</h2>
              <div className="pd-specs">
                {specItems.map((item) => (
                  <div key={item.label} className={`pd-spec${item.span2 ? " is-span-2" : ""}`}>
                    <small>{item.label}</small>
                    <b>{item.value}</b>
                  </div>
                ))}
              </div>

              {revenueItems.length > 0 && (
                <>
                  <div className="pd-subhead">
                    <MaterialIcons name="account-balance" size={15} color="#8a5d00" />
                    <span>Land &amp; Revenue Reference (Self-reported · Verify at land.bihar.gov.in)</span>
                  </div>
                  <div className="pd-specs">
                    {revenueItems.map((item) => (
                      <div key={item.label} className="pd-spec">
                        <small>{item.label}</small>
                        <b>{item.value}</b>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* 6. About This Property (when description exists) */}
            {Boolean(p?.description && String(p.description).trim()) && (
              <section className="pd-card">
                <h2>About This Property</h2>
                <p className="pd-desc">{String(p.description).trim()}</p>
              </section>
            )}

            {/* 7. Location Card */}
            <section className="pd-card">
              <h2>Location</h2>
              {coordsAvailable ? (
                <>
                  <div className="pd-map-frame">
                    <VerifiedPropertyMap properties={[p]} onSelect={() => {}} showControls />
                  </div>
                  <div className="pd-map-foot">
                    <span>{footerLocation || "Bihar"}</span>
                    <span className="pd-coord-chip">
                      <MaterialIcons name="my-location" size={12} color="#14263e" />
                      {Number(p.location.lat).toFixed(4)}, {Number(p.location.lng).toFixed(4)}
                    </span>
                    <span className="pd-spacer" />
                    <a
                      className="pd-btn is-outline is-sm"
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open in Google Maps ↗
                    </a>
                  </div>
                  <p className="pd-map-disclaimer">
                    Pins and outlines are approximate and do not establish legal boundaries.
                  </p>
                </>
              ) : (
                <div className="pd-locked-map">
                  <span className="pd-locked-map-icon">
                    <MaterialIcons name="lock-outline" size={20} color="#14263e" />
                  </span>
                  <div>
                    <b>Exact map pin is protected</b>
                    <span>
                      {footerLocation || district} — exact coordinates unlock after on-site verification check-in.
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* 8. Video Tour Links (if present) */}
            {Array.isArray(p?.media?.videos) && p.media.videos.length > 0 && (
              <section className="pd-card">
                <h2>Video Tour</h2>
                <div className="pd-videos">
                  {p.media.videos.map((url: string, idx: number) => (
                    <a
                      key={url}
                      className="pd-video-item"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MaterialIcons name="play-circle-fill" size={28} color="#14263e" />
                      <div style={{ flex: 1 }}>
                        <b>Virtual Walkthrough {idx + 1}</b>
                        <span>Open external property video</span>
                      </div>
                      <MaterialIcons name="open-in-new" size={16} color="#536174" />
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* 9. Official Non-Government Disclaimer */}
            <GovernmentDisclaimerCard
              compact
              includeSurveySource={isLand || rawType === "house"}
              includeReraSource={!isLand}
            />
          </div>

          {/* Right Sticky Price & Actions Sidebar */}
          <aside className="pd-side">
            <section className="pd-card">
              <span className="pd-price-eyebrow">Listing Price</span>
              <div className="pd-price-row">
                <span className="pd-price">{price > 0 ? fmtCurrencyShort(price) : "On Request"}</span>
                {ratePerActiveUnit > 0 && (
                  <span className="pd-price-rate">
                    ₹{fmtNum(ratePerActiveUnit, 0)}/{activeUnit.label}
                  </span>
                )}
              </div>
              <div className="pd-price-meta">
                <span className="pd-price-support">
                  {isDirectListing
                    ? isMalikSeListing
                      ? "MalikSe direct · Advisor support"
                      : "Agent listing · Advisor support"
                    : "Owner listing · Advisor support"}
                </span>
                {p?.negotiable && <span className="pd-tag is-green">Negotiable</span>}
              </div>

              {needsTerms && (
                <label className={`pd-terms${termsShake ? " is-shake" : ""}`}>
                  <input
                    type="checkbox"
                    checked={termsConfirmed}
                    onChange={(e) => onToggleTerms(e.target.checked)}
                  />
                  <span>
                    I agree to MalikSe&apos;s{" "}
                    <a
                      href="/terms-and-conditions"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenTerms();
                      }}
                    >
                      Terms &amp; Conditions
                    </a>{" "}
                    before contacting staff or submitting an offer.
                  </span>
                </label>
              )}

              <div className="pd-actions">
                <button
                  type="button"
                  className={`pd-btn is-blue is-wide${needsTerms && !termsConfirmed ? " is-gated" : ""}`}
                  disabled={actionBusy}
                  aria-disabled={needsTerms && !termsConfirmed ? true : undefined}
                  onClick={handleChatAction}
                >
                  <MaterialIcons name="chat-bubble-outline" size={18} color="#ffffff" />
                  <span>{actionBusy ? "Connecting..." : "Chat with Assigned Staff"}</span>
                </button>

                <button
                  type="button"
                  className="pd-btn is-sun is-wide"
                  disabled={actionBusy || isSold}
                  onClick={handleVisitAction}
                >
                  <MaterialIcons name="pin-drop" size={18} color="#14263e" />
                  <span>{isSold ? "Property Sold" : "Book Property Site Visit"}</span>
                </button>

                <button
                  type="button"
                  className="pd-btn is-outline is-wide"
                  disabled={actionBusy || isSold}
                  onClick={handleOpenOffer}
                >
                  <MaterialIcons name="local-offer" size={18} color="#14263e" />
                  <span>Make a Price Offer</span>
                </button>
              </div>

              <div className={`pd-note${isAgentListing ? " is-agent" : ""}`}>
                <span className="pd-note-icon">
                  <MaterialIcons
                    name={isAgentListing ? "info-outline" : "shield"}
                    size={18}
                    color={isAgentListing ? "#8a5d00" : "#0b8a3e"}
                  />
                </span>
                <span>
                  {isAgentListing
                    ? "Posted directly by an independent agent, not verified by MalikSe. Verify all details and original documents yourself before purchasing."
                    : isMalikSeListing
                      ? "Verified and listed directly by the MalikSe Team."
                      : "MalikSe reviews owner submissions. Check the original documents independently before purchasing."}
                </span>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* Mobile Floating Bottom Action Bar */}
      <div className="pd-mobile-bar" role="region" aria-label="Quick property actions">
        <div className="pd-mobile-price">
          {price > 0 ? fmtCurrencyShort(price) : "On Request"}
          {ratePerActiveUnit > 0 && (
            <small>
              ₹{fmtNum(ratePerActiveUnit, 0)}/{activeUnit.label}
            </small>
          )}
        </div>
        {!isSold && (
          <button type="button" className="pd-btn is-sm" onClick={handleVisitAction} disabled={actionBusy}>
            Book visit
          </button>
        )}
        <button
          type="button"
          className={`pd-btn is-blue is-sm${needsTerms && !termsConfirmed ? " is-gated" : ""}`}
          onClick={handleChatAction}
          disabled={actionBusy}
        >
          Chat
        </button>
      </div>

      {/* Offer Modal */}
      {offerOpen && (
        <div
          className="pd-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOfferOpen(false);
          }}
        >
          <div className="pd-modal" role="dialog" aria-modal="true" aria-labelledby="pd-offer-title">
            <div className="pd-modal-head">
              <h2 id="pd-offer-title">Make a price offer</h2>
              <button
                type="button"
                className="pd-modal-close"
                aria-label="Close offer dialog"
                onClick={() => setOfferOpen(false)}
              >
                <MaterialIcons name="close" size={18} color="#14263e" />
              </button>
            </div>
            <p className="pd-modal-sub">
              Asking price is {price > 0 ? fmtCurrencyShort(price) : "on request"}
              {ratePerSqFt > 0 ? ` (${p?.negotiable ? "negotiable" : "fixed"} ₹${fmtNum(Math.round(ratePerSqFt), 0)}/sq.ft)` : ""}.
            </p>

            <form onSubmit={handleSubmitOfferForm}>
              <label className="pd-field-label" htmlFor="pd-offer-amount">
                Your offer (₹)
              </label>
              <input
                id="pd-offer-amount"
                className="pd-input"
                type="number"
                inputMode="numeric"
                min={1}
                step={1000}
                value={offerInput}
                onChange={(e) => setOfferInput(e.target.value)}
                placeholder="e.g. 4500000"
              />

              {price > 0 && (
                <div className="pd-chips">
                  {[0, -2, -5, -10].map((pct) => {
                    const preset = Math.round((price * (1 + pct / 100)) / 1000) * 1000;
                    const active = offerValid && Math.abs(offerAmountNum - preset) < 500;
                    return (
                      <button
                        key={pct}
                        type="button"
                        className={`pd-chip${active ? " is-active" : ""}`}
                        onClick={() => setOfferInput(String(preset))}
                      >
                        {pct === 0 ? "Asking" : `${pct}%`}
                      </button>
                    );
                  })}
                </div>
              )}

              {offerValid && (
                <div className="pd-msg is-neutral">
                  <strong>{fmtCurrencyShort(offerAmountNum)}</strong>
                  {offerDiffPct !== null && (
                    <>
                      {" · "}
                      {offerDiffPct === 0
                        ? "Equal to asking"
                        : `${Math.abs(offerDiffPct)}% ${offerDiffPct < 0 ? "below" : "above"} asking`}
                    </>
                  )}
                  {offerRateSqFt > 0 && <> · ~₹{fmtNum(offerRateSqFt, 0)}/sq.ft</>}
                </div>
              )}

              <div style={{ marginTop: 10 }}>
                <SellerCommissionNotice price={offerValid ? offerAmountNum : 0} />
              </div>

              <label className="pd-field-label" htmlFor="pd-offer-note">
                Message to assigned staff
              </label>
              <textarea
                id="pd-offer-note"
                className="pd-input"
                rows={3}
                value={offerNote}
                onChange={(e) => setOfferNote(e.target.value)}
              />

              {!isKycApproved && (
                <div className="pd-msg is-info">
                  Sign in with approved KYC to share your offer with the assigned MalikSe staff.
                </div>
              )}

              {!!offerLocalError && (
                <div className="pd-msg is-error" role="alert">
                  {offerLocalError}
                </div>
              )}

              <div className="pd-modal-foot">
                <button
                  type="button"
                  className="pd-btn is-outline"
                  onClick={() => setOfferOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pd-btn"
                  disabled={offerBusy || actionBusy || !offerValid}
                >
                  {offerBusy || actionBusy ? "Sending..." : "Send offer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {showShareModal && (
        <div
          className="pd-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseShareModal();
          }}
        >
          <div className="pd-modal" role="dialog" aria-modal="true" aria-labelledby="pd-share-title">
            <div className="pd-modal-head">
              <h2 id="pd-share-title">Share property</h2>
              <button
                type="button"
                className="pd-modal-close"
                aria-label="Close share dialog"
                onClick={onCloseShareModal}
              >
                <MaterialIcons name="close" size={18} color="#14263e" />
              </button>
            </div>
            <p className="pd-modal-sub">Send this listing to family, partners, or your advisor.</p>

            <div className="pd-share-preview">
              <div className="pd-share-thumb">
                {heroPhotoUrl && (
                  <PropertyImage
                    source={{ uri: heroPhotoUrl }}
                    fallbackUri={getFallbackPropertyPhotoUrl(p)}
                    thumbnailWidth={160}
                    isPublic
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {displayTitle}
                </div>
                <div style={{ color: "#14263e", fontWeight: 800, fontSize: 14 }}>
                  {price > 0 ? fmtCurrencyShort(price) : "On Request"}
                </div>
                <div style={{ color: "#536174", fontSize: 12.5 }}>{locationEyebrow}</div>
              </div>
            </div>

            <div className="pd-share-channels">
              <button type="button" className="pd-share-channel is-wa" onClick={onShareWhatsApp}>
                <MaterialIcons name="chat" size={22} color="#15803d" />
                <span>WhatsApp</span>
              </button>
              <button type="button" className="pd-share-channel is-tg" onClick={onShareTelegram}>
                <MaterialIcons name="send" size={22} color="#0369a1" />
                <span>Telegram</span>
              </button>
              <button type="button" className="pd-share-channel is-em" onClick={onShareEmail}>
                <MaterialIcons name="mail-outline" size={22} color="#4338ca" />
                <span>Email</span>
              </button>
            </div>

            <label className="pd-field-label" htmlFor="pd-share-link">
              Or copy link
            </label>
            <div className="pd-copy-row">
              <input id="pd-share-link" className="pd-input" value={currentUrl} readOnly />
              <button type="button" className="pd-btn is-blue is-sm" onClick={onCopyLink}>
                <MaterialIcons name={modalCopied ? "check" : "content-copy"} size={15} color="#ffffff" />
                <span>{modalCopied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      <PropertyLightbox
        open={lightboxOpen && Boolean(heroPhotoUrl)}
        title={displayTitle}
        photos={photos.length > 0 ? photos : heroPhotoUrl ? [heroPhotoUrl] : []}
        selectedIndex={selectedPhotoIndex}
        getFallbackUrl={(idx) => getFallbackPropertyPhotoUrl(p, idx)}
        onSelectIndex={onSelectPhoto}
        onClose={() => setLightboxOpen(false)}
      />

      {/* Toast Feedback */}
      <div className={`pd-toast${toastMsg ? " is-show" : ""}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
