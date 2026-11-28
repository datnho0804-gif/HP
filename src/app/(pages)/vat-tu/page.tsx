import type { Metadata } from "next";
import { SparePartsScreen } from "@/components/screens/SparePartsScreen";

export const metadata: Metadata = { title: "Vật tư trên xe" };

export default function Page() {
  return <SparePartsScreen />;
}
