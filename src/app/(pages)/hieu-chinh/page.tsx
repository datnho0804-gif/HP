import type { Metadata } from "next";
import { CalibrationScreen } from "@/components/screens/CalibrationScreen";

export const metadata: Metadata = { title: "Hiệu chỉnh" };

export default function Page() {
  return <CalibrationScreen />;
}
