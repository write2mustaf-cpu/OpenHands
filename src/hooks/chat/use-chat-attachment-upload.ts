import { useCallback, useRef } from "react";

export type ChatAttachmentUploadOptions = {
  fromPaste?: boolean;
};
import { isFileImage } from "#/utils/is-file-image";
import { displayErrorToast } from "#/utils/custom-toast-handlers";
import { validateFiles } from "#/utils/file-validation";
import { processFiles, processImages } from "#/utils/file-processing";
import { useConversationStore } from "#/stores/conversation-store";

/**
 * Shared attachment pipeline for home and conversation chat inputs.
 */
export function useChatAttachmentUpload() {
  const {
    addImages,
    addFiles,
    addFileLoading,
    removeFileLoading,
    addImageLoading,
    removeImageLoading,
    markImagesAsPasted,
  } = useConversationStore();
  const pendingFilesRef = useRef<File[]>([]);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const handleUpload = useCallback(
    (selectedFiles: File[], _options?: ChatAttachmentUploadOptions) => {
      const run = async () => {
        // Validate against the live store plus selections that are still
        // processing. Without the pending set, two quick drops each pass the
        // 3MB check against the same stale list and together exceed it.
        const { images, files } = useConversationStore.getState();
        const validation = validateFiles(selectedFiles, [
          ...images,
          ...files,
          ...pendingFilesRef.current,
        ]);

        if (!validation.isValid) {
          displayErrorToast(`Error: ${validation.errorMessage}`);
          return;
        }

        const validFiles = selectedFiles.filter((f) => !isFileImage(f));
        const validImages = selectedFiles.filter((f) => isFileImage(f));

        if (validImages.length > 0) {
          markImagesAsPasted(validImages.map((image) => image.name));
        }

        pendingFilesRef.current = [
          ...pendingFilesRef.current,
          ...selectedFiles,
        ];
        validFiles.forEach((file) => addFileLoading(file.name));
        validImages.forEach((image) => addImageLoading(image.name));

        try {
          const [fileResults, imageResults] = await Promise.all([
            processFiles(validFiles),
            processImages(validImages),
          ]);

          if (fileResults.successful.length > 0) {
            addFiles(fileResults.successful);
            fileResults.successful.forEach((file) =>
              removeFileLoading(file.name),
            );
          }

          if (imageResults.successful.length > 0) {
            addImages(imageResults.successful);
            imageResults.successful.forEach((image) =>
              removeImageLoading(image.name),
            );
          }

          fileResults.failed.forEach(({ file, error }) => {
            removeFileLoading(file.name);
            displayErrorToast(
              `Failed to process file ${file.name}: ${error.message}`,
            );
          });

          imageResults.failed.forEach(({ file, error }) => {
            removeImageLoading(file.name);
            displayErrorToast(
              `Failed to process image ${file.name}: ${error.message}`,
            );
          });
        } catch {
          validFiles.forEach((file) => removeFileLoading(file.name));
          validImages.forEach((image) => removeImageLoading(image.name));
          displayErrorToast(
            "An unexpected error occurred while processing files",
          );
        } finally {
          pendingFilesRef.current = pendingFilesRef.current.filter(
            (file) => !selectedFiles.includes(file),
          );
        }
      };

      const queued = queueRef.current.then(run, run);
      queueRef.current = queued.catch(() => undefined);
      return queued;
    },
    [
      addImages,
      addFiles,
      addFileLoading,
      removeFileLoading,
      addImageLoading,
      removeImageLoading,
      markImagesAsPasted,
    ],
  );

  return { handleUpload };
}
