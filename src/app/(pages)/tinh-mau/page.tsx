import type { Metadata } from "next";
import { SampleScreen } from "@/components/screens/SampleScreen";

export const metadata: Metadata = { title: "Tính mẫu" };

export default function Page() {
  return <SampleScreen />;
}
