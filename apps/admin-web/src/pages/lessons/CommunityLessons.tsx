import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import {
  RiArrowDownSLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiCheckLine,
  RiCloseLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiHistoryLine,
  RiSearchLine,
  RiUser3Line,
} from "@remixicon/react";
import { api } from "@/lib/api";
import { cn } from "cn";
import { CefrLevelBadge } from "@/components/ContentBadges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CatalogError, CatalogSkeleton } from "./CatalogFeedback";
import { catalogKeys } from "./catalog.queries";
import {
  LessonFilterSelect,
  LessonTableFrame,
  LessonTitleCell,
  wideLessonColumn,
} from "./LessonListPrimitives";
import { timecode } from "../lesson-builder/timecode";

const base = "/api/v1/admin/community-lessons";
const COMMUNITY_FILTERS = ["ALL", "NEEDS_REVIEW", "PUBLIC", "REJECTED", "REPORTED"] as const;
const COMMUNITY_SORTS = ["PRIORITY", "NEWEST", "OWNERS", "REPORTS"] as const;
type CommunityFilter = (typeof COMMUNITY_FILTERS)[number];
type CommunitySort = (typeof COMMUNITY_SORTS)[number];

type Review = {
  id: string;
  reviewId?: string | null;
  videoId: string;
  title: string;
  owners: number;
  state: string;
  reports?: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  latestJobId?: string | null;
  imageUrl?: string | null;
  channelTitle?: string | null;
  cefr?: string | null;
  submittedAt?: string | null;
};

function clipBadgeVariant(state: string) {
  switch (state) {
    case "PUBLIC":
    case "PUBLISHED":
      return "success" as const;
    case "PENDING":
      return "warning" as const;
    case "EDITING":
      return "secondary" as const;
    case "REJECTED":
      return "destructive" as const;
    default:
      return "outline" as const;
  }
}

