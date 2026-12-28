"use client";

import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useProjectFiles } from "@/lib/queries/use-files";
import {
  useMarkNotificationsSeen,
  useUnreadNotifications,
} from "@/lib/queries/use-notifications";
import DownloadFilesButton from "./download-files-button";
import Files from "./files";
import UploadButton from "./upload-button";
import ViewSelector from "./view-selector";

export default function FilesView({ projectId }: { projectId: string }) {
  const t = useTranslations("files");
  const tn = useTranslations("notifications");
  const files = useProjectFiles(projectId);
  const markSeen = useMarkNotificationsSeen(projectId);
  const ids =
    useUnreadNotifications().find(
      (section) =>
        section.projectId === projectId && section.section === "files",
    )?.ids ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-end gap-2">
        {files && files.length > 0 && <ViewSelector />}
        {files && (
          <DownloadFilesButton
            files={files}
            archiveName={`suro-${projectId}`}
          />
        )}
        {files !== undefined && ids.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => void markSeen(ids)}>
            {tn("markAllSeen")}
          </Button>
        )}
        <UploadButton projectId={projectId} />
      </div>

      {files === undefined ? null : files.length === 0 ? (
        <Alert>
          <InfoIcon className="h-4 w-4" />
          <AlertTitle>{t("empty")}</AlertTitle>
        </Alert>
      ) : (
        <Files files={files} />
      )}
    </div>
  );
}
