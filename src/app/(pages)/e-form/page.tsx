import type { Metadata } from "next";
import { EFormScreen } from "@/components/screens/EFormScreen";

export const metadata: Metadata = { title: "E-Form" };

export default function Page() {
  return <EFormScreen />;
}
