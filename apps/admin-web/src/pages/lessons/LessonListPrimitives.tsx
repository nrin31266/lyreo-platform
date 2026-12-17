import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "cn";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { CatalogImage } from "./CatalogFeedback";

export const wideLessonColumn = "hidden @min-[1280px]:table-cell";

export function LessonFilterSelect({
  label,
  value,
  options,
  onChange,
  includeAllOption = true,
  className,
}: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (value: string) => void;
  includeAllOption?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value || (includeAllOption ? "all" : options[0]?.id ?? "")}
      onValueChange={(next) => onChange(includeAllOption && next === "all" ? "" : next)}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn(
          "w-auto min-w-[8.25rem] max-w-[13rem]",
          value && includeAllOption && "border-primary/40 bg-primary/5 text-foreground",
          className,
        )}
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {includeAllOption && <SelectItem value="all">{label}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function LessonTableFrame({
  busy,
  children,
}: {
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="@container min-w-0 overflow-hidden rounded-xl border bg-background"
      aria-busy={busy}
    >
      <Table>{children}</Table>
    </div>
  );
}

export function LessonTitleCell({
  title,
  imageUrl,
  to,
  onClick,
  subtitle,
  compactMeta,
  extra,
}: {
  title: string;
  imageUrl?: string | null;
  to?: string;
  onClick?: () => void;
  subtitle?: ReactNode;
  compactMeta?: ReactNode;
  extra?: ReactNode;
}) {
  const headline = (
    <>
      <CatalogImage url={imageUrl} title="" />
      <span className="min-w-0 flex-1">
        <strong className="line-clamp-2 font-medium">{title}</strong>
        {subtitle && (
          <span className="mt-0.5 block text-xs text-muted-foreground @min-[1280px]:hidden">
            {subtitle}
          </span>
        )}
        {compactMeta && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-muted-foreground @min-[1280px]:hidden">
            {compactMeta}
          </span>
        )}
      </span>
    </>
  );

  return (
    <div className="min-w-60 max-w-sm whitespace-normal">
      {to ? (
        <Link to={to} className="flex items-center gap-3 hover:underline">
          {headline}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="flex w-full items-center gap-3 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {headline}
        </button>
      ) : (
        <div className="flex items-center gap-3">{headline}</div>
      )}
      {extra}
    </div>
  );
}
