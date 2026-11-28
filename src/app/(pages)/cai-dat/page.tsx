import type { Metadata } from "next";
import { SettingsScreen } from "@/components/screens/SettingsScreen";

export const metadata: Metadata = { title: "Cài đặt" };

export default function Page() {
  return <SettingsScreen />;
}
