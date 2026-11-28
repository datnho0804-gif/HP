import type { Metadata } from "next";
import { BackupScreen } from "@/components/screens/BackupScreen";

export const metadata: Metadata = { title: "Sao lưu" };

export default function Page() {
  return <BackupScreen />;
}
