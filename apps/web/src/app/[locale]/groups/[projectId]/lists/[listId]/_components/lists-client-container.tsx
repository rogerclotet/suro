"use client";

import { CalendarFold } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Files from "@/app/[locale]/groups/[projectId]/files/_components/files";
import UploadButton from "@/app/[locale]/groups/[projectId]/files/_components/upload-button";
import { ClientOnly } from "@/components/client-only";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import ShareButton from "@/components/ui/share-button";
import { Link, useRouter } from "@/i18n/navigation";
import { formatRelative } from "@/lib/format-relative";
import { useListFiles } from "@/lib/queries/use-files";
import {
  useList,
  useListSummaries,
  useProjectTemplates,
} from "@/lib/queries/use-project-lists";
import { textToHtml } from "@/lib/utils";
import TimeRange from "../../../calendar/_components/event/time-range";
import CheckList from "./check-list";
import ListsDropdown from "./lists-dropdown";
import SettingsMenu from "./settings/settings-menu";

export default function ListsClientContainer({
  initialListId,
  projectId,
}: {
  initialListId: string;
  projectId: string;
}) {
  const currentListId = initialListId;
  const router = useRouter();
  const locale = useLocale();
  const tLists = useTranslations("lists");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");

  // Lists + templates come reactively from Convex.
  const lists = useListSummaries(projectId);
  const files = useListFiles(currentListId);
  const currentList = useList(currentListId);
  const templates = useProjectTemplates(projectId) ?? [];

  function handleListChange(newListId: string) {
    router.push(
      {
        pathname: "/groups/[projectId]/lists/[listId]",
        params: { projectId, listId: newListId },
      },
      { scroll: false },
    );
  }

  if (lists === undefined || currentList === undefined) return null;

  if (!currentList || currentList.projectId !== projectId) {
    return (
      <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center">
        <Alert variant="destructive" className="max-w-lg">
          <AlertDescription>
            <p>{tLists("notFound")}</p>
            <div className="mt-4">
              <Link href="/">
                <Button variant="ghost" className="gap-2">
                  {tErrors("backHome")}
                </Button>
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1>
          <ListsDropdown
            listId={currentListId}
            lists={lists}
            onListChange={handleListChange}
          />
        </h1>

        <div className="flex items-center gap-2">
          <ClientOnly>
            <ShareButton
              title={currentList.name}
              text={currentList.description ?? ""}
              href={{
                pathname: "/groups/[projectId]/lists/[listId]",
                params: {
                  projectId: currentList.projectId,
                  listId: currentList.id,
                },
              }}
            />
          </ClientOnly>
          <SettingsMenu list={currentList} templates={templates} />
        </div>
      </div>

      {currentList.event && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2">
            <CalendarFold />
            <Link
              href={{
                pathname: "/groups/[projectId]/calendar/[eventId]",
                params: {
                  projectId: currentList.projectId,
                  eventId: currentList.event.id,
                },
              }}
            >
              {currentList.event.name}
            </Link>
          </h2>
          <TimeRange
            startAt={currentList.event.startAt}
            endAt={currentList.event.endAt}
            allDay={currentList.event.allDay}
            className="mt-0.5 text-sm text-muted-foreground"
          />
        </div>
      )}

      {/* The list's blurb and provenance. The "updated" stamp only appears
          once the list has been edited after creation. */}
      <div className="space-y-2.5">
        {currentList.description && (
          <p
            // biome-ignore lint/security/noDangerouslySetInnerHtml: This is safe because the description is sanitized
            dangerouslySetInnerHTML={{
              __html: textToHtml(currentList.description),
            }}
          />
        )}
        <p className="text-xs text-muted-foreground">
          {tLists("createdMeta", {
            name: currentList.createdByName ?? tCommon("someone"),
            date: currentList.createdAt
              ? formatRelative(currentList.createdAt, locale)
              : "",
          })}
          {currentList.createdAt &&
          currentList.updatedAt &&
          currentList.updatedAt > currentList.createdAt
            ? ` · ${tLists("updatedMeta", {
                date: formatRelative(currentList.updatedAt, locale),
              })}`
            : null}
        </p>
      </div>

      <div className="space-y-3">
        <UploadButton
          projectId={currentList.projectId}
          listId={currentList.id}
          variant="chip"
        />
        {files && files.length > 0 && <Files files={files} />}
      </div>
      <CheckList list={currentList} />
    </div>
  );
}
