import { Field, inputStyle, value } from "./admin-ui";

const units = [
  ["B", BigInt(1)], ["KB", BigInt(1_000)], ["MB", BigInt(1_000_000)],
  ["GB", BigInt(1_000_000_000)], ["TB", BigInt(1_000_000_000_000)],
] as const;

export function StorageLimitField({ bytes, optional = false }: { bytes?: string | null; optional?: boolean }) {
  const amount = bytes == null ? null : BigInt(bytes);
  const [unit, scale] = (amount === null || amount === BigInt(0) ? units[3]
    : [...units].reverse().find(([, factor]) => factor <= amount)) ?? units[0];
  const fraction = amount === null ? "" : (amount % scale).toString().padStart(String(scale).length - 1, "0").replace(/0+$/, "");
  const initial = amount === null ? "" : String(amount / scale) + (fraction ? "." + fraction : "");
  return <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
    <Field label={optional ? "Storage override" : "Storage limit"}>
      <input className={inputStyle} name="storageAmount" inputMode="decimal" maxLength={32}
        required={!optional} defaultValue={initial} placeholder={optional ? "Use plan limit" : "e.g. 1.5"} />
    </Field>
    <Field label="Unit">
      <select className={inputStyle} name="storageUnit" defaultValue={unit}>
        {units.map(([name]) => <option key={name}>{name}</option>)}
      </select>
    </Field>
  </div>;
}

export function readStorageLimit(data: FormData, optional = false) {
  const amount = value(data, "storageAmount").replace(",", ".");
  if (!amount && optional) return null;
  const scale = units.find(([unit]) => unit === value(data, "storageUnit"))?.[1];
  if (!scale || !/^\d{0,16}(?:\.\d{1,12})?$/.test(amount) || !amount)
    throw new Error("Enter a non-negative storage amount, for example 1.5 GB.");
  const [whole, fraction = ""] = amount.split(".");
  const denominator = BigInt(10) ** BigInt(fraction.length);
  const scaled = BigInt((whole || "0") + fraction) * scale;
  if (scaled % denominator || scaled / denominator > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Use a storage amount that represents a whole number of bytes within the supported range.");
  return Number(scaled / denominator);
}