export function CommunityLessons() {
  const { t, i18n } = useTranslation("admin");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [video, setVideo] = useState("");
  const [filter, setFilter] = useState<CommunityFilter>("ALL");
  const [sort, setSort] = useState<CommunitySort>("PRIORITY");
  const [approving, setApproving] = useState<Review>();

  const search = new URLSearchParams({
    page: String(page),
    video,
    filter,
    sort,
  }).toString();

  const rows = useQuery({
    queryKey: ["community", page, video, filter, sort],
    queryFn: ({ signal }) => api<Review[]>(`${base}?${search}`, { signal }),
  });
  const review = useMutation({
    mutationFn: ({ id, reject = false, publish = false }: { id: string; reject?: boolean; publish?: boolean }) => {
      const qs = new URLSearchParams();
      if (reject) qs.set("reject", "true");
      else if (publish) qs.set("publish", "true");
      else qs.set("reject", "false");
      return api<{ id: string }>(`${base}/${id}/review?${qs.toString()}`, { method: "POST" });
    },
    onSuccess: async ({ id }, input) => {
      setApproving(undefined);
      if (input.reject || input.publish) {
        await queryClient.invalidateQueries({ queryKey: ["community"] });
        await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        return;
      }
      navigate("/lessons/" + id);
    },
  });

  const handlePrimaryAction = (clip: Review) => {
    if (clip.state === "PENDING" || clip.state === "EDITING") {
      review.reset();
      setApproving(clip);
      return;
    }
    navigate("/lessons/" + (clip.reviewId ?? clip.id));
  };

  const resetFilters = () => {
    setPage(0);
    setVideo("");
    setFilter("ALL");
    setSort("PRIORITY");
  };

  const clips = rows.data ?? [];
  const hasFilters = filter !== "ALL" || Boolean(video) || sort !== "PRIORITY";
  const showPagination = page > 0 || clips.length === 100;

  return (
    <section className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 p-2.5">
        <div
          role="group"
          aria-label={t("catalog.status")}
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border bg-background/70 p-1"
        >
          {COMMUNITY_FILTERS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPage(0);
                  setFilter(key);
                }}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary text-primary-foreground font-medium shadow-xs"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {t(`community.filters.${key}`)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <InputGroup className="h-8 w-full bg-background sm:w-64">
            <InputGroupAddon>
              <RiSearchLine aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              className="h-8 text-sm"
              value={video}
              aria-label={t("community.filter")}
              placeholder={t("community.filter")}
              onChange={(e) => {
                setPage(0);
                setVideo(
                  e.target.value.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1] ?? e.target.value,
                );
              }}
            />
            {video && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={t("vocabulary.clearSearch")}
                  onClick={() => {
                    setPage(0);
                    setVideo("");
                  }}
                >
                  <RiCloseLine aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <LessonFilterSelect
            includeAllOption={false}
            label={t("community.sortLabel")}
            value={sort}
            options={COMMUNITY_SORTS.map((key) => ({ id: key, name: t(`community.sort.${key}`) }))}
            onChange={(value) => {
              setPage(0);
              setSort((value || "PRIORITY") as CommunitySort);
            }}
          />

          {hasFilters && (
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
              <RiCloseLine data-icon="inline-start" aria-hidden="true" />
              {t("catalog.clearFilters")}
            </Button>
          )}
        </div>
      </div>

      {(rows.isError || (review.isError && !approving)) && (
        <CatalogError
          error={rows.error ?? review.error}
          retry={rows.isError ? () => void rows.refetch() : undefined}
          retrying={rows.isFetching}
        />
      )}

      {rows.isPending ? (
        <CatalogSkeleton />
      ) : !rows.isError && clips.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{t(hasFilters ? "community.emptyFiltered" : "community.empty")}</EmptyTitle>
          </EmptyHeader>
          {hasFilters && (
            <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
              {t("catalog.clearFilters")}
            </Button>
          )}
        </Empty>
      ) : (
        <LessonTableFrame busy={rows.isFetching}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("catalog.lesson")}</TableHead>
              <TableHead className={`${wideLessonColumn} w-20`}>{t("catalog.level")}</TableHead>
              <TableHead className="min-w-44">{t("community.columns.clip")}</TableHead>
              <TableHead className="w-36">{t("catalog.status")}</TableHead>
              <TableHead className={`${wideLessonColumn} w-28`}>{t("community.columns.learners")}</TableHead>
              <TableHead className={`${wideLessonColumn} w-28`}>{t("community.columns.submitted")}</TableHead>
              <TableHead className="w-44 text-right @min-[1280px]:w-56">{t("catalog.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {clips.map((clip) => {
              const total = Math.max(1, clip.durationMs);
              const left = Math.min(100, Math.max(0, (100 * clip.startMs) / total));
              const width = Math.min(
                100 - left,
                Math.max(2, (100 * Math.max(0, clip.endMs - clip.startMs)) / total),
              );
              const level = clip.cefr && clip.cefr !== "UNKNOWN" ? (
                <CefrLevelBadge level={clip.cefr} className="text-[11px]" />
              ) : null;
              const thumbUrl = clip.imageUrl ?? `https://i.ytimg.com/vi/${clip.videoId}/hqdefault.jpg`;
              const actionKey = clip.state === "PENDING"
                ? "community.actions.review"
                : clip.state === "EDITING"
                  ? "community.actions.continueReview"
                  : "community.actions.view";

              return (
                <TableRow
                  key={clip.id}
                  className={clip.state === "PENDING" ? "bg-warning/[0.04]" : undefined}
                >
                  <TableCell>
                    <LessonTitleCell
                      title={clip.title}
                      imageUrl={thumbUrl}
                      to={`/lessons/${clip.reviewId ?? clip.id}`}
                      subtitle={clip.channelTitle}
                      compactMeta={
                        <>
                          {level}
                          <span>{t("community.owners", { total: clip.owners })}</span>
                        </>
                      }
                      extra={
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[6.75rem] text-xs text-muted-foreground">
                          {clip.channelTitle && (
                            <span className="hidden truncate @min-[1280px]:inline">{clip.channelTitle}</span>
                          )}
                          <a
                            className="inline-flex items-center gap-1 font-mono text-[11px] hover:underline"
                            target="_blank"
                            rel="noreferrer"
                            href={`https://youtu.be/${clip.videoId}`}
                          >
                            {clip.videoId}
                            <RiExternalLinkLine className="size-3" aria-hidden="true" />
                          </a>
                        </div>
                      }
                    />
                  </TableCell>
                  <TableCell className={wideLessonColumn}>{level || "—"}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="grid gap-1">
                      <div className="relative h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <div
                          className="absolute h-full rounded-full bg-primary"
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {timecode(clip.startMs)} – {timecode(clip.endMs)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="flex flex-col items-start gap-1.5">
                      <Badge variant={clipBadgeVariant(clip.state)}>
                        {t(`community.${clip.state}`, { defaultValue: clip.state })}
                      </Badge>
                      {clip.reports && (
                        <Badge variant="destructive" className="w-fit">
                          <RiErrorWarningLine aria-hidden="true" />
                          {t("community.reports", { numbers: clip.reports })}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className={wideLessonColumn}>
                    <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                      <RiUser3Line className="size-3.5" aria-hidden="true" />
                      {t("community.owners", { total: clip.owners })}
                    </span>
                  </TableCell>
                  <TableCell className={`${wideLessonColumn} text-xs tabular-nums text-muted-foreground`}>
                    {clip.submittedAt ? (
                      <time
                        dateTime={clip.submittedAt}
                        title={new Date(clip.submittedAt).toLocaleString(i18n.language)}
                      >
                        {new Date(clip.submittedAt).toLocaleDateString(i18n.language)}
                      </time>
                    ) : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {clip.latestJobId && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button size="icon-sm" variant="ghost" asChild>
                              <Link
                                to={`/jobs?job=${clip.latestJobId}`}
                                aria-label={t("lessonAuthoring.inspectJob")}
                              >
                                <RiHistoryLine aria-hidden="true" />
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t("lessonAuthoring.inspectJob")}</TooltipContent>
                        </Tooltip>
                      )}
                      {clip.state === "PENDING" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={review.isPending}
                          onClick={() => review.mutate({ id: clip.id, reject: true })}
                        >
                          {t("community.reject")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={review.isPending}
                        onClick={() => handlePrimaryAction(clip)}
                      >
                        {t(actionKey)}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </LessonTableFrame>
      )}

      {showPagination && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t("catalog.previous")}
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <RiArrowLeftSLine aria-hidden="true" />
            {t("catalog.previous")}
          </Button>
          <span className="px-2 text-xs font-medium tabular-nums text-muted-foreground">
            {page + 1}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t("catalog.next")}
            disabled={clips.length !== 100}
            onClick={() => setPage(page + 1)}
          >
            {t("catalog.next")}
            <RiArrowRightSLine aria-hidden="true" />
          </Button>
        </div>
      )}
      <Dialog
        open={Boolean(approving)}
        onOpenChange={(open) => {
          if (!open && !review.isPending) setApproving(undefined);
        }}
      >
        <DialogContent showCloseButton={!review.isPending}>
          <DialogHeader>
            <DialogTitle>{t("community.approveDialog.title")}</DialogTitle>
            <DialogDescription>
              {approving && t("community.approveDialog.description", {
                title: approving.title,
                range: `${timecode(approving.startMs)} – ${timecode(approving.endMs)}`,
              })}
            </DialogDescription>
          </DialogHeader>
          {review.isError && <CatalogError error={review.error} />}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={review.isPending}
              onClick={() => setApproving(undefined)}
            >
              {t("catalog.cancel")}
            </Button>
            {approving && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ id: approving.id, reject: false, publish: false })}
                >
                  {t("community.approveDialog.openEditor")}
                </Button>
                <Button
                  type="button"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ id: approving.id, reject: false, publish: true })}
                >
                  {t(review.isPending ? "community.approveDialog.approving" : "community.approveDialog.confirm")}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type Limits = Record<string, number | boolean>;
