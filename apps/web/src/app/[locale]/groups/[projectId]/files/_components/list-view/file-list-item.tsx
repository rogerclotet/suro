"use client";

import { CalendarFold } from "lucide-react";
import Image from "next/image";
import NextLink from "next/link";
import type { File } from "@/app/_data/file";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/touch-tooltip";
import { UnreadDot } from "@/components/unread-badge";
import { Link } from "@/i18n/navigation";
import {
  useMarkNotificationsSeen,
  useNotificationDetails,
} from "@/lib/queries/use-notifications";
import { useSession } from "@/lib/session";
import { readableSize } from "../../readable-size";
import DeleteFileButton from "../delete-file/delete-file-button";
import EditFileButton from "../edit-file/edit-file-button";
import { FileTypeTile } from "../file-type-tile";

export default function FileListItem({ file }: { file: File }) {
  const session = useSession();
  const uploads = useNotificationDetails(file.projectId, "files").filter(
    (entry) => entry.itemId === file.id,
  );
  const markSeen = useMarkNotificationsSeen(file.projectId);
  const onOpen = () => {
    if (file.url) void markSeen(uploads.map((entry) => entry.id));
  };

  return (
    <li className="flex h-16 items-center gap-4 border-background not-last:border-b-2 hover:bg-accent">
      <NextLink
        href={file.url}
        onClick={onOpen}
        onAuxClick={(event) => {
          if (event.button === 1) onOpen();
        }}
        target="_blank"
        rel="noopener noreferrer"
      >
        <div className="flex w-16 shrink-0 items-center justify-center overflow-hidden">
          {file.type.includes("image") ? (
            <Image src={file.url} alt={file.name} width={42} height={42} />
          ) : file.thumbnailUrl ? (
            <Image
              src={file.thumbnailUrl}
              alt={file.name}
              width={42}
              height={42}
              className="aspect-square rounded object-cover object-top"
            />
          ) : (
            <div className="h-[42px] w-[42px]">
              <FileTypeTile type={file.type} />
            </div>
          )}
        </div>
      </NextLink>

      <div className="flex min-w-0 grow flex-col justify-around gap-0.5">
        <div className="flex min-w-0 flex-row items-center gap-2">
          <NextLink
            href={file.url}
            onClick={onOpen}
            onAuxClick={(event) => {
              if (event.button === 1) onOpen();
            }}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 truncate"
          >
            <span className="truncate">{file.name}</span>
          </NextLink>

          <UnreadDot
            projectId={file.projectId}
            itemId={file.id}
            count={uploads.length}
          />
          {file.uploadedBy.id === session?.data?.user.id && (
            <>
              <EditFileButton file={file} />
              <DeleteFileButton file={file} />
            </>
          )}
        </div>

        <span className="text-xs text-muted-foreground">
          {readableSize(file.size)}
        </span>
      </div>

      <div className="flex shrink-0 flex-col items-end pr-4">
        <Tooltip>
          <TooltipTrigger>
            <span className="line-clamp-2 max-w-32 text-sm text-muted-foreground">
              {file.uploadedBy.name}
            </span>
          </TooltipTrigger>
          <TooltipContent>{file.uploadedBy.name}</TooltipContent>
        </Tooltip>

        {file.event && (
          <Link
            href={
              {
                pathname: "/groups/[projectId]/calendar/[eventId]",
                params: {
                  projectId: file.event.projectId,
                  eventId: file.event.id,
                },
              } as never
            }
          >
            <span className="line-clamp-2 flex max-w-32 flex-row items-center gap-2 text-sm text-muted-foreground">
              <CalendarFold size={14} className="shrink-0" />
              <span className="line-clamp-1">{file.event.name}</span>
            </span>
          </Link>
        )}
      </div>
    </li>
  );
}
