import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

const controlText = "field-control block w-full min-w-0 text-base md:text-sm";

export function Input({ label, className, placeholder, ...props }: ComponentProps<"input"> & { label?: string }) {
  if (!label) {
    return <input data-slot="input" {...props} placeholder={placeholder}
      className={cn(controlText, "field-surface h-9 rounded-md px-3 py-1", className)} />;
  }

  return (
    <label dir="ltr" className={cn("field-surface labeled-field", className)}>
      <span className="field-label">{label}</span>
      <input data-slot="input" {...props} placeholder={placeholder || " "}
        className={cn(controlText, "min-h-6 bg-transparent p-0")} />
    </label>
  );
}

export function Textarea({ label, className, ...props }: ComponentProps<"textarea"> & { label?: string }) {
  if (!label) {
    return <textarea data-slot="textarea" {...props}
      className={cn(controlText, "field-surface resize-y rounded-xl px-3 py-2", className)} />;
  }

  return (
    <label dir="ltr" className={cn("field-surface labeled-field", className)}>
      <span className="field-label">{label}</span>
      <textarea data-slot="textarea" {...props}
        className={cn(controlText, "resize-y bg-transparent p-0")} />
    </label>
  );
}
