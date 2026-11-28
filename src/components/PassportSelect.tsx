"use client";

import type { MachinePassport } from "@/types/contracts";
import { useLive } from "./hooks";
import { Field } from "./ui";

export function usePassports(): MachinePassport[] | undefined {
  return useLive((db) => db.passports.orderBy("updatedAt").reverse().toArray());
}

export function PassportSelect({
  id,
  value,
  onChange,
  label = "Máy (Passport)",
  hint = "Không bắt buộc — chọn để tự điền thông tin máy & khách hàng.",
}: {
  id: string;
  value: string;
  onChange: (passportId: string, passport: MachinePassport | null) => void;
  label?: string;
  hint?: string;
}) {
  const passports = usePassports();
  return (
    <Field label={label} htmlFor={id} hint={passports && passports.length === 0 ? "Chưa có Passport nào — tạo ở mục Passport máy." : hint}>
      <select
        id={id}
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value, passports?.find((p) => p.id === e.target.value) ?? null)}
      >
        <option value="">— Không gắn máy —</option>
        {passports?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.modelCode} · {p.serial || "chưa có S/N"} · {p.customerName}
          </option>
        ))}
      </select>
    </Field>
  );
}
