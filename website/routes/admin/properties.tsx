import { useSearchParams } from "react-router-dom";
import PropertyQueueScreen from "../../components/PropertyQueueScreen";

export default function Properties() {
  const [params] = useSearchParams();
  return <PropertyQueueScreen key={params.get("view") || "all"} role="admin" />;
}
