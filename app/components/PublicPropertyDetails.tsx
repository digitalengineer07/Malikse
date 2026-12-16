import { MaterialIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppTheme } from "../constants/theme";
import { premiumStyles } from "../constants/typography";
import { localizePropertyType, useL } from "../src/i18n/localize";
import type { Listing } from "../src/services/workflowService";
import { getFallbackPropertyPhotoSource, resolvePropertyPhotoSource } from "../src/utils/propertyImages";
import AppHeader from "./AppHeader";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MiniMapPreview from "./MiniMapPreview";
import PropertyImage, { resolveAdaptivePhotoFrame } from "./PropertyImage";
import VerifiedPropertyMap from "./VerifiedPropertyMap";

type PublicPropertyDetailsProps = {
  property: Listing;
  onOffer: () => void;
  onBookVisit?: () => void;
  canOffer: boolean;
  isSaved?: boolean;
  onToggleSave?: () => void;
  children: React.ReactNode;
};

export default function PublicPropertyDetails(props: PublicPropertyDetailsProps) {
  return <PublicPropertyDetailsContent key={props.property._id} {...props} />;
}

function PublicPropertyDetailsContent({ property: p, onOffer, onBookVisit, canOffer, isSaved, onToggleSave, children }: PublicPropertyDetailsProps) {
  const { language, tx } = useL();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState(0);
  const [photoRatios, setPhotoRatios] = useState<Record<string, number>>({});
  const [linkError, setLinkError] = useState("");
  const [mapExpanded, setMapExpanded] = useState(false);
  const uploadedPhotos = (p.media?.photos || [])
    .filter((uri): uri is string => typeof uri === "string" && uri.trim().length > 0)
    .map(uri => ({ uri }));
  const photos = uploadedPhotos.length > 0 ? uploadedPhotos : [resolvePropertyPhotoSource(p)];
  const activePhotoKey = uploadedPhotos[photo]?.uri || `fallback-${String(p._id || "default")}-${photo}`;
  const naturalRatio = photoRatios[activePhotoKey];
  const { frameAspectRatio, isExtremeAspect } = resolveAdaptivePhotoFrame(naturalRatio);
  const openLink = (url: string) => { Linking.openURL(url).catch(() => setLinkError(tx("Could not open this link. Please try again.", "यह लिंक खुल नहीं सका। फिर से कोशिश करें।"))); };
  const notProvided = tx("Not provided", "दर्ज नहीं");
  const facts = [
    [tx("Total sq.ft", "कुल वर्गफ़ीट"), p.totalArea != null ? p.totalArea.toLocaleString("en-IN") : "—"],
    [tx("Sellable sq.ft", "बिक्री वर्गफ़ीट"), p.sellableArea != null ? p.sellableArea.toLocaleString("en-IN") : "—"],
    [tx("Type", "प्रकार"), localizePropertyType(p.type, language)],
    [tx("Price terms", "कीमत शर्तें"), p.negotiable ? tx("Flexible", "बातचीत योग्य") : tx("Fixed", "तय कीमत")],
  ];
  return <View style={s.screen}><AppHeader showBack fallbackRoute="/home" /><View style={s.sheet}><ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={s.content}>
    <View key={p._id} style={[s.photo, { width: "100%", aspectRatio: frameAspectRatio, maxHeight: width < 600 ? 440 : 480 }]}><PropertyImage source={photos[photo]} fallbackSource={getFallbackPropertyPhotoSource(p, photo)} isPublic thumbnailWidth={1200} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode={isExtremeAspect ? "contain" : "cover"} onAspectRatio={(ratio) => setPhotoRatios((prev) => prev[activePhotoKey] === ratio ? prev : { ...prev, [activePhotoKey]: ratio })} accessibilityLabel={tx(`Property photo ${photo + 1}`, `प्रॉपर्टी फ़ोटो ${photo + 1}`)} /><View style={s.badge}><MaterialIcons name="verified" size={17} color="#315975" /></View>{onToggleSave && <TouchableOpacity accessibilityRole="button" onPress={onToggleSave} style={s.saveBtn}><MaterialIcons name={isSaved ? "favorite" : "favorite-border"} size={22} color={isSaved ? "#E11D48" : "#315975"} /></TouchableOpacity>}{photos.length > 1 && <View style={s.photoControls}><TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Previous photo", "पिछली फ़ोटो")} style={s.photoArrow} onPress={() => setPhoto((photo + photos.length - 1) % photos.length)}><MaterialIcons name="chevron-left" size={24} /></TouchableOpacity><Text style={s.label}>{photo + 1} / {photos.length}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Next photo", "अगली फ़ोटो")} style={s.photoArrow} onPress={() => setPhoto((photo + 1) % photos.length)}><MaterialIcons name="chevron-right" size={24} /></TouchableOpacity></View>}</View>
    <View style={s.details}>
      <View style={s.summary}><Text style={s.price}>₹{p.price.toLocaleString("en-IN")}</Text><Text accessibilityRole="header" style={s.title}>{p.title || `${localizePropertyType(p.type, language)} · ${p.location.district}`}</Text><View style={s.location}><MaterialIcons name="location-on" size={19} color="#5D788C" /><Text style={s.body}>{[p.location.mauza, p.location.district, p.location.state].filter(Boolean).join(", ")}</Text></View></View>
      <Text style={s.heading}>{tx("Property information", "प्रॉपर्टी की जानकारी")}</Text><View style={s.facts}>{facts.map(([label, value]) => <View key={label} style={s.fact}><View style={s.factTile}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={[s.factValue, value.length > 6 && { fontSize: 13 }]}>{value}</Text></View><Text style={s.factLabel}>{label}</Text></View>)}</View>
      <View style={s.description}><Text style={s.body}>{p.description || tx("The owner has not added a description yet.", "मालिक ने अभी विवरण नहीं लिखा है।")}</Text></View>
      <View style={s.section}><Text style={s.heading}>{tx("Land & access", "ज़मीन और रास्ता")}</Text><Text style={s.body}>{tx("Boundary:", "चौहद्दी / सीमा:")} {p.boundary || notProvided}</Text><Text style={s.body}>{tx("Road width:", "सड़क की चौड़ाई:")} {p.roadWidth ?? notProvided}</Text><Text style={s.body}>{tx("Block:", "प्रखंड:")} {p.location.block || notProvided} · {tx("Mauza:", "मौज़ा:")} {p.location.mauza || notProvided}</Text></View>
      <View style={s.section}><Text style={s.heading}>{tx("Owner disclosures", "मालिक की घोषणा")}</Text><View style={s.disclosures}>{[[tx("Existing loan", "चालू लोन"), p.disclosures?.hasLoan], [tx("Reported dispute", "कोई विवाद"), p.disclosures?.hasDispute]].map(([label, value]) => <View key={String(label)} style={s.disclosure}><Text style={s.body}>{label}</Text><Text style={s.label}>{value == null ? notProvided : value ? tx("Yes", "हाँ") : tx("No", "नहीं")}</Text></View>)}<View style={s.disclosure}><Text style={s.body}>{tx("Possession", "कब्ज़ा स्थिति")}</Text><Text style={s.label}>{p.disclosures?.possessionStatus || notProvided}</Text></View></View></View>
      <View style={s.section}><Text style={s.heading}>{tx("The location", "प्रॉपर्टी की लोकेशन")}</Text><TouchableOpacity activeOpacity={0.9} onPress={() => setMapExpanded(true)}><View style={{ pointerEvents: "none" }}><MiniMapPreview property={{ id: p._id, type: p.type, status: p.status, price: p.price, location: p.location, parcelPoints: p.parcelPoints }} /></View></TouchableOpacity><TouchableOpacity accessibilityRole="button" style={s.back} onPress={() => openLink(`https://www.google.com/maps/search/?api=1&query=${p.location.lat},${p.location.lng}`)}><MaterialIcons name="map" size={19} color="#27465E" /><Text style={s.label}>{tx("Open location in maps", "मैप्स में लोकेशन खोलें")}</Text></TouchableOpacity></View>
      {p.media?.videos?.map((url, index) => <TouchableOpacity key={url} accessibilityRole="button" style={s.back} onPress={() => openLink(url)}><MaterialIcons name="play-circle-outline" size={23} /><Text style={s.label}>{tx(`View property video ${index + 1}`, `प्रॉपर्टी वीडियो ${index + 1} देखें`)}</Text></TouchableOpacity>)}
      <View style={s.verification}><MaterialIcons name="verified-user" size={24} color="#315975" /><View style={{ flex: 1 }}><Text style={s.label}>{tx("MalikSe Internal Listing Review", "MalikSe आंतरिक लिस्टिंग समीक्षा")}</Text><Text style={s.small}>{tx("Staff review submitted KYC ID, owner-provided property documents, and map coordinates, with site visits where applicable. A Verified badge means MalikSe reviewed the listing and does not guarantee legal title.", "टीम जमा KYC पहचान, मालिक के दस्तावेज़ और लोकेशन पिन जांचती है, तथा जहां लागू हो वहां साइट विज़िट करती है। Verified बैज केवल आंतरिक समीक्षा दर्शाता है और कानूनी मालिकाना हक़ की गारंटी नहीं है।")}</Text></View></View>
      <GovernmentDisclaimerCard compact includeSurveySource />
      {!!linkError && <Text accessibilityRole="alert" style={{ color: "#B91C1C" }}>{linkError}</Text>}{children}
    </View>
  </ScrollView>{canOffer && <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 15) }]}><View style={s.footerInner}><TouchableOpacity accessibilityRole="button" style={[s.offer, s.secondaryOffer]} onPress={() => openLink(`https://www.google.com/maps/search/?api=1&query=${p.location.lat},${p.location.lng}`)}><MaterialIcons name="directions" size={19} color="white" /><Text style={s.offerLabel}>{tx("Directions", "रास्ता देखें")}</Text></TouchableOpacity>{Boolean(onBookVisit) && <TouchableOpacity accessibilityRole="button" style={[s.offer, s.secondaryOffer]} onPress={onBookVisit}><MaterialIcons name="event-available" size={18} color="white" /><Text style={s.offerLabel}>{tx("Site Visit", "साइट विज़िट")}</Text></TouchableOpacity>}<TouchableOpacity accessibilityRole="button" onPress={onOffer} style={s.offer}><MaterialIcons name="chat-bubble-outline" size={18} color="white" /><Text style={s.offerLabel}>{tx("Make an offer", "ऑफ़र भेजें")}</Text></TouchableOpacity></View></View>}

    <Modal visible={mapExpanded} transparent animationType="fade" onRequestClose={() => setMapExpanded(false)}>
      <View style={StyleSheet.absoluteFill}>
        <VerifiedPropertyMap properties={[{ id: p._id, type: p.type, status: p.status, price: p.price, location: p.location, parcelPoints: p.parcelPoints, title: p.title }]} onSelect={() => { }} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Close map", "नक्शा बंद करें")} onPress={() => setMapExpanded(false)} style={[s.closeMapBtn, { top: Math.max(insets.top, 20) }]}>
          <MaterialIcons name="close" size={24} color="#172333" />
        </TouchableOpacity>
      </View>
    </Modal>
  </View></View>;
}
const s = premiumStyles({
  screen: { flex: 1, backgroundColor: AppTheme.colors.background },
  sheet: { flex: 1, width: "100%", backgroundColor: AppTheme.colors.background, overflow: "hidden" },
  content: { paddingBottom: 0 }, details: { padding: 25, gap: 23 },
  back: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "flex-start", paddingVertical: 8 },
  label: { color: AppTheme.colors.text, fontSize: 12, fontWeight: "500" },
  photo: { overflow: "hidden", backgroundColor: "#EAE6DC" },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  closeMapBtn: { position: "absolute", left: 20, width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", ...AppTheme.shadows.card, ...AppTheme.glass },
  badge: { position: "absolute", top: 21, right: 21, backgroundColor: AppTheme.colors.card, padding: 11, borderRadius: 24, flexDirection: "row", alignItems: "center", gap: 6, ...AppTheme.glass },
  saveBtn: { position: "absolute", top: 21, right: 155, backgroundColor: AppTheme.colors.card, width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", ...AppTheme.glass },
  photoControls: { position: "absolute", bottom: 16, right: 18, flexDirection: "row", backgroundColor: AppTheme.colors.card, alignItems: "center", gap: 10, borderRadius: 24, padding: 4, ...AppTheme.glass }, photoArrow: { padding: 6 },
  summary: { gap: 5 }, price: { fontSize: 30, lineHeight: 39, fontWeight: "600", color: AppTheme.colors.primaryDark, letterSpacing: -1.2 },
  title: { fontSize: 17, fontWeight: "500", color: AppTheme.colors.text, letterSpacing: -0.4 },
  location: { flexDirection: "row", gap: 4, alignItems: "center" },
  body: { fontSize: 13, lineHeight: 24, color: AppTheme.colors.textSecondary, flexShrink: 1 },
  heading: { fontSize: 15, fontWeight: "500", color: AppTheme.colors.text },
  facts: { flexDirection: "row", gap: 10, marginTop: -7 },
  fact: { flex: 1, minWidth: 0, gap: 10, alignItems: "center" },
  factTile: { width: "100%", height: 66, paddingHorizontal: 5, borderRadius: 20, borderWidth: 1, borderColor: AppTheme.colors.border, backgroundColor: AppTheme.colors.card, justifyContent: "center", alignItems: "center", ...AppTheme.glass, ...AppTheme.shadows.soft },
  factValue: { fontSize: 19, fontWeight: "500", color: AppTheme.colors.text, textTransform: "capitalize", letterSpacing: -0.5 },
  factLabel: { fontSize: 9, color: AppTheme.colors.textMuted, textAlign: "center" },
  description: { gap: 10 }, section: { gap: 14, borderTopWidth: 1, borderTopColor: AppTheme.colors.divider, paddingTop: 21 },
  disclosures: { borderRadius: 20, backgroundColor: AppTheme.colors.card, padding: 16, gap: 13, ...AppTheme.glass, borderWidth: 1, borderColor: AppTheme.colors.border },
  disclosure: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  verification: { backgroundColor: AppTheme.colors.card, padding: 16, borderRadius: 20, flexDirection: "row", gap: 12, ...AppTheme.glass, borderWidth: 1, borderColor: AppTheme.colors.border, ...AppTheme.shadows.soft },
  small: { color: AppTheme.colors.textMuted, fontSize: 11, lineHeight: 19, marginTop: 4 },
  footer: { padding: 17, paddingTop: 12, backgroundColor: AppTheme.colors.card, ...AppTheme.glass, borderTopWidth: 1, borderTopColor: AppTheme.colors.border },
  footerInner: { flexDirection: "row", alignItems: "center", gap: 10 },
  offer: { flex: 1, backgroundColor: AppTheme.colors.primary, borderRadius: 30, paddingHorizontal: 10, paddingVertical: 16, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", ...AppTheme.shadows.soft },
  secondaryOffer: { backgroundColor: AppTheme.colors.primaryDark }, offerLabel: { color: "white", fontSize: 11, fontWeight: "500" },
});
