import type { Metadata } from "next";
import { PassportScreen } from "@/components/screens/PassportScreen";

export const metadata: Metadata = { title: "Passport máy" };

export default function Page() {
  return <PassportScreen />;
}
