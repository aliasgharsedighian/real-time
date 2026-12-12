import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Tag } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type SelectProps<Value extends string> = {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: NoInfer<Value> | "";
  onValueChange: (value: Value) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
};

export function Select<Value extends string>({
  label, options, value, onValueChange, placeholder = "Select an option", required, disabled,
}: SelectProps<Value>) {
  const id = useId();
  const labelId = `${id}-label`;
  const listId = `${id}-list`;
  const trigger = useRef<HTMLButtonElement>(null);
  const activeOption = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setActiveIndex] = useState(0);
  const activeIndex = Math.min(highlightedIndex, options.length - 1);
  const selectedOption = value ? options.find((option) => option.value === value) : undefined;
  const isDisabled = disabled || options.length === 0;

  if (open && isDisabled) setOpen(false);

  useEffect(() => {
    if (open) activeOption.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, open]);

  function changeOpen(nextOpen: boolean) {
    if (nextOpen) setActiveIndex(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(nextOpen);
  }

  function select(optionValue: Value) {
    onValueChange(optionValue);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!open) changeOpen(true);
        else setActiveIndex(Math.max(0, Math.min(options.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1))));
        break;
      case "Home":
      case "End":
        if (!open) break;
        event.preventDefault();
        setActiveIndex(event.key === "Home" ? 0 : options.length - 1);
        break;
      case "Enter":
      case " ":
        if (!open) break;
        event.preventDefault();
        select(options[activeIndex].value);
        break;
      case "Tab":
        if (open) onValueChange(options[activeIndex].value);
        break;
      default:
        if (!open || event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) break;
        for (let offset = 1; offset <= options.length; offset++) {
          const index = (activeIndex + offset) % options.length;
          if (options[index].label.toLowerCase().startsWith(event.key.toLowerCase())) {
            setActiveIndex(index);
            break;
          }
        }
    }
  }

  return (
    <div className="grid gap-2">
      <label id={labelId} htmlFor={id} className="text-sm font-medium">{label}</label>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger
          ref={trigger}
          id={id}
          role="combobox"
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
          aria-required={required}
          disabled={isDisabled}
          onKeyDown={handleKeyDown}
          className="group flex min-h-12 w-full items-center gap-3 rounded-xl border border-input bg-linear-to-b from-card to-background px-4 py-2 text-start text-base font-medium text-foreground shadow-sm transition-colors hover:border-brand/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 data-[state=open]:border-brand data-[state=open]:bg-accent/20 sm:text-sm"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
            <Tag aria-hidden="true" className="size-4" />
          </span>
          <span className={cn("min-w-0 flex-1 truncate", !selectedOption && "text-muted-foreground")}>
            {selectedOption?.label ?? placeholder}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 group-data-[state=open]:text-accent-foreground motion-reduce:transition-none" />
        </PopoverTrigger>
        <PopoverContent
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          align="start"
          sideOffset={8}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus({ preventScroll: true });
          }}
          className="grid max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) max-w-(--radix-popover-content-available-width) gap-1 overflow-y-auto overscroll-contain rounded-xl border-input p-1.5 shadow-xl motion-reduce:animate-none"
        >
          {options.map((option, index) => {
            const selected = option === selectedOption;
            return (
              <div
                key={option.value}
                ref={index === activeIndex ? activeOption : undefined}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={selected}
                data-active={index === activeIndex || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option.value)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted data-[active=true]:bg-muted",
                  !option.value && "text-muted-foreground",
                  selected && "bg-accent font-semibold text-accent-foreground hover:bg-accent data-[active=true]:bg-accent",
                )}
              >
                <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center", selected && "rounded-md bg-accent-foreground/10")}>
                  {selected && <Check className="size-3.5" strokeWidth={2.5} />}
                </span>
                {option.label}
              </div>
            );
          })}
        </PopoverContent>
      </Popover>
    </div>
  );
}
