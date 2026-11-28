import type { Metadata } from "next";
import { DiagnosticsScreen } from "@/components/screens/DiagnosticsScreen";

export const metadata: Metadata = { title: "Chẩn đoán" };

export default function Page() {
  return <DiagnosticsScreen />;
}
