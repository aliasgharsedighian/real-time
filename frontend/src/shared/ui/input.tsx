import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "./button";

const controlText = "field-control block w-full min-w-0 text-base md:text-sm";

export function Input({ label, className, placeholder, type, id, ...props }: ComponentProps<"input"> & { label?: string }) {
  const generatedId = useId();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isPassword = type === "password";
  const inputId = id ?? (isPassword ? generatedId : undefined);
  const input = (
    <input
      data-slot="input"
      {...props}
      id={inputId}
      type={isPassword && passwordVisible ? "text" : type}
      placeholder={label ? placeholder || " " : placeholder}
      autoCapitalize={isPassword ? "none" : props.autoCapitalize}
      autoCorrect={isPassword ? "off" : props.autoCorrect}
      spellCheck={isPassword ? false : props.spellCheck}
      className={cn(
        controlText,
        isPassword && "[&::-ms-reveal]:hidden",
        label ? "min-h-6 bg-transparent p-0" : ["field-surface h-9 rounded-md px-3 py-1", isPassword && "pr-12", className],
      )}
    />
  );
  const field = label ? (
    <label dir="ltr" className={cn("field-surface labeled-field", isPassword && "pr-14", className)}>
      <span className="field-label">{label}</span>
      {input}
    </label>
  ) : input;

  if (!isPassword) return field;

  return (
    <div className="relative min-w-0">
      {field}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-controls={inputId}
        aria-label={passwordVisible ? "Hide password" : "Show password"}
        disabled={props.disabled}
        className={cn("absolute top-1/2 -translate-y-1/2 text-muted-foreground", label ? "right-2 size-11" : "right-1 h-8 w-10")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setPasswordVisible((visible) => !visible)}
      >
        {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    </div>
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
