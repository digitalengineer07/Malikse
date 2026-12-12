import React, { useCallback, useState } from "react";
import { BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useAuthStore } from "../../store/authStore";
import { useL } from "../../i18n/localize";
import { MarketplaceShell } from "../../../components/MalikseMarketplace";
import { ChatConversationScreen } from "./ChatConversationScreen";
import SupportScreen from "../../../components/SupportScreen";
import { ChatListScreen } from "./ChatListScreen";

const C = {
  ink: "#14263E",
  sun: "#FCC61C",
  muted: "#536174",
};

export const WhatsAppChatScreen: React.FC = () => {
  const { tx } = useL();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [searchQuery, setSearchQuery] = useState("");
  const { width } = useWindowDimensions();
  const houseWidth = Math.min(224, Math.max(0, width - 40) * 0.47);
  const houseHeight = houseWidth * (897 / 1754);
  const signIn = () => router.push({ pathname: "/login", params: { returnTo: "/messages" } });
  const params = useLocalSearchParams<{ inquiryId?: string; staffChat?: string }>();

  const showStaffChat = user?.role === "admin" || (user?.role === "verifier" && params.staffChat === "1");
  const activeInquiryId = !showStaffChat && params.inquiryId ? String(params.inquiryId) : null;

  const closeConversation = useCallback(() => {
    router.setParams({ inquiryId: "" });
  }, [router]);

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android" || !user || !activeInquiryId) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeConversation();
      return true;
    });
    return () => subscription.remove();
  }, [activeInquiryId, closeConversation, user]));
  if (showStaffChat) return <SupportScreen staffChat />;

  if (user && activeInquiryId) {
    return (
      <ChatConversationScreen
        key={`${user?.id}:${activeInquiryId}`}
        inquiryId={activeInquiryId}
        onBack={closeConversation}
      />
    );
  }

  const searchLabel = tx("Search chats, people or properties", "चैट, व्यक्ति या प्रॉपर्टी खोजें");
  const searchIcon = <MaterialIcons name="search" size={22} color={C.ink} />;
  const emptyArtwork = (
    <Image source={require("../../../assets/images/messages-empty-artwork.png")}
      accessible={false} resizeMode="contain" style={user ? [styles.emptyArtwork, user.role === "admin" && styles.adminEmptyArtwork] : styles.guestArtworkImage} />
  );
  return (
      <MarketplaceShell
        title={tx("Messages", "संदेश")}
        subtitle={tx("Follow your enquiries and replies.", "अपनी पूछताछ और जवाब यहाँ देखें।")}
        listBody
        dockArtwork
        heroIllustration={<View style={{ width: houseWidth * 0.7, height: houseHeight }} />}
        headerContent={
          <View>
            <View pointerEvents="none" style={[styles.heroHouse, { width: houseWidth, height: houseHeight }]}>
              <Image
                source={require("../../../assets/images/messages_header_house.png")}
                accessible={false}
                resizeMode="contain"
                style={styles.houseImage}
              />
            </View>
            {user ? (
              <View style={styles.searchBar}>
                {searchIcon}
                <TextInput accessibilityLabel={searchLabel} placeholder={searchLabel}
                  placeholderTextColor={C.muted} value={searchQuery} onChangeText={setSearchQuery} style={styles.searchText} />
                {searchQuery !== "" && (
                  <Pressable accessibilityRole="button" accessibilityLabel={tx("Clear search", "खोज साफ करें")} onPress={() => setSearchQuery("")} hitSlop={8}>
                    <MaterialIcons name="close" size={18} color={C.muted} />
                  </Pressable>
            )}
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Sign in to search chats", "चैट खोजने के लिए साइन इन करें")} style={styles.searchBar} onPress={signIn}>
            {searchIcon}
            <Text numberOfLines={1} style={styles.searchText}>{searchLabel}</Text>
          </Pressable>
            )}
            {user?.role === "verifier" && (
              <Pressable accessibilityRole="button" onPress={() => router.setParams({ staffChat: "1", ticketId: "" })}
                style={({ pressed }) => [styles.adminChatLink, pressed && { opacity: 0.8 }]}>
                <MaterialIcons name="support-agent" color={C.ink} size={21} />
                <Text style={styles.adminChatLabel}>{tx("Message admin", "एडमिन को संदेश भेजें")}</Text>
                <MaterialIcons name="chevron-right" color={C.ink} size={20} />
              </Pressable>
            )}
          </View>
        }
      >
        {user ? (
          <ChatListScreen key={user.id} searchQuery={searchQuery} emptyArtwork={emptyArtwork}
            onSelectConversation={(id) => router.setParams({ inquiryId: id })} />
        ) : (
          <ScrollView contentContainerStyle={styles.guestContent}>
            <View style={styles.guestCard}>
              <View style={styles.guestIcon}>
                <MaterialIcons name="chat-bubble-outline" size={24} color={C.ink} accessible={false} />
              </View>
              <Text accessibilityRole="header" style={styles.guestTitle}>{tx("Sign in to your messages", "संदेश देखने के लिए साइन इन करें")}</Text>
              <Text style={styles.guestSubtitle}>
                {tx("Read replies and follow up on your property enquiries.", "जवाब पढ़ें और अपनी प्रॉपर्टी पूछताछ आगे बढ़ाएं।")}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={signIn}
                style={({ pressed }) => [styles.signInButton, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.signInButtonText}>{tx("Sign in / Register", "साइन इन / नया खाता")}</Text>
              </Pressable>
            </View>
            <View pointerEvents="none" style={styles.guestArtwork}>{emptyArtwork}</View>
          </ScrollView>
        )}
      </MarketplaceShell>
  );
};

