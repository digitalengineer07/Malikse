import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";

export default function SellerCommissionNotice({ price }: { price: number }) {
  const language = useLanguageStore(state => state.language);
  const estimate = Number.isFinite(price) && price > 0 ? price * 0.0118 : null;
  return (
    <View style={styles.notice}>
      <Text style={styles.note}>{t(language, "deal_commission_note")}</Text>
      {estimate !== null && (
        <Text style={styles.amount}>
          {language === "hi" ? "विक्रेता का अनुमानित कमीशन" : "Estimated commission paid by seller"} · ₹{estimate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: "#EFF5FB", padding: 12, gap: 4, borderRadius: 10, marginVertical: 6 },
  note: { fontSize: 13, lineHeight: 19, color: "#284765" },
  amount: { fontSize: 14, lineHeight: 20, fontWeight: "700", color: "#14263E" },
});
