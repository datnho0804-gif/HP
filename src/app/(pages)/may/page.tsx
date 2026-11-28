import type { Metadata } from "next";
import { MachinesScreen } from "@/components/screens/MachinesScreen";

export const metadata: Metadata = { title: "Danh mục máy" };

export default function Page() {
  return <MachinesScreen />;
}
