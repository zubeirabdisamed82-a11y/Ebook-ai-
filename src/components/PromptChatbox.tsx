import { useEffect, useRef, useState } from 'react';
import { ArrowUp, FileText, Image as ImageIcon, Loader2, Paperclip, Plus, X } from 'lucide-react';
import { HERO_COPY, HERO_SUGGESTION_CHIPS } from '../constants/copy';
import type { AttachedChatFile, CreationMode } from '../types';

interface PromptChatboxProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSubmit: (prompt: string, files: AttachedChatFile[]) => void;
  placeholder?: string;
  minRows?: number;
  maxLength?: number;
  autoGrow?: boolean;
  isSubmitting?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  files?: AttachedChatFile[];
  onFilesChange?: (files: AttachedChatFile[]) => void;
  selectedTemplateBadge?: string | null;
  onClearTemplateBadge?: () => void;
  mode?: CreationMode;
  onModeChange?: (nextMode: CreationMode) => void;
  planApproved?: boolean;
  showSuggestionChips?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PromptChatbox({
  value,
  onChange,
  onSubmit,
  placeholder = HERO_COPY.chatPlaceholder,
  minRows = 3,
  maxLength = 2000,
  autoGrow = false,
  isSubmitting = false,
  textareaRef: externalRef,
  files: controlledFiles,
  onFilesChange,
  selectedTemplateBadge,
  onClearTemplateBadge,
  mode,
  onModeChange,
  planApproved = false,
  showSuggestionChips = false,
}: PromptChatboxProps) {
  const [internalFiles, setInternalFiles] = useState<AttachedChatFile[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);

  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaElRef = externalRef ?? internalRef;
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const attachedFiles = controlledFiles ?? internalFiles;
  const updateFiles = (updater: (prev: AttachedChatFile[]) => AttachedChatFile[]) => {
    const next = updater(attachedFiles);
    if (onFilesChange) {
      onFilesChange(next);
    } else {
      setInternalFiles(next);
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!autoGrow || !textareaElRef.current) return;
    const el = textareaElRef.current;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 240);
    el.style.height = `${nextHeight}px`;
  }, [value, autoGrow, textareaElRef]);

  const hasContent = value.trim().length > 0 || attachedFiles.length > 0;

  const handleSubmit = () => {
    if (!hasContent || isSubmitting) return;
    onSubmit(value.trim(), attachedFiles);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFilesSelected = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'reference',
  ) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    if (selected.length > 0) {
      const mapped: AttachedChatFile[] = selected.map((file, idx) => ({
        id: `${file.name}-${Date.now()}-${idx}`,
        name: file.name,
        kind,
        sizeLabel: formatBytes(file.size),
        file,
      }));
      updateFiles((prev) => [...prev, ...mapped].slice(0, 6));
    }
    e.target.value = '';
    setMenuOpen(false);
  };

  const removeFile = (id: string) => {
    updateFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const handleChipClick = (chip: string) => {
    onChange(chip);
    textareaElRef.current?.focus();
  };

  return (
    <div className="w-full">
      {/* Simple Two-Option Plan / Build Toggle Above Chatbox */}
      {mode && onModeChange && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Creation mode"
            className="inline-flex rounded-full border border-[#E8E8E8] bg-white p-1 dark:border-[#262628] dark:bg-[#141416]"
          >
            <button
              type="button"
              onClick={() => onModeChange('Plan')}
              aria-pressed={mode === 'Plan'}
              className={`cursor-pointer rounded-full px-4 py-1 text-[13px] transition-colors ${
                mode === 'Plan'
                  ? 'bg-[#0A0A0A] font-semibold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                  : 'font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
              }`}
            >
              Plan
            </button>
            <button
              type="button"
              onClick={() => onModeChange('Build')}
              aria-pressed={mode === 'Build'}
              className={`cursor-pointer rounded-full px-4 py-1 text-[13px] transition-colors ${
                mode === 'Build'
                  ? 'bg-[#0A0A0A] font-semibold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                  : 'font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
              }`}
            >
              Build
            </button>
          </div>

          <span className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            {mode === 'Plan'
              ? 'Proposes an editable book plan first. No content generated.'
              : planApproved
                ? 'Plan approved — ready to build in stages.'
                : 'Build starts after a book plan is approved.'}
          </span>
        </div>
      )}

      {/* Rounded Input Box */}
      <div className="w-full rounded-[20px] border border-[#E8E8E8] bg-white p-4 shadow-[0_8px_30px_rgba(10,10,10,0.06)] transition-all duration-200 focus-within:border-[#0A0A0A] focus-within:shadow-[0_12px_36px_rgba(10,10,10,0.1)] focus-within:ring-4 focus-within:ring-[#0A0A0A]/5 dark:border-[#262628] dark:bg-[#141416] dark:focus-within:border-[#F5F5F5] dark:focus-within:ring-[#F5F5F5]/10 sm:p-5">
        {(attachedFiles.length > 0 || selectedTemplateBadge) && (
          <div className="mb-3 flex flex-wrap gap-2">
            {selectedTemplateBadge && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E8E8] bg-[#F4F4F4] px-3 py-1 text-[12px] font-medium text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
                <span>Template: {selectedTemplateBadge}</span>
                {onClearTemplateBadge && (
                  <button
                    type="button"
                    onClick={onClearTemplateBadge}
                    aria-label="Clear selected template"
                    className="ml-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#E8E8E8] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#262628] dark:hover:text-[#F5F5F5]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
            {attachedFiles.map((file) => (
              <div
                key={file.id}
                className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-1 text-[12px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]"
              >
                {file.kind === 'image' ? (
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#6B6B6B] dark:text-[#A1A1AA]" aria-hidden="true" />
                ) : (
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#6B6B6B] dark:text-[#A1A1AA]" aria-hidden="true" />
                )}
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => removeFile(file.id)}
                  aria-label={`Remove ${file.name}`}
                  className="ml-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#E8E8E8] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#262628] dark:hover:text-[#F5F5F5]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <label htmlFor="ebook-prompt-input" className="sr-only">
          {placeholder}
        </label>
        <textarea
          id="ebook-prompt-input"
          ref={textareaElRef}
          rows={minRows}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isSubmitting}
          placeholder={placeholder}
          className="w-full resize-none border-0 bg-transparent text-[16px] leading-[1.55] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:outline-none disabled:opacity-70 dark:text-[#F5F5F5] dark:placeholder:text-[#71717A]"
        />

        <div className="mt-3 flex items-center justify-between gap-4 pt-1">
          {/* Bottom-Left: Circular '+' Attach Menu */}
          <div className="relative" ref={menuContainerRef}>
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => handleFilesSelected(e, 'image')}
              className="hidden"
              aria-label="Upload image"
            />
            <input
              ref={docInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.doc,.docx"
              onChange={(e) => handleFilesSelected(e, 'reference')}
              className="hidden"
              aria-label="Upload reference file"
            />

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              disabled={isSubmitting}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Attach files or reference images"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#E8E8E8] bg-white text-[#0A0A0A] transition-colors duration-150 hover:border-[#0A0A0A] hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5] dark:hover:bg-[#222226]"
            >
              <Plus
                className={`h-5 w-5 transition-transform duration-150 ${menuOpen ? 'rotate-45' : ''}`}
                strokeWidth={2}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute bottom-12 left-0 z-30 w-52 rounded-xl border border-[#E8E8E8] bg-white p-1.5 shadow-[0_12px_32px_rgba(10,10,10,0.1)] dark:border-[#262628] dark:bg-[#141416]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <ImageIcon className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]" strokeWidth={1.9} aria-hidden="true" />
                  <span>Upload image</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => docInputRef.current?.click()}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <FileText className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]" strokeWidth={1.9} aria-hidden="true" />
                  <span>Upload reference file</span>
                </button>
              </div>
            )}
          </div>

          {/* Bottom-Right: Circular Black Generate Button */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!hasContent || isSubmitting}
              aria-label="Generate book"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-white transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5] ${
                hasContent || isSubmitting
                  ? 'cursor-pointer bg-[#0A0A0A] hover:-translate-y-0.5 hover:bg-[#262626] dark:hover:bg-[#E4E4E7]'
                  : 'cursor-not-allowed bg-[#0A0A0A]'
              }`}
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" strokeWidth={2.2} />
              ) : (
                <ArrowUp className="h-5 w-5" strokeWidth={2.2} />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Suggestion Chips */}
      {showSuggestionChips && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {HERO_SUGGESTION_CHIPS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => handleChipClick(suggestion)}
              className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-4 py-2 text-[13px] font-medium text-[#404040] transition-all duration-150 hover:border-[#0A0A0A] hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#D4D4D8] dark:hover:border-[#F5F5F5] dark:hover:text-[#F5F5F5]"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
