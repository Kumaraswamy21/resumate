"use client";

import { useId, useRef, useState } from "react";
import {
  ALLOWED_MIME_TYPES,
  inferUploadType,
  UPLOAD_ACCEPT,
  MAX_FILE_SIZE_BYTES,
  type AllowedMimeType,
} from "@/lib/validators/upload";

type UploadZoneProps = {
  file: File | null;
  onFileSelect: (file: File | null) => void;
  disabled?: boolean;
};

function isAllowedMime(type: string): type is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(type);
}

function formatFileSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
}

export function UploadZone({
  file,
  onFileSelect,
  disabled = false,
}: UploadZoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function validateAndSet(selected: File | null) {
    setError(null);

    if (!selected) {
      onFileSelect(null);
      return;
    }

    if (!isAllowedMime(inferUploadType(selected))) {
      setError("Upload a PDF, DOCX, ODT, RTF, TXT, PNG, or JPEG file.");
      onFileSelect(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    if (selected.size > MAX_FILE_SIZE_BYTES) {
      setError("File must be 10 MB or smaller.");
      onFileSelect(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    onFileSelect(selected);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    validateAndSet(selected);
  }

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const selected = e.dataTransfer.files?.[0] ?? null;
    validateAndSet(selected);
  }

  return (
    <div className="space-y-3">
      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
        }}
        onDrop={handleDrop}
        className={[
          "group flex cursor-pointer rounded-xl border transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-action",
          file ? "items-center gap-3.5 px-4 py-4" : "min-h-[10.75rem] flex-col items-center justify-center px-4 py-5 text-center",
          isDragging ? "border-action bg-mist" : "border-[#d4c7e8] bg-[#f8f5fd] hover:border-action hover:bg-mist",
          file ? "" : "border-dashed",
          disabled ? "pointer-events-none opacity-60" : "",
        ].join(" ")}
      >
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e7ddf5] bg-white text-lg font-medium leading-none text-action">
          {file ? "✓" : "↑"}
        </span>
        {file ? (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold" title={file.name}>{file.name}</span>
              <span className="mt-0.5 block text-xs text-muted">{formatFileSize(file.size)}</span>
            </span>
            <span className="shrink-0 text-sm font-semibold text-action group-hover:underline">Replace</span>
          </>
        ) : (
          <>
            <span className="mt-3 text-sm">
              <span className="font-semibold text-action group-hover:underline">Choose a file</span>
              <span className="text-muted"> or drag it here</span>
            </span>
            <span id={`${inputId}-formats`} className="mt-1.5 text-xs text-muted">PDF, DOCX, ODT, RTF, TXT, PNG, or JPEG · up to 10 MB</span>
          </>
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          aria-label={file ? "Replace résumé file" : "Choose résumé file"}
          aria-describedby={file ? undefined : `${inputId}-formats`}
          accept={UPLOAD_ACCEPT}
          className="sr-only"
          onChange={handleChange}
          disabled={disabled}
        />
      </label>

      {error ? (
        <p role="alert" aria-live="polite" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
