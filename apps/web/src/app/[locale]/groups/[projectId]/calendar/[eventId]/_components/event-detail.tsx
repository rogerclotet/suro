"use client";

import type { Id } from "backend/convex/_generated/dataModel";
import { Folders, Gift, ListTodo, NotebookText, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useDocumentVisible } from "@/app/_components/notifications/notification-reader";
import { useProjects } from "@/app/_state/project-state";
import DownloadFilesButton from "@/app/[locale]/groups/[projectId]/files/_components/download-files-button";
import { ClientOnly } from "@/components/client-only";
import ShareButton from "@/components/ui/share-button";
import { Link } from "@/i18n/navigation";
import { useEvent } from "@/lib/queries/use-events";
import { useEventFiles } from "@/lib/queries/use-files";
import { useMarkNotificationsSeen } from "@/lib/queries/use-notifications";
import { textToHtml } from "@/lib/utils";
import Files from "../../../files/_components/files";
import UploadButton from "../../../files/_components/upload-button";
import CheckList from "../../../lists/[listId]/_components/check-list";
import TimeRange from "../../_components/event/time-range";
import AddToEventChips from "./add-to-event-chips";
import SettingsMenu from "./settings-menu";
import TimeRemaining from "./time-remaining";
import { useHasLinkCandidates } from "./use-link-candidates";

export default function EventDetail({
  projectId,
  eventId,
  seenReceiptIds,
}: {
  projectId: string;
  eventId: string;
  seenReceiptIds?: Id<"notifications">[];
}) {
  const tCommon = useTranslations("common");
  const tCal = useTranslations("calendar");
  const tNav = useTranslations("nav");
  const { project } = useProjects();
  const data = useEvent(eventId);
  const files = useEventFiles(eventId);
  const markSeen = useMarkNotificationsSeen(projectId);
  const visible = useDocumentVisible();
  const acknowledged = useRef<Id<"notifications">[] | undefined>(undefined);
  useEffect(() => {
    if (
      visible &&
      data &&
      seenReceiptIds &&
      acknowledged.current !== seenReceiptIds
    ) {
      acknowledged.current = seenReceiptIds;
      void markSeen(seenReceiptIds);
    }
  }, [data, markSeen, seenReceiptIds, visible]);
  const [uploading, setUploading] = useState(false);
  const hasLinkCandidates = useHasLinkCandidates(projectId, {
    list: Boolean(data?.list),
    note: Boolean(data?.note),
    pot: Boolean(data?.pot),
  });

  // `null` means the event was deleted (here or by another member); the delete
  // flow navigates to the calendar, so render nothing rather than a deleted
  // event while that happens.
  if (data === undefined || data === null) {
    if (!seenReceiptIds) return null;
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {data === undefined ? tCommon("loading") : tCal("eventUnavailable")}
      </p>
    );
  }

  const { event, list, note, pot, secretSanta } = data;
  const canCreatePot = (project?.users.length ?? 0) >= 2;
  const hasFiles = (files?.length ?? 0) > 0 || uploading;
  const hasExtras = Boolean(list || note || pot || secretSanta || hasFiles);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-xl font-semibold">{event.name}</h1>

          <div className="flex items-center gap-2">
            <ClientOnly>
              <ShareButton
                title={event.name}
                text={event.description ?? ""}
                href={{
                  pathname: "/groups/[projectId]/calendar/[eventId]",
                  params: { projectId: event.projectId, eventId: event.id },
                }}
              />
            </ClientOnly>
            <SettingsMenu
              event={event}
              list={list}
              pot={pot}
              canCreatePot={canCreatePot}
            />
          </div>
        </div>

        <div className="flex flex-wrap text-sm text-muted-foreground">
          <TimeRemaining
            event={event}
            className="mr-2 text-foreground opacity-70"
          />
          <TimeRange
            startAt={event.startAt}
            endAt={event.endAt}
            allDay={event.allDay}
          />
        </div>
      </div>

      {event.description && (
        <p
          // biome-ignore lint/security/noDangerouslySetInnerHtml: This is safe because the description is sanitized
          dangerouslySetInnerHTML={{ __html: textToHtml(event.description) }}
        />
      )}

      <AddToEventChips
        projectId={projectId}
        eventId={eventId}
        event={event}
        list={list}
        note={note}
        pot={pot}
        canCreatePot={canCreatePot}
        hasFiles={hasFiles}
        hasLinkCandidates={hasLinkCandidates}
        onUploadingChange={setUploading}
      />

      {hasExtras && (
        <div className="columns-1 gap-4 space-y-4 border-t border-muted pt-6 md:columns-2">
          {list !== null && (
            <div className="break-inside-avoid space-y-4 border-y border-muted py-6 md:rounded-lg md:border-x md:px-6">
              <h2 className="text-xl font-semibold">
                <Link
                  href={{
                    pathname: "/groups/[projectId]/lists/[listId]",
                    params: { projectId, listId: list.id },
                  }}
                  className="flex items-center gap-2"
                >
                  <ListTodo />
                  {list.name !== event.name ? list.name : tCommon("list")}
                </Link>
              </h2>
              <CheckList list={list} />
            </div>
          )}

          {pot !== null && (
            <div className="break-inside-avoid space-y-4 border-y border-muted py-6 md:rounded-lg md:border-x md:px-6">
              <h2 className="text-xl font-semibold">
                <Link
                  href={{
                    pathname: "/groups/[projectId]/expenses/[potId]",
                    params: { projectId, potId: pot.id },
                  }}
                  className="flex items-center gap-2"
                >
                  <Wallet />
                  {pot.name !== event.name ? pot.name : tCal("potSection")}
                </Link>
              </h2>
            </div>
          )}

          {secretSanta !== null && (
            <div className="break-inside-avoid space-y-4 border-y border-muted py-6 md:rounded-lg md:border-x md:px-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <Gift />
                {tNav("secretSanta")}
              </h2>
              <Link
                href={{
                  pathname: "/groups/[projectId]/secret-santa",
                  params: { projectId },
                }}
                className="text-primary underline"
              >
                {secretSanta.name}
              </Link>
            </div>
          )}

          {note !== null && (
            <div className="break-inside-avoid space-y-4 border-y border-muted py-6 md:rounded-lg md:border-x md:px-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <NotebookText />
                {tCal("notesSection")}
              </h2>
              <Link
                href={{
                  pathname: "/groups/[projectId]/notes/[noteId]",
                  params: { projectId, noteId: note.id },
                }}
                className="text-primary underline"
              >
                {note.name}
              </Link>
            </div>
          )}

          {hasFiles && (
            <div className="break-inside-avoid space-y-4 border-y border-muted py-6 md:rounded-lg md:border-x md:px-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <Folders />
                  {tCal("filesSection")}
                </h2>

                <div className="flex flex-wrap gap-2">
                  {files && (
                    <DownloadFilesButton
                      files={files}
                      archiveName={event.name}
                      photosOnly
                    />
                  )}
                  <UploadButton
                    projectId={projectId}
                    eventId={eventId}
                    onUploadingChange={setUploading}
                  />
                </div>
              </div>

              {files && files.length > 0 && <Files files={files} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
