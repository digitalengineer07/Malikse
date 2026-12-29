import EmailChangeForm from "./EmailChangeForm";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
  Image,
  useWindowDimensions,
} from "react-native";
import { Redirect, useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "./AppHeader";
import TextInput from "./FormInput";
import WebFooter from "./WebFooter";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import { authService } from "../src/services/authService";
import { userService } from "../src/services/userService";
import { dashboardRoutes, roleLabels } from "../src/utils/accountRoutes";
import type { UserRole } from "../src/types/auth.types";

const leftWatermarkAsset = { uri: new URL("../assets/malikse-left-bottom-watermark.png", import.meta.url).href };
const rightWatermarkAsset = { uri: new URL("../assets/malikse-right-bottom-watermark.png", import.meta.url).href };

// Dynamically mask user's mobile number, preserving only the last 4 digits
function maskMobile(mobile: string | undefined): string {
  if (!mobile) return "—";
  const digits = mobile.replace(/\D/g, "");
  if (digits.length >= 4) {
    const last4 = digits.slice(-4);
    return `+91 ••••••${last4}`;
  }
  return mobile.trim().length ? `+91 ${mobile}` : "—";
}

// Dynamically format user's registration timestamp into DD/MM/YYYY
function formatMemberDate(dateStr: string | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export default function AccountProfileScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isMobile = width < 680;
  const { user, authState, hydrated, setUser } = useAuthStore();
  const { language } = useLanguageStore();
  const label = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [loggingOut, setLoggingOut] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const signingOut = useRef(false);

  const leftWatermarkUri = React.useMemo(() => {
    try {
      const source = Image.resolveAssetSource(leftWatermarkAsset);
      return source?.uri || "/assets/assets/malikse-left-bottom-watermark.png";
    } catch {
      return "/assets/assets/malikse-left-bottom-watermark.png";
    }
  }, []);

  const rightWatermarkUri = React.useMemo(() => {
    try {
      const source = Image.resolveAssetSource(rightWatermarkAsset);
      return source?.uri || "/assets/assets/malikse-right-bottom-watermark.png";
    } catch {
      return "/assets/assets/malikse-right-bottom-watermark.png";
    }
  }, []);

  const startEditing = () => {
    if (!user) return;
    setEditName(user.name || "");
    setEditEmail(user.email || "");
    setIsEditing(true);
  };

  const saveProfile = async () => {
    if (!user) return;
    setError("");
    if (editName.trim().length < 2) {
      setError(label("Enter a name of at least 2 characters", "कम से कम 2 अक्षरों का नाम दर्ज करें"));
      return;
    }
    if (editEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
      setError(label("Enter a valid email address", "एक मान्य ईमेल पता दर्ज करें"));
      return;
    }
    setIsSaving(true);
    try {
      const updatedUser = await userService.updateProfile({ name: editName.trim() });
      setUser(updatedUser);
      setIsEditing(false);
    } catch (e: any) {
      setError(
        e.response?.data?.message ||
          label("Could not save profile. Please try again.", "प्रोफ़ाइल सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const logout = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setLoggingOut(true);
    await authService.logout();
    router.replace("/login");
  };

  if (!hydrated) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#03456C" size="large" />
      </View>
    );
  }
  if (!user || authState !== "AUTHENTICATED") return <Redirect href="/login" />;

  // 100% Dynamic user data derived from active session
  const userName = user.name || label("User", "उपयोगकर्ता");
  const initial = userName.trim().charAt(0).toUpperCase() || "U";
  const userRole = user.role as UserRole;
  const userRoleDisplay = roleLabels[userRole] || label("User", "उपयोगकर्ता");
  const userEmail = user.email ? user.email : label("Not added", "जोड़ा नहीं गया");
  const userMobile = maskMobile(user.mobile);
  const userJoinedDate = formatMemberDate(user.createdAt);

  const isIdentityVerified = Boolean(user.isVerifiedIdentity);
  const kycStatus = user.kycStatus || "not_submitted";

  let kycBadgeText = label("Pending KYC", "KYC बाकी");
  let kycBadgeBg = "#FEF3C7";
  let kycBadgeTextColor = "#B45309";
  let kycTitle = label("Identity verification", "पहचान सत्यापन");
  let kycStatusTitle = label("Verifier review required", "सत्यापनकर्ता समीक्षा आवश्यक");
  let kycStatusSub = label(
    "Submit your KYC details and documents for review by a MalikSe verifier.",
    "लिस्टिंग और ऑफ़र के लिए अपना KYC विवरण और दस्तावेज़ सत्यापन हेतु जमा करें।"
  );
  let kycIconName: keyof typeof MaterialIcons.glyphMap = "info";
  let kycIconColor = "#D97706";

  if (userRole === "admin") {
    kycTitle = label("Admin clearance", "व्यवस्थापक स्थिति");
    kycBadgeText = label("Verified", "सत्यापित");
    kycBadgeBg = "#DCFCE7";
    kycBadgeTextColor = "#15803D";
    kycStatusTitle = label("Full Administrative Access", "पूर्ण व्यवस्थापक पहुँच");
    kycStatusSub = label(
      "Your account has system administrator permissions.",
      "आपके खाते के पास सिस्टम व्यवस्थापक के अधिकार हैं।"
    );
    kycIconName = "verified";
    kycIconColor = "#16A34A";
  } else if (userRole === "verifier") {
    kycTitle = label("Verifier authorization", "सत्यापनकर्ता स्थिति");
    kycBadgeText = label("Authorized", "अधिकृत");
    kycBadgeBg = "#DCFCE7";
    kycBadgeTextColor = "#15803D";
    kycStatusTitle = label("Authorized Field Verifier", "अधिकृत फील्ड सत्यापनकर्ता");
    kycStatusSub = label(
      "Authorized to inspect user KYC records, land parcels, and verification reports.",
      "यूज़र KYC, प्लॉट निरीक्षण और रिपोर्ट सत्यापित करने के लिए अधिकृत।"
    );
    kycIconName = "verified";
    kycIconColor = "#16A34A";
  } else if (userRole === "advisor") {
    kycTitle = label("Advisor credential", "सलाहकार साख");
    kycBadgeText = label("Authorized", "अधिकृत");
    kycBadgeBg = "#DCFCE7";
    kycBadgeTextColor = "#15803D";
    kycStatusTitle = label("Authorized Land Advisor", "अधिकृत भूमि सलाहकार");
    kycStatusSub = label(
      "Authorized to assist clients with property verification and documentation.",
      "ग्राहकों को संपत्ति सत्यापन और दस्तावेजीकरण में सहायता के लिए अधिकृत।"
    );
    kycIconName = "verified";
    kycIconColor = "#16A34A";
  } else if (isIdentityVerified) {
    kycBadgeText = label("Verified", "सत्यापित");
    kycBadgeBg = "#DCFCE7";
    kycBadgeTextColor = "#15803D";
    kycStatusTitle = label("Identity verified", "पहचान सत्यापित");
    kycStatusSub = label(
      "Your identity review has been approved by a verifier.",
      "सत्यापनकर्ता ने आपकी पहचान समीक्षा स्वीकृत कर दी है।"
    );
    kycIconName = "verified";
    kycIconColor = "#16A34A";
  } else if (kycStatus === "pending") {
    kycBadgeText = label("In Review", "जांच जारी");
    kycBadgeBg = "#FEF3C7";
    kycBadgeTextColor = "#B45309";
    kycStatusTitle = label("Awaiting verifier review", "सत्यापनकर्ता जांच जारी");
    kycStatusSub = label(
      "Your KYC details were submitted and are queued for verifier inspection.",
      "आपका KYC विवरण जमा कर दिया गया है और सत्यापनकर्ता की जांच में है।"
    );
    kycIconName = "schedule";
    kycIconColor = "#D97706";
  } else if (kycStatus === "correction_required" || kycStatus === "rejected") {
    kycBadgeText = kycStatus === "rejected" ? label("Declined", "अस्वीकृत") : label("Updates Needed", "सुधार ज़रूरी");
    kycBadgeBg = "#FEE2E2";
    kycBadgeTextColor = "#B91C1C";
    kycStatusTitle = label("Action required on KYC", "KYC में सुधार आवश्यक");
    kycStatusSub = label(
      "Review verifier feedback on the KYC page and resubmit updated documents.",
      "KYC पृष्ठ पर सत्यापनकर्ता की टिप्पणी देखें और सही दस्तावेज़ दोबारा जमा करें।"
    );
    kycIconName = "error-outline";
    kycIconColor = "#DC2626";
  }

  // Dynamic Dashboard button text and target route based on user role
  const dashboardTarget = dashboardRoutes[userRole] || "/dashboard";
  let dashboardBtnLabel = label("Open my dashboard", "मेरा डैशबोर्ड खोलें");
  if (userRole === "admin") dashboardBtnLabel = label("Open admin dashboard", "व्यवस्थापक डैशबोर्ड खोलें");
  else if (userRole === "verifier") dashboardBtnLabel = label("Open verifier dashboard", "सत्यापनकर्ता डैशबोर्ड खोलें");
  else if (userRole === "advisor") dashboardBtnLabel = label("Open advisor dashboard", "सलाहकार डैशबोर्ड खोलें");

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <View style={styles.screen}>
      {/* Top Header Bar with Navigation Menu, Post Button, Profile and clean logo */}
      <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={true} />

      <KeyboardAvoidingView
        style={{ flex: 1, zIndex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between" }}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.content, isMobile && { paddingHorizontal: 14, paddingTop: 14 }]}>
          {/* Header Row: Back Button, Title & Logout Button */}
          <View style={styles.titleRow}>
            <View style={styles.titleLeftGroup}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={label("Go back", "वापस जाएं")}
                style={styles.backBtn}
                onPress={handleBack}
                activeOpacity={0.75}
              >
                <MaterialIcons name="arrow-back" size={20} color="#102B52" />
              </TouchableOpacity>
              <Text style={styles.title}>{label("Your profile", "आपकी प्रोफ़ाइल")}</Text>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: loggingOut, busy: loggingOut }}
              style={styles.logoutBtn}
              disabled={loggingOut}
              onPress={logout}
              activeOpacity={0.8}
            >
              <MaterialIcons name="logout" size={18} color="#E11D48" />
              <Text style={styles.logoutText}>
                {loggingOut
                  ? label("Logging out…", "लॉग आउट हो रहा है…")
                  : label("Log out", "लॉग आउट")}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Error Alert */}
          {!!error && (
            <View style={styles.errorAlert}>
              <MaterialIcons name="error-outline" size={18} color="#B91C1C" />
              <Text accessibilityRole="alert" style={styles.errorAlertText}>
                {error}
              </Text>
            </View>
          )}

          {/* Primary Profile Details Card */}
          <View style={styles.card}>
            {/* Identity Header Row */}
            <View style={styles.identityRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View style={styles.identityTextCol}>
                <Text style={styles.userName}>{userName}</Text>
                <View style={styles.roleBadge}>
                  <View style={styles.roleDot} />
                  <Text style={styles.userRole}>{userRoleDisplay}</Text>
                </View>
              </View>

              {!isEditing && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.editBtn}
                  onPress={startEditing}
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="edit" size={16} color="#0873B9" />
                  <Text style={styles.editBtnText}>
                    {label("Edit profile", "प्रोफ़ाइल संपादित करें")}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Editable Form Mode */}
            {isEditing ? (
              <View style={styles.editForm}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{label("Full name", "पूरा नाम")}</Text>
                  <TextInput
                    accessibilityLabel={label("Full name", "पूरा नाम")}
                    autoComplete="name"
                    style={styles.textInput}
                    value={editName}
                    onChangeText={setEditName}
                    placeholder={label("Enter your full name", "अपना पूरा नाम दर्ज करें")}
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{label("Email", "ईमेल")}</Text>
                  <TextInput
                    accessibilityLabel={label("Email", "ईमेल")}
                    autoComplete="email"
                    style={styles.textInput}
                    value={editEmail}
                    onChangeText={setEditEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    placeholder={label("Enter your email address", "अपना ईमेल दर्ज करें")}
                  />
                </View>
                <EmailChangeForm email={editEmail} />
                <View style={styles.editBtnRow}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      setIsEditing(false);
                      setError("");
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.cancelBtnText}>{label("Cancel", "रद्द करें")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={saveProfile}
                    disabled={isSaving}
                    activeOpacity={0.85}
                  >
                    {isSaving ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.saveBtnText}>
                        {label("Save Changes", "परिवर्तन सहेजें")}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              /* View Mode: Dynamic 2-Column Info Grid */
              <View style={[styles.fieldsGrid, isMobile && styles.fieldsGridMobile]}>
                {/* Left Column: Full name, Email, Member since */}
                <View style={styles.fieldColumn}>
                  {/* Full Name */}
                  <View style={styles.fieldItem}>
                    <View style={styles.fieldIconBadge}>
                      <MaterialIcons name="person-outline" size={22} color="#0873B9" />
                    </View>
                    <View style={styles.fieldTextCol}>
                      <Text style={styles.fieldLabel}>{label("Full name", "पूरा नाम")}</Text>
                      <Text selectable style={styles.fieldValue}>
                        {userName}
                      </Text>
                    </View>
                  </View>

                  {/* Email */}
                  <View style={styles.fieldItem}>
                    <View style={styles.fieldIconBadge}>
                      <MaterialIcons name="mail-outline" size={22} color="#0873B9" />
                    </View>
                    <View style={styles.fieldTextCol}>
                      <Text style={styles.fieldLabel}>{label("Email", "ईमेल")}</Text>
                      <Text selectable style={styles.fieldValue}>
                        {userEmail}
                      </Text>
                    </View>
                  </View>

                  {/* Member since */}
                  <View style={styles.fieldItem}>
                    <View style={styles.fieldIconBadge}>
                      <MaterialIcons name="calendar-today" size={20} color="#0873B9" />
                    </View>
                    <View style={styles.fieldTextCol}>
                      <Text style={styles.fieldLabel}>
                        {label("Member since", "सदस्यता की तारीख")}
                      </Text>
                      <Text selectable style={styles.fieldValue}>
                        {userJoinedDate}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Right Column: Mobile number, Account role */}
                <View style={styles.fieldColumn}>
                  {/* Mobile Number */}
                  <View style={styles.fieldItem}>
                    <View style={styles.fieldIconBadge}>
                      <MaterialIcons name="call" size={20} color="#0873B9" />
                    </View>
                    <View style={styles.fieldTextCol}>
                      <Text style={styles.fieldLabel}>{label("Mobile number", "मोबाइल नंबर")}</Text>
                      <Text selectable style={styles.fieldValue}>
                        {userMobile}
                      </Text>
                    </View>
                  </View>

                  {/* Account role */}
                  <View style={styles.fieldItem}>
                    <View style={styles.fieldIconBadge}>
                      <MaterialIcons name="verified-user" size={20} color="#0873B9" />
                    </View>
                    <View style={styles.fieldTextCol}>
                      <Text style={styles.fieldLabel}>
                        {label("Account role", "खाते की भूमिका")}
                      </Text>
                      <Text selectable style={styles.fieldValue}>
                        {userRoleDisplay}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* KYC / Verification Card */}
          <View style={styles.card}>
            <View style={styles.kycHeaderRow}>
              <View style={styles.kycShieldBadge}>
                <MaterialIcons name="verified-user" size={20} color="#FFFFFF" />
              </View>
              <Text style={styles.kycTitle}>{kycTitle}</Text>
              <View style={[styles.demoBadge, { backgroundColor: kycBadgeBg }]}>
                <Text style={[styles.demoBadgeText, { color: kycBadgeTextColor }]}>
                  {kycBadgeText}
                </Text>
              </View>
            </View>

            <View style={styles.kycStatusBox}>
              <MaterialIcons name={kycIconName} size={26} color={kycIconColor} />
              <View style={{ flex: 1 }}>
                <Text style={styles.kycStatusTitle}>{kycStatusTitle}</Text>
                <Text style={styles.kycStatusSub}>{kycStatusSub}</Text>

                {(userRole === "user" || userRole === "agent") && !isIdentityVerified && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.kycActionBtn}
                    onPress={() => router.push("/kyc")}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.kycActionBtnText}>
                      {kycStatus === "pending"
                        ? label("View verification status →", "सत्यापन स्थिति देखें →")
                        : label("Complete KYC verification →", "KYC सत्यापन पूरा करें →")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>

          {/* Open Dashboard Button */}
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.88}
            style={styles.dashboardBtn}
            onPress={() => router.push(dashboardTarget as any)}
          >
            <View style={styles.dashboardBtnCenter}>
              <MaterialIcons name="grid-view" size={20} color="#FFFFFF" />
              <Text style={styles.dashboardBtnText}>{dashboardBtnLabel}</Text>
            </View>
            <MaterialIcons
              name="arrow-forward"
              size={20}
              color="#FFFFFF"
              style={styles.dashboardBtnArrow}
            />
          </TouchableOpacity>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24, paddingVertical: 12 }}>
            <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/privacy-policy")}><Text style={{ color: "#075f83" }}>Privacy policy</Text></TouchableOpacity>
            {user.role === "user" && <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/delete-account")}><Text style={{ color: "#a52d3b" }}>Delete account</Text></TouchableOpacity>}
          </View>
          </View>
          <WebFooter />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Two Corner Watermark Images: Shifted towards center & size increased */}
      {Platform.OS === "web" ? (
        <>
          {/* 1st Image: Left Watermark (Shifted towards Center) */}
          <div
            id="malikse-left-bottom-watermark"
            style={{
              position: "fixed",
              bottom: 0,
              left: isMobile ? "clamp(10px, 4vw, 24px)" : "clamp(24px, 7vw, 120px)",
              width: isMobile ? "min(48vw, 240px)" : "min(42vw, 480px)",
              height: isMobile ? "130px" : "220px",
              pointerEvents: "none",
              zIndex: 0,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "flex-start",
              overflow: "hidden",
            }}
          >
            <img
              src={leftWatermarkUri}
              onError={(e) => {
                const target = e.currentTarget as HTMLImageElement;
                if (target && !target.dataset.triedFallback) {
                  target.dataset.triedFallback = "true";
                  target.src = "/assets/malikse-left-bottom-watermark.png";
                }
              }}
              alt="MalikSe Heritage Left Bottom Watermark"
              aria-hidden="true"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                objectPosition: "left bottom",
                display: "block",
                pointerEvents: "none",
                opacity: 0.90,
              }}
            />
          </div>

          {/* 2nd Image: Right Watermark (Shifted towards Center) */}
          <div
            id="malikse-right-bottom-watermark"
            style={{
              position: "fixed",
              bottom: 0,
              right: isMobile ? "clamp(10px, 4vw, 24px)" : "clamp(24px, 7vw, 120px)",
              width: isMobile ? "min(48vw, 240px)" : "min(42vw, 480px)",
              height: isMobile ? "130px" : "220px",
              pointerEvents: "none",
              zIndex: 0,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "flex-end",
              overflow: "hidden",
            }}
          >
            <img
              src={rightWatermarkUri}
              onError={(e) => {
                const target = e.currentTarget as HTMLImageElement;
                if (target && !target.dataset.triedFallback) {
                  target.dataset.triedFallback = "true";
                  target.src = "/assets/malikse-right-bottom-watermark.png";
                }
              }}
              alt="MalikSe Heritage Right Bottom Watermark"
              aria-hidden="true"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                objectPosition: "right bottom",
                display: "block",
                pointerEvents: "none",
                opacity: 0.90,
              }}
            />
          </div>
        </>
      ) : (
        <View style={[styles.nativeSkyline, { pointerEvents: "none" }]}>
          <View style={styles.nativeLeftContainer}>
            <Image source={leftWatermarkAsset} style={styles.nativeWatermarkImg} resizeMode="contain" />
          </View>
          <View style={styles.nativeRightContainer}>
            <Image source={rightWatermarkAsset} style={styles.nativeWatermarkImg} resizeMode="contain" />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 20,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 4,
  },
  titleLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#DCEAF7",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#0873B9",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
    cursor: "pointer",
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: "#102B52",
    letterSpacing: -0.5,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#FECDD3",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: "#E11D48",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  logoutText: {
    color: "#E11D48",
    fontWeight: "700",
    fontSize: 14,
  },
  errorAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 14,
    padding: 12,
  },
  errorAlertText: {
    color: "#B91C1C",
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E1EDF7",
    padding: 26,
    shadowColor: "#102B52",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 22,
    elevation: 3,
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingBottom: 22,
    borderBottomWidth: 1,
    borderBottomColor: "#EDF4FA",
    marginBottom: 6,
  },
  avatar: {
    backgroundColor: "#EDF7FE",
    borderWidth: 2.5,
    borderColor: "#BAE0FD",
    borderRadius: 36,
    width: 68,
    height: 68,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#0873B9",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 2,
  },
  avatarText: {
    color: "#0873B9",
    fontSize: 28,
    fontWeight: "800",
  },
  identityTextCol: {
    flex: 1,
  },
  userName: {
    fontSize: 23,
    fontWeight: "800",
    color: "#102B52",
    letterSpacing: -0.3,
  },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#EDF7FE",
    borderWidth: 1,
    borderColor: "#D4E9F9",
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 3,
    alignSelf: "flex-start",
    marginTop: 5,
  },
  roleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#0873B9",
  },
  userRole: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0873B9",
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F0F7FE",
    borderWidth: 1.5,
    borderColor: "#CDE5FA",
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 9,
    shadowColor: "#0873B9",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 1,
    cursor: "pointer",
  },
  editBtnText: {
    color: "#0873B9",
    fontSize: 13.5,
    fontWeight: "700",
  },
  fieldsGrid: {
    flexDirection: "row",
    gap: 20,
    marginTop: 16,
    paddingTop: 4,
  },
  fieldsGridMobile: {
    flexDirection: "column",
    gap: 0,
  },
  fieldColumn: {
    flex: 1,
  },
  fieldItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    backgroundColor: "#F8FAFD",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E6EFF7",
    marginBottom: 12,
  },
  fieldIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F0F7FE",
    borderWidth: 1,
    borderColor: "#DCECFB",
    justifyContent: "center",
    alignItems: "center",
  },
  fieldTextCol: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#64809E",
    letterSpacing: 0.1,
  },
  fieldValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#102B52",
    marginTop: 3,
  },
  fieldDivider: {
    height: 1,
    backgroundColor: "#EFF5FA",
  },
  editForm: {
    gap: 16,
    marginTop: 20,
    paddingTop: 8,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#475569",
  },
  textInput: {
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
  },
  editBtnRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelBtnText: {
    color: "#475569",
    fontWeight: "700",
    fontSize: 14,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: "#102B52",
    borderRadius: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  kycHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
  kycShieldBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#102B52",
    justifyContent: "center",
    alignItems: "center",
  },
  kycTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#102B52",
  },
  demoBadge: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  demoBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  kycStatusBox: {
    backgroundColor: "#F5F9FE",
    borderWidth: 1,
    borderColor: "#DFEEFB",
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  kycStatusTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#102B52",
  },
  kycStatusSub: {
    fontSize: 13,
    color: "#5B738B",
    marginTop: 2,
    lineHeight: 18,
  },
  kycActionBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
  },
  kycActionBtnText: {
    color: "#0873B9",
    fontWeight: "700",
    fontSize: 13,
  },
  dashboardBtn: {
    backgroundColor: "#102B52",
    borderRadius: 30,
    paddingVertical: 18,
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    shadowColor: "#0873B9",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 4,
    marginTop: 4,
  },
  dashboardBtnCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dashboardBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  dashboardBtnArrow: {
    position: "absolute",
    right: 24,
  },
  nativeSkyline: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 180,
    paddingHorizontal: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    zIndex: 0,
  },
  nativeLeftContainer: {
    width: "44%",
    height: "100%",
    justifyContent: "flex-end",
  },
  nativeRightContainer: {
    width: "44%",
    height: "100%",
    alignItems: "flex-end",
    justifyContent: "flex-end",
  },
  nativeWatermarkImg: {
    width: "100%",
    height: "100%",
    opacity: 0.90,
  },
});