const PLAN_MANAGED_LIMIT_KEYS = new Set(["free", "plus"]);
const NUMERIC_LIMIT_ORDER = [
  "queue",
  "hourlyMinutes",
  "dailyMinutes",
  "reservePercent",
  "maxWaitHours",
];
const BOOLEAN_LIMIT_ORDER = ["groq", "local", "captions"];

export function LessonProcessingLimits() {
  const { t } = useTranslation("admin");
  const baseId = useId();
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState<Limits>();
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: ["community-limits"],
    enabled: opened,
    queryFn: () => api<Limits>(base + "/limits"),
  });
  const update = useMutation({
    mutationFn: (values: Limits) =>
      api<Limits>(base + "/limits", { method: "PUT", body: JSON.stringify(values) }),
    onSuccess: async () => {
      await query.refetch();
      setDraft(undefined);
      setSaved(true);
    },
  });
  const current = draft ?? query.data ?? {};
  const entries = Object.entries(current);
  const numericEntries = [
    ...NUMERIC_LIMIT_ORDER.filter((key) => typeof current[key] === "number").map(
      (key) => [key, current[key] as number] as const,
    ),
    ...entries.filter(
      ([key, value]) =>
        typeof value === "number" &&
        !PLAN_MANAGED_LIMIT_KEYS.has(key) &&
        !NUMERIC_LIMIT_ORDER.includes(key),
    ) as Array<[string, number]>,
  ];
  const booleanEntries = [
    ...BOOLEAN_LIMIT_ORDER.filter((key) => typeof current[key] === "boolean").map(
      (key) => [key, current[key] as boolean] as const,
    ),
    ...entries.filter(
      ([key, value]) => typeof value === "boolean" && !BOOLEAN_LIMIT_ORDER.includes(key),
    ) as Array<[string, boolean]>,
  ];

  const updateField = (key: string, nextValue: number | boolean) => {
    setSaved(false);
    setDraft({ ...(draft ?? query.data), [key]: nextValue });
  };

  return (
    <Card size="sm">
      <CardHeader className="py-0">
        <button
          type="button"
          aria-expanded={opened}
          className="flex w-full items-center justify-between gap-3 py-1 text-left font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setOpened((value) => !value)}
        >
          <CardTitle>{t("community.settings")}</CardTitle>
          <RiArrowDownSLine
            aria-hidden="true"
            className={`size-5 shrink-0 text-muted-foreground transition-transform duration-150 ${opened ? "rotate-180" : ""}`}
          />
        </button>
      </CardHeader>

      {opened && (
        <CardContent className="space-y-4">
          {query.isPending ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="grid gap-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {numericEntries.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {numericEntries.map(([key, value]) => {
                    const inputId = `${baseId}-${key}`;
                    return (
                      <div className="grid gap-1.5" key={key}>
                        <Label htmlFor={inputId}>{t(`community.${key}`)}</Label>
                        <Input
                          id={inputId}
                          type="number"
                          min={0}
                          className="tabular-nums"
                          value={value}
                          onChange={(e) => updateField(key, Number(e.target.value))}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {numericEntries.length > 0 && booleanEntries.length > 0 && <Separator />}

              {booleanEntries.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {booleanEntries.map(([key, value]) => {
                    const switchId = `${baseId}-${key}`;
                    return (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5"
                      >
                        <div className="space-y-0.5">
                          <Label htmlFor={switchId} className="cursor-pointer leading-snug">
                            {t(`community.${key}`)}
                          </Label>
                          {key === "captions" && (
                            <p className="text-xs leading-relaxed text-muted-foreground">
                              {t("community.captionsHelp")}
                            </p>
                          )}
                        </div>
                        <Switch
                          id={switchId}
                          checked={value}
                          onCheckedChange={(checked) => updateField(key, checked)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {(query.isError || update.isError) && (
            <Alert variant="destructive">
              <RiErrorWarningLine aria-hidden="true" />
              <AlertDescription>{t("community.error")}</AlertDescription>
            </Alert>
          )}

          {saved && !draft && (
            <Alert role="status">
              <RiCheckLine aria-hidden="true" />
              <AlertDescription>{t("vocabulary.saved")}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={!draft || update.isPending}
              onClick={() => draft && update.mutate(draft)}
            >
              {t("finish.save")}
            </Button>
            {draft && (
              <Button
                type="button"
                variant="ghost"
                disabled={update.isPending}
                onClick={() => {
                  setDraft(undefined);
                  setSaved(false);
                }}
              >
                {t("library.discard")}
              </Button>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
