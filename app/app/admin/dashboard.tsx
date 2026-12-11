import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";

const navy = "#14263E";
const gold = "#FCC61C";
const muted = "#536174";
type IconName = React.ComponentProps<typeof MaterialIcons>["name"];

function Destination({ title, text, icon, route, tile = false }: {
  title: string; text: string; icon: IconName; route: Href; tile?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.navigate(route)}
      style={({ pressed }) => [tile ? styles.tile : styles.row, pressed && styles.pressed]}>
      {tile ? (
        <View style={styles.tileTop}>
          <View style={styles.icon}><MaterialIcons name={icon} size={21} color={navy} /></View>
          <MaterialIcons name="north-east" size={18} color={muted} />
        </View>
      ) : (
        <View style={styles.icon}><MaterialIcons name={icon} size={21} color={navy} /></View>
      )}
      <View style={styles.copy}>
        <Text style={styles.itemTitle}>{title}</Text>
        <Text style={styles.description}>{text}</Text>
      </View>
      {!tile && <MaterialIcons name="chevron-right" size={21} color={navy} />}
    </Pressable>
  );
}

function AdminWorkspace() {
  const router = useRouter();
  const { tx } = useL();
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/admin/properties")}
        style={({ pressed }) => [styles.review, pressed && styles.pressed]}>
        <View style={styles.reviewIcon}><MaterialIcons name="fact-check" size={25} color={navy} /></View>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={styles.reviewTitle}>{tx("Property verification", "प्रॉपर्टी सत्यापन")}</Text>
          <Text style={styles.reviewDescription}>{tx("Assign reviewers, track corrections, and check publication history.", "समीक्षक नियुक्त करें, सुधार देखें और प्रकाशन इतिहास जांचें।")}</Text>
        </View>
        <MaterialIcons name="arrow-forward" size={21} color={gold} />
      </Pressable>

      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.groupTitle}>{tx("Messages and support", "संदेश और सहायता")}</Text>
        <View style={styles.tiles}>
          <Destination tile title={tx("Verifier chats", "वेरिफायर चैट")} text={tx("Read and reply to verifier messages.", "वेरिफायर के संदेश पढ़ें और जवाब दें।")} icon="forum" route="/(tabs)/messages" />
          <Destination tile title={tx("Support inbox", "सहायता इनबॉक्स")} text={tx("Respond to user and staff requests.", "यूज़र और स्टाफ के अनुरोधों का जवाब दें।")} icon="support-agent" route="/support" />
          <Destination tile title={tx("Site visits", "साइट विज़िट")} text={tx("View requested visits, assign available advisors & track GPS checks.", "साइट विज़िट देखें, उपलब्ध एडवाइज़र असाइन करें और GPS जांच ट्रैक करें।")} icon="event-available" route={"/visits" as Href} />
        </View>
      </View>

      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.groupTitle}>{tx("Manage MalikSe", "MalikSe प्रबंधन")}</Text>
        <View style={styles.panel}>
          <Destination title={tx("Staff accounts", "स्टाफ खाते")} text={tx("Register and manage advisors and verifiers.", "एडवाइज़र और वेरिफायर जोड़ें और संभालें।")} icon="badge" route="/admin/staff" />
          <View style={styles.divider} />
          <Destination title={tx("User accounts", "यूज़र खाते")} text={tx("Find users and view their listings.", "यूज़र खोजें और उनकी लिस्टिंग व KYC देखें।")} icon="people-outline" route="/admin/users" />
          <View style={styles.divider} />
          <Destination title={tx("Marketplace", "प्रॉपर्टी बाज़ार")} text={tx("Browse verified properties.", "सत्यापित प्रॉपर्टी देखें।")} icon="home-work" route="/(tabs)/search" />
        </View>
      </View>
    </>
  );
}

export default function AdminDashboard() {
  const { tx } = useL();
  return <RoleDashboard role="admin" title={tx("Admin dashboard", "एडमिन डैशबोर्ड")}
    subtitle={tx("Oversee property reviews, manage accounts, and respond to messages.", "प्रॉपर्टी जांच देखें, खाते संभालें और संदेशों का जवाब दें।")}
    workspace={<AdminWorkspace />} />;
}

const panel = { backgroundColor: "#fff", borderWidth: 1, borderColor: "#DEDCD5", borderRadius: 18 };
const styles = StyleSheet.create({
  review: { flexDirection: "row", alignItems: "center", gap: 12, padding: 15, borderRadius: 20, backgroundColor: "#1C3556" },
  reviewIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: gold },
  reviewTitle: { color: "#fff", fontFamily: "Fraunces", fontSize: 22, lineHeight: 27 },
  reviewDescription: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  group: { gap: 10 },
  groupTitle: { color: navy, fontFamily: "Fraunces", fontSize: 22, lineHeight: 28 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { ...panel, flexGrow: 1, flexBasis: 140, minWidth: 0, padding: 13, gap: 9 },
  tileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  icon: { width: 39, height: 39, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#FFF1C0" },
  panel,
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, padding: 13 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: "#DEDCD5", marginHorizontal: 13 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  itemTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15, lineHeight: 21 },
  description: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.78 },
});