const styles = StyleSheet.create({
  guestContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 28, gap: 8 },
  guestArtwork: {
    flexGrow: 1, minHeight: 130, width: "78%", maxWidth: 300, alignSelf: "center",
  },
  guestArtworkImage: {
    position: "absolute", top: 0, width: "100%", height: "100%", opacity: 0.38,
  },
  emptyArtwork: {
    alignSelf: "center", width: "100%", maxWidth: 188, height: 152, opacity: 0.72,
  },
  adminEmptyArtwork: { maxWidth: 262, height: 210, marginTop: 12 },
  adminChatLink: {
    alignSelf: "flex-start", maxWidth: "100%", minHeight: 44, flexDirection: "row", alignItems: "center",
    gap: 8, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 13, backgroundColor: "#FFF1C0",
  },
  adminChatLabel: { flexShrink: 1, color: C.ink, fontFamily: "ManropeBold", fontSize: 14 },
  heroHouse: {
    position: "absolute",
    bottom: "100%",
    right: -14,
    transform: [{ translateY: 4 }],
  },
  houseImage: {
    width: "100%",
    height: "100%",
  },
  searchBar: {
    minHeight: 44,
    borderRadius: 24,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
  },
  searchText: {
    flex: 1,
    minWidth: 0,
    color: C.muted,
    fontFamily: "Manrope_400Regular",
    fontSize: 14,
    paddingVertical: 8,
  },
  guestCard: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 22,
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    backgroundColor: "#fff",
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },
  guestIcon: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: "#FFF1C0",
    alignItems: "center", justifyContent: "center",
  },
  guestTitle: {
    fontFamily: "Fraunces",
    fontSize: 22,
    color: C.ink,
    textAlign: "center",
  },
  guestSubtitle: {
    fontFamily: "Manrope_400Regular",
    fontSize: 15,
    color: C.muted,
    textAlign: "center",
    lineHeight: 22,
  },
  signInButton: {
    backgroundColor: C.sun,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 24,
    elevation: 3,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  signInButtonText: {
    color: C.ink,
    textAlign: "center",
    fontFamily: "ManropeBold",
    fontSize: 16,
    fontWeight: "700",
  },
});
