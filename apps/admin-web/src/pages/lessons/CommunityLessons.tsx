import { useMutation, useQuery } from "@tanstack/react-query";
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
} from "@remixicon/react";
import { api } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CatalogError, CatalogSkeleton } from "./CatalogFeedback";
import { timecode } from "../lesson-builder/timecode";

const base = "/api/v1/admin/community-lessons";
type Review = {
  id: string;
  videoId: string;
  title: string;
  owners: number;
  state: string;
  reports?: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  latestJobId?: string | null;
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
  const { t } = useTranslation("admin");
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [video, setVideo] = useState("");
  const rows = useQuery({
    queryKey: ["community", page, video],
    queryFn: ({ signal }) =>
      api<Review[]>(base + "?page=" + page + "&video=" + encodeURIComponent(video), { signal }),
  });
  const review = useMutation({
    mutationFn: ({ id, reject }: { id: string; reject: boolean }) =>
      api<{ id: string }>(base + "/" + id + "/review?reject=" + reject, { method: "POST" }),
    onSuccess: ({ id }, input) => (input.reject ? void rows.refetch() : navigate("/lessons/" + id)),
  });
  const groups = new Map<string, Review[]>();
  for (const row of rows.data ?? []) {
    if (!groups.has(row.videoId)) groups.set(row.videoId, []);
    groups.get(row.videoId)!.push(row);
  }
  const showPagination = page > 0 || rows.data?.length === 100;

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <Input
            className="w-full pr-9"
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
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t("vocabulary.clearSearch")}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
              onClick={() => {
                setPage(0);
                setVideo("");
              }}
            >
              <RiCloseLine aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {(rows.isError || review.isError) && (
        <CatalogError
          error={rows.error ?? review.error}
          retry={rows.isError ? () => void rows.refetch() : undefined}
          retrying={rows.isFetching}
        />
      )}

      {rows.isPending ? (
        <CatalogSkeleton />
      ) : !rows.isError && rows.data?.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{t("community.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3">
          {[...groups].map(([id, clips]) => (
            <Card key={id} size="sm">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-1">
                <CardTitle className="min-w-0 text-sm font-semibold">
                  <a
                    className="inline-flex items-center gap-1.5 hover:underline"
                    target="_blank"
                    rel="noreferrer"
                    href={"https://youtu.be/" + id}
                  >
                    <span className="truncate">{clips[0].title}</span>
                    <RiExternalLinkLine className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </a>
                </CardTitle>
                <Badge variant="outline" className="font-mono tabular-nums">
                  {id} · {timecode(clips[0].durationMs)}
                </Badge>
              </CardHeader>
              <CardContent className="divide-y">
                {clips.map((clip) => {
                  const total = Math.max(1, clip.durationMs);
                  const left = Math.min(100, Math.max(0, (100 * clip.startMs) / total));
                  const width = Math.min(
                    100 - left,
                    Math.max(2, (100 * Math.max(0, clip.endMs - clip.startMs)) / total),
                  );
                  return (
                    <div
                      key={clip.id}
                      className="flex flex-col gap-3 py-3 text-sm first:pt-0 last:pb-0 lg:grid lg:grid-cols-[minmax(9rem,auto)_minmax(8rem,1fr)_auto_auto_auto] lg:items-center"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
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
                      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <div
                          className="absolute h-full rounded-full bg-primary"
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {timecode(clip.startMs)} – {timecode(clip.endMs)}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t("community.owners", { total: clip.owners })}
                      </span>
                      <div className="flex justify-end gap-1.5">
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
                          onClick={() =>
                            clip.state === "PUBLIC"
                              ? navigate("/lessons/" + clip.id)
                              : review.mutate({ id: clip.id, reject: false })
                          }
                        >
                          {t("community.open")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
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
            disabled={rows.data?.length !== 100}
            onClick={() => setPage(page + 1)}
          >
            {t("catalog.next")}
            <RiArrowRightSLine aria-hidden="true" />
          </Button>
        </div>
      )}
    </section>
  );
}

type Limits = Record<string, number | boolean>;
const NUMERIC_LIMIT_ORDER = [
  "free",
  "plus",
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
      ([key, value]) => typeof value === "number" && !NUMERIC_LIMIT_ORDER.includes(key),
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
